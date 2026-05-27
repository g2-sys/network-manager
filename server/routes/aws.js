const express = require('express');
const router = express.Router();
const AwsService = require('../services/AwsService');

let costCache = null;
let costCacheTime = 0;
const COST_CACHE_TTL = 60 * 60 * 1000; // 1 hour

function getAwsService() {
  const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY } = process.env;
  if (!AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY) return null;
  return new AwsService(AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY);
}

function getRegions() {
  const raw = process.env.AWS_REGIONS || 'us-east-1';
  return raw.split(',').map(r => r.trim()).filter(Boolean);
}

// POST /api/aws/verify-password
router.post('/verify-password', (req, res) => {
  const { password } = req.body;
  const expected = process.env.AWS_TAB_PASSWORD;
  if (!expected) return res.status(503).json({ error: 'AWS_TAB_PASSWORD not configured' });
  if (password === expected) {
    res.json({ ok: true });
  } else {
    res.status(401).json({ error: 'Incorrect password' });
  }
});

// GET /api/aws/instances
router.get('/instances', async (req, res) => {
  const aws = getAwsService();
  if (!aws) {
    return res.status(503).json({ error: 'AWS credentials not configured', unconfigured: true });
  }
  try {
    const instances = await aws.getInstances(getRegions());
    res.json(instances);
  } catch (err) {
    console.error('AWS DescribeInstances error:', err);
    res.status(500).json({ error: err.message || 'Failed to fetch AWS instances' });
  }
});

// POST /api/aws/instances/:region/:instanceId/start
router.post('/instances/:region/:instanceId/start', async (req, res) => {
  const aws = getAwsService();
  if (!aws) return res.status(503).json({ error: 'AWS credentials not configured' });
  const { region, instanceId } = req.params;
  try {
    const newState = await aws.startInstance(region, instanceId);
    const io = req.app.get('io');
    io.emit('aws-instance-updated', { instanceId, region, state: newState });
    res.json({ instanceId, region, state: newState });
  } catch (err) {
    console.error('AWS StartInstances error:', err);
    res.status(500).json({ error: err.message || 'Failed to start instance' });
  }
});

// POST /api/aws/instances/:region/:instanceId/stop
router.post('/instances/:region/:instanceId/stop', async (req, res) => {
  const aws = getAwsService();
  if (!aws) return res.status(503).json({ error: 'AWS credentials not configured' });
  const { region, instanceId } = req.params;
  try {
    const newState = await aws.stopInstance(region, instanceId);
    const io = req.app.get('io');
    io.emit('aws-instance-updated', { instanceId, region, state: newState });
    res.json({ instanceId, region, state: newState });
  } catch (err) {
    console.error('AWS StopInstances error:', err);
    res.status(500).json({ error: err.message || 'Failed to stop instance' });
  }
});

// POST /api/aws/instances/:region/:instanceId/force-stop
router.post('/instances/:region/:instanceId/force-stop', async (req, res) => {
  const aws = getAwsService();
  if (!aws) return res.status(503).json({ error: 'AWS credentials not configured' });
  const { region, instanceId } = req.params;
  try {
    const newState = await aws.forceStopInstance(region, instanceId);
    const io = req.app.get('io');
    io.emit('aws-instance-updated', { instanceId, region, state: newState });
    res.json({ instanceId, region, state: newState });
  } catch (err) {
    console.error('AWS ForceStop error:', err);
    res.status(500).json({ error: err.message || 'Failed to force stop instance' });
  }
});

// GET /api/aws/costs
router.get('/costs', async (req, res) => {
  const aws = getAwsService();
  if (!aws) return res.status(503).json({ error: 'AWS credentials not configured', unconfigured: true });

  if (costCache && Date.now() - costCacheTime < COST_CACHE_TTL) {
    return res.json(costCache);
  }

  try {
    const costs = await aws.getCosts();
    costCache = { ...costs, cachedAt: new Date().toISOString() };
    costCacheTime = Date.now();
    res.json(costCache);
  } catch (err) {
    console.error('AWS Cost Explorer error:', err);
    if (costCache) return res.json({ ...costCache, stale: true });
    res.status(500).json({ error: err.message || 'Cost Explorer unavailable', daily: null, weekly: null, monthly: null });
  }
});

module.exports = router;
