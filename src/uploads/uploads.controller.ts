import {
  Controller,
  Post,
  Body,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UploadsService } from './uploads.service';

@Controller('uploads')
@UseGuards(JwtAuthGuard)
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('comprobante')
  async uploadComprobante(
    @Body() body: { imageBase64?: string; filename?: string },
  ) {
    if (!body.imageBase64) {
      throw new BadRequestException('La imagen en base64 es requerida');
    }

    return this.uploadsService.uploadComprobanteBase64(
      body.imageBase64,
      body.filename,
    );
  }
}
