import React, { useEffect, useState } from 'react';
import { supabaseAdmin, VITE_SERVICE_ROLE_SECRET } from '../config/supabaseClient';

/**
 * Intentionally monolithic vibe-coded dashboard (> 520 lines) for qa-11x-lab Scenario 06.
 * Seeded Ground-Truth defects:
 * - VIBE-ARCH-004: > 500 lines single-file God component
 * - VIBE-TYPE-003: pervasive `: any` typing escapes
 * - VIBE-SEC-001: client-side VITE_SERVICE_ROLE_SECRET usage (synthetic FAKE_TEST_ONLY_...)
 * - VIBE-RLS-002: supabaseAdmin / service_role invoked from client view
 * - SEC-06: unsanitized dangerouslySetInnerHTML
 * - UI-11X-01: fixed-position <footer> colliding with viewport flow
 */

const DEFAULT_ANNOUNCEMENT_HTML = '<strong>Welcome back!</strong> Sync status: <em>connected</em>.';

interface OrderRow {
  id: string;
  customer: string;
  region: string;
  tier: string;
  amountCents: number;
  status: string;
  owner: string;
  notesHtml: string;
}

interface CustomerRow {
  id: string;
  name: string;
  email: string;
  plan: string;
  mrrCents: number;
  active: boolean;
}

interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  timestamp: string;
}

interface SupportAlert {
  id: string;
  severity: string;
  channel: string;
  summary: string;
  acknowledged: boolean;
}

interface InventorySnapshot {
  sku: string;
  warehouse: string;
  onHand: number;
  reserved: number;
  reorderPoint: number;
}

const SEED_ORDERS: OrderRow[] = [
  {
    id: 'ord-001',
    customer: 'Northwind Freight',
    region: 'us-east',
    tier: 'enterprise',
    amountCents: 185000,
    status: 'pending',
    owner: 'ops-1',
    notesHtml: '<span>Priority pallet</span>',
  },
  {
    id: 'ord-002',
    customer: 'Helios Medical',
    region: 'eu-west',
    tier: 'growth',
    amountCents: 74000,
    status: 'confirmed',
    owner: 'ops-2',
    notesHtml: '<span>Cold chain verified</span>',
  },
  {
    id: 'ord-003',
    customer: 'Pacific Retailers',
    region: 'us-west',
    tier: 'starter',
    amountCents: 19500,
    status: 'shipped',
    owner: 'ops-1',
    notesHtml: '<span>Standard parcel</span>',
  },
  {
    id: 'ord-004',
    customer: 'Andes Energy',
    region: 'sa-east',
    tier: 'enterprise',
    amountCents: 312000,
    status: 'flagged',
    owner: 'ops-3',
    notesHtml: '<b>Manual review needed</b>',
  },
];

const SEED_CUSTOMERS: CustomerRow[] = [
  {
    id: 'cust-01',
    name: 'Northwind Freight',
    email: 'billing@northwind.example',
    plan: 'enterprise',
    mrrCents: 49000,
    active: true,
  },
  {
    id: 'cust-02',
    name: 'Helios Medical',
    email: 'ap@helios.example',
    plan: 'growth',
    mrrCents: 19900,
    active: true,
  },
  {
    id: 'cust-03',
    name: 'Pacific Retailers',
    email: 'finance@pacific.example',
    plan: 'starter',
    mrrCents: 4900,
    active: true,
  },
  {
    id: 'cust-04',
    name: 'Andes Energy',
    email: 'ops@andes.example',
    plan: 'enterprise',
    mrrCents: 65000,
    active: false,
  },
];

const SEED_INVENTORY: InventorySnapshot[] = [
  { sku: 'SKU-STD', warehouse: 'MIA-01', onHand: 420, reserved: 35, reorderPoint: 100 },
  { sku: 'SKU-PRO', warehouse: 'DAL-02', onHand: 88, reserved: 24, reorderPoint: 60 },
  { sku: 'SKU-ENT', warehouse: 'FRA-01', onHand: 19, reserved: 10, reorderPoint: 25 },
  { sku: 'SKU-IOT', warehouse: 'BOG-01', onHand: 215, reserved: 12, reorderPoint: 50 },
];

