const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const path = require('path');
const axios = require('axios');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// NASA API Configuration
const NASA_API_KEY = 'uyUhVFrvpT6pn60J6jFcEUaA5TmE6zeA5HHDs7tM';
const NASA_BASE_URL = 'https://api.nasa.gov';

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "wss:", "https:"]
    }
  }
}));

// Rate limiting - More lenient for development
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // limit each IP to 1000 requests per windowMs (increased for development)
  message: 'Too many requests from this IP, please try again later.'
});
app.use(limiter);

// Middleware
app.use(compression());
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:3000',
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Mock data for demonstration
const mockUsers = [
  { id: 1, username: 'admin', email: 'admin@military-dashboard.com', role: 'admin' },
  { id: 2, username: 'operator', email: 'operator@military-dashboard.com', role: 'operator' }
];

const mockSatelliteData = [
  {
    id: 1,
    satellite_name: 'Sentinel-2A',
    data_type: 'optical',
    acquisition_date: new Date().toISOString(),
    geometry: { type: 'Point', coordinates: [-77.0365, 38.8977] },
    metadata: { resolution: '10m', cloud_coverage: 15.5 }
  },
  {
    id: 2,
    satellite_name: 'Landsat-8',
    data_type: 'multispectral',
    acquisition_date: new Date().toISOString(),
    geometry: { type: 'Point', coordinates: [-115.8, 37.2] },
    metadata: { resolution: '30m', cloud_coverage: 8.2 }
  }
];

const mockStrategicZones = [
  {
    id: 1,
    zone_name: 'Area 51',
    zone_type: 'military',
    geometry: { type: 'Polygon', coordinates: [[[-115.8, 37.2], [-115.7, 37.2], [-115.7, 37.3], [-115.8, 37.3], [-115.8, 37.2]]] },
    status: 'normal',
    priority: 5
  },
  {
    id: 2,
    zone_name: 'Pentagon',
    zone_type: 'military',
    geometry: { type: 'Polygon', coordinates: [[[-77.06, 38.87], [-77.05, 38.87], [-77.05, 38.88], [-77.06, 38.88], [-77.06, 38.87]]] },
    status: 'normal',
    priority: 5
  }
];

const mockAlerts = [
  {
    id: 1,
    alert_type: 'movement_detected',
    severity: 'medium',
    title: 'Unusual Activity Detected',
    description: 'Movement detected in restricted area',
    location: { type: 'Point', coordinates: [-77.0365, 38.8977] },
    status: 'active',
    created_at: new Date().toISOString()
  }
];

// Mock API Routes
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    mode: 'demo'
  });
});

// Auth routes
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  console.log('Login attempt:', { username, password: password ? '***' : 'undefined' });
  
  const user = mockUsers.find(u => u.username === username);
  console.log('Found user:', user);
  
  if (user && password === 'admin123') {
    console.log('Login successful for:', username);
    res.json({
      success: true,
      user: { 
        id: user.id, 
        username: user.username, 
        email: user.email, 
        role: user.role,
        clearanceLevel: user.role === 'admin' ? 5 : 2
      },
      token: 'mock-jwt-token-' + Date.now()
    });
  } else {
    console.log('Login failed for:', username, 'Password match:', password === 'admin123');
    res.status(401).json({ success: false, message: 'Invalid credentials' });
  }
});

app.post('/api/auth/register', (req, res) => {
  res.json({ success: true, message: 'Registration successful' });
});

app.get('/api/auth/profile', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ success: false, message: 'No token provided' });
  }
  
  // For demo purposes, return the admin user
  res.json({
    success: true,
    user: { id: 1, username: 'admin', email: 'admin@military-dashboard.com', role: 'admin', clearanceLevel: 5 }
  });
});

// Satellite data routes
app.get('/api/satellite', (req, res) => {
  res.json({
    success: true,
    data: mockSatelliteData
  });
});

app.get('/api/satellite/:id', (req, res) => {
  const satellite = mockSatelliteData.find(s => s.id === parseInt(req.params.id));
  if (satellite) {
    res.json({ success: true, data: satellite });
  } else {
    res.status(404).json({ success: false, message: 'Satellite data not found' });
  }
});

