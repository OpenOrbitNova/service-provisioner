import express, { Application, Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export function createApp(): Application {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: '__CONTAINER_NAME__',
      environment: process.env.APP_ENV || process.env.NODE_ENV || 'development',
    });
  });

  app.get('/', (_req: Request, res: Response) => {
    res.status(200).json({
      service: '__CONTAINER_NAME__',
      status: 'running',
    });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 80;
  const app = createApp();
  app.listen(port, () => {
    console.log(`__CONTAINER_NAME__ listening on port ${port}`);
  });
}
