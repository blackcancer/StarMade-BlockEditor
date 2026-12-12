/** @fileoverview Optional local UI settings, safe in storage-restricted browsers. */
import { useState } from 'react';

/** Read a string preference once per mounted workspace. Keep working without storage. */
export function usePreference(key: string, initial: string) {
  const [value, set] = useState(() => {
    try { return localStorage.getItem(key) ?? initial; } catch { return initial; }
  });
  return [value, (next: string) => {
    set(next);
    try { localStorage.setItem(key, next); } catch { /* Session only. */ }
  }] as const;
}
