export type DiscountCalculationRule={discount_type:'percentage'|'fixed';discount_value:number;max_discount_amount:number|null};

export function calculateDiscountAmount(gross:number,rule:DiscountCalculationRule):number{
  if(!Number.isFinite(gross)||gross<=0||!Number.isFinite(rule.discount_value)||rule.discount_value<=0)return 0;
  const raw=rule.discount_type==='percentage'?Math.round(gross*rule.discount_value/100):Math.round(rule.discount_value);
  const capped=rule.max_discount_amount===null?raw:Math.min(raw,rule.max_discount_amount);
  return Math.max(0,Math.min(gross,capped));
}

export function allocateDiscountToService(grossService:number,totalGross:number,totalDiscount:number):number{
  if(!Number.isFinite(grossService)||!Number.isFinite(totalGross)||totalGross<=0||!Number.isFinite(totalDiscount)||totalDiscount<=0)return 0;
  return Math.max(0,Math.min(grossService,Math.round(totalDiscount*grossService/totalGross)));
}

export function commissionRuleSpecificity(branchScoped:boolean,serviceScoped:boolean):number{
  if(branchScoped&&serviceScoped)return 4;
  if(serviceScoped)return 3;
  if(branchScoped)return 2;
  return 1;
}

export function calculateCommissionAmount(netBasis:number,calculation:'fixed'|'percentage',rate:number):number{
  if(!Number.isFinite(netBasis)||netBasis<=0||!Number.isFinite(rate)||rate<=0)return 0;
  const amount=calculation==='fixed'?Math.round(rate):Math.round(netBasis*rate/100);
  return Math.max(0,Math.min(netBasis,amount));
}