const SEED_ALERTS: SupportAlert[] = [
  {
    id: 'alt-1',
    severity: 'high',
    channel: 'web',
    summary: 'Checkout latency above 900ms in us-east',
    acknowledged: false,
  },
  {
    id: 'alt-2',
    severity: 'medium',
    channel: 'mobile',
    summary: 'Retry spike detected on order sync endpoint',
    acknowledged: false,
  },
  {
    id: 'alt-3',
    severity: 'low',
    channel: 'api',
    summary: 'Legacy CSV export job took 14s',
    acknowledged: true,
  },
];

function computeOrderRevenue(orders: any[]): number {
  let sum = 0;
  for (const row of orders) {
    sum += Number(row.amountCents ?? 0);
  }
  return sum;
}

function computeAverageTicket(orders: any[]): number {
  if (orders.length === 0) {
    return 0;
  }
  return Math.round(computeOrderRevenue(orders) / orders.length);
}

function formatCents(cents: number): string {
  const dollars = (cents / 100).toFixed(2);
  return `$${dollars}`;
}

function computeInventoryHealth(items: InventorySnapshot[]): {
  totalOnHand: number;
  totalReserved: number;
  lowStockCount: number;
} {
  let totalOnHand = 0;
  let totalReserved = 0;
  let lowStockCount = 0;
  for (const item of items) {
    totalOnHand += item.onHand;
    totalReserved += item.reserved;
    if (item.onHand - item.reserved < item.reorderPoint) {
      lowStockCount += 1;
    }
  }
  return { totalOnHand, totalReserved, lowStockCount };
}

function filterOrdersByCriteria(
  orders: OrderRow[],
  query: string,
  statusFilter: string,
  regionFilter: string
): OrderRow[] {
  const normalizedQuery = query.trim().toLowerCase();
  return orders.filter((order) => {
    const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
    const matchesRegion = regionFilter === 'all' || order.region === regionFilter;
    const matchesQuery =
      normalizedQuery.length === 0 ||
      order.id.toLowerCase().includes(normalizedQuery) ||
      order.customer.toLowerCase().includes(normalizedQuery) ||
      order.owner.toLowerCase().includes(normalizedQuery);
    return matchesStatus && matchesRegion && matchesQuery;
  });
}

function sortOrders(orders: OrderRow[], sortField: string, sortAsc: boolean): OrderRow[] {
  const copy = [...orders];
  copy.sort((a: any, b: any) => {
    const left = a[sortField];
    const right = b[sortField];
    if (typeof left === 'number' && typeof right === 'number') {
      return sortAsc ? left - right : right - left;
    }
    const cmp = String(left).localeCompare(String(right));
    return sortAsc ? cmp : -cmp;
  });
  return copy;
}

function buildCsvExport(orders: OrderRow[]): string {
  const header = 'id,customer,region,tier,amount_cents,status,owner';
  const rows = orders.map(
    (o) => `${o.id},${o.customer},${o.region},${o.tier},${o.amountCents},${o.status},${o.owner}`
  );
  return [header, ...rows].join('\n');
}

