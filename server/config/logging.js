const winston = require('winston');
const path = require('path');

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'military-dashboard' },
  transports: [
    new winston.transports.File({ 
      filename: path.join(__dirname, '../logs/error.log'), 
      level: 'error' 
    }),
    new winston.transports.File({ 
      filename: path.join(__dirname, '../logs/combined.log') 
    })
  ]
});

// Add console transport for development
if (process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple()
    )
  }));
}

// Audit logging function
const auditLog = async (userId, action, resourceType, resourceId, metadata = {}) => {
  try {
    const { pool } = require('./database');
    
    await pool.query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, metadata, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        userId,
        action,
        resourceType,
        resourceId,
        JSON.stringify(metadata),
        metadata.ip_address || null,
        metadata.user_agent || null
      ]
    );
    
    logger.info('Audit log created', {
      userId,
      action,
      resourceType,
      resourceId,
      metadata
    });
  } catch (error) {
    logger.error('Failed to create audit log', { error: error.message });
  }
};

// Security event logging
const securityLog = (event, details) => {
  logger.warn('Security event', {
    event,
    details,
    timestamp: new Date().toISOString()
  });
};

// System event logging
const systemLog = (event, details) => {
  logger.info('System event', {
    event,
    details,
    timestamp: new Date().toISOString()
  });
};

// Setup logging configuration
const setupLogging = () => {
  // Create logs directory if it doesn't exist
  const fs = require('fs');
  const logsDir = path.join(__dirname, '../logs');
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }

  systemLog('logging_initialized', {
    level: logger.level,
    transports: logger.transports.map(t => t.name)
  });
};

module.exports = {
  logger,
  auditLog,
  securityLog,
  systemLog,
  setupLogging
};
