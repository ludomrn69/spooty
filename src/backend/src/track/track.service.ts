import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { SavedTrack, TrackEntity, TrackStatusEnum } from './track.entity';
import { PlaylistEntity } from '../playlist/playlist.entity';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'path';
import * as fs from 'fs';
import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';
import { EnvironmentEnum } from '../environmentEnum';
import { UtilsService } from '../shared/utils.service';
import { UncertainMatchError, YoutubeService } from '../shared/youtube.service';
import { SpotifyService } from '../shared/spotify.service';
import { WorkQueue } from '../shared/work-queue';

enum WsTrackOperation {
  New = 'trackNew',
  Update = 'trackUpdate',
  Delete = 'trackDelete',
}

const DEFAULT_DOWNLOAD_CONCURRENCY = 3;
/** Searches are quick, and too many at once would get Spooty blocked by YouTube */
const SEARCH_CONCURRENCY = 2;

@WebSocketGateway()
@Injectable()
export class TrackService implements OnApplicationBootstrap {
  @WebSocketServer() io: Server;
  private readonly logger = new Logger(TrackService.name);
  readonly searchQueue: WorkQueue<SavedTrack>;
  readonly downloadQueue: WorkQueue<SavedTrack>;

  constructor(
    @InjectRepository(TrackEntity)
    private repository: Repository<TrackEntity>,
    private readonly configService: ConfigService,
    private readonly utilsService: UtilsService,
    private readonly youtubeService: YoutubeService,
    private readonly spotifyService: SpotifyService,
  ) {
    const configured = Number(
      this.configService.get<string>(EnvironmentEnum.DOWNLOAD_CONCURRENCY),
    );
    const downloadConcurrency =
      Number.isInteger(configured) && configured > 0
        ? configured
        : DEFAULT_DOWNLOAD_CONCURRENCY;
    this.searchQueue = new WorkQueue('search', SEARCH_CONCURRENCY, (track) =>
      this.findOnYoutube(track),
    );
    this.downloadQueue = new WorkQueue(
      'download',
      downloadConcurrency,
      (track) => this.downloadFromYoutube(track),
    );
  }

  // Everything read from the database has an id

  getAll(
    where?: { [key: string]: any },
    relations: Record<string, boolean> = {},
  ): Promise<SavedTrack[]> {
    return this.repository.find({ where, relations }) as Promise<SavedTrack[]>;
  }

  getAllByPlaylist(id: number): Promise<SavedTrack[]> {
    return this.repository.find({ where: { playlist: { id } } }) as Promise<
      SavedTrack[]
    >;
  }

  get(id: number): Promise<SavedTrack | null> {
    return this.repository.findOne({
      where: { id },
      relations: { playlist: true },
    }) as Promise<SavedTrack | null>;
  }

  async remove(id: number): Promise<void> {
    await this.repository.delete(id);
    this.io.emit(WsTrackOperation.Delete, { id });
  }

  async create(track: TrackEntity, playlist: PlaylistEntity): Promise<void> {
    const savedTrack = (await this.repository.save({
      ...track,
      createdAt: Date.now(),
      playlist,
    })) as SavedTrack;
    this.searchQueue.add(this.jobKey(savedTrack), savedTrack);
    this.io.emit(WsTrackOperation.New, {
      track: savedTrack,
      playlistId: playlist.id,
    });
  }

  async update(id: number, track: TrackEntity): Promise<void> {
    await this.repository.update(id, this.withoutRelations(track));
    this.io.emit(WsTrackOperation.Update, track);
  }

  async retry(id: number): Promise<void> {
    const track = await this.get(id);
    if (!track) {
      return;
    }
    // Reset the status first, otherwise it could overwrite the progress of the new job
    const resetTrack: SavedTrack = {
      ...track,
      status: TrackStatusEnum.New,
      error: null,
    };
    await this.update(id, resetTrack);
    this.searchQueue.add(this.jobKey(resetTrack), resetTrack);
  }

  /**
   * The queues only live in memory: tracks that were waiting or in progress when the app
   * stopped are queued again at startup.
   */
  onApplicationBootstrap(): void {
    // Not awaited: the server must start even if this fails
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
    let resumed = 0;
    // Oldest first, so that an album keeps its order
    for (const track of unfinished.sort((a, b) => (a.id ?? 0) - (b.id ?? 0))) {
      if (!track.playlist) {
        continue;
      }
      const canDownload =
        !!track.youtubeUrl &&
        (track.status === TrackStatusEnum.Queued ||
          track.status === TrackStatusEnum.Downloading);
      const queue = canDownload ? this.downloadQueue : this.searchQueue;
      queue.add(this.jobKey(track), track);
      resumed++;
    }
    if (resumed) {
      this.logger.log(`Resumed ${resumed} unfinished track(s)`);
    }
  }

