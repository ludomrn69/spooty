import type { Mock } from 'vitest';
import { tmpdir } from 'os';
import { PlaylistService } from './playlist.service';
import { PlaylistEntity } from './playlist.entity';
import { UtilsService } from '../shared/utils.service';

describe('PlaylistService', () => {
  let service: PlaylistService;
  let repository: { [k: string]: Mock };
  let trackService: { [k: string]: Mock };
  let spotifyService: { getCollection: Mock };
  let utilsService: UtilsService;

  beforeEach(() => {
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
    // Folder creation is not under test: point it to a throwaway path
    vi.spyOn(utilsService, 'getPlaylistFolderPath').mockReturnValue(tmpdir());
    service = new PlaylistService(
      repository as any,
      trackService as any,
      utilsService as any,
      spotifyService as any,
      {} as any,
    );
    service.io = { emit: vi.fn() } as any;
  });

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
});
