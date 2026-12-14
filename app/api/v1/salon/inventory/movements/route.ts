import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, dbFail } from '@/lib/api';
import { movementListQuery } from '@/lib/salon/inventory';
import { branchScopeOr403, listMovements, parseQuery } from '@/lib/salon/inventory-server';

// The immutable stock ledger, newest first. Managers/admins only; costs follow the view_cost permission.
export async function GET(req: Request) {
  const g = await guard('inventory:view_ledger');
  if ('res' in g) return g.res;
  const { s } = g;
  const parsed = parseQuery(req, movementListQuery);
  if ('res' in parsed) return parsed.res;
  const q = parsed.data as z.infer<typeof movementListQuery>;
  const scope = branchScopeOr403(s, q.branch);
  if ('res' in scope) return scope.res;
  const result = await listMovements(admin(), s, q, scope.branchIds);
  if (!result.ok) return dbFail(result.error);
  return ok({ ...result.value, page: q.page, pageSize: q.pageSize });
}
