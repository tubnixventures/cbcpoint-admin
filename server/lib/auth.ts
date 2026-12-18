import { FirestoreRest } from './firestore.ts';
import { mockStore, type DocumentStore } from './mockStore.ts';

export interface AdminEnv {
  ENVIRONMENT?: string;
  FIRESTORE_PROJECT_ID?: string;
  FIRESTORE_DATABASE_ID?: string;
  GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?: string;
  FIRESTORE_CLIENT_EMAIL?: string;
  FIRESTORE_TOKEN_URI?: string;
  JWT_SECRET: string;
  ADMIN_JWT_SECRET: string;
  PLATFORM_ADMIN_TOKEN?: string;
  DOMAINS_API_BASE_URL?: string;
  CORE_API_BASE_URL?: string;
}

export interface AdminIdentity {
  userId: string;
  isPlatformAdmin: boolean;
}

export function getStore(env: AdminEnv): DocumentStore {
  const clientEmail = env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? env.FIRESTORE_CLIENT_EMAIL;
  if (env.FIRESTORE_PROJECT_ID && clientEmail && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) {
    const saJson = JSON.stringify({
      client_email: clientEmail,
      private_key: env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.replace(/\\n/g, '\n'),
      token_uri: env.FIRESTORE_TOKEN_URI ?? 'https://oauth2.googleapis.com/token',
    });
    return new FirestoreRest(env.FIRESTORE_PROJECT_ID, env.FIRESTORE_DATABASE_ID ?? 'cbcpoint', saJson);
  }
  if (env.ENVIRONMENT === 'production') {
    throw serviceError(500, 'MISCONFIGURED', 'Firestore project, service account email, and private key are required');
  }
  return mockStore;
}

function toBase64Url(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function signLocalJwt(sub: string, secret: string, ttlSeconds = 86400): Promise<string> {
  const header = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = toBase64Url(new TextEncoder().encode(JSON.stringify({ sub, exp })));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${body}`));
  return `${header}.${body}.${toBase64Url(sig)}`;
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  let padded = input.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) padded += '=';
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifyCoreJwt(token: string, secret: string): Promise<{ sub: string } | null> {
  try {
    const [headerB64, bodyB64, sigB64] = token.split('.');
    if (!headerB64 || !bodyB64 || !sigB64) return null;
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sigB64),
      new TextEncoder().encode(`${headerB64}.${bodyB64}`),
    );
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(bodyB64))) as {
      sub?: string;
      exp?: number;
    };
    if (!payload.sub || (payload.exp ?? 0) * 1000 <= Date.now()) return null;
    return { sub: payload.sub };
  } catch {
    return null;
  }
}

/**
 * Platform-owner gate: the shared CBCPoint login token plus `isPlatformAdmin`
 * on the user record — or the break-glass platform token.
 */
export async function requirePlatformAdmin(request: Request, env: AdminEnv): Promise<AdminIdentity> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw serviceError(401, 'UNAUTHORIZED', 'Missing bearer token');
  if (env.PLATFORM_ADMIN_TOKEN && token === env.PLATFORM_ADMIN_TOKEN) {
    return { userId: 'platform-token', isPlatformAdmin: true };
  }
  const payload = await verifyCoreJwt(token, env.ADMIN_JWT_SECRET);
  if (!payload) throw serviceError(401, 'UNAUTHORIZED', 'Invalid or expired session');
  return assertPlatformAdmin(payload.sub, env);
}

async function assertPlatformAdmin(userId: string, env: AdminEnv): Promise<AdminIdentity> {
  const db = getStore(env);
  const user = await db.getDocument('users', userId);
  if (!user || user.isPlatformAdmin !== true) {
    throw serviceError(403, 'FORBIDDEN', 'Platform administrator access required');
  }
  return { userId, isPlatformAdmin: true };
}

export async function exchangeCoreLoginForAdminSession(request: Request, env: AdminEnv): Promise<Response> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw serviceError(401, 'UNAUTHORIZED', 'Missing CBCPoint login token');
  const payload = await verifyCoreJwt(token, env.JWT_SECRET);
  if (!payload) throw serviceError(401, 'UNAUTHORIZED', 'Invalid or expired CBCPoint login');
  const identity = await assertPlatformAdmin(payload.sub, env);
  const accessToken = await signLocalJwt(identity.userId, env.ADMIN_JWT_SECRET, 3600);
  return json({ accessToken, expiresIn: 3600, isPlatformAdmin: true }, 'Admin session created');
}

export function serviceError(status: number, code: string, message: string): Error & { status: number; code: string } {
  const err = new Error(message) as Error & { status: number; code: string };
  err.status = status;
  err.code = code;
  return err;
}

export function json(data: unknown, message = 'OK', status = 200, meta: Record<string, unknown> = {}): Response {
  return Response.json({ success: true, message, data, meta }, { status });
}

export function jsonError(err: unknown): Response {
  const status = (err as { status?: number }).status ?? 500;
  const code = (err as { code?: string }).code ?? 'INTERNAL_ERROR';
  const message = err instanceof Error ? err.message : 'Request failed';
  return Response.json({ success: false, message, error: { code, details: [] } }, { status });
}
