import { exchangeCoreLoginForAdminSession, getStore, json, jsonError, requirePlatformAdmin, serviceError, signLocalJwt, type AdminEnv } from './lib/auth.ts';
import type { DocumentStore } from './lib/mockStore.ts';

export { signLocalJwt };

const EMAIL_SERVICE_CODES = ['EMAIL_SENDING', 'EMAIL_INBOUND_PROCESSING'];

function roundMoney(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function db(env: AdminEnv): DocumentStore {
  return getStore(env);
}

function randomId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function handlePricingList(request: Request, env: AdminEnv): Promise<Response> {
  const url = new URL(request.url);
  const category = url.searchParams.get('category');
  const level = url.searchParams.get('level');
  const items = await db(env).listDocuments('pricingCatalog', 300);
  let filtered = category ? items.filter((i) => String(i.category) === category) : items;
  if (level) filtered = filtered.filter((i) => String(i.level ?? '') === level);
  filtered.sort((a, b) => String(a.serviceCode).localeCompare(String(b.serviceCode)));
  return json(filtered, 'Pricing catalog retrieved', 200, { count: filtered.length });
}

async function handlePricingUpdate(request: Request, env: AdminEnv, id: string): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) throw serviceError(400, 'BAD_REQUEST', 'Provide a JSON patch body');
  const store = db(env);
  const current = await store.getDocument('pricingCatalog', id);
  if (!current) throw serviceError(404, 'PRICING_NOT_FOUND', `Pricing item "${id}" was not found`);
  const patch: Record<string, unknown> = {};
  if (typeof body.serviceName === 'string') patch.serviceName = body.serviceName;
  if (typeof body.description === 'string') patch.description = body.description;
  if (typeof body.providerCost === 'number') patch.providerCost = roundMoney(body.providerCost, 4);
  if (typeof body.sellingPrice === 'number') patch.sellingPrice = roundMoney(body.sellingPrice, 2);
  if (typeof body.taxRatePercent === 'number') patch.taxRatePercent = body.taxRatePercent;
  if (typeof body.includedAllowance === 'number') patch.includedAllowance = body.includedAllowance;
  if (typeof body.overagePrice === 'number') patch.overagePrice = roundMoney(body.overagePrice, 4);
  if (typeof body.overageUnitQuantity === 'number') patch.overageUnitQuantity = body.overageUnitQuantity;
  if (typeof body.billingBasis === 'string') patch.billingBasis = body.billingBasis;
  if (typeof body.chargeOnProviderError === 'boolean') patch.chargeOnProviderError = body.chargeOnProviderError;
  if (typeof body.active === 'boolean') patch.active = body.active;
  if (typeof body.effectiveDate === 'string') patch.effectiveDate = body.effectiveDate;
  if (body.expiryDate === null || typeof body.expiryDate === 'string') patch.expiryDate = body.expiryDate;
  if (Object.keys(patch).length === 0) throw serviceError(400, 'BAD_REQUEST', 'No updatable fields provided');
  const now = new Date().toISOString();
  const nextVersion = Number(current.pricingVersion ?? 1) + 1;
  const updated = { ...current, ...patch, pricingVersion: nextVersion, updatedAt: now };
  await store.patchDocument('pricingCatalog', id, { ...patch, pricingVersion: nextVersion, updatedAt: now });
  const historyId = randomId('prh');
  await store.createDocument('pricingHistory', historyId, {
    id: historyId,
    pricingId: id,
    serviceCode: String(current.serviceCode),
    pricingVersion: nextVersion,
    action: patch.active === false ? 'deactivated' : 'updated',
    reason: typeof body.reason === 'string' && body.reason ? body.reason : 'Admin updated pricing configuration',
    snapshot: updated,
    changedAt: now,
  });
  return json(updated, 'Pricing updated');
}

