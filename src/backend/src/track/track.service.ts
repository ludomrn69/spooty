import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TrackEntity, TrackStatusEnum } from './track.entity';
import { PlaylistEntity } from '../playlist/playlist.entity';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'path';
import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';
import { EnvironmentEnum } from '../environmentEnum';
import { UtilsService } from '../shared/utils.service';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { YoutubeService } from '../shared/youtube.service';

enum WsTrackOperation {
  New = 'trackNew',
  Update = 'trackUpdate',
  Delete = 'trackDelete',
}

@WebSocketGateway()
@Injectable()
export class TrackService implements OnApplicationBootstrap {
  @WebSocketServer() io: Server;
  private readonly logger = new Logger(TrackService.name);

  constructor(
    @InjectRepository(TrackEntity)
    private repository: Repository<TrackEntity>,
    @InjectQueue('track-download-processor') private trackDownloadQueue: Queue,
    @InjectQueue('track-search-processor') private trackSearchQueue: Queue,
    private readonly configService: ConfigService,
    private readonly utilsService: UtilsService,
    private readonly youtubeService: YoutubeService,
  ) {}

  getAll(
    where?: { [key: string]: any },
    relations: Record<string, boolean> = {},
  ): Promise<TrackEntity[]> {
    return this.repository.find({ where, relations });
  }

  getAllByPlaylist(id: number): Promise<TrackEntity[]> {
    return this.repository.find({ where: { playlist: { id } } });
  }

  get(id: number): Promise<TrackEntity | null> {
    return this.repository.findOne({ where: { id }, relations: ['playlist'] });
  }

  async remove(id: number): Promise<void> {
    await this.repository.delete(id);
    this.io.emit(WsTrackOperation.Delete, { id });
  }

  async create(track: TrackEntity, playlist?: PlaylistEntity): Promise<void> {
    const savedTrack = await this.repository.save({
      ...track,
      createdAt: Date.now(),
      playlist,
    });
    await this.trackSearchQueue.add('', savedTrack, {
      jobId: `id-${savedTrack.id}`,
    });
    this.io.emit(WsTrackOperation.New, {
      track: savedTrack,
      playlistId: playlist.id,
    });
  }

  async update(id: number, track: TrackEntity): Promise<void> {
    await this.repository.update(id, track);
    this.io.emit(WsTrackOperation.Update, track);
  }

  async retry(id: number): Promise<void> {
    const track = await this.get(id);
    if (!track) {
      return;
    }
    // Reset the status first, otherwise it could overwrite the progress of the new job
    const resetTrack = { ...track, status: TrackStatusEnum.New, error: null };
    await this.update(id, resetTrack);
    await this.trackSearchQueue.add('', resetTrack, { jobId: `id-${id}` });
  }

  /**
   * The queues live in Redis, which Spooty starts without persistence: tracks that were
   * waiting or in progress when the app stopped would stay stuck forever. Re-queue them.
   */
  onApplicationBootstrap(): void {
    // Not awaited: the server must start even if Redis is not reachable yet
    this.resumeUnfinishedTracks().catch((err) =>
      this.logger.error(`Unable to resume unfinished tracks: ${err}`),
    );
  }

  private async resumeUnfinishedTracks(): Promise<void> {
    const unfinished = await this.getAll(
      {
        status: In([
          TrackStatusEnum.New,
          TrackStatusEnum.Searching,
          TrackStatusEnum.Queued,
          TrackStatusEnum.Downloading,
        ]),
      },
      { playlist: true },
    );
    for (const track of unfinished) {
      if (!track.playlist) {
        continue;
      }
      // jobId deduplication: tracks still queued in a persistent Redis are not added twice
      const canDownload =
        track.youtubeUrl &&
        [TrackStatusEnum.Queued, TrackStatusEnum.Downloading].includes(track.status);
      const queue = canDownload ? this.trackDownloadQueue : this.trackSearchQueue;
      await queue.add('', track, { jobId: `id-${track.id}` });
    }
    if (unfinished.length) {
      this.logger.log(`Resumed ${unfinished.length} unfinished track(s)`);
    }
  }

  async findOnYoutube(track: TrackEntity): Promise<void> {
    if (!(await this.get(track.id))) {
      return;
    }
    await this.update(track.id, {
      ...track,
      status: TrackStatusEnum.Searching,
    });
    try {
      const youtubeUrl = await this.youtubeService.findOnYoutubeOne(
        track.artist,
        track.name,
        track.durationMs,
      );
      const updatedTrack = {
        ...track,
        youtubeUrl,
        error: null,
        status: TrackStatusEnum.Queued,
      };
      await this.update(track.id, updatedTrack);
      await this.trackDownloadQueue.add('', updatedTrack, {
        jobId: `id-${updatedTrack.id}`,
      });
    } catch (err) {
      this.logger.error(err);
      await this.update(track.id, {
        ...track,
        error: String(err),
        status: TrackStatusEnum.Error,
      });
    }
  }

  async downloadFromYoutube(track: TrackEntity): Promise<void> {
    if (!(await this.get(track.id))) {
      return;
    }
    await this.update(track.id, {
      ...track,
      status: TrackStatusEnum.Downloading,
    });
    let error: string;
    try {
      if (!track.youtubeUrl) {
        throw new Error('No YouTube URL found for this track');
      }
      const folderName = this.getFolderName(track, track.playlist);
      await this.youtubeService.downloadAndFormat(track, folderName);
    } catch (err) {
      this.logger.error(err);
      error = String(err);
    }
    const updatedTrack = {
      ...track,
      status: error ? TrackStatusEnum.Error : TrackStatusEnum.Completed,
      error: error ?? null,
    };
    await this.update(track.id, updatedTrack);
  }

  getTrackFileName(track: TrackEntity): string {
    // Tracks created before the numbering have no stored file name
    const baseName =
      track.fileName ??
      this.utilsService.stripFileIllegalChars(`${track.artist} - ${track.name}`);
    const format = this.configService.get<string>(EnvironmentEnum.FORMAT) || 'mp3';
    return `${baseName}.${format}`;
  }

  getFolderName(track: TrackEntity, playlist: PlaylistEntity): string {
    return resolve(
      this.utilsService.getPlaylistFolderPath(playlist.name),
      this.getTrackFileName(track),
    );
  }
}
