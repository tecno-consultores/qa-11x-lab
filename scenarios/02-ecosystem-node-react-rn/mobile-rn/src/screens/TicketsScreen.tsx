import React, { useEffect, useState } from 'react';
import {
  createMobileTicket,
  fetchMobileTickets,
  purgeAllMobileTickets,
  type MobileTicket,
} from '../api/mobileTickets';

export function TicketsScreen(): React.ReactElement {
  const [items, setItems] = useState<MobileTicket[]>([]);

  useEffect(() => {
    void fetchMobileTickets().then(setItems);
  }, []);

  const handleQuickCreate = async (): Promise<void> => {
    const created = await createMobileTicket({
      title: 'Mobile sync latency report',
      category: 'technical',
    });
    setItems((prev) => [...prev, created]);
  };

  const handleClear = async (): Promise<void> => {
    await purgeAllMobileTickets();
    setItems([]);
  };

  return React.createElement(
    'section',
    null,
    React.createElement('h1', null, `Mobile Tickets (${items.length})`),
    React.createElement('button', { onClick: () => void handleQuickCreate() }, 'New Ticket'),
    React.createElement('button', { onClick: () => void handleClear() }, 'Purge')
  );
}
