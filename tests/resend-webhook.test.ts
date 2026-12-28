import {describe,it,expect} from 'vitest';
import {createHmac} from 'node:crypto';
import {verifyResendWebhookSignature} from '../lib/notifications/resend-webhook';

function signed(payload:string,secret='whsec_dGVzdC1zZWNyZXQ=',timestamp=1_800_000_000,id='msg_123'){
 const raw=Buffer.from(secret.slice(6),'base64');
 const signature=createHmac('sha256',raw).update(`${id}.${timestamp}.${payload}`).digest('base64');
 return {id,timestamp:String(timestamp),signature:`v1,${signature}`};
}

describe('Resend webhook signature verification',()=>{
 it('accepts a valid signature for the exact raw body',()=>{
  const payload='{"type":"email.delivered"}';const h=signed(payload);
  expect(verifyResendWebhookSignature(payload,{id:h.id,timestamp:h.timestamp,signature:h.signature},'whsec_dGVzdC1zZWNyZXQ=',1_800_000_000)).toBe(true);
 });
 it('rejects a modified body',()=>{
  const h=signed('{"type":"email.delivered"}');
  expect(verifyResendWebhookSignature('{"type":"email.bounced"}',{id:h.id,timestamp:h.timestamp,signature:h.signature},'whsec_dGVzdC1zZWNyZXQ=',1_800_000_000)).toBe(false);
 });
 it('rejects a stale timestamp',()=>{
  const h=signed('payload',undefined,1_800_000_000);
  expect(verifyResendWebhookSignature('payload',{id:h.id,timestamp:h.timestamp,signature:h.signature},'whsec_dGVzdC1zZWNyZXQ=',1_800_000_301)).toBe(false);
 });
 it('accepts any valid v1 signature during secret rotation',()=>{
  const payload='payload';const h=signed(payload);
  expect(verifyResendWebhookSignature(payload,{id:h.id,timestamp:h.timestamp,signature:`v0,invalid ${h.signature}`},'whsec_dGVzdC1zZWNyZXQ=',1_800_000_000)).toBe(true);
 });
 it('rejects missing headers or malformed secrets',()=>{
  expect(verifyResendWebhookSignature('payload',{id:null,timestamp:'1',signature:'v1,abc'},'whsec_dGVzdC1zZWNyZXQ=',1)).toBe(false);
  expect(verifyResendWebhookSignature('payload',{id:'id',timestamp:'1',signature:'v1,abc'},'invalid',1)).toBe(false);
 });
});
