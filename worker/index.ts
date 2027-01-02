import {
  buildSessionCookie,
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  findUserForLogin,
  getAuthenticatedUser,
  getSessionTokenFromRequest,
  hashPassword,
  isSameOrigin,
  runDummyPasswordCheck,
  verifyPassword,
  type SessionUser,
  type UserRole,
} from './auth';
import {
  handleCreateProduct,
  handleCreateUser,
  handleGetImage,
  handleGetProduct,
  handleListProducts,
  handleListUsers,
  handleUpdateProduct,
  handleUpdateUser,
  handleUploadImage,
} from './handlers';
import { handleImportProducts } from './importCsv';
import {
  handleAssignRfqVendors,
  handleCreateRfq,
  handleGetRfq,
  handleListRfqs,
} from './rfqs';
import { handleBuyerQuoteDecision, handleSubmitVendorQuote } from './quotes';
import { handleListOrders, handleUpdateOrderStatus } from './orders';

export interface Env {
  DB: D1Database;
  IMAGES: R2Bucket;
  ASSETS: Fetcher;
  TELEGRAM_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  SEED_ADMIN_PASSWORD?: string;
  SEED_BUYER_PASSWORD?: string;
  SEED_VENDOR1_PASSWORD?: string;
  SEED_VENDOR2_PASSWORD?: string;
}

const API_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: extraHeaders ? { ...API_HEADERS, ...extraHeaders } : API_HEADERS,
  });
}

async function requireAuth(request: Request, env: Env): Promise<SessionUser | Response> {
  const user = await getAuthenticatedUser(request, env);
  if (!user) {
    return jsonResponse({ error: 'Authentication required' }, 401);
  }
  return user;
}

async function requireRole(
  request: Request,
  env: Env,
  allowedRoles: UserRole[],
): Promise<SessionUser | Response> {
  const result = await requireAuth(request, env);
  if (result instanceof Response) {
    return result;
  }
  if (!allowedRoles.includes(result.role)) {
    return jsonResponse({ error: 'Forbidden' }, 403);
  }
  return result;
}

function isMutatingMethod(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function safePathSegment(raw: string): string | null {
  if (!raw || raw.includes('/')) {
    return null;
  }
  try {
    const decoded = decodeURIComponent(raw);
    return !decoded || decoded.includes('/') ? null : decoded;
  } catch {
    return null;
  }
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body' }, 400);
  }

  if (typeof payload !== 'object' || payload === null) {
    return jsonResponse({ error: 'Invalid request body' }, 400);
  }

  const rawUsername = (payload as Record<string, unknown>).username;
  const rawPassword = (payload as Record<string, unknown>).password;

  if (typeof rawUsername !== 'string' || typeof rawPassword !== 'string') {
    return jsonResponse({ error: 'Username and password are required' }, 400);
  }

  const username = rawUsername.trim();
  const password = rawPassword;

  if (
    username.length === 0 ||
    username.length > 128 ||
    password.length === 0 ||
    password.length > 256
  ) {
    return jsonResponse({ error: 'Invalid username or password' }, 401);
  }

  const user = await findUserForLogin(env, username);
  if (!user) {
    await runDummyPasswordCheck(password);
    return jsonResponse({ error: 'Invalid username or password' }, 401);
  }

  const valid = await verifyPassword(password, user.password_hash, user.salt);
  if (!valid || user.active !== 1) {
    return jsonResponse({ error: 'Invalid username or password' }, 401);
  }

  const { token, expiresAt } = await createSession(env, user.id);

  return jsonResponse(
    {
      user: {
        id: user.id,
        role: user.role,
        name: user.name,
        username: user.username,
      },
      expiresAt,
    },
    200,
    { 'set-cookie': buildSessionCookie(token) },
  );
}

async function handleLogout(request: Request, env: Env): Promise<Response> {
  const token = getSessionTokenFromRequest(request);
  if (token) {
    await deleteSessionByToken(env, token);
  }
  return jsonResponse({ ok: true }, 200, { 'set-cookie': clearSessionCookie() });
}

