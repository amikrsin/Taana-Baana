import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ProductImage } from '../components/ProductImage';
import { EmptyState, ErrorState, LoadingState } from '../components/States';
import {
  RFQ_STATUS_LABELS,
  RFQ_STATUS_STYLES,
  formatCurrencyAmount,
  formatRfqTimestamp,
  listBuyerRfqs,
  type BuyerRfqRecord,
} from '../lib/rfqs';

export function BuyerRfqsPage() {
  const [rfqs, setRfqs] = useState<BuyerRfqRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">My RFQs</h1>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            Track your submitted quote requests from submission through quotation.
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

          <ul className="space-y-3">
            {rfqs.map((rfq) => (
              <li
                key={rfq.id}
                className="rounded-lg border border-line bg-surface p-4 sm:p-5"
              >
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
                        <dt className="text-muted">Target price</dt>
                        <dd className="mt-0.5 font-medium tabular-nums text-ink">
                          {rfq.target_price !== null
                            ? `₹${formatCurrencyAmount(rfq.target_price)} / pc`
                            : 'Not set'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Delivery timeline</dt>
                        <dd className="mt-0.5 font-medium text-ink">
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
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