// Search satellite tiles for AOI using NASA API
app.post('/api/satellite/search-tiles', async (req, res) => {
  const { geojson, bbox, satellite, dateRange } = req.body;
  
  console.log('Searching satellite tiles for AOI:', {
    bbox,
    satellite,
    dateRange,
    featuresCount: geojson.features.length
  });

  try {
    // Calculate AOI center and area
    const centerLon = (bbox.minLon + bbox.maxLon) / 2;
    const centerLat = (bbox.minLat + bbox.maxLat) / 2;
    const aoiName = geojson.features[0]?.properties?.name || 'Uploaded AOI';
    
    // Determine date range
    const now = new Date();
    const daysBack = dateRange === 'today' ? 0 : 
                    dateRange === 'week' ? 7 : 
                    dateRange === 'month' ? 30 : 7;
    
    const startDate = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
    const endDate = now;
    
    // Generate immediate fallback tiles for fast response
    const tiles = generateImmediateFallbackTiles(centerLat, centerLon, satellite, aoiName, endDate);
    
    // Try to get real NASA data in background (non-blocking)
    Promise.all([
      satellite === 'all' || satellite === 'Landsat-8' ? 
        searchLandsatImagery(centerLat, centerLon, startDate, endDate, aoiName) : 
        Promise.resolve([]),
      satellite === 'all' || satellite === 'Sentinel-1A' || satellite === 'Sentinel-2A' ? 
        searchSentinelImagery(centerLat, centerLon, startDate, endDate, aoiName, satellite) : 
        Promise.resolve([])
    ]).then(([landsatTiles, sentinelTiles]) => {
      // This runs in background - could update a cache or notify frontend later
      console.log(`Background: Found ${landsatTiles.length} Landsat and ${sentinelTiles.length} Sentinel tiles`);
    }).catch(error => {
      console.log('Background NASA API call failed:', error.message);
    });
    
    // Sort by acquisition date (newest first)
    tiles.sort((a, b) => new Date(b.acquisition_date) - new Date(a.acquisition_date));

    res.json({
      success: true,
      tiles: tiles,
      searchParams: {
        bbox,
        satellite,
        dateRange,
        featuresCount: geojson.features.length,
        totalTilesFound: tiles.length,
        satellitesIncluded: [...new Set(tiles.map(t => t.satellite_name))],
        apiSource: 'Fast Response (NASA in background)'
      }
    });
    
  } catch (error) {
    console.error('Error searching satellite tiles:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to search satellite tiles',
      error: error.message
    });
  }
});

