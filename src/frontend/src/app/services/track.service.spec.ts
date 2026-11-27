import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Socket } from 'ngx-socket-io';
import { firstValueFrom } from 'rxjs';
import { TrackService } from './track.service';
import { Track, TrackStatusEnum } from '../models/track';

describe('TrackService', () => {
  let service: TrackService;
  let handlers: Record<string, (data: any) => void>;

  const track = (id: number): Track => ({
    id,
    artist: 'Artist',
    name: `Track ${id}`,
    spotifyUrl: '',
    youtubeUrl: '',
    status: TrackStatusEnum.New,
  });

  beforeEach(() => {
    handlers = {};
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        {
          provide: Socket,
          useValue: {
            on: (event: string, cb: (data: any) => void) =>
              (handlers[event] = cb),
          },
        },
      ],
    });
    service = TestBed.inject(TrackService);
  });

  it('should add tracks pushed by the server', async () => {
    handlers['trackNew']({ track: track(5), playlistId: 1 });
    expect(
      (await firstValueFrom(service.getAllByPlaylist(1))).map((t) => t.id),
    ).toEqual([5]);
  });

  it('retries a track with a POST', () => {
    const http = TestBed.inject(HttpTestingController);
    service.retry(5);
    const req = http.expectOne('/api/track/5/retry');
    expect(req.request.method).toBe('POST');
    req.flush(null);
    http.verify();
  });

  it('downloads the video found for a track with a POST', () => {
    const http = TestBed.inject(HttpTestingController);
    service.downloadAnyway(5);
    const req = http.expectOne('/api/track/5/download-anyway');
    expect(req.request.method).toBe('POST');
    req.flush(null);
    http.verify();
  });

  it('should remove a deleted track even when the server sends its id as a string', async () => {
    handlers['trackNew']({ track: track(5), playlistId: 1 });
    handlers['trackNew']({ track: track(6), playlistId: 1 });
    handlers['trackDelete']({ id: '5' });
    expect(
      (await firstValueFrom(service.getAllByPlaylist(1))).map((t) => t.id),
    ).toEqual([6]);
  });
});
