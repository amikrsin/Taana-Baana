import { useCallback, useEffect, useState } from 'react';
import { OrderMilestoneBar } from '../../components/OrderMilestoneBar';
import { ProductImage } from '../../components/ProductImage';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  getNextOrderStatus,
  listVendorOrders,
  updateOrderStatus,
  type VendorOrderRecord,
} from '../../lib/orders';
import { formatCurrencyAmount, formatRfqTimestamp } from '../../lib/rfqs';

export function VendorOrdersPage() {
  const [orders, setOrders] = useState<VendorOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedbackByOrder, setFeedbackByOrder] = useState<
    Record<string, { kind: 'ok' | 'err'; message: string }>
  >({});

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listVendorOrders();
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

  const handleAdvanceStatus = async (order: VendorOrderRecord) => {
    const nextStatus = getNextOrderStatus(order.status);
    if (!nextStatus || updatingId) return;

    setUpdatingId(order.id);
    setFeedbackByOrder((prev) => {
      const copy = { ...prev };
      delete copy[order.id];
      return copy;
    });

    try {
      const updated = await updateOrderStatus<VendorOrderRecord>(order.id, nextStatus);
      setOrders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setFeedbackByOrder((prev) => ({
        ...prev,
        [order.id]: {
          kind: 'ok',
          message: `Status updated to ${ORDER_STATUS_LABELS[updated.status]}.`,
        },
      }));
    } catch (err) {
      setFeedbackByOrder((prev) => ({
        ...prev,
        [order.id]: {
          kind: 'err',
          message: err instanceof Error ? err.message : 'Unable to update order status.',
        },
      }));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <section className="space-y-6">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Vendor Orders
        </h1>
        <p className="mt-1.5 text-sm leading-6 text-muted">
          Update production milestones one step at a time from confirmation through dispatch.
        </p>
      </div>

      {loading ? (
        <LoadingState label="Loading orders..." />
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
          title="No active orders"
          description="Accepted orders assigned to your account will appear here."
        />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted tabular-nums">
            {orders.length} {orders.length === 1 ? 'order' : 'orders'}
          </p>

          <ul className="space-y-4">
            {orders.map((order) => {
              const nextStatus = getNextOrderStatus(order.status);
              const isUpdating = updatingId === order.id;
              const feedback = feedbackByOrder[order.id];
              const totalPayout =
                order.unit_rate !== null
                  ? Math.round(order.unit_rate * order.qty * 100) / 100
                  : null;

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
                            <dt className="text-muted">Your rate</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {order.unit_rate !== null
                                ? `₹${formatCurrencyAmount(order.unit_rate)} / pc`
                                : '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Order value</dt>
                            <dd className="mt-0.5 font-medium tabular-nums text-ink">
                              {totalPayout !== null
                                ? `₹${formatCurrencyAmount(totalPayout)}`
                                : '—'}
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

                  <div className="space-y-3 border-t border-line bg-canvas/50 px-4 py-4 sm:px-5">
                    <OrderMilestoneBar status={order.status} />

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="text-[11px] text-muted tabular-nums">
                        Target delivery: {order.target_date ?? 'Flexible'} · Updated{' '}
                        {formatRfqTimestamp(order.updated_at)}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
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

                        {nextStatus ? (
                          <button
                            type="button"
                            disabled={isUpdating || updatingId !== null}
                            onClick={() => {
                              void handleAdvanceStatus(order);
                            }}
                            className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isUpdating
                              ? 'Updating...'
                              : `Mark as ${ORDER_STATUS_LABELS[nextStatus]}`}
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-emerald-800">
                            Completed
                          </span>
                        )}
                      </div>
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
