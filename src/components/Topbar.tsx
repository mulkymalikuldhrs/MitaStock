/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Bell, Sun, CloudRain, MapPin, RefreshCw, WifiOff } from 'lucide-react';
import { AppSettings, WeatherSnapshot } from '../types';
import { useTheme } from '../core/useTheme';
import { DEFAULT_MITASTOCK_LOGO } from '../core/brandAssets';

interface TopbarProps {
  title: string;
  settings: AppSettings;
  onOpenNotifications: () => void;
  onSyncGpsWeather?: () => void;
  isSyncingWeather?: boolean;
  unreadNotificationsCount: number;
  isOnline: boolean;
  weather?: WeatherSnapshot | null;
  greeting?: string;
}

export const Topbar: React.FC<TopbarProps> = ({
  title,
  settings,
  onOpenNotifications,
  onSyncGpsWeather,
  isSyncingWeather = false,
  unreadNotificationsCount,
  isOnline,
  weather,
  greeting,
}) => {
  useTheme();
  const [isScrolled, setIsScrolled] = useState(false);
  const [scrollDir, setScrollDir] = useState<'up' | 'down'>('up');
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      const prev = lastScrollYRef.current;
      if (Math.abs(y - prev) > 6) {
        setScrollDir(y > prev && y > 36 ? 'down' : 'up');
        lastScrollYRef.current = y;
      }
      setIsScrolled(y > 20);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isRainy = Boolean(weather && (weather.precipitationMm >= 0.5 || weather.weatherCode >= 51));
  const logoSrc = settings.appIconUrl?.trim() ? settings.appIconUrl : DEFAULT_MITASTOCK_LOGO;
  const isCondensed = isScrolled && scrollDir === 'down';

  return (
    <header
      className={`sticky top-0 z-30 glass-nav px-4 lg:px-8 transition-all duration-200 no-print ${
        isCondensed ? 'py-1.5 shadow-md' : isScrolled ? 'py-2 shadow-sm' : 'py-2.5'
      }`}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        {/* Zone 1: Physical Embossed Store Emblem + Nameplate */}
        <div className="min-w-0 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl skeuo-bezel p-0.5 shrink-0 overflow-hidden">
            <img
              src={logoSrc}
              alt={settings.storeName || 'MitaStock'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover rounded-[10px]"
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 truncate max-w-[140px] sm:max-w-[220px] whitespace-nowrap">
                {settings.storeName || 'UD. MITA KEUNA'}
              </span>
              <span className="text-slate-400 dark:text-slate-600 text-xs shrink-0" aria-hidden="true">
                /
              </span>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate tracking-tight whitespace-nowrap">
                {title}
              </h2>
            </div>
          </div>
        </div>

        {/* Zone 2: Recessed Hardware Instrument Gauges (Connection LED + Weather) + Bell Button */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Physical LED Status Lamp */}
          <div
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl skeuo-well text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
            title={isOnline ? 'Koneksi Online Aktif' : 'Mode Offline Lokal'}
          >
            {isOnline ? (
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: 'var(--primary-color)',
                  boxShadow:
                    '0 0 6px rgba(var(--primary-rgb), 0.75), inset 0 1px 0 rgba(255,255,255,0.65)',
                }}
              />
            ) : (
              <WifiOff className="w-3 h-3 text-amber-600 shrink-0" />
            )}
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </div>

          {/* Recessed Weather & City Gauge */}
          {weather && (
            <button
              type="button"
              onClick={onSyncGpsWeather}
              title={`${greeting || 'Halo'} · Cuaca ${weather.resolvedLocation}: ${weather.conditionLabel} ${weather.temperatureC}°C (Klik sinkron GPS)`}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl skeuo-well text-[11px] font-semibold text-slate-700 dark:text-slate-200 font-mono tabular-nums cursor-pointer hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              {isSyncingWeather ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
              ) : isRainy ? (
                <CloudRain className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              )}
              <MapPin className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="max-w-[96px] truncate font-sans">{weather.city}</span>
              <span>{weather.temperatureC}°C</span>
            </button>
          )}

          {/* Tactile Physical Notification Push Button */}
          <button
            type="button"
            onClick={onOpenNotifications}
            className="relative px-3 py-1.5 rounded-xl skeuo-btn-secondary flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            title="Kabar & Pengingat Toko"
            aria-label="Buka Notifikasi"
          >
            <Bell className="w-4 h-4 text-slate-700 dark:text-slate-200" />
            <span className="hidden sm:inline">Kabar</span>
            {unreadNotificationsCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 bg-rose-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center font-mono tabular-nums shadow-xs border border-rose-400/50">
                {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
