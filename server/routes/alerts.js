const express = require('express');
const { pool } = require('../config/database');
const { authenticateToken, requireRole, requireClearance, auditLog } = require('../config/auth');

const router = express.Router();

// Get all alerts
router.get('/', authenticateToken, requireClearance(2), async (req, res) => {
  try {
    const { status = 'active', severity, limit = 50, offset = 0 } = req.query;

    let query = `
      SELECT a.id, a.alert_type, a.severity, a.title, a.description,
             ST_AsGeoJSON(a.location) as location, a.status,
             a.acknowledged_by, a.acknowledged_at, a.created_at,
             u.username as acknowledged_by_username,
             sz.zone_name, sz.zone_type
      FROM alerts a
      LEFT JOIN users u ON a.acknowledged_by = u.id
      LEFT JOIN strategic_zones sz ON a.zone_id = sz.id
      WHERE a.status = $1
    `;
    
    const params = [status];
    let paramCount = 1;

    if (severity) {
      query += ` AND a.severity = $${++paramCount}`;
      params.push(severity);
    }

    query += ` ORDER BY a.created_at DESC LIMIT $${++paramCount} OFFSET $${++paramCount}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);

    auditLog(req.user.id, 'alerts_accessed', 'alerts', null, {
      status,
      severity,
      count: result.rows.length
    });

    res.json({ alerts: result.rows });
  } catch (error) {
    console.error('Alerts error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get alert by ID
router.get('/:id', authenticateToken, requireClearance(2), async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(`
      SELECT a.id, a.alert_type, a.severity, a.title, a.description,
             ST_AsGeoJSON(a.location) as location, a.status,
             a.acknowledged_by, a.acknowledged_at, a.created_at,
             u.username as acknowledged_by_username,
             sz.zone_name, sz.zone_type,
             sd.satellite_name, sd.acquisition_date
      FROM alerts a
      LEFT JOIN users u ON a.acknowledged_by = u.id
      LEFT JOIN strategic_zones sz ON a.zone_id = sz.id
      LEFT JOIN satellite_data sd ON a.satellite_data_id = sd.id
      WHERE a.id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    auditLog(req.user.id, 'alert_accessed', 'alerts', id);

    res.json({ alert: result.rows[0] });
  } catch (error) {
    console.error('Alert error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Acknowledge alert
router.put('/:id/acknowledge', authenticateToken, requireRole(['analyst', 'commander']), async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(`
      UPDATE alerts 
      SET acknowledged_by = $1, acknowledged_at = CURRENT_TIMESTAMP, status = 'acknowledged'
      WHERE id = $2 AND status = 'active'
      RETURNING id, status, acknowledged_by, acknowledged_at
    `, [req.user.id, id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Alert not found or already acknowledged' });
    }

    auditLog(req.user.id, 'alert_acknowledged', 'alerts', id);

    res.json({ 
      message: 'Alert acknowledged successfully',
      alert: result.rows[0]
    });
  } catch (error) {
    console.error('Alert acknowledgment error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Resolve alert
router.put('/:id/resolve', authenticateToken, requireRole(['commander', 'admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const { resolution } = req.body;

    const result = await pool.query(`
      UPDATE alerts 
      SET status = 'resolved', metadata = COALESCE(metadata, '{}'::jsonb) || $1
      WHERE id = $2 AND status IN ('active', 'acknowledged')
      RETURNING id, status
    `, [JSON.stringify({ resolution, resolved_by: req.user.id, resolved_at: new Date().toISOString() }), id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Alert not found or already resolved' });
    }

    auditLog(req.user.id, 'alert_resolved', 'alerts', id, {
      resolution
    });

    res.json({ 
      message: 'Alert resolved successfully',
      alert: result.rows[0]
    });
  } catch (error) {
    console.error('Alert resolution error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create new alert
router.post('/', authenticateToken, requireRole(['analyst', 'commander']), async (req, res) => {
  try {
    const { alertType, severity, title, description, location, zoneId, satelliteDataId } = req.body;

    if (!alertType || !severity || !title || !location) {
      return res.status(400).json({ error: 'Alert type, severity, title, and location are required' });
    }

    const result = await pool.query(`
      INSERT INTO alerts (alert_type, severity, title, description, location, zone_id, satellite_data_id)
      VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326), $7, $8)
      RETURNING id, alert_type, severity, title, description, status, created_at
    `, [alertType, severity, title, description, location.lon, location.lat, zoneId, satelliteDataId]);

    auditLog(req.user.id, 'alert_created', 'alerts', result.rows[0].id, {
      alert_type: alertType,
      severity,
      title
    });

    res.status(201).json({ 
      message: 'Alert created successfully',
      alert: result.rows[0]
    });
  } catch (error) {
    console.error('Alert creation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get alert statistics
router.get('/stats/summary', authenticateToken, requireClearance(2), async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        COUNT(*) as total_alerts,
        COUNT(CASE WHEN status = 'active' THEN 1 END) as active_alerts,
        COUNT(CASE WHEN status = 'acknowledged' THEN 1 END) as acknowledged_alerts,
        COUNT(CASE WHEN status = 'resolved' THEN 1 END) as resolved_alerts,
        COUNT(CASE WHEN severity = 'critical' THEN 1 END) as critical_alerts,
        COUNT(CASE WHEN severity = 'high' THEN 1 END) as high_alerts,
        COUNT(CASE WHEN severity = 'medium' THEN 1 END) as medium_alerts,
        COUNT(CASE WHEN severity = 'low' THEN 1 END) as low_alerts
      FROM alerts
      WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'
    `);

    const stats = result.rows[0];

    auditLog(req.user.id, 'alert_stats_accessed', 'alerts', null);

    res.json({ stats });
  } catch (error) {
    console.error('Alert stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
