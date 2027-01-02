import type { SessionUser } from './auth';
import type { Env } from './index';
import { handleGetRfq, type QuoteStatus, type RfqStatus } from './rfqs';

type JsonFn = (body: unknown, status?: number, extraHeaders?: Record<string, string>) => Response;

const MAX_RATE = 1_000_000;
const MAX_LEAD_DAYS = 365;
const MAX_NOTES_LEN = 500;

interface VendorAssignmentRow {
  rfq_id: string;
  rfq_status: RfqStatus;
  existing_rate: number | null;
}

interface BuyerQuoteDecisionRow {
  id: string;
  rfq_id: string;
  quote_status: QuoteStatus;
  rfq_status: RfqStatus;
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

function cleanId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 128) return null;
  return trimmed;
}

function parsePositiveRate(value: unknown): number | null {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num <= 0 || num > MAX_RATE) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

function parseLeadDays(value: unknown): number | null {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : value;
  if (typeof num !== 'number' || !Number.isInteger(num) || num < 1 || num > MAX_LEAD_DAYS) {
    return null;
  }
  return num;
}

function validateOptionalNotes(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.replace(/\r\n/g, '\n').trim();
  if (normalized.length > MAX_NOTES_LEN) {
    return undefined;
  }
  return normalized.length === 0 ? null : normalized;
}

