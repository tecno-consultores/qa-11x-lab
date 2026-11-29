import axios from 'axios';

/**
 * Intentionally seeded Ground-Truth defect (PAYLOAD_SCHEMA_DRIFT vs OrderResponse):
 * - customerName vs customer_name (CASING_MISMATCH)
 * - omits required sku (MISSING_REQUIRED_FIELD)
 * - declares currency absent on provider (UNDECLARED_CONSUMER_FIELD)
 */
export interface OrderDto {
  readonly id: string;
  readonly customerName: string;
  readonly quantity: number;
  readonly total_cents: number;
  readonly status: string;
  readonly currency?: string;
}

export interface CreateOrderPayload {
  readonly customer_name: string;
  readonly sku: string;
  readonly quantity: number;
}

export interface InvoiceMonthlySummary {
  readonly month: string;
  readonly total_cents: number;
}

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api/v1';

export async function listOrders(): Promise<OrderDto[]> {
  const { data } = await axios.get<OrderDto[]>('/api/v1/orders');
  return data;
}

export async function createOrder(payload: CreateOrderPayload): Promise<OrderDto> {
  const { data } = await axios.post<OrderDto>('/api/v1/orders', payload);
  return data;
}

export async function getOrderById(id: string): Promise<OrderDto> {
  const { data } = await axios.get<OrderDto>(`/api/v1/orders/${id}`);
  return data;
}

export async function deleteOrderById(id: string): Promise<void> {
  await axios.delete(`/api/v1/orders/${id}`);
}

/**
 * Intentionally seeded Ground-Truth defect (404 BROKEN_CONSUMER_CALL):
 * api-fastapi does not expose /api/v1/invoices/monthly-summary.
 */
export async function getMonthlyInvoiceSummary(): Promise<InvoiceMonthlySummary> {
  const { data } = await axios.get<InvoiceMonthlySummary>('/api/v1/invoices/monthly-summary');
  return data;
}