async function handlePricingCreate(request: Request, env: AdminEnv): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) throw serviceError(400, 'BAD_REQUEST', 'Provide a JSON body');
  const level = typeof body.level === 'string' ? body.level.trim() : '';
  const serviceCode = typeof body.serviceCode === 'string' ? body.serviceCode.trim() : '';
  const serviceName = typeof body.serviceName === 'string' ? body.serviceName.trim() : '';
  const category = body.category === 'email' ? 'email' : 'subscription';
  const sellingPrice = Number(body.sellingPrice);
  if (!level || !serviceCode || !serviceName) {
    throw serviceError(400, 'BAD_REQUEST', 'level, serviceCode, and serviceName are required');
  }
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
    throw serviceError(400, 'BAD_REQUEST', 'sellingPrice must be a non-negative number');
  }
  const id = `${level}_${serviceCode}`.toLowerCase();
  const store = db(env);
  const existing = await store.getDocument('pricingCatalog', id);
  if (existing) throw serviceError(409, 'PRICING_EXISTS', `Price "${id}" already exists; update it instead`);
  const now = new Date().toISOString();
  const row = {
    id,
    category,
    level,
    serviceCode,
    serviceName,
    sellingPrice: roundMoney(sellingPrice, 2),
    overagePrice: roundMoney(sellingPrice, 4),
    providerCost: 0,
    customerCurrency: 'KES',
    pricingVersion: 1,
    active: true,
    updatedAt: now,
  };
  await store.createDocument('pricingCatalog', id, row);
  const historyId = randomId('prh');
  await store.createDocument('pricingHistory', historyId, {
    id: historyId,
    pricingId: id,
    serviceCode,
    pricingVersion: 1,
    action: 'created',
    reason:
      typeof body.reason === 'string' && body.reason ? body.reason : 'Admin set the initial price',
    snapshot: row,
    changedAt: now,
  });
  return json(row, 'Price created', 201);
}

async function handlePricingHistory(request: Request, env: AdminEnv): Promise<Response> {
  const url = new URL(request.url);
  const serviceCode = url.searchParams.get('serviceCode');
  const filters = serviceCode ? [{ field: 'serviceCode', op: 'EQUAL' as const, value: serviceCode }] : [];
  const items = await db(env).runQuery('pricingHistory', filters, 100);
  items.sort((a, b) => String(b.changedAt).localeCompare(String(a.changedAt)));
  return json(items, 'Pricing history retrieved', 200, { count: items.length });
}

async function handleEmailUsage(request: Request, env: AdminEnv): Promise<Response> {
  const url = new URL(request.url);
  const period = url.searchParams.get('period') ?? new Date().toISOString().slice(0, 7);
  const institutionId = url.searchParams.get('institutionId');
  if (!/^\d{4}-\d{2}$/.test(period)) throw serviceError(400, 'BAD_REQUEST', 'period must be YYYY-MM');
  const store = db(env);
  const filters: Array<{ field: string; op: 'EQUAL' | 'IN'; value: unknown }> = [
    { field: 'period', op: 'EQUAL', value: period },
    { field: 'serviceCode', op: 'IN', value: EMAIL_SERVICE_CODES },
  ];
  if (institutionId) filters.push({ field: 'institutionId', op: 'EQUAL', value: institutionId });
  const usage = await store.runQuery('usageMonthly', filters, 500);
  const catalog = await store.listDocuments('pricingCatalog', 200);
  const priceOf = (code: string) => {
    const item = catalog.find((c) => String(c.serviceCode) === code);
    return { sellingPrice: Number(item?.sellingPrice ?? 0), currency: String(item?.customerCurrency ?? 'KES') };
  };
  const rows: Array<Record<string, unknown>> = usage.map((u) => {
    const price = priceOf(String(u.serviceCode));
    const qty = Number(u.chargeableQuantity ?? u.totalQuantity ?? 0);
    return { ...u, unitPrice: price.sellingPrice, currency: price.currency, charge: roundMoney(qty * price.sellingPrice, 2) };
  });
  const totals = {
    sent: 0,
    received: 0,
    charge: 0,
    currency: String(rows[0]?.currency ?? 'KES'),
  };
  for (const r of rows) {
    if (r.serviceCode === 'EMAIL_SENDING') totals.sent += Number(r.chargeableQuantity ?? 0);
    if (r.serviceCode === 'EMAIL_INBOUND_PROCESSING') totals.received += Number(r.chargeableQuantity ?? 0);
    totals.charge = roundMoney(totals.charge + Number(r.charge ?? 0), 2);
  }
  return json({ rows, totals, period }, 'Email usage retrieved', 200, { count: rows.length });
}

async function handleInstitutions(_request: Request, env: AdminEnv): Promise<Response> {
  const items = await db(env).listDocuments('institutions', 500);
  const rows = items.map((i) => ({
    id: String(i.id ?? i.name),
    name: String(i.name ?? i.id ?? 'Unnamed'),
    category: String(i.category ?? 'other'),
    verificationStatus: String(i.verificationStatus ?? 'pending'),
  }));
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return json(rows, 'Institutions retrieved', 200, { count: rows.length });
}

