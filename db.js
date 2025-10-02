import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';

const __dirname = path.resolve();

export async function openDb(dbFile) {
  const db = await open({
    filename: dbFile,
    driver: sqlite3.Database
  });
  // Enable foreign keys
  await db.get('PRAGMA foreign_keys = ON');
  return db;
}
