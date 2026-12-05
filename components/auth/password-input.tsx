'use client';
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

// Password field with a show/hide button (never remembers or logs the value).
export function PasswordInput({ id, name = 'password', autoComplete, minLength, value, onChange, describedBy, invalid }: {
  id: string; name?: string; autoComplete: string; minLength?: number; value?: string; onChange?: (v: string) => void; describedBy?: string; invalid?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} name={name} type={show ? 'text' : 'password'} required minLength={minLength} autoComplete={autoComplete} className="field pr-12"
        aria-describedby={describedBy} aria-invalid={invalid || undefined} {...(onChange ? { value, onChange: (e) => onChange(e.target.value) } : {})} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-champagne hover:text-fg">
        {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  );
}
