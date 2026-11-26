import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'path';
import { EnvironmentEnum } from '../environmentEnum';

@Injectable()
export class UtilsService {
  constructor(private readonly configService: ConfigService) {}

  getPlaylistFolderPath(name: string): string {
    return resolve(
      __dirname,
      '..',
      this.configService.get<string>(EnvironmentEnum.DOWNLOADS_PATH),
      this.stripFileIllegalChars(name),
    );
  }

  stripFileIllegalChars(text: string): string {
    const cleaned = String(text ?? '')
      // eslint-disable-next-line no-control-regex
      .replace(/[/\\?%*:|"<>\x00-\x1f]/g, '-')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 200);
    return cleaned || 'untitled';
  }
}
