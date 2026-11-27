import {
  isSameSong,
  normalize,
  chooseCandidate,
  doubtsAbout,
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

    const best = chooseCandidate(results, {
      artist: 'Philippe Katerine',
      name: 'Numéros',
      durationMs: 220400,
    });

    expect(best?.candidate.title).toBe('Numéros');
  });

  it('avoids live and cover versions unless Spotify asks for them', () => {
    const results = [
      video('Artist - Song (Live at Bercy)', 200, 'Artist', 5_000_000),
      video('Song - cover by Fan', 201, 'Fan', 5_000_000),
      video('Artist - Song', 199, 'Artist - Topic', 2000),
    ];

    expect(
      chooseCandidate(results, {
        artist: 'Artist',
        name: 'Song',
        durationMs: 200_000,
      })?.candidate.channel,
    ).toBe('Artist - Topic');
    expect(
      chooseCandidate(results, {
        artist: 'Artist',
        name: 'Song - Live at Bercy',
        durationMs: 200_000,
      })?.candidate.title,
    ).toBe('Artist - Song (Live at Bercy)');
  });

  it('prefers the audio over a clip with a long intro', () => {
    const results = [
      video('Artist - Song (Official Video)', 260, 'Artist', 9_000_000),
      video('Artist - Song (Official Audio)', 210, 'Artist', 100_000),
    ];

    expect(
      chooseCandidate(results, {
        artist: 'Artist',
        name: 'Song',
        durationMs: 210_000,
      })?.candidate.title,
    ).toBe('Artist - Song (Official Audio)');
  });

  it('keeps the first result when nothing is known about the track', () => {
    const results = [video('A', 100), video('B', 100)];
    expect(
      chooseCandidate(results, { artist: 'X', name: 'Y' })?.candidate.title,
    ).toBe('A');
  });

  describe('doubts', () => {
    const song = { artist: 'Artist', name: 'Song', durationMs: 210_000 };

    it('has none about the song with its length', () => {
      expect(doubtsAbout(video('Artist - Song (Audio)', 214), song)).toEqual(
        [],
      );
      // A clip's short intro is fine
      expect(doubtsAbout(video('Artist - Song (Clip)', 235), song)).toEqual([]);
      // Spotify's extras are not needed in the title
      expect(
        doubtsAbout(video('Song', 210), {
          ...song,
          name: 'Song (feat. X) - Remastered 2011',
        }),
      ).toEqual([]);
    });

    it('doubts another song, another length or another version', () => {
      expect(doubtsAbout(video('Artist - Melodrama', 210), song)).toEqual([
        'titre différent',
      ]);
      expect(doubtsAbout(video('Artist - Song (Clip)', 260), song)).toEqual([
        'dure 4:20 au lieu de 3:30',
      ]);
      expect(doubtsAbout(video('Artist - Song (Live)', 210), song)).toEqual([
        'version « live »',
      ]);
    });

    it('does not judge a name written in another alphabet', () => {
      expect(
        doubtsAbout(video('Кино - Группа крови', 285), {
          artist: 'Кино',
          name: 'Группа крови',
          durationMs: 285_000,
        }),
      ).toEqual([]);
    });

    it('prefers a sure result to a better scored doubtful one', () => {
      const results = [
        // Official audio of the artist, length right by chance: another song
        video('Melodrama', 210, 'Artist - Topic', 5_000_000),
        video('Song (lyrics)', 222, 'Fan', 1000),
      ];
      expect(chooseCandidate(results, song)).toEqual({
        candidate: results[1],
        doubts: [],
      });
    });

    it('gives the best result with its doubts when none is sure', () => {
      const results = [
        video('Artist - Song (Official Video)', 260, 'Artist', 9_000_000),
        video('Artist - Song (Live)', 320, 'Artist', 9_000_000),
      ];
      expect(chooseCandidate(results, song)).toEqual({
        candidate: results[0],
        doubts: ['dure 4:20 au lieu de 3:30'],
      });
      expect(chooseCandidate([], song)).toBeUndefined();
    });
  });
});