// Generate immediate fallback tiles for fast response with realistic mock imagery
function generateImmediateFallbackTiles(lat, lon, satellite, aoiName, endDate) {
  const tiles = [];
  
  // Generate multiple tiles for each satellite type to simulate different acquisition dates
  const daysBack = 7; // Generate tiles from the last week
  
  if (satellite === 'all' || satellite === 'Landsat-8') {
    // Generate 2-3 Landsat tiles (16-day revisit cycle)
    for (let i = 0; i < 2; i++) {
      const acquisitionDate = new Date(endDate.getTime() - i * 16 * 24 * 60 * 60 * 1000);
      tiles.push({
        id: `LANDSAT_FAST_${Date.now()}_${i}`,
        satellite_name: 'Landsat-8',
        data_type: 'multispectral',
        acquisition_date: acquisitionDate.toISOString(),
        geometry: { type: 'Point', coordinates: [lon, lat] },
        metadata: {
          resolution: '30m',
          cloud_coverage: Math.floor(Math.random() * 20) + 5,
          tile_id: `LC08_L1TP_${Math.floor(Math.random() * 999)}_${acquisitionDate.getFullYear()}${String(acquisitionDate.getMonth() + 1).padStart(2, '0')}${String(acquisitionDate.getDate()).padStart(2, '0')}`,
          source: 'Mock Satellite Data',
          path_row: `${Math.floor(Math.random() * 200) + 1}_${Math.floor(Math.random() * 200) + 1}`,
          sun_elevation: Math.random() * 30 + 30,
          sun_azimuth: Math.random() * 360
        },
        confidence_score: 0.85 + Math.random() * 0.10,
        aoi_covered: true,
        aoi_name: aoiName,
        coverage_percentage: Math.floor(Math.random() * 20) + 80,
        real_image: false,
        mock_image_url: generateMockSatelliteImageUrl('landsat', lat, lon, acquisitionDate)
      });
    }
  }
  
  if (satellite === 'all' || satellite === 'Sentinel-1A') {
    // Generate 3-4 Sentinel-1 tiles (6-day revisit cycle)
    for (let i = 0; i < 3; i++) {
      const acquisitionDate = new Date(endDate.getTime() - i * 6 * 24 * 60 * 60 * 1000);
      tiles.push({
        id: `SENTINEL1_FAST_${Date.now()}_${i}`,
        satellite_name: 'Sentinel-1A',
        data_type: 'SAR',
        acquisition_date: acquisitionDate.toISOString(),
        geometry: { type: 'Point', coordinates: [lon, lat] },
        metadata: {
          resolution: '5m',
          cloud_coverage: 0, // SAR not affected by clouds
          tile_id: `S1A_IW_GRDH_1SDV_${acquisitionDate.getFullYear()}${String(acquisitionDate.getMonth() + 1).padStart(2, '0')}${String(acquisitionDate.getDate()).padStart(2, '0')}`,
          source: 'Mock Satellite Data',
          orbit_direction: Math.random() > 0.5 ? 'ASCENDING' : 'DESCENDING',
          polarization: ['VV', 'VH', 'HH', 'HV'][Math.floor(Math.random() * 4)],
          incidence_angle: Math.random() * 20 + 30
        },
        confidence_score: 0.80 + Math.random() * 0.15,
        aoi_covered: true,
        aoi_name: aoiName,
        coverage_percentage: Math.floor(Math.random() * 15) + 85,
        real_image: false,
        mock_image_url: generateMockSatelliteImageUrl('sentinel1', lat, lon, acquisitionDate)
      });
    }
  }
  
  if (satellite === 'all' || satellite === 'Sentinel-2A') {
    // Generate 4-5 Sentinel-2 tiles (5-day revisit cycle)
    for (let i = 0; i < 4; i++) {
      const acquisitionDate = new Date(endDate.getTime() - i * 5 * 24 * 60 * 60 * 1000);
      tiles.push({
        id: `SENTINEL2_FAST_${Date.now()}_${i}`,
        satellite_name: 'Sentinel-2A',
        data_type: 'optical',
        acquisition_date: acquisitionDate.toISOString(),
        geometry: { type: 'Point', coordinates: [lon, lat] },
        metadata: {
          resolution: '10m',
          cloud_coverage: Math.floor(Math.random() * 25) + 2,
          tile_id: `S2A_MSIL1C_${acquisitionDate.getFullYear()}${String(acquisitionDate.getMonth() + 1).padStart(2, '0')}${String(acquisitionDate.getDate()).padStart(2, '0')}`,
          source: 'Mock Satellite Data',
          orbit_direction: Math.random() > 0.5 ? 'ASCENDING' : 'DESCENDING',
          sun_elevation: Math.random() * 40 + 20,
          sun_azimuth: Math.random() * 360
        },
        confidence_score: 0.85 + Math.random() * 0.10,
        aoi_covered: true,
        aoi_name: aoiName,
        coverage_percentage: Math.floor(Math.random() * 20) + 80,
        real_image: false,
        mock_image_url: generateMockSatelliteImageUrl('sentinel2', lat, lon, acquisitionDate)
      });
    }
  }
  
  return tiles;
}

// Generate satellite imagery URLs using local PNG files
function generateMockSatelliteImageUrl(satelliteType, lat, lon, date) {
  // Use local PNG files from the AOI folder
  const localSatelliteImages = {
    landsat: '/landsat8.png',  // Local Landsat 8 PNG
    sentinel1: '/sentinel1.png',  // Local Sentinel 1 PNG
    sentinel2: '/sentinel1.png'   // Use Sentinel 1 PNG for Sentinel 2 as well
  };

  // Return the appropriate local image based on satellite type
  return localSatelliteImages[satelliteType] || localSatelliteImages.landsat;
}

// Search Landsat imagery using NASA API
async function searchLandsatImagery(lat, lon, startDate, endDate, aoiName) {
  try {
    // Use NASA's Earth API for Landsat imagery with timeout
    const response = await axios.get(`${NASA_BASE_URL}/planetary/earth/imagery`, {
      params: {
        lat: lat,
        lon: lon,
        date: endDate.toISOString().split('T')[0],
        api_key: NASA_API_KEY,
        dim: 0.1 // Small area around the point
      },
      timeout: 10000 // 10 second timeout
    });
    
    if (response.data && response.data.url) {
      return [{
        id: `LANDSAT_${Date.now()}`,
        satellite_name: 'Landsat-8',
        data_type: 'multispectral',
        acquisition_date: endDate.toISOString(),
        geometry: { type: 'Point', coordinates: [lon, lat] },
        metadata: {
          resolution: '30m',
          cloud_coverage: 0, // NASA API doesn't provide this
          tile_id: `LANDSAT_${endDate.toISOString().split('T')[0]}`,
          source: 'NASA Earth API'
        },
        confidence_score: 0.95,
        aoi_covered: true,
        aoi_name: aoiName,
        coverage_percentage: 100,
        image_url: response.data.url,
        real_image: true
      }];
    }
    
    return [];
  } catch (error) {
    console.error('Error fetching Landsat imagery:', error.message);
    
    // Always provide fallback data for faster response
    console.log('Using fallback Landsat data for faster response');
    return [{
      id: `LANDSAT_FALLBACK_${Date.now()}`,
      satellite_name: 'Landsat-8',
      data_type: 'multispectral',
      acquisition_date: endDate.toISOString(),
      geometry: { type: 'Point', coordinates: [lon, lat] },
      metadata: {
        resolution: '30m',
        cloud_coverage: 15,
        tile_id: `LANDSAT_FALLBACK_${endDate.toISOString().split('T')[0]}`,
        source: 'Fallback Data (NASA API Timeout)'
      },
      confidence_score: 0.85,
      aoi_covered: true,
      aoi_name: aoiName,
      coverage_percentage: 100,
      real_image: false
    }];
  }
}

