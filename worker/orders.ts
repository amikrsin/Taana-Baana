import type { SessionUser } from './auth';
import type { Env } from './index';

type JsonFn = (body: unknown, status?: number, extraHeaders?: Record<string, string>) => Response;

export type OrderStatus = 'CONFIRMED' | 'SAMPLING' | 'PRODUCTION' | 'QC' | 'DISPATCHED';

export const ORDER_STATUSES: readonly OrderStatus[] = [
  'CONFIRMED',
  'SAMPLING',
  'PRODUCTION',
  'QC',
  'DISPATCHED',
] as const;

const VALID_ORDER_STATUSES = new Set<OrderStatus>(ORDER_STATUSES);

interface BuyerOrderRow {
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
  unit_price: number;
  lead_days: number | null;
  status: OrderStatus;
  updated_at: string;
}

interface VendorOrderRow {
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
  unit_rate: number | null;
  lead_days: number | null;
  status: OrderStatus;
  updated_at: string;
}

interface AdminOrderRow {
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
  buyer_id: string;
  buyer_name: string;
  buyer_username: string;
  vendor_id: string;
  vendor_name: string;
  vendor_username: string;
  vendor_rate: number | null;
  buyer_price: number;
  lead_days: number | null;
  status: OrderStatus;
  updated_at: string;
}

async function parseJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return null;
  }
  return body as Record<string, unknown>;
}

function toBuyerOrderPayload(row: BuyerOrderRow) {
  // Never expose vendor_id, vendor_name, vendor_username, or vendor_rate to buyers
  return {
    id: row.id,
    quote_id: row.quote_id,
    rfq_id: row.rfq_id,
    product_id: row.product_id,
    product_name: row.product_name,
    product_category: row.product_category,
    product_fabric: row.product_fabric,
    product_image_key: row.product_image_key,
    qty: row.qty,
    target_date: row.target_date,
    unit_price: row.unit_price,
    lead_days: row.lead_days,
    status: row.status,
    updated_at: row.updated_at,
  };
}

function toVendorOrderPayload(row: VendorOrderRow) {
  // Never expose buyer identity, buyer_price, or margin to vendors
  return {
    id: row.id,
    quote_id: row.quote_id,
    rfq_id: row.rfq_id,
    product_id: row.product_id,
    product_name: row.product_name,
    product_category: row.product_category,
    product_fabric: row.product_fabric,
    product_image_key: row.product_image_key,
    qty: row.qty,
    target_date: row.target_date,
    unit_rate: row.unit_rate,
    lead_days: row.lead_days,
    status: row.status,
    updated_at: row.updated_at,
  };
}

function toAdminOrderPayload(row: AdminOrderRow) {
  return {
    id: row.id,
    quote_id: row.quote_id,
    rfq_id: row.rfq_id,
    product_id: row.product_id,
    product_name: row.product_name,
    product_category: row.product_category,
    product_fabric: row.product_fabric,
    product_image_key: row.product_image_key,
    qty: row.qty,
    target_date: row.target_date,
    buyer_id: row.buyer_id,
    buyer_name: row.buyer_name,
    buyer_username: row.buyer_username,
    vendor_id: row.vendor_id,
    vendor_name: row.vendor_name,
    vendor_username: row.vendor_username,
    vendor_rate: row.vendor_rate,
    buyer_price: row.buyer_price,
    lead_days: row.lead_days,
    status: row.status,
    updated_at: row.updated_at,
  };
}

