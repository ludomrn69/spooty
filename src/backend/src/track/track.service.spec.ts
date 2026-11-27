import type { Mock } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { TrackService } from './track.service';
import { SavedTrack, TrackEntity, TrackStatusEnum } from './track.entity';
import { UncertainMatchError } from '../shared/youtube.service';

describe('TrackService', () => {
  let service: TrackService;
  let repository: { [k: string]: Mock };
  let searchQueue: { add: Mock };
  let downloadQueue: { add: Mock };
  let youtubeService: {
    findOnYoutubeOne: Mock;
    downloadAndFormat: Mock;
  };
  let spotifyService: { getTrackDetails: Mock };
  let folder: string;
  let calls: string[];

  const playlist = { id: 1, name: 'P', spotifyUrl: '' };

  beforeEach(() => {
    calls = [];
    folder = mkdtempSync(join(tmpdir(), 'spooty-test-'));
    repository = {
      findOne: vi.fn(),
      find: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockImplementation(async () => calls.push('update')),
    };
    youtubeService = {
      findOnYoutubeOne: vi.fn().mockResolvedValue('https://youtu.be/x'),
      downloadAndFormat: vi.fn(),
    };
    spotifyService = { getTrackDetails: vi.fn().mockResolvedValue({}) };
    service = new TrackService(
      repository as any,
      { get: (key: string) => (key === 'FORMAT' ? 'mp3' : undefined) } as any,
      {
        getPlaylistFolderPath: () => folder,
        stripFileIllegalChars: (t: string) => t,
      } as any,
      youtubeService as any,
      spotifyService as any,
    );
    searchQueue = {
      add: vi.fn().mockImplementation(() => calls.push('search')),
    };
    downloadQueue = {
      add: vi.fn().mockImplementation(() => calls.push('download')),
    };
    (service as any).searchQueue = searchQueue;
    (service as any).downloadQueue = downloadQueue;
    service.io = { emit: vi.fn() } as any;
  });

  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  describe('retry', () => {
    it('resets the track before queueing it again', async () => {
      const track: TrackEntity = {
        id: 3,
        artist: 'A',
        name: 'T',
        status: TrackStatusEnum.Error,
        error: 'boom',
        playlist,
      };
      repository.findOne.mockResolvedValue(track);

      await service.retry(3);

      expect(calls).toEqual(['update', 'search']);
      expect(repository.update).toHaveBeenCalledWith(
        3,
        expect.objectContaining({ status: TrackStatusEnum.New, error: null }),
      );
      expect(searchQueue.add).toHaveBeenCalledWith(
        'id-3',
        expect.objectContaining({ id: 3, status: TrackStatusEnum.New }),
      );
    });

    it('does nothing for an unknown track', async () => {
      repository.findOne.mockResolvedValue(null);
      await service.retry(42);
      expect(calls).toEqual([]);
    });
  });

  describe('download anyway', () => {
    const doubtful = (changes: Partial<TrackEntity> = {}): TrackEntity => ({
      id: 3,
      artist: 'A',
      name: 'T',
      status: TrackStatusEnum.Error,
      error: 'Résultat douteux',
      youtubeUrl: 'https://youtu.be/doubt',
      playlist,
      ...changes,
    });

    it('downloads the video found, without searching again', async () => {
      repository.findOne.mockResolvedValue(doubtful());

      await service.downloadAnyway(3);

      expect(calls).toEqual(['update', 'download']);
      expect(downloadQueue.add).toHaveBeenCalledWith(
        'id-3',
        expect.objectContaining({
          status: TrackStatusEnum.Queued,
          error: null,
          youtubeUrl: 'https://youtu.be/doubt',
        }),
      );
    });

    it('does nothing without a video, or for a track not in error', async () => {
      for (const track of [
        null,
        doubtful({ youtubeUrl: undefined }),
        doubtful({ status: TrackStatusEnum.Completed }),
      ]) {
        repository.findOne.mockResolvedValue(track);
        await service.downloadAnyway(3);
      }
      expect(calls).toEqual([]);
    });
  });

  describe('file name', () => {
    it('uses the numbered name fixed at creation', () => {
      expect(
        service.getTrackFileName({
          artist: 'A',
          name: 'T',
          fileName: '03 - A - T',
        }),
      ).toBe('03 - A - T.mp3');
    });

    it('keeps the old name for tracks created before the numbering', () => {
      expect(service.getTrackFileName({ artist: 'A', name: 'T' })).toBe(
        'A - T.mp3',
      );
    });
  });

  describe('search', () => {
    const track = (): SavedTrack => ({
      id: 7,
      artist: 'A',
      name: 'T',
      fileName: '01 - A - T',
      spotifyUrl: 'https://open.spotify.com/track/abc',
      playlist,
    });

    it('does not download again a file that is already there', async () => {
      repository.findOne.mockResolvedValue(track());
      writeFileSync(join(folder, '01 - A - T.mp3'), 'mp3');

      await service.findOnYoutube(track());

      expect(youtubeService.findOnYoutubeOne).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ status: TrackStatusEnum.Completed }),
      );
      expect(downloadQueue.add).not.toHaveBeenCalled();
    });

    it('fills the album, the cover and the year missing from playlists', async () => {
      repository.findOne.mockResolvedValue(track());
      spotifyService.getTrackDetails.mockResolvedValue({
        name: 'Other name',
        album: 'Album',
        albumArtist: 'A',
        year: 2005,
        coverUrl: 'cover.jpg',
        durationMs: 1000,
      });

      await service.findOnYoutube(track());

      expect(youtubeService.findOnYoutubeOne).toHaveBeenCalledWith(
        'A',
        'T',
        1000,
      );
      const queued = downloadQueue.add.mock.calls[0][1];
      // Name kept: it is part of the file name
      expect(queued).toEqual(
        expect.objectContaining({
          name: 'T',
          album: 'Album',
          albumArtist: 'A',
          year: 2005,
          coverUrl: 'cover.jpg',
          status: TrackStatusEnum.Queued,
        }),
      );
    });

    it('still downloads the track when Spotify does not answer', async () => {
      repository.findOne.mockResolvedValue(track());
      spotifyService.getTrackDetails.mockRejectedValue(new Error('down'));

      await service.findOnYoutube(track());

      expect(downloadQueue.add).toHaveBeenCalledWith(
        'id-7',
        expect.objectContaining({ youtubeUrl: 'https://youtu.be/x' }),
      );
    });

    it('keeps a doubtful video and the Spotify details for the user', async () => {
      repository.findOne.mockResolvedValue(track());
      spotifyService.getTrackDetails.mockResolvedValue({ album: 'Album' });
      youtubeService.findOnYoutubeOne.mockRejectedValue(
        new UncertainMatchError('https://youtu.be/doubt', 'Résultat douteux'),
      );

      await service.findOnYoutube(track());

      expect(downloadQueue.add).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenLastCalledWith(
        7,
        expect.objectContaining({
          status: TrackStatusEnum.Error,
          error: 'Error: Résultat douteux',
          youtubeUrl: 'https://youtu.be/doubt',
          album: 'Album',
        }),
      );
    });

    it('never writes the playlist relation through update()', async () => {
      repository.findOne.mockResolvedValue(track());
      await service.findOnYoutube(track());
      repository.update.mock.calls.forEach(([, columns]) =>
        expect(columns.playlist).toBeUndefined(),
      );
    });
  });

  describe('resume on startup', () => {
    it('re-queues unfinished tracks in the right queue, oldest first', async () => {
      repository.find.mockResolvedValue([
        {
          id: 2,
          artist: 'A',
          name: 'searching',
          status: TrackStatusEnum.Searching,
          playlist,
        },
        {
          id: 1,
          artist: 'A',
          name: 'new',
          status: TrackStatusEnum.New,
          playlist,
        },
        {
          id: 3,
          artist: 'A',
          name: 'queued',
          status: TrackStatusEnum.Queued,
          youtubeUrl: 'yt',
          playlist,
        },
        {
          id: 4,
          artist: 'A',
          name: 'downloading',
          status: TrackStatusEnum.Downloading,
          youtubeUrl: 'yt',
          playlist,
        },
        {
          id: 5,
          artist: 'A',
          name: 'queued without url',
          status: TrackStatusEnum.Queued,
          playlist,
        },
        { id: 6, artist: 'A', name: 'orphan', status: TrackStatusEnum.New },
      ]);

      service.onApplicationBootstrap();
      await new Promise((r) => setImmediate(r));

      const keys = (queue: { add: Mock }) =>
        queue.add.mock.calls.map((c) => c[0]);
      expect(keys(searchQueue)).toEqual(['id-1', 'id-2', 'id-5']);
      expect(keys(downloadQueue)).toEqual(['id-3', 'id-4']);
    });

    it('does not crash the app when the database fails', async () => {
      repository.find.mockRejectedValue(new Error('down'));
      expect(() => service.onApplicationBootstrap()).not.toThrow();
      await new Promise((r) => setImmediate(r));
    });
  });
});