async function handleSetupSeed(env: Env): Promise<Response> {
  const countRow = await env.DB.prepare('SELECT COUNT(*) AS count FROM users').first<{
    count: number;
  }>();
  if ((countRow?.count ?? 0) > 0) {
    return jsonResponse({ error: 'Already seeded' }, 403);
  }

  const seedAccounts: Array<{
    id: string;
    role: UserRole;
    name: string;
    username: string;
    envKey:
      | 'SEED_ADMIN_PASSWORD'
      | 'SEED_BUYER_PASSWORD'
      | 'SEED_VENDOR1_PASSWORD'
      | 'SEED_VENDOR2_PASSWORD';
  }> = [
    {
      id: 'user-admin-1',
      role: 'admin',
      name: 'Sample Admin',
      username: 'admin',
      envKey: 'SEED_ADMIN_PASSWORD',
    },
    {
      id: 'user-buyer-1',
      role: 'buyer',
      name: 'Sample Buyer',
      username: 'buyer',
      envKey: 'SEED_BUYER_PASSWORD',
    },
    {
      id: 'user-vendor-1',
      role: 'vendor',
      name: 'Sample Vendor One',
      username: 'vendor1',
      envKey: 'SEED_VENDOR1_PASSWORD',
    },
    {
      id: 'user-vendor-2',
      role: 'vendor',
      name: 'Sample Vendor Two',
      username: 'vendor2',
      envKey: 'SEED_VENDOR2_PASSWORD',
    },
  ];

  const missingKeys = seedAccounts
    .filter((account) => {
      const value = env[account.envKey];
      return typeof value !== 'string' || value.trim().length === 0;
    })
    .map((account) => account.envKey);

  if (missingKeys.length > 0) {
    return jsonResponse(
      { error: `Missing required Worker secret(s): ${missingKeys.join(', ')}` },
      503,
    );
  }

  const statements: D1PreparedStatement[] = [];
  for (const account of seedAccounts) {
    const password = env[account.envKey] as string;
    const { hashHex, saltHex } = await hashPassword(password);
    statements.push(
      env.DB.prepare(
        `INSERT INTO users (id, role, name, username, password_hash, salt, active)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
      ).bind(account.id, account.role, account.name, account.username, hashHex, saltHex),
    );
  }

  // Re-check inside a batch transaction: if a concurrent seed won, UNIQUE constraints roll back all inserts
  try {
    await env.DB.batch(statements);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE constraint')) {
      return jsonResponse({ error: 'Already seeded' }, 403);
    }
    throw err;
  }

  return jsonResponse({
    ok: true,
    seeded: seedAccounts.map((account) => account.username),
  });
}

async function handleApiRequest(request: Request, env: Env, url: URL): Promise<Response> {
  const { pathname } = url;
  const { method } = request;

  if (isMutatingMethod(method) && !isSameOrigin(request, url)) {
    return jsonResponse({ error: 'Forbidden' }, 403);
  }

  if (method === 'GET' && pathname === '/api/health') {
    try {
      const row = await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
      if (!row || row.ok !== 1) {
        return jsonResponse({ ok: false, error: 'Database check failed' }, 503);
      }
      return jsonResponse({
        ok: true,
        database: 'reachable',
        storageBound: Boolean(env.IMAGES),
      });
    } catch {
      return jsonResponse({ ok: false, error: 'Database unavailable' }, 503);
    }
  }

  try {
    if (method === 'POST' && pathname === '/api/setup/seed') {
      return await handleSetupSeed(env);
    }

    if (method === 'POST' && pathname === '/api/login') {
      return await handleLogin(request, env);
    }

    if (method === 'POST' && pathname === '/api/logout') {
      return await handleLogout(request, env);
    }

    if (method === 'GET' && pathname === '/api/me') {
      const userOrRes = await requireAuth(request, env);
      if (userOrRes instanceof Response) {
        return userOrRes;
      }
      return jsonResponse({ user: userOrRes });
    }

    // Admin-only routes: verify session and admin role before handling any request
    if (
      pathname === '/api/users' ||
      pathname.startsWith('/api/users/') ||
      pathname === '/api/admin' ||
      pathname.startsWith('/api/admin/')
    ) {
      const adminOrRes = await requireRole(request, env, ['admin']);
      if (adminOrRes instanceof Response) {
        return adminOrRes;
      }

      if (method === 'GET' && pathname === '/api/users') {
        return await handleListUsers(env, jsonResponse);
      }

      if (method === 'POST' && pathname === '/api/users') {
        return await handleCreateUser(request, env, jsonResponse);
      }

      if (method === 'PUT' && pathname === '/api/users') {
        return await handleUpdateUser(request, env, adminOrRes, null, jsonResponse);
      }

      if (method === 'PUT' && pathname.startsWith('/api/users/')) {
        const userId = safePathSegment(pathname.slice('/api/users/'.length));
        if (!userId) {
          return jsonResponse({ error: 'Not found' }, 404);
        }
        return await handleUpdateUser(request, env, adminOrRes, userId, jsonResponse);
      }

      return jsonResponse({ error: 'Not found' }, 404);
    }

    // Products routes:
    // - GET /api/products and GET /api/products/:id return ONLY approved products with no vendor fields
    //   for unauthenticated callers, buyers, or ?view=catalogue requests.
    // - All mutations and import strictly require an authenticated admin or vendor session.
    if (pathname === '/api/products' || pathname.startsWith('/api/products/')) {
      if (method === 'GET' && pathname === '/api/products') {
        const user = await getAuthenticatedUser(request, env);
        return await handleListProducts(env, user, url, jsonResponse);
      }

      if (method === 'GET' && pathname.startsWith('/api/products/')) {
        const productId = safePathSegment(pathname.slice('/api/products/'.length));
        if (!productId) {
          return jsonResponse({ error: 'Not found' }, 404);
        }
        const user = await getAuthenticatedUser(request, env);
        return await handleGetProduct(env, user, productId, jsonResponse, url);
      }

      const userOrRes = await requireAuth(request, env);
      if (userOrRes instanceof Response) {
        return userOrRes;
      }

      if (method === 'POST' && pathname === '/api/products/import') {
        if (userOrRes.role !== 'admin' && userOrRes.role !== 'vendor') {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
        return await handleImportProducts(request, env, userOrRes, jsonResponse);
      }

      if (method === 'POST' && pathname === '/api/products') {
        if (userOrRes.role !== 'admin' && userOrRes.role !== 'vendor') {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
        return await handleCreateProduct(request, env, userOrRes, jsonResponse);
      }

      if (method === 'PUT' && pathname === '/api/products') {
        if (userOrRes.role !== 'admin' && userOrRes.role !== 'vendor') {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
        return await handleUpdateProduct(request, env, userOrRes, null, jsonResponse);
      }

      if (method === 'PUT' && pathname.startsWith('/api/products/')) {
        if (userOrRes.role !== 'admin' && userOrRes.role !== 'vendor') {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
        const productId = safePathSegment(pathname.slice('/api/products/'.length));
        if (!productId) {
          return jsonResponse({ error: 'Not found' }, 404);
        }
        return await handleUpdateProduct(request, env, userOrRes, productId, jsonResponse);
      }

      return jsonResponse({ error: 'Not found' }, 404);
    }

    // R2 image upload (admin and vendor only)
    if (method === 'POST' && pathname === '/api/upload') {
      const uploaderOrRes = await requireRole(request, env, ['admin', 'vendor']);
      if (uploaderOrRes instanceof Response) {
        return uploaderOrRes;
      }
      return await handleUploadImage(request, env, uploaderOrRes, jsonResponse);
    }

    // RFQs routes:
    // - POST /api/rfqs: buyer only (approved products only, buyer_id forced to session user)
    // - GET /api/rfqs & GET /api/rfqs/:id: authenticated users with strict per-role projections
    // - POST /api/rfqs/:id/assign: admin only
    if (pathname === '/api/rfqs' || pathname.startsWith('/api/rfqs/')) {
      const userOrRes = await requireAuth(request, env);
      if (userOrRes instanceof Response) {
        return userOrRes;
      }

      if (method === 'GET' && pathname === '/api/rfqs') {
        return await handleListRfqs(env, userOrRes, url, jsonResponse);
      }

      if (method === 'POST' && pathname === '/api/rfqs') {
        if (userOrRes.role !== 'buyer') {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
        return await handleCreateRfq(request, env, userOrRes, jsonResponse);
      }

      if (pathname.startsWith('/api/rfqs/')) {
        const rest = pathname.slice('/api/rfqs/'.length);

        if (method === 'POST' && rest.endsWith('/assign')) {
          if (userOrRes.role !== 'admin') {
            return jsonResponse({ error: 'Forbidden' }, 403);
          }
          const rfqId = safePathSegment(rest.slice(0, -'/assign'.length));
          if (!rfqId) {
            return jsonResponse({ error: 'Not found' }, 404);
          }
          return await handleAssignRfqVendors(request, env, userOrRes, rfqId, jsonResponse);
        }

        if (method === 'GET') {
          const rfqId = safePathSegment(rest);
          if (!rfqId) {
            return jsonResponse({ error: 'Not found' }, 404);
          }
          return await handleGetRfq(env, userOrRes, rfqId, jsonResponse);
        }
      }

      return jsonResponse({ error: 'Not found' }, 404);
    }

    // Quotes routes:
    // - POST /api/quotes: vendor only (strictly scoped to assigned RFQs)
    // - POST /api/quotes/:id/accept | /api/quotes/:id/reject: buyer only (own RFQs only)
    if (pathname === '/api/quotes' || pathname.startsWith('/api/quotes/')) {
      const userOrRes = await requireAuth(request, env);
      if (userOrRes instanceof Response) {
        return userOrRes;
      }

      if (method === 'POST' && pathname === '/api/quotes') {
        if (userOrRes.role !== 'vendor') {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
        return await handleSubmitVendorQuote(request, env, userOrRes, jsonResponse);
      }

      if (method === 'POST' && pathname.startsWith('/api/quotes/')) {
        const rest = pathname.slice('/api/quotes/'.length);

        if (rest.endsWith('/accept')) {
          if (userOrRes.role !== 'buyer') {
            return jsonResponse({ error: 'Forbidden' }, 403);
          }
          const quoteId = safePathSegment(rest.slice(0, -'/accept'.length));
          if (!quoteId) {
            return jsonResponse({ error: 'Not found' }, 404);
          }
          return await handleBuyerQuoteDecision(env, userOrRes, quoteId, 'accept', jsonResponse);
        }

        if (rest.endsWith('/reject')) {
          if (userOrRes.role !== 'buyer') {
            return jsonResponse({ error: 'Forbidden' }, 403);
          }
          const quoteId = safePathSegment(rest.slice(0, -'/reject'.length));
          if (!quoteId) {
            return jsonResponse({ error: 'Not found' }, 404);
          }
          return await handleBuyerQuoteDecision(env, userOrRes, quoteId, 'reject', jsonResponse);
        }
      }

      return jsonResponse({ error: 'Not found' }, 404);
    }

    // Orders routes:
    // - GET /api/orders: authenticated users with strict per-role projections
    // - PATCH /api/orders/:id: vendor (own orders only) or admin, one step forward at a time
    if (pathname === '/api/orders' || pathname.startsWith('/api/orders/')) {
      const userOrRes = await requireAuth(request, env);
      if (userOrRes instanceof Response) {
        return userOrRes;
      }

      if (method === 'GET' && pathname === '/api/orders') {
        return await handleListOrders(env, userOrRes, url, jsonResponse);
      }

      if (method === 'PATCH' && pathname.startsWith('/api/orders/')) {
        if (userOrRes.role !== 'admin' && userOrRes.role !== 'vendor') {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
        const orderId = safePathSegment(pathname.slice('/api/orders/'.length));
        if (!orderId) {
          return jsonResponse({ error: 'Not found' }, 404);
        }
        return await handleUpdateOrderStatus(request, env, userOrRes, orderId, jsonResponse);
      }

      return jsonResponse({ error: 'Not found' }, 404);
    }

    // R2 single-image serving (never lists bucket contents)
    if (method === 'GET' && pathname.startsWith('/api/images/')) {
      const key = safePathSegment(pathname.slice('/api/images/'.length));
      if (!key) {
        return jsonResponse({ error: 'Not found' }, 404);
      }
      const user = await getAuthenticatedUser(request, env);
      return await handleGetImage(request, env, user, key, jsonResponse);
    }
  } catch {
    return jsonResponse({ error: 'Internal server error' }, 500);
  }

  return jsonResponse({ error: 'Not found' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env, url);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
