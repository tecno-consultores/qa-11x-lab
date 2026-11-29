import axios from 'axios';

export interface MobileTicket {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly status: 'open' | 'in_progress' | 'resolved';
}

export const EXPO_API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

export async function fetchMobileTickets(): Promise<MobileTicket[]> {
  const { data } = await axios.get<MobileTicket[]>('/api/v1/tickets');
  return data;
}

export async function createMobileTicket(payload: {
  title: string;
  category: string;
}): Promise<MobileTicket> {
  const { data } = await axios.post<MobileTicket>('/api/v1/tickets', payload);
  return data;
}

/**
 * Intentionally seeded Ground-Truth defect (405 BROKEN_CONSUMER_CALL):
 * api-node exposes GET and POST on /api/v1/tickets, NOT DELETE.
 * Also omits PUT /api/v1/tickets/:ticketId -> triggers CHANNEL_ASYMMETRY vs web-react.
 */
export async function purgeAllMobileTickets(): Promise<void> {
  await axios.delete('/api/v1/tickets');
}
