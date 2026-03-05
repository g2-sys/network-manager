const express = require('express');
const router = express.Router();
const db = require('../db');

// Get all clients
router.get('/', async (req, res) => {
  try {
    const { status, known, search } = req.query;

    let query = `
      SELECT c.*,
        (SELECT json_agg(json_build_object(
          'port', cp.port,
          'protocol', cp.protocol,
          'service', cp.service,
          'version', cp.version
        )) FROM client_ports cp WHERE cp.client_id = c.id) as ports,
        (SELECT username FROM ssh_sessions
         WHERE client_id = c.id AND is_active = true
         LIMIT 1) as ssh_session_user
      FROM clients c
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (status === 'online') {
      query += ` AND c.is_online = true`;
    } else if (status === 'offline') {
      query += ` AND c.is_online = false`;
    }

    if (known === 'true') {
      query += ` AND c.is_known = true`;
    } else if (known === 'false') {
      query += ` AND c.is_known = false`;
    }

    if (search) {
      query += ` AND (
        c.ip_address::text ILIKE $${paramIndex} OR
        c.mac_address ILIKE $${paramIndex} OR
        c.hostname ILIKE $${paramIndex} OR
        c.friendly_name ILIKE $${paramIndex} OR
        c.vendor ILIKE $${paramIndex} OR
        c.owner ILIKE $${paramIndex}
      )`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    query += ' ORDER BY c.is_online DESC, c.last_seen DESC';

    const result = await db.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching clients:', err);
    res.status(500).json({ error: 'Failed to fetch clients' });
  }
});

// Get single client
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const clientResult = await db.query(
      `SELECT c.*,
        (SELECT json_agg(json_build_object(
          'port', cp.port,
          'protocol', cp.protocol,
          'service', cp.service,
          'version', cp.version
        ) ORDER BY cp.port) FROM client_ports cp WHERE cp.client_id = c.id) as ports,
        (SELECT username FROM ssh_sessions
         WHERE client_id = c.id AND is_active = true
         LIMIT 1) as ssh_session_user
       FROM clients c WHERE c.id = $1`,
      [id]
    );

    if (clientResult.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }

    // Get recent status history
    const historyResult = await db.query(
      `SELECT status, ip_address, recorded_at
       FROM client_status_history
       WHERE client_id = $1
       ORDER BY recorded_at DESC
       LIMIT 50`,
      [id]
    );

    const client = clientResult.rows[0];
    client.status_history = historyResult.rows;

    res.json(client);
  } catch (err) {
    console.error('Error fetching client:', err);
    res.status(500).json({ error: 'Failed to fetch client' });
  }
});

// Update client (user-editable fields)
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      friendly_name,
      device_type,
      location,
      owner,
      notes,
      icon,
      is_known,
      is_favorite,
      connection_type,
      aws_instance_id
    } = req.body;

    const result = await db.query(
      `UPDATE clients SET
        friendly_name = COALESCE($1, friendly_name),
        device_type = COALESCE($2, device_type),
        location = COALESCE($3, location),
        owner = COALESCE($4, owner),
        notes = COALESCE($5, notes),
        icon = COALESCE($6, icon),
        is_known = COALESCE($7, is_known),
        is_favorite = COALESCE($8, is_favorite),
        connection_type = COALESCE($9, connection_type),
        aws_instance_id = $10
       WHERE id = $11
       RETURNING *`,
      [friendly_name, device_type, location, owner, notes, icon, is_known, is_favorite, connection_type, aws_instance_id ?? null, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }

    // Emit update event
    const io = req.app.get('io');
    io.emit('client-updated', result.rows[0]);

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error updating client:', err);
    res.status(500).json({ error: 'Failed to update client' });
  }
});

// Delete client
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await db.query(
      'DELETE FROM clients WHERE id = $1 RETURNING id',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }

    // Emit delete event
    const io = req.app.get('io');
    io.emit('client-deleted', { id });

    res.json({ success: true, id });
  } catch (err) {
    console.error('Error deleting client:', err);
    res.status(500).json({ error: 'Failed to delete client' });
  }
});

// Get client status history
router.get('/:id/history', async (req, res) => {
  try {
    const { id } = req.params;
    const { limit = 100 } = req.query;

    const result = await db.query(
      `SELECT status, ip_address, recorded_at
       FROM client_status_history
       WHERE client_id = $1
       ORDER BY recorded_at DESC
       LIMIT $2`,
      [id, parseInt(limit)]
    );

    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching history:', err);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

// Get SSH sessions for a client
router.get('/:id/ssh-sessions', async (req, res) => {
  try {
    const { id } = req.params;

    const [activeResult, historyResult] = await Promise.all([
      db.query(
        `SELECT id, username, terminal, connected_from, detected_at
         FROM ssh_sessions
         WHERE client_id = $1 AND is_active = true
         ORDER BY detected_at DESC`,
        [id]
      ),
      db.query(
        `SELECT id, username, terminal, connected_from, detected_at, ended_at, is_active
         FROM ssh_sessions
         WHERE client_id = $1
         ORDER BY detected_at DESC
         LIMIT 50`,
        [id]
      )
    ]);

    res.json({ active: activeResult.rows, history: historyResult.rows });
  } catch (err) {
    console.error('Error fetching SSH sessions:', err);
    res.status(500).json({ error: 'Failed to fetch SSH sessions' });
  }
});

// Rescan a specific client
router.post('/:id/rescan', async (req, res) => {
  try {
    const { id } = req.params;

    const clientResult = await db.query('SELECT * FROM clients WHERE id = $1', [id]);

    if (clientResult.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }

    const client = clientResult.rows[0];
    const scanner = req.app.get('scanner');

    // Run detailed scan
    const details = await scanner.scanSingleHost(client.ip_address);

    // Update ports in database
    for (const port of details.ports) {
      await db.query(
        `INSERT INTO client_ports (client_id, port, protocol, service, version)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (client_id, port, protocol)
         DO UPDATE SET service = $4, version = $5, discovered_at = CURRENT_TIMESTAMP`,
        [id, port.port, port.protocol, port.service, port.version]
      );
    }

    // Fetch updated client
    const updatedResult = await db.query(
      `SELECT c.*,
        (SELECT json_agg(json_build_object(
          'port', cp.port,
          'protocol', cp.protocol,
          'service', cp.service,
          'version', cp.version
        ) ORDER BY cp.port) FROM client_ports cp WHERE cp.client_id = c.id) as ports
       FROM clients c WHERE c.id = $1`,
      [id]
    );

    const io = req.app.get('io');
    io.emit('client-updated', updatedResult.rows[0]);

    res.json(updatedResult.rows[0]);
  } catch (err) {
    console.error('Error rescanning client:', err);
    res.status(500).json({ error: 'Failed to rescan client' });
  }
});

// Resolve hostname for a specific client
router.post('/:id/resolve-hostname', async (req, res) => {
  try {
    const { id } = req.params;

    const clientResult = await db.query('SELECT * FROM clients WHERE id = $1', [id]);

    if (clientResult.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found' });
    }

    const client = clientResult.rows[0];
    const scanner = req.app.get('scanner');

    // Try to resolve hostname
    const hostname = await scanner.resolveHostname(client.ip_address);

    if (hostname) {
      // Update the client's hostname
      await db.query(
        'UPDATE clients SET hostname = $1 WHERE id = $2',
        [hostname, id]
      );

      // Fetch updated client
      const updatedResult = await db.query(
        `SELECT c.*,
          (SELECT json_agg(json_build_object(
            'port', cp.port,
            'protocol', cp.protocol,
            'service', cp.service,
            'version', cp.version
          ) ORDER BY cp.port) FROM client_ports cp WHERE cp.client_id = c.id) as ports
         FROM clients c WHERE c.id = $1`,
        [id]
      );

      const io = req.app.get('io');
      io.emit('client-updated', updatedResult.rows[0]);

      res.json({ success: true, hostname, client: updatedResult.rows[0] });
    } else {
      res.json({ success: false, message: 'Could not resolve hostname', hostname: null });
    }
  } catch (err) {
    console.error('Error resolving hostname:', err);
    res.status(500).json({ error: 'Failed to resolve hostname' });
  }
});

// Resolve hostnames for all clients without hostnames
router.post('/resolve-all-hostnames', async (req, res) => {
  try {
    const scanner = req.app.get('scanner');
    const io = req.app.get('io');

    // Get all online clients without hostnames
    const clientsResult = await db.query(
      'SELECT * FROM clients WHERE hostname IS NULL AND is_online = true'
    );

    const results = {
      total: clientsResult.rows.length,
      resolved: 0,
      failed: 0
    };

    for (const client of clientsResult.rows) {
      try {
        const hostname = await scanner.resolveHostname(client.ip_address);

        if (hostname) {
          await db.query(
            'UPDATE clients SET hostname = $1 WHERE id = $2',
            [hostname, client.id]
          );
          results.resolved++;

          // Emit update
          io.emit('client-updated', { ...client, hostname });
        } else {
          results.failed++;
        }
      } catch (err) {
        results.failed++;
      }
    }

    res.json(results);
  } catch (err) {
    console.error('Error resolving hostnames:', err);
    res.status(500).json({ error: 'Failed to resolve hostnames' });
  }
});

// Get stats summary
router.get('/stats/summary', async (req, res) => {
  try {
    const stats = await db.query(`
      SELECT
        COUNT(*) as total_clients,
        COUNT(*) FILTER (WHERE is_online = true) as online_clients,
        COUNT(*) FILTER (WHERE is_known = true) as known_clients,
        COUNT(*) FILTER (WHERE is_known = false AND first_seen > NOW() - INTERVAL '24 hours') as new_today
      FROM clients
    `);

    const recentScans = await db.query(`
      SELECT * FROM scan_history
      ORDER BY completed_at DESC
      LIMIT 10
    `);

    res.json({
      ...stats.rows[0],
      recent_scans: recentScans.rows
    });
  } catch (err) {
    console.error('Error fetching stats:', err);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Generate SSH config for selected clients
router.post('/ssh-config', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'ids array is required' });
    }

    function slugify(str) {
      return str.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9._-]/g, '');
    }

    function hostAlias(client) {
      return slugify(client.friendly_name || client.hostname || client.ip_address);
    }

    const placeholders = ids.map((_, i) => `$${i + 1}`).join(',');
    const result = await db.query(
      `SELECT id, ip_address, hostname, friendly_name FROM clients WHERE id IN (${placeholders})`,
      ids
    );

    const deviceBlocks = result.rows.map(c => {
      const alias = hostAlias(c);
      const direct = `Host ${alias}\n    Hostname ${c.ip_address}\n    User ${alias}`;
      const remote = `Host ${alias}_aws\n    Hostname ${c.ip_address}\n    ProxyJump osti_aws\n    User ${alias}`;
      return direct + '\n\n' + remote;
    });

    res.type('text/plain').send(deviceBlocks.join('\n\n'));
  } catch (err) {
    console.error('Error generating SSH config:', err);
    res.status(500).json({ error: 'Failed to generate SSH config' });
  }
});

module.exports = router;
