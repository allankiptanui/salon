'use client';

import { useEffect, useState } from 'react';

type Preferences = {
  theme: 'system' | 'light' | 'dark';
  textSize: 'default' | 'large' | 'larger';
  contrast: 'normal' | 'high';
  reducedMotion: boolean;
  underlineLinks: boolean;
};

const defaults: Preferences = {
  theme: 'system',
  textSize: 'default',
  contrast: 'normal',
  reducedMotion: false,
  underlineLinks: false
};

function applyPreferences(value: Preferences) {
  const root = document.documentElement;
  if (value.theme === 'system') root.removeAttribute('data-theme');
  else root.dataset.theme = value.theme;
  root.dataset.textSize = value.textSize;
  root.dataset.contrast = value.contrast;
  root.dataset.reducedMotion = value.reducedMotion ? 'true' : 'false';
  root.dataset.underlineLinks = value.underlineLinks ? 'true' : 'false';
}

export function AccessibilityPreferences({ userId, role }: { userId: string; role: string }) {
  const storageKey = `lilland:display-preferences:${userId}`;
  const [preferences, setPreferences] = useState<Preferences>(defaults);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<Preferences>;
        const next: Preferences = {
          theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : 'system',
          textSize: parsed.textSize === 'large' || parsed.textSize === 'larger' ? parsed.textSize : 'default',
          contrast: parsed.contrast === 'high' ? 'high' : 'normal',
          reducedMotion: parsed.reducedMotion === true,
          underlineLinks: parsed.underlineLinks === true
        };
        setPreferences(next);
        applyPreferences(next);
      } else {
        applyPreferences(defaults);
      }
    } catch {
      applyPreferences(defaults);
    }
    setReady(true);
  }, [storageKey]);

  function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    applyPreferences(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Browser storage may be disabled. */ }
  }

  return (
    <section id="accessibility" className="card mt-6" aria-labelledby="accessibility-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Personal settings</p>
          <h2 id="accessibility-heading" className="mt-1 text-xl font-semibold">Accessibility and display</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">Adjust how the {role} workspace looks and behaves. These preferences are saved in this browser for your account and do not change other users’ settings.</p>
        </div>
        <span className="badge bg-champagne text-brand">Applies across your workspace</span>
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="display-theme">Colour theme</label>
          <select id="display-theme" className="field" value={preferences.theme} disabled={!ready} onChange={(e) => update('theme', e.target.value as Preferences['theme'])}>
            <option value="system">Use device setting</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
          <p className="help">System follows your device’s light or dark preference.</p>
        </div>

        <div>
          <label className="label" htmlFor="display-text-size">Text size</label>
          <select id="display-text-size" className="field" value={preferences.textSize} disabled={!ready} onChange={(e) => update('textSize', e.target.value as Preferences['textSize'])}>
            <option value="default">Default</option>
            <option value="large">Large</option>
            <option value="larger">Extra large</option>
          </select>
          <p className="help">Enlarges interface text while retaining responsive layouts.</p>
        </div>

        <div>
          <label className="label" htmlFor="display-contrast">Contrast</label>
          <select id="display-contrast" className="field" value={preferences.contrast} disabled={!ready} onChange={(e) => update('contrast', e.target.value as Preferences['contrast'])}>
            <option value="normal">Standard contrast</option>
            <option value="high">High contrast</option>
          </select>
          <p className="help">Strengthens text, borders, and control boundaries.</p>
        </div>

        <fieldset className="rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-medium">Motion and reading</legend>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-brand" checked={preferences.reducedMotion} disabled={!ready} onChange={(e) => update('reducedMotion', e.target.checked)} />
            Reduce animations and movement
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-brand" checked={preferences.underlineLinks} disabled={!ready} onChange={(e) => update('underlineLinks', e.target.checked)} />
            Always underline links
          </label>
        </fieldset>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-xs text-muted" role="status">Changes apply immediately. Your portal permissions are unchanged.</p>
        <button type="button" className="btn-ghost btn-sm" disabled={!ready} onClick={() => { setPreferences(defaults); applyPreferences(defaults); try { localStorage.removeItem(storageKey); } catch {} }}>
          Reset display preferences
        </button>
      </div>
    </section>
  );
}
