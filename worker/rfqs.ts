import type { SessionUser } from './auth';
import type { Env } from './index';

type JsonFn = (body: unknown, status?: number, extraHeaders?: Record<string, string>) => Response;

export type RfqStatus =
  | 'NEW'
  | 'SENT_TO_VENDOR'
  | 'VENDOR_QUOTED'
  | 'QUOTE_SENT'
  | 'ACCEPTED'
  | 'REJECTED';

const VALID_RFQ_STATUSES = new Set<RfqStatus>([
  'NEW',
  'SENT_TO_VENDOR',
  'VENDOR_QUOTED',
  'QUOTE_SENT',
  'ACCEPTED',
  'REJECTED',
]);

const MAX_QTY = 1_000_000;
const MAX_TARGET_PRICE = 1_000_000;
const MAX_FIELD_LEN = 200;
const MAX_NOTES_LEN = 1000;
const MAX_ASSIGN_VENDORS = 50;
const NOTES_SEPARATOR = '---';
const D1_IN_CHUNK_SIZE = 50;

interface ParsedRfqDetails {
  target_price: number | null;
  sizes: string | null;
  colors: string | null;
  notes: string | null;
}

interface RfqProductRow {
  id: string;
  name: string;
  category: string;
  fabric: string;
  moq: number;
  image_key: string | null;
  approved: number;
}

interface BuyerRfqQueryRow {
  id: string;
  product_id: string;
  product_name: string;
  product_category: string;
  product_fabric: string;
  product_moq: number;
  product_image_key: string | null;
  qty: number;
  target_date: string | null;
  notes: string | null;
  status: RfqStatus;
  created_at: string;
}

interface AdminRfqQueryRow extends BuyerRfqQueryRow {
  buyer_id: string;
  buyer_name: string;
  buyer_username: string;
}

interface AssignedVendorRow {
  rfq_id: string;
  vendor_id: string;
  vendor_name: string;
  vendor_username: string;
  vendor_rate: number | null;
  lead_days: number | null;
  responded_at: string | null;
}

interface VendorRfqQueryRow extends BuyerRfqQueryRow {
  vendor_rate: number | null;
  lead_days: number | null;
  responded_at: string | null;
  own_quote_status: QuoteStatus | null;
}

export type QuoteStatus = 'SENT' | 'ACCEPTED' | 'REJECTED' | 'SUPERSEDED';

interface BuyerQuoteQueryRow {
  id: string;
  rfq_id: string;
  buyer_price: number;
  lead_days: number | null;
  status: QuoteStatus;
  created_at: string;
}

export interface BuyerQuotePayload {
  id: string;
  rfq_id: string;
  label: string;
  price: number;
  lead_days: number | null;
  status: QuoteStatus;
  created_at: string;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseFutureIsoDate(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (!ISO_DATE_REGEX.test(trimmed)) {
    return undefined;
  }
  const [yearStr, monthStr, dayStr] = trimmed.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return undefined;
  }
  const todayUtc = new Date().toISOString().slice(0, 10);
  if (trimmed <= todayUtc) {
    return undefined;
  }
  return trimmed;
}

function getOptionLabel(index: number): string {
  if (index < 26) {
    return `Option ${String.fromCharCode(65 + index)}`;
  }
  return `Option ${index + 1}`;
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

function cleanSingleLine(value: unknown, maxLen: number): string | null | undefined {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.replace(/[\r\n\t]+/g, ' ').trim();
  if (normalized.length === 0) {
    return null;
  }
  if (normalized.length > maxLen) {
    return undefined;
  }
  return normalized;
}

function cleanMultiline(value: unknown, maxLen: number): string | null | undefined {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.replace(/\r\n/g, '\n').trim();
  if (normalized.length === 0) {
    return null;
  }
  if (normalized.length > maxLen) {
    return undefined;
  }
  return normalized;
}

function parsePositiveInt(value: unknown, max: number): number | null {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isInteger(num) || num < 1 || num > max) {
    return null;
  }
  return num;
}

function parseOptionalPrice(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const num = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num < 0 || num > MAX_TARGET_PRICE) {
    return undefined;
  }
  return Math.round(num * 100) / 100;
}