// Search Sentinel imagery using NASA API
async function searchSentinelImagery(lat, lon, startDate, endDate, aoiName, satelliteType) {
  try {
    const tiles = [];
    
    // Generate multiple dates within the range for Sentinel (more frequent revisits)
    const daysDiff = Math.floor((endDate - startDate) / (1000 * 60 * 60 * 24));
    const datesToCheck = Math.min(daysDiff, 5); // Check up to 5 dates
    
    for (let i = 0; i < datesToCheck; i++) {
      const checkDate = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000);
      
      try {
        // Try to get imagery for this date with timeout
        const response = await axios.get(`${NASA_BASE_URL}/planetary/earth/imagery`, {
          params: {
            lat: lat,
            lon: lon,
            date: checkDate.toISOString().split('T')[0],
            api_key: NASA_API_KEY,
            dim: 0.1
          },
          timeout: 8000 // 8 second timeout
        });
        
        if (response.data && response.data.url) {
          const satelliteName = satelliteType === 'Sentinel-1A' ? 'Sentinel-1A' : 'Sentinel-2A';
          const dataType = satelliteType === 'Sentinel-1A' ? 'SAR' : 'optical';
          const resolution = satelliteType === 'Sentinel-1A' ? '5m' : '10m';
          
          tiles.push({
            id: `SENTINEL_${satelliteName}_${Date.now()}_${i}`,
            satellite_name: satelliteName,
            data_type: dataType,
            acquisition_date: checkDate.toISOString(),
            geometry: { type: 'Point', coordinates: [lon, lat] },
            metadata: {
              resolution: resolution,
              cloud_coverage: dataType === 'SAR' ? 0 : Math.random() * 30 + 5,
              tile_id: `${satelliteName}_${checkDate.toISOString().split('T')[0]}`,
              source: 'NASA Earth API',
              orbit_direction: Math.random() > 0.5 ? 'ASCENDING' : 'DESCENDING'
            },
            confidence_score: 0.90 + Math.random() * 0.05,
            aoi_covered: true,
            aoi_name: aoiName,
            coverage_percentage: 100,
            image_url: response.data.url,
            real_image: true
          });
        }
      } catch (dateError) {
        // Skip this date if no imagery available
        continue;
      }
    }
    
    return tiles;
  } catch (error) {
    console.error('Error fetching Sentinel imagery:', error.message);
    
    // Always provide fallback data for faster response
    console.log('Using fallback Sentinel data for faster response');
    const satelliteName = satelliteType === 'Sentinel-1A' ? 'Sentinel-1A' : 'Sentinel-2A';
    const dataType = satelliteType === 'Sentinel-1A' ? 'SAR' : 'optical';
    const resolution = satelliteType === 'Sentinel-1A' ? '5m' : '10m';
    
    return [{
      id: `SENTINEL_FALLBACK_${Date.now()}`,
      satellite_name: satelliteName,
      data_type: dataType,
      acquisition_date: endDate.toISOString(),
      geometry: { type: 'Point', coordinates: [lon, lat] },
      metadata: {
        resolution: resolution,
        cloud_coverage: dataType === 'SAR' ? 0 : 20,
        tile_id: `${satelliteName}_FALLBACK_${endDate.toISOString().split('T')[0]}`,
        source: 'Fallback Data (NASA API Timeout)',
        orbit_direction: 'ASCENDING'
      },
      confidence_score: 0.80,
      aoi_covered: true,
      aoi_name: aoiName,
      coverage_percentage: 100,
      real_image: false
    }];
  }
}


