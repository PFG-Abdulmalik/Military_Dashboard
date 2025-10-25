const express = require('express');
const Joi = require('joi');
const { pool } = require('../config/database');
const { 
  generateToken, 
  hashPassword, 
  comparePassword,
  authenticateToken,
  auditLog 
} = require('../config/auth');

const router = express.Router();

// Validation schemas
const registerSchema = Joi.object({
  username: Joi.string().alphanum().min(3).max(30).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).pattern(new RegExp('^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#\$%\^&\*])')).required(),
  role: Joi.string().valid('analyst', 'commander', 'admin').default('analyst'),
  clearanceLevel: Joi.number().integer().min(1).max(5).default(1)
});

const loginSchema = Joi.object({
  username: Joi.string().required(),
  password: Joi.string().required()
});

// Register new user
router.post('/register', async (req, res) => {
  try {
    const { error, value } = registerSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { username, email, password, role, clearanceLevel } = value;

    // Check if user already exists
    const existingUser = await pool.query(
      'SELECT id FROM users WHERE username = $1 OR email = $2',
      [username, email]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({ error: 'Username or email already exists' });
    }

    // Hash password and create user
    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      `INSERT INTO users (username, email, password_hash, role, clearance_level)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, username, email, role, clearance_level`,
      [username, email, passwordHash, role, clearanceLevel]
    );

    const user = result.rows[0];
    const token = generateToken(user.id, user.username, user.role, user.clearance_level);

    // Audit log
    auditLog(user.id, 'user_registered', 'user', user.id, {
      ip_address: req.ip,
      user_agent: req.get('User-Agent')
    });

    res.status(201).json({
      message: 'User registered successfully',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        clearanceLevel: user.clearance_level
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Login user
router.post('/login', async (req, res) => {
  try {
    const { error, value } = loginSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { username, password } = value;

    // Find user
    const result = await pool.query(
      'SELECT id, username, email, password_hash, role, clearance_level, is_active FROM users WHERE username = $1',
      [username]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = result.rows[0];

    if (!user.is_active) {
      return res.status(401).json({ error: 'Account is deactivated' });
    }

    // Verify password
    const isValidPassword = await comparePassword(password, user.password_hash);
    if (!isValidPassword) {
      auditLog(null, 'failed_login_attempt', 'auth', null, {
        username,
        ip_address: req.ip,
        user_agent: req.get('User-Agent')
      });
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Update last login
    await pool.query(
      'UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );

    // Generate token
    const token = generateToken(user.id, user.username, user.role, user.clearance_level);

    // Audit log
    auditLog(user.id, 'user_login', 'auth', null, {
      ip_address: req.ip,
      user_agent: req.get('User-Agent')
    });

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        clearanceLevel: user.clearance_level
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get current user profile
router.get('/profile', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, username, email, role, clearance_level, created_at, last_login FROM users WHERE id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user: result.rows[0] });
  } catch (error) {
    console.error('Profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update user profile
router.put('/profile', authenticateToken, async (req, res) => {
  try {
    const { email } = req.body;
    
    if (!email || !Joi.string().email().validate(email).error) {
      return res.status(400).json({ error: 'Valid email required' });
    }

    const result = await pool.query(
      'UPDATE users SET email = $1 WHERE id = $2 RETURNING id, username, email, role, clearance_level',
      [email, req.user.id]
    );

    auditLog(req.user.id, 'profile_updated', 'user', req.user.id);

    res.json({ 
      message: 'Profile updated successfully',
      user: result.rows[0]
    });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Logout (client-side token removal, but we log it)
router.post('/logout', authenticateToken, async (req, res) => {
  try {
    auditLog(req.user.id, 'user_logout', 'auth', null, {
      ip_address: req.ip,
      user_agent: req.get('User-Agent')
    });

    res.json({ message: 'Logout successful' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
