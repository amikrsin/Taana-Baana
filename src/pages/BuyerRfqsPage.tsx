import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ProductImage } from '../components/ProductImage';
import { EmptyState, ErrorState, LoadingState } from '../components/States';
import {
  QUOTE_STATUS_LABELS,
  QUOTE_STATUS_STYLES,
  RFQ_STATUS_LABELS,
  RFQ_STATUS_STYLES,
  decideBuyerQuote,
  formatCurrencyAmount,
  formatRfqTimestamp,
  listBuyerRfqs,
  type BuyerQuoteRecord,
  type BuyerRfqRecord,
} from '../lib/rfqs';

export function BuyerRfqsPage() {
  const [rfqs, setRfqs] = useState<BuyerRfqRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [confirmAcceptId, setConfirmAcceptId] = useState<string | null>(null);
  const [busyQuoteId, setBusyQuoteId] = useState<string | null>(null);
  const [feedbackByRfq, setFeedbackByRfq] = useState<
    Record<string, { kind: 'ok' | 'err'; message: string }>
  >({});

  const loadRfqs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listBuyerRfqs();
      setRfqs(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your RFQs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRfqs();
  }, [loadRfqs]);

  const handleDecision = async (
    rfq: BuyerRfqRecord,
    quote: BuyerQuoteRecord,
    decision: 'accept' | 'reject',
  ) => {
    if (busyQuoteId) return;

    setBusyQuoteId(quote.id);
    setFeedbackByRfq((prev) => {
      const copy = { ...prev };
      delete copy[rfq.id];
      return copy;
    });

    try {
      const updatedRfq = await decideBuyerQuote(quote.id, decision);
      setRfqs((prev) => prev.map((item) => (item.id === updatedRfq.id ? updatedRfq : item)));
      setConfirmAcceptId(null);
      setFeedbackByRfq((prev) => ({
        ...prev,
        [rfq.id]: {
          kind: 'ok',
          message:
            decision === 'accept'
              ? `${quote.label} accepted.`
              : `${quote.label} rejected.`,
        },
      }));
    } catch (err) {
      setFeedbackByRfq((prev) => ({
        ...prev,
        [rfq.id]: {
          kind: 'err',
          message: err instanceof Error ? err.message : `Unable to ${decision} quote.`,
        },
      }));
    } finally {
      setBusyQuoteId(null);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">My RFQs</h1>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            Track your quote requests and compare anonymized quotes side by side.
          </p>
        </div>
        <Link
          to="/"
          className="inline-flex w-fit rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
        >
          Browse catalogue
        </Link>
      </div>

      {loading ? (
        <LoadingState label="Loading your RFQs..." />
      ) : error ? (
        <ErrorState
          title="Could not load RFQs"
          description={error}
          onRetry={() => {
            void loadRfqs();
          }}
        />
      ) : rfqs.length === 0 ? (
        <EmptyState
          title="No quote requests yet"
          description="Open any style in the catalogue and select Request Quote to submit your first RFQ."
          action={
            <Link
              to="/"
              className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
            >
              Go to catalogue
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted tabular-nums">
            {rfqs.length} {rfqs.length === 1 ? 'request' : 'requests'}
          </p>

          <ul className="space-y-4">
            {rfqs.map((rfq) => {
              const quotes = rfq.quotes ?? [];
              const openQuotes = quotes.filter((q) => q.status === 'SENT');
              const lowestOpenPrice =
                openQuotes.length > 1
                  ? Math.min(...openQuotes.map((q) => q.price))
                  : null;
              const feedback = feedbackByRfq[rfq.id];
              const isRfqClosed = rfq.status === 'ACCEPTED' || rfq.status === 'REJECTED';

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

                          <span
                            className={`inline-flex w-fit shrink-0 items-center rounded border px-2.5 py-0.5 text-xs font-medium ${RFQ_STATUS_STYLES[rfq.status]}`}
                          >
                            {RFQ_STATUS_LABELS[rfq.status]}
                          </span>
                        </div>

                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3 text-xs sm:grid-cols-4">
                          <div>
                            <dt className="text-muted">Quantity</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {rfq.qty} pcs
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Target budget</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {rfq.target_price !== null
                                ? `₹${formatCurrencyAmount(rfq.target_price)} / pc`
                                : 'Not set'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Delivery date</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {rfq.target_date ?? 'Flexible'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Submitted</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {formatRfqTimestamp(rfq.created_at)}
                            </dd>
                          </div>
                        </dl>

                        {rfq.sizes || rfq.colors || rfq.notes ? (
                          <div className="space-y-1.5 border-t border-line pt-3 text-xs">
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

                  {quotes.length > 0 ? (
                    <div className="space-y-3 border-t border-line bg-canvas/50 p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                          Received quotes ({quotes.length})
                        </h3>
                        {feedback ? (
                          <span
                            role={feedback.kind === 'err' ? 'alert' : 'status'}
                            className={`text-xs font-medium ${
                              feedback.kind === 'err' ? 'text-red-700' : 'text-emerald-800'
                            }`}
                          >
                            {feedback.message}
                          </span>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {quotes.map((quote) => {
                          const isAccepted = quote.status === 'ACCEPTED';
                          const isOpen = quote.status === 'SENT' && !isRfqClosed;
                          const isLowest =
                            isOpen &&
                            lowestOpenPrice !== null &&
                            quote.price === lowestOpenPrice;
                          const isBusy = busyQuoteId === quote.id;
                          const isConfirming = confirmAcceptId === quote.id;
                          const totalAmount = Math.round(quote.price * rfq.qty * 100) / 100;

                          return (
                            <div
                              key={quote.id}
                              className={`flex flex-col justify-between gap-3 rounded-lg border bg-surface p-3.5 ${
                                isAccepted
                                  ? 'border-emerald-700/40 ring-1 ring-emerald-700/15'
                                  : isLowest
                                    ? 'border-primary/40'
                                    : 'border-line'
                              }`}
                            >
                              <div className="space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    {isAccepted ? (
                                      <CheckCircle2
                                        className="h-4 w-4 text-emerald-700"
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                    <span className="text-sm font-semibold text-ink">
                                      {quote.label}
                                    </span>
                                  </div>
                                  <span
                                    className={`inline-flex shrink-0 items-center rounded border px-2 py-0.5 text-[11px] font-medium ${QUOTE_STATUS_STYLES[quote.status]}`}
                                  >
                                    {QUOTE_STATUS_LABELS[quote.status]}
                                  </span>
                                </div>

                                <div className="space-y-0.5">
                                  <p className="text-lg font-semibold tabular-nums text-ink">
                                    ₹{formatCurrencyAmount(quote.price)}
                                    <span className="text-xs font-normal text-muted"> / pc</span>
                                  </p>
                                  <p className="text-xs tabular-nums text-muted">
                                    Est. total: ₹{formatCurrencyAmount(totalAmount)}
                                    {isLowest ? ' · Lowest price' : ''}
                                  </p>
                                </div>

                                <dl className="grid grid-cols-2 gap-2 border-t border-line pt-2 text-xs">
                                  <div>
                                    <dt className="text-muted">Lead time</dt>
                                    <dd className="mt-0.5 font-medium tabular-nums text-ink">
                                      {quote.lead_days !== null
                                        ? `${quote.lead_days} ${quote.lead_days === 1 ? 'day' : 'days'}`
                                        : 'TBD'}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-muted">Quoted</dt>
                                    <dd className="mt-0.5 font-medium tabular-nums text-ink">
                                      {formatRfqTimestamp(quote.created_at)}
                                    </dd>
                                  </div>
                                </dl>
                              </div>

                              {isOpen ? (
                                isConfirming ? (
                                  <div className="space-y-2 rounded-md border border-primary/25 bg-primary/5 p-2.5 text-xs">
                                    <p className="text-ink">
                                      Accept <span className="font-semibold">{quote.label}</span> at{' '}
                                      <span className="font-semibold tabular-nums">
                                        ₹{formatCurrencyAmount(quote.price)} / pc
                                      </span>
                                      ? Other open options will be closed.
                                    </p>
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => {
                                          void handleDecision(rfq, quote, 'accept');
                                        }}
                                        className="flex-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
                                      >
                                        {isBusy ? 'Saving...' : 'Confirm'}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => setConfirmAcceptId(null)}
                                        className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-canvas disabled:opacity-60"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      disabled={busyQuoteId !== null}
                                      onClick={() => setConfirmAcceptId(quote.id)}
                                      className="flex-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      Accept
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyQuoteId !== null}
                                      onClick={() => {
                                        void handleDecision(rfq, quote, 'reject');
                                      }}
                                      className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {isBusy ? '...' : 'Reject'}
                                    </button>
                                  </div>
                                )
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
