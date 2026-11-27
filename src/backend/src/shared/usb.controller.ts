import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
} from '@nestjs/common';
import { UsbService, UsbVolume } from './usb.service';

@Controller('usb')
export class UsbController {
  constructor(private readonly usbService: UsbService) {}

  @Get('volumes')
  async volumes(): Promise<{ supported: boolean; volumes: UsbVolume[] }> {
    return {
      supported: this.usbService.isSupported(),
      volumes: await this.usbService.listVolumes(),
    };
  }

  @Post('eject')
  @HttpCode(204)
  eject(@Body() body: { volume?: unknown }): Promise<void> {
    if (typeof body?.volume !== 'string' || !body.volume) {
      throw new BadRequestException('volume is required');
    }
    return this.usbService.eject(body.volume);
  }
}
