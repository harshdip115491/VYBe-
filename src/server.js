require('dotenv').config();
const express = require('express');
const path = require('node:path');
const { pool, initDb } = require('./db');
const { importYouTube } = require('./youtube');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

const MOODS = ['All', 'Focus', 'Chill', 'Workout', 'Happy', 'Late Night', 'Party', 'Discover'];
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const ready = asyncRoute(async (_req, _res, next) => { await initDb(); next(); });
app.use('/api', ready);

function validId(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : null; }
function cleanText(value, max = 200) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function validProviderUrl(raw) {
  let url;
  try { url = new URL(String(raw || '').trim()); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (['youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(host)) return 'youtube';
  if (host === 'open.spotify.com') return 'spotify';
  return null;
}

async function getPlaylist(id) {
  const result = await pool.query('SELECT * FROM playlists WHERE id=$1', [id]);
  const playlist = result.rows[0];
  if (!playlist) return null;
  const tracks = await pool.query('SELECT * FROM tracks WHERE playlist_id=$1 ORDER BY position ASC, id ASC', [id]);
  playlist.tracks = tracks.rows;
  return playlist;
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'VYBE', database: 'postgres', youtubePlaylistImportConfigured: Boolean(process.env.YOUTUBE_API_KEY), version: '1.3.0' }));

app.post('/api/import', asyncRoute(async (req, res) => {
  const url = cleanText(req.body?.url, 1000);
  if (!url) return res.status(400).json({ error: 'Paste a valid YouTube video or playlist link.' });
  let imported;
  try { imported = await importYouTube(url, process.env.YOUTUBE_API_KEY || ''); }
  catch (error) { if (error.code === 'YOUTUBE_DYNAMIC_MIX') return res.status(422).json({ error: error.message, code: error.code, radioUrl: url }); throw error; }
  if (!imported.tracks.length) return res.status(422).json({ error: 'No tracks could be imported from that link.' });
  const client = await pool.connect(); let playlistId;
  try {
    await client.query('BEGIN');
    const inserted = await client.query('INSERT INTO playlists(title,mood,source_url,source_id) VALUES($1,$2,$3,$4) RETURNING id', [imported.title, 'All', url, imported.sourceId]);
    playlistId = inserted.rows[0].id;
    for (const [index, track] of imported.tracks.entries()) {
      await client.query(`INSERT INTO tracks(playlist_id,video_id,title,channel,thumbnail,duration,mood,position,provider,provider_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'youtube',$9) ON CONFLICT (playlist_id,video_id) DO NOTHING`, [playlistId, track.videoId, track.title, track.channel || '', track.thumbnail || '', track.duration || '', MOODS.includes(track.mood) ? track.mood : 'Discover', index, `https://www.youtube.com/watch?v=${encodeURIComponent(track.videoId)}`]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  res.status(201).json({ playlist: await getPlaylist(playlistId), message: `Imported ${imported.tracks.length} track(s).`, moodCounts: imported.tracks.reduce((counts, track) => { counts[track.mood] = (counts[track.mood] || 0) + 1; return counts; }, {}) });
}));

app.get('/api/playlists', asyncRoute(async (_req, res) => {
  const result = await pool.query(`SELECT p.*, COUNT(t.id)::int AS track_count, MAX(t.thumbnail) FILTER (WHERE t.position=0) AS cover FROM playlists p LEFT JOIN tracks t ON t.playlist_id=p.id GROUP BY p.id ORDER BY p.id DESC`);
  res.json(result.rows);
}));

app.post('/api/playlists', asyncRoute(async (req, res) => {
  const title = cleanText(req.body?.title, 100);
  const mood = cleanText(req.body?.mood || 'All', 30);
  const description = cleanText(req.body?.description, 500);
  if (!title) return res.status(400).json({ error: 'Playlist title is required.' });
  if (!MOODS.includes(mood)) return res.status(400).json({ error: 'Choose a valid mood.' });
  const result = await pool.query(`INSERT INTO playlists(title,mood,source_url,description) VALUES($1,$2,'',$3) RETURNING *`, [title, mood, description]);
  res.status(201).json({ ...result.rows[0], tracks: [] });
}));

app.get('/api/playlists/:id', asyncRoute(async (req, res) => {
  const id = validId(req.params.id); if (!id) return res.status(400).json({ error: 'Invalid playlist ID.' });
  const playlist = await getPlaylist(id); if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });
  res.json(playlist);
}));

app.patch('/api/playlists/:id', asyncRoute(async (req, res) => {
  const id = validId(req.params.id); if (!id) return res.status(400).json({ error: 'Invalid playlist ID.' });
  const title = req.body?.title === undefined ? null : cleanText(req.body.title, 100);
  const mood = req.body?.mood;
  if (title !== null && !title) return res.status(400).json({ error: 'Playlist title is required.' });
  if (mood !== undefined && !MOODS.includes(mood)) return res.status(400).json({ error: 'Choose a valid mood.' });
  if (title === null && mood === undefined) return res.status(400).json({ error: 'Provide a title or mood to update.' });
  const result = await pool.query(`UPDATE playlists SET title=COALESCE($1,title), mood=COALESCE($2,mood), updated_at=CURRENT_TIMESTAMP WHERE id=$3 RETURNING *`, [title, mood ?? null, id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Playlist not found.' });
  res.json(result.rows[0]);
}));

app.post('/api/playlists/:id/tracks', asyncRoute(async (req, res) => {
  const id = validId(req.params.id); if (!id) return res.status(400).json({ error: 'Invalid playlist ID.' });
  const track = req.body || {};
  const videoId = cleanText(track.videoId, 30); const title = cleanText(track.title, 200);
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId) || !title) return res.status(400).json({ error: 'A valid YouTube videoId and title are required.' });
  const exists = await pool.query('SELECT id FROM playlists WHERE id=$1', [id]); if (!exists.rowCount) return res.status(404).json({ error: 'Playlist not found.' });
  const count = await pool.query('SELECT COALESCE(MAX(position)+1,0)::int AS next FROM tracks WHERE playlist_id=$1', [id]);
  const result = await pool.query(`INSERT INTO tracks(playlist_id,video_id,title,channel,thumbnail,duration,mood,position,provider,provider_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'youtube',$9) ON CONFLICT(playlist_id,video_id) DO NOTHING RETURNING *`, [id, videoId, title, cleanText(track.channel,150), cleanText(track.thumbnail,1000), cleanText(track.duration,20), MOODS.includes(track.mood) && track.mood !== 'All' ? track.mood : 'Discover', count.rows[0].next, `https://www.youtube.com/watch?v=${videoId}`]);
  if (!result.rowCount) return res.status(409).json({ error: 'This track is already in the playlist.' });
  res.status(201).json(result.rows[0]);
}));

app.delete('/api/tracks/:id', asyncRoute(async (req, res) => {
  const id = validId(req.params.id); if (!id) return res.status(400).json({ error: 'Invalid track ID.' });
  const result = await pool.query('DELETE FROM tracks WHERE id=$1 RETURNING id', [id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Track not found.' });
  res.json({ deleted: true });
}));

app.patch('/api/tracks/:id/mood', asyncRoute(async (req, res) => {
  const id = validId(req.params.id); const mood = req.body?.mood;
  if (!id) return res.status(400).json({ error: 'Invalid track ID.' });
  if (!MOODS.includes(mood) || mood === 'All') return res.status(400).json({ error: 'Choose a valid track mood.' });
  const result = await pool.query('UPDATE tracks SET mood=$1 WHERE id=$2 RETURNING *', [mood, id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Track not found.' });
  res.json({ ok: true, track: result.rows[0] });
}));

app.patch('/api/playlists/:id/tracks/reorder', asyncRoute(async (req, res) => {
  const playlistId = validId(req.params.id); const trackIds = req.body?.trackIds;
  if (!playlistId || !Array.isArray(trackIds)) return res.status(400).json({ error: 'A valid playlist and trackIds array are required.' });
  const rows = await pool.query('SELECT id FROM tracks WHERE playlist_id=$1', [playlistId]);
  const existing = rows.rows.map(row => String(row.id));
  if (trackIds.length !== existing.length || new Set(trackIds.map(String)).size !== existing.length || trackIds.some(id => !existing.includes(String(id)))) return res.status(400).json({ error: 'The reorder list must contain every track exactly once.' });
  const client = await pool.connect();
  try { await client.query('BEGIN'); for (const [i, trackId] of trackIds.entries()) await client.query('UPDATE tracks SET position=$1 WHERE id=$2 AND playlist_id=$3', [i, trackId, playlistId]); await client.query('COMMIT'); }
  catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  res.json(await getPlaylist(playlistId));
}));



// Add one YouTube video to an existing playlist using official video metadata.
app.post('/api/playlists/:id/tracks/import', asyncRoute(async (req, res) => {
  const playlistId = validId(req.params.id);
  if (!playlistId) return res.status(400).json({ error: 'Invalid playlist ID.' });
  const exists = await pool.query('SELECT id FROM playlists WHERE id=$1', [playlistId]);
  if (!exists.rowCount) return res.status(404).json({ error: 'Playlist not found.' });
  const url = cleanText(req.body?.url, 1000);
  if (!url) return res.status(400).json({ error: 'Paste a YouTube video URL.' });
  const imported = await importYouTube(url, process.env.YOUTUBE_API_KEY || '');
  if (imported.tracks.length !== 1) return res.status(422).json({ error: 'Add one YouTube video at a time here.' });
  const track = imported.tracks[0];
  const count = await pool.query('SELECT COALESCE(MAX(position)+1,0)::int AS next FROM tracks WHERE playlist_id=$1', [playlistId]);
  const result = await pool.query(`INSERT INTO tracks(playlist_id,video_id,title,channel,thumbnail,duration,mood,position,provider,provider_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'youtube',$9) ON CONFLICT(playlist_id,video_id) DO NOTHING RETURNING *`, [playlistId, track.videoId, track.title, track.channel || '', track.thumbnail || '', track.duration || '', MOODS.includes(track.mood) ? track.mood : 'Discover', count.rows[0].next, `https://www.youtube.com/watch?v=${encodeURIComponent(track.videoId)}`]);
  if (!result.rowCount) return res.status(409).json({ error: 'This track is already in the playlist.' });
  res.status(201).json(result.rows[0]);
}));

// Search only VYBE's saved library; this does not scrape or search provider catalogues.
app.get('/api/search', asyncRoute(async (req, res) => {
  const q = cleanText(req.query.q, 100);
  if (!q) return res.json({ playlists: [], tracks: [], favorites: [] });
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const [playlists, tracks, favorites] = await Promise.all([
    pool.query(`SELECT p.id,p.title,p.mood,p.description,COUNT(t.id)::int AS track_count FROM playlists p LEFT JOIN tracks t ON t.playlist_id=p.id WHERE p.title ILIKE $1 OR p.description ILIKE $1 GROUP BY p.id ORDER BY p.updated_at DESC LIMIT 20`, [pattern]),
    pool.query(`SELECT t.*,p.title AS playlist_title FROM tracks t JOIN playlists p ON p.id=t.playlist_id WHERE t.title ILIKE $1 OR t.channel ILIKE $1 ORDER BY t.id DESC LIMIT 30`, [pattern]),
    pool.query(`SELECT * FROM favorites WHERE title ILIKE $1 OR artist ILIKE $1 ORDER BY created_at DESC LIMIT 20`, [pattern])
  ]);
  res.json({ playlists: playlists.rows, tracks: tracks.rows, favorites: favorites.rows });
}));

app.get('/api/favorites', asyncRoute(async (_req, res) => { const result = await pool.query('SELECT * FROM favorites ORDER BY created_at DESC'); res.json(result.rows); }));
app.post('/api/favorites', asyncRoute(async (req, res) => {
  const provider = cleanText(req.body?.provider || 'youtube', 20); const providerTrackId = cleanText(req.body?.providerTrackId, 150); const title = cleanText(req.body?.title, 200); const trackUrl = cleanText(req.body?.trackUrl, 1000);
  if (!['youtube','spotify'].includes(provider) || !providerTrackId || !title || !validProviderUrl(trackUrl)) return res.status(400).json({ error: 'Provide a supported provider, track ID, title and HTTPS provider URL.' });
  const result = await pool.query(`INSERT INTO favorites(provider,provider_track_id,title,artist,thumbnail,track_url) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(provider,provider_track_id) DO UPDATE SET title=EXCLUDED.title,artist=EXCLUDED.artist,thumbnail=EXCLUDED.thumbnail,track_url=EXCLUDED.track_url RETURNING *`, [provider, providerTrackId, title, cleanText(req.body?.artist,150), cleanText(req.body?.thumbnail,1000), trackUrl]);
  res.status(201).json(result.rows[0]);
}));
app.delete('/api/favorites/:id', asyncRoute(async (req, res) => { const id = validId(req.params.id); if (!id) return res.status(400).json({ error: 'Invalid favorite ID.' }); const result = await pool.query('DELETE FROM favorites WHERE id=$1 RETURNING id', [id]); if (!result.rowCount) return res.status(404).json({ error: 'Favorite not found.' }); res.json({ deleted: true }); }));

app.post('/api/provider-links', asyncRoute(async (req, res) => {
  const url = cleanText(req.body?.url, 1000); const provider = validProviderUrl(url);
  if (!provider) return res.status(400).json({ error: 'Only HTTPS YouTube and Spotify links are supported.' });
  const title = cleanText(req.body?.title, 200);
  const result = await pool.query(`INSERT INTO saved_provider_links(provider,url,title) VALUES($1,$2,$3) ON CONFLICT(url) DO UPDATE SET title=EXCLUDED.title RETURNING *`, [provider,url,title]);
  res.status(201).json(result.rows[0]);
}));
app.get('/api/provider-links', asyncRoute(async (_req,res) => { const result=await pool.query('SELECT * FROM saved_provider_links ORDER BY created_at DESC'); res.json(result.rows); }));

app.delete('/api/playlists/:id', asyncRoute(async (req, res) => {
  const id = validId(req.params.id); if (!id) return res.status(400).json({ error: 'Invalid playlist ID.' });
  const result = await pool.query('DELETE FROM playlists WHERE id=$1', [id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Playlist not found.' });
  res.json({ deleted: true });
}));

app.use((err, _req, res, _next) => {
  console.error('[VYBE API]', err);
  const status = err.message?.includes('YouTube') || err.message?.includes('playlist') ? 422 : 500;
  res.status(status).json({ error: err.message || 'The request could not be completed.' });
});

module.exports = app;
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  initDb().then(() => app.listen(port, () => console.log(`VYBE running at http://localhost:${port}`)))
    .catch(error => { console.error('VYBE database initialization failed:', error.message); process.exit(1); });
}
