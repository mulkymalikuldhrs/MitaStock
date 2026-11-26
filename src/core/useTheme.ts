/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore, useCallback } from 'react';
import { DEFAULT_SETTINGS, storage } from './storage';
import { AppSettings, GlassThemeConfig } from '../types';
import { ThemeSnapshot } from './themeEmitter';

const subscribe = (listener: () => void) => storage.subscribeTheme(listener);
const getSnapshot = (): ThemeSnapshot => storage.getThemeSnapshot();

export function useTheme() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const setThemePreference = useCallback((preference: AppSettings['themePreference']) => {
    storage.setThemePreference(preference);
  }, []);

  const toggleTheme = useCallback(() => {
    storage.toggleTheme();
  }, []);

  const updateGlassTheme = useCallback((partial: Partial<GlassThemeConfig>, persist = true) => {
    return storage.updateGlassTheme(partial, persist);
  }, []);

  const previewGlassTheme = useCallback((partial: Partial<GlassThemeConfig>) => {
    return storage.updateGlassTheme(partial, false);
  }, []);

  const revertGlassThemePreview = useCallback(() => {
    return storage.revertGlassThemePreview();
  }, []);

  const resetGlassTheme = useCallback((persist = false) => {
    return storage.updateGlassTheme(DEFAULT_SETTINGS.glassTheme, persist);
  }, []);

  return {
    themePreference: snapshot.themePreference,
    resolvedTheme: snapshot.resolvedTheme,
    isDark: snapshot.resolvedTheme === 'dark',
    glassTheme: snapshot.glassTheme,
    primaryHex: snapshot.glassTheme.primaryHex,
    isPreview: snapshot.isPreview,
    themeVersion: snapshot.version,
    setThemePreference,
    toggleTheme,
    updateGlassTheme,
    previewGlassTheme,
    revertGlassThemePreview,
    resetGlassTheme,
  };
}
