import {
  isSameSong,
  normalize,
  pickBestCandidate,
  titleMatches,
  YoutubeCandidate,
} from './youtube-match';

const video = (
  title: string,
  duration: number,
  channel = 'Someone',
  viewCount = 1000,
): YoutubeCandidate => ({
  url: `https://www.youtube.com/watch?v=${title}`,
  title,
  duration,
  channel,
  viewCount,
});

describe('youtube-match', () => {
  it('normalizes accents, case and punctuation', () => {
    expect(normalize('Numéros (Clip Officiel)!')).toBe('numeros clip officiel');
  });

  it('recognizes the same song by its artist and duration', () => {
    const chanel = {
      artist: 'MadeInParis',
      name: 'Chanel',
      durationMs: 193826,
    };
    // Main artist, with the guests and the channel of the label
    expect(
      isSameSong(
        { duration: 194, artists: ['MadeInParis', 'TMI', 'Finvy', 'Label'] },
        chanel,
      ),
    ).toBe(true);
    // One of the Spotify artists is enough, "- Topic" channels included
    expect(
      isSameSong(
        { duration: 167, artists: ['PLK - Topic'] },
        { artist: 'PLK, Theodora', name: 'Sex Model', durationMs: 166933 },
      ),
    ).toBe(true);
    // Another artist, or another length
    expect(
      isSameSong({ duration: 194, artists: ['Frank Ocean'] }, chanel),
    ).toBe(false);
    expect(
      isSameSong({ duration: 183, artists: ['MadeInParis'] }, chanel),
    ).toBe(false);
    // Nothing known: nothing to hold against it
    expect(isSameSong({ artists: [] }, { artist: 'A', name: 'T' })).toBe(true);
  });

  it('matches a title on whole words, without the Spotify extras', () => {
    expect(titleMatches('Sex Model', 'Sex Model')).toBe(true);
    expect(titleMatches('Façon d’penser', "Façon d'penser")).toBe(true);
    expect(titleMatches('Song', 'Song (feat. X) - Remastered 2011')).toBe(true);
    expect(titleMatches('melodrama', 'Sex Model')).toBe(false);
    expect(titleMatches('Tu dors encore', 'Tu dors ?')).toBe(true);
    expect(titleMatches('Toison', 'Toi')).toBe(false);
  });

  it('prefers the official upload with the right duration (real search)', () => {
    // Real "ytsearch8:Philippe Katerine - Numéros" results, November 2026
    const results = [
      video('Le poulet N°728120/Philippe Katerine', 152, 'OddvanSpeck', 378021),
      video('Katerine - Numéros', 219, 'Dankaha', 24444),
      video('Numéros', 221, 'Philippe Katerine', 18527),
      video(
        'Philippe Katerine - Nu (Clip Officiel)',
        209,
        'Philippe Katerine',
        1603421,
      ),
    ];

    const best = pickBestCandidate(results, {
      artist: 'Philippe Katerine',
      name: 'Numéros',
      durationMs: 220400,
    });

    expect(best?.title).toBe('Numéros');
  });

  it('avoids live and cover versions unless Spotify asks for them', () => {
    const results = [
      video('Artist - Song (Live at Bercy)', 200, 'Artist', 5_000_000),
      video('Song - cover by Fan', 201, 'Fan', 5_000_000),
      video('Artist - Song', 199, 'Artist - Topic', 2000),
    ];

    expect(
      pickBestCandidate(results, {
        artist: 'Artist',
        name: 'Song',
        durationMs: 200_000,
      })?.channel,
    ).toBe('Artist - Topic');
    expect(
      pickBestCandidate(results, {
        artist: 'Artist',
        name: 'Song - Live at Bercy',
        durationMs: 200_000,
      })?.title,
    ).toBe('Artist - Song (Live at Bercy)');
  });

  it('prefers the audio over a clip with a long intro', () => {
    const results = [
      video('Artist - Song (Official Video)', 260, 'Artist', 9_000_000),
      video('Artist - Song (Official Audio)', 210, 'Artist', 100_000),
    ];

    expect(
      pickBestCandidate(results, {
        artist: 'Artist',
        name: 'Song',
        durationMs: 210_000,
      })?.title,
    ).toBe('Artist - Song (Official Audio)');
  });

  it('keeps the first result when nothing is known about the track', () => {
    const results = [video('A', 100), video('B', 100)];
    expect(pickBestCandidate(results, { artist: 'X', name: 'Y' })?.title).toBe(
      'A',
    );
  });
});
