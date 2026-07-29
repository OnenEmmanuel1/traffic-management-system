const express = require('express');
const router = express.Router();
const db = require('../../config/db');
const { isAdminApi } = require('../../middleware/auth');
const tmsEngine = require('../../engine/tmsEngine');

// Secure all admin APIs
router.use(isAdminApi);

// GET /api/admin/settings
router.get('/settings', async (req, res) => {
  try {
    const configs = await tmsEngine.getSystemConfigs();
    res.json({ success: true, configs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/settings
router.post('/settings', async (req, res) => {
  const {
    sim_min_vehicles,
    sim_max_vehicles,
    sim_interval_seconds,
    threshold_low_mod,
    threshold_mod_high,
    congestion_penalty_factor
  } = req.body;

  try {
    const updates = {
      sim_min_vehicles,
      sim_max_vehicles,
      sim_interval_seconds,
      threshold_low_mod,
      threshold_mod_high,
      congestion_penalty_factor
    };

    for (const [key, val] of Object.entries(updates)) {
      if (val !== undefined) {
        await db.query(
          'INSERT INTO system_configs (config_key, config_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE config_value = ?',
          [key, val.toString(), val.toString()]
        );
      }
    }

    // Tell the simulator to reload intervals if they changed
    const io = req.app.get('io');
    tmsEngine.reloadSimulationInterval(io);

    res.json({ success: true, message: 'System configurations updated successfully.' });
  } catch (err) {
    console.error('Error updating system configurations:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- Intersections CRUD ---
router.post('/intersections', async (req, res) => {
  const { name, x_coord, y_coord } = req.body;
  if (!name || x_coord === undefined || y_coord === undefined) {
    return res.status(400).json({ success: false, error: 'Name, X coordinate, and Y coordinate are required.' });
  }

  try {
    const [result] = await db.query(
      'INSERT INTO intersections (name, x_coord, y_coord) VALUES (?, ?, ?)',
      [name, x_coord, y_coord]
    );
    const newId = result.insertId;

    // Seed default intersection configs
    await db.query(
      'INSERT INTO intersection_configs (intersection_id, base_green_seconds, min_green_seconds, max_green_seconds) VALUES (?, 30, 10, 60)',
      [newId]
    );

    res.status(210).json({ success: true, message: 'Intersection created successfully.', id: newId });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/intersections/:id', async (req, res) => {
  const { name, x_coord, y_coord } = req.body;
  const { id } = req.params;

  try {
    await db.query(
      'UPDATE intersections SET name = ?, x_coord = ?, y_coord = ? WHERE id = ?',
      [name, x_coord, y_coord, id]
    );
    res.json({ success: true, message: 'Intersection updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/intersections/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await db.query('DELETE FROM intersections WHERE id = ?', [id]);
    res.json({ success: true, message: 'Intersection deleted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- Road Segments CRUD ---
router.post('/roads', async (req, res) => {
  const { from_intersection_id, to_intersection_id, capacity, base_travel_time } = req.body;
  if (!from_intersection_id || !to_intersection_id || !capacity || !base_travel_time) {
    return res.status(400).json({ success: false, error: 'All fields are required.' });
  }

  try {
    const [result] = await db.query(
      'INSERT INTO road_segments (from_intersection_id, to_intersection_id, capacity, base_travel_time) VALUES (?, ?, ?, ?)',
      [from_intersection_id, to_intersection_id, capacity, base_travel_time]
    );
    const newId = result.insertId;

    // Seed default signal state for this new approach
    await db.query(
      'INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES (?, ?, 30, "RED")',
      [to_intersection_id, newId]
    );

    res.status(210).json({ success: true, message: 'Road segment created successfully.', id: newId });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/roads/:id', async (req, res) => {
  const { from_intersection_id, to_intersection_id, capacity, base_travel_time } = req.body;
  const { id } = req.params;

  try {
    // Fetch old record to see if target intersection changed (so we need to update signal states)
    const [oldRoad] = await db.query('SELECT to_intersection_id FROM road_segments WHERE id = ?', [id]);
    
    await db.query(
      'UPDATE road_segments SET from_intersection_id = ?, to_intersection_id = ?, capacity = ?, base_travel_time = ? WHERE id = ?',
      [from_intersection_id, to_intersection_id, capacity, base_travel_time, id]
    );

    if (oldRoad[0] && oldRoad[0].to_intersection_id !== parseInt(to_intersection_id)) {
      // Re-route signal state
      await db.query('DELETE FROM signal_states WHERE approach_road_segment_id = ?', [id]);
      await db.query(
        'INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES (?, ?, 30, "RED")',
        [to_intersection_id, id]
      );
    }

    res.json({ success: true, message: 'Road segment updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/roads/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await db.query('DELETE FROM road_segments WHERE id = ?', [id]);
    res.json({ success: true, message: 'Road segment deleted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- Intersection Signal Bounds CRUD ---
router.get('/signal-configs/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.query(
      'SELECT * FROM intersection_configs WHERE intersection_id = ?',
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Configs not found.' });
    }
    res.json({ success: true, config: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/signal-configs/:id', async (req, res) => {
  const { id } = req.params;
  const { base_green_seconds, min_green_seconds, max_green_seconds } = req.body;

  try {
    await db.query(
      'INSERT INTO intersection_configs (intersection_id, base_green_seconds, min_green_seconds, max_green_seconds) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE base_green_seconds = ?, min_green_seconds = ?, max_green_seconds = ?',
      [id, base_green_seconds, min_green_seconds, max_green_seconds, base_green_seconds, min_green_seconds, max_green_seconds]
    );
    res.json({ success: true, message: 'Signal parameters successfully updated.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
