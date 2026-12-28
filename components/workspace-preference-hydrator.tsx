'use client';

import { useEffect } from 'react';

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

function normalize(value: unknown): Preferences {
  const source = value && typeof value === 'object' ? value as Partial<Preferences> : {};
  return {
    theme: source.theme === 'light' || source.theme === 'dark' ? source.theme : 'system',
    textSize: source.textSize === 'large' || source.textSize === 'larger' ? source.textSize : 'default',
    contrast: source.contrast === 'high' ? 'high' : 'normal',
    reducedMotion: source.reducedMotion === true,
    underlineLinks: source.underlineLinks === true
  };
}

function readLocalPreferences(userId: string): Preferences | null {
  try {
    const saved = localStorage.getItem(`lilland:display-preferences:${userId}`);
    return saved ? normalize(JSON.parse(saved)) : null;
  } catch {
    return null;
  }
}

function applyPreferences(preferences: Preferences) {
  const root = document.documentElement;
  if (preferences.theme === 'light' || preferences.theme === 'dark') root.dataset.theme = preferences.theme;
  else root.removeAttribute('data-theme');
  root.dataset.textSize = preferences.textSize;
  root.dataset.contrast = preferences.contrast;
  root.dataset.reducedMotion = preferences.reducedMotion ? 'true' : 'false';
  root.dataset.underlineLinks = preferences.underlineLinks ? 'true' : 'false';
}

export function WorkspacePreferenceHydrator({ userId }: { userId: string }) {
  useEffect(() => {
    let active = true;
    async function hydrate() {
      let preferences: Preferences | null = null;
      try {
        const response = await fetch('/api/v1/me/preferences', { cache: 'no-store' });
        if (!response.ok) throw new Error('Preference sync unavailable');
        const json = await response.json().catch(() => ({}));
        preferences = json.data?.preferences ? normalize(json.data.preferences) : readLocalPreferences(userId);
      } catch {
        preferences = readLocalPreferences(userId);
      }
      if (active) applyPreferences(preferences ?? defaults);
    }
    void hydrate();
    return () => { active = false; };
  }, [userId]);
  return null;
}