const BILLING_LEVELS = [
  'pre_primary',
  'primary',
  'junior_school',
  'senior_school',
  'tvet',
  'college',
  'university',
  'special_college',
  'other',
];

async function handleInstitutionUpdate(request: Request, env: AdminEnv, id: string): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { category?: unknown } | null;
  const category = typeof body?.category === 'string' ? body.category : '';
  if (!BILLING_LEVELS.includes(category)) {
    throw serviceError(400, 'BAD_REQUEST', `category must be one of: ${BILLING_LEVELS.join(', ')}`);
  }
  const store = db(env);
  const current = await store.getDocument('institutions', id);
  if (!current) throw serviceError(404, 'INSTITUTION_NOT_FOUND', `Institution "${id}" was not found`);
  const now = new Date().toISOString();
  await store.patchDocument('institutions', id, { category, updatedAt: now });
  return json({ ...current, category, updatedAt: now }, `Institution billing level updated to '${category}'`);
}

async function handleBillingPreview(request: Request, env: AdminEnv): Promise<Response> {
  const url = new URL(request.url);
  const institutionId = url.searchParams.get('institutionId') ?? '';
  if (!institutionId) throw serviceError(400, 'BAD_REQUEST', 'institutionId is required');
  const period = url.searchParams.get('period') ?? new Date().toISOString().slice(0, 7);

  if (!env.CORE_API_BASE_URL) {
    const store = db(env);
    const inst = await store.getDocument('institutions', institutionId);
    if (!inst) throw serviceError(404, 'INSTITUTION_NOT_FOUND', `Institution "${institutionId}" was not found`);
    const level = String(inst.category ?? 'other');
    const teacherCount = Number(inst.teacherCount ?? 0);
    const catalog = await store.listDocuments('pricingCatalog', 300);
    if (catalog.length === 0) {
      throw serviceError(503, 'PRICING_NOT_CONFIGURED', 'Pricing catalog is empty; configure pricing before previewing bills');
    }
    const findPrice = (code: string) =>
      catalog.find((c) => String(c.level) === level && String(c.serviceCode) === code) ??
      catalog.find((c) => String(c.serviceCode) === code);

    const priceOf = (code: string): number => {
      const value = Number(findPrice(code)?.sellingPrice);
      if (!Number.isFinite(value)) {
        throw serviceError(503, 'PRICING_NOT_CONFIGURED', `Pricing catalog has no selling price for ${code}`);
      }
      return value;
    };
    const basePrice = priceOf('INSTITUTION_SUBSCRIPTION_MONTHLY');
    const seatPrice = priceOf('TEACHER_SEAT_MONTHLY');
    const sendPrice = priceOf('EMAIL_SENDING');
    const recvPrice = priceOf('EMAIL_INBOUND_PROCESSING');

    const usage = await store.runQuery('usageMonthly', [
      { field: 'period', op: 'EQUAL', value: period },
      { field: 'institutionId', op: 'EQUAL', value: institutionId },
    ]);
    const sentQty = Number(usage.find((u) => u.serviceCode === 'EMAIL_SENDING')?.chargeableQuantity ?? 0);
    const recvQty = Number(usage.find((u) => u.serviceCode === 'EMAIL_INBOUND_PROCESSING')?.chargeableQuantity ?? 0);

    const lines = [
      { serviceCode: 'INSTITUTION_SUBSCRIPTION_MONTHLY', label: `Institution base (${level})`, quantity: 1, charge: roundMoney(basePrice, 2) },
      { serviceCode: 'TEACHER_SEAT_MONTHLY', label: 'Teacher seats', quantity: teacherCount, charge: roundMoney(teacherCount * seatPrice, 2) },
      { serviceCode: 'EMAIL_SENDING', label: 'Outbound email (per 1k)', quantity: sentQty, charge: roundMoney(sentQty * sendPrice, 2) },
      { serviceCode: 'EMAIL_INBOUND_PROCESSING', label: 'Inbound email (per msg)', quantity: recvQty, charge: roundMoney(recvQty * recvPrice, 2) },
    ];
    const total = roundMoney(lines.reduce((sum, l) => sum + l.charge, 0), 2);
    return json(
      {
        teacherCount,
        estimated: false,
        statement: { currency: 'KES', period, total, lines },
      },
      'Institution billing preview retrieved',
    );
  }

  const target =
    `${env.CORE_API_BASE_URL.replace(/\/+$/, '')}/v1/admin/institutions/${encodeURIComponent(institutionId)}/billing-preview` +
    (url.searchParams.get('period') ? `?period=${encodeURIComponent(period)}` : '');
  const incoming = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  const headers: Record<string, string> =
    env.PLATFORM_ADMIN_TOKEN && incoming === env.PLATFORM_ADMIN_TOKEN
      ? { 'x-platform-admin-key': incoming }
      : { Authorization: request.headers.get('authorization') ?? '' };
  const res = await fetch(target, { headers });
  const body = (await res.json().catch(() => null)) as { success?: boolean; data?: unknown; message?: string; error?: { message?: string } } | null;
  if (!res.ok || !body?.success) {
    throw serviceError(res.status, 'UPSTREAM_ERROR', body?.error?.message ?? body?.message ?? 'Billing preview failed');
  }
  return json(body.data, 'Institution billing preview retrieved');
}

