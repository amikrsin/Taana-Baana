import type { SessionUser } from './auth';
import {
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  PRODUCT_CATEGORIES,
  isValidImageKey,
} from './constants';
import type { Env } from './index';

type JsonFn = (body: unknown, status?: number, extraHeaders?: Record<string, string>) => Response;

const REQUIRED_COLUMNS = ['category', 'name', 'fabric', 'sizes', 'colors', 'moq'] as const;
const ALLOWED_COLUMNS = new Set<string>([
  ...REQUIRED_COLUMNS,
  'vendor_id',
  'vendor_username',
  'image_key',
  'approved',
  'price',
]);

const CATEGORY_LOOKUP = new Map<string, string>(
  PRODUCT_CATEGORIES.map((category) => [category.toLowerCase(), category]),
);

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

interface ImportRowResult {
  row: number;
  ok: boolean;
  id?: string;
  name?: string;
  error?: string;
}

function parseCsvRows(input: string): { rows: string[][]; error: string | null } {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length > 0) {
        return { rows: [], error: 'Malformed CSV: unexpected quote inside an unquoted field.' };
      }
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    return { rows: [], error: 'Malformed CSV: unclosed quoted field.' };
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return { rows, error: null };
}

function parseCsvApproved(raw: string): 0 | 1 | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === '' || normalized === '0' || normalized === 'false' || normalized === 'no') {
    return 0;
  }
  if (normalized === '1' || normalized === 'true' || normalized === 'yes') {
    return 1;
  }
  return null;
}

function validateSafeTextField(
  raw: string,
  label: string,
  maxLen: number,
): { value: string } | { error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: `${label} is required.` };
  }
  if (trimmed.length > maxLen) {
    return { error: `${label} must be ${maxLen} characters or fewer.` };
  }
  if (FORMULA_PREFIX_REGEX.test(trimmed)) {
    return { error: `${label} cannot start with =, +, -, or @.` };
  }
  return { value: trimmed };
}

async function readCsvInput(
  request: Request,
): Promise<{ csvText: string; defaultVendorId: string | null } | { error: string; status: number }> {
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const length = Number(contentLengthHeader);
    if (Number.isFinite(length) && length > MAX_CSV_BYTES + 256 * 1024) {
      return { error: 'CSV file must be 1 MB or smaller.', status: 413 };
    }
  }

  if (contentType.includes('multipart/form-data')) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return { error: 'Invalid upload form data.', status: 400 };
    }
    const fileEntry = formData.get('file');
    if (!fileEntry || typeof fileEntry === 'string') {
      return { error: 'Please attach a CSV file in the "file" field.', status: 400 };
    }
    const file = fileEntry as File;
    if (file.size === 0) {
      return { error: 'CSV file is empty.', status: 400 };
    }
    if (file.size > MAX_CSV_BYTES) {
      return { error: 'CSV file must be 1 MB or smaller.', status: 413 };
    }
    const text = await file.text();
    if (new TextEncoder().encode(text).byteLength > MAX_CSV_BYTES) {
      return { error: 'CSV file must be 1 MB or smaller.', status: 413 };
    }
    const vendorEntry = formData.get('vendor_id');
    const defaultVendorId =
      typeof vendorEntry === 'string' && vendorEntry.trim() ? vendorEntry.trim() : null;
    return { csvText: text, defaultVendorId };
  }

  if (contentType.includes('application/json')) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return { error: 'Invalid JSON request body.', status: 400 };
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return { error: 'Invalid JSON request body.', status: 400 };
    }
    const record = body as Record<string, unknown>;
    if (typeof record.csv !== 'string' || record.csv.trim().length === 0) {
      return { error: 'Request JSON must include a non-empty "csv" string.', status: 400 };
    }
    if (new TextEncoder().encode(record.csv).byteLength > MAX_CSV_BYTES) {
      return { error: 'CSV content must be 1 MB or smaller.', status: 413 };
    }
    const defaultVendorId =
      typeof record.vendor_id === 'string' && record.vendor_id.trim()
        ? record.vendor_id.trim()
        : null;
    return { csvText: record.csv, defaultVendorId };
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_CSV_BYTES) {
    return { error: 'CSV content must be 1 MB or smaller.', status: 413 };
  }
  if (!text.trim()) {
    return { error: 'CSV content is empty.', status: 400 };
  }
  return { csvText: text, defaultVendorId: null };
}

