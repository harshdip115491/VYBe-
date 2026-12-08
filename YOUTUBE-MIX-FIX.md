# YouTube Mix / Radio import fix

VYBE now detects YouTube generated Mix IDs beginning with `RD` before normal playlist import. An `RD...` link without an explicit `v=` video ID is rejected as a dynamic radio queue and is never passed to the YouTube Data API playlist-items endpoint. The UI displays an explanation and an **Open this Mix in YouTube** link.

If the URL includes both an `RD...` mix ID and an explicit `v=` video ID, VYBE imports only that selected video. Normal `PL...` playlists continue through the existing YouTube Data API import flow.

No database migration is required.

## Apply

Extract this ZIP into a new folder, copy your trusted `.env` from your existing local project (do not use an `.env` supplied in an archive), then run:

```cmd
npm install
npm run check
npm test
npm start
```

## Expected behavior for the supplied link

`https://youtube.com/playlist?list=RD0UF_bT4CgtU&playnext=1&si=...`

VYBE shows a dynamic Mix explanation and a link to open the mix in YouTube. It does not create a saved playlist containing unrelated recommendations.
