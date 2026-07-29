/**
 * Authentication Middleware for TrafficFlow
 */

function isAuthenticated(req, res, next) {
  if (req.session && req.session.userId) {
    return next();
  }
  req.flash('error', 'Authentication required. Please log in.');
  res.redirect('/auth/login');
}

function isAdmin(req, res, next) {
  if (req.session && req.session.userId && req.session.role === 'admin') {
    return next();
  }
  req.flash('error', 'Access denied. Administrator privileges required.');
  res.redirect('/auth/login');
}

function isAdminApi(req, res, next) {
  if (req.session && req.session.userId && req.session.role === 'admin') {
    return next();
  }
  return res.status(403).json({ success: false, error: 'Forbidden: Admin access required' });
}

function isGuest(req, res, next) {
  if (req.session && req.session.userId) {
    if (req.session.role === 'admin') {
      return res.redirect('/admin/dashboard');
    }
  }
  next();
}

module.exports = {
  isAuthenticated,
  isAdmin,
  isAdminApi,
  isGuest
};