export async function handleImportProducts(
  request: Request,
  env: Env,
  user: SessionUser,
  json: JsonFn,
): Promise<Response> {
  const input = await readCsvInput(request);
  if ('error' in input) {
    return json({ error: input.error }, input.status);
  }

  const parsed = parseCsvRows(input.csvText);
  if (parsed.error) {
    return json({ error: parsed.error }, 400);
  }

  // Filter trailing blank lines while keeping accurate spreadsheet line numbers
  const numberedRows: Array<{ lineNumber: number; cells: string[] }> = [];
  for (let i = 0; i < parsed.rows.length; i++) {
    const cells = parsed.rows[i];
    const isBlank = cells.every((cell) => cell.trim() === '');
    if (!isBlank) {
      numberedRows.push({ lineNumber: i + 1, cells });
    }
  }

  if (numberedRows.length === 0) {
    return json({ error: 'CSV file is empty.' }, 400);
  }

  const headerRow = numberedRows[0].cells.map((cell) => cell.trim().toLowerCase());
  const headerIndex = new Map<string, number>();
  const duplicateHeaders: string[] = [];
  const unknownHeaders: string[] = [];

  for (let i = 0; i < headerRow.length; i++) {
    const col = headerRow[i];
    if (!col) {
      unknownHeaders.push(`(empty column ${i + 1})`);
      continue;
    }
    if (headerIndex.has(col)) {
      duplicateHeaders.push(col);
      continue;
    }
    if (!ALLOWED_COLUMNS.has(col)) {
      unknownHeaders.push(col);
      continue;
    }
    headerIndex.set(col, i);
  }

  if (unknownHeaders.length > 0) {
    return json(
      { error: `Unknown CSV column(s): ${unknownHeaders.join(', ')}` },
      400,
    );
  }

  if (duplicateHeaders.length > 0) {
    return json(
      { error: `Duplicate CSV column(s): ${duplicateHeaders.join(', ')}` },
      400,
    );
  }

  const missingHeaders = REQUIRED_COLUMNS.filter((col) => !headerIndex.has(col));
  if (missingHeaders.length > 0) {
    return json(
      { error: `Missing required CSV column(s): ${missingHeaders.join(', ')}` },
      400,
    );
  }

  const dataRows = numberedRows.slice(1);
  if (dataRows.length === 0) {
    return json({ error: 'CSV must include at least one product row below the header.' }, 400);
  }

  if (dataRows.length > MAX_CSV_ROWS) {
    return json(
      { error: `CSV import is limited to ${MAX_CSV_ROWS} rows per upload (found ${dataRows.length}).` },
      400,
    );
  }

  // Vendors can never assign products to another vendor even via form fallback
  if (user.role === 'vendor' && input.defaultVendorId && input.defaultVendorId !== user.id) {
    return json({ error: 'Vendors cannot assign products to another vendor.' }, 403);
  }

  // Preload vendor lookup table for admin imports
  const vendorIds = new Set<string>();
  const vendorByUsername = new Map<string, string>();
  if (user.role === 'admin') {
    const vendorsRes = await env.DB.prepare(
      `SELECT id, username FROM users WHERE role = 'vendor'`,
    ).all<{ id: string; username: string }>();
    for (const v of vendorsRes.results ?? []) {
      vendorIds.add(v.id);
      vendorByUsername.set(v.username.toLowerCase(), v.id);
    }
  }

  const getCell = (cells: string[], col: string): string => {
    const idx = headerIndex.get(col);
    if (idx === undefined) return '';
    return cells[idx] ?? '';
  };

  const results: ImportRowResult[] = [];
  const validStatements: D1PreparedStatement[] = [];
  const validResultIndices: number[] = [];
  const imageOwnershipCache = new Map<string, { exists: boolean; uploadedBy: string | null }>();

  for (const { lineNumber, cells } of dataRows) {
    if (cells.length > headerRow.length) {
      results.push({
        row: lineNumber,
        ok: false,
        error: `Too many columns (expected ${headerRow.length}, got ${cells.length}).`,
      });
      continue;
    }

    const nameRes = validateSafeTextField(getCell(cells, 'name'), 'name', 160);
    if ('error' in nameRes) {
      results.push({ row: lineNumber, ok: false, error: nameRes.error });
      continue;
    }

    const rawCategory = getCell(cells, 'category').trim();
    const canonicalCategory = CATEGORY_LOOKUP.get(rawCategory.toLowerCase());
    if (!canonicalCategory) {
      results.push({
        row: lineNumber,
        ok: false,
        name: nameRes.value,
        error: `Invalid category "${rawCategory || '(empty)'}".`,
      });
      continue;
    }

    const fabricRes = validateSafeTextField(getCell(cells, 'fabric'), 'fabric', 120);
    if ('error' in fabricRes) {
      results.push({ row: lineNumber, ok: false, name: nameRes.value, error: fabricRes.error });
      continue;
    }

    const sizesRes = validateSafeTextField(getCell(cells, 'sizes'), 'sizes', 120);
    if ('error' in sizesRes) {
      results.push({ row: lineNumber, ok: false, name: nameRes.value, error: sizesRes.error });
      continue;
    }

    const colorsRes = validateSafeTextField(getCell(cells, 'colors'), 'colors', 160);
    if ('error' in colorsRes) {
      results.push({ row: lineNumber, ok: false, name: nameRes.value, error: colorsRes.error });
      continue;
    }

    const rawMoq = getCell(cells, 'moq').trim();
    const moqNum = Number(rawMoq);
    if (!rawMoq || !Number.isInteger(moqNum) || moqNum < 1 || moqNum > 1_000_000) {
      results.push({
        row: lineNumber,
        ok: false,
        name: nameRes.value,
        error: 'moq must be a whole number between 1 and 1000000.',
      });
      continue;
    }

    // Validate optional price column strictly if supplied (never stored in public products table)
    if (headerIndex.has('price')) {
      const rawPrice = getCell(cells, 'price').trim();
      if (rawPrice !== '') {
        const priceNum = Number(rawPrice);
        if (!Number.isFinite(priceNum) || priceNum < 0 || priceNum > 10_000_000) {
          results.push({
            row: lineNumber,
            ok: false,
            name: nameRes.value,
            error: 'price must be a number between 0 and 10000000.',
          });
          continue;
        }
      }
    }

    const rawVendorId = getCell(cells, 'vendor_id').trim();
    const rawVendorUsername = getCell(cells, 'vendor_username').trim();
    let vendorId: string;
    let approved: 0 | 1;

    if (user.role === 'vendor') {
      if (rawVendorId && rawVendorId !== user.id) {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: 'Vendors cannot assign products to another vendor.',
        });
        continue;
      }
      if (rawVendorUsername && rawVendorUsername.toLowerCase() !== user.username.toLowerCase()) {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: 'Vendors cannot assign products to another vendor.',
        });
        continue;
      }
      const rawApproved = getCell(cells, 'approved');
      const parsedApproved = parseCsvApproved(rawApproved);
      if (parsedApproved === null) {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: 'approved must be 0 or 1.',
        });
        continue;
      }
      if (parsedApproved === 1) {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: 'Vendors cannot self-approve products.',
        });
        continue;
      }
      vendorId = user.id;
      approved = 0;
    } else {
      let resolvedVendorId = '';
      if (rawVendorId) {
        if (!vendorIds.has(rawVendorId)) {
          results.push({
            row: lineNumber,
            ok: false,
            name: nameRes.value,
            error: `Vendor id "${rawVendorId}" was not found.`,
          });
          continue;
        }
        resolvedVendorId = rawVendorId;
      } else if (rawVendorUsername) {
        const match = vendorByUsername.get(rawVendorUsername.toLowerCase());
        if (!match) {
          results.push({
            row: lineNumber,
            ok: false,
            name: nameRes.value,
            error: `Vendor username "${rawVendorUsername}" was not found.`,
          });
          continue;
        }
        resolvedVendorId = match;
      } else if (input.defaultVendorId && vendorIds.has(input.defaultVendorId)) {
        resolvedVendorId = input.defaultVendorId;
      } else {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: 'Specify a valid vendor_id or vendor_username.',
        });
        continue;
      }

      const rawApproved = getCell(cells, 'approved');
      const parsedApproved = parseCsvApproved(rawApproved);
      if (parsedApproved === null) {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: 'approved must be 0 or 1.',
        });
        continue;
      }
      vendorId = resolvedVendorId;
      approved = parsedApproved;
    }

    const rawImageKey = getCell(cells, 'image_key').trim();
    let imageKey: string | null = null;
    if (rawImageKey !== '') {
      if (!isValidImageKey(rawImageKey)) {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: `Invalid image_key "${rawImageKey}".`,
        });
        continue;
      }
      let meta = imageOwnershipCache.get(rawImageKey);
      if (!meta) {
        const head = await env.IMAGES.head(rawImageKey);
        meta = {
          exists: Boolean(head),
          uploadedBy: head?.customMetadata?.uploadedBy ?? null,
        };
        imageOwnershipCache.set(rawImageKey, meta);
      }
      if (!meta.exists) {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: `Image "${rawImageKey}" was not found in storage.`,
        });
        continue;
      }
      if (user.role === 'vendor' && meta.uploadedBy !== user.id) {
        results.push({
          row: lineNumber,
          ok: false,
          name: nameRes.value,
          error: 'Cannot attach an image uploaded by another user.',
        });
        continue;
      }
      imageKey = rawImageKey;
    }

    const id = `prod-${crypto.randomUUID()}`;
    validResultIndices.push(results.length);
    results.push({
      row: lineNumber,
      ok: true,
      id,
      name: nameRes.value,
    });
    validStatements.push(
      env.DB.prepare(
        `INSERT INTO products (id, vendor_id, category, name, fabric, sizes, colors, moq, image_key, approved)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id,
        vendorId,
        canonicalCategory,
        nameRes.value,
        fabricRes.value,
        sizesRes.value,
        colorsRes.value,
        moqNum,
        imageKey,
        approved,
      ),
    );
  }

  if (validStatements.length > 0) {
    // D1 batch executes atomically in a single SQLite transaction
    await env.DB.batch(validStatements);
  }

  const imported = validResultIndices.length;
  const failed = results.length - imported;
  const status = imported === 0 ? 400 : 200;

  return json(
    {
      ok: imported > 0,
      total: results.length,
      imported,
      failed,
      price_column_ignored: headerIndex.has('price'),
      results,
    },
    status,
  );
}