function serializeRfqNotes(details: ParsedRfqDetails): string | null {
  const headerLines: string[] = [];
  if (details.target_price !== null) {
    headerLines.push(`Target price: ${details.target_price}`);
  }
  if (details.sizes !== null) {
    headerLines.push(`Sizes: ${details.sizes}`);
  }
  if (details.colors !== null) {
    headerLines.push(`Colors: ${details.colors}`);
  }

  if (headerLines.length === 0 && details.notes === null) {
    return null;
  }
  if (headerLines.length === 0) {
    return `${NOTES_SEPARATOR}\n${details.notes}`;
  }
  if (details.notes === null) {
    return headerLines.join('\n');
  }
  return `${headerLines.join('\n')}\n${NOTES_SEPARATOR}\n${details.notes}`;
}

function parseRfqNotes(raw: string | null): ParsedRfqDetails {
  const empty: ParsedRfqDetails = {
    target_price: null,
    sizes: null,
    colors: null,
    notes: null,
  };
  if (!raw || raw.trim().length === 0) {
    return empty;
  }

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let targetPrice: number | null = null;
  let sizes: string | null = null;
  let colors: string | null = null;
  let idx = 0;

  let sawHeader = false;
  while (idx < lines.length) {
    const line = lines[idx];
    if (line === NOTES_SEPARATOR) {
      sawHeader = true;
      idx += 1;
      break;
    }
    if (line.startsWith('Target price: ')) {
      const parsed = Number(line.slice('Target price: '.length).trim());
      if (Number.isFinite(parsed) && parsed >= 0) {
        targetPrice = parsed;
      }
      sawHeader = true;
      idx += 1;
      continue;
    }
    if (line.startsWith('Sizes: ')) {
      const val = line.slice('Sizes: '.length).trim();
      sizes = val.length > 0 ? val : null;
      sawHeader = true;
      idx += 1;
      continue;
    }
    if (line.startsWith('Colors: ')) {
      const val = line.slice('Colors: '.length).trim();
      colors = val.length > 0 ? val : null;
      sawHeader = true;
      idx += 1;
      continue;
    }
    break;
  }

  if (!sawHeader) {
    return {
      ...empty,
      notes: raw.trim(),
    };
  }

  const remaining = lines.slice(idx).join('\n').trim();
  return {
    target_price: targetPrice,
    sizes,
    colors,
    notes: remaining.length > 0 ? remaining : null,
  };
}

function toBuyerRfqPayload(row: BuyerRfqQueryRow, quotes: BuyerQuotePayload[] = []) {
  const parsed = parseRfqNotes(row.notes);
  return {
    id: row.id,
    product_id: row.product_id,
    product_name: row.product_name,
    product_category: row.product_category,
    product_fabric: row.product_fabric,
    product_moq: row.product_moq,
    product_image_key: row.product_image_key,
    qty: row.qty,
    target_date: row.target_date,
    target_price: parsed.target_price,
    sizes: parsed.sizes,
    colors: parsed.colors,
    notes: parsed.notes,
    status: row.status,
    created_at: row.created_at,
    quotes,
  };
}

function toVendorRfqPayload(row: VendorRfqQueryRow) {
  const parsed = parseRfqNotes(row.notes);
  // Vendors never receive buyer identity, buyer target budget, or other vendors' quotes
  return {
    id: row.id,
    product_id: row.product_id,
    product_name: row.product_name,
    product_category: row.product_category,
    product_fabric: row.product_fabric,
    product_moq: row.product_moq,
    product_image_key: row.product_image_key,
    qty: row.qty,
    target_date: row.target_date,
    sizes: parsed.sizes,
    colors: parsed.colors,
    notes: parsed.notes,
    status: row.status,
    created_at: row.created_at,
    vendor_rate: row.vendor_rate,
    lead_days: row.lead_days,
    responded_at: row.responded_at,
    quote_status: row.own_quote_status,
  };
}

