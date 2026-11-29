import { Router, type Request, type Response } from 'express';
import {
  CreateTicketSchema,
  UpdateTicketSchema,
  type TicketRecord,
} from '../schemas/ticket.schema.js';

export const router = Router();

const ticketsStore = new Map<string, TicketRecord>([
  [
    'tkt-101',
    {
      id: 'tkt-101',
      title: 'Unable to export monthly SLA report',
      category: 'billing',
      priority: 'high',
      status: 'open',
    },
  ],
]);

router.get('/api/v1/tickets', (_req: Request, res: Response) => {
  res.json(Array.from(ticketsStore.values()));
});

router.post('/api/v1/tickets', (req: Request, res: Response) => {
  const parsed = CreateTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const id = `tkt-${101 + ticketsStore.size}`;
  const record: TicketRecord = {
    id,
    title: parsed.data.title,
    category: parsed.data.category,
    priority: parsed.data.priority,
    status: 'open',
  };
  ticketsStore.set(id, record);
  res.status(201).json(record);
});

router.put('/api/v1/tickets/:ticketId', (req: Request, res: Response) => {
  const ticketId = String(req.params.ticketId ?? '');
  const existing = ticketsStore.get(ticketId);
  if (!existing) {
    res.status(404).json({ error: 'Ticket not found' });
    return;
  }
  const parsed = UpdateTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const updated: TicketRecord = {
    ...existing,
    title: parsed.data.title ?? existing.title,
    status: parsed.data.status ?? existing.status,
  };
  ticketsStore.set(ticketId, updated);
  res.json(updated);
});

/**
 * Intentionally seeded Ground-Truth defect (ORPHAN_PROVIDER_ENDPOINT):
 * No web or mobile client references /api/v1/internal/metrics-dump.
 */
router.get('/api/v1/internal/metrics-dump', (_req: Request, res: Response) => {
  res.json({ total_tickets: ticketsStore.size });
});
