import { apiRequestJson } from './catalog';

export type OrderStatus = 'CONFIRMED' | 'SAMPLING' | 'PRODUCTION' | 'QC' | 'DISPATCHED';

export const ORDER_STATUSES: readonly OrderStatus[] = [
  'CONFIRMED',
  'SAMPLING',
  'PRODUCTION',
  'QC',
  'DISPATCHED',
] as const;

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  CONFIRMED: 'Confirmed',
  SAMPLING: 'Sampling',
  PRODUCTION: 'Production',
  QC: 'QC',
  DISPATCHED: 'Dispatched',
};

export const ORDER_STATUS_STYLES: Record<OrderStatus, string> = {
  CONFIRMED: 'border-primary/25 bg-primary/5 text-primary',
  SAMPLING: 'border-accent/30 bg-accent/10 text-accent',
  PRODUCTION: 'border-accent/30 bg-accent/10 text-accent',
  QC: 'border-primary/30 bg-primary/10 text-primary',
  DISPATCHED: 'border-emerald-700/25 bg-emerald-50 text-emerald-800',
};

export function getNextOrderStatus(current: OrderStatus): OrderStatus | null {
  const index = ORDER_STATUSES.indexOf(current);
  if (index < 0 || index >= ORDER_STATUSES.length - 1) {
    return null;
  }
  return ORDER_STATUSES[index + 1];
}

interface BaseOrderRecord {
  id: string;
  quote_id: string;
  rfq_id: string;
  product_id: string;
  product_name: string;
  product_category: string;
  product_fabric: string;
  product_image_key: string | null;
  qty: number;
  target_date: string | null;
  lead_days: number | null;
  status: OrderStatus;
  updated_at: string;
}

export interface BuyerOrderRecord extends BaseOrderRecord {
  unit_price: number;
}

export interface VendorOrderRecord extends BaseOrderRecord {
  unit_rate: number | null;
}

export interface AdminOrderRecord extends BaseOrderRecord {
  buyer_id: string;
  buyer_name: string;
  buyer_username: string;
  vendor_id: string;
  vendor_name: string;
  vendor_username: string;
  vendor_rate: number | null;
  buyer_price: number;
}

export async function listBuyerOrders(): Promise<BuyerOrderRecord[]> {
  const data = await apiRequestJson<{ orders: BuyerOrderRecord[] }>('/api/orders');
  return data.orders ?? [];
}

export async function listVendorOrders(): Promise<VendorOrderRecord[]> {
  const data = await apiRequestJson<{ orders: VendorOrderRecord[] }>('/api/orders');
  return data.orders ?? [];
}

export async function listAdminOrders(status?: string): Promise<AdminOrderRecord[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const data = await apiRequestJson<{ orders: AdminOrderRecord[] }>(`/api/orders${query}`);
  return data.orders ?? [];
}

export async function updateOrderStatus<T extends VendorOrderRecord | AdminOrderRecord>(
  orderId: string,
  status: OrderStatus,
): Promise<T> {
  const data = await apiRequestJson<{ order: T }>(
    `/api/orders/${encodeURIComponent(orderId)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status }),
    },
  );
  return data.order;
}
