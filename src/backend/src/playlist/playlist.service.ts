import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PlaylistEntity } from './playlist.entity';
import { TrackService } from '../track/track.service';
import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';
import * as fs from 'fs';
import { Interval } from '@nestjs/schedule';
import { TrackEntity, TrackStatusEnum } from '../track/track.entity';
import { UtilsService } from '../shared/utils.service';
import {
  SpotifyCollection,
  SpotifyService,
  SpotifyTrack,
} from '../shared/spotify.service';
import { UsbService } from '../shared/usb.service';

enum WsPlaylistOperation {
  New = 'playlistNew',
  Update = 'playlistUpdate',
  Delete = 'playlistDelete',
  UsbCopyProgress = 'usbCopyProgress',
  UsbCopyDone = 'usbCopyDone',
}

@WebSocketGateway()
@Injectable()
export class PlaylistService {
  @WebSocketServer() io: Server;
  private readonly logger = new Logger(PlaylistService.name);
  /** Playlists being copied to a USB key */
  private readonly copying = new Set<number>();

  constructor(
    @InjectRepository(PlaylistEntity)
    private repository: Repository<PlaylistEntity>,
    private readonly trackService: TrackService,
    private readonly utilsService: UtilsService,
    private readonly spotifyService: SpotifyService,
    private readonly usbService: UsbService,
  ) {}

  findAll(
    relations: Record<string, boolean> = { tracks: true },
    where?: Partial<PlaylistEntity>,
  ): Promise<PlaylistEntity[]> {
    return this.repository.find({ where, relations });
  }

  findOne(id: number): Promise<PlaylistEntity | null> {
    return this.repository.findOneBy({ id });
  }

  async remove(id: number): Promise<void> {
    await this.repository.delete(id);
    this.io.emit(WsPlaylistOperation.Delete, { id });
  }

  async create(playlist: PlaylistEntity): Promise<void> {
    let collection: SpotifyCollection | undefined;
    let playlist2Save: PlaylistEntity;
    try {
      collection = await this.spotifyService.getCollection(playlist.spotifyUrl);
      playlist2Save = { ...playlist, name: collection.name };
      if (!collection.tracks.length) {
        playlist2Save.error = `Aucun morceau trouvé dans « ${collection.name} »`;
      } else {
        this.createPlaylistFolderStructure(playlist2Save.name);
      }
    } catch (err) {
      this.logger.error(err);
      playlist2Save = { ...playlist, error: String(err) };
    }
    const savedPlaylist = await this.save({
      ...playlist2Save,
      createdAt: Date.now(),
    });
    const tracks = collection?.tracks ?? [];
    for (const [index, track] of tracks.entries()) {
      await this.trackService.create(
        this.toTrackEntity(track, index + 1, tracks.length),
        savedPlaylist,
      );
    }
  }

  async save(playlist: PlaylistEntity): Promise<PlaylistEntity> {
    const savedPlaylist = await this.repository.save(playlist);
    this.io.emit(WsPlaylistOperation.New, savedPlaylist);
    return savedPlaylist;
  }

  async update(id: number, playlist: Partial<PlaylistEntity>): Promise<void> {
    await this.repository.update(id, playlist);
    const dbPlaylist = await this.findOne(id);
    this.io.emit(WsPlaylistOperation.Update, dbPlaylist);
  }

  async retryFailedOfPlaylist(id: number): Promise<void> {
    const tracks = await this.trackService.getAllByPlaylist(id);
    for (const track of tracks) {
      if (track.status === TrackStatusEnum.Error) {
        await this.trackService.retry(track.id);
      }
    }
  }

  async openFolder(id: number): Promise<void> {
    await this.usbService.openFolder(this.getFolder(await this.findOne(id)));
  }

  /**
   * Starts copying the downloaded files of a playlist to a USB key. It can take minutes:
   * answers right away, the progress and the result are sent through the websocket.
   */
  async copyToUsb(id: number, volumePath: string): Promise<void> {
    const folder = this.getFolder(await this.findOne(id));
    if (!fs.existsSync(folder)) {
      throw new BadRequestException('Aucun morceau téléchargé à copier');
    }
    if (this.copying.has(id)) {
      throw new ConflictException(
        'Une copie de cette playlist est déjà en cours',
      );
    }
    this.copying.add(id);
    this.usbService
      .copyFolder(folder, volumePath, (progress) =>
        this.io.emit(WsPlaylistOperation.UsbCopyProgress, {
          playlistId: id,
          ...progress,
        }),
      )
      .then((result) =>
        this.io.emit(WsPlaylistOperation.UsbCopyDone, {
          playlistId: id,
          ...result,
        }),
      )
      .catch((err) => {
        this.logger.error(
          `Copy of playlist ${id} to ${volumePath} failed: ${err}`,
        );
        this.io.emit(WsPlaylistOperation.UsbCopyDone, {
          playlistId: id,
          error: err.message ?? String(err),
        });
      })
      .finally(() => this.copying.delete(id));
  }

  private getFolder(playlist: PlaylistEntity | null): string {
    if (!playlist?.name) {
      throw new NotFoundException('Playlist introuvable');
    }
    return this.utilsService.getPlaylistFolderPath(playlist.name);
  }

  private createPlaylistFolderStructure(playlistName: string): void {
    const playlistPath = this.utilsService.getPlaylistFolderPath(playlistName);
    fs.mkdirSync(playlistPath, { recursive: true });
  }

  @Interval(3_600_000)
  async checkActivePlaylists(): Promise<void> {
    const activePlaylists = await this.findAll({}, { active: true });
    for (const playlist of activePlaylists) {
      let tracks: SpotifyTrack[] = [];
      try {
        const collection = await this.spotifyService.getCollection(
          playlist.spotifyUrl,
        );
        tracks = collection.tracks;
        // A playlist that failed at creation has no name yet: take it from Spotify,
        // otherwise its files would end up in an "untitled" folder
        const name = playlist.name || collection.name;
        if (playlist.error || playlist.name !== name) {
          await this.update(playlist.id, { error: null, name });
          playlist.name = name;
        }
        this.createPlaylistFolderStructure(playlist.name);
      } catch (err) {
        this.logger.error(err);
        await this.update(playlist.id, { error: String(err) });
        continue;
      }
      const existing = await this.trackService.getAllByPlaylist(playlist.id);
      const known = new Set<string>();
      existing.forEach((t) => {
        if (t.spotifyUrl) known.add(t.spotifyUrl);
        known.add(this.trackKey(t));
      });
      for (const [index, track] of tracks.entries()) {
        if (
          (track.spotifyUrl && known.has(track.spotifyUrl)) ||
          known.has(this.trackKey(track))
        ) {
          continue;
        }
        this.logger.log(
          `New track in "${playlist.name}": ${track.artist} - ${track.name}`,
        );
        await this.trackService.create(
          this.toTrackEntity(track, index + 1, tracks.length),
          playlist,
        );
      }
    }
  }

  private toTrackEntity(
    track: SpotifyTrack,
    position: number,
    total: number,
  ): TrackEntity {
    return {
      artist: track.artist,
      name: track.name,
      album: track.album,
      albumArtist: track.albumArtist,
      year: track.year,
      spotifyUrl: track.spotifyUrl,
      durationMs: track.durationMs,
      coverUrl: track.coverUrl,
      trackNumber: position,
      trackTotal: total,
      fileName: this.utilsService.buildTrackFileName(track, position, total),
    };
  }

  private trackKey(track: { artist: string; name: string }): string {
    return `${track.artist}|${track.name}`.toLowerCase();
  }
}
