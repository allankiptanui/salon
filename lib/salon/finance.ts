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

export function allocateDiscountAcrossServices(grossAmounts:number[],totalDiscount:number):number[]{
  const safeGross=grossAmounts.map(value=>Number.isFinite(value)&&value>0?value:0);
  const totalGross=safeGross.reduce((sum,value)=>sum+value,0);
  if(totalGross<=0||!Number.isFinite(totalDiscount)||totalDiscount<=0)return safeGross.map(()=>0);
  const raw=safeGross.map(value=>totalDiscount*value/totalGross);
  const allocations=raw.map(value=>Math.floor(value));
  let remainder=Math.max(0,Math.round(totalDiscount)-allocations.reduce((sum,value)=>sum+value,0));
  const order=raw.map((value,index)=>({index,fraction:value-Math.floor(value),gross:safeGross[index]}))
    .filter(x=>x.gross>0).sort((a,b)=>b.fraction-a.fraction||b.gross-a.gross||a.index-b.index);
  for(const item of order){if(remainder<=0)break;allocations[item.index]+=1;remainder--;}
  return allocations.map((value,index)=>Math.min(safeGross[index],value));
}

export function calculateOutstandingBalance(appointmentStatus:string,price:number,successfulPayments:number):number{
  if(appointmentStatus==='cancelled'||appointmentStatus==='no_show')return 0;
  const safePrice=Number.isFinite(price)&&price>0?price:0;
  const safePaid=Number.isFinite(successfulPayments)&&successfulPayments>0?successfulPayments:0;
  return Math.max(0,safePrice-safePaid);
}

export function classifyPaymentAmounts(status:string,provider:string,amount:number){
  const safeAmount=Number.isFinite(amount)&&amount>0?amount:0;
  const settled=status==='succeeded';
  return {
    collection:settled?safeAmount:0,
    cashIn:settled&&provider==='cash'?safeAmount:0,
    refund:status==='refunded'?safeAmount:0
  };
}
