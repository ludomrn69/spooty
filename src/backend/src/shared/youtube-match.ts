export interface YoutubeCandidate {
  url: string;
  title: string;
  duration?: number;
  channel?: string;
  viewCount?: number;
}

export interface WantedTrack {
  artist: string;
  name: string;
  durationMs?: number;
}

/** Versions we do not want, unless the Spotify title asks for them */
const UNWANTED_VERSIONS = [
  'live',
  'en concert',
  'cover',
  'reprise',
  'karaoke',
  'instrumental',
  'remix',
  'slowed',
  'sped up',
  'speed up',
  'nightcore',
  'reverb',
  '8d',
  'acoustic',
  'acoustique',
  'extended',
  'tutorial',
  'piano version',
];
/** Video clips often add an intro, an outro or sound effects to the song */
const VIDEO_VERSIONS = [
  'clip officiel',
  'official video',
  'music video',
  'official music video',
  'videoclip',
];
const AUDIO_VERSIONS = ['official audio', 'audio officiel', 'audio'];

/** Lower case, without accents nor punctuation, single spaces */
export function normalize(text: string | undefined): string {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function containsWords(haystack: string, needle: string): boolean {
  return !!needle && ` ${haystack} `.includes(` ${needle} `);
}

/** "Song (feat. X) - Remastered 2011" -> "song" */
function coreName(name: string): string {
  return (
    normalize(name.split(' - ')[0].replace(/\(.*?\)|\[.*?\]/g, ' ')) ||
    normalize(name)
  );
}

/** True when `title` contains the Spotify name, without its "(feat. X)" or "- Remastered" */
export function titleMatches(title: string, spotifyName: string): boolean {
  return containsWords(normalize(title), coreName(spotifyName));
}

export interface VideoDetails {
  duration?: number;
  /** Artists, artist and channel of the video, as YouTube gives them */
  artists: string[];
}

/** Largest gap between the durations of the same recording on Spotify and YouTube Music */
const SAME_SONG_MAX_GAP_S = 10;

/** True when a YouTube Music song is the Spotify track: same artist, same duration */
export function isSameSong(
  details: VideoDetails,
  wanted: WantedTrack,
): boolean {
  const spotifyArtists = wanted.artist
    .split(',')
    .map(normalize)
    .filter(Boolean);
  const videoArtists = details.artists.map(normalize).filter(Boolean);
  const sameArtist =
    !videoArtists.length ||
    spotifyArtists.some((a) => videoArtists.some((v) => containsWords(v, a)));
  const sameDuration =
    !wanted.durationMs ||
    details.duration === undefined ||
    Math.abs(details.duration - wanted.durationMs / 1000) <=
      SAME_SONG_MAX_GAP_S;
  return sameArtist && sameDuration;
}

/**
 * Scores a YouTube search result: the closer to the Spotify track, the higher.
 * The duration weighs the most, then an official channel, the title and the version.
 */
export function scoreCandidate(
  candidate: YoutubeCandidate,
  wanted: WantedTrack,
  index = 0,
): number {
  const title = normalize(candidate.title);
  const channel = normalize(candidate.channel);
  const spotifyName = normalize(wanted.name);
  const artists = wanted.artist.split(',').map(normalize).filter(Boolean);
  let score = 0;

  if (wanted.durationMs && candidate.duration) {
    const diff = Math.abs(candidate.duration - wanted.durationMs / 1000);
    if (diff <= 3) score += 40;
    else if (diff <= 10) score += 30;
    else if (diff <= 20) score += 15;
    else if (diff > 45) score -= 40;
  }

  // "Artist - Topic" channels publish the official audio of YouTube Music
  if (/ - topic$/i.test(candidate.channel ?? '')) score += 25;
  else if (artists.some((a) => containsWords(channel, a))) score += 20;

  if (containsWords(title, coreName(wanted.name))) score += 15;
  // "Song - Live at Bercy" on Spotify: the matching version must win
  if (
    spotifyName !== coreName(wanted.name) &&
    containsWords(title, spotifyName)
  )
    score += 10;
  if (artists.some((a) => containsWords(title, a))) score += 5;

  for (const word of UNWANTED_VERSIONS) {
    if (containsWords(title, word) && !containsWords(spotifyName, word))
      score -= 30;
  }
  if (VIDEO_VERSIONS.some((v) => containsWords(title, v))) score -= 5;
  else if (AUDIO_VERSIONS.some((v) => containsWords(title, v))) score += 10;

  score += Math.min(8, Math.log10((candidate.viewCount ?? 0) + 1));
  // YouTube's own ranking breaks the ties
  score -= index * 2;
  return score;
}

export function pickBestCandidate(
  candidates: YoutubeCandidate[],
  wanted: WantedTrack,
): YoutubeCandidate | undefined {
  let best: YoutubeCandidate | undefined;
  let bestScore = -Infinity;
  candidates.forEach((candidate, index) => {
    const score = scoreCandidate(candidate, wanted, index);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  });
  return best;
}