function toAdminRfqPayload(
  row: AdminRfqQueryRow,
  assignedVendors: AssignedVendorRow[],
) {
  const parsed = parseRfqNotes(row.notes);
  return {
    id: row.id,
    buyer_id: row.buyer_id,
    buyer_name: row.buyer_name,
    buyer_username: row.buyer_username,
    product_id: row.product_id,
    product_name: row.product_name,
    product_category: row.product_category,
    product_fabric: row.product_fabric,
    product_moq: row.product_moq,
    product_image_key: row.product_image_key,
    qty: row.qty,
    target_date: row.target_date,
    target_price: parsed.target_price,
    sizes: parsed.sizes,
    colors: parsed.colors,
    notes: parsed.notes,
    status: row.status,
    created_at: row.created_at,
    assigned_vendors: assignedVendors.map((v) => ({
      vendor_id: v.vendor_id,
      vendor_name: v.vendor_name,
      vendor_username: v.vendor_username,
      vendor_rate: v.vendor_rate,
      lead_days: v.lead_days,
      responded_at: v.responded_at,
    })),
  };
}

async function fetchAssignedVendorsMap(
  env: Env,
  rfqIds: string[],
): Promise<Map<string, AssignedVendorRow[]>> {
  const map = new Map<string, AssignedVendorRow[]>();
  if (rfqIds.length === 0) {
    return map;
  }

  for (let i = 0; i < rfqIds.length; i += D1_IN_CHUNK_SIZE) {
    const chunk = rfqIds.slice(i, i + D1_IN_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    const result = await env.DB.prepare(
      `SELECT rv.rfq_id,
              rv.vendor_id,
              u.name AS vendor_name,
              u.username AS vendor_username,
              rv.vendor_rate,
              rv.lead_days,
              rv.responded_at
       FROM rfq_vendors rv
       INNER JOIN users u ON u.id = rv.vendor_id
       WHERE rv.rfq_id IN (${placeholders})
       ORDER BY u.name ASC`,
    )
      .bind(...chunk)
      .all<AssignedVendorRow>();

    for (const row of result.results ?? []) {
      const existing = map.get(row.rfq_id);
      if (existing) {
        existing.push(row);
      } else {
        map.set(row.rfq_id, [row]);
      }
    }
  }

  return map;
}

export async function fetchBuyerQuotesMap(
  env: Env,
  rfqIds: string[],
): Promise<Map<string, BuyerQuotePayload[]>> {
  const map = new Map<string, BuyerQuotePayload[]>();
  if (rfqIds.length === 0) {
    return map;
  }

  for (let i = 0; i < rfqIds.length; i += D1_IN_CHUNK_SIZE) {
    const chunk = rfqIds.slice(i, i + D1_IN_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    // Never select vendor_id, vendor_name, or vendor_rate for buyer payloads
    const result = await env.DB.prepare(
      `SELECT q.id,
              q.rfq_id,
              q.buyer_price,
              rv.lead_days,
              q.status,
              q.created_at
       FROM quotes q
       LEFT JOIN rfq_vendors rv
         ON rv.rfq_id = q.rfq_id AND rv.vendor_id = q.vendor_id
       WHERE q.rfq_id IN (${placeholders})
         AND q.status IN ('SENT', 'ACCEPTED', 'REJECTED')
       ORDER BY q.created_at ASC, q.id ASC`,
    )
      .bind(...chunk)
      .all<BuyerQuoteQueryRow>();

    for (const row of result.results ?? []) {
      const list = map.get(row.rfq_id) ?? [];
      list.push({
        id: row.id,
        rfq_id: row.rfq_id,
        label: getOptionLabel(list.length),
        price: row.buyer_price,
        lead_days: row.lead_days,
        status: row.status,
        created_at: row.created_at,
      });
      map.set(row.rfq_id, list);
    }
  }

  return map;
}

export async function handleCreateRfq(
  request: Request,
  env: Env,
  user: SessionUser,
  json: JsonFn,
): Promise<Response> {
  if (user.role !== 'buyer') {
    return json({ error: 'Forbidden' }, 403);
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return json({ error: 'Invalid request body' }, 400);
  }

  const productId = cleanSingleLine(body.product_id, 128);
  if (!productId) {
    return json({ error: 'Product ID is required' }, 400);
  }

  const product = await env.DB.prepare(
    `SELECT id, name, category, fabric, moq, image_key, approved
     FROM products
     WHERE id = ?`,
  )
    .bind(productId)
    .first<RfqProductRow>();

  // Return 404 for both missing and unapproved products so unapproved items cannot be probed
  if (!product || product.approved !== 1) {
    return json({ error: 'Product not found' }, 404);
  }

  const qty = parsePositiveInt(body.qty, MAX_QTY);
  if (qty === null) {
    return json({ error: `Quantity must be a whole number between 1 and ${MAX_QTY}` }, 400);
  }
  if (qty < product.moq) {
    return json({ error: `Quantity must be at least the MOQ of ${product.moq} pcs` }, 400);
  }

  const targetDate = parseFutureIsoDate(body.target_date);
  if (targetDate === undefined) {
    return json(
      { error: 'Delivery date must be a valid future date in YYYY-MM-DD format' },
      400,
    );
  }

  const targetPrice = parseOptionalPrice(body.target_price);
  if (targetPrice === undefined) {
    return json(
      { error: `Target budget must be a number between 0 and ${MAX_TARGET_PRICE}` },
      400,
    );
  }

  const sizes = cleanSingleLine(body.sizes, MAX_FIELD_LEN);
  if (sizes === undefined) {
    return json({ error: `Sizes must be ${MAX_FIELD_LEN} characters or fewer` }, 400);
  }

  const colors = cleanSingleLine(body.colors, MAX_FIELD_LEN);
  if (colors === undefined) {
    return json({ error: `Colors must be ${MAX_FIELD_LEN} characters or fewer` }, 400);
  }

  const freeNotes = cleanMultiline(body.notes, MAX_NOTES_LEN);
  if (freeNotes === undefined) {
    return json({ error: `Notes must be ${MAX_NOTES_LEN} characters or fewer` }, 400);
  }

  const serializedNotes = serializeRfqNotes({
    target_price: targetPrice,
    sizes,
    colors,
    notes: freeNotes,
  });

  const id = `rfq-${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO rfqs (id, buyer_id, product_id, qty, target_date, notes, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'NEW', ?)`,
  )
    .bind(id, user.id, product.id, qty, targetDate, serializedNotes, createdAt)
    .run();

  return json(
    {
      rfq: toBuyerRfqPayload({
        id,
        product_id: product.id,
        product_name: product.name,
        product_category: product.category,
        product_fabric: product.fabric,
        product_moq: product.moq,
        product_image_key: product.image_key,
        qty,
        target_date: targetDate,
        notes: serializedNotes,
        status: 'NEW',
        created_at: createdAt,
      }),
    },
    201,
  );
}

export async function handleListRfqs(
  env: Env,
  user: SessionUser,
  url: URL,
  json: JsonFn,
): Promise<Response> {
  if (user.role === 'buyer') {
    const result = await env.DB.prepare(
      `SELECT r.id,
              r.product_id,
              p.name AS product_name,
              p.category AS product_category,
              p.fabric AS product_fabric,
              p.moq AS product_moq,
              p.image_key AS product_image_key,
              r.qty,
              r.target_date,
              r.notes,
              r.status,
              r.created_at
       FROM rfqs r
       INNER JOIN products p ON p.id = r.product_id
       WHERE r.buyer_id = ?
       ORDER BY r.created_at DESC`,
    )
      .bind(user.id)
      .all<BuyerRfqQueryRow>();

    const rows = result.results ?? [];
    const quotesMap = await fetchBuyerQuotesMap(
      env,
      rows.map((row) => row.id),
    );

    return json({
      rfqs: rows.map((row) => toBuyerRfqPayload(row, quotesMap.get(row.id) ?? [])),
    });
  }

  if (user.role === 'vendor') {
    const result = await env.DB.prepare(
      `SELECT r.id,
              r.product_id,
              p.name AS product_name,
              p.category AS product_category,
              p.fabric AS product_fabric,
              p.moq AS product_moq,
              p.image_key AS product_image_key,
              r.qty,
              r.target_date,
              r.notes,
              r.status,
              r.created_at,
              rv.vendor_rate,
              rv.lead_days,
              rv.responded_at,
              (
                SELECT q.status
                FROM quotes q
                WHERE q.rfq_id = rv.rfq_id AND q.vendor_id = rv.vendor_id
                ORDER BY q.created_at DESC, q.id DESC
                LIMIT 1
              ) AS own_quote_status
       FROM rfq_vendors rv
       INNER JOIN rfqs r ON r.id = rv.rfq_id
       INNER JOIN products p ON p.id = r.product_id
       WHERE rv.vendor_id = ?
       ORDER BY r.created_at DESC`,
    )
      .bind(user.id)
      .all<VendorRfqQueryRow>();

    return json({
      rfqs: (result.results ?? []).map(toVendorRfqPayload),
    });
  }

  // Admin: view all RFQs with buyer details and assigned vendors
  const statusParam = url.searchParams.get('status')?.trim() ?? '';
  let result: D1Result<AdminRfqQueryRow>;

  if (statusParam) {
    if (!VALID_RFQ_STATUSES.has(statusParam as RfqStatus)) {
      return json({ error: 'Invalid status filter' }, 400);
    }
    result = await env.DB.prepare(
      `SELECT r.id,
              r.buyer_id,
              b.name AS buyer_name,
              b.username AS buyer_username,
              r.product_id,
              p.name AS product_name,
              p.category AS product_category,
              p.fabric AS product_fabric,
              p.moq AS product_moq,
              p.image_key AS product_image_key,
              r.qty,
              r.target_date,
              r.notes,
              r.status,
              r.created_at
       FROM rfqs r
       INNER JOIN users b ON b.id = r.buyer_id
       INNER JOIN products p ON p.id = r.product_id
       WHERE r.status = ?
       ORDER BY r.created_at DESC`,
    )
      .bind(statusParam)
      .all<AdminRfqQueryRow>();
  } else {
    result = await env.DB.prepare(
      `SELECT r.id,
              r.buyer_id,
              b.name AS buyer_name,
              b.username AS buyer_username,
              r.product_id,
              p.name AS product_name,
              p.category AS product_category,
              p.fabric AS product_fabric,
              p.moq AS product_moq,
              p.image_key AS product_image_key,
              r.qty,
              r.target_date,
              r.notes,
              r.status,
              r.created_at
       FROM rfqs r
       INNER JOIN users b ON b.id = r.buyer_id
       INNER JOIN products p ON p.id = r.product_id
       ORDER BY r.created_at DESC`,
    ).all<AdminRfqQueryRow>();
  }

  const rows = result.results ?? [];
  const vendorsMap = await fetchAssignedVendorsMap(
    env,
    rows.map((row) => row.id),
  );

  return json({
    rfqs: rows.map((row) => toAdminRfqPayload(row, vendorsMap.get(row.id) ?? [])),
  });
}

export async function handleGetRfq(
  env: Env,
  user: SessionUser,
  rfqId: string,
  json: JsonFn,
): Promise<Response> {
  if (user.role === 'buyer') {
    const row = await env.DB.prepare(
      `SELECT r.id,
              r.product_id,
              p.name AS product_name,
              p.category AS product_category,
              p.fabric AS product_fabric,
              p.moq AS product_moq,
              p.image_key AS product_image_key,
              r.qty,
              r.target_date,
              r.notes,
              r.status,
              r.created_at
       FROM rfqs r
       INNER JOIN products p ON p.id = r.product_id
       WHERE r.id = ? AND r.buyer_id = ?`,
    )
      .bind(rfqId, user.id)
      .first<BuyerRfqQueryRow>();

    if (!row) {
      return json({ error: 'RFQ not found' }, 404);
    }
    const quotesMap = await fetchBuyerQuotesMap(env, [rfqId]);
    return json({ rfq: toBuyerRfqPayload(row, quotesMap.get(rfqId) ?? []) });
  }

  if (user.role === 'vendor') {
    const row = await env.DB.prepare(
      `SELECT r.id,
              r.product_id,
              p.name AS product_name,
              p.category AS product_category,
              p.fabric AS product_fabric,
              p.moq AS product_moq,
              p.image_key AS product_image_key,
              r.qty,
              r.target_date,
              r.notes,
              r.status,
              r.created_at,
              rv.vendor_rate,
              rv.lead_days,
              rv.responded_at,
              (
                SELECT q.status
                FROM quotes q
                WHERE q.rfq_id = rv.rfq_id AND q.vendor_id = rv.vendor_id
                ORDER BY q.created_at DESC, q.id DESC
                LIMIT 1
              ) AS own_quote_status
       FROM rfq_vendors rv
       INNER JOIN rfqs r ON r.id = rv.rfq_id
       INNER JOIN products p ON p.id = r.product_id
       WHERE rv.rfq_id = ? AND rv.vendor_id = ?`,
    )
      .bind(rfqId, user.id)
      .first<VendorRfqQueryRow>();

    if (!row) {
      return json({ error: 'RFQ not found' }, 404);
    }
    return json({ rfq: toVendorRfqPayload(row) });
  }

  const row = await env.DB.prepare(
    `SELECT r.id,
            r.buyer_id,
            b.name AS buyer_name,
            b.username AS buyer_username,
            r.product_id,
            p.name AS product_name,
            p.category AS product_category,
            p.fabric AS product_fabric,
            p.moq AS product_moq,
            p.image_key AS product_image_key,
            r.qty,
            r.target_date,
            r.notes,
            r.status,
            r.created_at
     FROM rfqs r
     INNER JOIN users b ON b.id = r.buyer_id
     INNER JOIN products p ON p.id = r.product_id
     WHERE r.id = ?`,
  )
    .bind(rfqId)
    .first<AdminRfqQueryRow>();

  if (!row) {
    return json({ error: 'RFQ not found' }, 404);
  }

  const vendorsMap = await fetchAssignedVendorsMap(env, [rfqId]);
  return json({
    rfq: toAdminRfqPayload(row, vendorsMap.get(rfqId) ?? []),
  });
}

export async function handleAssignRfqVendors(
  request: Request,
  env: Env,
  user: SessionUser,
  rfqId: string,
  json: JsonFn,
): Promise<Response> {
  if (user.role !== 'admin') {
    return json({ error: 'Forbidden' }, 403);
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return json({ error: 'Invalid request body' }, 400);
  }

  const rawVendorIds = body.vendor_ids;
  if (!Array.isArray(rawVendorIds) || rawVendorIds.length === 0) {
    return json({ error: 'Select at least one vendor to assign' }, 400);
  }
  if (rawVendorIds.length > MAX_ASSIGN_VENDORS) {
    return json({ error: `Cannot assign more than ${MAX_ASSIGN_VENDORS} vendors at once` }, 400);
  }

  const vendorIdsSet = new Set<string>();
  for (const item of rawVendorIds) {
    const cleaned = cleanSingleLine(item, 128);
    if (!cleaned) {
      return json({ error: 'Invalid vendor ID in vendor_ids' }, 400);
    }
    vendorIdsSet.add(cleaned);
  }
  const vendorIds = Array.from(vendorIdsSet);

  const rfqRow = await env.DB.prepare('SELECT id, status FROM rfqs WHERE id = ?')
    .bind(rfqId)
    .first<{ id: string; status: RfqStatus }>();
  if (!rfqRow) {
    return json({ error: 'RFQ not found' }, 404);
  }

  const placeholders = vendorIds.map(() => '?').join(', ');
  const validVendorsResult = await env.DB.prepare(
    `SELECT id FROM users
     WHERE role = 'vendor' AND active = 1 AND id IN (${placeholders})`,
  )
    .bind(...vendorIds)
    .all<{ id: string }>();

  const validSet = new Set((validVendorsResult.results ?? []).map((v) => v.id));
  if (validSet.size !== vendorIds.length) {
    return json({ error: 'One or more selected vendors are invalid or inactive' }, 400);
  }

  const statements: D1PreparedStatement[] = vendorIds.map((vendorId) =>
    env.DB.prepare(
      `INSERT OR IGNORE INTO rfq_vendors (rfq_id, vendor_id)
       VALUES (?, ?)`,
    ).bind(rfqId, vendorId),
  );

  // Move status from NEW to SENT_TO_VENDOR without regressing later statuses
  statements.push(
    env.DB.prepare(
      `UPDATE rfqs
       SET status = 'SENT_TO_VENDOR'
       WHERE id = ? AND status = 'NEW'`,
    ).bind(rfqId),
  );

  await env.DB.batch(statements);

  return handleGetRfq(env, user, rfqId, json);
}
