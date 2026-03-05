require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const clientRoutes = require('./routes/clients');
const scannerRoutes = require('./routes/scanner');
const settingsRoutes = require('./routes/settings');
const awsRoutes = require('./routes/aws');
const feedbackRoutes = require('./routes/feedback');
const NetworkScanner = require('./services/NetworkScanner');
const { startSshPoller } = require('./services/sshPoller');
const db = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.NODE_ENV === 'production' ? false : ['http://localhost:5173', 'http://localhost:3000'],
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// Make io available to routes
app.set('io', io);

// API Routes
app.use('/api/clients', clientRoutes);
app.use('/api/scanner', scannerRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/aws', awsRoutes);
app.use('/api/feedback', feedbackRoutes);

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../client/dist')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../client/dist/index.html'));
  });
}

// WebSocket connection handling
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });

  // Allow clients to request immediate scan
  socket.on('request-scan', async () => {
    console.log('Manual scan requested by client');
    const scanner = app.get('scanner');
    if (scanner) {
      await scanner.scan();
    }
  });
});

// Initialize scanner
const scanner = new NetworkScanner({
  network: process.env.SCAN_NETWORK || '10.0.0.0/24',
  interval: parseInt(process.env.SCAN_INTERVAL_MS) || 60000,
  nmapPath: process.env.NMAP_PATH || '/usr/bin/nmap'
}, io, db);

app.set('scanner', scanner);

// Start server
const PORT = process.env.PORT || 3001;

async function startServer() {
  try {
    // Test database connection
    await db.query('SELECT NOW()');
    console.log('Database connected successfully');

    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Monitoring network: ${process.env.SCAN_NETWORK || '10.0.0.0/24'}`);

      // Start network scanning
      scanner.start();

      // Start SSH session polling
      startSshPoller(io);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down...');
  scanner.stop();
  server.close(() => {
    db.pool.end();
    process.exit(0);
  });
});
