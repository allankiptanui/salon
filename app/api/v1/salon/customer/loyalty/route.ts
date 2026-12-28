import { randomBytes } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

export async function GET(){
 const g=await authed();if('res' in g)return g.res;
 if(g.s.role!=='customer')return fail(403,'forbidden','Customer rewards are available to customer accounts.');
 const db=admin();
 let {data:code,error:codeError}=await db.from('customer_referral_codes').select('code').eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).maybeSingle();
 if(codeError)return dbFail(codeError);
 if(!code){
  const generated='SALON-'+randomBytes(4).toString('hex').toUpperCase();
  const {data:newCode,error}=await db.from('customer_referral_codes').upsert({salon_id:g.s.salonId,customer_id:g.s.userId,code:generated,active:true},{onConflict:'salon_id,customer_id'}).select('code').single();
  if(error)return dbFail(error);code=newCode;
 }
 const [{data:account,error:accountError},{data:transactions,error:transactionsError},{data:referrals,error:referralsError}] = await Promise.all([
  db.from('customer_loyalty_accounts').select('points_balance,lifetime_points,tier').eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).maybeSingle(),
  db.from('customer_loyalty_transactions').select('points,source,description,created_at').eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).order('created_at',{ascending:false}).limit(50),
  db.from('customer_referrals').select('status,created_at,rewarded_at').eq('salon_id',g.s.salonId).eq('referrer_id',g.s.userId).order('created_at',{ascending:false}).limit(50)
 ]);
 if(accountError||transactionsError||referralsError)return dbFail(accountError??transactionsError??referralsError);
 return ok({code:code?.code??null,balance:account?.points_balance??0,lifetime:account?.lifetime_points??0,tier:account?.tier??'member',transactions:transactions??[],referrals:referrals??[]});
}
