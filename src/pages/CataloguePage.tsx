import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ProductImage } from '../components/ProductImage';
import { EmptyState, ErrorState, LoadingState } from '../components/States';
import { PRODUCT_CATEGORIES, isJsonResponse, type ProductRecord } from '../lib/catalog';
import { createRfq } from '../lib/rfqs';

interface CatalogueProduct {
  id: string;
  category: string;
  name: string;
  fabric: string;
  sizes: string;
  colors: string;
  moq: number;
  image_key: string | null;
  approved: number;
}

function getTomorrowIsoDate(): string {
  const next = new Date();
  next.setDate(next.getDate() + 1);
  const year = next.getFullYear();
  const month = String(next.getMonth() + 1).padStart(2, '0');
  const day = String(next.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toCatalogueProduct(record: ProductRecord): CatalogueProduct {
  return {
    id: record.id,
    category: record.category,
    name: record.name,
    fabric: record.fabric,
    sizes: record.sizes,
    colors: record.colors,
    moq: record.moq,
    image_key: record.image_key,
    approved: record.approved,
  };
}

export function CataloguePage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<CatalogueProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');

  const [activeProduct, setActiveProduct] = useState<CatalogueProduct | null>(null);
  const [rfqOpen, setRfqOpen] = useState(false);
  const [rfqQty, setRfqQty] = useState('');
  const [rfqTargetPrice, setRfqTargetPrice] = useState('');
  const [rfqSizes, setRfqSizes] = useState('');
  const [rfqColors, setRfqColors] = useState('');
  const [rfqTargetDate, setRfqTargetDate] = useState('');
  const [rfqNotes, setRfqNotes] = useState('');
  const [rfqSubmitting, setRfqSubmitting] = useState(false);
  const [rfqError, setRfqError] = useState<string | null>(null);
  const [rfqSuccessId, setRfqSuccessId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchProducts = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ view: 'catalogue' });
        if (selectedCategory) params.set('category', selectedCategory);
        if (debouncedQuery) params.set('q', debouncedQuery);

        const response = await fetch(`/api/products?${params.toString()}`, {
          method: 'GET',
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
          signal,
        });

        if (!isJsonResponse(response)) {
          throw new Error(
            'Worker API is unavailable in this preview. Run with Wrangler or open the deployed Worker URL.',
          );
        }

        const data = (await response.json()) as { products?: ProductRecord[]; error?: string };
        if (!response.ok) {
          throw new Error(data.error ?? `Unable to load catalogue (${response.status}).`);
        }

        const approvedOnly = (data.products ?? [])
          .filter((item) => item.approved === 1)
          .map(toCatalogueProduct);
        setProducts(approvedOnly);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load catalogue.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [selectedCategory, debouncedQuery],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchProducts(controller.signal);
    return () => controller.abort();
  }, [fetchProducts]);

  const resetRfqForm = () => {
    setRfqOpen(false);
    setRfqQty('');
    setRfqTargetPrice('');
    setRfqSizes('');
    setRfqColors('');
    setRfqTargetDate('');
    setRfqNotes('');
    setRfqSubmitting(false);
    setRfqError(null);
    setRfqSuccessId(null);
  };

  useEffect(() => {
    if (!activeProduct) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveProduct(null);
        resetRfqForm();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeProduct]);

  const hasActiveFilters = Boolean(selectedCategory || searchInput.trim());

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setSelectedCategory('');
  };

  const openProduct = (product: CatalogueProduct) => {
    resetRfqForm();
    setRfqQty(String(product.moq));
    setRfqSizes(product.sizes);
    setRfqColors(product.colors);
    setActiveProduct(product);
  };

  const closeProduct = () => {
    setActiveProduct(null);
    resetRfqForm();
  };

  const handleRfqSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeProduct || rfqSubmitting) return;

    const qtyNum = Number(rfqQty);
    if (!Number.isInteger(qtyNum) || qtyNum < 1) {
      setRfqError('Enter a valid whole number quantity.');
      return;
    }
    if (qtyNum < activeProduct.moq) {
      setRfqError(`Quantity must be at least the MOQ of ${activeProduct.moq} pcs.`);
      return;
    }

    let parsedTargetPrice: number | null = null;
    if (rfqTargetPrice.trim() !== '') {
      const priceNum = Number(rfqTargetPrice.trim());
      if (!Number.isFinite(priceNum) || priceNum < 0) {
        setRfqError('Enter a valid non-negative target budget, or leave it blank.');
        return;
      }
      parsedTargetPrice = priceNum;
    }

    const trimmedDate = rfqTargetDate.trim();
    if (trimmedDate !== '') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) || trimmedDate < getTomorrowIsoDate()) {
        setRfqError('Choose a valid future delivery date, or leave it blank.');
        return;
      }
    }

    setRfqSubmitting(true);
    setRfqError(null);
    try {
      const created = await createRfq({
        product_id: activeProduct.id,
        qty: qtyNum,
        target_price: parsedTargetPrice,
        sizes: rfqSizes.trim() || undefined,
        colors: rfqColors.trim() || undefined,
        target_date: trimmedDate || undefined,
        notes: rfqNotes.trim() || undefined,
      });
      setRfqSuccessId(created.id);
      setRfqOpen(false);
    } catch (err) {
      setRfqError(err instanceof Error ? err.message : 'Could not submit quote request.');
    } finally {
      setRfqSubmitting(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Catalogue</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">
          Approved garment styles available for wholesale quotation. Select any item to view details
          or request a quote.
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by product name or fabric"
              aria-label="Search catalogue"
              className="w-full rounded-md border border-line bg-surface py-2.5 pr-9 pl-9 text-sm text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="sm:w-56">
            <label htmlFor="catalogue-category" className="sr-only">
              Category filter
            </label>
            <select
              id="catalogue-category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
            >
              <option value="">All categories</option>
              {PRODUCT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          aria-label="Category filter shortcuts"
          className="flex gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            onClick={() => setSelectedCategory('')}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedCategory === ''
                ? 'bg-primary text-white'
                : 'border border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            All
          </button>
          {PRODUCT_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                selectedCategory === category
                  ? 'bg-primary text-white'
                  : 'border border-line bg-surface text-muted hover:text-ink'
              }`}
            >
              {category}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading catalogue..." />
      ) : error ? (
        <ErrorState
          title="Could not load catalogue"
          description={error}
          onRetry={() => {
            void fetchProducts();
          }}
        />
      ) : products.length === 0 ? (
        <EmptyState
          title={hasActiveFilters ? 'No matching products' : 'No approved products yet'}
          description={
            hasActiveFilters
              ? 'Try another search term or clear your category filter.'
              : 'Approved sample styles will appear here once an admin approves them.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-md border border-line bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
              >
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted tabular-nums">
            Showing {products.length} {products.length === 1 ? 'style' : 'styles'}
            {selectedCategory ? ` in ${selectedCategory}` : ''}
          </p>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {products.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => openProduct(product)}
                className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface text-left transition-colors hover:border-primary/40 focus-visible:border-primary"
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden bg-canvas">
                  <ProductImage
                    imageKey={product.image_key}
                    alt={product.name}
                    className="h-full w-full rounded-none border-0"
                  />
                  <span className="absolute top-2 left-2 rounded bg-surface/95 px-2 py-0.5 text-[11px] font-medium text-primary">
                    Sample Product
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
                  <div className="space-y-1">
                    <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-ink group-hover:text-primary">
                      {product.name}
                    </h2>
                    <p className="truncate text-xs text-muted">{product.fabric}</p>
                  </div>
                  <p className="text-xs font-medium text-ink tabular-nums">
                    MOQ {product.moq} pcs
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeProduct ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          className="fixed inset-0 z-40 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4"
          onClick={closeProduct}
        >
          <div
            className="max-h-[90vh] w-full overflow-y-auto rounded-t-xl border border-line bg-surface sm:max-w-2xl sm:rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-4 py-3 sm:px-6">
              <span className="text-xs font-medium text-primary">Sample Product</span>
              <button
                type="button"
                onClick={closeProduct}
                aria-label="Close product details"
                className="rounded-md p-1.5 text-muted hover:bg-canvas hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 p-4 sm:grid-cols-2 sm:p-6">
              <div className="aspect-[4/5] w-full overflow-hidden rounded-lg border border-line bg-canvas">
                <ProductImage
                  imageKey={activeProduct.image_key}
                  alt={activeProduct.name}
                  className="h-full w-full rounded-none border-0"
                />
              </div>

              <div className="flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="space-y-1">
                    <p className="text-xs text-muted">{activeProduct.category}</p>
                    <h2
                      id="product-modal-title"
                      className="text-xl font-semibold tracking-tight text-ink"
                    >
                      {activeProduct.name}
                    </h2>
                  </div>

                  <dl className="divide-y divide-line border-y border-line text-sm">
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-muted">Fabric</dt>
                      <dd className="text-right font-medium text-ink">{activeProduct.fabric}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-muted">Sizes</dt>
                      <dd className="text-right font-medium text-ink">{activeProduct.sizes}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-muted">Colors</dt>
                      <dd className="text-right font-medium text-ink">{activeProduct.colors}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-muted">MOQ</dt>
                      <dd className="text-right font-medium tabular-nums text-ink">
                        {activeProduct.moq} pcs
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-3">
                  {!user ? (
                    <div className="space-y-2">
                      <Link
                        to="/login"
                        className="block w-full rounded-md bg-primary px-4 py-2.5 text-center text-sm font-medium text-white transition-colors hover:bg-primary-hover"
                      >
                        Request Quote
                      </Link>
                      <p className="text-center text-xs text-muted">
                        Sign in with your buyer account to submit a quote request.
                      </p>
                    </div>
                  ) : user.role !== 'buyer' ? (
                    <p
                      role="status"
                      className="rounded-md border border-line bg-canvas px-3 py-2.5 text-xs leading-5 text-muted"
                    >
                      Switch to a buyer account to submit an RFQ for this style.
                    </p>
                  ) : rfqSuccessId ? (
                    <div
                      role="status"
                      className="space-y-3 rounded-lg border border-emerald-700/25 bg-emerald-50 p-3.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5 text-xs">
                          <p className="font-semibold text-emerald-900">Quote request submitted</p>
                          <p className="text-emerald-800">
                            Our team has received your request and will share a quote once ready.
                          </p>
                        </div>
                      </div>
                      <Link
                        to="/rfqs"
                        onClick={closeProduct}
                        className="block w-full rounded-md bg-primary px-4 py-2 text-center text-xs font-medium text-white transition-colors hover:bg-primary-hover"
                      >
                        View My RFQs
                      </Link>
                    </div>
                  ) : !rfqOpen ? (
                    <button
                      type="button"
                      onClick={() => setRfqOpen(true)}
                      className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
                    >
                      Request Quote
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            {user?.role === 'buyer' && rfqOpen && !rfqSuccessId ? (
              <form
                onSubmit={(e) => {
                  void handleRfqSubmit(e);
                }}
                className="space-y-4 border-t border-line bg-canvas/50 p-4 sm:p-6"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-ink">Request quote details</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setRfqOpen(false);
                      setRfqError(null);
                    }}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>

                {rfqError ? (
                  <p
                    role="alert"
                    className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    {rfqError}
                  </p>
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rfq-qty" className="block text-xs font-medium text-ink">
                      Quantity (pcs) <span className="text-accent">*</span>
                    </label>
                    <input
                      id="rfq-qty"
                      type="number"
                      min={activeProduct.moq}
                      step={1}
                      required
                      value={rfqQty}
                      onChange={(e) => setRfqQty(e.target.value)}
                      className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm tabular-nums text-ink focus:border-primary focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-muted tabular-nums">
                      Minimum MOQ: {activeProduct.moq} pcs
                    </p>
                  </div>

                  <div>
                    <label htmlFor="rfq-target-price" className="block text-xs font-medium text-ink">
                      Target budget per piece (optional)
                    </label>
                    <input
                      id="rfq-target-price"
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="e.g. 420"
                      value={rfqTargetPrice}
                      onChange={(e) => setRfqTargetPrice(e.target.value)}
                      className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm tabular-nums text-ink placeholder:text-muted/60 focus:border-primary focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-muted">
                      Your expected budget, not a vendor-listed base price.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="rfq-sizes" className="block text-xs font-medium text-ink">
                      Sizes (optional)
                    </label>
                    <input
                      id="rfq-sizes"
                      type="text"
                      maxLength={200}
                      placeholder="S, M, L, XL"
                      value={rfqSizes}
                      onChange={(e) => setRfqSizes(e.target.value)}
                      className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="rfq-colors" className="block text-xs font-medium text-ink">
                      Colors (optional)
                    </label>
                    <input
                      id="rfq-colors"
                      type="text"
                      maxLength={200}
                      placeholder="Indigo, Ivory"
                      value={rfqColors}
                      onChange={(e) => setRfqColors(e.target.value)}
                      className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="rfq-target-date" className="block text-xs font-medium text-ink">
                      Delivery timeline (optional)
                    </label>
                    <input
                      id="rfq-target-date"
                      type="date"
                      min={getTomorrowIsoDate()}
                      value={rfqTargetDate}
                      onChange={(e) => setRfqTargetDate(e.target.value)}
                      className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm tabular-nums text-ink focus:border-primary focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-muted">
                      Select a future target delivery date.
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="rfq-notes" className="block text-xs font-medium text-ink">
                      Additional notes (optional)
                    </label>
                    <textarea
                      id="rfq-notes"
                      rows={3}
                      maxLength={1000}
                      placeholder="Packaging, fabric finish, or sizing ratio requirements"
                      value={rfqNotes}
                      onChange={(e) => setRfqNotes(e.target.value)}
                      className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setRfqOpen(false);
                      setRfqError(null);
                    }}
                    className="rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-canvas"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={rfqSubmitting}
                    className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {rfqSubmitting ? 'Submitting...' : 'Submit RFQ'}
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
