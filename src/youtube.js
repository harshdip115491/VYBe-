const API = 'https://www.googleapis.com/youtube/v3';


function parseYouTubeUrl(raw) {
  let url;

  try {
    url = new URL(String(raw || '').trim());
  } catch {
    throw new Error('Paste a complete YouTube video or playlist URL.');
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();

  const allowed = [
    'youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtu.be'
  ];

  if (!allowed.includes(host)) {
    if (host.endsWith('spotify.com')) {
      throw new Error('Spotify links are not connected yet. This build supports YouTube imports.');
    }

    throw new Error('This build currently supports YouTube video and playlist links.');
  }

  const playlistId = url.searchParams.get('list');

  const videoId = host === 'youtu.be'
    ? url.pathname.split('/').filter(Boolean)[0]
    : url.searchParams.get('v') ||
      (() => {
        const parts = url.pathname.split('/').filter(Boolean);
        return ['embed', 'shorts', 'live'].includes(parts[0])
          ? parts[1]
          : null;
      })();

  // YouTube Mix/Radio IDs (RD...) are generated queues, not stable
  // playlist collections. Never send them to playlistItems.list: the API
  // may return unrelated/recommended videos or no reliable item list.
  // If the URL also contains an explicit video ID, import only that video.
  if (playlistId && /^RD[A-Za-z0-9_-]+$/.test(playlistId)) {
    if (videoId && /^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
      return { type: 'video', id: videoId };
    }
    return { type: 'radio', id: playlistId };
  }

  // Normal YouTube playlists remain supported.
  if (playlistId) {
    return { type: 'playlist', id: playlistId };
  }

  // Individual video links.
  if (videoId && /^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
    return { type: 'video', id: videoId };
  }

  throw new Error('Could not find a valid video or playlist ID in that YouTube link.');
}
async function requestJson(url, label) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || `${label} request failed (${response.status}).`);
  return data;
}
async function youtubeRequest(endpoint, params, key) {
  if (!key) throw new Error('YouTube playlist import requires a YouTube Data API v3 key. Add it to .env and restart the app.');
  const url = new URL(`${API}/${endpoint}`);
  Object.entries({ ...params, key }).forEach(([k, v]) => { if (v !== undefined && v !== null) url.searchParams.set(k, String(v)); });
  return requestJson(url, 'YouTube API');
}
function isoDuration(iso = '') {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return '';
  const hours = Number(match[1] || 0), minutes = Number(match[2] || 0), seconds = Number(match[3] || 0);
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

// Starter ORBIT classifier. User corrections can be added later as feedback data.
function classify(title = '', channel = '') {
  const text = `${title} ${channel}`.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ');
  const rules = [
    ['Focus', ['lofi', 'lo-fi', 'study', 'focus', 'coding', 'deep work', 'instrumental', 'ambient', 'piano', 'classical', 'concentration', 'reading']],
    ['Workout', ['workout', 'gym', 'fitness', 'training', 'hardstyle', 'phonk', 'hype', 'beast mode', 'running', 'run mix', 'motivation']],
    ['Late Night', ['midnight', 'late night', 'after hours', 'night drive', 'sad', 'heartbreak', 'lonely', 'melancholy', 'rainy night', 'sleep']],
    ['Party', ['party', 'club', 'dj mix', 'dance mix', 'edm', 'house mix', 'rave', 'festival']],
    ['Happy', ['happy', 'feel good', 'summer hits', 'good vibes', 'positive', 'upbeat', 'feelgood']],
    ['Chill', ['chill', 'acoustic', 'relax', 'calm', 'soft', 'unplugged', 'slow', 'peaceful', 'sunset', 'easy listening']]
  ];
  let winner = 'Discover', high = 0;
  for (const [mood, words] of rules) {
    const score = words.reduce((total, word) => total + (text.includes(word) ? (word.includes(' ') ? 2 : 1) : 0), 0);
    if (score > high) { winner = mood; high = score; }
  }
  return winner;
}

async function importSingleVideo(videoId, key) {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const oembedUrl = new URL('https://www.youtube.com/oembed');
  oembedUrl.searchParams.set('url', watchUrl);
  oembedUrl.searchParams.set('format', 'json');
  const meta = await requestJson(oembedUrl, 'YouTube video metadata');
  let duration = '';
  if (key) {
    try {
      const details = await youtubeRequest('videos', { part: 'contentDetails', id: videoId }, key);
      duration = isoDuration(details.items?.[0]?.contentDetails?.duration || '');
    } catch { /* Video import still works if optional duration lookup fails. */ }
  }
  const track = {
    videoId,
    title: meta.title || 'YouTube video',
    channel: meta.author_name || 'YouTube',
    thumbnail: meta.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    duration,
    mood: classify(meta.title || '', meta.author_name || '')
  };
  return { title: track.title, sourceId: videoId, tracks: [track], sourceType: 'video' };
}

async function importPlaylist(playlistId, key) {
  if (!key) throw new Error('Playlist import needs a YouTube Data API v3 key. Add YOUTUBE_API_KEY to .env. Single-video imports do not require the key.');
  const playlistMeta = await youtubeRequest('playlists', { part: 'snippet', id: playlistId }, key);
  const playlistTitle = playlistMeta.items?.[0]?.snippet?.title || 'YouTube playlist';
  const items = [];
  let pageToken;
  do {
    const page = await youtubeRequest('playlistItems', {
      part: 'snippet,contentDetails', playlistId, maxResults: 50, ...(pageToken ? { pageToken } : {})
    }, key);
    for (const item of page.items || []) {
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      if (!videoId) continue;
      items.push({
        videoId,
        title: item.snippet?.title || 'Untitled video',
        channel: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || 'YouTube',
        thumbnail: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      });
      if (items.length >= 200) break;
    }
    pageToken = page.nextPageToken;
  } while (pageToken && items.length < 200);
  const ids = [...new Set(items.map(item => item.videoId))];
  if (!ids.length) throw new Error('No public videos were found in this playlist.');
  const detailItems = [];
  for (let index = 0; index < ids.length; index += 50) {
    const page = await youtubeRequest('videos', { part: 'snippet,contentDetails', id: ids.slice(index, index + 50).join(',') }, key);
    detailItems.push(...(page.items || []));
  }
  const details = new Map(detailItems.map(item => [item.id, item]));
  const tracks = items.filter(item => details.has(item.videoId)).map(item => {
    const detail = details.get(item.videoId);
    const title = item.title || detail.snippet?.title || 'Untitled video';
    const channel = item.channel || detail.snippet?.channelTitle || 'YouTube';
    return {
      videoId: item.videoId,
      title,
      channel,
      thumbnail: item.thumbnail || detail.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
      duration: isoDuration(detail.contentDetails?.duration || ''),
      mood: classify(title, channel)
    };
  });
  if (!tracks.length) throw new Error('The playlist did not contain any available videos.');
  return { title: playlistTitle, sourceId: playlistId, tracks, sourceType: 'playlist' };
}

async function importYouTube(raw, key) {
  const parsed = parseYouTubeUrl(raw);
  if (parsed.type === 'radio') {
    const error = new Error('This is a YouTube Mix/Radio link, not a fixed playlist. YouTube changes its queue dynamically, so VYBE cannot safely import its tracks as a saved playlist. Open it in YouTube Radio Mode, or paste a regular playlist link (list=PL...) / a single video link.');
    error.code = 'YOUTUBE_DYNAMIC_MIX';
    throw error;
  }
  return parsed.type === 'playlist' ? importPlaylist(parsed.id, key) : importSingleVideo(parsed.id, key);
}

module.exports = { importYouTube, parseYouTubeUrl, classify, isoDuration };
