# VYBE Phase 1 — Backend and Library Foundation

This is an additive backend upgrade for the supplied VYBE project. Existing YouTube import, mood classification, and official embedded playback remain in place.

## Added API routes
- `POST /api/playlists` create a manual playlist
- `PATCH /api/playlists/:id` rename/change playlist mood
- `POST /api/playlists/:id/tracks` add a YouTube video reference
- `DELETE /api/tracks/:id` remove a track
- `GET /api/favorites`, `POST /api/favorites`, `DELETE /api/favorites/:id` manage favorites
- `GET /api/provider-links`, `POST /api/provider-links` save supported YouTube/Spotify URLs
- Existing import, list, detail, reorder, mood update, delete, and health routes retained

## Database migration
`migrations/001_library_features.sql` is additive and idempotent. `src/db.js` runs it after ensuring the original tables exist. Existing playlist and track records are preserved.

## Windows CMD setup
1. Back up your current project folder.
2. Extract this ZIP to a new folder.
3. Copy `.env.example` to `.env` and set `DATABASE_URL` to your Neon connection string.
4. Run `npm install`
5. Run `npm run check`
6. Run `npm test`
7. Run `npm start`
8. Open `http://localhost:3000/api/health` and then `http://localhost:3000`.

## Current scope and security note
This phase is still a single shared library, matching the supplied single-user app. It does not yet implement login or per-user data isolation. Do not expose it publicly as a multi-user service until authentication and ownership checks are added in a later phase. Spotify URLs can be saved as references; this does not provide Spotify audio playback or OAuth.
