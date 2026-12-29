'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

type Tone = 'success' | 'error';
type Item = { id: number; text: string; tone: Tone };
const Context = createContext<{ toast: (text: string, tone?: Tone) => void }>({ toast: () => undefined });
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const toast = useCallback((text: string, tone: Tone = 'success') => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 6000);
  }, []);
  const dismiss = useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), []);
  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <Context.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4">
        {items.map((item) => (
          <div key={item.id} role={item.tone === 'error' ? 'alert' : 'status'}
            aria-live={item.tone === 'error' ? 'assertive' : 'polite'} aria-atomic="true"
            className="pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-2xl border border-line bg-card px-4 py-3 text-sm shadow-lifted">
            {item.tone === 'success'
              ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-ok" aria-hidden />
              : <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden />}
            <span className="min-w-0 flex-1">{item.text}</span>
            <button type="button" onClick={() => dismiss(item.id)} aria-label="Dismiss notification"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-champagne">
              <X size={15} aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </Context.Provider>
  );
}
