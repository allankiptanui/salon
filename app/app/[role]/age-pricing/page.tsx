import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { AdminAgePricing } from '@/components/admin-age-pricing';

export const dynamic = 'force-dynamic';

export default async function AgePricingPage() {
  const s = await requireRole(['admin']);
  const db = admin();
  const [{data:categories,error:categoryError},{data:services,error:serviceError},{data:branches,error:branchError},{data:variants,error:variantError}] = await Promise.all([
    db.from('salon_age_categories').select('id,category_key,label,min_age,max_age,active').eq('salon_id',s.salonId).order('min_age'),
    db.from('salon_services').select('id,name,branch_id').eq('salon_id',s.salonId).eq('active',true).is('deleted_at',null).order('name'),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).order('name'),
    db.from('service_price_variants').select('id,branch_id,service_id,age_category_id,price,effective_from,effective_to,active').eq('salon_id',s.salonId).order('effective_from',{ascending:false}).limit(500)
  ]);
  if(categoryError||serviceError||branchError||variantError){
    console.error('[age-pricing] load failed:',categoryError?.message,serviceError?.message,branchError?.message,variantError?.message);
    return <><PageHeader title="Age-based pricing"/><p role="alert" className="card text-sm text-danger">Pricing configuration could not be loaded. Refresh or contact support.</p></>;
  }
  return <>
    <PageHeader title="Age-based pricing" description="Configure child/adult age categories and service prices. Changes affect new check-ins and bookings only."/>
    <AdminAgePricing categories={categories??[]} services={services??[]} branches={branches??[]} variants={variants??[]}/>
  </>;
}
