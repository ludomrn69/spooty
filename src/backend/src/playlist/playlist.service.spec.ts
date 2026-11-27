import type { Mock } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { PlaylistService, TRUNCATED_WARNING } from './playlist.service';
import { PlaylistEntity } from './playlist.entity';
import { UtilsService } from '../shared/utils.service';

describe('PlaylistService', () => {
  let service: PlaylistService;
  let repository: { [k: string]: Mock };
  let trackService: { [k: string]: Mock };
  let spotifyService: { getCollection: Mock };
  let utilsService: UtilsService;
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'spooty-test-'));
    repository = {
      save: vi.fn().mockImplementation(async (p) => ({ id: 1, ...p })),
      update: vi.fn(),
      findOneBy: vi.fn().mockResolvedValue({}),
      find: vi.fn(),
    };
    trackService = {
      create: vi.fn(),
      getAllByPlaylist: vi.fn().mockResolvedValue([]),
    };
    spotifyService = { getCollection: vi.fn() };
    utilsService = new UtilsService({ get: () => '' } as any);
    // Every playlist folder is this throwaway one
    vi.spyOn(utilsService, 'getPlaylistFolderPath').mockReturnValue(folder);
    service = new PlaylistService(
      repository as any,
      trackService as any,
      utilsService as any,
      spotifyService as any,
      {} as any,
    );
    service.io = { emit: vi.fn() } as any;
  });

  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('marks a playlist without any track as failed', async () => {
    spotifyService.getCollection.mockResolvedValue({
      name: 'Empty',
      type: 'playlist',
      tracks: [],
    });

    await service.create({
      spotifyUrl: 'https://open.spotify.com/playlist/x',
    } as PlaylistEntity);

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Empty',
        error: 'Aucun morceau trouvé dans « Empty »',
      }),
    );
    expect(trackService.create).not.toHaveBeenCalled();
  });

  it('names a subscribed playlist that failed at creation once Spotify answers', async () => {
    const playlist = {
      id: 7,
      spotifyUrl: 'url',
      active: true,
      error: 'timeout',
      name: null,
    };
    repository.find.mockResolvedValue([playlist]);
    spotifyService.getCollection.mockResolvedValue({
      name: 'Recovered',
      type: 'playlist',
      tracks: [
        {
          name: 'T',
          artist: 'A',
          spotifyUrl: 'https://open.spotify.com/track/1',
        },
      ],
    });

    await service.checkActivePlaylists();

    expect(repository.update).toHaveBeenCalledWith(7, {
      error: null,
      name: 'Recovered',
      warning: null,
    });
    expect(utilsService.getPlaylistFolderPath).toHaveBeenCalledWith(
      'Recovered',
    );
    expect(trackService.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'T' }),
      expect.objectContaining({ id: 7, name: 'Recovered' }),
    );
  });

  it('only adds tracks that are not known yet', async () => {
    const playlist = { id: 7, spotifyUrl: 'url', active: true, name: 'P' };
    repository.find.mockResolvedValue([playlist]);
    trackService.getAllByPlaylist.mockResolvedValue([
      {
        artist: 'A',
        name: 'Old',
        spotifyUrl: 'https://open.spotify.com/track/1',
      },
    ]);
    spotifyService.getCollection.mockResolvedValue({
      name: 'P',
      type: 'playlist',
      tracks: [
        {
          name: 'Old',
          artist: 'A',
          spotifyUrl: 'https://open.spotify.com/track/1',
        },
        {
          name: 'New',
          artist: 'A',
          spotifyUrl: 'https://open.spotify.com/track/2',
        },
      ],
    });

    await service.checkActivePlaylists();

    expect(repository.update).not.toHaveBeenCalled();
    expect(trackService.create).toHaveBeenCalledTimes(1);
    // Numbered after its position in the Spotify playlist
    expect(trackService.create.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        name: 'New',
        trackNumber: 2,
        fileName: '02 - A - New',
      }),
    );
  });

  it('numbers the tracks in the Spotify order', async () => {
    spotifyService.getCollection.mockResolvedValue({
      name: 'Album',
      type: 'album',
      tracks: [
        {
          name: 'Intro',
          artist: 'A',
          album: 'Album',
          albumArtist: 'A',
          year: 2005,
        },
        {
          name: 'Outro: the end?',
          artist: 'A, B',
          album: 'Album',
          albumArtist: 'A',
          year: 2005,
        },
      ],
    });

    await service.create({
      spotifyUrl: 'https://open.spotify.com/album/x',
    } as PlaylistEntity);

    expect(
      trackService.create.mock.calls.map((c) => [
        c[0].trackNumber,
        c[0].fileName,
      ]),
    ).toEqual([
      [1, '01 - A - Intro'],
      [2, '02 - A, B - Outro- the end-'],
    ]);
    // Everything the tags need: "2/2", album artist despite the featuring, year
    expect(trackService.create.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        trackTotal: 2,
        album: 'Album',
        albumArtist: 'A',
        year: 2005,
      }),
    );
  });

  it('numbers the new tracks of a followed playlist after the existing ones', async () => {
    const playlist = { id: 7, spotifyUrl: 'url', active: true, name: 'P' };
    repository.find.mockResolvedValue([playlist]);
    const url = (n: number) => `https://open.spotify.com/track/${n}`;
    // 01 to 03 in the list; 04 was removed from the list but its file is still there
    trackService.getAllByPlaylist.mockResolvedValue(
      [1, 2, 3].map((n) => ({
        artist: 'A',
        name: `T${n}`,
        spotifyUrl: url(n),
        trackNumber: n,
      })),
    );
    writeFileSync(join(folder, '04 - A - Removed.mp3'), '');
    // On Spotify, "New" was inserted in second position
    spotifyService.getCollection.mockResolvedValue({
      name: 'P',
      type: 'playlist',
      tracks: [
        { name: 'T1', artist: 'A', spotifyUrl: url(1) },
        { name: 'New', artist: 'A', spotifyUrl: url(9) },
        { name: 'T2', artist: 'A', spotifyUrl: url(2) },
        { name: 'T3', artist: 'A', spotifyUrl: url(3) },
        { name: 'Last', artist: 'A', spotifyUrl: url(10) },
      ],
    });
    await service.checkActivePlaylists();
    expect(
      trackService.create.mock.calls.map((c) => [
        c[0].fileName,
        c[0].trackNumber,
        c[0].trackTotal,
      ]),
    ).toEqual([
      ['05 - A - New', 5, 6],
      ['06 - A - Last', 6, 6],
    ]);
  });

  it('warns when Spotify may not have listed every track', async () => {
    spotifyService.getCollection.mockResolvedValue({
      name: 'Big',
      type: 'playlist',
      truncated: true,
      tracks: [{ name: 'T', artist: 'A' }],
    });
    await service.create({
      spotifyUrl: 'https://open.spotify.com/playlist/x',
    } as PlaylistEntity);
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({ warning: TRUNCATED_WARNING }),
    );
    // Still downloaded
    expect(trackService.create).toHaveBeenCalledTimes(1);
  });

  it('updates the warning of a followed playlist', async () => {
    const playlist = {
      id: 7,
      spotifyUrl: 'url',
      active: true,
      name: 'P',
      warning: TRUNCATED_WARNING,
    };
    repository.find.mockResolvedValue([playlist]);
    spotifyService.getCollection.mockResolvedValue({
      name: 'P',
      type: 'playlist',
      truncated: false,
      tracks: [],
    });
    await service.checkActivePlaylists();
    expect(repository.update).toHaveBeenCalledWith(7, {
      error: null,
      name: 'P',
      warning: null,
    });
  });

  describe('followed playlists check', () => {
    const settle = () => new Promise((r) => setImmediate(r));

    it('runs at startup, not only after an hour', async () => {
      repository.find.mockResolvedValue([]);

      service.onApplicationBootstrap();
      await settle();

      expect(repository.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { active: true } }),
      );
    });

    it('never runs twice at once', async () => {
      let answer!: (playlists: PlaylistEntity[]) => void;
      repository.find.mockReturnValue(new Promise((r) => (answer = r)));

      const first = service.checkActivePlaylists();
      await service.checkActivePlaylists();
      answer([]);
      await first;
      expect(repository.find).toHaveBeenCalledTimes(1);

      // Once done, the next check runs
      repository.find.mockResolvedValue([]);
      await service.checkActivePlaylists();
      expect(repository.find).toHaveBeenCalledTimes(2);
    });

    it('does not crash the app when the database fails', async () => {
      repository.find.mockRejectedValue(new Error('down'));
      expect(() => service.onApplicationBootstrap()).not.toThrow();
      await settle();
      await expect(service.checkActivePlaylists()).resolves.toBeUndefined();
    });
  });
});