export async function handleListOrders(
  env: Env,
  user: SessionUser,
  url: URL,
  json: JsonFn,
): Promise<Response> {
  const statusParam = url.searchParams.get('status')?.trim() ?? '';
  if (statusParam && !VALID_ORDER_STATUSES.has(statusParam as OrderStatus)) {
    return json({ error: 'Invalid status filter' }, 400);
  }

  if (user.role === 'buyer') {
    const result = statusParam
      ? await env.DB.prepare(
          `SELECT o.id,
                  o.quote_id,
                  q.rfq_id,
                  r.product_id,
                  p.name AS product_name,
                  p.category AS product_category,
                  p.fabric AS product_fabric,
                  p.image_key AS product_image_key,
                  r.qty,
                  r.target_date,
                  q.buyer_price AS unit_price,
                  rv.lead_days,
                  o.status,
                  o.updated_at
           FROM orders o
           INNER JOIN quotes q ON q.id = o.quote_id
           INNER JOIN rfqs r ON r.id = q.rfq_id
           INNER JOIN products p ON p.id = r.product_id
           LEFT JOIN rfq_vendors rv
             ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
           WHERE r.buyer_id = ? AND o.status = ?
           ORDER BY o.updated_at DESC, o.id DESC`,
        )
          .bind(user.id, statusParam)
          .all<BuyerOrderRow>()
      : await env.DB.prepare(
          `SELECT o.id,
                  o.quote_id,
                  q.rfq_id,
                  r.product_id,
                  p.name AS product_name,
                  p.category AS product_category,
                  p.fabric AS product_fabric,
                  p.image_key AS product_image_key,
                  r.qty,
                  r.target_date,
                  q.buyer_price AS unit_price,
                  rv.lead_days,
                  o.status,
                  o.updated_at
           FROM orders o
           INNER JOIN quotes q ON q.id = o.quote_id
           INNER JOIN rfqs r ON r.id = q.rfq_id
           INNER JOIN products p ON p.id = r.product_id
           LEFT JOIN rfq_vendors rv
             ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
           WHERE r.buyer_id = ?
           ORDER BY o.updated_at DESC, o.id DESC`,
        )
          .bind(user.id)
          .all<BuyerOrderRow>();

    return json({ orders: (result.results ?? []).map(toBuyerOrderPayload) });
  }

  if (user.role === 'vendor') {
    const result = statusParam
      ? await env.DB.prepare(
          `SELECT o.id,
                  o.quote_id,
                  q.rfq_id,
                  r.product_id,
                  p.name AS product_name,
                  p.category AS product_category,
                  p.fabric AS product_fabric,
                  p.image_key AS product_image_key,
                  r.qty,
                  r.target_date,
                  rv.vendor_rate AS unit_rate,
                  rv.lead_days,
                  o.status,
                  o.updated_at
           FROM orders o
           INNER JOIN quotes q ON q.id = o.quote_id
           INNER JOIN rfqs r ON r.id = q.rfq_id
           INNER JOIN products p ON p.id = r.product_id
           LEFT JOIN rfq_vendors rv
             ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
           WHERE q.vendor_id = ? AND o.status = ?
           ORDER BY o.updated_at DESC, o.id DESC`,
        )
          .bind(user.id, statusParam)
          .all<VendorOrderRow>()
      : await env.DB.prepare(
          `SELECT o.id,
                  o.quote_id,
                  q.rfq_id,
                  r.product_id,
                  p.name AS product_name,
                  p.category AS product_category,
                  p.fabric AS product_fabric,
                  p.image_key AS product_image_key,
                  r.qty,
                  r.target_date,
                  rv.vendor_rate AS unit_rate,
                  rv.lead_days,
                  o.status,
                  o.updated_at
           FROM orders o
           INNER JOIN quotes q ON q.id = o.quote_id
           INNER JOIN rfqs r ON r.id = q.rfq_id
           INNER JOIN products p ON p.id = r.product_id
           LEFT JOIN rfq_vendors rv
             ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
           WHERE q.vendor_id = ?
           ORDER BY o.updated_at DESC, o.id DESC`,
        )
          .bind(user.id)
          .all<VendorOrderRow>();

    return json({ orders: (result.results ?? []).map(toVendorOrderPayload) });
  }

  // Admin: full details for all orders
  const result = statusParam
    ? await env.DB.prepare(
        `SELECT o.id,
                o.quote_id,
                q.rfq_id,
                r.product_id,
                p.name AS product_name,
                p.category AS product_category,
                p.fabric AS product_fabric,
                p.image_key AS product_image_key,
                r.qty,
                r.target_date,
                r.buyer_id,
                b.name AS buyer_name,
                b.username AS buyer_username,
                q.vendor_id,
                v.name AS vendor_name,
                v.username AS vendor_username,
                rv.vendor_rate,
                q.buyer_price,
                rv.lead_days,
                o.status,
                o.updated_at
         FROM orders o
         INNER JOIN quotes q ON q.id = o.quote_id
         INNER JOIN rfqs r ON r.id = q.rfq_id
         INNER JOIN products p ON p.id = r.product_id
         INNER JOIN users b ON b.id = r.buyer_id
         INNER JOIN users v ON v.id = q.vendor_id
         LEFT JOIN rfq_vendors rv
           ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
         WHERE o.status = ?
         ORDER BY o.updated_at DESC, o.id DESC`,
      )
        .bind(statusParam)
        .all<AdminOrderRow>()
    : await env.DB.prepare(
        `SELECT o.id,
                o.quote_id,
                q.rfq_id,
                r.product_id,
                p.name AS product_name,
                p.category AS product_category,
                p.fabric AS product_fabric,
                p.image_key AS product_image_key,
                r.qty,
                r.target_date,
                r.buyer_id,
                b.name AS buyer_name,
                b.username AS buyer_username,
                q.vendor_id,
                v.name AS vendor_name,
                v.username AS vendor_username,
                rv.vendor_rate,
                q.buyer_price,
                rv.lead_days,
                o.status,
                o.updated_at
         FROM orders o
         INNER JOIN quotes q ON q.id = o.quote_id
         INNER JOIN rfqs r ON r.id = q.rfq_id
         INNER JOIN products p ON p.id = r.product_id
         INNER JOIN users b ON b.id = r.buyer_id
         INNER JOIN users v ON v.id = q.vendor_id
         LEFT JOIN rfq_vendors rv
           ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
         ORDER BY o.updated_at DESC, o.id DESC`,
      ).all<AdminOrderRow>();

  return json({ orders: (result.results ?? []).map(toAdminOrderPayload) });
}