async function handleTrashSweep(request: Request, env: AdminEnv): Promise<Response> {
  const url = new URL(request.url);
  if (!env.DOMAINS_API_BASE_URL) {
    throw serviceError(503, 'UPSTREAM_NOT_CONFIGURED', 'DOMAINS_API_BASE_URL is not configured; cannot run the trash sweep');
  }
  const target = `${env.DOMAINS_API_BASE_URL.replace(/\/+$/, '')}/api/v1/admin/email/trash/sweep${url.search}`;
  const res = await fetch(target, {
    method: 'POST',
    headers: { Authorization: request.headers.get('authorization') ?? '' },
  });
  const body = (await res.json().catch(() => null)) as { success?: boolean; data?: unknown; message?: string; error?: { message?: string } } | null;
  if (!res.ok || !body?.success) {
    throw serviceError(res.status, 'UPSTREAM_ERROR', body?.error?.message ?? body?.message ?? 'Trash sweep failed');
  }
  return json(body.data, 'Email trash retention sweep completed');
}

async function handleAdminRequest(request: Request, env: AdminEnv): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/auth/session' && request.method === 'POST') {
        return await exchangeCoreLoginForAdminSession(request, env);
      }
      if (url.pathname === '/api/me' && request.method === 'GET') {
        const identity = await requirePlatformAdmin(request, env);
        return json(identity, 'Admin identity verified');
      }
      if (url.pathname === '/api/pricing' && request.method === 'GET') {
        await requirePlatformAdmin(request, env);
        return handlePricingList(request, env);
      }
      if (url.pathname === '/api/pricing' && request.method === 'POST') {
        await requirePlatformAdmin(request, env);
        return handlePricingCreate(request, env);
      }
      const pricingMatch = url.pathname.match(/^\/api\/pricing\/([^/]+)$/);
      if (pricingMatch && request.method === 'PATCH') {
        await requirePlatformAdmin(request, env);
        return handlePricingUpdate(request, env, decodeURIComponent(pricingMatch[1]));
      }
      if (url.pathname === '/api/pricing/history' && request.method === 'GET') {
        await requirePlatformAdmin(request, env);
        return handlePricingHistory(request, env);
      }
      if (url.pathname === '/api/email-usage' && request.method === 'GET') {
        await requirePlatformAdmin(request, env);
        return handleEmailUsage(request, env);
      }
      if (url.pathname === '/api/institutions' && request.method === 'GET') {
        await requirePlatformAdmin(request, env);
        return handleInstitutions(request, env);
      }
      const institutionMatch = url.pathname.match(/^\/api\/institutions\/([^/]+)$/);
      if (institutionMatch && request.method === 'PATCH') {
        await requirePlatformAdmin(request, env);
        return handleInstitutionUpdate(request, env, decodeURIComponent(institutionMatch[1]));
      }
      if (url.pathname === '/api/billing-preview' && request.method === 'GET') {
        await requirePlatformAdmin(request, env);
        return handleBillingPreview(request, env);
      }
      if (url.pathname === '/api/email/trash-sweep' && request.method === 'POST') {
        await requirePlatformAdmin(request, env);
        return handleTrashSweep(request, env);
      }
      return jsonError(serviceError(404, 'NOT_FOUND', 'Unknown admin endpoint'));
    } catch (err) {
      return jsonError(err);
    }
}

export default {
  async fetch(request: Request, env: AdminEnv): Promise<Response> {
    const origin = request.headers.get('Origin');
    const response = request.method === 'OPTIONS'
      ? new Response(null, { status: 204 })
      : await handleAdminRequest(request, env);

    if (!origin) return response;
    const headers = new Headers(response.headers);
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Request-Id, X-Requested-With');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    headers.set('Vary', 'Origin');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
