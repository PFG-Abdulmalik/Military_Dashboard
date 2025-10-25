-- Military Dashboard Database Initialization
-- This script sets up the initial database schema for the military satellite surveillance dashboard

-- Enable PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;

-- Create users table
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('admin', 'operator', 'viewer')),
    is_active BOOLEAN DEFAULT true,
    last_login TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create strategic zones table
CREATE TABLE IF NOT EXISTS strategic_zones (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    zone_type VARCHAR(50) NOT NULL CHECK (zone_type IN ('military', 'civilian', 'restricted', 'monitoring')),
    priority INTEGER DEFAULT 1 CHECK (priority BETWEEN 1 AND 5),
    geometry GEOMETRY(POLYGON, 4326) NOT NULL,
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create satellite data table
CREATE TABLE IF NOT EXISTS satellite_data (
    id SERIAL PRIMARY KEY,
    satellite_name VARCHAR(100) NOT NULL,
    data_type VARCHAR(50) NOT NULL,
    acquisition_date TIMESTAMP NOT NULL,
    cloud_coverage DECIMAL(5,2) DEFAULT 0,
    resolution DECIMAL(8,2),
    file_path VARCHAR(500),
    metadata JSONB,
    geometry GEOMETRY(POLYGON, 4326),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create alerts table
CREATE TABLE IF NOT EXISTS alerts (
    id SERIAL PRIMARY KEY,
    alert_type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    title VARCHAR(200) NOT NULL,
    description TEXT,
    location GEOMETRY(POINT, 4326),
    zone_id INTEGER REFERENCES strategic_zones(id),
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'acknowledged', 'resolved')),
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create audit logs table
CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(50),
    resource_id INTEGER,
    details JSONB,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_strategic_zones_geometry ON strategic_zones USING GIST (geometry);
CREATE INDEX IF NOT EXISTS idx_satellite_data_geometry ON satellite_data USING GIST (geometry);
CREATE INDEX IF NOT EXISTS idx_alerts_location ON alerts USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_alerts_zone_id ON alerts (zone_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at);

-- Insert default admin user (password: admin123)
INSERT INTO users (username, email, password_hash, role) 
VALUES ('admin', 'admin@military-dashboard.com', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'admin')
ON CONFLICT (username) DO NOTHING;

-- Insert sample strategic zones
INSERT INTO strategic_zones (name, description, zone_type, priority, geometry) VALUES
('Area 51', 'High-security military installation', 'military', 5, ST_GeomFromText('POLYGON((-115.8 37.2, -115.7 37.2, -115.7 37.3, -115.8 37.3, -115.8 37.2))', 4326)),
('Pentagon', 'US Department of Defense headquarters', 'military', 5, ST_GeomFromText('POLYGON((-77.06 38.87, -77.05 38.87, -77.05 38.88, -77.06 38.88, -77.06 38.87))', 4326)),
('Capitol Hill', 'US Capitol building and surrounding area', 'civilian', 3, ST_GeomFromText('POLYGON((-77.01 38.89, -77.00 38.89, -77.00 38.90, -77.01 38.90, -77.01 38.89))', 4326))
ON CONFLICT DO NOTHING;

-- Insert sample satellite data
INSERT INTO satellite_data (satellite_name, data_type, acquisition_date, cloud_coverage, resolution, geometry) VALUES
('Sentinel-2A', 'optical', '2024-01-15 10:30:00', 15.5, 10.0, ST_GeomFromText('POLYGON((-77.1 38.8, -77.0 38.8, -77.0 38.9, -77.1 38.9, -77.1 38.8))', 4326)),
('Landsat-8', 'multispectral', '2024-01-14 14:20:00', 8.2, 30.0, ST_GeomFromText('POLYGON((-115.9 37.1, -115.8 37.1, -115.8 37.4, -115.9 37.4, -115.9 37.1))', 4326)),
('Sentinel-1A', 'radar', '2024-01-13 06:45:00', 0.0, 5.0, ST_GeomFromText('POLYGON((-77.05 38.85, -77.02 38.85, -77.02 38.92, -77.05 38.92, -77.05 38.85))', 4326))
ON CONFLICT DO NOTHING;
