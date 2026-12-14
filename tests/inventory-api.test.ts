// Route-level tests for the inventory API with a mocked session and a recording fake database.
// They prove authentication, role enforcement, branch scoping, input validation, and that identity
// (salon, actor) always comes from the server session and never from the request body.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ ok: true }), limited: async () => false }));
const state = vi.hoisted(() => ({ session: null as unknown, db: null as unknown }));
vi.mock('@/lib/session', () => ({ getSession: async () => state.session }));
vi.mock('@/lib/supabase/admin', () => ({ admin: () => state.db }));

import { GET as productsGET, POST as productsPOST } from '../app/api/v1/salon/inventory/products/route';
import { GET as productGET } from '../app/api/v1/salon/inventory/products/[id]/route';
import { POST as adjustPOST } from '../app/api/v1/salon/inventory/adjustments/route';
import { POST as transferPOST } from '../app/api/v1/salon/inventory/transfers/route';
import { GET as movementsGET } from '../app/api/v1/salon/inventory/movements/route';
import { GET as stockGET } from '../app/api/v1/salon/inventory/stock/route';
import { POST as locationsPOST } from '../app/api/v1/salon/inventory/locations/route';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SALON = U(100), USER = U(200), A1 = U(1), A2 = U(2), LOC_A1 = U(11), LOC_A2 = U(12), PROD = U(21);
const KEY = 'idem-key-0001';

type Call = { table?: string; method: string; args: unknown[] };
function fakeDb(tables: Record<string, unknown>, rpc?: (name: string, args: Record<string, unknown>) => { data?: unknown; error?: { message: string } | null }) {
  const calls: Call[] = [];
  const chain = (table: string) => {
    const result = () => {
      const v = tables[table];
      return { data: v === undefined ? [] : v, error: null, count: Array.isArray(v) ? v.length : 1 };
    };
    const single = () => { const v = tables[table]; return Promise.resolve({ data: Array.isArray(v) ? (v[0] ?? null) : (v ?? null), error: null }); };
    const proxy: Record<string, unknown> = new Proxy({}, {
      get(_t, prop: string) {
        if (prop === 'then') return (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
        if (prop === 'maybeSingle' || prop === 'single') return () => { calls.push({ table, method: prop, args: [] }); return single(); };
        return (...args: unknown[]) => { calls.push({ table, method: prop, args }); return proxy; };
      }
    });
    return proxy;
  };
  const db = {
    from: (table: string) => { calls.push({ table, method: 'from', args: [] }); return chain(table); },
    rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ method: 'rpc', args: [name, args] }); return { data: null, error: null, ...(rpc?.(name, args) ?? {}) }; }
  };
  return { db, calls, rpcCalls: () => calls.filter((c) => c.method === 'rpc') };
}

