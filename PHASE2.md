# VYBE Phase 2 — Working Library UI

Phase 2 builds on the supplied Phase 1 Neon/PostgreSQL backend. It preserves the existing dark VYBE UI, YouTube importer, mood classifier and official YouTube embedded player.

## Features added
- Create playlists from Your Library.
- Rename and delete saved playlists.
- Add one YouTube video to an existing playlist using its URL (metadata is read using YouTube oEmbed; playlist imports still require `YOUTUBE_API_KEY`).
- Remove individual tracks from a playlist.
- Add/remove tracks from Favourites.
- Search saved playlist titles/descriptions, track titles/channels and favourite titles/artists.
- Filter tracks by mood and persist mood corrections.
- Fixed the favourite-delete API parameter bug.
- Playlist PATCH now supports partial updates (title-only or mood-only).

## API additions / changes
- `POST /api/playlists/:id/tracks/import` — add one YouTube video URL to a playlist.
- `GET /api/search?q=...` — search VYBE's saved library only.
- `PATCH /api/playlists/:id` — accepts title and/or mood.
- `DELETE /api/favorites/:id` — now correctly binds the favorite ID.

## Windows CMD update steps
1. Keep your current working VYBE folder as a backup.
2. Extract this ZIP into a NEW folder, for example `E:\T.Y project\VYBE-Phase2`.
3. Copy your existing `.env` into the extracted project. Do not paste or share your `DATABASE_URL` in chat.
4. Open CMD and run:

```cmd
cd /d "E:\T.Y project\VYBE-Phase2\VYBE-Vercel-Ready"
npm install
npm run check
npm test
npm start
```

5. Open `http://localhost:3000` and verify `http://localhost:3000/api/health` reports `ok: true` and version `1.3.0`.

The existing startup migration remains additive and idempotent; Phase 2 does not require a new database migration.

## Important current limitations
- This is still a single shared library. There is no login or per-user ownership yet. Do not expose it as a public multi-user music service until authentication and ownership isolation are implemented.
- Search covers tracks, playlists and favourites already saved in VYBE. It is not a provider-wide catalogue search.
- YouTube playback uses the official embedded YouTube player. Spotify URLs can be stored as references; this build does not extract Spotify audio or provide Spotify playback.
- Public YouTube playlist import requires a YouTube Data API v3 key. Single-video URL imports use YouTube oEmbed and do not require that key.
