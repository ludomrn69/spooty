import { UncertainMatchError, YoutubeService } from './youtube.service';

describe('YoutubeService', () => {
  const service = new YoutubeService({ get: () => undefined } as any);

  it('writes every tag a car radio uses', () => {
    expect(
      service.metadataOptions({
        artist: 'Philippe Katerine, Angèle',
        name: 'Etres humains',
        album: 'Robots Après Tout',
        albumArtist: 'Philippe Katerine',
        year: 2005,
        trackNumber: 1,
        trackTotal: 14,
      }),
    ).toEqual([
      '-metadata',
      'title=Etres humains',
      '-metadata',
      'artist=Philippe Katerine, Angèle',
      '-metadata',
      'album=Robots Après Tout',
      '-metadata',
      'album_artist=Philippe Katerine',
      '-metadata',
      'date=2005',
      '-metadata',
      'track=1/14',
    ]);
  });

  it('skips the tags it does not know', () => {
    expect(
      service.metadataOptions({ artist: 'A', name: 'T', trackNumber: 3 }),
    ).toEqual([
      '-metadata',
      'title=T',
      '-metadata',
      'artist=A',
      '-metadata',
      'track=3',
    ]);
  });

  it('converts the mp3 files to 44.1 kHz, the rate every car radio reads', () => {
    const args = (format: string) =>
      service.conversionArgs(
        'in.webm',
        'out',
        { artist: 'A', name: 'T' },
        format,
      );
    const rate = (a: string[]) => a[a.indexOf('-ar') + 1];
    expect(rate(args('mp3'))).toBe('44100');
    // Opus only works at 48 kHz: other formats keep the rate of the source
    expect(args('opus')).not.toContain('-ar');
  });

  describe('findOnYoutubeOne', () => {
    const MUSIC = 'https://music.youtube.com/search?q=';
    const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`;

    /**
     * Fake yt-dlp: YouTube Music songs (title and id only), the details of each video,
     * and the results of each YouTube search ("ytsearch8:<query>")
     */
    function fakeYtDlp(fake: {
      music?: [string, string][] | Error;
      details?: Record<string, object>;
      search?: Record<string, object[]>;
    }) {
      const runYtDlp = vi.fn(async (args: string[]) => {
        const target = args.at(-1) as string;
        let lines: object[] = [];
        if (target.startsWith(MUSIC)) {
          if (fake.music instanceof Error) throw fake.music;
          lines = (fake.music ?? []).map(([id, title]) => ({
            id,
            title,
            url: `https://music.youtube.com/watch?v=${id}`,
          }));
        } else if (args.includes('--print')) {
          lines = [fake.details?.[target] ?? {}];
        } else {
          lines = fake.search?.[target.replace('ytsearch8:', '')] ?? [];
        }
        return {
          stdout: lines.map((l) => JSON.stringify(l)).join('\n'),
          stderr: '',
        };
      });
      (service as any).runYtDlp = runYtDlp;
      return runYtDlp;
    }
    const targets = (runYtDlp: ReturnType<typeof fakeYtDlp>) =>
      runYtDlp.mock.calls.map(([args]) => args.at(-1));

    it('takes the album version from YouTube Music', async () => {
      const runYtDlp = fakeYtDlp({
        music: [
          ['mLYXB0EcDFo', 'Maladresse'],
          ['qnth3aMiUcw', 'Bad Romance'],
        ],
        details: {
          [watch('mLYXB0EcDFo')]: {
            duration: 165,
            artists: ['Laylow'],
            channel: 'DigitalTV',
          },
        },
      });

      await expect(
        service.findOnYoutubeOne('Laylow', 'Maladresse', 164926),
      ).resolves.toBe(watch('mLYXB0EcDFo'));
      expect(targets(runYtDlp)).toEqual([
        `${MUSIC}Laylow%20Maladresse#songs`,
        watch('mLYXB0EcDFo'),
      ]);
    });

    it('skips the namesakes of another artist or another length', async () => {
      fakeYtDlp({
        music: [
          ['tbIL-BWhiLo', 'Drugs You Should Try It'],
          ['VMMz_icYpgc', 'Drugs You Should Try It'],
          ['sSGVpIsCDoc', 'Drugs You Should Try It'],
        ],
        details: {
          [watch('tbIL-BWhiLo')]: { duration: 208, artists: ['Travis Scott'] },
          [watch('VMMz_icYpgc')]: {
            duration: 166,
            artist: 'Strings From Paris',
          },
          [watch('sSGVpIsCDoc')]: { duration: 166, channel: 'Princ£ Aureliu$' },
        },
      });

      await expect(
        service.findOnYoutubeOne(
          'Princ£ Aureliu$',
          'Drugs You Should Try It',
          165590,
        ),
      ).resolves.toBe(watch('sSGVpIsCDoc'));
    });

    it('falls back on YouTube, adding "audio" when it answers with ads only', async () => {
      const runYtDlp = fakeYtDlp({
        music: [['zl56DFlI65s', 'Onizuka']],
        search: {
          'PNL - Naha audio': [
            {
              id: 'c6cDPLTKttw',
              title: 'PNL - Naha (Audio Officiel)',
              duration: 286,
            },
          ],
        },
      });

      await expect(
        service.findOnYoutubeOne('PNL', 'Naha', 285626),
      ).resolves.toBe(watch('c6cDPLTKttw'));
      // "Onizuka" is not "Naha": its details are not even read
      expect(targets(runYtDlp)).toEqual([
        `${MUSIC}PNL%20Naha#songs`,
        'ytsearch8:PNL - Naha',
        'ytsearch8:PNL - Naha audio',
      ]);
    });

    it('skips a YouTube Music video it cannot read', async () => {
      const runYtDlp = fakeYtDlp({
        music: [
          ['t14o7gVU7LM', 'Pussy Champagne'],
          ['aaaaaaaaaaa', 'Pussy Champagne'],
        ],
        details: {
          [watch('aaaaaaaaaaa')]: { duration: 242, artists: ['Maevis'] },
        },
      });
      const fake = runYtDlp.getMockImplementation()!;
      runYtDlp.mockImplementation(async (args: string[]) => {
        if (args.at(-1) === watch('t14o7gVU7LM')) {
          throw new Error('Sign in to confirm your age');
        }
        return fake(args);
      });

      await expect(
        service.findOnYoutubeOne('Maevis', 'Pussy Champagne', 242000),
      ).resolves.toBe(watch('aaaaaaaaaaa'));
    });

    it('falls back on YouTube when YouTube Music fails', async () => {
      fakeYtDlp({
        music: new Error('yt-dlp failed'),
        search: {
          'PNL - Naha': [
            { id: 'Fw241mEDV-c', title: 'PNL - Naha', duration: 286 },
          ],
        },
      });

      await expect(
        service.findOnYoutubeOne('PNL', 'Naha', 285626),
      ).resolves.toBe(watch('Fw241mEDV-c'));
    });

    it('searches again when the first results are doubtful', async () => {
      const runYtDlp = fakeYtDlp({
        search: {
          'PNL - Naha': [
            { id: 'onizuka0000', title: 'PNL - Onizuka', duration: 286 },
          ],
          'PNL - Naha audio': [
            { id: 'c6cDPLTKttw', title: 'PNL - Naha (Audio)', duration: 286 },
          ],
        },
      });

      await expect(
        service.findOnYoutubeOne('PNL', 'Naha', 285626),
      ).resolves.toBe(watch('c6cDPLTKttw'));
      expect(targets(runYtDlp)).toEqual([
        `${MUSIC}PNL%20Naha#songs`,
        'ytsearch8:PNL - Naha',
        'ytsearch8:PNL - Naha audio',
      ]);
    });

    it('does not take a doubtful result: it gives it to the user', async () => {
      fakeYtDlp({
        search: {
          'PNL - Naha': [
            { id: 'onizuka0000', title: 'PNL - Onizuka', duration: 200 },
          ],
          'PNL - Naha audio': [
            { id: 'nahalive000', title: 'PNL - Naha (Live)', duration: 286 },
          ],
        },
      });

      const error = await service
        .findOnYoutubeOne('PNL', 'Naha', 285626)
        .catch((err) => err);

      expect(error).toBeInstanceOf(UncertainMatchError);
      // The result with the fewest doubts
      expect(error.url).toBe(watch('nahalive000'));
      expect(error.message).toContain(
        'Résultat YouTube douteux pour « PNL - Naha » : « PNL - Naha (Live) » (version « live »)',
      );
    });

    it('fails with the Spotify query when nothing is found', async () => {
      fakeYtDlp({});

      await expect(service.findOnYoutubeOne('PNL', 'Naha')).rejects.toThrow(
        'Aucun résultat YouTube pour « PNL - Naha »',
      );
    });
  });

  describe('YouTube account', () => {
    const ageError = new Error(
      'yt-dlp failed: ERROR: [youtube] t14o7gVU7LM: Sign in to confirm your age. ' +
        'Use --cookies-from-browser or --cookies for the authentication.',
    );
    const ok = { stdout: '{}', stderr: '' };
    const withConfig = (config: Record<string, string>) => {
      const s = new YoutubeService({
        get: (key: string) => config[key],
      } as any);
      const execYtDlp = vi.fn();
      (s as any).execYtDlp = execYtDlp;
      return { s, execYtDlp };
    };
    const run = (s: YoutubeService) => (s as any).runYtDlp(['--', 'url']);

    it('is not used when YouTube does not ask for it', async () => {
      const { s, execYtDlp } = withConfig({
        YT_COOKIES_FROM_BROWSER: 'safari',
      });
      execYtDlp.mockResolvedValue(ok);

      await run(s);
      expect(execYtDlp.mock.calls.map((call) => call[2])).toEqual([false]);
    });

    it('is used for an age restricted video', async () => {
      const { s, execYtDlp } = withConfig({
        YT_COOKIES_FROM_BROWSER: 'safari',
      });
      execYtDlp.mockRejectedValueOnce(ageError).mockResolvedValueOnce(ok);

      await expect(run(s)).resolves.toBe(ok);
      expect(execYtDlp.mock.calls.map((call) => call[2])).toEqual([
        false,
        true,
      ]);
    });

    it('is not tried for other errors, nor when there is none', async () => {
      const network = withConfig({ YT_COOKIES_FROM_BROWSER: 'safari' });
      network.execYtDlp.mockRejectedValue(
        new Error('yt-dlp failed: timed out'),
      );
      await expect(run(network.s)).rejects.toThrow('timed out');
      expect(network.execYtDlp).toHaveBeenCalledTimes(1);

      const noAccount = withConfig({});
      noAccount.execYtDlp.mockRejectedValue(ageError);
      await expect(run(noAccount.s)).rejects.toThrow('Sign in to confirm');
      expect(noAccount.execYtDlp).toHaveBeenCalledTimes(1);
    });

    it('passes the cookies to yt-dlp only when asked', () => {
      const { s } = withConfig({
        YT_COOKIES_FROM_BROWSER: 'safari',
        YT_COOKIES_FILE: '/tmp/cookies.txt',
      });
      const args = (withCookies: boolean) =>
        (s as any).baseArgs(withCookies) as string[];
      expect(args(false)).not.toContain('--cookies-from-browser');
      expect(args(false)).not.toContain('--cookies');
      expect(args(true)).toEqual(
        expect.arrayContaining([
          '--cookies',
          '/tmp/cookies.txt',
          '--cookies-from-browser',
          'safari',
        ]),
      );
    });
  });
});
