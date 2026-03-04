const express = require('express');
const router = express.Router();
const db = require('../db');

// Trigger manual scan
router.post('/scan', async (req, res) => {
  try {
    const scanner = req.app.get('scanner');

    if (scanner.isScanning) {
      return res.status(409).json({ error: 'Scan already in progress' });
    }

    // Start scan asynchronously
    scanner.scan();

    res.json({ message: 'Scan started', network: scanner.network });
  } catch (err) {
    console.error('Error starting scan:', err);
    res.status(500).json({ error: 'Failed to start scan' });
  }
});

// Quick scan for Find Device feature (ping only, no DB writes)
router.post('/quick-scan', async (req, res) => {
  try {
    const scanner = req.app.get('scanner');
    const hosts = await scanner.quickScan();
    res.json({ hosts });
  } catch (err) {
    console.error('Error running quick scan:', err);
    res.status(500).json({ error: 'Failed to run quick scan' });
  }
});

// Stop current scan
router.post('/stop', (req, res) => {
  try {
    const scanner = req.app.get('scanner');
    if (scanner.isScanning) {
      scanner.abortScan();
      res.json({ message: 'Scan stopped' });
    } else {
      res.json({ message: 'No scan in progress' });
    }
  } catch (err) {
    console.error('Error stopping scan:', err);
    res.status(500).json({ error: 'Failed to stop scan' });
  }
});

// Get scan status
router.get('/status', async (req, res) => {
  try {
    const scanner = req.app.get('scanner');

    const lastScan = await db.query(`
      SELECT * FROM scan_history
      ORDER BY completed_at DESC
      LIMIT 1
    `);

    res.json({
      isScanning: scanner.isScanning,
      network: scanner.network,
      interval: scanner.interval,
      lastScan: lastScan.rows[0] || null
    });
  } catch (err) {
    console.error('Error fetching status:', err);
    res.status(500).json({ error: 'Failed to fetch status' });
  }
});

// Get scan history
router.get('/history', async (req, res) => {
  try {
    const { limit = 50 } = req.query;

    const result = await db.query(`
      SELECT * FROM scan_history
      ORDER BY completed_at DESC
      LIMIT $1
    `, [parseInt(limit)]);

    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching scan history:', err);
    res.status(500).json({ error: 'Failed to fetch scan history' });
  }
});

// Update scanner configuration
router.put('/config', async (req, res) => {
  try {
    const { network, interval } = req.body;
    const scanner = req.app.get('scanner');

    if (network) {
      scanner.network = network;
      await db.query(
        `INSERT INTO settings (key, value) VALUES ('scan_network', $1)
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = CURRENT_TIMESTAMP`,
        [JSON.stringify(network)]
      );
    }

    if (interval && interval >= 10000) { // Minimum 10 seconds
      scanner.interval = interval;
      scanner.stop();
      scanner.start();

      await db.query(
        `INSERT INTO settings (key, value) VALUES ('scan_interval_ms', $1)
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = CURRENT_TIMESTAMP`,
        [JSON.stringify(interval)]
      );
    }

    res.json({
      network: scanner.network,
      interval: scanner.interval
    });
  } catch (err) {
    console.error('Error updating config:', err);
    res.status(500).json({ error: 'Failed to update configuration' });
  }
});

module.exports = router;
