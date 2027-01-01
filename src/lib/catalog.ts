export const PRODUCT_CATEGORIES = [
  'Women - Kurtis',
  'Women - Dresses',
  'Women - Tops',
  'Women - Co-ord Sets',
  'Women - Bottom Wear',
  'Men - Shirts',
  'Men - T-shirts',
  'Men - Trousers',
  'Men - Denim',
  'Kids - Boys',
  'Kids - Girls',
  'Kids - Infant Wear',
  'Winter Wear',
  'Nightwear',
  'Home Furnishing',
] as const;

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export interface AdminUserRecord {
  id: string;
  role: 'admin' | 'buyer' | 'vendor';
  name: string;
  username: string;
  active: number;
  telegram_linked?: number;
}

export interface ProductRecord {
  id: string;
  vendor_id?: string;
  vendor_name?: string | null;
  category: string;
  name: string;
  fabric: string;
  sizes: string;
  colors: string;
  moq: number;
  image_key: string | null;
  approved: number;
}

export function validateImageFile(file: File): string | null {
  if (file.size === 0) {
    return 'Selected file is empty.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image must be 2 MB or smaller.';
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_TYPES)[number])) {
    return 'Only JPEG, PNG, and WebP images are allowed.';
  }
  return null;
}

export function isJsonResponse(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').includes('application/json');
}

export async function apiRequestJson<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      accept: 'application/json',
      ...(options?.headers ?? {}),
    },
  });

  if (!isJsonResponse(response)) {
    throw new Error(
      'Worker API is unavailable in this preview. Run with Wrangler or open the deployed Worker URL.',
    );
  }

  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Request failed (${response.status}).`);
  }
  return data;
}

export async function uploadProductImage(
  file: File,
  productId?: string,
): Promise<{ image_key: string; url: string; content_type: string; size: number }> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const formData = new FormData();
  formData.append('file', file);
  if (productId) {
    formData.append('product_id', productId);
  }

  return apiRequestJson('/api/upload', {
    method: 'POST',
    body: formData,
  });
}

export function getProductImageUrl(imageKey: string | null): string | null {
  if (!imageKey) return null;
  return `/api/images/${encodeURIComponent(imageKey)}`;
}

export const MAX_CSV_BYTES = 1024 * 1024;

export interface CsvImportRowResult {
  row: number;
  ok: boolean;
  id?: string;
  name?: string;
  error?: string;
}

export interface CsvImportResponse {
  ok: boolean;
  total: number;
  imported: number;
  failed: number;
  price_column_ignored?: boolean;
  results: CsvImportRowResult[];
  error?: string;
}

export async function importProductsCsv(
  file: File,
  defaultVendorId?: string,
): Promise<CsvImportResponse> {
  if (file.size === 0) {
    throw new Error('Selected CSV file is empty.');
  }
  if (file.size > MAX_CSV_BYTES) {
    throw new Error('CSV file must be 1 MB or smaller.');
  }

  const formData = new FormData();
  formData.append('file', file);
  if (defaultVendorId) {
    formData.append('vendor_id', defaultVendorId);
  }

  const response = await fetch('/api/products/import', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
    body: formData,
  });

  if (!isJsonResponse(response)) {
    throw new Error(
      'Worker API is unavailable in this preview. Run with Wrangler or open the deployed Worker URL.',
    );
  }

  const data = (await response.json()) as CsvImportResponse;
  // Preserve structured row-level reports returned with HTTP 400
  if (!response.ok && !Array.isArray(data.results)) {
    throw new Error(data.error ?? `Import failed (${response.status}).`);
  }
  return data;
}
