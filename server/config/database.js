const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'military_dashboard',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Initialize database schema
const initializeDatabase = async () => {
  try {
    // Enable PostGIS extension
    await pool.query('CREATE EXTENSION IF NOT EXISTS postgis;');
    
    // Create users table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role VARCHAR(20) DEFAULT 'analyst',
        clearance_level INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_login TIMESTAMP,
        is_active BOOLEAN DEFAULT true
      );
    `);

    // Create satellite_data table with PostGIS geometry
    await pool.query(`
      CREATE TABLE IF NOT EXISTS satellite_data (
        id SERIAL PRIMARY KEY,
        satellite_name VARCHAR(100) NOT NULL,
        data_type VARCHAR(50) NOT NULL,
        acquisition_date TIMESTAMP NOT NULL,
        geometry GEOMETRY(POINT, 4326),
        metadata JSONB,
        image_url TEXT,
        processed BOOLEAN DEFAULT false,
        confidence_score DECIMAL(3,2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Create strategic_zones table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS strategic_zones (
        id SERIAL PRIMARY KEY,
        zone_name VARCHAR(100) NOT NULL,
        zone_type VARCHAR(50) NOT NULL,
        geometry GEOMETRY(POLYGON, 4326),
        status VARCHAR(20) DEFAULT 'normal',
        priority INTEGER DEFAULT 1,
        description TEXT,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Create alerts table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS alerts (
        id SERIAL PRIMARY KEY,
        alert_type VARCHAR(50) NOT NULL,
        severity VARCHAR(20) NOT NULL,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        location GEOMETRY(POINT, 4326),
        zone_id INTEGER REFERENCES strategic_zones(id),
        satellite_data_id INTEGER REFERENCES satellite_data(id),
        status VARCHAR(20) DEFAULT 'active',
        acknowledged_by INTEGER REFERENCES users(id),
        acknowledged_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Create audit_logs table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        action VARCHAR(100) NOT NULL,
        resource_type VARCHAR(50),
        resource_id INTEGER,
        ip_address INET,
        user_agent TEXT,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Create spatial indexes
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_satellite_data_geometry 
      ON satellite_data USING GIST (geometry);
    `);
    
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_strategic_zones_geometry 
      ON strategic_zones USING GIST (geometry);
    `);
    
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_alerts_location 
      ON alerts USING GIST (location);
    `);

    console.log('✅ Database initialized successfully');
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    throw error;
  }
};

// Test database connection
const testConnection = async () => {
  try {
    const client = await pool.connect();
    const result = await client.query('SELECT NOW()');
    console.log('✅ Database connected:', result.rows[0].now);
    client.release();
  } catch (error) {
    console.error('❌ Database connection failed:', error);
    throw error;
  }
};

module.exports = {
  pool,
  initializeDatabase,
  testConnection
};
