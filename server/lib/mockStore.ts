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

/**
 * Local-development fallback store. It intentionally starts EMPTY — no demo
 * users, schools, prices, or usage — so local screens never show fake data.
 * Point local runs at Firestore for real data, or authenticate with the
 * PLATFORM_ADMIN_TOKEN break-glass token (no user lookup required).
 */
function createSeedData(): Map<string, Map<string, Record<string, unknown>>> {
  return new Map([
    ['users', new Map()],
    ['pricingCatalog', new Map()],
    ['institutions', new Map()],
    ['usageMonthly', new Map()],
    ['pricingHistory', new Map()],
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
