export interface DocumentStore {
  getDocument(collection: string, id: string): Promise<Record<string, unknown> | null>;
  listDocuments(collection: string, pageSize?: number): Promise<Record<string, unknown>[]>;
  runQuery(
    collection: string,
    filters: Array<{ field: string; op: 'EQUAL' | 'IN'; value: unknown }>,
    limit?: number,
  ): Promise<Record<string, unknown>[]>;
  patchDocument(collection: string, id: string, patch: Record<string, unknown>): Promise<void>;
  createDocument(collection: string, id: string, data: Record<string, unknown>): Promise<void>;
}

const LEVELS: Array<{ level: string; base: number; seat: number; learner: number; emailSend: number; emailRecv: number }> = [
  { level: 'pre_primary', base: 1500, seat: 150, learner: 50, emailSend: 120, emailRecv: 0.2 },
  { level: 'primary', base: 2500, seat: 200, learner: 80, emailSend: 120, emailRecv: 0.2 },
  { level: 'junior_school', base: 3500, seat: 250, learner: 100, emailSend: 100, emailRecv: 0.15 },
  { level: 'senior_school', base: 5000, seat: 300, learner: 120, emailSend: 100, emailRecv: 0.15 },
  { level: 'tvet', base: 6500, seat: 350, learner: 150, emailSend: 90, emailRecv: 0.12 },
  { level: 'college', base: 8000, seat: 400, learner: 180, emailSend: 90, emailRecv: 0.12 },
  { level: 'university', base: 15000, seat: 500, learner: 250, emailSend: 80, emailRecv: 0.1 },
  { level: 'special_college', base: 3000, seat: 200, learner: 80, emailSend: 100, emailRecv: 0.15 },
];

function createSeedData(): Map<string, Map<string, Record<string, unknown>>> {
  const now = new Date().toISOString();
  const currentPeriod = now.slice(0, 7);
  const prevDate = new Date();
  prevDate.setMonth(prevDate.getMonth() - 1);
  const prevPeriod = prevDate.toISOString().slice(0, 7);

  const users = new Map<string, Record<string, unknown>>([
    ['admin_demo', { id: 'admin_demo', email: 'admin@cbcpoint.co.ke', name: 'Platform Admin', isPlatformAdmin: true }],
  ]);

  const pricingCatalog = new Map<string, Record<string, unknown>>();
  for (const l of LEVELS) {
    const entries: Array<[string, string, string, number]> = [
      ['INSTITUTION_SUBSCRIPTION_MONTHLY', 'subscription', 'Institution Base Monthly', l.base],
      ['TEACHER_SEAT_MONTHLY', 'subscription', 'Teacher Seat Monthly', l.seat],
      ['LEARNER_SUBSCRIPTION_MONTHLY', 'subscription', 'Learner Subscription Monthly', l.learner],
      ['EMAIL_SENDING', 'email', 'Outbound Email (per 1k)', l.emailSend],
      ['EMAIL_INBOUND_PROCESSING', 'email', 'Inbound Email (per msg)', l.emailRecv],
    ];
    for (const [serviceCode, category, serviceName, sellingPrice] of entries) {
      const id = `${l.level}_${serviceCode}`.toLowerCase();
      pricingCatalog.set(id, {
        id,
        category,
        level: l.level,
        serviceCode,
        serviceName,
        sellingPrice,
        overagePrice: sellingPrice,
        providerCost: Math.round(sellingPrice * 0.4 * 100) / 100,
        customerCurrency: 'KES',
        pricingVersion: 1,
        active: true,
        updatedAt: now,
      });
    }
  }

  const institutions = new Map<string, Record<string, unknown>>([
    ['inst_makini', { id: 'inst_makini', name: 'Makini Academy', category: 'primary', verificationStatus: 'verified', teacherCount: 34 }],
    ['inst_rift', { id: 'inst_rift', name: 'Rift Valley Senior School', category: 'senior_school', verificationStatus: 'verified', teacherCount: 48 }],
    ['inst_nairobi_tvet', { id: 'inst_nairobi_tvet', name: 'Nairobi Technical Institute', category: 'tvet', verificationStatus: 'verified', teacherCount: 62 }],
    ['inst_kibera_ecde', { id: 'inst_kibera_ecde', name: 'Kibera Early Learning Centre', category: 'pre_primary', verificationStatus: 'pending', teacherCount: 12 }],
    ['inst_coastal_uni', { id: 'inst_coastal_uni', name: 'Coastal University College', category: 'university', verificationStatus: 'verified', teacherCount: 115 }],
  ]);

  const usageMonthly = new Map<string, Record<string, unknown>>([
    [`u_${currentPeriod}_makini_send`, { id: `u_${currentPeriod}_makini_send`, institutionId: 'inst_makini', period: currentPeriod, serviceCode: 'EMAIL_SENDING', chargeableQuantity: 14, totalQuantity: 14 }],
    [`u_${currentPeriod}_makini_recv`, { id: `u_${currentPeriod}_makini_recv`, institutionId: 'inst_makini', period: currentPeriod, serviceCode: 'EMAIL_INBOUND_PROCESSING', chargeableQuantity: 420, totalQuantity: 420 }],
    [`u_${currentPeriod}_rift_send`, { id: `u_${currentPeriod}_rift_send`, institutionId: 'inst_rift', period: currentPeriod, serviceCode: 'EMAIL_SENDING', chargeableQuantity: 28, totalQuantity: 28 }],
    [`u_${currentPeriod}_rift_recv`, { id: `u_${currentPeriod}_rift_recv`, institutionId: 'inst_rift', period: currentPeriod, serviceCode: 'EMAIL_INBOUND_PROCESSING', chargeableQuantity: 890, totalQuantity: 890 }],
    [`u_${currentPeriod}_uni_send`, { id: `u_${currentPeriod}_uni_send`, institutionId: 'inst_coastal_uni', period: currentPeriod, serviceCode: 'EMAIL_SENDING', chargeableQuantity: 85, totalQuantity: 85 }],
    [`u_${currentPeriod}_uni_recv`, { id: `u_${currentPeriod}_uni_recv`, institutionId: 'inst_coastal_uni', period: currentPeriod, serviceCode: 'EMAIL_INBOUND_PROCESSING', chargeableQuantity: 2340, totalQuantity: 2340 }],
    [`u_${prevPeriod}_makini_send`, { id: `u_${prevPeriod}_makini_send`, institutionId: 'inst_makini', period: prevPeriod, serviceCode: 'EMAIL_SENDING', chargeableQuantity: 11, totalQuantity: 11 }],
    [`u_${prevPeriod}_rift_send`, { id: `u_${prevPeriod}_rift_send`, institutionId: 'inst_rift', period: prevPeriod, serviceCode: 'EMAIL_SENDING', chargeableQuantity: 22, totalQuantity: 22 }],
  ]);

  const pricingHistory = new Map<string, Record<string, unknown>>();

  return new Map([
    ['users', users],
    ['pricingCatalog', pricingCatalog],
    ['institutions', institutions],
    ['usageMonthly', usageMonthly],
    ['pricingHistory', pricingHistory],
  ]);
}

