const express = require('express');
const router = express.Router();
const db = require('../../config/db');
const { isAdmin } = require('../../middleware/auth');
const tmsEngine = require('../../engine/tmsEngine');

// Secure all admin views
router.use(isAdmin);

// GET /admin/dashboard
router.get('/dashboard', async (req, res) => {
  try {
    // Aggregates for dashboard cards
    const [intCount] = await db.query('SELECT COUNT(*) as count FROM intersections');
    const [roadCount] = await db.query('SELECT COUNT(*) as count FROM road_segments');
    
    // Fetch latest overall average vehicle counts
    const [avgVehicles] = await db.query('SELECT AVG(vehicle_count) as avg FROM traffic_records');
    
    // Fetch latest congestion ratio distributions
    const [records] = await db.query(`
      SELECT tr.congestion_level, COUNT(*) as count 
      FROM traffic_records tr
      WHERE tr.id IN (SELECT MAX(id) FROM traffic_records GROUP BY road_segment_id)
      GROUP BY tr.congestion_level
    `);

    const distribution = { Low: 0, Moderate: 0, High: 0 };
    records.forEach(r => {
      if (distribution[r.congestion_level] !== undefined) {
        distribution[r.congestion_level] = r.count;
      }
    });

    res.render('admin/dashboard', {
      title: 'TrafficFlow - Admin Dashboard',
      activePage: 'dashboard',
      stats: {
        intersections: intCount[0].count,
        roads: roadCount[0].count,
        avgVehicles: Math.round(avgVehicles[0].avg || 0),
        distribution
      }
    });
  } catch (err) {
    console.error('Error loading admin dashboard:', err.message);
    res.status(500).render('500', { title: 'Server Error' });
  }
});

// GET /admin/intersections
router.get('/intersections', async (req, res) => {
  try {
    const [intersections] = await db.query('SELECT * FROM intersections ORDER BY id DESC');
    res.render('admin/intersections', {
      title: 'TrafficFlow - Configure Intersections',
      activePage: 'intersections',
      intersections
    });
  } catch (err) {
    console.error('Error loading intersections:', err.message);
    res.status(500).render('500', { title: 'Server Error' });
  }
});

// GET /admin/roads
router.get('/roads', async (req, res) => {
  try {
    const [roads] = await db.query(`
      SELECT rs.*, i_from.name as from_name, i_to.name as to_name
      FROM road_segments rs
      JOIN intersections i_from ON rs.from_intersection_id = i_from.id
      JOIN intersections i_to ON rs.to_intersection_id = i_to.id
      ORDER BY rs.id DESC
    `);
    const [intersections] = await db.query('SELECT id, name FROM intersections ORDER BY name ASC');

    res.render('admin/roads', {
      title: 'TrafficFlow - Configure Road Segments',
      activePage: 'roads',
      roads,
      intersections
    });
  } catch (err) {
    console.error('Error loading roads:', err.message);
    res.status(500).render('500', { title: 'Server Error' });
  }
});

// GET /admin/reports
router.get('/reports', async (req, res) => {
  try {
    const [intersections] = await db.query('SELECT id, name FROM intersections ORDER BY name ASC');
    res.render('admin/reports', {
      title: 'TrafficFlow - Traffic Reports',
      activePage: 'reports',
      intersections
    });
  } catch (err) {
    console.error('Error loading reports page:', err.message);
    res.status(500).render('500', { title: 'Server Error' });
  }
});

// GET /admin/settings
router.get('/settings', async (req, res) => {
  try {
    const configs = await tmsEngine.getSystemConfigs();
    
    // Fetch intersections alongside their custom timing configs
    const [intersectionConfigs] = await db.query(`
      SELECT i.id, i.name, ic.base_green_seconds, ic.min_green_seconds, ic.max_green_seconds
      FROM intersections i
      LEFT JOIN intersection_configs ic ON i.id = ic.intersection_id
      ORDER BY i.name ASC
    `);

    res.render('admin/settings', {
      title: 'TrafficFlow - System Settings',
      activePage: 'settings',
      configs,
      intersectionConfigs
    });
  } catch (err) {
    console.error('Error loading settings:', err.message);
    res.status(500).render('500', { title: 'Server Error' });
  }
});

module.exports = router;
