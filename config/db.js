const mysql = require('mysql2/promise');
require('dotenv').config();

// Create connection pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'traffic_management_system',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  port: process.env.DB_PORT ? parseInt(process.env.DB_PORT) : 3306
});

// Test connection and export
pool.getConnection()
  .then(connection => {
    console.log('MySQL Database Connected Successfully!');
    connection.release();
  })
  .catch(err => {
    console.error('Database connection failed! Please ensure MySQL is running.', err.message);
  });

module.exports = pool;
