import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'path';
import { EnvironmentEnum } from '../environmentEnum';

@Injectable()
export class UtilsService {
  constructor(private readonly configService: ConfigService) {}

  getPlaylistFolderPath(name: string | undefined): string {
    return resolve(
      __dirname,
      '..',
      this.configService.getOrThrow<string>(EnvironmentEnum.DOWNLOADS_PATH),
      this.stripFileIllegalChars(name),
    );
  }

  /**
   * "07 - Artist - Title": the number keeps the Spotify order on players that sort by
   * name (car radios…). Padded to the size of the list so "100" sorts after "099".
   */
  buildTrackFileName(
    track: { artist: string; name: string },
    position: number,
    total: number,
  ): string {
    const width = Math.max(2, String(total).length);
    const number = String(position).padStart(width, '0');
    return this.stripFileIllegalChars(
      `${number} - ${track.artist} - ${track.name}`,
    );
  }

  stripFileIllegalChars(text: string | undefined): string {
    const cleaned = String(text ?? '')
      // eslint-disable-next-line no-control-regex
      .replace(/[/\\?%*:|"<>\x00-\x1f]/g, '-')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 200);
    return cleaned || 'untitled';
  }
}
