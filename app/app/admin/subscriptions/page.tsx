import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { SubscriptionCatalogAdmin } from '@/components/subscription-catalog-admin';

export const metadata:Metadata={title:'Subscription catalog administration'};
export const dynamic='force-dynamic';

export default async function SubscriptionCatalogAdminPage(){
  const session=await requireRole(['admin']);
  const userDb=await createClient();
  const {data:actor}=await userDb.from('profiles').select('role,suspended_at,deleted_at').eq('id',session.userId).maybeSingle();
  if(actor?.role!=='admin'||actor.suspended_at||actor.deleted_at)redirect('/app/admin');

  const db=admin();
  const [{data:plans},{data:versions},{data:features},{data:featureLinks},{data:events}]=await Promise.all([
    db.from('subscription_plans').select('id,plan_code,plan_name,audience,description,active').order('sort_order').order('created_at'),
    db.from('subscription_plan_versions').select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days,sales_enabled,sales_starts_at,sales_ends_at').order('created_at',{ascending:false}),
    db.from('subscription_features').select('id,feature_key,feature_name,value_type,description,active').order('feature_name'),
    db.from('subscription_plan_version_features').select('id,plan_version_id,feature_id,feature_value'),
    db.from('subscription_catalog_events').select('id,entity_type,entity_id,event_type,actor_user_id,event_data,created_at').order('created_at',{ascending:false}).limit(50)
  ]);
  return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
    <PageHeader title="Subscription catalog" description="Configure monthly and annual plans, typed entitlements and sales availability. Creating a plan does not charge providers or start subscriptions."/>
    <SubscriptionCatalogAdmin plans={plans??[]} versions={versions??[]} features={features??[]} featureLinks={featureLinks??[]} events={events??[]}/>
  </main>;
}
