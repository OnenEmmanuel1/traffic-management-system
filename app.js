const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const session = require('express-session');
const flash = require('connect-flash');
require('dotenv').config();

const dbInitializer = require('./utils/dbInitializer');
const { initEngine } = require('./engine/tmsEngine');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// 1. Template Engine Settings
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 2. Parsers & Assets Middlewares
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 3. Sessions & Flash Alerts Configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'trafficflow_uyo_secret_key_2026',
  resave: false,
  saveUninitialized: true,
  cookie: { maxAge: 24 * 60 * 60 * 1000 } // 1 day
}));

app.use(flash());

// 4. Global Context variables
app.use((req, res, next) => {
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.currentUser = req.session.userId ? {
    id: req.session.userId,
    name: req.session.name,
    role: req.session.role
  } : null;
  
  next();
});

// Store io in express settings for API access
app.set('io', io);

// 5. Mounting Page Routes
app.use('/', require('./routes/pages/roadUser'));
app.use('/auth', require('./routes/pages/auth'));
app.use('/admin', require('./routes/pages/admin'));

// 6. Mounting API Routes
app.use('/api/auth', require('./routes/api/auth'));
app.use('/api/admin', require('./routes/api/admin'));
app.use('/api/traffic', require('./routes/api/traffic'));

// 7. Custom Error detours
app.use((req, res) => {
  res.status(404).render('404', { title: '404 - Road Block' });
});

app.use((err, req, res, next) => {
  console.error('Express server exception thread:', err.stack);
  res.status(500).render('500', { title: '500 - Signal Crash' });
});

// 8. Server launch hook
const PORT = process.env.PORT || 3000;

async function bootstrap() {
  try {
    console.log('Initiating database checks...');
    await dbInitializer();
    
    // Start background simulation and signal timers
    initEngine(io);
    console.log('Central traffic engine simulator online.');

    // Socket.IO general events
    io.on('connection', (socket) => {
      console.log(`WebSockets link verified. Connection ID: ${socket.id}`);
      
      socket.on('disconnect', () => {
        console.log(`WebSocket dropped. ID: ${socket.id}`);
      });
    });

    server.listen(PORT, () => {
      console.log(`=======================================================`);
      console.log(`  TrafficFlow Central Desk launched successfully!       `);
      console.log(`  Access planner dashboard: http://localhost:${PORT}    `);
      console.log(`=======================================================`);
    });

  } catch (err) {
    console.error('Failed to bootstrap central traffic control node:', err.message);
    process.exit(1);
  }
}

bootstrap();
