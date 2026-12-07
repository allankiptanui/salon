import {createHmac,timingSafeEqual} from 'node:crypto';

export type ResendWebhookHeaders={id:string|null;timestamp:string|null;signature:string|null};

export function verifyResendWebhookSignature(
 payload:string,headers:ResendWebhookHeaders,secret:string,nowSeconds=Math.floor(Date.now()/1000)
):boolean{
 if(!headers.id||!headers.timestamp||!headers.signature||!secret.startsWith('whsec_'))return false;
 const timestamp=Number(headers.timestamp);
 if(!Number.isInteger(timestamp)||Math.abs(nowSeconds-timestamp)>300)return false;
 let key:Buffer;
 try{key=Buffer.from(secret.slice(6),'base64');}catch{return false;}
 if(key.length===0)return false;
 const signedPayload=`${headers.id}.${headers.timestamp}.${payload}`;
 const expected=createHmac('sha256',key).update(signedPayload).digest();
 return headers.signature.split(' ').some(part=>{
  const [version,value]=part.split(',');
  if(version!=='v1'||!value)return false;
  try{
   const supplied=Buffer.from(value,'base64');
   return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
  }catch{return false;}
 });
}
