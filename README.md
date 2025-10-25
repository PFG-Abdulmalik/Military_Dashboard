# Military Satellite Surveillance Dashboard

A world-class, open-source, military-grade satellite surveillance dashboard built for strategic monitoring and intelligence analysis. This system provides military analysts with a secure, responsive, and visually compelling platform to observe and interpret satellite data from critical locations around the globe.

## 🚀 Features

### Core Capabilities
- **Interactive Geospatial Map**: Multi-basemap support (Satellite, Terrain, Hybrid, OpenStreetMap)
- **Global Search**: Powered by Nominatim geocoding API for worldwide location search
- **Real-time Satellite Data**: Integration with STAC and SentinelHub APIs
- **AI-Powered Analysis**: Machine learning-driven feature extraction and anomaly detection
- **Strategic Zone Management**: Define and monitor zones of interest, borders, and military installations
- **Real-time Alerting**: Instant notifications for detected anomalies and threats
- **Audit Logging**: Comprehensive tracking of all user actions and system events

### Security Features
- **Role-based Access Control**: Multi-level clearance system (Levels 1-5)
- **JWT Authentication**: Secure token-based authentication
- **HTTPS Encryption**: End-to-end encrypted communications
- **Rate Limiting**: Protection against abuse and DDoS attacks
- **Audit Trail**: Complete logging of user activities and system events

### Technical Features
- **Real-time Communication**: WebSocket-based live updates
- **Responsive Design**: Optimized for desktop and mobile devices
- **Modular Architecture**: Extensible design for future integrations
- **PostGIS Integration**: Advanced spatial queries and data storage
- **Modern UI/UX**: Clean, military-grade interface with TailwindCSS

## 🏗️ Architecture

### Backend (Node.js + Express)
- **RESTful API**: Comprehensive API endpoints for all functionality
- **PostgreSQL + PostGIS**: Spatial database with advanced geospatial capabilities
- **Socket.IO**: Real-time bidirectional communication
- **JWT Security**: Token-based authentication and authorization
- **Winston Logging**: Structured logging with audit trails
- **Rate Limiting**: Request throttling and security measures

### Frontend (React + TailwindCSS)
- **React 18**: Modern React with hooks and context
- **Leaflet Maps**: Interactive mapping with multiple basemaps
- **Real-time Updates**: Socket.IO client integration
- **Responsive Design**: Mobile-first approach
- **Context Management**: Centralized state management
- **Component Library**: Reusable UI components

## 📋 Prerequisites

- **Node.js** (v16 or higher)
- **PostgreSQL** (v12 or higher) with PostGIS extension
- **npm** or **yarn** package manager

## 🛠️ Installation

### 1. Clone the Repository
```bash
git clone <repository-url>
cd military-dashboard
```

### 2. Install Dependencies
```bash
# Install root dependencies
npm install

# Install server dependencies
cd server
npm install

# Install client dependencies
cd ../client
npm install
```

### 3. Database Setup
```bash
# Create PostgreSQL database
createdb military_dashboard

# Enable PostGIS extension
psql military_dashboard -c "CREATE EXTENSION IF NOT EXISTS postgis;"
```

### 4. Environment Configuration
```bash
# Copy environment template
cp server/env.example server/.env

# Edit server/.env with your configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=military_dashboard
DB_USER=your_username
DB_PASSWORD=your_password
JWT_SECRET=your-super-secret-jwt-key
```

### 5. Start the Application
```bash
# Start both server and client in development mode
npm run dev

# Or start individually:
# Server only
npm run server

# Client only
npm run client
```

## 🔧 Configuration

### Environment Variables

#### Server Configuration
- `NODE_ENV`: Environment (development/production)
- `PORT`: Server port (default: 5000)
- `CLIENT_URL`: Frontend URL for CORS

#### Database Configuration
- `DB_HOST`: PostgreSQL host
- `DB_PORT`: PostgreSQL port
- `DB_NAME`: Database name
- `DB_USER`: Database username
- `DB_PASSWORD`: Database password

#### Security Configuration
- `JWT_SECRET`: Secret key for JWT tokens
- `JWT_EXPIRES_IN`: Token expiration time

#### External APIs
- `SENTINELHUB_CLIENT_ID`: SentinelHub API client ID
- `SENTINELHUB_CLIENT_SECRET`: SentinelHub API client secret

## 🚀 Usage

### 1. User Registration
- Navigate to `/register` to create a new account
- Choose appropriate role (Analyst, Commander, Admin)
- Select clearance level (1-5)

### 2. Dashboard Overview
- View system statistics and recent activity
- Monitor alert status and system health
- Access quick actions and navigation

### 3. Interactive Map
- Switch between different basemaps
- Search for global locations
- View strategic zones and alerts
- Monitor satellite data points

### 4. Alert Management
- View and filter alerts by status/severity
- Acknowledge and resolve alerts
- Real-time notifications for new alerts

### 5. Satellite Data Analysis
- Process satellite imagery
- View AI-generated insights
- Monitor confidence scores
- Track anomaly detection

## 🔒 Security Considerations

### Authentication
- Multi-factor authentication support
- Session management and timeout
- Password complexity requirements
- Account lockout policies

### Authorization
- Role-based access control
- Clearance level restrictions
- Resource-specific permissions
- API endpoint protection

### Data Protection
- HTTPS enforcement
- Input validation and sanitization
- SQL injection prevention
- XSS protection

### Audit & Compliance
- Comprehensive audit logging
- User activity tracking
- System event monitoring
- Compliance reporting

## 🧪 Testing

```bash
# Run server tests
cd server
npm test

# Run client tests
cd client
npm test

# Run integration tests
npm run test:integration
```

## 📦 Deployment

### Production Build
```bash
# Build client for production
cd client
npm run build

# Start production server
cd ../server
NODE_ENV=production npm start
```

### Docker Deployment
```bash
# Build Docker image
docker build -t military-dashboard .

# Run with Docker Compose
docker-compose up -d
```

### Environment-Specific Configuration
- Configure SSL certificates for HTTPS
- Set up reverse proxy (nginx)
- Configure firewall rules
- Set up monitoring and logging

## 🔮 Future Enhancements

### Planned Features
- **Drone Integration**: Real-time drone feed integration
- **IoT Sensors**: Battlefield sensor network support
- **Threat Intelligence**: External threat intelligence APIs
- **Advanced Analytics**: Machine learning model improvements
- **Mobile App**: Native mobile application
- **API Extensions**: Additional satellite data sources

### Integration Opportunities
- **Battlefield Communications**: Military communication systems
- **Command & Control**: Integration with C2 systems
- **Intelligence Fusion**: Multi-source intelligence correlation
- **Mission Planning**: Operational planning tools

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests for new functionality
5. Submit a pull request

### Development Guidelines
- Follow ESLint configuration
- Write comprehensive tests
- Document new features
- Maintain security standards
- Follow military-grade coding practices

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

For support and questions:
- Create an issue in the repository
- Contact the development team
- Review the documentation
- Check the troubleshooting guide

## ⚠️ Disclaimer

This software is designed for authorized military and security personnel only. Users are responsible for compliance with all applicable laws and regulations. The developers assume no liability for misuse or unauthorized access.

---

**Military Dashboard Team**  
*Secure • Reliable • Mission-Critical*
