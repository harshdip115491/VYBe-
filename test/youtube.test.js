const test = require('node:test');
const assert = require('node:assert/strict');
const { parseYouTubeUrl, classify, isoDuration } = require('../src/youtube');

test('parses YouTube playlist URLs', () => {
  assert.deepEqual(parseYouTubeUrl('https://www.youtube.com/playlist?list=PL123456789'), { type: 'playlist', id: 'PL123456789' });
});
test('parses youtu.be video URLs', () => {
  assert.deepEqual(parseYouTubeUrl('https://youtu.be/abcdefghijk'), { type: 'video', id: 'abcdefghijk' });
});
test('parses YouTube shorts URLs', () => {
  assert.deepEqual(parseYouTubeUrl('https://www.youtube.com/shorts/abcdefghijk'), { type: 'video', id: 'abcdefghijk' });
});
test('rejects unsupported providers', () => {
  assert.throws(() => parseYouTubeUrl('https://open.spotify.com/playlist/abc'), /Spotify links are not connected yet/);
});
test('classifies obvious moods', () => {
  assert.equal(classify('Deep Focus Coding Playlist'), 'Focus');
  assert.equal(classify('Gym Workout Motivation Mix'), 'Workout');
  assert.equal(classify('Late Night Rainy Drive'), 'Late Night');
});
test('formats YouTube ISO durations', () => {
  assert.equal(isoDuration('PT1H2M9S'), '1:02:09');
  assert.equal(isoDuration('PT4M5S'), '4:05');
});

test('recognises generated YouTube radio mixes without treating them as playlists', () => {
  assert.deepEqual(parseYouTubeUrl('https://youtube.com/playlist?list=RD0UF_bT4CgtU&playnext=1&si=abc'), { type: 'radio', id: 'RD0UF_bT4CgtU' });
});
test('imports only the explicitly selected video when a video ID accompanies a radio mix', () => {
  assert.deepEqual(parseYouTubeUrl('https://youtube.com/watch?v=abcdefghijk&list=RD0UF_bT4CgtU'), { type: 'video', id: 'abcdefghijk' });
});
test('normal PL playlists are still parsed as fixed playlists', () => {
  assert.deepEqual(parseYouTubeUrl('https://youtube.com/playlist?list=PL123456789'), { type: 'playlist', id: 'PL123456789' });
});
