import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ADMIN_FILE = path.join(DATA_DIR, 'admin-auth.json');

interface StoredAdminCredential {
  salt: string;
  hash: string;
  createdAt: string;
}

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 horas

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStoredCredential(): StoredAdminCredential | null {
  try {
    if (!fs.existsSync(ADMIN_FILE)) {
      return null;
    }
    const raw = fs.readFileSync(ADMIN_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredCredential(cred: StoredAdminCredential): void {
  ensureDataDir();
  const tmpFile = `${ADMIN_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(cred, null, 2), 'utf8');
  fs.renameSync(tmpFile, ADMIN_FILE);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function timingSafeCompareText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function getAuthStatus(): {
  configuredViaEnv: boolean;
  needsSetup: boolean;
} {
  const envPasscode = (process.env.ADMIN_WRITE_PASSCODE ?? '').trim();
  if (envPasscode.length > 0) {
    return { configuredViaEnv: true, needsSetup: false };
  }
  const stored = readStoredCredential();
  return { configuredViaEnv: false, needsSetup: stored === null };
}

export function setupInitialAdminPasscode(passcode: string): { token: string } {
  const status = getAuthStatus();
  if (status.configuredViaEnv) {
    throw new Error('La clave de administrador ya está definida en las variables de entorno del servidor.');
  }
  if (!status.needsSetup) {
    throw new Error('La clave de administrador ya fue configurada previamente.');
  }
  const clean = passcode.trim();
  if (clean.length < 6 || clean.length > 128) {
    throw new Error('La clave debe tener entre 6 y 128 caracteres.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(clean, salt);
  writeStoredCredential({
    salt,
    hash,
    createdAt: new Date().toISOString(),
  });
  return { token: issueAdminToken() };
}

export function verifyAdminLogin(passcode: string): { token: string } | null {
  const clean = passcode.trim();
  if (!clean) return null;

  const envPasscode = (process.env.ADMIN_WRITE_PASSCODE ?? '').trim();
  if (envPasscode.length > 0) {
    if (timingSafeCompareText(clean, envPasscode)) {
      return { token: issueAdminToken() };
    }
    return null;
  }

  const stored = readStoredCredential();
  if (!stored) return null;

  const candidateHash = hashPassword(clean, stored.salt);
  const bufA = Buffer.from(candidateHash, 'hex');
  const bufB = Buffer.from(stored.hash, 'hex');
  if (bufA.length !== bufB.length) return null;
  if (!crypto.timingSafeEqual(bufA, bufB)) return null;

  return { token: issueAdminToken() };
}

export function issueAdminToken(): string {
  const payloadObj = {
    role: 'admin',
    exp: Date.now() + TOKEN_TTL_MS,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Se requiere autorización de administrador para modificar el catálogo.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifyAdminToken(token)) {
    res.status(403).json({ error: 'Sesión de administrador inválida o expirada.' });
    return;
  }
  next();
}
