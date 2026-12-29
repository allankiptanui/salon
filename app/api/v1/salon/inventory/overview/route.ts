import { z } from 'zod';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';
import { InventoryReadError, loadInventoryReadModel } from '@/lib/salon/inventory-read';

const querySchema = z.object({
  branchId: z.string().uuid().optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1)
});

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (!['staff', 'receptionist', 'manager', 'admin'].includes(session.role)) {
    return fail(403, 'forbidden', 'Inventory is not available for this account.');
  }
  if (!(await rateLimit(`${session.userId}:inventory-read`, 60, 60_000))) {
    return fail(429, 'rate_limited', 'Too many inventory requests. Slow down.');
  }
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return fail(400, 'invalid_query', 'Check the inventory filters.');
  try {
    return ok(await loadInventoryReadModel(session, {
      branchId: parsed.data.branchId,
      search: parsed.data.q,
      page: parsed.data.page
    }));
  } catch (error) {
    if (error instanceof InventoryReadError) {
      if (error.code === 'inventory_branch_forbidden' || error.code === 'inventory_forbidden') {
        return fail(403, error.code, 'You do not have inventory access for this branch.');
      }
    }
    console.error('[inventory-read] overview failed');
    return fail(500, 'inventory_unavailable', 'Inventory could not be loaded. Please try again.');
  }
}
