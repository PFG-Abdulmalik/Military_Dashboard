const express = require('express');
const { pool } = require('../config/database');
const { authenticateToken, requireRole, auditLog } = require('../config/auth');

const router = express.Router();

// Get audit logs
router.get('/', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { 
      userId, 
      action, 
      resourceType, 
      startDate, 
      endDate, 
      limit = 100, 
      offset = 0 
    } = req.query;

    let query = `
      SELECT al.id, al.user_id, al.action, al.resource_type, al.resource_id,
             al.ip_address, al.user_agent, al.metadata, al.created_at,
             u.username
      FROM audit_logs al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE 1=1
    `;
    
    const params = [];
    let paramCount = 0;

    if (userId) {
      query += ` AND al.user_id = $${++paramCount}`;
      params.push(userId);
    }

    if (action) {
      query += ` AND al.action = $${++paramCount}`;
      params.push(action);
    }

    if (resourceType) {
      query += ` AND al.resource_type = $${++paramCount}`;
      params.push(resourceType);
    }

    if (startDate) {
      query += ` AND al.created_at >= $${++paramCount}`;
      params.push(startDate);
    }

    if (endDate) {
      query += ` AND al.created_at <= $${++paramCount}`;
      params.push(endDate);
    }

    query += ` ORDER BY al.created_at DESC LIMIT $${++paramCount} OFFSET $${++paramCount}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);

    auditLog(req.user.id, 'audit_logs_accessed', 'audit_logs', null, {
      filters: { userId, action, resourceType, startDate, endDate },
      count: result.rows.length
    });

    res.json({ logs: result.rows });
  } catch (error) {
    console.error('Audit logs error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get audit log by ID
router.get('/:id', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(`
      SELECT al.id, al.user_id, al.action, al.resource_type, al.resource_id,
             al.ip_address, al.user_agent, al.metadata, al.created_at,
             u.username
      FROM audit_logs al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE al.id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Audit log not found' });
    }

    auditLog(req.user.id, 'audit_log_accessed', 'audit_logs', id);

    res.json({ log: result.rows[0] });
  } catch (error) {
    console.error('Audit log error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get audit statistics
router.get('/stats/summary', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { days = 30 } = req.query;

    const result = await pool.query(`
      SELECT 
        COUNT(*) as total_logs,
        COUNT(DISTINCT user_id) as unique_users,
        COUNT(CASE WHEN action LIKE '%login%' THEN 1 END) as login_events,
        COUNT(CASE WHEN action LIKE '%access%' THEN 1 END) as access_events,
        COUNT(CASE WHEN action LIKE '%create%' THEN 1 END) as create_events,
        COUNT(CASE WHEN action LIKE '%update%' THEN 1 END) as update_events,
        COUNT(CASE WHEN action LIKE '%delete%' THEN 1 END) as delete_events
      FROM audit_logs
      WHERE created_at >= CURRENT_DATE - INTERVAL '${parseInt(days)} days'
    `);

    const stats = result.rows[0];

    auditLog(req.user.id, 'audit_stats_accessed', 'audit_logs', null, {
      days
    });

    res.json({ stats });
  } catch (error) {
    console.error('Audit stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user activity summary
router.get('/user/:userId/activity', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { userId } = req.params;
    const { days = 7 } = req.query;

    const result = await pool.query(`
      SELECT 
        DATE(created_at) as date,
        COUNT(*) as activity_count,
        COUNT(DISTINCT action) as unique_actions,
        COUNT(DISTINCT resource_type) as resource_types_accessed
      FROM audit_logs
      WHERE user_id = $1 
        AND created_at >= CURRENT_DATE - INTERVAL '${parseInt(days)} days'
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `, [userId]);

    auditLog(req.user.id, 'user_activity_accessed', 'audit_logs', null, {
      target_user_id: userId,
      days
    });

    res.json({ activity: result.rows });
  } catch (error) {
    console.error('User activity error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
