import { z } from 'zod';

export const CreateTicketSchema = z.object({
  title: z.string().min(3).max(160).transform((v) => v.normalize('NFKC').trim()),
  category: z.string().min(2).max(64).transform((v) => v.normalize('NFKC').trim()),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
});

export const UpdateTicketSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  status: z.enum(['open', 'in_progress', 'resolved']).optional(),
});

export type TicketPriority = 'low' | 'medium' | 'high';
export type TicketStatus = 'open' | 'in_progress' | 'resolved';

export interface TicketRecord {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly priority: TicketPriority;
  readonly status: TicketStatus;
}
