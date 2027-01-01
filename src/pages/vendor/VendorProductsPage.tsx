import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, FileSpreadsheet, Pencil, Plus, Upload, X } from 'lucide-react';
import { ProductImage } from '../../components/ProductImage';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  PRODUCT_CATEGORIES,
  apiRequestJson,
  importProductsCsv,
  uploadProductImage,
  validateImageFile,
  type CsvImportResponse,
  type ProductRecord,
} from '../../lib/catalog';

interface VendorProductFormState {
  mode: 'create' | 'edit';
  id?: string;
  category: string;
  name: string;
  fabric: string;
  sizes: string;
  colors: string;
  moq: string;
  image_key: string | null;
}

type ApprovalFilter = 'all' | 'pending' | 'approved';

const SAMPLE_CSV = [
  'category,name,fabric,sizes,colors,moq',
  'Women - Kurtis,Indigo Block Print Kurti,Cotton Slub,"S, M, L, XL","Indigo, Off-White",60',
  'Men - Shirts,Relaxed Linen Blend Shirt,Cotton Linen,"M, L, XL, XXL","Ivory, Sage",50',
].join('\n');

export function VendorProductsPage() {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ApprovalFilter>('all');

  const [form, setForm] = useState<VendorProductFormState | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showImport, setShowImport] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importReport, setImportReport] = useState<CsvImportResponse | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiRequestJson<{ products: ProductRecord[] }>('/api/products');
      setProducts(data.products ?? []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load your products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const openCreate = () => {
    setShowImport(false);
    setFormError(null);
    setUploadError(null);
    setNotice(null);
    setForm({
      mode: 'create',
      category: PRODUCT_CATEGORIES[0],
      name: '',
      fabric: '',
      sizes: 'S, M, L, XL',
      colors: '',
      moq: '50',
      image_key: null,
    });
  };

  const openEdit = (product: ProductRecord) => {
    setShowImport(false);
    setFormError(null);
    setUploadError(null);
    setNotice(null);
    setForm({
      mode: 'edit',
      id: product.id,
      category: product.category,
      name: product.name,
      fabric: product.fabric,
      sizes: product.sizes,
      colors: product.colors,
      moq: String(product.moq),
      image_key: product.image_key,
    });
  };

  const closeForm = () => {
    setForm(null);
    setFormError(null);
    setUploadError(null);
  };

  const toggleImport = () => {
    setForm(null);
    setImportError(null);
    setNotice(null);
    setShowImport((prev) => !prev);
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'taana-baana-sample-products.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !form) return;

    setUploadError(null);
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setUploadError(validationErr);
      return;
    }

    setUploading(true);
    try {
      const uploaded = await uploadProductImage(file, form.id);
      setForm((prev) => (prev ? { ...prev, image_key: uploaded.image_key } : prev));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleCsvChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImportError(null);
    setImportReport(null);
    setNotice(null);

    if (!file.name.toLowerCase().endsWith('.csv') && file.type && !file.type.includes('csv')) {
      setImportError('Please select a .csv file.');
      return;
    }

    setImporting(true);
    try {
      const report = await importProductsCsv(file);
      setImportReport(report);
      if (report.imported > 0) {
        await loadProducts();
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;

    setFormError(null);
    setNotice(null);

    const moqNum = Number(form.moq);
    if (!form.name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    if (!Number.isInteger(moqNum) || moqNum < 1) {
      setFormError('MOQ must be a positive whole number.');
      return;
    }

    setSaving(true);
    try {
      // Never send vendor_id or approved from vendor UI; Worker enforces ownership and pending approval
      const payload = {
        category: form.category,
        name: form.name.trim(),
        fabric: form.fabric.trim(),
        sizes: form.sizes.trim(),
        colors: form.colors.trim(),
        moq: moqNum,
        image_key: form.image_key,
      };

      if (form.mode === 'create') {
        await apiRequestJson('/api/products', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        setNotice(`Submitted "${payload.name}" for admin approval.`);
      } else if (form.id) {
        await apiRequestJson(`/api/products/${encodeURIComponent(form.id)}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        setNotice(`Updated "${payload.name}". It is now pending admin re-approval.`);
      }

      setForm(null);
      await loadProducts();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const visibleProducts = products.filter((item) => {
    if (filter === 'approved') return item.approved === 1;
    if (filter === 'pending') return item.approved !== 1;
    return true;
  });

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">My Products</h1>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            Submit your garment styles for admin approval. Only approved products appear to buyers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleImport}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add product
          </button>
        </div>
      </div>

      {notice ? (
        <div
          role="status"
          className="rounded-md border border-primary/30 bg-surface px-4 py-3 text-sm text-ink"
        >
          {notice}
        </div>
      ) : null}

      {showImport ? (
        <div className="space-y-4 rounded-lg border border-line bg-surface p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-ink">Bulk CSV import</h2>
            <button
              type="button"
              onClick={() => setShowImport(false)}
              aria-label="Close CSV import"
              className="rounded-md p-1.5 text-muted hover:bg-canvas hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="text-sm leading-6 text-muted">
            Upload a CSV (max 1 MB, up to 200 rows) with required columns{' '}
            <span className="font-mono text-xs text-ink">
              category, name, fabric, sizes, colors, moq
            </span>{' '}
            and optional <span className="font-mono text-xs text-ink">image_key</span>. All imported
            products are saved as <span className="font-medium text-ink">Pending approval</span>.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover">
              <Upload className="h-4 w-4" aria-hidden="true" />
              {importing ? 'Importing...' : 'Choose CSV file'}
              <input
                type="file"
                accept=".csv,text/csv"
                disabled={importing}
                onChange={handleCsvChange}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-canvas px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Sample CSV
            </button>
          </div>

          {importError ? (
            <div
              role="alert"
              className="rounded-md border border-accent/40 bg-canvas px-3.5 py-2.5 text-sm text-ink"
            >
              {importError}
            </div>
          ) : null}

          {importReport ? (
            <div className="space-y-3 rounded-md border border-line bg-canvas p-4">
              <p className="text-sm font-medium text-ink tabular-nums">
                Imported {importReport.imported} of {importReport.total} rows
                {importReport.failed > 0 ? ` · ${importReport.failed} failed` : ''}
              </p>
              {importReport.price_column_ignored ? (
                <p className="text-xs text-muted">
                  The optional price column was validated and not stored publicly.
                </p>
              ) : null}
              <div className="max-h-60 divide-y divide-line overflow-y-auto rounded-md border border-line bg-surface">
                {importReport.results.map((entry) => (
                  <div
                    key={`${entry.row}-${entry.name ?? 'row'}`}
                    className="flex flex-col gap-1 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <span className="font-medium tabular-nums text-ink">Row {entry.row}</span>
                      {entry.name ? <span className="text-muted"> · {entry.name}</span> : null}
                    </div>
                    {entry.ok ? (
                      <span className="shrink-0 font-medium text-primary">Imported (Pending)</span>
                    ) : (
                      <span className="text-accent">{entry.error ?? 'Invalid row'}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {form ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-line bg-surface p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-ink">
              {form.mode === 'create' ? 'New product' : `Edit ${form.name}`}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close form"
              className="rounded-md p-1.5 text-muted hover:bg-canvas hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="text-xs leading-5 text-muted">
            {form.mode === 'create'
              ? 'New products are submitted as Pending approval and stay hidden from buyers until approved by an admin.'
              : 'Saving changes returns this product to Pending approval until an admin reviews it.'}
          </p>

          {formError ? (
            <div
              role="alert"
              className="rounded-md border border-accent/40 bg-canvas px-3.5 py-2.5 text-sm text-ink"
            >
              {formError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="v-prod-name" className="block text-sm font-medium text-ink">
                Product name
              </label>
              <input
                id="v-prod-name"
                type="text"
                required
                maxLength={160}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="v-prod-category" className="block text-sm font-medium text-ink">
                Category
              </label>
              <select
                id="v-prod-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              >
                {PRODUCT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="v-prod-fabric" className="block text-sm font-medium text-ink">
                Fabric
              </label>
              <input
                id="v-prod-fabric"
                type="text"
                required
                maxLength={120}
                placeholder="e.g. Cotton Slub"
                value={form.fabric}
                onChange={(e) => setForm({ ...form, fabric: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="v-prod-sizes" className="block text-sm font-medium text-ink">
                Sizes
              </label>
              <input
                id="v-prod-sizes"
                type="text"
                required
                maxLength={120}
                placeholder="S, M, L, XL"
                value={form.sizes}
                onChange={(e) => setForm({ ...form, sizes: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="v-prod-colors" className="block text-sm font-medium text-ink">
                Colors
              </label>
              <input
                id="v-prod-colors"
                type="text"
                required
                maxLength={160}
                placeholder="Indigo, Off-White"
                value={form.colors}
                onChange={(e) => setForm({ ...form, colors: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="v-prod-moq" className="block text-sm font-medium text-ink">
                MOQ (pieces)
              </label>
              <input
                id="v-prod-moq"
                type="number"
                required
                min={1}
                max={1000000}
                value={form.moq}
                onChange={(e) => setForm({ ...form, moq: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink tabular-nums focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-line bg-canvas p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <ProductImage
                imageKey={form.image_key}
                alt={form.name || 'Product preview'}
                className="h-20 w-20"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-sm font-medium text-ink">Product image</p>
                <p className="text-xs text-muted">
                  JPEG, PNG, or WebP · Max {MAX_IMAGE_BYTES / (1024 * 1024)} MB
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-primary/40">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    {uploading ? 'Uploading...' : form.image_key ? 'Replace image' : 'Upload image'}
                    <input
                      type="file"
                      accept={ALLOWED_IMAGE_TYPES.join(',')}
                      disabled={uploading}
                      onChange={handleImageChange}
                      className="sr-only"
                    />
                  </label>
                  {form.image_key ? (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, image_key: null })}
                      className="rounded-md px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                {uploadError ? (
                  <p role="alert" className="text-xs font-medium text-accent">
                    {uploadError}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="submit"
              disabled={saving || uploading}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              {saving ? 'Saving...' : form.mode === 'create' ? 'Submit product' : 'Save changes'}
            </button>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-md border border-line bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <div className="flex w-fit flex-wrap items-center gap-1 rounded-lg border border-line bg-surface p-1">
        {(
          [
            { key: 'all', label: `All (${products.length})` },
            {
              key: 'pending',
              label: `Pending (${products.filter((p) => p.approved !== 1).length})`,
            },
            {
              key: 'approved',
              label: `Approved (${products.filter((p) => p.approved === 1).length})`,
            },
          ] as Array<{ key: ApprovalFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
              filter === tab.key ? 'bg-primary text-white' : 'text-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading your products..." />
      ) : loadError ? (
        <ErrorState
          title="Could not load products"
          description={loadError}
          onRetry={() => {
            void loadProducts();
          }}
        />
      ) : visibleProducts.length === 0 ? (
        <EmptyState
          title="No products in this view"
          description="Add a garment style or import a CSV to submit products for admin approval."
        />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {visibleProducts.map((product) => (
            <div
              key={product.id}
              className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3.5">
                <ProductImage imageKey={product.image_key} alt={product.name} className="h-16 w-16" />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-ink">{product.name}</h3>
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${
                        product.approved === 1
                          ? 'bg-primary/10 text-primary'
                          : 'bg-accent/15 text-accent'
                      }`}
                    >
                      {product.approved === 1 ? 'Approved' : 'Pending approval'}
                    </span>
                  </div>
                  <p className="text-xs text-muted">
                    {product.category} · {product.fabric} · MOQ{' '}
                    <span className="tabular-nums">{product.moq}</span> · Sample Product
                  </p>
                  <p className="text-xs text-muted">
                    Sizes: {product.sizes} · Colors: {product.colors}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openEdit(product)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-md border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-primary/40 sm:self-center"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
