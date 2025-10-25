const express = require('express');
const axios = require('axios');
const { pool } = require('../config/database');
const { authenticateToken, requireRole, requireClearance, auditLog } = require('../config/auth');

const router = express.Router();

// SentinelHub API configuration
const SENTINELHUB_API_URL = 'https://services.sentinel-hub.com/api/v1';
const SENTINELHUB_CLIENT_ID = process.env.SENTINELHUB_CLIENT_ID;
const SENTINELHUB_CLIENT_SECRET = process.env.SENTINELHUB_CLIENT_SECRET;

// STAC API endpoints
const STAC_ENDPOINTS = {
  sentinel2: 'https://earth-search.aws.element84.com/v1',
  landsat: 'https://landsatlook.usgs.gov/stac-server',
  planet: 'https://api.planet.com/stac/v1'
};

// Get satellite data by location and date range
router.get('/data', authenticateToken, requireClearance(2), async (req, res) => {
  try {
    const { lat, lon, startDate, endDate, dataType = 'sentinel2' } = req.query;

    if (!lat || !lon || !startDate || !endDate) {
      return res.status(400).json({ error: 'Latitude, longitude, start date, and end date are required' });
    }

    // Query database for existing satellite data
    const dbResult = await pool.query(`
      SELECT id, satellite_name, data_type, acquisition_date, 
             ST_AsGeoJSON(geometry) as geometry, metadata, 
             image_url, processed, confidence_score
      FROM satellite_data 
      WHERE ST_DWithin(geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326), 0.1)
        AND acquisition_date BETWEEN $3 AND $4
        AND data_type = $5
      ORDER BY acquisition_date DESC
    `, [lon, lat, startDate, endDate, dataType]);

    // If no data in database, fetch from external APIs
    if (dbResult.rows.length === 0) {
      const externalData = await fetchSatelliteDataFromAPI(lat, lon, startDate, endDate, dataType);
      
      // Store fetched data in database
      for (const data of externalData) {
        await pool.query(`
          INSERT INTO satellite_data (satellite_name, data_type, acquisition_date, geometry, metadata, image_url)
          VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326), $6, $7)
        `, [
          data.satellite_name,
          data.data_type,
          data.acquisition_date,
          data.lon,
          data.lat,
          JSON.stringify(data.metadata),
          data.image_url
        ]);
      }

      // Re-query database
      const updatedResult = await pool.query(`
        SELECT id, satellite_name, data_type, acquisition_date, 
               ST_AsGeoJSON(geometry) as geometry, metadata, 
               image_url, processed, confidence_score
        FROM satellite_data 
        WHERE ST_DWithin(geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326), 0.1)
          AND acquisition_date BETWEEN $3 AND $4
          AND data_type = $5
        ORDER BY acquisition_date DESC
      `, [lon, lat, startDate, endDate, dataType]);

      auditLog(req.user.id, 'satellite_data_fetched', 'satellite_data', null, {
        location: { lat, lon },
        date_range: { startDate, endDate },
        data_type: dataType,
        count: updatedResult.rows.length
      });

      return res.json({ data: updatedResult.rows });
    }

    auditLog(req.user.id, 'satellite_data_accessed', 'satellite_data', null, {
      location: { lat, lon },
      date_range: { startDate, endDate },
      data_type: dataType,
      count: dbResult.rows.length
    });

    res.json({ data: dbResult.rows });
  } catch (error) {
    console.error('Satellite data error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Process satellite data with AI analysis
router.post('/process/:id', authenticateToken, requireRole(['analyst', 'commander']), async (req, res) => {
  try {
    const { id } = req.params;
    const { analysisType = 'general' } = req.body;

    // Get satellite data
    const dataResult = await pool.query(
      'SELECT * FROM satellite_data WHERE id = $1',
      [id]
    );

    if (dataResult.rows.length === 0) {
      return res.status(404).json({ error: 'Satellite data not found' });
    }

    const satelliteData = dataResult.rows[0];

    // Perform AI analysis (simulated)
    const analysisResults = await performAIAnalysis(satelliteData, analysisType);

    // Update satellite data with analysis results
    await pool.query(
      `UPDATE satellite_data 
       SET processed = true, confidence_score = $1, metadata = metadata || $2
       WHERE id = $3`,
      [analysisResults.confidence, JSON.stringify(analysisResults), id]
    );

    // Create alerts if anomalies detected
    if (analysisResults.anomalies && analysisResults.anomalies.length > 0) {
      for (const anomaly of analysisResults.anomalies) {
        await pool.query(`
          INSERT INTO alerts (alert_type, severity, title, description, location, satellite_data_id)
          VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326), $7)
        `, [
          anomaly.type,
          anomaly.severity,
          anomaly.title,
          anomaly.description,
          anomaly.lon,
          anomaly.lat,
          id
        ]);
      }
    }

    auditLog(req.user.id, 'satellite_data_processed', 'satellite_data', id, {
      analysis_type: analysisType,
      anomalies_detected: analysisResults.anomalies?.length || 0
    });

    res.json({
      message: 'Satellite data processed successfully',
      analysis: analysisResults
    });
  } catch (error) {
    console.error('Satellite processing error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get processed satellite data insights
router.get('/insights', authenticateToken, requireClearance(2), async (req, res) => {
  try {
    const { limit = 50, offset = 0 } = req.query;

    const result = await pool.query(`
      SELECT id, satellite_name, data_type, acquisition_date,
             ST_AsGeoJSON(geometry) as geometry, metadata,
             image_url, confidence_score,
             (metadata->>'anomalies')::json as anomalies
      FROM satellite_data 
      WHERE processed = true
      ORDER BY acquisition_date DESC
      LIMIT $1 OFFSET $2
    `, [limit, offset]);

    auditLog(req.user.id, 'satellite_insights_accessed', 'satellite_data', null, {
      limit,
      offset,
      count: result.rows.length
    });

    res.json({ insights: result.rows });
  } catch (error) {
    console.error('Insights error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Helper function to fetch data from external APIs
async function fetchSatelliteDataFromAPI(lat, lon, startDate, endDate, dataType) {
  try {
    // This is a simplified implementation
    // In a real system, you would integrate with actual satellite data APIs
    
    const mockData = [
      {
        satellite_name: 'Sentinel-2A',
        data_type: dataType,
        acquisition_date: new Date(startDate),
        lat: parseFloat(lat),
        lon: parseFloat(lon),
        metadata: {
          resolution: '10m',
          cloud_coverage: Math.random() * 100,
          quality: 'high'
        },
        image_url: `https://example.com/satellite-image-${Date.now()}.jpg`
      }
    ];

    return mockData;
  } catch (error) {
    console.error('External API fetch error:', error);
    return [];
  }
}

// Helper function for AI analysis (simulated)
async function performAIAnalysis(satelliteData, analysisType) {
  // This is a simulated AI analysis
  // In a real system, you would integrate with ML models
  
  const confidence = Math.random() * 0.4 + 0.6; // 60-100% confidence
  
  const analysis = {
    analysis_type: analysisType,
    confidence: confidence,
    features_detected: [
      'buildings',
      'vehicles',
      'vegetation'
    ],
    anomalies: confidence > 0.8 ? [
      {
        type: 'movement_detected',
        severity: 'medium',
        title: 'Unusual Movement Detected',
        description: 'Potential vehicle movement detected in restricted area',
        lat: satelliteData.geometry?.coordinates[1] + (Math.random() - 0.5) * 0.01,
        lon: satelliteData.geometry?.coordinates[0] + (Math.random() - 0.5) * 0.01
      }
    ] : [],
    timestamp: new Date().toISOString()
  };

  return analysis;
}

module.exports = router;
