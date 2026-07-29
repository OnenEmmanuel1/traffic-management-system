const fs = require('fs');
const path = require('path');
const db = require('../config/db');

async function initializeDatabase() {
  try {
    console.log('[DB Initializer] Checking database initialization status...');
    
    // Check if intersections table exists and has records
    let needsInit = false;
    try {
      const [rows] = await db.query('SELECT COUNT(*) as count FROM intersections');
      if (rows[0].count === 0) {
        needsInit = true;
      }
    } catch (err) {
      // Table doesn't exist, we must initialize
      needsInit = true;
    }

    if (needsInit) {
      console.log('[DB Initializer] Database is uninitialized. Setting up schema and default seed data...');

      // 1. Load and execute schema.sql
      const schemaPath = path.join(__dirname, '..', 'schema.sql');
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await executeSqlFile(schemaSql);
      console.log('[DB Initializer] Database schema created successfully.');

      // 2. Load and execute seed.sql
      const seedPath = path.join(__dirname, '..', 'seed.sql');
      const seedSql = fs.readFileSync(seedPath, 'utf8');
      await executeSqlFile(seedSql);
      console.log('[DB Initializer] Database seed data populated successfully.');
    } else {
      console.log('[DB Initializer] Database tables detected. Skipping initialization checks.');
    }
  } catch (err) {
    console.error('[DB Initializer] Critical Error initializing database:', err.message);
    throw err;
  }
}

async function executeSqlFile(sqlContent) {
  // Simple parser: remove comments and split by semicolon
  const lines = sqlContent.split('\n');
  let cleanedSql = '';
  
  lines.forEach(line => {
    const trimmed = line.trim();
    if (trimmed.length > 0 && !trimmed.startsWith('--') && !trimmed.startsWith('#')) {
      cleanedSql += line + '\n';
    }
  });

  const statements = cleanedSql
    .split(';')
    .map(stmt => stmt.trim())
    .filter(stmt => stmt.length > 0);

  for (const statement of statements) {
    if (statement.toLowerCase().startsWith('use ')) {
      continue; // Skip USE commands in queries if pool connects directly
    }
    await db.query(statement);
  }
}

module.exports = initializeDatabase;
