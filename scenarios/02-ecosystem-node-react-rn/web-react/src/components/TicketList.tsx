import React, { useEffect, useState } from 'react';
import {
  bulkCloseTickets,
  listCategories,
  listTickets,
  updateTicket,
  type SupportTicket,
  type TicketCategory,
} from '../services/ticketsApi';

export function TicketList(): React.ReactElement {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [categories, setCategories] = useState<TicketCategory[]>([]);

  useEffect(() => {
    void listTickets().then(setTickets);
    void listCategories().then(setCategories);
  }, []);

  const handleResolve = async (ticketId: string): Promise<void> => {
    const updated = await updateTicket(ticketId, { status: 'resolved' });
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)));
  };

  const handleBulkClose = async (): Promise<void> => {
    const openIds = tickets.filter((t) => t.status === 'open').map((t) => t.id);
    if (openIds.length > 0) {
      await bulkCloseTickets(openIds);
    }
  };

  return (
    <section>
      <h1>Support Tickets ({categories.length} categories)</h1>
      <button type="button" onClick={() => void handleBulkClose()}>
        Bulk Close Open
      </button>
      <ul>
        {tickets.map((ticket) => (
          <li key={ticket.id}>
            <span>
              {ticket.title} [{ticket.status}]
            </span>
            <button type="button" onClick={() => void handleResolve(ticket.id)}>
              Resolve
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
