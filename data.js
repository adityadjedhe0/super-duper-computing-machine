import express from 'express';
import { openDb } from '../db.js';
import path from 'path';

const router = express.Router();
const __dirname = path.resolve();

// Save info
router.post('/save', async (req, res) => {
  const { userId, data } = req.body;
  if (!userId) return res.status(400).json({ error: 'userId required' });
  try {
    const db = await openDb(process.env.DB_FILE || path.join(__dirname, 'data', 'sqlite.db'));
    await db.run('INSERT INTO user_data (user_id, data) VALUES (?, ?)', [userId, data || null]);
    res.json({ message: 'Data saved' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get info
router.get('/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const db = await openDb(process.env.DB_FILE || path.join(__dirname, 'data', 'sqlite.db'));
    const rows = await db.all('SELECT * FROM user_data WHERE user_id = ? ORDER BY id DESC', [userId]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
