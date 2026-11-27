import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Socket } from 'ngx-socket-io';
import { firstValueFrom } from 'rxjs';
import { PlaylistService, PlaylistStatusEnum } from './playlist.service';
import { Playlist } from '../models/playlist';
import { TrackStatusEnum } from '../models/track';

describe('PlaylistService', () => {
  let service: PlaylistService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Socket, useValue: { on: () => undefined } },
      ],
    });
    service = TestBed.inject(PlaylistService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** Loads one playlist (id 1) with tracks having the given statuses, then returns its status. */
  async function statusOf(
    statuses: TrackStatusEnum[],
    playlist: Partial<Playlist> = {},
  ): Promise<PlaylistStatusEnum> {
    service.fetch();
    http
      .expectOne('/api/playlist')
      .flush([
        {
          id: 1,
          name: 'P',
          spotifyUrl: '',
          active: false,
          createdAt: 0,
          ...playlist,
        },
      ]);
    http
      .expectOne('/api/track/playlist/1')
      .flush(
        statuses.map((status, i) => ({
          id: i + 1,
          artist: 'A',
          name: `T${i}`,
          spotifyUrl: '',
          youtubeUrl: '',
          status,
        })),
      );
    return firstValueFrom(service.getStatus$(1));
  }

  const { Completed, Error, Downloading } = TrackStatusEnum;

  it('is completed when every track is downloaded', async () => {
    expect(await statusOf([Completed, Completed])).toBe(
      PlaylistStatusEnum.Completed,
    );
  });

  it('is subscribed when every track is downloaded and the playlist is followed', async () => {
    expect(await statusOf([Completed], { active: true })).toBe(
      PlaylistStatusEnum.Subscribed,
    );
  });

  it('is a warning when a single track failed', async () => {
    expect(await statusOf([Completed, Completed, Error])).toBe(
      PlaylistStatusEnum.Warning,
    );
  });

  it('is in progress while tracks are downloading', async () => {
    expect(await statusOf([Completed, Downloading])).toBe(
      PlaylistStatusEnum.InProgress,
    );
  });

  it('is an error when every track failed', async () => {
    expect(await statusOf([Error, Error])).toBe(PlaylistStatusEnum.Error);
  });

  it('is an error when the playlist itself failed', async () => {
    expect(await statusOf([], { error: 'Unsupported Spotify URL' })).toBe(
      PlaylistStatusEnum.Error,
    );
  });

  it('is in progress, not an error, while its tracks are not added yet', async () => {
    expect(await statusOf([])).toBe(PlaylistStatusEnum.InProgress);
  });
});
