import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { webcrypto } from 'node:crypto';

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BITS = 256;

function loadDotDevVars() {
  const path = resolve(process.cwd(), '.dev.vars');
  if (!existsSync(path)) {
    return;
  }
  const content = readFileSync(path, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key] && value.length > 0) {
      process.env[key] = value;
    }
  }
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function escapeSqlText(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function hashPassword(password) {
  const salt = webcrypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const key = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await webcrypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    key,
    DERIVED_KEY_BITS,
  );
  return {
    saltHex: bytesToHex(salt),
    hashHex: bytesToHex(new Uint8Array(derived)),
  };
}

function parseOutArg(argv) {
  const idx = argv.indexOf('--out');
  if (idx === -1) return null;
  const target = argv[idx + 1];
  if (!target) {
    throw new Error('Missing file path after --out');
  }
  return resolve(process.cwd(), target);
}

async function main() {
  loadDotDevVars();

  const accounts = [
    {
      id: 'user-admin-1',
      role: 'admin',
      name: 'Sample Admin',
      username: process.env.SEED_ADMIN_USERNAME || 'admin',
      passwordEnv: 'SEED_ADMIN_PASSWORD',
    },
    {
      id: 'user-buyer-1',
      role: 'buyer',
      name: 'Sample Buyer',
      username: process.env.SEED_BUYER_USERNAME || 'buyer',
      passwordEnv: 'SEED_BUYER_PASSWORD',
    },
    {
      id: 'user-vendor-1',
      role: 'vendor',
      name: 'Sample Vendor One',
      username: process.env.SEED_VENDOR1_USERNAME || 'vendor1',
      passwordEnv: 'SEED_VENDOR1_PASSWORD',
    },
    {
      id: 'user-vendor-2',
      role: 'vendor',
      name: 'Sample Vendor Two',
      username: process.env.SEED_VENDOR2_USERNAME || 'vendor2',
      passwordEnv: 'SEED_VENDOR2_PASSWORD',
    },
  ];

  const missing = accounts.filter((acc) => !process.env[acc.passwordEnv]?.trim());
  if (missing.length > 0) {
    const names = missing.map((acc) => acc.passwordEnv).join(', ');
    console.error(
      `Missing required password environment variable(s): ${names}\n` +
        `Set them in your shell environment or .dev.vars (never commit passwords to GitHub).`,
    );
    process.exit(1);
  }

  const lines = [
    '-- Generated locally by scripts/seed-users.mjs (do NOT commit this file).',
    '-- Uses PBKDF2-SHA256 (100000 iterations) with per-user random salt.',
    '',
  ];

  for (const acc of accounts) {
    const password = process.env[acc.passwordEnv];
    const { hashHex, saltHex } = await hashPassword(password);
    lines.push(
      `INSERT INTO users (id, role, name, username, password_hash, salt, active) VALUES (` +
        [
          escapeSqlText(acc.id),
          escapeSqlText(acc.role),
          escapeSqlText(acc.name),
          escapeSqlText(acc.username),
          escapeSqlText(hashHex),
          escapeSqlText(saltHex),
          '1',
        ].join(', ') +
        `) ON CONFLICT(username) DO UPDATE SET ` +
        `role = excluded.role, name = excluded.name, password_hash = excluded.password_hash, salt = excluded.salt, active = 1;`,
    );
  }

  const sql = `${lines.join('\n')}\n`;
  const outPath = parseOutArg(process.argv.slice(2));

  if (outPath) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, sql, { encoding: 'utf8', mode: 0o600 });
    console.log(`Wrote seed SQL for ${accounts.length} users to ${outPath}`);
    console.log('Delete the generated file after running wrangler d1 execute.');
  } else {
    process.stdout.write(sql);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : 'Seed script failed');
  process.exit(1);
});
