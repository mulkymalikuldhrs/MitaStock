/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  EcosystemContextCheckpoint,
  UserHabitProfile,
  WeatherSnapshot,
} from '../types';
import { storage } from './storage';
import { getLocalDateKey } from './dateUtils';

const THIRTY_MIN_MS = 30 * 60 * 1000;

function formatCityName(rawCity?: string): string {
  const clean = (rawCity || '').trim();
  if (!clean) return 'Jakarta';
  return clean
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getLocalDateAndHour(timezone: string, now = new Date()): {
  dateKey: string;
  hour: number;
  timeStr: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const year = get('year');
    const month = get('month');
    const day = get('day');
    let hour = parseInt(get('hour'), 10);
    if (Number.isNaN(hour) || hour === 24) hour = 0;
    const minute = get('minute');

    return {
      dateKey: `${year}-${month}-${day}`,
      hour,
      timeStr: `${String(hour).padStart(2, '0')}:${minute}`,
    };
  } catch {
    const h = now.getHours();
    const m = String(now.getMinutes()).padStart(2, '0');
    return {
      dateKey: getLocalDateKey(now),
      hour: h,
      timeStr: `${String(h).padStart(2, '0')}:${m}`,
    };
  }
}

export function resolveGreetingByHour(hour: number, dayIndex?: number): string {
  const day = typeof dayIndex === 'number' ? dayIndex : new Date().getDay();
  const isWeekend = day === 0 || day === 6;

  if (hour >= 4 && hour < 10) {
    return isWeekend ? 'Selamat Pagi, Akhir Pekan Produktif' : 'Selamat Pagi';
  }
  if (hour >= 10 && hour < 15) {
    return hour < 12 ? 'Selamat Menjelang Siang' : 'Selamat Siang';
  }
  if (hour >= 15 && hour < 18) {
    return 'Selamat Sore';
  }
  if (hour >= 18 && hour < 22) {
    return 'Selamat Malam';
  }
  return 'Selamat Malam (Shift Larut)';
}

