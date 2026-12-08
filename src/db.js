const { Pool } = require('pg');
const fs = require('node:fs');
const path = require('node:path');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing. Add your Neon PostgreSQL connection string to .env.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined,
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000
});

let initPromise;
async function initDb() {
  if (!initPromise) {
    initPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS playlists (
          id BIGSERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          mood TEXT NOT NULL DEFAULT 'All',
          source_url TEXT NOT NULL DEFAULT '',
          source_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS tracks (
          id BIGSERIAL PRIMARY KEY,
          playlist_id BIGINT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
          video_id TEXT NOT NULL,
          title TEXT NOT NULL,
          channel TEXT,
          thumbnail TEXT,
          duration TEXT,
          mood TEXT NOT NULL DEFAULT 'Discover',
          position INTEGER NOT NULL DEFAULT 0,
          UNIQUE(playlist_id, video_id)
        );
        CREATE INDEX IF NOT EXISTS idx_tracks_playlist_position ON tracks(playlist_id, position);
        CREATE INDEX IF NOT EXISTS idx_tracks_mood ON tracks(mood);
      `);
      const migration = fs.readFileSync(path.join(__dirname, '..', 'migrations', '001_library_features.sql'), 'utf8');
      await pool.query(migration);
    })().catch(error => {
      initPromise = undefined;
      throw error;
    });
  }
  return initPromise;
}

module.exports = { pool, initDb };
