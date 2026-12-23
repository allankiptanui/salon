import { NextResponse } from 'next/server';
import { requirePlatformCapability } from '@/lib/platform-capabilities';
import { admin } from '@/lib/supabase/admin';

export const runtime='nodejs';
export const dynamic='force-dynamic';

export async function GET(_request:Request,{params}:{params:Promise<{verificationId:string}>}){
  await requirePlatformCapability('marketplace_moderator');
  const {verificationId}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(verificationId)){
    return NextResponse.json({error:'Invalid verification reference.'},{status:400});
  }

  const db=admin();
  const {data:verification,error:verificationError}=await db.from('professional_verifications')
    .select('id,status').eq('id',verificationId).in('status',['submitted','under_review']).maybeSingle();
  if(verificationError||!verification)return NextResponse.json({error:'Verification is no longer awaiting review.'},{status:404});

  const {data:documents,error:documentsError}=await db.from('professional_verification_documents')
    .select('id,storage_path,document_kind,mime_type,file_size_bytes')
    .eq('verification_id',verificationId);
  if(documentsError)return NextResponse.json({error:'Verification documents could not be loaded.'},{status:500});

  const signed=await Promise.all((documents??[]).map(async document=>{
    const {data,error}=await db.storage.from('professional-verification').createSignedUrl(document.storage_path,300);
    if(error||!data?.signedUrl)return null;
    return {id:document.id,document_kind:document.document_kind,mime_type:document.mime_type,file_size_bytes:document.file_size_bytes,signed_url:data.signedUrl};
  }));
  return NextResponse.json({documents:signed.filter(Boolean)},{headers:{'Cache-Control':'private, no-store'}});
}