const session = (role: string, branchIds = [A1]) => ({ userId: USER, email: 'u@example.com', fullName: 'U', role, authority: role, salonId: SALON, branchId: branchIds[0] ?? null, branchIds });
const use = (role: string | null, tables: Record<string, unknown> = {}, rpc?: Parameters<typeof fakeDb>[1], branchIds = [A1]) => {
  state.session = role ? session(role, branchIds) : null;
  const f = fakeDb(tables, rpc); state.db = f.db; return f;
};
const post = (url: string, body: unknown) => new Request(`http://localhost${url}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const get = (url: string) => new Request(`http://localhost${url}`);
const json = async (r: Response) => r.json() as Promise<{ data?: any; error?: { code: string; message: string } }>;
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const productRow = { id: PROD, sku: 'TRT-1', name: 'Repair mask', unit_of_measure: 'each', product_type: 'both', purchase_cost_minor: 10000, retail_price_minor: 25000, reorder_level: '5', active: true };
const adjustBody = { locationId: LOC_A1, productId: PROD, type: 'wastage', quantity: '3', reason: 'Spilled during mixing', idempotencyKey: KEY };
const transferBody = { fromLocationId: LOC_A1, toLocationId: LOC_A2, productId: PROD, quantity: '4', reason: 'Restock branch two', idempotencyKey: KEY };

beforeEach(() => { state.session = null; state.db = null; });

describe('authentication', () => {
  it('rejects anonymous callers on every inventory endpoint without touching the database', async () => {
    const f = use(null);
    const responses = await Promise.all([
      productsGET(get('/x')), productsPOST(post('/x', {})), productGET(get('/x'), ctx(PROD)), stockGET(get('/x')),
      movementsGET(get('/x')), adjustPOST(post('/x', adjustBody)), transferPOST(post('/x', transferBody)), locationsPOST(post('/x', {}))
    ]);
    for (const r of responses) expect(r.status).toBe(401);
    expect(f.calls).toHaveLength(0);
  });
});

describe('role enforcement (server side)', () => {
  it('customers cannot read inventory', async () => {
    use('customer');
    expect((await productsGET(get('/x'))).status).toBe(403);
    expect((await stockGET(get('/x'))).status).toBe(403);
  });
  it('reception and stylists cannot create products, adjust, transfer, read the ledger, or create locations', async () => {
    for (const role of ['receptionist', 'staff']) {
      const f = use(role);
      expect((await productsPOST(post('/x', { sku: 'S', name: 'Name', unitOfMeasure: 'each', productType: 'retail' }))).status, `${role} create`).toBe(403);
      expect((await adjustPOST(post('/x', adjustBody))).status, `${role} adjust`).toBe(403);
      expect((await transferPOST(post('/x', transferBody))).status, `${role} transfer`).toBe(403);
      expect((await movementsGET(get('/x'))).status, `${role} ledger`).toBe(403);
      expect((await locationsPOST(post('/x', { branchId: A1, name: 'Stockroom' }))).status, `${role} location`).toBe(403);
      expect(f.rpcCalls(), role).toHaveLength(0);
      expect(f.calls.filter((c) => c.method === 'insert'), role).toHaveLength(0);
    }
  });
  it('reception and stylists can view availability', async () => {
    for (const role of ['receptionist', 'staff']) {
      use(role, { inventory_products: [], inventory_stock_balances: [] });
      expect((await productsGET(get('/x'))).status, role).toBe(200);
    }
  });
});

describe('product visibility and cost redaction', () => {
  it('limits stylists to backbar products and reception to retail products, and hides costs from both', async () => {
    for (const [role, types] of [['staff', ['backbar', 'both']], ['receptionist', ['retail', 'both']]] as const) {
      const f = use(role, { inventory_products: [productRow], inventory_stock_balances: [] });
      const res = await productsGET(get('/x'));
      expect(res.status).toBe(200);
      const filter = f.calls.find((c) => c.table === 'inventory_products' && c.method === 'in' && c.args[0] === 'product_type');
      expect(filter?.args[1], role).toEqual(types);
      const item = (await json(res)).data.items[0];
      expect(item, role).not.toHaveProperty('purchase_cost_minor');
      expect(item, role).not.toHaveProperty('value_minor');
      expect(item.retail_price_minor, role).toBe(25000);
    }
  });
  it('shows costs to managers', async () => {
    use('manager', { inventory_products: [productRow], inventory_stock_balances: [], inventory_branch_costs: [] });
    const item = (await json(await productsGET(get('/x')))).data.items[0];
    expect(item.purchase_cost_minor).toBe(10000);
  });
  it('reports a product outside the role\'s visible types as not found, not forbidden', async () => {
    const f = use('receptionist', { inventory_products: null });
    const res = await productGET(get('/x'), ctx(PROD));
    expect(res.status).toBe(404);
    expect(f.calls.find((c) => c.method === 'in' && c.args[0] === 'product_type')?.args[1]).toEqual(['retail', 'both']);
  });
  it('rejects a malformed product id without querying', async () => {
    const f = use('manager');
    expect((await productGET(get('/x'), ctx('not-a-uuid'))).status).toBe(404);
    expect(f.calls).toHaveLength(0);
  });
});

describe('branch scoping', () => {
  it('refuses a branch filter outside the session\'s branches', async () => {
    const f = use('manager');
    expect((await productsGET(get(`/x?branch=${A2}`))).status).toBe(403);
    expect((await stockGET(get(`/x?branch=${A2}`))).status).toBe(403);
    expect((await movementsGET(get(`/x?branch=${A2}`))).status).toBe(403);
    expect(f.calls.filter((c) => c.table?.startsWith('inventory_'))).toHaveLength(0);
  });
  it('scopes the ledger query to the caller\'s own branches', async () => {
    const f = use('manager', { inventory_movements: [], inventory_products: [], profiles: [] });
    expect((await movementsGET(get('/x'))).status).toBe(200);
    const scope = f.calls.find((c) => c.table === 'inventory_movements' && c.method === 'in' && c.args[0] === 'branch_id');
    expect(scope?.args[1]).toEqual([A1]);
    expect(f.calls.find((c) => c.table === 'inventory_movements' && c.method === 'eq' && c.args[0] === 'salon_id')?.args[1]).toBe(SALON);
  });
  it('forbids adjusting stock at a location in an unassigned branch and never calls the database function', async () => {
    const f = use('manager', { inventory_locations: { id: LOC_A2, branch_id: A2 } });
    const res = await adjustPOST(post('/x', { ...adjustBody, locationId: LOC_A2 }));
    expect(res.status).toBe(403);
    expect((await json(res)).error?.code).toBe('branch_forbidden');
    expect(f.rpcCalls()).toHaveLength(0);
  });
  it('treats a location from another salon (not found in this salon) as forbidden', async () => {
    const f = use('manager', { inventory_locations: null });
    expect((await adjustPOST(post('/x', adjustBody))).status).toBe(403);
    expect(f.rpcCalls()).toHaveLength(0);
  });
  it('only lets users create locations in branches they are assigned to', async () => {
    const f = use('manager');
    expect((await locationsPOST(post('/x', { branchId: A2, name: 'Colour station' }))).status).toBe(403);
    expect(f.calls.filter((c) => c.method === 'insert')).toHaveLength(0);
  });
  it('requires a transfer source in an assigned branch', async () => {
    const f = use('manager', { inventory_locations: { id: LOC_A2, branch_id: A2 } });
    expect((await transferPOST(post('/x', { ...transferBody, fromLocationId: LOC_A2, toLocationId: LOC_A1 }))).status).toBe(403);
    expect(f.rpcCalls()).toHaveLength(0);
  });
});

describe('identity comes from the session, never the request', () => {
  it('rejects bodies that try to supply salon, branch or actor identity', async () => {
    const f = use('manager', { inventory_locations: { id: LOC_A1, branch_id: A1 } });
    for (const extra of [{ salonId: U(999) }, { salon_id: U(999) }, { actorId: U(999) }, { branchId: A2 }]) {
      expect((await adjustPOST(post('/x', { ...adjustBody, ...extra }))).status, JSON.stringify(extra)).toBe(400);
      expect((await transferPOST(post('/x', { ...transferBody, ...extra }))).status, JSON.stringify(extra)).toBe(400);
    }
    expect((await productsPOST(post('/x', { sku: 'S1', name: 'Name', unitOfMeasure: 'each', productType: 'retail', salon_id: U(999) }))).status).toBe(400);
    expect(f.rpcCalls()).toHaveLength(0);
  });
  it('passes the session user and salon, and a server-derived negative quantity, to the adjustment function', async () => {
    const f = use('manager', { inventory_locations: { id: LOC_A1, branch_id: A1 } }, () => ({ data: { movement_id: U(300), balance_after: 7, replayed: false } }));
    const res = await adjustPOST(post('/x', adjustBody));
    expect(res.status).toBe(201);
    const [name, args] = f.rpcCalls()[0].args as [string, Record<string, unknown>];
    expect(name).toBe('record_inventory_stock_change_for_salon');
    expect(args).toMatchObject({ p_actor: USER, p_salon: SALON, p_location: LOC_A1, p_product: PROD, p_type: 'wastage', p_delta: '-3', p_unit_cost: null, p_reason: 'Spilled during mixing', p_key: KEY });
  });
  it('passes the session identity to the transfer function', async () => {
    const f = use('admin', { inventory_locations: { id: LOC_A1, branch_id: A1 } }, () => ({ data: { transfer_id: U(301), replayed: false } }));
    expect((await transferPOST(post('/x', transferBody))).status).toBe(201);
    const [name, args] = f.rpcCalls()[0].args as [string, Record<string, unknown>];
    expect(name).toBe('transfer_inventory_stock_for_salon');
    expect(args).toMatchObject({ p_actor: USER, p_salon: SALON, p_from_location: LOC_A1, p_to_location: LOC_A2, p_quantity: '4', p_key: KEY });
  });
  it('creates products in the session salon with the session user as creator', async () => {
    const f = use('manager', { inventory_products: productRow, inventory_categories: { id: U(50) } });
    const res = await productsPOST(post('/x', { sku: 'TRT-1', name: 'Repair mask', unitOfMeasure: 'each', productType: 'both', purchaseCostMinor: 10000, categoryId: U(50) }));
    expect(res.status).toBe(201);
    const insert = f.calls.find((c) => c.table === 'inventory_products' && c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({ salon_id: SALON, created_by: USER, updated_by: USER, sku: 'TRT-1', purchase_cost_minor: 10000 });
  });
  it('rejects a category that is not an active category of this salon', async () => {
    const f = use('manager', { inventory_categories: null });
    const res = await productsPOST(post('/x', { sku: 'S1', name: 'Name', unitOfMeasure: 'each', productType: 'retail', categoryId: U(50) }));
    expect(res.status).toBe(400);
    expect((await json(res)).error?.code).toBe('invalid_category');
    expect(f.calls.filter((c) => c.method === 'insert')).toHaveLength(0);
  });
});

describe('input validation and error mapping', () => {
  it('rejects adjustments missing a reason or with bad quantities before the database function runs', async () => {
    const f = use('manager', { inventory_locations: { id: LOC_A1, branch_id: A1 } });
    for (const bad of [{ reason: '' }, { quantity: '0' }, { quantity: '-2' }, { quantity: '1.2345' }, { idempotencyKey: 'short' }, { type: 'sale' }, { productId: 'nope' }]) {
      expect((await adjustPOST(post('/x', { ...adjustBody, ...bad }))).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await adjustPOST(new Request('http://localhost/x', { method: 'POST', body: 'not json' }))).status).toBe(400);
    expect(f.rpcCalls()).toHaveLength(0);
  });
  it('maps database exceptions to friendly HTTP errors without leaking internals', async () => {
    use('manager', { inventory_locations: { id: LOC_A1, branch_id: A1 } }, () => ({ error: { message: 'insufficient_stock' } }));
    const res = await adjustPOST(post('/x', adjustBody));
    expect(res.status).toBe(409);
    const body = await json(res);
    expect(body.error?.message).toMatch(/not enough stock/i);

    use('manager', { inventory_locations: { id: LOC_A1, branch_id: A1 } }, () => ({ error: { message: 'idempotency_conflict' } }));
    expect((await adjustPOST(post('/x', adjustBody))).status).toBe(409);

    use('manager', { inventory_locations: { id: LOC_A1, branch_id: A1 } }, () => ({ error: { message: 'relation "inventory_secret_table" does not exist at character 14' } }));
    const leaked = await adjustPOST(post('/x', adjustBody));
    expect(leaked.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(await json(leaked))).not.toContain('inventory_secret_table');
  });
  it('answers 200 for a replayed request and 201 for a new one', async () => {
    use('manager', { inventory_locations: { id: LOC_A1, branch_id: A1 } }, () => ({ data: { movement_id: U(300), replayed: true } }));
    expect((await adjustPOST(post('/x', adjustBody))).status).toBe(200);
  });
  it('rejects malformed list filters', async () => {
    use('manager');
    expect((await productsGET(get('/x?pageSize=9999'))).status).toBe(400);
    expect((await movementsGET(get('/x?type=refund'))).status).toBe(400);
  });
  it('does not let a search term inject filter syntax', async () => {
    const f = use('manager', { inventory_products: [], inventory_stock_balances: [], inventory_branch_costs: [] });
    await productsGET(get('/x?q=' + encodeURIComponent('a,id.eq.1)or(salon_id.neq.x')));
    const or = f.calls.find((c) => c.method === 'or');
    expect(String(or?.args[0])).not.toMatch(/\)or\(|,id\.eq\.1/);
  });
});
