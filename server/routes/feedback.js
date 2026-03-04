const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const router = express.Router();
const FEEDBACK_FILE = path.join(__dirname, '../../feedback/feedback.json');

function readFeedback() {
  try {
    return JSON.parse(fs.readFileSync(FEEDBACK_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function writeFeedback(entries) {
  fs.writeFileSync(FEEDBACK_FILE, JSON.stringify(entries, null, 2), 'utf8');
}

// GET /api/feedback
router.get('/', (req, res) => {
  const entries = readFeedback();
  // backfill dismissed field for older entries that don't have it
  res.json(entries.map(e => ({ dismissed: false, ...e })));
});

// PATCH /api/feedback/:id  — toggle dismissed
router.patch('/:id', (req, res) => {
  const entries = readFeedback();
  const idx = entries.findIndex(e => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  entries[idx] = { dismissed: false, ...entries[idx], ...req.body };
  writeFeedback(entries);
  res.json(entries[idx]);
});

// POST /api/feedback
router.post('/', (req, res) => {
  const { type, message, name } = req.body;

  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'Message is required' });
  }

  const validTypes = ['bug', 'feature', 'general'];
  if (!validTypes.includes(type)) {
    return res.status(400).json({ error: 'Invalid type' });
  }

  const entry = {
    id: uuidv4(),
    type,
    message: message.trim(),
    name: name?.trim() || null,
    timestamp: new Date().toISOString(),
    dismissed: false,
  };

  const existing = readFeedback();
  existing.push(entry);
  writeFeedback(existing);

  console.log(`[Feedback] New ${type} from ${entry.name || 'anonymous'}: ${entry.message.slice(0, 60)}`);
  res.json({ ok: true, id: entry.id });
});

module.exports = router;