export async function handleUpdateOrderStatus(
  request: Request,
  env: Env,
  user: SessionUser,
  orderId: string,
  json: JsonFn,
): Promise<Response> {
  if (user.role !== 'vendor' && user.role !== 'admin') {
    return json({ error: 'Forbidden' }, 403);
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return json({ error: 'Invalid request body' }, 400);
  }

  const rawStatus = body.status;
  if (typeof rawStatus !== 'string' || !VALID_ORDER_STATUSES.has(rawStatus as OrderStatus)) {
    return json({ error: 'Invalid order status' }, 400);
  }
  const nextStatus = rawStatus as OrderStatus;

  const existing =
    user.role === 'vendor'
      ? await env.DB.prepare(
          `SELECT o.id, o.status
           FROM orders o
           INNER JOIN quotes q ON q.id = o.quote_id
           WHERE o.id = ? AND q.vendor_id = ?`,
        )
          .bind(orderId, user.id)
          .first<{ id: string; status: OrderStatus }>()
      : await env.DB.prepare(
          `SELECT id, status
           FROM orders
           WHERE id = ?`,
        )
          .bind(orderId)
          .first<{ id: string; status: OrderStatus }>();

  if (!existing) {
    return json({ error: 'Order not found' }, 404);
  }

  const currentIndex = ORDER_STATUSES.indexOf(existing.status);
  const nextIndex = ORDER_STATUSES.indexOf(nextStatus);

  if (currentIndex === ORDER_STATUSES.length - 1) {
    return json({ error: 'Order is already dispatched' }, 409);
  }
  if (nextIndex !== currentIndex + 1) {
    return json(
      {
        error: `Order must move one step at a time from ${existing.status} to ${ORDER_STATUSES[currentIndex + 1]}`,
      },
      409,
    );
  }

  const now = new Date().toISOString();
  const updateResult = await env.DB.prepare(
    `UPDATE orders
     SET status = ?, updated_at = ?
     WHERE id = ? AND status = ?`,
  )
    .bind(nextStatus, now, orderId, existing.status)
    .run();

  if (!updateResult.meta || updateResult.meta.changes !== 1) {
    return json({ error: 'Order status was changed by another request. Please refresh.' }, 409);
  }

  if (user.role === 'vendor') {
    const updated = await env.DB.prepare(
      `SELECT o.id,
              o.quote_id,
              q.rfq_id,
              r.product_id,
              p.name AS product_name,
              p.category AS product_category,
              p.fabric AS product_fabric,
              p.image_key AS product_image_key,
              r.qty,
              r.target_date,
              rv.vendor_rate AS unit_rate,
              rv.lead_days,
              o.status,
              o.updated_at
       FROM orders o
       INNER JOIN quotes q ON q.id = o.quote_id
       INNER JOIN rfqs r ON r.id = q.rfq_id
       INNER JOIN products p ON p.id = r.product_id
       LEFT JOIN rfq_vendors rv
         ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
       WHERE o.id = ? AND q.vendor_id = ?`,
    )
      .bind(orderId, user.id)
      .first<VendorOrderRow>();

    if (!updated) {
      return json({ error: 'Order not found' }, 404);
    }
    return json({ order: toVendorOrderPayload(updated) });
  }

  const updated = await env.DB.prepare(
    `SELECT o.id,
            o.quote_id,
            q.rfq_id,
            r.product_id,
            p.name AS product_name,
            p.category AS product_category,
            p.fabric AS product_fabric,
            p.image_key AS product_image_key,
            r.qty,
            r.target_date,
            r.buyer_id,
            b.name AS buyer_name,
            b.username AS buyer_username,
            q.vendor_id,
            v.name AS vendor_name,
            v.username AS vendor_username,
            rv.vendor_rate,
            q.buyer_price,
            rv.lead_days,
            o.status,
            o.updated_at
     FROM orders o
     INNER JOIN quotes q ON q.id = o.quote_id
     INNER JOIN rfqs r ON r.id = q.rfq_id
     INNER JOIN products p ON p.id = r.product_id
     INNER JOIN users b ON b.id = r.buyer_id
     INNER JOIN users v ON v.id = q.vendor_id
     LEFT JOIN rfq_vendors rv
       ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
     WHERE o.id = ?`,
  )
    .bind(orderId)
    .first<AdminOrderRow>();

  if (!updated) {
    return json({ error: 'Order not found' }, 404);
  }
  return json({ order: toAdminOrderPayload(updated) });
}
