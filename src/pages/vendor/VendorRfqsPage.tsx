// T7 vendor RFQ inbox
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { ProductImage } from '../../components/ProductImage';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import {
  QUOTE_STATUS_LABELS,
  QUOTE_STATUS_STYLES,
  RFQ_STATUS_LABELS,
  RFQ_STATUS_STYLES,
  formatCurrencyAmount,
  formatRfqTimestamp,
  listVendorRfqs,
  submitVendorQuote,
  type VendorRfqRecord,
} from '../../lib/rfqs';

interface QuoteDraft {
  rate: string;
  leadDays: string;
  notes: string;
}

export function VendorRfqsPage() {
  const [rfqs, setRfqs] = useState<VendorRfqRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, QuoteDraft>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedbackByRfq, setFeedbackByRfq] = useState<
    Record<string, { kind: 'ok' | 'err'; message: string }>
  >({});

  const loadRfqs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listVendorRfqs();
      setRfqs(items);
      setDrafts((prev) => {
        const next: Record<string, QuoteDraft> = {};
        for (const item of items) {
          next[item.id] = prev[item.id] ?? {
            rate: item.vendor_rate !== null ? String(item.vendor_rate) : '',
            leadDays: item.lead_days !== null ? String(item.lead_days) : '',
            notes: '',
          };
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assigned RFQs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRfqs();
  }, [loadRfqs]);

  const updateDraft = (rfqId: string, field: keyof QuoteDraft, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [rfqId]: {
        ...(prev[rfqId] ?? { rate: '', leadDays: '', notes: '' }),
        [field]: value,
      },
    }));
    setFeedbackByRfq((prev) => {
      if (!prev[rfqId]) return prev;
      const copy = { ...prev };
      delete copy[rfqId];
      return copy;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>, rfq: VendorRfqRecord) => {
    event.preventDefault();
    if (submittingId) return;

    const draft = drafts[rfq.id] ?? { rate: '', leadDays: '', notes: '' };
    const rateNum = Number(draft.rate.trim());
    if (!Number.isFinite(rateNum) || rateNum <= 0 || rateNum > 1_000_000) {
      setFeedbackByRfq((prev) => ({
        ...prev,
        [rfq.id]: { kind: 'err', message: 'Enter a valid unit rate greater than 0.' },
      }));
      return;
    }

    const leadNum = Number(draft.leadDays.trim());
    if (!Number.isInteger(leadNum) || leadNum < 1 || leadNum > 365) {
      setFeedbackByRfq((prev) => ({
        ...prev,
        [rfq.id]: { kind: 'err', message: 'Lead days must be a whole number between 1 and 365.' },
      }));
      return;
    }

    setSubmittingId(rfq.id);
    setFeedbackByRfq((prev) => {
      const copy = { ...prev };
      delete copy[rfq.id];
      return copy;
    });

    try {
      const submitted = await submitVendorQuote({
        rfq_id: rfq.id,
        rate: rateNum,
        lead_days: leadNum,
        notes: draft.notes.trim() || undefined,
      });

      setRfqs((prev) =>
        prev.map((item) =>
          item.id === rfq.id
            ? {
                ...item,
                vendor_rate: submitted.rate,
                lead_days: submitted.lead_days,
                responded_at: submitted.responded_at,
                status: submitted.rfq_status,
                quote_status: submitted.status,
              }
            : item,
        ),
      );
      setDrafts((prev) => ({
        ...prev,
        [rfq.id]: {
          rate: String(submitted.rate),
          leadDays: String(submitted.lead_days),
          notes: draft.notes,
        },
      }));
      setFeedbackByRfq((prev) => ({
        ...prev,
        [rfq.id]: {
          kind: 'ok',
          message:
            rfq.vendor_rate !== null
              ? 'Quote updated successfully.'
              : 'Quote submitted successfully.',
        },
      }));
    } catch (err) {
      setFeedbackByRfq((prev) => ({
        ...prev,
        [rfq.id]: {
          kind: 'err',
          message: err instanceof Error ? err.message : 'Unable to submit quote.',
        },
      }));
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <section className="space-y-6">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">RFQ Inbox</h1>
        <p className="mt-1.5 text-sm leading-6 text-muted">
          Review sourcing requests assigned to you and submit your unit rate and lead time. You can
          update your quote until the RFQ is accepted or closed.
        </p>
      </div>

      {loading ? (
        <LoadingState label="Loading assigned RFQs..." />
      ) : error ? (
        <ErrorState
          title="Could not load RFQ inbox"
          description={error}
          onRetry={() => {
            void loadRfqs();
          }}
        />
      ) : rfqs.length === 0 ? (
        <EmptyState
          title="No assigned RFQs"
          description="Sourcing requests assigned to your account by an admin will appear here."
        />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted tabular-nums">
            {rfqs.length} assigned {rfqs.length === 1 ? 'request' : 'requests'}
          </p>

          <ul className="space-y-4">
            {rfqs.map((rfq) => {
              const draft = drafts[rfq.id] ?? { rate: '', leadDays: '', notes: '' };
              const feedback = feedbackByRfq[rfq.id];
              const isSubmitting = submittingId === rfq.id;
              const isClosed = rfq.status === 'ACCEPTED' || rfq.status === 'REJECTED';
              const hasQuoted = rfq.vendor_rate !== null;

              return (
                <li
                  key={rfq.id}
                  className="overflow-hidden rounded-lg border border-line bg-surface"
                >
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                      <div className="h-20 w-16 shrink-0 overflow-hidden rounded-md border border-line bg-canvas sm:h-24 sm:w-20">
                        <ProductImage
                          imageKey={rfq.product_image_key}
                          alt={rfq.product_name}
                          className="h-full w-full rounded-none border-0"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs text-muted">{rfq.product_category}</p>
                            <h2 className="text-base font-semibold leading-snug text-ink">
                              {rfq.product_name}
                            </h2>
                            <p className="text-xs text-muted">{rfq.product_fabric}</p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex w-fit shrink-0 items-center rounded border px-2.5 py-0.5 text-xs font-medium ${RFQ_STATUS_STYLES[rfq.status]}`}
                            >
                              {RFQ_STATUS_LABELS[rfq.status]}
                            </span>
                            {rfq.quote_status ? (
                              <span
                                className={`inline-flex w-fit shrink-0 items-center rounded border px-2.5 py-0.5 text-xs font-medium ${QUOTE_STATUS_STYLES[rfq.quote_status]}`}
                              >
                                Your quote: {QUOTE_STATUS_LABELS[rfq.quote_status]}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3 text-xs sm:grid-cols-4">
                          <div>
                            <dt className="text-muted">Quantity</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {rfq.qty} pcs
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Delivery date</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {rfq.target_date ?? 'Flexible'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Your current quote</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {rfq.vendor_rate !== null
                                ? `₹${formatCurrencyAmount(rfq.vendor_rate)} / pc`
                                : 'Not quoted yet'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Received</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {formatRfqTimestamp(rfq.created_at)}
                            </dd>
                          </div>
                        </dl>

                        {rfq.sizes || rfq.colors || rfq.notes ? (
                          <div className="space-y-1 border-t border-line pt-3 text-xs">
                            {rfq.sizes ? (
                              <p className="text-muted">
                                <span className="font-medium text-ink">Sizes:</span> {rfq.sizes}
                              </p>
                            ) : null}
                            {rfq.colors ? (
                              <p className="text-muted">
                                <span className="font-medium text-ink">Colors:</span> {rfq.colors}
                              </p>
                            ) : null}
                            {rfq.notes ? (
                              <p className="whitespace-pre-line text-muted">
                                <span className="font-medium text-ink">Notes:</span> {rfq.notes}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-line bg-canvas/50 px-4 py-4 sm:px-5">
                    {isClosed ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <p className="text-muted">
                          This RFQ is closed ({RFQ_STATUS_LABELS[rfq.status]}). Quotes can no longer
                          be updated.
                        </p>
                        {rfq.vendor_rate !== null && rfq.lead_days !== null ? (
                          <p className="font-medium tabular-nums text-ink">
                            Final submitted: ₹{formatCurrencyAmount(rfq.vendor_rate)} / pc ·{' '}
                            {rfq.lead_days} {rfq.lead_days === 1 ? 'day' : 'days'}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          void handleSubmit(e, rfq);
                        }}
                        className="space-y-3"
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <label
                              htmlFor={`quote-rate-${rfq.id}`}
                              className="block text-xs font-medium text-ink"
                            >
                              Rate per piece (₹) <span className="text-accent">*</span>
                            </label>
                            <input
                              id={`quote-rate-${rfq.id}`}
                              type="number"
                              min="0.01"
                              max="1000000"
                              step="0.01"
                              required
                              disabled={isSubmitting}
                              placeholder="e.g. 385"
                              value={draft.rate}
                              onChange={(e) => updateDraft(rfq.id, 'rate', e.target.value)}
                              className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm tabular-nums text-ink placeholder:text-muted/60 focus:border-primary focus:outline-none disabled:opacity-60"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`quote-lead-${rfq.id}`}
                              className="block text-xs font-medium text-ink"
                            >
                              Lead days <span className="text-accent">*</span>
                            </label>
                            <input
                              id={`quote-lead-${rfq.id}`}
                              type="number"
                              min="1"
                              max="365"
                              step="1"
                              required
                              disabled={isSubmitting}
                              placeholder="e.g. 21"
                              value={draft.leadDays}
                              onChange={(e) => updateDraft(rfq.id, 'leadDays', e.target.value)}
                              className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm tabular-nums text-ink placeholder:text-muted/60 focus:border-primary focus:outline-none disabled:opacity-60"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`quote-notes-${rfq.id}`}
                              className="block text-xs font-medium text-ink"
                            >
                              Notes (optional)
                            </label>
                            <input
                              id={`quote-notes-${rfq.id}`}
                              type="text"
                              maxLength={500}
                              disabled={isSubmitting}
                              placeholder="Fabric finish or packing note"
                              value={draft.notes}
                              onChange={(e) => updateDraft(rfq.id, 'notes', e.target.value)}
                              className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-primary focus:outline-none disabled:opacity-60"
                            />
                            <p className="mt-1 text-[11px] text-muted">
                              Validated on submit; not stored in the current D1 schema.
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {isSubmitting
                              ? 'Saving...'
                              : hasQuoted
                                ? 'Update quote'
                                : 'Submit quote'}
                          </button>

                          {rfq.responded_at ? (
                            <span className="text-xs text-muted tabular-nums">
                              Last submitted {formatRfqTimestamp(rfq.responded_at)}
                            </span>
                          ) : null}

                          {feedback ? (
                            <span
                              role={feedback.kind === 'err' ? 'alert' : 'status'}
                              className={`text-xs ${
                                feedback.kind === 'err' ? 'text-red-700' : 'text-emerald-800'
                              }`}
                            >
                              {feedback.message}
                            </span>
                          ) : null}
                        </div>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
