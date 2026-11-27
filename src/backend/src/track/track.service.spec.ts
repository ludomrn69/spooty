import { TrackService } from './track.service';
import { TrackEntity, TrackStatusEnum } from './track.entity';

describe('TrackService', () => {
  let service: TrackService;
  let repository: { [k: string]: jest.Mock };
  let searchQueue: { add: jest.Mock };
  let downloadQueue: { add: jest.Mock };
  let calls: string[];

  const playlist = { id: 1, name: 'P', spotifyUrl: '' };

  beforeEach(() => {
    calls = [];
    repository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockImplementation(async () => calls.push('update')),
    };
    searchQueue = { add: jest.fn().mockImplementation(async () => calls.push('search')) };
    downloadQueue = { add: jest.fn().mockImplementation(async () => calls.push('download')) };
    service = new TrackService(
      repository as any,
      downloadQueue as any,
      searchQueue as any,
      { get: () => 'mp3' } as any,
      {} as any,
      {} as any,
    );
    service.io = { emit: jest.fn() } as any;
  });

  describe('retry', () => {
    it('resets the track before queueing it again', async () => {
      const track: TrackEntity = {
        id: 3, artist: 'A', name: 'T', status: TrackStatusEnum.Error, error: 'boom', playlist,
      };
      repository.findOne.mockResolvedValue(track);

      await service.retry(3);

      expect(calls).toEqual(['update', 'search']);
      expect(repository.update).toHaveBeenCalledWith(
        3,
        expect.objectContaining({ status: TrackStatusEnum.New, error: null }),
      );
      expect(searchQueue.add).toHaveBeenCalledWith(
        '',
        expect.objectContaining({ id: 3, status: TrackStatusEnum.New }),
        { jobId: 'id-3' },
      );
    });

    it('does nothing for an unknown track', async () => {
      repository.findOne.mockResolvedValue(null);
      await service.retry(42);
      expect(calls).toEqual([]);
    });
  });

  describe('file name', () => {
    it('uses the numbered name fixed at creation', () => {
      expect(service.getTrackFileName({ artist: 'A', name: 'T', fileName: '03 - A - T' })).toBe('03 - A - T.mp3');
    });

    it('keeps the old name for tracks created before the numbering', () => {
      (service as any).utilsService = { stripFileIllegalChars: (t: string) => t };
      expect(service.getTrackFileName({ artist: 'A', name: 'T' })).toBe('A - T.mp3');
    });
  });

  describe('resume on startup', () => {
    it('re-queues unfinished tracks in the right queue', async () => {
      repository.find.mockResolvedValue([
        { id: 1, artist: 'A', name: 'new', status: TrackStatusEnum.New, playlist },
        { id: 2, artist: 'A', name: 'searching', status: TrackStatusEnum.Searching, playlist },
        { id: 3, artist: 'A', name: 'queued', status: TrackStatusEnum.Queued, youtubeUrl: 'yt', playlist },
        { id: 4, artist: 'A', name: 'downloading', status: TrackStatusEnum.Downloading, youtubeUrl: 'yt', playlist },
        { id: 5, artist: 'A', name: 'queued without url', status: TrackStatusEnum.Queued, playlist },
      ]);

      service.onApplicationBootstrap();
      await new Promise((r) => setImmediate(r));

      const ids = (queue: { add: jest.Mock }) => queue.add.mock.calls.map((c) => c[2].jobId);
      expect(ids(searchQueue)).toEqual(['id-1', 'id-2', 'id-5']);
      expect(ids(downloadQueue)).toEqual(['id-3', 'id-4']);
    });

    it('does not crash the app when the database or Redis fails', async () => {
      repository.find.mockRejectedValue(new Error('down'));
      expect(() => service.onApplicationBootstrap()).not.toThrow();
      await new Promise((r) => setImmediate(r));
    });
  });
});
