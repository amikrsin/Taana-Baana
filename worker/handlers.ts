import { hashPassword, type SessionUser, type UserRole } from './auth';
import {
  ALLOWED_IMAGE_MIME_TO_EXT,
  MAX_IMAGE_BYTES,
  PRODUCT_CATEGORIES,
  detectImageMimeFromBytes,
  getMimeFromImageKey,
  isValidImageKey,
} from './constants';
import type { Env } from './index';

type JsonFn = (body: unknown, status?: number, extraHeaders?: Record<string, string>) => Response;

const VALID_ROLES = new Set<UserRole>(['admin', 'buyer', 'vendor']);
const VALID_CATEGORIES = new Set<string>(PRODUCT_CATEGORIES);
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,64}$/;

function parseApprovedValue(value: unknown): 0 | 1 | null {
  if (value === true || value === 1 || value === '1') return 1;
  if (value === false || value === 0 || value === '0') return 0;
  return null;
}

function parseActiveValue(value: unknown): 0 | 1 | null {
  return parseApprovedValue(value);
}

async function parseJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return null;
  }
  return body as Record<string, unknown>;
}

function sanitizeText(value: unknown, minLen: number, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) return null;
  return trimmed;
}

function parsePositiveInt(value: unknown, max: number): number | null {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isInteger(num) || num < 1 || num > max) {
    return null;
  }
  return num;
}

export async function handleListUsers(env: Env, json: JsonFn): Promise<Response> {
  const result = await env.DB.prepare(
    `SELECT id, role, name, username, active,
            CASE WHEN telegram_id IS NOT NULL THEN 1 ELSE 0 END AS telegram_linked
     FROM users
     ORDER BY role, username`,
  ).all<{
    id: string;
    role: UserRole;
    name: string;
    username: string;
    active: number;
    telegram_linked: number;
  }>();

  return json({ users: result.results ?? [] });
}

