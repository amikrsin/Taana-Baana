import type { Env } from './index';

export type UserRole = 'admin' | 'buyer' | 'vendor';

export interface SessionUser {
  id: string;
  role: UserRole;
  name: string;
  username: string;
}

interface UserAuthRow extends SessionUser {
  password_hash: string;
  salt: string;
  active: number;
}

interface SessionLookupRow extends SessionUser {
  active: number;
  expires_at: string;
}

export const SESSION_COOKIE_NAME = 'tb_session';
// 7 days session duration enforced in both D1 sessions.expires_at and cookie Max-Age
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BITS = 256;
const TOKEN_BYTES = 32;

const DUMMY_SALT_HEX = '00'.repeat(SALT_BYTES);
const DUMMY_HASH_HEX = '00'.repeat(DERIVED_KEY_BITS / 8);

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function hashPassword(
  password: string,
  saltHex?: string,
): Promise<{ hashHex: string; saltHex: string }> {
  const saltBytes = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  if (!saltBytes || saltBytes.length === 0) {
    throw new Error('Invalid salt');
  }

  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    DERIVED_KEY_BITS,
  );

  return {
    hashHex: bytesToHex(new Uint8Array(derived)),
    saltHex: bytesToHex(saltBytes),
  };
}

export async function verifyPassword(
  password: string,
  storedHashHex: string,
  storedSaltHex: string,
): Promise<boolean> {
  const expected = hexToBytes(storedHashHex);
  const salt = hexToBytes(storedSaltHex);
  if (!expected || !salt) {
    return false;
  }
  const { hashHex } = await hashPassword(password, bytesToHex(salt));
  const actual = hexToBytes(hashHex);
  if (!actual) {
    return false;
  }
  return constantTimeEqual(actual, expected);
}

export async function runDummyPasswordCheck(password: string): Promise<void> {
  await verifyPassword(password, DUMMY_HASH_HEX, DUMMY_SALT_HEX);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

export function generateSessionToken(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
}

export function buildSessionCookie(token: string, maxAgeSeconds = SESSION_TTL_SECONDS): string {
  return `${SESSION_COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function getSessionTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) {
    return null;
  }
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      const value = part.slice(idx + 1).trim();
      return value.length > 0 && value.length <= 256 ? value : null;
    }
  }
  return null;
}

export function isSameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get('origin');
  if (!origin) {
    return true;
  }
  return origin === url.origin;
}

export async function findUserForLogin(env: Env, username: string): Promise<UserAuthRow | null> {
  return env.DB.prepare(
    `SELECT id, role, name, username, password_hash, salt, active
     FROM users
     WHERE username = ?
     LIMIT 1`,
  )
    .bind(username)
    .first<UserAuthRow>();
}

export async function createSession(
  env: Env,
  userId: string,
): Promise<{ token: string; expiresAt: string }> {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();

  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?')
    .bind(userId, nowIso)
    .run();

  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
  )
    .bind(tokenHash, userId, expiresAt)
    .run();

  return { token, expiresAt };
}

export async function deleteSessionByToken(env: Env, token: string): Promise<void> {
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export async function getAuthenticatedUser(
  request: Request,
  env: Env,
): Promise<SessionUser | null> {
  const token = getSessionTokenFromRequest(request);
  if (!token) {
    return null;
  }

  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT u.id, u.role, u.name, u.username, u.active, s.expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?
     LIMIT 1`,
  )
    .bind(tokenHash)
    .first<SessionLookupRow>();

  if (!row) {
    return null;
  }

  if (row.active !== 1 || row.expires_at <= new Date().toISOString()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }

  return {
    id: row.id,
    role: row.role,
    name: row.name,
    username: row.username,
  };
}
