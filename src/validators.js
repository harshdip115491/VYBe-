const MOODS = ['All', 'Focus', 'Chill', 'Workout', 'Happy', 'Late Night', 'Party', 'Discover'];
function validId(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : null; }
function validProviderUrl(raw) {
  try {
    const url = new URL(String(raw || '').trim());
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (['youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(host)) return 'youtube';
    if (host === 'open.spotify.com') return 'spotify';
  } catch {}
  return null;
}
function playlistInput(input = {}) {
  const title = typeof input.title === 'string' ? input.title.trim().slice(0,100) : '';
  const mood = input.mood || 'All';
  if (!title) throw new Error('Playlist title is required.');
  if (!MOODS.includes(mood)) throw new Error('Choose a valid mood.');
  return { title, mood, description: typeof input.description === 'string' ? input.description.trim().slice(0,500) : '' };
}
module.exports = { MOODS, validId, validProviderUrl, playlistInput };
