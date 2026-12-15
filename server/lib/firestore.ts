/**
 * Minimal Firestore REST client for Cloudflare Workers (no Node dependencies).
 * Reads/writes the SAME collections the core and infrastructure backends own
 * in the shared Firestore database.
 */

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

interface ServiceAccountJson {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const textEncoder = new TextEncoder();

function toBase64Url(input: string | ArrayBuffer): string {
  const bytes = typeof input === 'string' ? textEncoder.encode(input) : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToPkcs8(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export function encodeValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(encodeValue) } };
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function decodeValue(val: FirestoreValue): unknown {
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values ?? []).map(decodeValue);
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) out[k] = decodeValue(v);
    return out;
  }
  return null;
}

function decodeDocument(doc: FirestoreDocument): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) out[k] = decodeValue(v);
  if (out.id === undefined || out.id === null || out.id === '') {
    const tail = doc.name.split('/').pop();
    if (tail) out.id = tail;
  }
  return out;
}

let cachedToken: { token: string; expiresAtMs: number } | null = null;

async function getAccessToken(serviceAccount: ServiceAccountJson): Promise<string> {
  if (cachedToken && cachedToken.expiresAtMs - Date.now() > 120_000) return cachedToken.token;
  const tokenUri = serviceAccount.token_uri ?? 'https://oauth2.googleapis.com/token';
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = toBase64Url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: tokenUri,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(serviceAccount.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    { name: 'RSASSA-PKCS1-v1_5' },
    key,
    textEncoder.encode(`${header}.${claims}`),
  );
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${toBase64Url(signature)}`,
    }).toString(),
  });
  if (!res.ok) throw new Error(`Google OAuth exchange failed (${res.status})`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: json.access_token, expiresAtMs: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

export class FirestoreRest {
  private readonly base: string;

  constructor(
    private readonly projectId: string,
    databaseId: string,
    private readonly serviceAccountJson: string,
  ) {
    this.base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents`;
  }

  private async request(path: string, init: RequestInit = {}): Promise<unknown> {
    const sa = JSON.parse(this.serviceAccountJson) as ServiceAccountJson;
    const token = await getAccessToken(sa);
    const res = await fetch(`${this.base}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Firestore request failed (${res.status}): ${text.slice(0, 300)}`);
    }
    return res.json() as Promise<unknown>;
  }

  async getDocument(collection: string, id: string): Promise<Record<string, unknown> | null> {
    const doc = (await this.request(`/${collection}/${id}`)) as FirestoreDocument | null;
    return doc ? decodeDocument(doc) : null;
  }

  async listDocuments(collection: string, pageSize = 200): Promise<Record<string, unknown>[]> {
    const res = (await this.request(`/${collection}?pageSize=${pageSize}`)) as {
      documents?: FirestoreDocument[];
    } | null;
    return (res?.documents ?? []).map(decodeDocument);
  }

  async runQuery(
    collection: string,
    filters: Array<{ field: string; op: 'EQUAL' | 'IN'; value: unknown }>,
    limit = 200,
  ): Promise<Record<string, unknown>[]> {
    const res = (await this.request(':runQuery', {
      method: 'POST',
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collection }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: filters.map((f) => ({
                fieldFilter: {
                  field: { fieldPath: f.field },
                  op: f.op,
                  value:
                    f.op === 'IN'
                      ? { arrayValue: { values: (f.value as unknown[]).map(encodeValue) } }
                      : encodeValue(f.value),
                },
              })),
            },
          },
          limit,
        },
      }),
    })) as Array<{ document?: FirestoreDocument }> | null;
    return (res ?? []).filter((r) => r.document).map((r) => decodeDocument(r.document as FirestoreDocument));
  }

  async patchDocument(collection: string, id: string, patch: Record<string, unknown>): Promise<void> {
    const fields: Record<string, FirestoreValue> = {};
    const masks: string[] = [];
    for (const [k, v] of Object.entries(patch)) {
      fields[k] = encodeValue(v);
      masks.push(`updateMask.fieldPaths=${encodeURIComponent(k)}`);
    }
    await this.request(`/${collection}/${id}?${masks.join('&')}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields }),
    });
  }

  async createDocument(collection: string, id: string, data: Record<string, unknown>): Promise<void> {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) fields[k] = encodeValue(v);
    }
    await this.request(`/${collection}?documentId=${encodeURIComponent(id)}`, {
      method: 'POST',
      body: JSON.stringify({ fields }),
    });
  }
}
