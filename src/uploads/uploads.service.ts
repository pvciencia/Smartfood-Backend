import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);
  private isCloudinaryConfigured = false;

  constructor(private configService: ConfigService) {
    const cloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = this.configService.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET');

    if (cloudName && apiKey && apiSecret) {
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
      });
      this.isCloudinaryConfigured = true;
      this.logger.log(`Cloudinary SDK configurado exitosamente para cuenta: ${cloudName}`);
    } else {
      this.logger.log(
        'Cloudinary sin configurar en .env. Se usará el respaldo en almacenamiento local (./uploads/comprobantes)',
      );
    }
  }

  async uploadComprobanteBase64(
    base64Data: string,
    filenameHint?: string,
  ): Promise<{ url: string; key: string }> {
    if (this.isCloudinaryConfigured) {
      try {
        const result = await cloudinary.uploader.upload(base64Data, {
          folder: 'foodcore/comprobantes',
          resource_type: 'image',
        });
        this.logger.log(`Imagen subida exitosamente a Cloudinary: ${result.secure_url}`);
        return {
          url: result.secure_url,
          key: result.public_id,
        };
      } catch (error: any) {
        this.logger.error(
          `Error al subir la imagen a Cloudinary: ${error.message || error}. Intentando respaldo local...`,
        );
      }
    }

    // Local Disk Fallback
    const matches = base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    let mimeType = 'image/jpeg';
    let buffer: Buffer;

    if (matches && matches.length === 3) {
      mimeType = matches[1];
      buffer = Buffer.from(matches[2], 'base64');
    } else {
      buffer = Buffer.from(base64Data, 'base64');
    }

    const ext = mimeType.split('/')[1] || 'jpg';
    const filename = `comprobante_${Date.now()}_${Math.random().toString(36).substr(2, 6)}.${ext}`;

    const uploadDir = path.join(process.cwd(), 'uploads', 'comprobantes');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filePath = path.join(uploadDir, filename);
    fs.writeFileSync(filePath, buffer);

    const port = this.configService.get<string>('PORT') || '4000';
    const url = `http://localhost:${port}/uploads/comprobantes/${filename}`;
    this.logger.log(`Archivo guardado en almacenamiento local: ${url}`);

    return { url, key: filename };
  }
}