  async findOnYoutube(track: SavedTrack): Promise<void> {
    if (!(await this.get(track.id))) {
      return;
    }
    // Already downloaded (same album added again, playlist removed then added back…)
    if (track.playlist && this.isDownloaded(track, track.playlist)) {
      await this.update(track.id, {
        ...track,
        status: TrackStatusEnum.Completed,
        error: null,
      });
      return;
    }
    await this.update(track.id, {
      ...track,
      status: TrackStatusEnum.Searching,
    });
    // Never fails. Kept even when the search does: "download anyway" needs it
    const details = await this.completeDetails(track);
    try {
      const youtubeUrl = await this.youtubeService.findOnYoutubeOne(
        details.artist,
        details.name,
        details.durationMs,
      );
      const updatedTrack = {
        ...details,
        youtubeUrl,
        error: null,
        status: TrackStatusEnum.Queued,
      };
      await this.update(track.id, updatedTrack);
      this.downloadQueue.add(this.jobKey(updatedTrack), updatedTrack);
    } catch (err) {
      const doubtful = err instanceof UncertainMatchError;
      if (doubtful) {
        this.logger.warn(err.message);
      } else {
        this.logger.error(err);
      }
      await this.update(track.id, {
        ...details,
        // The doubtful video is kept: the user checks it, then may download it anyway
        youtubeUrl: doubtful ? err.url : details.youtubeUrl,
        error: String(err),
        status: TrackStatusEnum.Error,
      });
    }
  }

  /**
   * Downloads the video already found for a track in error: a doubtful result the user
   * has checked, or a download that failed.
   */
  async downloadAnyway(id: number): Promise<void> {
    const track = await this.get(id);
    if (!track?.youtubeUrl || track.status !== TrackStatusEnum.Error) {
      return;
    }
    const queuedTrack: SavedTrack = {
      ...track,
      status: TrackStatusEnum.Queued,
      error: null,
    };
    await this.update(id, queuedTrack);
    this.downloadQueue.add(this.jobKey(queuedTrack), queuedTrack);
  }

  async downloadFromYoutube(track: SavedTrack): Promise<void> {
    if (!(await this.get(track.id))) {
      return;
    }
    if (track.playlist && this.isDownloaded(track, track.playlist)) {
      await this.update(track.id, {
        ...track,
        status: TrackStatusEnum.Completed,
        error: null,
      });
      return;
    }
    await this.update(track.id, {
      ...track,
      status: TrackStatusEnum.Downloading,
    });
    let error: string | undefined;
    try {
      if (!track.youtubeUrl) {
        throw new Error('Aucune vidéo YouTube trouvée pour ce morceau');
      }
      if (!track.playlist) {
        throw new Error("Ce morceau n'appartient plus à aucune playlist");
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

  /**
   * Playlists read from Spotify's public pages give neither the album nor the cover:
   * fetch them for this track. Never fails: the track is downloaded anyway.
   */
  private async completeDetails(track: SavedTrack): Promise<SavedTrack> {
    const missing =
      !track.album || !track.albumArtist || !track.coverUrl || !track.year;
    if (!missing || !track.spotifyUrl) {
      return track;
    }
    try {
      const details = await this.spotifyService.getTrackDetails(
        track.spotifyUrl,
      );
      // Keep what we already have: name and artist must match the file name
      const completed: SavedTrack = {
        ...track,
        album: track.album || details.album,
        albumArtist: track.albumArtist || details.albumArtist,
        year: track.year || details.year,
        coverUrl: track.coverUrl || details.coverUrl,
        durationMs: track.durationMs || details.durationMs,
      };
      return completed;
    } catch (err) {
      this.logger.warn(
        `Unable to complete the details of "${track.artist} - ${track.name}": ${err}`,
      );
      return track;
    }
  }

  isDownloaded(track: TrackEntity, playlist: PlaylistEntity): boolean {
    return fs.existsSync(this.getFolderName(track, playlist));
  }

  getTrackFileName(track: TrackEntity): string {
    // Tracks created before the numbering have no stored file name
    const baseName =
      track.fileName ??
      this.utilsService.stripFileIllegalChars(
        `${track.artist} - ${track.name}`,
      );
    const format =
      this.configService.get<string>(EnvironmentEnum.FORMAT) || 'mp3';
    return `${baseName}.${format}`;
  }

  getFolderName(track: TrackEntity, playlist: PlaylistEntity): string {
    return resolve(
      this.utilsService.getPlaylistFolderPath(playlist.name),
      this.getTrackFileName(track),
    );
  }

  private jobKey(track: TrackEntity): string {
    return `id-${track.id}`;
  }

  /** The playlist relation cannot be written through repository.update() */
  private withoutRelations(track: TrackEntity): TrackEntity {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { playlist, ...columns } = track;
    return columns;
  }
}