class InMemoryDocumentStore implements DocumentStore {
  private readonly collections = createSeedData();

  private col(name: string): Map<string, Record<string, unknown>> {
    let map = this.collections.get(name);
    if (!map) {
      map = new Map();
      this.collections.set(name, map);
    }
    return map;
  }

  async getDocument(collection: string, id: string): Promise<Record<string, unknown> | null> {
    const doc = this.col(collection).get(id);
    return doc ? { ...doc } : null;
  }

  async listDocuments(collection: string, pageSize = 200): Promise<Record<string, unknown>[]> {
    return Array.from(this.col(collection).values()).slice(0, pageSize).map((d) => ({ ...d }));
  }

  async runQuery(
    collection: string,
    filters: Array<{ field: string; op: 'EQUAL' | 'IN'; value: unknown }>,
    limit = 200,
  ): Promise<Record<string, unknown>[]> {
    const items = Array.from(this.col(collection).values());
    const matched = items.filter((doc) =>
      filters.every((f) => {
        const val = doc[f.field];
        if (f.op === 'EQUAL') return val === f.value;
        if (f.op === 'IN' && Array.isArray(f.value)) return f.value.includes(val);
        return false;
      }),
    );
    return matched.slice(0, limit).map((d) => ({ ...d }));
  }

  async patchDocument(collection: string, id: string, patch: Record<string, unknown>): Promise<void> {
    const col = this.col(collection);
    const existing = col.get(id) ?? { id };
    col.set(id, { ...existing, ...patch });
  }

  async createDocument(collection: string, id: string, data: Record<string, unknown>): Promise<void> {
    this.col(collection).set(id, { ...data, id });
  }
}

export const mockStore: DocumentStore = new InMemoryDocumentStore();
