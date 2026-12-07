'use client';

import { useEffect } from 'react';

type Preferences = {
  theme?: 'system' | 'light' | 'dark';
  textSize?: 'default' | 'large' | 'larger';
  contrast?: 'normal' | 'high';
  reducedMotion?: boolean;
  underlineLinks?: boolean;
};

export function WorkspacePreferenceHydrator() {
  useEffect(() => {
    let active = true;
    fetch('/api/v1/me/preferences', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null;
        const json = await response.json().catch(() => ({}));
        return json.data?.preferences as Preferences | null;
      })
      .then((value) => {
        if (!active || !value) return;
        const root = document.documentElement;
        if (value.theme === 'light' || value.theme === 'dark') root.dataset.theme = value.theme;
        else root.removeAttribute('data-theme');
        root.dataset.textSize = ['large', 'larger'].includes(value.textSize ?? '') ? value.textSize! : 'default';
        root.dataset.contrast = value.contrast === 'high' ? 'high' : 'normal';
        root.dataset.reducedMotion = value.reducedMotion === true ? 'true' : 'false';
        root.dataset.underlineLinks = value.underlineLinks === true ? 'true' : 'false';
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  return null;
}