export async function handleCreateUser(request: Request, env: Env, json: JsonFn): Promise<Response> {
  const body = await parseJsonObject(request);
  if (!body) {
    return json({ error: 'Invalid request body' }, 400);
  }

  const name = sanitizeText(body.name, 1, 120);
  const username = sanitizeText(body.username, 3, 64);
  const role = typeof body.role === 'string' ? (body.role as UserRole) : null;
  const password = typeof body.password === 'string' ? body.password : '';
  const active = body.active === undefined ? 1 : parseActiveValue(body.active);

  if (!name) {
    return json({ error: 'Name is required (max 120 characters).' }, 400);
  }
  if (!username || !USERNAME_REGEX.test(username)) {
    return json(
      { error: 'Username must be 3-64 characters using letters, numbers, dot, dash, or underscore.' },
      400,
    );
  }
  if (!role || !VALID_ROLES.has(role)) {
    return json({ error: 'Role must be admin, buyer, or vendor.' }, 400);
  }
  if (password.length < 8 || password.length > 256) {
    return json({ error: 'Password must be between 8 and 256 characters.' }, 400);
  }
  if (active === null) {
    return json({ error: 'Active flag must be 0 or 1.' }, 400);
  }

  const id = `user-${crypto.randomUUID()}`;
  const { hashHex, saltHex } = await hashPassword(password);

  try {
    await env.DB.prepare(
      `INSERT INTO users (id, role, name, username, password_hash, salt, active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, role, name, username, hashHex, saltHex, active)
      .run();
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE constraint')) {
      return json({ error: 'Username already exists.' }, 409);
    }
    throw err;
  }

  return json(
    {
      user: {
        id,
        role,
        name,
        username,
        active,
        telegram_linked: 0,
      },
    },
    201,
  );
}

export async function handleUpdateUser(
  request: Request,
  env: Env,
  admin: SessionUser,
  routeUserId: string | null,
  json: JsonFn,
): Promise<Response> {
  const body = await parseJsonObject(request);
  if (!body) {
    return json({ error: 'Invalid request body' }, 400);
  }

  const userId = routeUserId ?? sanitizeText(body.id, 1, 128);
  if (!userId) {
    return json({ error: 'User id is required.' }, 400);
  }

  const existing = await env.DB.prepare(
    `SELECT id, role, name, username, active,
            CASE WHEN telegram_id IS NOT NULL THEN 1 ELSE 0 END AS telegram_linked
     FROM users
     WHERE id = ?
     LIMIT 1`,
  )
    .bind(userId)
    .first<{
      id: string;
      role: UserRole;
      name: string;
      username: string;
      active: number;
      telegram_linked: number;
    }>();

  if (!existing) {
    return json({ error: 'User not found.' }, 404);
  }

  const name = body.name === undefined ? existing.name : sanitizeText(body.name, 1, 120);
  const role =
    body.role === undefined
      ? existing.role
      : typeof body.role === 'string' && VALID_ROLES.has(body.role as UserRole)
        ? (body.role as UserRole)
        : null;
  const active =
    body.active === undefined ? (existing.active as 0 | 1) : parseActiveValue(body.active);

  if (!name) {
    return json({ error: 'Name must be 1-120 characters.' }, 400);
  }
  if (!role) {
    return json({ error: 'Role must be admin, buyer, or vendor.' }, 400);
  }
  if (active === null) {
    return json({ error: 'Active flag must be 0 or 1.' }, 400);
  }

  if (existing.id === admin.id && (role !== 'admin' || active !== 1)) {
    return json({ error: 'You cannot deactivate or demote your own admin account.' }, 400);
  }

  let newPasswordHash: string | null = null;
  let newSalt: string | null = null;
  if (body.password !== undefined && body.password !== '') {
    if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 256) {
      return json({ error: 'Password must be between 8 and 256 characters.' }, 400);
    }
    const hashed = await hashPassword(body.password);
    newPasswordHash = hashed.hashHex;
    newSalt = hashed.saltHex;
  }

  const statements: D1PreparedStatement[] = [];
  if (newPasswordHash && newSalt) {
    statements.push(
      env.DB.prepare(
        `UPDATE users
         SET role = ?, name = ?, active = ?, password_hash = ?, salt = ?
         WHERE id = ?`,
      ).bind(role, name, active, newPasswordHash, newSalt, userId),
    );
    // Revoke existing sessions whenever password changes
    statements.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId));
  } else {
    statements.push(
      env.DB.prepare(
        `UPDATE users
         SET role = ?, name = ?, active = ?
         WHERE id = ?`,
      ).bind(role, name, active, userId),
    );
    if (active === 0) {
      statements.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId));
    }
  }

  await env.DB.batch(statements);

  return json({
    user: {
      id: existing.id,
      role,
      name,
      username: existing.username,
      active,
      telegram_linked: existing.telegram_linked,
    },
  });
}

async function verifyUploadedImageOwnership(
  env: Env,
  imageKey: string,
  user: SessionUser,
  existingImageKey: string | null,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!isValidImageKey(imageKey)) {
    return { ok: false, status: 400, error: 'Invalid image key.' };
  }
  const head = await env.IMAGES.head(imageKey);
  if (!head) {
    return { ok: false, status: 400, error: 'Uploaded image was not found in storage.' };
  }
  if (user.role === 'vendor' && imageKey !== existingImageKey) {
    if (head.customMetadata?.uploadedBy !== user.id) {
      return { ok: false, status: 403, error: 'You cannot attach another user\'s uploaded image.' };
    }
  }
  return { ok: true };
}

export async function handleListProducts(
  env: Env,
  user: SessionUser | null,
  url: URL,
  json: JsonFn,
): Promise<Response> {
  const category = url.searchParams.get('category')?.trim() || '';
  const query = url.searchParams.get('q')?.trim() || '';
  const approvedParam = url.searchParams.get('approved')?.trim() || '';
  const isCatalogueView = url.searchParams.get('view') === 'catalogue';
  const usePublicProjection = !user || user.role === 'buyer' || isCatalogueView;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (usePublicProjection) {
    // RULES.md #8: public and buyer catalogue only ever show approved products
    conditions.push('p.approved = 1');
  } else if (user.role === 'vendor') {
    // RULES.md #4: vendors only read their own products
    conditions.push('p.vendor_id = ?');
    params.push(user.id);
  } else if (approvedParam === '0' || approvedParam === '1') {
    conditions.push('p.approved = ?');
    params.push(Number(approvedParam));
  }

  if (category) {
    conditions.push('p.category = ?');
    params.push(category);
  }

  if (query) {
    const pattern = `%${query.slice(0, 100)}%`;
    conditions.push('(p.name LIKE ? OR p.fabric LIKE ? OR p.category LIKE ?)');
    params.push(pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  if (usePublicProjection) {
    // RULES.md #2: never include vendor_id, vendor name, or vendor contact for buyers/public
    const sql = `
      SELECT p.id, p.category, p.name, p.fabric, p.sizes, p.colors, p.moq, p.image_key, p.approved
      FROM products p
      ${whereClause}
      ORDER BY p.name ASC
    `;
    const result = await env.DB.prepare(sql).bind(...params).all();
    return json({ products: result.results ?? [] });
  }

  if (user.role === 'vendor') {
    const sql = `
      SELECT p.id, p.vendor_id, p.category, p.name, p.fabric, p.sizes, p.colors, p.moq, p.image_key, p.approved
      FROM products p
      ${whereClause}
      ORDER BY p.name ASC
    `;
    const result = await env.DB.prepare(sql).bind(...params).all();
    return json({ products: result.results ?? [] });
  }

  const sql = `
    SELECT p.id, p.vendor_id, u.name AS vendor_name, p.category, p.name, p.fabric, p.sizes, p.colors, p.moq, p.image_key, p.approved
    FROM products p
    LEFT JOIN users u ON u.id = p.vendor_id
    ${whereClause}
    ORDER BY p.approved ASC, p.name ASC
  `;
  const result = await env.DB.prepare(sql).bind(...params).all();
  return json({ products: result.results ?? [] });
}

export async function handleGetProduct(
  env: Env,
  user: SessionUser | null,
  productId: string,
  json: JsonFn,
  url?: URL,
): Promise<Response> {
  const isCatalogueView = url?.searchParams.get('view') === 'catalogue';
  if (!user || user.role === 'buyer' || isCatalogueView) {
    const row = await env.DB.prepare(
      `SELECT id, category, name, fabric, sizes, colors, moq, image_key, approved
       FROM products
       WHERE id = ? AND approved = 1
       LIMIT 1`,
    )
      .bind(productId)
      .first();
    if (!row) return json({ error: 'Product not found.' }, 404);
    return json({ product: row });
  }

  if (user.role === 'vendor') {
    const row = await env.DB.prepare(
      `SELECT id, vendor_id, category, name, fabric, sizes, colors, moq, image_key, approved
       FROM products
       WHERE id = ? AND vendor_id = ?
       LIMIT 1`,
    )
      .bind(productId, user.id)
      .first();
    if (!row) return json({ error: 'Product not found.' }, 404);
    return json({ product: row });
  }

  const row = await env.DB.prepare(
    `SELECT p.id, p.vendor_id, u.name AS vendor_name, p.category, p.name, p.fabric, p.sizes, p.colors, p.moq, p.image_key, p.approved
     FROM products p
     LEFT JOIN users u ON u.id = p.vendor_id
     WHERE p.id = ?
     LIMIT 1`,
  )
    .bind(productId)
    .first();
  if (!row) return json({ error: 'Product not found.' }, 404);
  return json({ product: row });
}

export async function handleCreateProduct(
  request: Request,
  env: Env,
  user: SessionUser,
  json: JsonFn,
): Promise<Response> {
  const body = await parseJsonObject(request);
  if (!body) {
    return json({ error: 'Invalid request body' }, 400);
  }

  const name = sanitizeText(body.name, 1, 160);
  const category = sanitizeText(body.category, 1, 80);
  const fabric = sanitizeText(body.fabric, 1, 120);
  const sizes = sanitizeText(body.sizes, 1, 120);
  const colors = sanitizeText(body.colors, 1, 160);
  const moq = parsePositiveInt(body.moq, 1_000_000);
  const rawImageKey = body.image_key;
  const imageKey =
    rawImageKey === undefined || rawImageKey === null || rawImageKey === ''
      ? null
      : typeof rawImageKey === 'string'
        ? rawImageKey.trim()
        : null;

  if (!name) return json({ error: 'Product name is required (max 160 characters).' }, 400);
  if (!category || !VALID_CATEGORIES.has(category)) {
    return json({ error: 'Please select a valid product category.' }, 400);
  }
  if (!fabric) return json({ error: 'Fabric is required (max 120 characters).' }, 400);
  if (!sizes) return json({ error: 'Sizes are required (max 120 characters).' }, 400);
  if (!colors) return json({ error: 'Colors are required (max 160 characters).' }, 400);
  if (!moq) return json({ error: 'MOQ must be a positive whole number.' }, 400);

  if (imageKey !== null) {
    const check = await verifyUploadedImageOwnership(env, imageKey, user, null);
    if (!check.ok) {
      return json({ error: check.error }, check.status);
    }
  }

  let vendorId: string;
  let approved: 0 | 1;

  if (user.role === 'vendor') {
    if (body.vendor_id !== undefined && body.vendor_id !== '' && body.vendor_id !== user.id) {
      return json({ error: 'Vendors cannot assign products to another vendor.' }, 403);
    }
    if (body.approved !== undefined && parseApprovedValue(body.approved) === 1) {
      return json({ error: 'Vendors cannot approve their own products.' }, 403);
    }
    vendorId = user.id;
    approved = 0;
  } else {
    const requestedVendorId = sanitizeText(body.vendor_id, 1, 128);
    if (!requestedVendorId) {
      return json({ error: 'Please assign a vendor.' }, 400);
    }
    const vendorRow = await env.DB.prepare(
      `SELECT id FROM users WHERE id = ? AND role = 'vendor' LIMIT 1`,
    )
      .bind(requestedVendorId)
      .first<{ id: string }>();
    if (!vendorRow) {
      return json({ error: 'Selected vendor does not exist.' }, 400);
    }
    vendorId = vendorRow.id;
    const parsedApproved = body.approved === undefined ? 0 : parseApprovedValue(body.approved);
    if (parsedApproved === null) {
      return json({ error: 'Approved must be 0 or 1.' }, 400);
    }
    approved = parsedApproved;
  }

  const id = `prod-${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO products (id, vendor_id, category, name, fabric, sizes, colors, moq, image_key, approved)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, vendorId, category, name, fabric, sizes, colors, moq, imageKey, approved)
    .run();

  return handleGetProduct(env, user, id, (payload) => json(payload, 201));
}

export async function handleUpdateProduct(
  request: Request,
  env: Env,
  user: SessionUser,
  routeProductId: string | null,
  json: JsonFn,
): Promise<Response> {
  const body = await parseJsonObject(request);
  if (!body) {
    return json({ error: 'Invalid request body' }, 400);
  }

  const productId = routeProductId ?? sanitizeText(body.id, 1, 128);
  if (!productId) {
    return json({ error: 'Product id is required.' }, 400);
  }

  const existing = await env.DB.prepare(
    `SELECT id, vendor_id, category, name, fabric, sizes, colors, moq, image_key, approved
     FROM products
     WHERE id = ?
     LIMIT 1`,
  )
    .bind(productId)
    .first<{
      id: string;
      vendor_id: string;
      category: string;
      name: string;
      fabric: string;
      sizes: string;
      colors: string;
      moq: number;
      image_key: string | null;
      approved: number;
    }>();

  if (!existing) {
    return json({ error: 'Product not found.' }, 404);
  }

  if (user.role === 'vendor' && existing.vendor_id !== user.id) {
    return json({ error: 'Forbidden' }, 403);
  }

  if (
    user.role === 'vendor' &&
    body.vendor_id !== undefined &&
    body.vendor_id !== '' &&
    body.vendor_id !== user.id
  ) {
    return json({ error: 'Vendors cannot reassign product ownership.' }, 403);
  }

  if (user.role === 'vendor' && body.approved !== undefined && parseApprovedValue(body.approved) === 1) {
    return json({ error: 'Vendors cannot approve their own products.' }, 403);
  }

  const name = body.name === undefined ? existing.name : sanitizeText(body.name, 1, 160);
  const category =
    body.category === undefined ? existing.category : sanitizeText(body.category, 1, 80);
  const fabric = body.fabric === undefined ? existing.fabric : sanitizeText(body.fabric, 1, 120);
  const sizes = body.sizes === undefined ? existing.sizes : sanitizeText(body.sizes, 1, 120);
  const colors = body.colors === undefined ? existing.colors : sanitizeText(body.colors, 1, 160);
  const moq = body.moq === undefined ? existing.moq : parsePositiveInt(body.moq, 1_000_000);

  if (!name) return json({ error: 'Product name must be 1-160 characters.' }, 400);
  if (!category || !VALID_CATEGORIES.has(category)) {
    return json({ error: 'Please select a valid product category.' }, 400);
  }
  if (!fabric) return json({ error: 'Fabric must be 1-120 characters.' }, 400);
  if (!sizes) return json({ error: 'Sizes must be 1-120 characters.' }, 400);
  if (!colors) return json({ error: 'Colors must be 1-160 characters.' }, 400);
  if (!moq) return json({ error: 'MOQ must be a positive whole number.' }, 400);

  let imageKey = existing.image_key;
  if (body.image_key !== undefined) {
    if (body.image_key === null || body.image_key === '') {
      imageKey = null;
    } else if (typeof body.image_key === 'string') {
      const candidate = body.image_key.trim();
      const check = await verifyUploadedImageOwnership(env, candidate, user, existing.image_key);
      if (!check.ok) {
        return json({ error: check.error }, check.status);
      }
      imageKey = candidate;
    } else {
      return json({ error: 'Invalid image key.' }, 400);
    }
  }

  let vendorId = existing.vendor_id;
  let approved = existing.approved as 0 | 1;

  if (user.role === 'admin') {
    if (body.vendor_id !== undefined) {
      const requestedVendorId = sanitizeText(body.vendor_id, 1, 128);
      if (!requestedVendorId) {
        return json({ error: 'Invalid vendor.' }, 400);
      }
      const vendorRow = await env.DB.prepare(
        `SELECT id FROM users WHERE id = ? AND role = 'vendor' LIMIT 1`,
      )
        .bind(requestedVendorId)
        .first<{ id: string }>();
      if (!vendorRow) {
        return json({ error: 'Selected vendor does not exist.' }, 400);
      }
      vendorId = vendorRow.id;
    }

    if (body.approved !== undefined) {
      const parsedApproved = parseApprovedValue(body.approved);
      if (parsedApproved === null) {
        return json({ error: 'Approved must be 0 or 1.' }, 400);
      }
      approved = parsedApproved;
    }
  } else if (user.role === 'vendor') {
    // Edited vendor products return to pending admin approval
    approved = 0;
  }

  await env.DB.prepare(
    `UPDATE products
     SET vendor_id = ?, category = ?, name = ?, fabric = ?, sizes = ?, colors = ?, moq = ?, image_key = ?, approved = ?
     WHERE id = ?`,
  )
    .bind(vendorId, category, name, fabric, sizes, colors, moq, imageKey, approved, productId)
    .run();

  return handleGetProduct(env, user, productId, json);
}

export async function handleUploadImage(
  request: Request,
  env: Env,
  user: SessionUser,
  json: JsonFn,
): Promise<Response> {
  const contentTypeHeader = request.headers.get('content-type') ?? '';
  if (!contentTypeHeader.toLowerCase().includes('multipart/form-data')) {
    return json({ error: 'Expected multipart/form-data upload.' }, 400);
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    // Allow slight multipart boundary overhead above 2 MB; exact file size is checked below
    if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES + 256 * 1024) {
      return json({ error: 'Image file must be 2 MB or smaller.' }, 413);
    }
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json({ error: 'Invalid upload form data.' }, 400);
  }

  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return json({ error: 'Please select an image file to upload.' }, 400);
  }

  const file = fileEntry as File;

  // If uploading for an existing product, verify vendor owns that product
  const productIdEntry = formData.get('product_id');
  if (typeof productIdEntry === 'string' && productIdEntry.trim().length > 0 && user.role === 'vendor') {
    const product = await env.DB.prepare(
      `SELECT vendor_id FROM products WHERE id = ? LIMIT 1`,
    )
      .bind(productIdEntry.trim())
      .first<{ vendor_id: string }>();
    if (!product || product.vendor_id !== user.id) {
      return json({ error: 'Forbidden' }, 403);
    }
  }

  if (file.size === 0) {
    return json({ error: 'Uploaded file is empty.' }, 400);
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return json({ error: 'Image file must be 2 MB or smaller.' }, 413);
  }

  if (!ALLOWED_IMAGE_MIME_TO_EXT[file.type]) {
    return json({ error: 'Only JPEG, PNG, and WebP images are allowed.' }, 400);
  }

  const buffer = await file.arrayBuffer();
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    return json({ error: 'Image file must be 2 MB or smaller.' }, 413);
  }

  const bytes = new Uint8Array(buffer);
  const detectedMime = detectImageMimeFromBytes(bytes);
  if (!detectedMime || detectedMime !== file.type) {
    return json({ error: 'File contents do not match a valid JPEG, PNG, or WebP image.' }, 400);
  }

  const ext = ALLOWED_IMAGE_MIME_TO_EXT[detectedMime];
  const key = `prod-${crypto.randomUUID()}.${ext}`;

  await env.IMAGES.put(key, bytes, {
    httpMetadata: {
      contentType: detectedMime,
    },
    customMetadata: {
      uploadedBy: user.id,
    },
  });

  return json(
    {
      image_key: key,
      url: `/api/images/${key}`,
      content_type: detectedMime,
      size: bytes.byteLength,
    },
    201,
  );
}

