import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { OrderMilestoneBar } from '../components/OrderMilestoneBar';
import { ProductImage } from '../components/ProductImage';
import { EmptyState, ErrorState, LoadingState } from '../components/States';
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  listBuyerOrders,
  type BuyerOrderRecord,
} from '../lib/orders';
import { formatCurrencyAmount, formatRfqTimestamp } from '../lib/rfqs';

export function BuyerOrdersPage() {
  const [orders, setOrders] = useState<BuyerOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listBuyerOrders();
      setOrders(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">My Orders</h1>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            Follow accepted quotes from confirmation through dispatch.
          </p>
        </div>
        <Link
          to="/rfqs"
          className="inline-flex w-fit rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
        >
          View My RFQs
        </Link>
      </div>

      {loading ? (
        <LoadingState label="Loading your orders..." />
      ) : error ? (
        <ErrorState
          title="Could not load orders"
          description={error}
          onRetry={() => {
            void loadOrders();
          }}
        />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="Accept a quote on My RFQs to confirm your first order and track production milestones here."
          action={
            <Link
              to="/rfqs"
              className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
            >
              Go to My RFQs
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted tabular-nums">
            {orders.length} {orders.length === 1 ? 'order' : 'orders'}
          </p>

          <ul className="space-y-4">
            {orders.map((order) => {
              const totalAmount = Math.round(order.unit_price * order.qty * 100) / 100;

              return (
                <li
                  key={order.id}
                  className="overflow-hidden rounded-lg border border-line bg-surface"
                >
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                      <div className="h-20 w-16 shrink-0 overflow-hidden rounded-md border border-line bg-canvas sm:h-24 sm:w-20">
                        <ProductImage
                          imageKey={order.product_image_key}
                          alt={order.product_name}
                          className="h-full w-full rounded-none border-0"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs text-muted">{order.product_category}</p>
                            <h2 className="text-base font-semibold leading-snug text-ink">
                              {order.product_name}
                            </h2>
                            <p className="text-xs text-muted">{order.product_fabric}</p>
                          </div>

                          <span
                            className={`inline-flex w-fit shrink-0 items-center rounded border px-2.5 py-0.5 text-xs font-medium ${ORDER_STATUS_STYLES[order.status]}`}
                          >
                            {ORDER_STATUS_LABELS[order.status]}
                          </span>
                        </div>

                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3 text-xs sm:grid-cols-4">
                          <div>
                            <dt className="text-muted">Quantity</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {order.qty} pcs
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Unit price</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              ₹{formatCurrencyAmount(order.unit_price)} / pc
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Order total</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              ₹{formatCurrencyAmount(totalAmount)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Lead time</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {order.lead_days !== null
                                ? `${order.lead_days} ${order.lead_days === 1 ? 'day' : 'days'}`
                                : 'TBD'}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 border-t border-line bg-canvas/50 px-4 py-3.5 sm:px-5">
                    <OrderMilestoneBar status={order.status} />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted tabular-nums">
                      <span>
                        Target delivery: {order.target_date ?? 'Flexible'}
                      </span>
                      <span>Updated {formatRfqTimestamp(order.updated_at)}</span>
                    </div>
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
