import express, { type Express } from 'express';
import { CategoriesController } from './controllers/categories.controller.js';
import { router as ticketsRouter } from './routes/tickets.routes.js';

export const DEFAULT_PORT = Number(process.env.PORT ?? '3000');

export function createTicketsApp(): Express {
  const app = express();
  const categoriesController = new CategoriesController();

  app.use(express.json());
  app.use(ticketsRouter);
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', port: DEFAULT_PORT });
  });
  app.locals.categoriesController = categoriesController;
  return app;
}
