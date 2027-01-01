import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ProductImage } from '../../components/ProductImage';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { apiRequestJson, type AdminUserRecord } from '../../lib/catalog';
import {
  RFQ_STATUS_LABELS,
  RFQ_STATUS_STYLES,
  assignRfqVendors,
  formatCurrencyAmount,
  formatRfqTimestamp,
  listAdminRfqs,
  type AdminRfqRecord,
  type RfqStatus,
} from '../../lib/rfqs';

type FilterTab = 'ALL' | 'NEW' | 'SENT_TO_VENDOR' | 'OTHER';

const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'NEW', label: 'New' },
  { key: 'SENT_TO_VENDOR', label: 'Sent to vendor' },
  { key: 'OTHER', label: 'Other statuses' },
];

const OTHER_STATUSES = new Set<RfqStatus>([
  'VENDOR_QUOTED',
  'QUOTE_SENT',
  'ACCEPTED',
  'REJECTED',
]);

export function AdminRfqsPage() {
  const [rfqs, setRfqs] = useState<AdminRfqRecord[]>([]);
  const [vendors, setVendors] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');

  const [selectedByRfq, setSelectedByRfq] = useState<Record<string, string[]>>({});
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [feedbackByRfq, setFeedbackByRfq] = useState<
    Record<string, { kind: 'ok' | 'err'; message: string }>
  >({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rfqList, usersPayload] = await Promise.all([
        listAdminRfqs(),
        apiRequestJson<{ users: AdminUserRecord[] }>('/api/users'),
      ]);
      setRfqs(rfqList);
      const activeVendors = (usersPayload.users ?? []).filter(
        (u) => u.role === 'vendor' && u.active === 1,
      );
      setVendors(activeVendors);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load RFQs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredRfqs = useMemo(() => {
    if (activeTab === 'ALL') return rfqs;
    if (activeTab === 'OTHER') return rfqs.filter((r) => OTHER_STATUSES.has(r.status));
    return rfqs.filter((r) => r.status === activeTab);
  }, [rfqs, activeTab]);

  const toggleVendorSelection = (rfqId: string, vendorId: string) => {
    setSelectedByRfq((prev) => {
      const current = prev[rfqId] ?? [];
      const next = current.includes(vendorId)
        ? current.filter((id) => id !== vendorId)
        : [...current, vendorId];
      return { ...prev, [rfqId]: next };
    });
    setFeedbackByRfq((prev) => {
      if (!prev[rfqId]) return prev;
      const copy = { ...prev };
      delete copy[rfqId];
      return copy;
    });
  };

  const handleAssign = async (rfq: AdminRfqRecord) => {
    const selected = selectedByRfq[rfq.id] ?? [];
    if (selected.length === 0 || assigningId) return;

    setAssigningId(rfq.id);
    setFeedbackByRfq((prev) => {
      const copy = { ...prev };
      delete copy[rfq.id];
      return copy;
    });

    try {
      const updated = await assignRfqVendors(rfq.id, selected);
      setRfqs((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedByRfq((prev) => ({ ...prev, [rfq.id]: [] }));
      setFeedbackByRfq((prev) => ({
        ...prev,
        [rfq.id]: {
          kind: 'ok',
          message: `Assigned ${selected.length} ${selected.length === 1 ? 'vendor' : 'vendors'}.`,
        },
      }));
    } catch (err) {
      setFeedbackByRfq((prev) => ({
        ...prev,
        [rfq.id]: {
          kind: 'err',
          message: err instanceof Error ? err.message : 'Unable to assign vendors.',
        },
      }));
    } finally {
      setAssigningId(null);
    }
  };

  return (
    <section className="space-y-6">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">RFQs</h1>
        <p className="mt-1.5 text-sm leading-6 text-muted">
          Review buyer quote requests and route each RFQ to one or more active vendors.
        </p>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="RFQ status filter">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === tab.key
                ? 'bg-primary text-white'
                : 'border border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading RFQs..." />
      ) : error ? (
        <ErrorState
          title="Could not load RFQs"
          description={error}
          onRetry={() => {
            void loadData();
          }}
        />
      ) : filteredRfqs.length === 0 ? (
        <EmptyState
          title={activeTab === 'ALL' ? 'No RFQs submitted yet' : 'No RFQs in this view'}
          description={
            activeTab === 'ALL'
              ? 'Buyer quote requests submitted from the catalogue will appear here for vendor routing.'
              : 'Try switching to another status filter tab.'
          }
        />
      ) : (
        <ul className="space-y-4">
          {filteredRfqs.map((rfq) => {
            const assignedIds = new Set(rfq.assigned_vendors.map((v) => v.vendor_id));
            const unassignedVendors = vendors.filter((v) => !assignedIds.has(v.id));
            const checkedIds = selectedByRfq[rfq.id] ?? [];
            const feedback = feedbackByRfq[rfq.id];
            const isAssigning = assigningId === rfq.id;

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
                          <p className="text-xs text-muted">
                            Buyer: <span className="font-medium text-ink">{rfq.buyer_name}</span>{' '}
                            <span className="text-muted">(@{rfq.buyer_username})</span>
                          </p>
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

                <div className="space-y-3 border-t border-line bg-canvas/50 px-4 py-3.5 sm:px-5">
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-ink">Assigned vendors</h3>
                    {rfq.assigned_vendors.length === 0 ? (
                      <p className="text-xs text-muted">No vendors assigned yet.</p>
                    ) : (
                      <ul className="flex flex-wrap gap-2">
                        {rfq.assigned_vendors.map((v) => (
                          <li
                            key={v.vendor_id}
                            className="inline-flex items-center gap-1.5 rounded border border-line bg-surface px-2.5 py-1 text-xs text-ink"
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5 text-emerald-700"
                              aria-hidden="true"
                            />
                            <span className="font-medium">{v.vendor_name}</span>
                            <span className="text-muted">(@{v.vendor_username})</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {vendors.length === 0 ? (
                    <p className="text-xs text-muted">
                      No active vendor accounts available to assign.
                    </p>
                  ) : unassignedVendors.length > 0 ? (
                    <div className="space-y-2.5 pt-1">
                      <fieldset className="space-y-2">
                        <legend className="text-xs font-medium text-muted">
                          Select vendors to route this RFQ
                        </legend>
                        <div className="flex flex-wrap gap-2">
                          {unassignedVendors.map((vendor) => {
                            const checked = checkedIds.includes(vendor.id);
                            return (
                              <label
                                key={vendor.id}
                                className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs transition-colors ${
                                  checked
                                    ? 'border-primary bg-primary/5 text-primary'
                                    : 'border-line bg-surface text-ink hover:border-primary/40'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={isAssigning}
                                  onChange={() => toggleVendorSelection(rfq.id, vendor.id)}
                                  className="h-3.5 w-3.5 rounded border-line accent-primary"
                                />
                                <span className="font-medium">{vendor.name}</span>
                                <span className="text-muted">(@{vendor.username})</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={checkedIds.length === 0 || isAssigning}
                          onClick={() => {
                            void handleAssign(rfq);
                          }}
                          className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isAssigning ? 'Assigning...' : 'Assign vendors'}
                        </button>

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
                    </div>
                  ) : feedback ? (
                    <p
                      role={feedback.kind === 'err' ? 'alert' : 'status'}
                      className={`text-xs ${
                        feedback.kind === 'err' ? 'text-red-700' : 'text-emerald-800'
                      }`}
                    >
                      {feedback.message}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
