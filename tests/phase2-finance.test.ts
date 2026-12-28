import {describe,it,expect} from 'vitest';
import {calculateDiscountAmount,allocateDiscountToService,commissionRuleSpecificity,calculateCommissionAmount,allocateDiscountAcrossServices,classifyPaymentAmounts,calculateOutstandingBalance} from '../lib/salon/finance';

describe('discount calculations',()=>{
 it('calculates percentage discounts with whole-KES rounding',()=>expect(calculateDiscountAmount(600,{discount_type:'percentage',discount_value:10,max_discount_amount:null})).toBe(60));
 it('caps fixed discounts at the configured maximum and gross amount',()=>expect(calculateDiscountAmount(600,{discount_type:'fixed',discount_value:250,max_discount_amount:100})).toBe(100));
 it('does not produce a negative discount for invalid inputs',()=>expect(calculateDiscountAmount(600,{discount_type:'percentage',discount_value:-5,max_discount_amount:null})).toBe(0));
 it('caps the result at gross so the server can reject a zero-net booking',()=>expect(calculateDiscountAmount(600,{discount_type:'percentage',discount_value:100,max_discount_amount:null})).toBe(600));
});

describe('commission discount allocation',()=>{
 it('allocates a discount proportionally across split services',()=>{
  expect(allocateDiscountToService(400,1000,100)).toBe(40);
  expect(allocateDiscountToService(600,1000,100)).toBe(60);
 });
 it('clamps an allocation to its gross service value',()=>expect(allocateDiscountToService(50,100,200)).toBe(50));
});

describe('commission rule precedence',()=>{
 it('prefers branch-and-service, then service, then branch, then salon-wide rules',()=>{
  expect(commissionRuleSpecificity(true,true)).toBeGreaterThan(commissionRuleSpecificity(false,true));
  expect(commissionRuleSpecificity(false,true)).toBeGreaterThan(commissionRuleSpecificity(true,false));
  expect(commissionRuleSpecificity(true,false)).toBeGreaterThan(commissionRuleSpecificity(false,false));
 });
});

describe('commission amount calculations',()=>{
 it('caps fixed commissions at the net service value',()=>expect(calculateCommissionAmount(40,'fixed',100)).toBe(40));
 it('calculates percentage commissions on the net basis',()=>expect(calculateCommissionAmount(540,'percentage',7.66)).toBe(41));
 it('returns zero for an invalid basis or rate',()=>expect(calculateCommissionAmount(0,'fixed',100)).toBe(0));
});

describe('exact split discount allocation',()=>{
 it('allocates rounding remainder so service discounts sum exactly to the appointment discount',()=>{
  const allocations=allocateDiscountAcrossServices([333,333,334],100);
  expect(allocations).toEqual([33,33,34]);
  expect(allocations.reduce((sum,value)=>sum+value,0)).toBe(100);
 });
 it('does not assign discount to zero-value service rows',()=>{
  const allocations=allocateDiscountAcrossServices([0,1,1],1);
  expect(allocations[0]).toBe(0);
  expect(allocations.reduce((sum,value)=>sum+value,0)).toBe(1);
 });
});

describe('financial payment classification',()=>{
 it('counts successful cash as a collection and cash drawer receipt',()=>{
  expect(classifyPaymentAmounts('succeeded','cash',500)).toEqual({collection:500,cashIn:500,refund:0});
 });
 it('records a refunded payment as a refund, not a successful collection',()=>{
  expect(classifyPaymentAmounts('refunded','cash',500)).toEqual({collection:0,cashIn:0,refund:500});
 });
 it('does not count failed or pending payments as collections',()=>{
  expect(classifyPaymentAmounts('failed','mpesa',500)).toEqual({collection:0,cashIn:0,refund:0});
 });
});

describe('outstanding balance calculation',()=>{
 it('does not treat cancelled appointments as receivables',()=>expect(calculateOutstandingBalance('cancelled',600,0)).toBe(0));
 it('does not treat no-show appointments as full-price receivables without a configured no-show charge',()=>expect(calculateOutstandingBalance('no_show',2000,0)).toBe(0));
 it('keeps unpaid active and completed appointments outstanding',()=>{
  expect(calculateOutstandingBalance('pending',600,0)).toBe(600);
  expect(calculateOutstandingBalance('completed',1800,0)).toBe(1800);
 });
 it('subtracts only successful payments and never returns a negative balance',()=>{
  expect(calculateOutstandingBalance('confirmed',600,150)).toBe(450);
  expect(calculateOutstandingBalance('confirmed',600,900)).toBe(0);
 });
});