export async function handleGetImage(
  request: Request,
  env: Env,
  user: SessionUser | null,
  imageKey: string,
  json: JsonFn,
): Promise<Response> {
  if (!isValidImageKey(imageKey)) {
    return json({ error: 'Not found' }, 404);
  }

  // Enforce approval & ownership visibility:
  // - Admin can view any stored image
  // - Owner vendor can view images attached to their own products or uploaded by them
  // - Buyers / other roles can only view images belonging to approved products
  let isApprovedProductImage = false;
  const productRow = await env.DB.prepare(
    `SELECT vendor_id, approved FROM products WHERE image_key = ? LIMIT 1`,
  )
    .bind(imageKey)
    .first<{ vendor_id: string; approved: number }>();

  if (productRow && productRow.approved === 1) {
    isApprovedProductImage = true;
  }

  if (!isApprovedProductImage) {
    if (!user) {
      return json({ error: 'Not found' }, 404);
    }
    if (user.role === 'buyer') {
      return json({ error: 'Not found' }, 404);
    }
    if (user.role === 'vendor' && productRow && productRow.vendor_id !== user.id) {
      return json({ error: 'Not found' }, 404);
    }
  }

  const object = await env.IMAGES.get(imageKey);
  if (!object) {
    return json({ error: 'Not found' }, 404);
  }

  if (!isApprovedProductImage && user?.role === 'vendor' && !productRow) {
    if (object.customMetadata?.uploadedBy !== user.id) {
      return json({ error: 'Not found' }, 404);
    }
  }

  const etag = object.httpEtag;
  if (etag && request.headers.get('if-none-match') === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        etag,
        'cache-control': isApprovedProductImage ? 'public, max-age=86400' : 'private, max-age=3600',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  const contentType =
    getMimeFromImageKey(imageKey) ??
    (object.httpMetadata?.contentType && ALLOWED_IMAGE_MIME_TO_EXT[object.httpMetadata.contentType]
      ? object.httpMetadata.contentType
      : 'application/octet-stream');

  const headers = new Headers();
  headers.set('content-type', contentType);
  headers.set('x-content-type-options', 'nosniff');
  headers.set(
    'cache-control',
    isApprovedProductImage ? 'public, max-age=86400' : 'private, max-age=3600',
  );
  if (etag) {
    headers.set('etag', etag);
  }

  return new Response(object.body, {
    status: 200,
    headers,
  });
}
