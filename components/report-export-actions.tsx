'use client';
type Metric={label:string;value:string};
type Row={label:string;value:string};
export function ReportExportActions({title,metrics,rows}:{title:string;metrics:Metric[];rows:Row[]}){
 function printPdf(){window.print();}
 function exportPng(){
  const width=1400;const height=260+metrics.length*72+rows.length*54;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)return;
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);
  ctx.fillStyle='#17212b';ctx.font='bold 42px Arial';ctx.fillText(title,70,90);
  ctx.fillStyle='#667085';ctx.font='22px Arial';ctx.fillText('Generated '+new Date().toLocaleString('en-KE'),70,135);
  let y=210;
  for(const m of metrics){ctx.fillStyle='#f4f1eb';ctx.fillRect(70,y-42,width-140,56);ctx.fillStyle='#344054';ctx.font='22px Arial';ctx.fillText(m.label,95,y-6);ctx.fillStyle='#17212b';ctx.font='bold 24px Arial';ctx.textAlign='right';ctx.fillText(m.value,width-95,y-6);ctx.textAlign='left';y+=72;}
  y+=20;
  for(const row of rows){ctx.strokeStyle='#e4e7ec';ctx.beginPath();ctx.moveTo(70,y+14);ctx.lineTo(width-70,y+14);ctx.stroke();ctx.fillStyle='#344054';ctx.font='20px Arial';ctx.fillText(row.label,95,y);ctx.textAlign='right';ctx.fillText(row.value,width-95,y);ctx.textAlign='left';y+=54;}
  canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='salon-report-summary.png';a.click();URL.revokeObjectURL(url);},'image/png');
 }
 return <div className="no-print flex flex-wrap gap-2"><button type="button" className="btn-ghost btn-sm" onClick={printPdf}>Print / Save as PDF</button><button type="button" className="btn-ghost btn-sm" onClick={exportPng}>Export summary PNG</button></div>;
}
