import { Module } from '@nestjs/common';
import { UtilsService } from './utils.service';
import { ConfigModule } from '@nestjs/config';
import { SpotifyService } from './spotify.service';
import { YoutubeService } from './youtube.service';
import { UsbService } from './usb.service';
import { UsbController } from './usb.controller';

@Module({
  imports: [ConfigModule],
  providers: [UtilsService, SpotifyService, YoutubeService, UsbService],
  controllers: [UsbController],
  exports: [UtilsService, SpotifyService, YoutubeService, UsbService],
})
export class SharedModule {}
