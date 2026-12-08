const test = require('node:test');
const assert = require('node:assert/strict');
const { validId, validProviderUrl, playlistInput } = require('../src/validators');
test('accepts positive safe integer IDs', () => { assert.equal(validId('12'),12); assert.equal(validId('0'),null); assert.equal(validId('1.5'),null); assert.equal(validId('abc'),null); });
test('recognises supported HTTPS music links', () => { assert.equal(validProviderUrl('https://youtu.be/abcdefghijk'),'youtube'); assert.equal(validProviderUrl('https://open.spotify.com/track/abc'),'spotify'); });
test('rejects unsafe and unknown provider URLs', () => { assert.equal(validProviderUrl('http://youtube.com/watch?v=abc'),null); assert.equal(validProviderUrl('https://evil.example/song'),null); });
test('validates and normalises playlist input', () => { assert.deepEqual(playlistInput({title:'  Study  ',mood:'Focus',description:' Notes '}),{title:'Study',mood:'Focus',description:'Notes'}); });
test('rejects empty playlist title and invalid mood', () => { assert.throws(()=>playlistInput({title:'  '}),/title is required/); assert.throws(()=>playlistInput({title:'Mix',mood:'Unknown'}),/valid mood/); });
