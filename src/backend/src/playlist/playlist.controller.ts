import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import { PlaylistService } from './playlist.service';
import { PlaylistEntity } from './playlist.entity';

@Controller('playlist')
export class PlaylistController {
  constructor(private readonly service: PlaylistService) {}

  @Get()
  getAll(): Promise<PlaylistEntity[]> {
    return this.service.findAll();
  }

  @Post()
  async create(@Body() body: { spotifyUrl?: unknown }): Promise<void> {
    // Only the URL is taken from the request: the rest is filled from Spotify
    if (typeof body?.spotifyUrl !== 'string' || !body.spotifyUrl.trim()) {
      throw new BadRequestException('spotifyUrl is required');
    }
    await this.service.create({
      spotifyUrl: body.spotifyUrl.trim(),
    } as PlaylistEntity);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { active?: unknown },
  ): Promise<void> {
    // Subscribing/unsubscribing is the only change allowed from the outside
    if (typeof body?.active !== 'boolean') {
      throw new BadRequestException('active (boolean) is required');
    }
    return this.service.update(id, { active: body.active });
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.remove(id);
  }

  // POST, like every action: a GET could be triggered by any web page (<img src=…>)
  @Post(':id/retry')
  @HttpCode(204)
  retryFailedOfPlaylist(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.retryFailedOfPlaylist(id);
  }

  @Post(':id/open-folder')
  @HttpCode(204)
  openFolder(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.openFolder(id);
  }

  @Post(':id/copy-to-usb')
  @HttpCode(202)
  copyToUsb(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { volume?: unknown },
  ): Promise<void> {
    if (typeof body?.volume !== 'string' || !body.volume) {
      throw new BadRequestException('volume is required');
    }
    return this.service.copyToUsb(id, body.volume);
  }
}
