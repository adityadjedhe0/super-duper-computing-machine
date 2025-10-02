import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { openDb } from '../db.js';
import path from 'path';

const router = express.Router();
const __dirname = path.resolve();

// Register
router.post('/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });
  try {
    const db = await openDb(process.env.DB_FILE || path.join(__dirname, 'data', 'sqlite.db'));
    const hashed = await bcrypt.hash(password, 10);
    await db.run('INSERT INTO users (username, password) VALUES (?, ?)', [username, hashed]);
    res.json({ message: 'User registered' });
  } catch (err) {
    if (err && err.code === 'SQLITE_CONSTRAINT') return res.status(400).json({ error: 'username already exists' });
    res.status(500).json({ error: err.message });
  }
});

// Login
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });
  try {
    const db = await openDb(process.env.DB_FILE || path.join(__dirname, 'data', 'sqlite.db'));
    const row = await db.get('SELECT * FROM users WHERE username = ?', [username]);
    if (!row) return res.status(400).json({ error: 'User not found' });
    const valid = await bcrypt.compare(password, row.password);
    if (!valid) return res.status(400).json({ error: 'Invalid password' });
    const token = jwt.sign({ id: row.id, username: row.username }, process.env.JWT_SECRET || 'secretkey');
    res.json({ token, user: { id: row.id, username: row.username } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
