/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppSettings, GlassThemeConfig } from '../types';

export type ThemeEventType = 'colors:updated' | 'theme:updated';

export interface ThemeSnapshot {
  themePreference: AppSettings['themePreference'];
  resolvedTheme: 'light' | 'dark';
  glassTheme: GlassThemeConfig;
  isPreview: boolean;
  version: number;
  updatedAt: number;
}

export type ThemeEventListener = (snapshot: ThemeSnapshot, event: ThemeEventType) => void;
export type StoreChangeListener = () => void;

class ThemeEventEmitter {
  private eventListeners: Record<ThemeEventType, Set<ThemeEventListener>> = {
    'colors:updated': new Set(),
    'theme:updated': new Set(),
  };

  private storeSubscribers: Set<StoreChangeListener> = new Set();

  private snapshot: ThemeSnapshot = {
    themePreference: 'system',
    resolvedTheme: 'light',
    glassTheme: {
      primaryHex: '#059669',
      glassOpacity: 0.75,
      glassBlur: 16,
      borderGlow: true,
      saturation: 100,
    },
    isPreview: false,
    version: 0,
    updatedAt: Date.now(),
  };

  public getSnapshot = (): ThemeSnapshot => {
    return this.snapshot;
  };

  public on(event: ThemeEventType, listener: ThemeEventListener): () => void {
    this.eventListeners[event].add(listener);
    return () => {
      this.off(event, listener);
    };
  }

  public off(event: ThemeEventType, listener: ThemeEventListener): void {
    this.eventListeners[event].delete(listener);
  }

  public subscribe = (listener: StoreChangeListener): (() => void) => {
    this.storeSubscribers.add(listener);
    return () => {
      this.storeSubscribers.delete(listener);
    };
  };

  public emit(
    nextState: Omit<ThemeSnapshot, 'version' | 'updatedAt'>,
    events: ThemeEventType[] = ['colors:updated', 'theme:updated']
  ): ThemeSnapshot {
    const nextSnapshot: ThemeSnapshot = {
      themePreference: nextState.themePreference,
      resolvedTheme: nextState.resolvedTheme,
      glassTheme: { ...nextState.glassTheme },
      isPreview: nextState.isPreview,
      version: this.snapshot.version + 1,
      updatedAt: Date.now(),
    };

    this.snapshot = nextSnapshot;

    // Notify explicit event subscribers
    for (const event of events) {
      this.eventListeners[event].forEach((listener) => {
        try {
          listener(nextSnapshot, event);
        } catch (err) {
          console.error(`ThemeEventEmitter listener error (${event}):`, err);
        }
      });
    }

    // Notify all active React subscribers (useSyncExternalStore) to re-render immediately
    this.storeSubscribers.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.error('ThemeEventEmitter store subscriber error:', err);
      }
    });

    return nextSnapshot;
  }
}

export const themeEmitter = new ThemeEventEmitter();
