const express = require('express');
const axios = require('axios');
const { pool } = require('../config/database');
const { authenticateToken, requireClearance, auditLog } = require('../config/auth');

const router = express.Router();

// Nominatim geocoding API
const NOMINATIM_API_URL = 'https://nominatim.openstreetmap.org';

// Search for locations using geocoding
router.get('/search', authenticateToken, async (req, res) => {
  try {
    const { q, limit = 10 } = req.query;

    if (!q || q.length < 3) {
      return res.status(400).json({ error: 'Search query must be at least 3 characters' });
    }

    const response = await axios.get(`${NOMINATIM_API_URL}/search`, {
      params: {
        q,
        format: 'json',
        limit,
        addressdetails: 1,
        extratags: 1,
        namedetails: 1
      },
      headers: {
        'User-Agent': 'Military-Dashboard/1.0'
      }
    });

    const results = response.data.map(item => ({
      display_name: item.display_name,
      lat: parseFloat(item.lat),
      lon: parseFloat(item.lon),
      type: item.type,
      importance: item.importance,
      address: item.address
    }));

    auditLog(req.user.id, 'location_search', 'map', null, {
      query: q,
      results_count: results.length
    });

    res.json({ results });
  } catch (error) {
    console.error('Geocoding error:', error);
    res.status(500).json({ error: 'Geocoding service unavailable' });
  }
});

// Reverse geocoding - get location info from coordinates
router.get('/reverse', authenticateToken, async (req, res) => {
  try {
    const { lat, lon } = req.query;

    if (!lat || !lon) {
      return res.status(400).json({ error: 'Latitude and longitude are required' });
    }

    const response = await axios.get(`${NOMINATIM_API_URL}/reverse`, {
      params: {
        lat,
        lon,
        format: 'json',
        addressdetails: 1,
        extratags: 1
      },
      headers: {
        'User-Agent': 'Military-Dashboard/1.0'
      }
    });

    const result = {
      display_name: response.data.display_name,
      lat: parseFloat(response.data.lat),
      lon: parseFloat(response.data.lon),
      address: response.data.address
    };

    auditLog(req.user.id, 'reverse_geocoding', 'map', null, {
      coordinates: { lat, lon },
      result: result.display_name
    });

    res.json({ result });
  } catch (error) {
    console.error('Reverse geocoding error:', error);
    res.status(500).json({ error: 'Reverse geocoding service unavailable' });
  }
});

// Get strategic zones
router.get('/zones', authenticateToken, requireClearance(2), async (req, res) => {
  try {
    const { bbox, zoneType } = req.query;

    let query = `
      SELECT id, zone_name, zone_type, status, priority, description,
             ST_AsGeoJSON(geometry) as geometry, metadata
      FROM strategic_zones
    `;
    
    const params = [];
    let paramCount = 0;

    if (bbox) {
      const [minLon, minLat, maxLon, maxLat] = bbox.split(',').map(parseFloat);
      query += ` WHERE ST_Intersects(geometry, ST_MakeEnvelope($${++paramCount}, $${++paramCount}, $${++paramCount}, $${++paramCount}, 4326))`;
      params.push(minLon, minLat, maxLon, maxLat);
    }

    if (zoneType) {
      query += bbox ? ' AND' : ' WHERE';
      query += ` zone_type = $${++paramCount}`;
      params.push(zoneType);
    }

    query += ' ORDER BY priority DESC, zone_name';

    const result = await pool.query(query, params);

    auditLog(req.user.id, 'strategic_zones_accessed', 'strategic_zones', null, {
      bbox,
      zone_type: zoneType,
      count: result.rows.length
    });

    res.json({ zones: result.rows });
  } catch (error) {
    console.error('Strategic zones error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Add new strategic zone
router.post('/zones', authenticateToken, requireClearance(3), async (req, res) => {
  try {
    const { zoneName, zoneType, geometry, status = 'normal', priority = 1, description, metadata } = req.body;

    if (!zoneName || !zoneType || !geometry) {
      return res.status(400).json({ error: 'Zone name, type, and geometry are required' });
    }

    const result = await pool.query(`
      INSERT INTO strategic_zones (zone_name, zone_type, geometry, status, priority, description, metadata)
      VALUES ($1, $2, ST_GeomFromGeoJSON($3), $4, $5, $6, $7)
      RETURNING id, zone_name, zone_type, status, priority, description,
                ST_AsGeoJSON(geometry) as geometry, metadata
    `, [zoneName, zoneType, JSON.stringify(geometry), status, priority, description, JSON.stringify(metadata || {})]);

    auditLog(req.user.id, 'strategic_zone_created', 'strategic_zones', result.rows[0].id, {
      zone_name: zoneName,
      zone_type: zoneType
    });

    res.status(201).json({ zone: result.rows[0] });
  } catch (error) {
    console.error('Zone creation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update strategic zone
router.put('/zones/:id', authenticateToken, requireClearance(3), async (req, res) => {
  try {
    const { id } = req.params;
    const { status, priority, description, metadata } = req.body;

    const result = await pool.query(`
      UPDATE strategic_zones 
      SET status = COALESCE($1, status),
          priority = COALESCE($2, priority),
          description = COALESCE($3, description),
          metadata = COALESCE($4, metadata),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $5
      RETURNING id, zone_name, zone_type, status, priority, description,
                ST_AsGeoJSON(geometry) as geometry, metadata
    `, [status, priority, description, JSON.stringify(metadata), id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Strategic zone not found' });
    }

    auditLog(req.user.id, 'strategic_zone_updated', 'strategic_zones', id);

    res.json({ zone: result.rows[0] });
  } catch (error) {
    console.error('Zone update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get basemap configurations
router.get('/basemaps', authenticateToken, async (req, res) => {
  try {
    const basemaps = [
      {
        id: 'osm',
        name: 'OpenStreetMap',
        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '© OpenStreetMap contributors',
        type: 'standard'
      },
      {
        id: 'satellite',
        name: 'Satellite',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: '© Esri',
        type: 'satellite'
      },
      {
        id: 'terrain',
        name: 'Terrain',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        attribution: '© Esri',
        type: 'terrain'
      },
      {
        id: 'hybrid',
        name: 'Hybrid',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        attribution: '© Esri',
        type: 'hybrid'
      }
    ];

    res.json({ basemaps });
  } catch (error) {
    console.error('Basemaps error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
