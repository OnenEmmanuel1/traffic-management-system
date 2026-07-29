const express = require('express');
const router = express.Router();
const db = require('../../config/db');
const tmsEngine = require('../../engine/tmsEngine');

// GET /api/traffic/network-state
router.get('/network-state', async (req, res) => {
  try {
    const [intersections] = await db.query('SELECT * FROM intersections');
    
    // Fetch roads alongside their latest vehicle count and congestion level
    const [roads] = await db.query(`
      SELECT rs.*, 
             COALESCE(tr.vehicle_count, 0) as vehicle_count, 
             COALESCE(tr.congestion_level, 'Low') as congestion_level,
             tr.recorded_at
      FROM road_segments rs
      LEFT JOIN (
        SELECT road_segment_id, vehicle_count, congestion_level, recorded_at
        FROM traffic_records
        WHERE id IN (SELECT MAX(id) FROM traffic_records GROUP BY road_segment_id)
      ) tr ON rs.id = tr.road_segment_id
    `);

    res.json({ success: true, intersections, roads });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/traffic/signals
router.get('/signals', async (req, res) => {
  try {
    const [signals] = await db.query(`
      SELECT ss.*, rs.from_intersection_id, rs.to_intersection_id
      FROM signal_states ss
      JOIN road_segments rs ON ss.approach_road_segment_id = rs.id
    `);
    res.json({ success: true, signals });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/traffic/route-query
router.post('/route-query', async (req, res) => {
  const { source, destination } = req.body;
  if (!source || !destination) {
    return res.status(400).json({ success: false, error: 'Source and destination intersections are required.' });
  }

  try {
    const pathResult = await tmsEngine.computeShortestPath(parseInt(source), parseInt(destination));
    if (!pathResult) {
      return res.status(404).json({ success: false, error: 'No route found between selected intersections.' });
    }
    res.json({ success: true, result: pathResult });
  } catch (err) {
    console.error('Route calculation error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/traffic/report-data
router.get('/report-data', async (req, res) => {
  const { intersection_id, start_date, end_date } = req.query;

  try {
    let query = `
      SELECT tr.*, rs.from_intersection_id, rs.to_intersection_id, 
             i_from.name as from_name, i_to.name as to_name, rs.capacity
      FROM traffic_records tr
      JOIN road_segments rs ON tr.road_segment_id = rs.id
      JOIN intersections i_from ON rs.from_intersection_id = i_from.id
      JOIN intersections i_to ON rs.to_intersection_id = i_to.id
      WHERE 1=1
    `;
    const params = [];

    if (intersection_id) {
      query += ' AND (rs.from_intersection_id = ? OR rs.to_intersection_id = ?)';
      params.push(intersection_id, intersection_id);
    }
    if (start_date) {
      query += ' AND tr.recorded_at >= ?';
      params.push(start_date + ' 00:00:00');
    }
    if (end_date) {
      query += ' AND tr.recorded_at <= ?';
      params.push(end_date + ' 23:59:59');
    }

    query += ' ORDER BY tr.recorded_at DESC LIMIT 500';

    const [records] = await db.query(query, params);

    // Compute some summaries
    const totals = {
      total_records: records.length,
      high_count: records.filter(r => r.congestion_level === 'High').length,
      mod_count: records.filter(r => r.congestion_level === 'Moderate').length,
      low_count: records.filter(r => r.congestion_level === 'Low').length,
      avg_vehicles: records.length > 0 
        ? Math.round(records.reduce((sum, r) => sum + r.vehicle_count, 0) / records.length) 
        : 0
    };

    res.json({ success: true, records, totals });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/traffic/report-csv (Export traffic log data to CSV format)
router.get('/report-csv', async (req, res) => {
  const { intersection_id, start_date, end_date } = req.query;

  try {
    let query = `
      SELECT tr.id, tr.recorded_at, tr.vehicle_count, tr.congestion_level,
             rs.capacity, rs.base_travel_time,
             i_from.name as from_intersection, i_to.name as to_intersection
      FROM traffic_records tr
      JOIN road_segments rs ON tr.road_segment_id = rs.id
      JOIN intersections i_from ON rs.from_intersection_id = i_from.id
      JOIN intersections i_to ON rs.to_intersection_id = i_to.id
      WHERE 1=1
    `;
    const params = [];

    if (intersection_id) {
      query += ' AND (rs.from_intersection_id = ? OR rs.to_intersection_id = ?)';
      params.push(intersection_id, intersection_id);
    }
    if (start_date) {
      query += ' AND tr.recorded_at >= ?';
      params.push(start_date + ' 00:00:00');
    }
    if (end_date) {
      query += ' AND tr.recorded_at <= ?';
      params.push(end_date + ' 23:59:59');
    }

    query += ' ORDER BY tr.recorded_at DESC LIMIT 5000';

    const [records] = await db.query(query, params);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="traffic_flow_report.csv"');

    if (records.length === 0) {
      return res.send('No data found,Please adjust your filters and try again.');
    }

    // Generate CSV contents
    let csv = 'Record ID,Timestamp,Source Intersection,Destination Intersection,Vehicle Count,Capacity,Congestion Level,Base Travel Time (s)\n';
    
    records.forEach(r => {
      // Escape commas in strings
      const fromName = `"${r.from_intersection.replace(/"/g, '""')}"`;
      const toName = `"${r.to_intersection.replace(/"/g, '""')}"`;
      
      csv += `${r.id},${r.recorded_at.toISOString()},${fromName},${toName},${r.vehicle_count},${r.capacity},${r.congestion_level},${r.base_travel_time}\n`;
    });

    res.send(csv);
  } catch (err) {
    console.error('CSV generation error:', err.message);
    res.status(500).send('Error generating CSV report');
  }
});

module.exports = router;
