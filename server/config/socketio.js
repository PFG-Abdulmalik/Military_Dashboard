const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { pool } = require('./database');
const { auditLog } = require('./logging');

const JWT_SECRET = process.env.JWT_SECRET || 'military-dashboard-secret-key';

const setupSocketIO = (server) => {
  const io = new Server(server, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:3000',
      methods: ['GET', 'POST'],
      credentials: true
    }
  });

  // Authentication middleware for Socket.IO
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
      
      if (!token) {
        return next(new Error('Authentication error'));
      }

      const decoded = jwt.verify(token, JWT_SECRET);
      
      // Verify user exists and is active
      const userResult = await pool.query(
        'SELECT id, username, role, clearance_level, is_active FROM users WHERE id = $1',
        [decoded.userId]
      );

      if (userResult.rows.length === 0 || !userResult.rows[0].is_active) {
        return next(new Error('User not found or inactive'));
      }

      socket.user = userResult.rows[0];
      next();
    } catch (error) {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`🔌 User ${socket.user.username} connected via Socket.IO`);
    
    // Join user to their role-based room
    socket.join(`role:${socket.user.role}`);
    
    // Join user to clearance level room
    socket.join(`clearance:${socket.user.clearance_level}`);

    // Join user to their personal room
    socket.join(`user:${socket.user.id}`);

    // Handle map view updates
    socket.on('map:view_changed', (data) => {
      // Broadcast to other users in the same clearance level
      socket.to(`clearance:${socket.user.clearance_level}`).emit('map:view_update', {
        userId: socket.user.id,
        username: socket.user.username,
        view: data,
        timestamp: new Date().toISOString()
      });

      auditLog(socket.user.id, 'map_view_changed', 'map', null, {
        view: data
      });
    });

    // Handle alert acknowledgments
    socket.on('alert:acknowledge', async (data) => {
      try {
        const { alertId } = data;
        
        // Update alert in database
        const result = await pool.query(`
          UPDATE alerts 
          SET acknowledged_by = $1, acknowledged_at = CURRENT_TIMESTAMP, status = 'acknowledged'
          WHERE id = $2 AND status = 'active'
          RETURNING id, alert_type, severity, title
        `, [socket.user.id, alertId]);

        if (result.rows.length > 0) {
          // Broadcast to all users with appropriate clearance
          io.to(`clearance:${socket.user.clearance_level}`).emit('alert:acknowledged', {
            alertId,
            acknowledgedBy: socket.user.username,
            acknowledgedAt: new Date().toISOString(),
            alert: result.rows[0]
          });

          auditLog(socket.user.id, 'alert_acknowledged_realtime', 'alerts', alertId);
        }
      } catch (error) {
        console.error('Alert acknowledgment error:', error);
        socket.emit('error', { message: 'Failed to acknowledge alert' });
      }
    });

    // Handle satellite data processing requests
    socket.on('satellite:process', async (data) => {
      try {
        const { satelliteDataId, analysisType } = data;
        
        // Simulate processing (in real implementation, this would trigger ML processing)
        socket.emit('satellite:processing_started', { satelliteDataId });
        
        // Simulate processing time
        setTimeout(async () => {
          try {
            // Update satellite data as processed
            await pool.query(`
              UPDATE satellite_data 
              SET processed = true, confidence_score = $1, metadata = metadata || $2
              WHERE id = $3
            `, [0.85, JSON.stringify({ processed_at: new Date().toISOString(), analysis_type: analysisType }), satelliteDataId]);

            // Emit processing complete
            socket.emit('satellite:processing_complete', {
              satelliteDataId,
              confidence: 0.85,
              analysisType,
              timestamp: new Date().toISOString()
            });

            auditLog(socket.user.id, 'satellite_data_processed_realtime', 'satellite_data', satelliteDataId);
          } catch (error) {
            socket.emit('satellite:processing_error', { 
              satelliteDataId, 
              error: 'Processing failed' 
            });
          }
        }, 3000); // 3 second simulation

      } catch (error) {
        console.error('Satellite processing error:', error);
        socket.emit('error', { message: 'Failed to process satellite data' });
      }
    });

    // Handle zone status updates
    socket.on('zone:status_update', async (data) => {
      try {
        const { zoneId, status } = data;
        
        const result = await pool.query(`
          UPDATE strategic_zones 
          SET status = $1, updated_at = CURRENT_TIMESTAMP
          WHERE id = $2
          RETURNING id, zone_name, zone_type, status
        `, [status, zoneId]);

        if (result.rows.length > 0) {
          // Broadcast to all users
          io.emit('zone:status_updated', {
            zoneId,
            status,
            updatedBy: socket.user.username,
            updatedAt: new Date().toISOString(),
            zone: result.rows[0]
          });

          auditLog(socket.user.id, 'zone_status_updated_realtime', 'strategic_zones', zoneId, {
            new_status: status
          });
        }
      } catch (error) {
        console.error('Zone status update error:', error);
        socket.emit('error', { message: 'Failed to update zone status' });
      }
    });

    // Handle real-time collaboration features
    socket.on('collaboration:join_session', (data) => {
      const { sessionId } = data;
      socket.join(`session:${sessionId}`);
      
      socket.to(`session:${sessionId}`).emit('collaboration:user_joined', {
        userId: socket.user.id,
        username: socket.user.username,
        timestamp: new Date().toISOString()
      });

      auditLog(socket.user.id, 'collaboration_session_joined', 'collaboration', null, {
        session_id: sessionId
      });
    });

    socket.on('collaboration:leave_session', (data) => {
      const { sessionId } = data;
      socket.leave(`session:${sessionId}`);
      
      socket.to(`session:${sessionId}`).emit('collaboration:user_left', {
        userId: socket.user.id,
        username: socket.user.username,
        timestamp: new Date().toISOString()
      });
    });

    // Handle disconnect
    socket.on('disconnect', () => {
      console.log(`🔌 User ${socket.user.username} disconnected from Socket.IO`);
      
      auditLog(socket.user.id, 'socket_disconnected', 'socket', null);
    });
  });

  // Periodic alert checks (simulate real-time monitoring)
  setInterval(async () => {
    try {
      // Check for new alerts that need to be broadcast
      const result = await pool.query(`
        SELECT id, alert_type, severity, title, created_at
        FROM alerts
        WHERE status = 'active' 
          AND created_at > NOW() - INTERVAL '1 minute'
        ORDER BY created_at DESC
        LIMIT 5
      `);

      if (result.rows.length > 0) {
        io.emit('alerts:new_alerts', {
          alerts: result.rows,
          timestamp: new Date().toISOString()
        });
      }
    } catch (error) {
      console.error('Periodic alert check error:', error);
    }
  }, 60000); // Check every minute

  return io;
};

module.exports = { setupSocketIO };