class HabitContextEngine {
  private listeners = new Set<() => void>();

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore listener failure
      }
    });
  }

  public getResolvedLocation(): { city: string; timezone: string } {
    const settings = storage.getSettings();
    const browserTz =
      typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'
        : 'Asia/Jakarta';
    const city = formatCityName(settings.city || settings.qrisConfig?.city || 'Jakarta');
    const timezone = (settings.timezone || browserTz || 'Asia/Jakarta').trim();
    return { city, timezone };
  }

  public getOrInitProfile(): UserHabitProfile {
    const existing = storage.getHabitProfile();
    if (existing && Array.isArray(existing.hourlyActivity) && existing.hourlyActivity.length === 24) {
      return existing;
    }

    const nowIso = new Date().toISOString();
    const { timezone } = this.getResolvedLocation();
    const { dateKey, hour } = getLocalDateAndHour(timezone);
    const hourlyActivity = new Array(24).fill(0);
    hourlyActivity[hour] = 1;

    const initial: UserHabitProfile = {
      tabVisits: { dashboard: 1 },
      hourlyActivity,
      dailyCounts: { [dateKey]: 1 },
      recentActions: [
        {
          tab: 'dashboard',
          action: 'Membuka MitaStock Workspace',
          topic: 'Inisialisasi sesi toko',
          timestamp: nowIso,
        },
      ],
      lastInteractionAt: nowIso,
      lastTab: 'dashboard',
      lastTopic: 'Inisialisasi operasional toko',
      totalInteractions: 1,
      updatedAt: nowIso,
    };
    storage.saveHabitProfile(initial);
    return initial;
  }

  /**
   * Rekam interaksi nyata pengguna & perbarui model kebiasaan + checkpoint kompak
   */
  public recordInteraction(tab: string, actionLabel: string, topic?: string): EcosystemContextCheckpoint {
    const profile = this.getOrInitProfile();
    const { timezone } = this.getResolvedLocation();
    const now = new Date();
    const nowIso = now.toISOString();
    const { dateKey, hour } = getLocalDateAndHour(timezone, now);

    const updatedHourly = [...profile.hourlyActivity];
    updatedHourly[hour] = (updatedHourly[hour] || 0) + 1;

    const updatedDaily = { ...profile.dailyCounts };
    updatedDaily[dateKey] = (updatedDaily[dateKey] || 0) + 1;
    // Retain latest 14 days only
    const sortedDates = Object.keys(updatedDaily).sort();
    while (sortedDates.length > 14) {
      const oldest = sortedDates.shift();
      if (oldest) delete updatedDaily[oldest];
    }

    const updatedTabs = { ...profile.tabVisits };
    updatedTabs[tab] = (updatedTabs[tab] || 0) + 1;

    const recentActions = [
      {
        tab,
        action: actionLabel,
        topic: topic?.trim() || undefined,
        timestamp: nowIso,
      },
      ...profile.recentActions,
    ].slice(0, 20);

    const nextProfile: UserHabitProfile = {
      tabVisits: updatedTabs,
      hourlyActivity: updatedHourly,
      dailyCounts: updatedDaily,
      recentActions,
      lastInteractionAt: nowIso,
      lastTab: tab,
      lastTopic: topic?.trim() || actionLabel,
      totalInteractions: (profile.totalInteractions || 0) + 1,
      updatedAt: nowIso,
    };

    storage.saveHabitProfile(nextProfile);
    const checkpoint = this.getCompactedEcosystemContext(true);
    this.notify();
    return checkpoint;
  }

  /**
   * Ambil koordinat GPS perangkat dan sinkronkan kota, zona waktu, dan cuaca secara otomatis
   */
  public async syncWithDeviceGps(force = true): Promise<{ ok: boolean; weather: WeatherSnapshot | null; message: string }> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const w = await this.refreshWeather(undefined, force);
      return {
        ok: Boolean(w),
        weather: w,
        message: 'GPS browser tidak tersedia; menggunakan kota tersimpan di pengaturan.',
      };
    }

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          try {
            const res = await fetch(
              `/api/context/weather?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`,
              { signal: AbortSignal.timeout(8000) }
            );
            if (!res.ok) throw new Error('Gagal memuat cuaca GPS');
            const data = await res.json();
            if (data.weather) {
              const w = data.weather as WeatherSnapshot & { timezone?: string };
              storage.saveWeatherCache(w);
              storage.saveSettings({
                city: w.city || storage.getSettings().city,
                timezone: w.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || storage.getSettings().timezone,
                gpsWeatherEnabled: true,
                lastGpsCoords: { lat, lon, updatedAt: new Date().toISOString() },
              });
              this.getCompactedEcosystemContext(true);
              this.notify();
              resolve({
                ok: true,
                weather: w,
                message: `Lokasi GPS tersinkron ke ${w.resolvedLocation || w.city} (${w.temperatureC}°C · ${w.conditionLabel}).`,
              });
              return;
            }
          } catch {
            // fallback to city weather below
          }
          const fallbackW = await this.refreshWeather(undefined, force);
          resolve({
            ok: false,
            weather: fallbackW,
            message: 'Koordinat GPS terdeteksi, namun cuaca memakai kota cadangan.',
          });
        },
        async () => {
          const fallbackW = await this.refreshWeather(undefined, force);
          resolve({
            ok: false,
            weather: fallbackW,
            message: 'Izin lokasi GPS ditolak/timeout; memakai kota manual dari pengaturan.',
          });
        },
        { enableHighAccuracy: false, timeout: 6500, maximumAge: 10 * 60 * 1000 }
      );
    });
  }

  /**
   * Ambil cuaca riil berdasarkan kota toko (atau GPS tersimpan) dengan cache 30 menit
   */
  public async refreshWeather(cityOverride?: string, force = false): Promise<WeatherSnapshot | null> {
    const settings = storage.getSettings();
    const { city } = this.getResolvedLocation();
    const targetCity = formatCityName(cityOverride || city);
    const cached = storage.getWeatherCache();

    if (
      !force &&
      cached &&
      (!cityOverride ? true : cached.city.toLowerCase() === targetCity.toLowerCase()) &&
      Date.now() - new Date(cached.fetchedAt).getTime() < THIRTY_MIN_MS
    ) {
      this.getCompactedEcosystemContext(true);
      return cached;
    }

    // Use cached recent GPS coordinates if GPS sync enabled and no manual override
    const coords = settings.gpsWeatherEnabled !== false ? settings.lastGpsCoords : undefined;
    const queryUrl =
      !cityOverride && coords
        ? `/api/context/weather?lat=${encodeURIComponent(String(coords.lat))}&lon=${encodeURIComponent(String(coords.lon))}`
        : `/api/context/weather?city=${encodeURIComponent(targetCity)}`;

    try {
      const res = await fetch(queryUrl, { signal: AbortSignal.timeout(7000) });
      if (!res.ok) return cached || null;
      const data = await res.json();
      if (data.weather) {
        storage.saveWeatherCache(data.weather as WeatherSnapshot);
        this.getCompactedEcosystemContext(true);
        this.notify();
        return data.weather as WeatherSnapshot;
      }
      return cached || null;
    } catch {
      return cached || null;
    }
  }

  /**
   * Hitung dan simpan EcosystemContextCheckpoint agar konteks tetap utuh bahkan setelah compaction/reload
   */
  public getCompactedEcosystemContext(persistCheckpoint = false): EcosystemContextCheckpoint {
    const profile = this.getOrInitProfile();
    const { city, timezone } = this.getResolvedLocation();
    const now = new Date();
    const { dateKey, hour, timeStr } = getLocalDateAndHour(timezone, now);
    const greeting = resolveGreetingByHour(hour);
    const weather = storage.getWeatherCache();
    const activeSkillsCount = storage.getAgentSkills().filter((s) => s.enabled).length;

    const todayActions = profile.dailyCounts[dateKey] || 0;
    const priorDays = Object.entries(profile.dailyCounts)
      .filter(([d]) => d !== dateKey)
      .map(([, c]) => c);

    // Compute 7-day rolling baseline if historical days exist, else calibrate by elapsed sales/activity
    const rollingBaselineAvg =
      priorDays.length > 0
        ? priorDays.slice(-7).reduce((a, b) => a + b, 0) / Math.min(7, priorDays.length)
        : 0;

    // Expected pacing up to current local hour
    const totalHourly = profile.hourlyActivity.reduce((a, b) => a + b, 0) || 1;
    const cumulativeUpToHour = profile.hourlyActivity
      .slice(0, hour + 1)
      .reduce((a, b) => a + b, 0);
    const expectedShareByNow = Math.max(0.15, cumulativeUpToHour / totalHourly);
    const expectedActionsByNow = rollingBaselineAvg * expectedShareByNow;

    let habitDropPct = 0;
    if (rollingBaselineAvg >= 3 && expectedActionsByNow > 0 && todayActions < expectedActionsByNow) {
      habitDropPct = Math.min(
        95,
        Math.round(((expectedActionsByNow - todayActions) / expectedActionsByNow) * 100)
      );
    }

    const peakHours = profile.hourlyActivity
      .map((count, h) => ({ h, count }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map((x) => x.h);

    const topTabs = Object.entries(profile.tabVisits)
      .map(([tab, count]) => ({ tab, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    const lastMs = profile.lastInteractionAt ? new Date(profile.lastInteractionAt).getTime() : now.getTime();
    const hoursSinceLastInteraction = Math.max(0, (now.getTime() - lastMs) / (1000 * 60 * 60));

    const recentNotes = profile.recentActions
      .slice(0, 4)
      .map((r) => `${r.tab}:${r.action}${r.topic ? `(${r.topic.slice(0, 35)})` : ''}`)
      .join(' | ');

    const weatherPart = weather
      ? `Cuaca ${city}: ${weather.conditionLabel} ${weather.temperatureC}°C (${weather.demandHint})`
      : `Kota: ${city}`;

    const paceNote =
      hoursSinceLastInteraction < 0.05
        ? 'baru saja aktif'
        : hoursSinceLastInteraction < 1
          ? `${Math.max(1, Math.round(hoursSinceLastInteraction * 60))} menit lalu`
          : `${hoursSinceLastInteraction.toFixed(1)} jam lalu`;

    const compactNarrative = [
      `[${greeting} | ${city} (${timezone}, ${timeStr})]`,
      weatherPart,
      `Terakhir interaksi ${paceNote} di menu "${profile.lastTab}" (${profile.lastTopic}).`,
      `Ritme toko: Menu favorit=${topTabs.map((t) => `${t.tab}(${t.count})`).join(',')}; Jam ramai=${peakHours.map((h) => `${h}:00`).join(',') || `${hour}:00`}; Aktivitas hari ini=${todayActions} vs rata-rata=${rollingBaselineAvg.toFixed(1)}/hari${habitDropPct > 0 ? ` (lebih santai ${habitDropPct}%)` : ''}.`,
      `Jejak terbaru: ${recentNotes}`,
    ].join('\n');

    const checkpoint: EcosystemContextCheckpoint = {
      greeting,
      city,
      timezone,
      localTimeStr: timeStr,
      localHour: hour,
      lastInteractionAt: profile.lastInteractionAt,
      hoursSinceLastInteraction: Number(hoursSinceLastInteraction.toFixed(2)),
      lastTab: profile.lastTab,
      lastTopic: profile.lastTopic,
      todayActions,
      rollingBaselineAvg: Number(rollingBaselineAvg.toFixed(2)),
      habitDropPct,
      peakHours,
      topTabs,
      weather,
      activeSkillsCount,
      compactNarrative,
      savedAt: now.toISOString(),
    };

    if (persistCheckpoint) {
      storage.saveContextCheckpoint(checkpoint);
    }
    return checkpoint;
  }
}

export const habitEngine = new HabitContextEngine();
