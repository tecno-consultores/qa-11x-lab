export interface SupportTicket {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly priority: 'low' | 'medium' | 'high';
  readonly status: 'open' | 'in_progress' | 'resolved';
}

export interface TicketCategory {
  readonly slug: string;
  readonly label: string;
}

export const WEB_API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';

export async function listTickets(): Promise<SupportTicket[]> {
  const res = await fetch('/api/v1/tickets');
  if (!res.ok) throw new Error(`Tickets load failed: ${res.status}`);
  return (await res.json()) as SupportTicket[];
}

export async function createTicket(payload: {
  title: string;
  category: string;
}): Promise<SupportTicket> {
  const res = await fetch('/api/v1/tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Ticket create failed: ${res.status}`);
  return (await res.json()) as SupportTicket;
}

export async function updateTicket(
  ticketId: string,
  payload: { status: SupportTicket['status'] }
): Promise<SupportTicket> {
  const res = await fetch(`/api/v1/tickets/${ticketId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Ticket update failed: ${res.status}`);
  return (await res.json()) as SupportTicket;
}

export async function listCategories(): Promise<TicketCategory[]> {
  const res = await fetch('/api/v1/categories');
  if (!res.ok) throw new Error(`Categories load failed: ${res.status}`);
  return (await res.json()) as TicketCategory[];
}

/**
 * Intentionally seeded Ground-Truth defect (404 BROKEN_CONSUMER_CALL):
 * api-node does not implement POST /api/v1/tickets/actions/bulk-close.
 * (Uses 5 segments so it does not collide with PUT /api/v1/tickets/:ticketId wildcard -> 405.)
 */
export async function bulkCloseTickets(ticketIds: readonly string[]): Promise<void> {
  const res = await fetch('/api/v1/tickets/actions/bulk-close', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticketIds }),
  });
  if (!res.ok) throw new Error(`Bulk close failed: ${res.status}`);
}

export function subscribeTicketEvents(): EventSource {
  return new EventSource('/api/v1/tickets/stream');
}
