import {
  buildSessionCookie,
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  findUserForLogin,
  getAuthenticatedUser,
  getSessionTokenFromRequest,
  isSameOrigin,
  runDummyPasswordCheck,
  verifyPassword,
  type SessionUser,
  type UserRole,
} from './auth';

export interface Env {
  DB: D1Database;
  IMAGES: R2Bucket;
  ASSETS: Fetcher;
  TELEGRAM_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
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
        const result = await env.DB.prepare(
          `SELECT id, role, name, username, active
           FROM users
           ORDER BY role, username`,
        ).all<{ id: string; role: UserRole; name: string; username: string; active: number }>();
        return jsonResponse({ users: result.results ?? [] });
      }

      return jsonResponse({ error: 'Not found' }, 404);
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
