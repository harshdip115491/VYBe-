# VYBE — Your mood. Your music.

VYBE is a mood-aware music organiser. This build uses Neon PostgreSQL for saved playlists, tracks and favourites, and the official YouTube embedded player for YouTube playback.

## Requirements
- Node.js 20+
- Neon PostgreSQL connection string in `.env` as `DATABASE_URL`
- Optional `YOUTUBE_API_KEY` for public YouTube playlist imports

## Install and run
```cmd
npm install
npm run check
npm test
npm start
```
Open `http://localhost:3000`.

## Phase 2 functionality
Create, rename and delete playlists; add/remove YouTube tracks; save favourites; search the saved VYBE library; filter and correct track moods. See [PHASE2.md](PHASE2.md) for exact Windows setup instructions and limitations.

## Provider behavior
YouTube videos play through the official embedded YouTube player. Spotify URLs are references only; this project does not extract Spotify audio or claim to play it.

## Deployment / security note
This build is not multi-user safe yet: authentication and per-user data ownership are not implemented. Keep the service private until those protections are added.
