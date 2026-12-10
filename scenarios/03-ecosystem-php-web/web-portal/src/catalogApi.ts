import axios from 'axios';

export interface ProductItem {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly stock: number;
}

export interface WarehouseSummary {
  readonly code: string;
  readonly region: string;
}

export const CATALOG_API_URL: string =
  import.meta.env.VITE_CATALOG_API_URL ?? 'http://localhost:8080';

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_CATALOG_API_URL ?? 'http://localhost:8080',
});

export async function listProducts(): Promise<ProductItem[]> {
  const { data } = await apiClient.get<ProductItem[]>('/api/v1/products');
  return data;
}

export async function createProduct(payload: {
  sku: string;
  name: string;
  stock: number;
}): Promise<ProductItem> {
  const { data } = await apiClient.post<ProductItem>('/api/v1/products', payload);
  return data;
}

export async function getProductById(id: string): Promise<ProductItem> {
  const { data } = await apiClient.get<ProductItem>(`/api/v1/products/${id}`);
  return data;
}

/**
 * Intentionally seeded Ground-Truth defect (404 BROKEN_CONSUMER_CALL):
 * api-php does not expose GET /api/v1/warehouses.
 */
export async function listWarehouses(): Promise<WarehouseSummary[]> {
  const { data } = await apiClient.get<WarehouseSummary[]>('/api/v1/warehouses');
  return data;
}
