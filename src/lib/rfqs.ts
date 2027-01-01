import { apiRequestJson } from './catalog';

export type RfqStatus =
  | 'NEW'
  | 'SENT_TO_VENDOR'
  | 'VENDOR_QUOTED'
  | 'QUOTE_SENT'
  | 'ACCEPTED'
  | 'REJECTED';

export const RFQ_STATUS_LABELS: Record<RfqStatus, string> = {
  NEW: 'New',
  SENT_TO_VENDOR: 'Sent to vendor',
  VENDOR_QUOTED: 'Vendor quoted',
  QUOTE_SENT: 'Quote sent',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
};

export const RFQ_STATUS_STYLES: Record<RfqStatus, string> = {
  NEW: 'border-primary/25 bg-primary/5 text-primary',
  SENT_TO_VENDOR: 'border-accent/30 bg-accent/10 text-accent',
  VENDOR_QUOTED: 'border-accent/30 bg-accent/10 text-accent',
  QUOTE_SENT: 'border-primary/30 bg-primary/10 text-primary',
  ACCEPTED: 'border-emerald-700/25 bg-emerald-50 text-emerald-800',
  REJECTED: 'border-line bg-canvas text-muted',
};

export type QuoteStatus = 'SENT' | 'ACCEPTED' | 'REJECTED' | 'SUPERSEDED';

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  SENT: 'Open',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  SUPERSEDED: 'Updated',
};

export const QUOTE_STATUS_STYLES: Record<QuoteStatus, string> = {
  SENT: 'border-primary/25 bg-primary/5 text-primary',
  ACCEPTED: 'border-emerald-700/25 bg-emerald-50 text-emerald-800',
  REJECTED: 'border-line bg-canvas text-muted',
  SUPERSEDED: 'border-line bg-canvas text-muted',
};

export interface BuyerQuoteRecord {
  id: string;
  rfq_id: string;
  label: string;
  price: number;
  lead_days: number | null;
  status: QuoteStatus;
  created_at: string;
}

export interface BuyerRfqRecord {
  id: string;
  product_id: string;
  product_name: string;
  product_category: string;
  product_fabric: string;
  product_moq: number;
  product_image_key: string | null;
  qty: number;
  target_date: string | null;
  target_price: number | null;
  sizes: string | null;
  colors: string | null;
  notes: string | null;
  status: RfqStatus;
  created_at: string;
  quotes?: BuyerQuoteRecord[];
}

export interface VendorRfqRecord {
  id: string;
  product_id: string;
  product_name: string;
  product_category: string;
  product_fabric: string;
  product_moq: number;
  product_image_key: string | null;
  qty: number;
  target_date: string | null;
  sizes: string | null;
  colors: string | null;
  notes: string | null;
  status: RfqStatus;
  created_at: string;
  vendor_rate: number | null;
  lead_days: number | null;
  responded_at: string | null;
  quote_status: QuoteStatus | null;
}

export interface AssignedVendorRecord {
  vendor_id: string;
  vendor_name: string;
  vendor_username: string;
  vendor_rate: number | null;
  lead_days: number | null;
  responded_at: string | null;
}

export interface AdminRfqRecord extends BuyerRfqRecord {
  buyer_id: string;
  buyer_name: string;
  buyer_username: string;
  assigned_vendors: AssignedVendorRecord[];
}

export interface CreateRfqInput {
  product_id: string;
  qty: number;
  target_price?: number | null;
  sizes?: string;
  colors?: string;
  target_date?: string;
  notes?: string;
}

export interface SubmitVendorQuoteInput {
  rfq_id: string;
  rate: number;
  lead_days: number;
  notes?: string;
}

export interface SubmitVendorQuoteResponse {
  quote: {
    id: string;
    rfq_id: string;
    rate: number;
    lead_days: number;
    responded_at: string;
    status: QuoteStatus;
    rfq_status: RfqStatus;
    notes_saved: boolean;
  };
}

export async function createRfq(input: CreateRfqInput): Promise<BuyerRfqRecord> {
  const data = await apiRequestJson<{ rfq: BuyerRfqRecord }>('/api/rfqs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  return data.rfq;
}

export async function listBuyerRfqs(): Promise<BuyerRfqRecord[]> {
  const data = await apiRequestJson<{ rfqs: BuyerRfqRecord[] }>('/api/rfqs');
  return data.rfqs ?? [];
}

export async function listVendorRfqs(): Promise<VendorRfqRecord[]> {
  const data = await apiRequestJson<{ rfqs: VendorRfqRecord[] }>('/api/rfqs');
  return data.rfqs ?? [];
}

export async function listAdminRfqs(status?: string): Promise<AdminRfqRecord[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const data = await apiRequestJson<{ rfqs: AdminRfqRecord[] }>(`/api/rfqs${query}`);
  return data.rfqs ?? [];
}

export async function assignRfqVendors(
  rfqId: string,
  vendorIds: string[],
): Promise<AdminRfqRecord> {
  const data = await apiRequestJson<{ rfq: AdminRfqRecord }>(
    `/api/rfqs/${encodeURIComponent(rfqId)}/assign`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vendor_ids: vendorIds }),
    },
  );
  return data.rfq;
}

export async function submitVendorQuote(
  input: SubmitVendorQuoteInput,
): Promise<SubmitVendorQuoteResponse['quote']> {
  const data = await apiRequestJson<SubmitVendorQuoteResponse>('/api/quotes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  return data.quote;
}

export async function decideBuyerQuote(
  quoteId: string,
  decision: 'accept' | 'reject',
): Promise<BuyerRfqRecord> {
  const data = await apiRequestJson<{ rfq: BuyerRfqRecord }>(
    `/api/quotes/${encodeURIComponent(quoteId)}/${decision}`,
    {
      method: 'POST',
    },
  );
  return data.rfq;
}

export function formatRfqTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatCurrencyAmount(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