export async function handleSubmitVendorQuote(
  request: Request,
  env: Env,
  user: SessionUser,
  json: JsonFn,
): Promise<Response> {
  if (user.role !== 'vendor') {
    return json({ error: 'Forbidden' }, 403);
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return json({ error: 'Invalid request body' }, 400);
  }

  const rfqId = cleanId(body.rfq_id);
  if (!rfqId) {
    return json({ error: 'RFQ ID is required' }, 400);
  }

  const rawRate = body.rate !== undefined ? body.rate : body.vendor_rate;
  const rate = parsePositiveRate(rawRate);
  if (rate === null) {
    return json({ error: `Rate per piece must be a number greater than 0 and up to ${MAX_RATE}` }, 400);
  }

  const leadDays = parseLeadDays(body.lead_days);
  if (leadDays === null) {
    return json({ error: `Lead days must be a whole number between 1 and ${MAX_LEAD_DAYS}` }, 400);
  }

  const notes = validateOptionalNotes(body.notes);
  if (notes === undefined) {
    return json({ error: `Notes must be ${MAX_NOTES_LEN} characters or fewer` }, 400);
  }

  // Strictly scope to RFQs assigned to the signed-in vendor
  const assignment = await env.DB.prepare(
    `SELECT rv.rfq_id,
            r.status AS rfq_status,
            rv.vendor_rate AS existing_rate
     FROM rfq_vendors rv
     INNER JOIN rfqs r ON r.id = rv.rfq_id
     WHERE rv.rfq_id = ? AND rv.vendor_id = ?`,
  )
    .bind(rfqId, user.id)
    .first<VendorAssignmentRow>();

  if (!assignment) {
    return json({ error: 'RFQ not found' }, 404);
  }

  if (assignment.rfq_status === 'ACCEPTED' || assignment.rfq_status === 'REJECTED') {
    return json({ error: 'This RFQ is already closed and cannot be quoted' }, 409);
  }

  const now = new Date().toISOString();
  const quoteId = `quote-${crypto.randomUUID()}`;
  const isUpdate = assignment.existing_rate !== null;
  const nextRfqStatus: RfqStatus =
    assignment.rfq_status === 'NEW' || assignment.rfq_status === 'SENT_TO_VENDOR'
      ? 'VENDOR_QUOTED'
      : assignment.rfq_status;

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE rfq_vendors
       SET vendor_rate = ?, lead_days = ?, responded_at = ?
       WHERE rfq_id = ? AND vendor_id = ?`,
    ).bind(rate, leadDays, now, rfqId, user.id),
    env.DB.prepare(
      `UPDATE quotes
       SET status = 'SUPERSEDED'
       WHERE rfq_id = ? AND vendor_id = ? AND status = 'SENT'`,
    ).bind(rfqId, user.id),
    env.DB.prepare(
      `INSERT INTO quotes (id, rfq_id, vendor_id, buyer_price, status, created_at)
       VALUES (?, ?, ?, ?, 'SENT', ?)`,
    ).bind(quoteId, rfqId, user.id, rate, now),
    env.DB.prepare(
      `UPDATE rfqs
       SET status = 'VENDOR_QUOTED'
       WHERE id = ? AND status IN ('NEW', 'SENT_TO_VENDOR')`,
    ).bind(rfqId),
  ]);

  // Never expose buyer identity or other vendors' data in vendor response
  return json(
    {
      quote: {
        id: quoteId,
        rfq_id: rfqId,
        rate,
        lead_days: leadDays,
        responded_at: now,
        status: 'SENT' as QuoteStatus,
        rfq_status: nextRfqStatus,
        notes_saved: false,
      },
    },
    isUpdate ? 200 : 201,
  );
}

export async function handleBuyerQuoteDecision(
  env: Env,
  user: SessionUser,
  quoteId: string,
  decision: 'accept' | 'reject',
  json: JsonFn,
): Promise<Response> {
  if (user.role !== 'buyer') {
    return json({ error: 'Forbidden' }, 403);
  }

  const row = await env.DB.prepare(
    `SELECT q.id,
            q.rfq_id,
            q.status AS quote_status,
            r.status AS rfq_status
     FROM quotes q
     INNER JOIN rfqs r ON r.id = q.rfq_id
     WHERE q.id = ? AND r.buyer_id = ?`,
  )
    .bind(quoteId, user.id)
    .first<BuyerQuoteDecisionRow>();

  if (!row) {
    return json({ error: 'Quote not found' }, 404);
  }

  if (row.quote_status !== 'SENT') {
    return json({ error: 'This quote can no longer be updated' }, 409);
  }

  if (row.rfq_status === 'ACCEPTED' || row.rfq_status === 'REJECTED') {
    return json({ error: 'This RFQ is already closed' }, 409);
  }

  if (decision === 'accept') {
    const orderId = `order-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE quotes
         SET status = 'ACCEPTED'
         WHERE id = ? AND status = 'SENT'`,
      ).bind(quoteId),
      env.DB.prepare(
        `UPDATE quotes
         SET status = 'REJECTED'
         WHERE rfq_id = ? AND id != ? AND status = 'SENT'`,
      ).bind(row.rfq_id, quoteId),
      env.DB.prepare(
        `UPDATE rfqs
         SET status = 'ACCEPTED'
         WHERE id = ? AND status NOT IN ('ACCEPTED', 'REJECTED')`,
      ).bind(row.rfq_id),
      env.DB.prepare(
        `INSERT INTO orders (id, quote_id, status, updated_at)
         SELECT ?, ?, 'CONFIRMED', ?
         WHERE EXISTS (
           SELECT 1 FROM quotes q_acc
           WHERE q_acc.id = ? AND q_acc.status = 'ACCEPTED'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM orders o
           INNER JOIN quotes q_existing ON q_existing.id = o.quote_id
           WHERE q_existing.rfq_id = ?
         )`,
      ).bind(orderId, quoteId, now, quoteId, row.rfq_id),
    ]);
  } else {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE quotes
         SET status = 'REJECTED'
         WHERE id = ? AND status = 'SENT'`,
      ).bind(quoteId),
      env.DB.prepare(
        `UPDATE rfqs
         SET status = 'REJECTED'
         WHERE id = ?
           AND status NOT IN ('ACCEPTED', 'REJECTED')
           AND NOT EXISTS (
             SELECT 1 FROM quotes q2
             WHERE q2.rfq_id = ? AND q2.status = 'SENT'
           )`,
      ).bind(row.rfq_id, row.rfq_id),
    ]);
  }

  // Re-fetch through handleGetRfq so the buyer receives only the anonymized projection
  return handleGetRfq(env, user, row.rfq_id, json);
}
