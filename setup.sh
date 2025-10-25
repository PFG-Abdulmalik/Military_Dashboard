#!/bin/bash

# Military Dashboard Setup Script
echo "🚀 Setting up Military Satellite Surveillance Dashboard..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 16+ first."
    exit 1
fi

# Check if PostgreSQL is installed
if ! command -v psql &> /dev/null; then
    echo "❌ PostgreSQL is not installed. Please install PostgreSQL 12+ first."
    exit 1
fi

# Check Node.js version
NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 16 ]; then
    echo "❌ Node.js version 16+ is required. Current version: $(node -v)"
    exit 1
fi

echo "✅ Prerequisites check passed"

# Install root dependencies
echo "📦 Installing root dependencies..."
npm install

# Install server dependencies
echo "📦 Installing server dependencies..."
cd server
npm install
cd ..

# Install client dependencies
echo "📦 Installing client dependencies..."
cd client
npm install
cd ..

# Create environment file if it doesn't exist
if [ ! -f "server/.env" ]; then
    echo "📝 Creating environment configuration..."
    cp server/env.example server/.env
    echo "⚠️  Please edit server/.env with your database credentials"
fi

# Create logs directory
mkdir -p server/logs

# Create uploads directory
mkdir -p server/uploads

echo "🎉 Setup completed successfully!"
echo ""
echo "Next steps:"
echo "1. Edit server/.env with your database credentials"
echo "2. Create PostgreSQL database: createdb military_dashboard"
echo "3. Enable PostGIS: psql military_dashboard -c 'CREATE EXTENSION IF NOT EXISTS postgis;'"
echo "4. Start the application: npm run dev"
echo ""
echo "For production deployment, see README.md"
