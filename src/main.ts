import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import * as express from 'express';
import * as path from 'path';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Increase payload limit for Base64 image uploads (e.g., receipt photos from camera/file)
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  const rawOrigins = process.env.ALLOWED_ORIGINS ?? 'http://localhost:3000';
  const allowedOrigins = rawOrigins.split(',').map((origin) => origin.trim());

  app.enableCors({
    origin: (origin, callback) => {
      // Permite peticiones sin origen (Postman, curl, apps móviles) o si está en la lista permitida
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked: Origin ${origin} not allowed.`));
      }
    },
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const port = process.env.PORT ?? 4000;
  const appUrl = process.env.APP_URL ?? `http://localhost:${port}`;
  await app.listen(port);
  console.log(`🚀 Server backend running on ${appUrl} (Port: ${port})`);
  console.log(`🔒 Allowed CORS origins: ${allowedOrigins.join(', ')}`);
}
bootstrap();
