const express = require('express');
const router = express.Router();
const db = require('../../config/db');

// GET / - Road User public homepage
router.get('/', async (req, res) => {
  try {
    const [intersections] = await db.query('SELECT * FROM intersections ORDER BY name ASC');
    res.render('public/index', {
      title: 'TrafficFlow - Uyo Route Planner',
      intersections,
      activePage: 'planner'
    });
  } catch (err) {
    console.error('Error loading public homepage:', err.message);
    res.status(500).render('500', { title: 'Server Error' });
  }
});

module.exports = router;
