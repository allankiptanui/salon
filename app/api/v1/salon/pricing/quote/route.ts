import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';
import { resolveServicePrice } from '@/lib/salon/age-pricing';

export async function GET(req: Request) {
  const g = await guard('appointment:book', { limit: 60 });
  if ('res' in g) return g.res;
  const params = new URL(req.url).searchParams;
  const branchId = params.get('branch') ?? '';
  const serviceId = params.get('service') ?? '';
  const ageValue = params.get('age');
  const age = ageValue === null || !/^\\d{1,3}$/.test(ageValue) ? Number.NaN : Number(ageValue);
  if (!/^[0-9a-f-]{36}$/i.test(branchId) || !/^[0-9a-f-]{36}$/i.test(serviceId) || !Number.isInteger(age) || age < 0 || age > 120) {
    return fail(400, 'invalid_quote_request', 'Choose a valid branch, service and recipient age.');
  }
  const db = admin();
  const [{data:branch,error:branchError},{data:service,error:serviceError},{data:categoryRows,error:categoryError},{data:variantRows,error:variantError}] = await Promise.all([
    db.from('salon_branches').select('id').eq('id',branchId).eq('salon_id',g.s.salonId).eq('active',true).maybeSingle(),
    db.from('salon_services').select('id,price,branch_id').eq('id',serviceId).eq('salon_id',g.s.salonId).eq('active',true).is('deleted_at',null).maybeSingle(),
    db.from('salon_age_categories').select('id,category_key,label,min_age,max_age,active').eq('salon_id',g.s.salonId).eq('active',true),
    db.from('service_price_variants').select('branch_id,age_category_id,price,active,effective_from,effective_to').eq('salon_id',g.s.salonId).eq('service_id',serviceId).eq('active',true)
  ]);
  if(branchError||serviceError||categoryError||variantError)return dbFail(branchError??serviceError??categoryError??variantError);
  if(!branch||!service||(service.branch_id&&service.branch_id!==branchId))return fail(404,'service_unavailable','That service is not available at this branch.');
  const categories=(categoryRows??[]).map((row:any)=>({id:row.id,key:row.category_key,minAge:row.min_age,maxAge:row.max_age,active:row.active}));
  const variants=(variantRows??[]).map((row:any)=>({branchId:row.branch_id,categoryId:row.age_category_id,price:row.price,active:row.active,startsOn:row.effective_from,endsOn:row.effective_to}));
  const resolved=resolveServicePrice({age,branchId,basePrice:service.price,categories,variants});
  if(!resolved)return fail(409,'age_price_not_configured','The salon has not configured a valid price for this age and service. Please ask reception for assistance.');
  const category=categoryRows?.find((row:any)=>row.id===resolved.category.id);
  return ok({price:resolved.price,currency:'KES',categoryKey:resolved.category.key,categoryLabel:category?.label??resolved.category.key,source:resolved.source});
}
