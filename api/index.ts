import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { ExpressAdapter } from '@nestjs/platform-express';
import express, { Express, Request, Response } from 'express';
import { ValidationPipe } from '@nestjs/common';

const server: Express = express();
let isAppInitialized = false;

async function bootstrap() {
  if (!isAppInitialized) {
    server.use(express.json({ limit: '50mb' }));
    server.use(express.urlencoded({ limit: '50mb', extended: true }));

    const app = await NestFactory.create(AppModule, new ExpressAdapter(server));

    const rawOrigins = process.env.ALLOWED_ORIGINS ?? '*';
    const allowedOrigins = rawOrigins.split(',').map((origin) => origin.trim());

    app.enableCors({
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes('*') ||
          allowedOrigins.includes(origin) ||
          origin.endsWith('.vercel.app') ||
          origin.includes('localhost') ||
          origin.includes('127.0.0.1')
        ) {
          callback(null, true);
        } else {
          callback(null, true);
        }
      },
      credentials: true,
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      allowedHeaders: 'Content-Type,Accept,Authorization,X-Requested-With',
    });

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();
    isAppInitialized = true;
  }
}

export default async function handler(req: Request, res: Response) {
  if (req.url === '/favicon.ico' || req.url === '/api/favicon.ico') {
    return res.status(204).end();
  }

  try {
    await bootstrap();
    server(req, res);
  } catch (error: any) {
    console.error('[Vercel Serverless Error]:', error);
    return res.status(500).json({
      statusCode: 500,
      error: 'FUNCTION_INVOCATION_FAILED',
      message: error?.message || 'Error al iniciar el servidor en Vercel',
      stack: process.env.NODE_ENV === 'production' ? undefined : error?.stack,
    });
  }
}

