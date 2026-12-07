'use client';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

type Tone = 'success' | 'error';
type Item = { id: number; text: string; tone: Tone };
const Ctx = createContext<{ toast: (text: string, tone?: Tone) => void }>({ toast: () => {} });
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const toast = useCallback((text: string, tone: Tone = 'success') => {
    const id = Date.now() + Math.random();
    setItems((p) => [...p.slice(-2), { id, text, tone }]);
    setTimeout(() => setItems((p) => p.filter((t) => t.id !== id)), 4500);
  }, []);
  const value = useMemo(() => ({ toast }), [toast]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div key={t.id} role={t.tone === "error" ? "alert" : "status"} aria-live={t.tone === "error" ? "assertive" : "polite"} aria-atomic="true" className="pointer-events-auto flex max-w-md animate-rise items-center gap-2.5 rounded-2xl border border-line bg-card px-4 py-3 text-sm shadow-lifted">
            {t.tone === 'success' ? <CheckCircle2 size={18} className="shrink-0 text-ok" aria-hidden /> : <AlertCircle size={18} className="shrink-0 text-danger" aria-hidden />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
