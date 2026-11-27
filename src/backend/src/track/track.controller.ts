import {
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { TrackService } from './track.service';
import { createReadStream, existsSync } from 'fs';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { TrackEntity } from './track.entity';

@Controller('track')
export class TrackController {
  constructor(
    private readonly service: TrackService,
    private readonly configService: ConfigService,
  ) {}

  @Get('playlist/:id')
  getAllByPlaylist(
    @Param('id', ParseIntPipe) playlistId: number,
  ): Promise<TrackEntity[]> {
    return this.service.getAllByPlaylist(playlistId);
  }

  @Get('download/:id')
  async getFile(
    @Res({ passthrough: true }) res: Response,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    const track = await this.service.get(id);
    if (!track?.playlist) {
      throw new NotFoundException('Track not found');
    }
    const filePath = this.service.getFolderName(track, track.playlist);
    if (!existsSync(filePath)) {
      throw new NotFoundException('File not downloaded yet');
    }
    const readStream = createReadStream(filePath);
    // res.attachment() encodes non-ASCII file names properly (RFC 5987)
    res.attachment(this.service.getTrackFileName(track));
    return new StreamableFile(readStream);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.remove(id);
  }

  // POST, like every action: a GET could be triggered by any web page (<img src=…>)
  @Post(':id/retry')
  @HttpCode(204)
  retry(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.retry(id);
  }

  /** The YouTube result looked doubtful: the user has checked it */
  @Post(':id/download-anyway')
  @HttpCode(204)
  downloadAnyway(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.downloadAnyway(id);
  }
}