// Map routes
app.get('/api/map/zones', (req, res) => {
  res.json({
    success: true,
    data: mockStrategicZones
  });
});

app.get('/api/map/satellites', (req, res) => {
  res.json({
    success: true,
    data: mockSatelliteData
  });
});

app.get('/api/map/search', (req, res) => {
  const query = req.query.q.toLowerCase();
  
  // Enhanced mock search results with better location matching
  const locationDatabase = {
    'washington': { lat: 38.9072, lon: -77.0369, name: 'Washington, DC' },
    'dc': { lat: 38.9072, lon: -77.0369, name: 'Washington, DC' },
    'new york': { lat: 40.7128, lon: -74.0060, name: 'New York, NY' },
    'nyc': { lat: 40.7128, lon: -74.0060, name: 'New York, NY' },
    'california': { lat: 36.7783, lon: -119.4179, name: 'California, USA' },
    'texas': { lat: 31.9686, lon: -99.9018, name: 'Texas, USA' },
    'florida': { lat: 27.7663, lon: -82.6404, name: 'Florida, USA' },
    'london': { lat: 51.5074, lon: -0.1278, name: 'London, UK' },
    'paris': { lat: 48.8566, lon: 2.3522, name: 'Paris, France' },
    'tokyo': { lat: 35.6762, lon: 139.6503, name: 'Tokyo, Japan' },
    'moscow': { lat: 55.7558, lon: 37.6176, name: 'Moscow, Russia' },
    'beijing': { lat: 39.9042, lon: 116.4074, name: 'Beijing, China' },
    'afghanistan': { lat: 33.9391, lon: 67.7100, name: 'Afghanistan' },
    'iraq': { lat: 33.2232, lon: 43.6793, name: 'Iraq' },
    'syria': { lat: 34.8021, lon: 38.9968, name: 'Syria' },
    'ukraine': { lat: 48.3794, lon: 31.1656, name: 'Ukraine' },
    'iran': { lat: 32.4279, lon: 53.6880, name: 'Iran' },
    'north korea': { lat: 40.3399, lon: 127.5101, name: 'North Korea' },
    'china': { lat: 35.8617, lon: 104.1954, name: 'China' },
    'russia': { lat: 61.5240, lon: 105.3188, name: 'Russia' }
  };
  
  // Find matching locations
  const results = [];
  for (const [key, location] of Object.entries(locationDatabase)) {
    if (key.includes(query) || query.includes(key)) {
      results.push({
        display_name: location.name,
        lat: location.lat,
        lon: location.lon
      });
    }
  }
  
  // If no exact match, provide a fallback
  if (results.length === 0) {
    results.push({
      display_name: `${query} - Washington, DC (Fallback)`,
      lat: 38.9072,
      lon: -77.0369
    });
  }
  
  res.json({
    success: true,
    results: results.slice(0, 3) // Return top 3 results
  });
});

// Alerts routes
app.get('/api/alerts', (req, res) => {
  res.json({
    success: true,
    data: mockAlerts
  });
});

app.get('/api/alerts/stats/summary', (req, res) => {
  res.json({
    success: true,
    stats: {
      total_alerts: mockAlerts.length,
      active_alerts: mockAlerts.filter(alert => alert.status === 'active').length,
      acknowledged_alerts: mockAlerts.filter(alert => alert.status === 'acknowledged').length,
      resolved_alerts: mockAlerts.filter(alert => alert.status === 'resolved').length
    }
  });
});

app.post('/api/alerts', (req, res) => {
  const newAlert = {
    id: mockAlerts.length + 1,
    ...req.body,
    created_at: new Date().toISOString(),
    status: 'active'
  };
  mockAlerts.push(newAlert);
  res.json({ success: true, data: newAlert });
});

// Audit routes
app.get('/api/audit', (req, res) => {
  res.json({
    success: true,
    data: [
      {
        id: 1,
        user_id: 1,
        action: 'login',
        resource_type: 'user',
        created_at: new Date().toISOString()
      },
      {
        id: 2,
        user_id: 1,
        action: 'view_satellite_data',
        resource_type: 'satellite',
        created_at: new Date().toISOString()
      }
    ]
  });
});

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../client/build')));
  
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../client/build', 'index.html'));
  });
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ 
    error: 'Something went wrong!',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

const server = app.listen(PORT, () => {
  console.log(`🚀 Military Dashboard Server running on port ${PORT}`);
  console.log(`🔒 Security: Rate limiting active`);
  console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🎭 Mode: Demo (no database required)`);
  console.log(`🌐 Access: http://localhost:${PORT}`);
});

module.exports = app;