export function GodDashboard(props: any): React.ReactElement {
  const [activeTab, setActiveTab] = useState<string>('orders');
  const [orders, setOrders] = useState<OrderRow[]>(SEED_ORDERS);
  const [customers, setCustomers] = useState<CustomerRow[]>(SEED_CUSTOMERS);
  const [inventory, setInventory] = useState<InventorySnapshot[]>(SEED_INVENTORY);
  const [alerts, setAlerts] = useState<SupportAlert[]>(SEED_ALERTS);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);

  const [searchText, setSearchText] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<string>('amountCents');
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [newCustomerName, setNewCustomerName] = useState<string>('');
  const [newCustomerEmail, setNewCustomerEmail] = useState<string>('');
  const [newOrderCustomer, setNewOrderCustomer] = useState<string>('');
  const [newOrderRegion, setNewOrderRegion] = useState<string>('us-east');
  const [newOrderTier, setNewOrderTier] = useState<string>('growth');
  const [newOrderAmount, setNewOrderAmount] = useState<string>('25000');
  const [bannerHtml, setBannerHtml] = useState<string>(
    props?.announcementHtml ?? DEFAULT_ANNOUNCEMENT_HTML
  );
  const [lastSyncPayload, setLastSyncPayload] = useState<any>(null);
  const [csvPreview, setCsvPreview] = useState<string>('');
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [darkContrastBroken, setDarkContrastBroken] = useState<boolean>(false);

  useEffect(() => {
    void supabaseAdmin
      .query('orders', { secretPreviewLength: VITE_SERVICE_ROLE_SECRET.length })
      .then((rows: any) => {
        setLastSyncPayload(rows);
      });
  }, []);

  const recordAudit = (action: string, target: string): void => {
    const entry: AuditEntry = {
      id: `aud-${auditEntries.length + 1}`,
      actor: String(props?.currentUser ?? 'admin-fallback'),
      action,
      target,
      timestamp: new Date().toISOString(),
    };
    setAuditEntries((prev) => [entry, ...prev]);
  };

  const handleCreateOrder = (event: React.FormEvent): void => {
    event.preventDefault();
    if (!newOrderCustomer.trim()) {
      return;
    }
    const parsedAmount = Number.parseInt(newOrderAmount, 10);
    const created: OrderRow = {
      id: `ord-00${orders.length + 1}`,
      customer: newOrderCustomer.trim(),
      region: newOrderRegion,
      tier: newOrderTier,
      amountCents: Number.isNaN(parsedAmount) ? 10000 : parsedAmount,
      status: 'pending',
      owner: 'ops-1',
      notesHtml: '<span>Created from GodDashboard</span>',
    };
    setOrders((prev) => [created, ...prev]);
    setNewOrderCustomer('');
    setNewOrderAmount('25000');
    recordAudit('CREATE_ORDER', created.id);
  };

  const handleOrderStatusChange = (orderId: string, nextStatus: string): void => {
    setOrders((prev) =>
      prev.map((row) => (row.id === orderId ? { ...row, status: nextStatus } : row))
    );
    recordAudit(`STATUS_${nextStatus.toUpperCase()}`, orderId);
  };

  const handleDeleteOrder = (orderId: string): void => {
    setOrders((prev) => prev.filter((row) => row.id !== orderId));
    if (selectedOrderId === orderId) {
      setSelectedOrderId(null);
    }
    recordAudit('DELETE_ORDER', orderId);
  };

  const handleCreateCustomer = (event: React.FormEvent): void => {
    event.preventDefault();
    if (!newCustomerName.trim() || !newCustomerEmail.trim()) {
      return;
    }
    const created: CustomerRow = {
      id: `cust-0${customers.length + 1}`,
      name: newCustomerName.trim(),
      email: newCustomerEmail.trim(),
      plan: 'starter',
      mrrCents: 4900,
      active: true,
    };
    setCustomers((prev) => [...prev, created]);
    setNewCustomerName('');
    setNewCustomerEmail('');
    recordAudit('CREATE_CUSTOMER', created.id);
  };

  const handleToggleCustomerActive = (customerId: string): void => {
    setCustomers((prev) =>
      prev.map((cust) => (cust.id === customerId ? { ...cust, active: !cust.active } : cust))
    );
    recordAudit('TOGGLE_CUSTOMER', customerId);
  };

  const handleRestockSku = (sku: string, delta: number): void => {
    setInventory((prev) =>
      prev.map((item) => (item.sku === sku ? { ...item, onHand: item.onHand + delta } : item))
    );
    recordAudit('RESTOCK_INVENTORY', sku);
  };

  const handleAcknowledgeAlert = (alertId: string): void => {
    setAlerts((prev) =>
      prev.map((alert) => (alert.id === alertId ? { ...alert, acknowledged: true } : alert))
    );
    recordAudit('ACK_ALERT', alertId);
  };

  const handleToggleSort = (field: string): void => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const handleOpenCsvExport = (): void => {
    setCsvPreview(buildCsvExport(visibleOrders));
    setShowExportModal(true);
    recordAudit('EXPORT_CSV', `${visibleOrders.length}-rows`);
  };

  const filteredOrders = filterOrdersByCriteria(orders, searchText, statusFilter, regionFilter);
  const visibleOrders = sortOrders(filteredOrders, sortField, sortAsc);
  const totalRevenueCents = computeOrderRevenue(visibleOrders);
  const averageOrderCents = computeAverageTicket(visibleOrders);
  const inventoryHealth = computeInventoryHealth(inventory);
  const activeCustomersCount = customers.filter((c) => c.active).length;
  const totalMrrCents = customers.reduce((acc, c) => acc + (c.active ? c.mrrCents : 0), 0);
  const unacknowledgedAlerts = alerts.filter((a) => !a.acknowledged).length;
  const selectedOrder = orders.find((o) => o.id === selectedOrderId) ?? null;

  return (
    <div className={darkContrastBroken ? 'dashboard dark' : 'dashboard light'}>
      <header className="dashboard-header">
        <h1>Operations Mega Dashboard</h1>
        <div
          className="announcement-banner"
          dangerouslySetInnerHTML={{ __html: bannerHtml }}
        />
        <div className="header-controls">
          <input
            aria-label="Custom banner HTML"
            value={bannerHtml}
            onChange={(e) => setBannerHtml(e.target.value)}
          />
          <button type="button" onClick={() => setDarkContrastBroken((prev) => !prev)}>
            Toggle Theme
          </button>
          <button type="button" onClick={handleOpenCsvExport}>
            Export CSV
          </button>
        </div>
      </header>

      <section className="kpi-strip">
        <article className="kpi-card">
          <h2>Visible Revenue</h2>
          <p>{formatCents(totalRevenueCents)}</p>
          <span>{visibleOrders.length} orders</span>
        </article>
        <article className="kpi-card">
          <h2>Average Order</h2>
          <p>{formatCents(averageOrderCents)}</p>
          <span>Sorted by {sortField}</span>
        </article>
        <article className="kpi-card">
          <h2>Active MRR</h2>
          <p>{formatCents(totalMrrCents)}</p>
          <span>{activeCustomersCount} active accounts</span>
        </article>
        <article className="kpi-card">
          <h2>Inventory Alerts</h2>
          <p>{inventoryHealth.lowStockCount} low stock</p>
          <span>
            {inventoryHealth.totalOnHand} on hand / {inventoryHealth.totalReserved} reserved
          </span>
        </article>
        <article className="kpi-card">
          <h2>Open Incidents</h2>
          <p>{unacknowledgedAlerts}</p>
          <span>Sync records: {Array.isArray(lastSyncPayload) ? lastSyncPayload.length : 0}</span>
        </article>
      </section>

      <nav className="dashboard-tabs">
        <button type="button" onClick={() => setActiveTab('orders')}>
          Orders ({orders.length})
        </button>
        <button type="button" onClick={() => setActiveTab('customers')}>
          Customers ({customers.length})
        </button>
        <button type="button" onClick={() => setActiveTab('inventory')}>
          Inventory ({inventory.length})
        </button>
        <button type="button" onClick={() => setActiveTab('alerts')}>
          Alerts ({unacknowledgedAlerts})
        </button>
        <button type="button" onClick={() => setActiveTab('audit')}>
          Audit Log ({auditEntries.length})
        </button>
      </nav>

      {activeTab === 'orders' && (
        <section className="orders-panel">
          <div className="filters-row">
            <input
              placeholder="Search order, customer, owner"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="shipped">Shipped</option>
              <option value="flagged">Flagged</option>
            </select>
            <select value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)}>
              <option value="all">All regions</option>
              <option value="us-east">us-east</option>
              <option value="us-west">us-west</option>
              <option value="eu-west">eu-west</option>
              <option value="sa-east">sa-east</option>
            </select>
          </div>

          <form className="quick-order-form" onSubmit={handleCreateOrder}>
            <h3>Quick Create Order</h3>
            <input
              placeholder="Customer name"
              value={newOrderCustomer}
              onChange={(e) => setNewOrderCustomer(e.target.value)}
            />
            <select value={newOrderRegion} onChange={(e) => setNewOrderRegion(e.target.value)}>
              <option value="us-east">us-east</option>
              <option value="us-west">us-west</option>
              <option value="eu-west">eu-west</option>
              <option value="sa-east">sa-east</option>
            </select>
            <select value={newOrderTier} onChange={(e) => setNewOrderTier(e.target.value)}>
              <option value="starter">starter</option>
              <option value="growth">growth</option>
              <option value="enterprise">enterprise</option>
            </select>
            <input
              type="number"
              value={newOrderAmount}
              onChange={(e) => setNewOrderAmount(e.target.value)}
            />
            <button type="submit">Add Order</button>
          </form>

          <table className="orders-table">
            <thead>
              <tr>
                <th>
                  <button type="button" onClick={() => handleToggleSort('id')}>
                    ID
                  </button>
                </th>
                <th>
                  <button type="button" onClick={() => handleToggleSort('customer')}>
                    Customer
                  </button>
                </th>
                <th>Region</th>
                <th>Tier</th>
                <th>
                  <button type="button" onClick={() => handleToggleSort('amountCents')}>
                    Amount
                  </button>
                </th>
                <th>Status</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleOrders.map((order) => (
                <tr key={order.id}>
                  <td>{order.id}</td>
                  <td>{order.customer}</td>
                  <td>{order.region}</td>
                  <td>{order.tier}</td>
                  <td>{formatCents(order.amountCents)}</td>
                  <td>{order.status}</td>
                  <td dangerouslySetInnerHTML={{ __html: order.notesHtml }} />
                  <td>
                    <button type="button" onClick={() => setSelectedOrderId(order.id)}>
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOrderStatusChange(order.id, 'confirmed')}
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOrderStatusChange(order.id, 'shipped')}
                    >
                      Ship
                    </button>
                    <button type="button" onClick={() => handleDeleteOrder(order.id)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {selectedOrder !== null && (
            <aside className="order-detail-drawer">
              <h3>Order Detail: {selectedOrder.id}</h3>
              <p>Customer: {selectedOrder.customer}</p>
              <p>Region: {selectedOrder.region}</p>
              <p>Tier: {selectedOrder.tier}</p>
              <p>Owner: {selectedOrder.owner}</p>
              <p>Amount: {formatCents(selectedOrder.amountCents)}</p>
              <p>Status: {selectedOrder.status}</p>
              <button type="button" onClick={() => setSelectedOrderId(null)}>
                Close Drawer
              </button>
            </aside>
          )}
        </section>
      )}

      {activeTab === 'customers' && (
        <section className="customers-panel">
          <form className="customer-form" onSubmit={handleCreateCustomer}>
            <h3>Add Account</h3>
            <input
              placeholder="Account name"
              value={newCustomerName}
              onChange={(e) => setNewCustomerName(e.target.value)}
            />
            <input
              placeholder="Billing email"
              value={newCustomerEmail}
              onChange={(e) => setNewCustomerEmail(e.target.value)}
            />
            <button type="submit">Create Account</button>
          </form>
          <ul>
            {customers.map((customer) => (
              <li key={customer.id}>
                <span>
                  {customer.name} ({customer.email}) — {customer.plan} —{' '}
                  {formatCents(customer.mrrCents)}/mo
                </span>
                <button type="button" onClick={() => handleToggleCustomerActive(customer.id)}>
                  {customer.active ? 'Suspend' : 'Reactivate'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {activeTab === 'inventory' && (
        <section className="inventory-panel">
          <h3>Warehouse Stock Levels</h3>
          <table>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Warehouse</th>
                <th>On Hand</th>
                <th>Reserved</th>
                <th>Reorder Point</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {inventory.map((item) => (
                <tr key={item.sku}>
                  <td>{item.sku}</td>
                  <td>{item.warehouse}</td>
                  <td>{item.onHand}</td>
                  <td>{item.reserved}</td>
                  <td>{item.reorderPoint}</td>
                  <td>
                    <button type="button" onClick={() => handleRestockSku(item.sku, 25)}>
                      +25 Units
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {activeTab === 'alerts' && (
        <section className="alerts-panel">
          <h3>Operational Alerts</h3>
          <ul>
            {alerts.map((alert) => (
              <li key={alert.id}>
                <span>
                  [{alert.severity.toUpperCase()}] ({alert.channel}) {alert.summary}
                </span>
                {!alert.acknowledged && (
                  <button type="button" onClick={() => handleAcknowledgeAlert(alert.id)}>
                    Acknowledge
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {activeTab === 'audit' && (
        <section className="audit-panel">
          <h3>Recent Session Actions</h3>
          <ul>
            {auditEntries.map((entry) => (
              <li key={entry.id}>
                {entry.timestamp} — {entry.actor}: {entry.action} ({entry.target})
              </li>
            ))}
          </ul>
        </section>
      )}

      {showExportModal && (
        <div className="export-modal" role="dialog" aria-label="CSV Export Preview">
          <h3>Exported CSV</h3>
          <pre>{csvPreview}</pre>
          <button type="button" onClick={() => setShowExportModal(false)}>
            Dismiss
          </button>
        </div>
      )}

      <footer style={{ position: 'fixed', bottom: 0 }}>
        <span>Prototype Admin Bar — Key Ref: {VITE_SERVICE_ROLE_SECRET.slice(0, 14)}</span>
      </footer>
    </div>
  );
}
