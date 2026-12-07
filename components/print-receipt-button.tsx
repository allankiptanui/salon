'use client';
export function PrintReceiptButton() {
  return <button type="button" className="btn print:hidden" onClick={() => window.print()}>Print receipt</button>;
}
