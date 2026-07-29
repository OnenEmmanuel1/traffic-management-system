const express = require('express');
const router = express.Router();
const { isGuest } = require('../../middleware/auth');

// GET /auth/login
router.get('/login', isGuest, (req, res) => {
  res.render('auth/login', {
    title: 'TrafficFlow - Admin Login',
    activePage: 'login'
  });
});
// POST /auth/logout (for form submissions)
router.post('/logout', (req, res) => {
  req.session.destroy(err => {
    res.redirect('/');
  });
});

// GET /auth/logout (fallback)
router.get('/logout', (req, res) => {
  req.session.destroy(err => {
    res.redirect('/');
  });
});

module.exports = router;
