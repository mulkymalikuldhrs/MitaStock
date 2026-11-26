/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StoreNotification } from '../types';
import { storage } from './storage';
import { feedbackAudio } from './feedbackAudio';
import { isSameLocalDate } from './dateUtils';

class BackgroundNotificationDispatcher {
  private dispatchedSignatures = new Map<string, string>();

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  public getPermissionStatus(): NotificationPermission | 'unsupported' {
    if (!this.isSupported()) return 'unsupported';
    return Notification.permission;
  }

  public async requestPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (!this.isSupported()) return 'unsupported';
    try {
      const perm = await Notification.requestPermission();
      return perm;
    } catch {
      return Notification.permission;
    }
  }

  private async showNativeNotification(title: string, body: string, tag: string, url = '/?tab=dashboard'): Promise<boolean> {
    if (!this.isSupported() || Notification.permission !== 'granted') {
      return false;
    }

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag,
            renotify: false,
            data: { url },
          } as NotificationOptions);
          return true;
        }
      }

      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        tag,
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Memeriksa notifikasi live terbaru dan mengirimkan pemberitahuan latar belakang nyata
   * saat ada event penting baru (stok kritis, sapaan kebiasaan, atau gagal sinkronisasi).
   */
  public async evaluateAndDispatch(onlyWhenHidden = false): Promise<number> {
    const settings = storage.getSettings();
    const bgCfg = settings.backgroundNotifications;
    if (bgCfg && !bgCfg.enabled) return 0;
    if (onlyWhenHidden && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      return 0;
    }
    if (!this.isSupported() || Notification.permission !== 'granted') {
      return 0;
    }

    const notifications = storage.getNotifications();
    const candidates = notifications.filter((n: StoreNotification) => {
      if (n.read) return false;
      const sig = n.signature || n.timestamp;
      if (this.dispatchedSignatures.get(n.id) === sig) return false;

      if ((n.urgency === 'CRITICAL' || n.urgency === 'HIGH') && bgCfg?.notifyOnCriticalStock !== false) {
        return true;
      }
      if (n.type === 'HABIT_ALERT' && bgCfg?.notifyOnHabitDrop !== false) {
        return true;
      }
      return false;
    });

    let sent = 0;
    for (const item of candidates.slice(0, 2)) {
      const ok = await this.showNativeNotification(
        `${settings.appName || 'MitaStock'} · ${item.title}`,
        item.message,
        item.id,
        item.actionTab ? `/?tab=${item.actionTab}` : '/?tab=dashboard'
      );
      if (ok) {
        this.dispatchedSignatures.set(item.id, item.signature || item.timestamp);
        sent++;
      }
    }

    if (sent > 0) {
      feedbackAudio.playNotify();
    }
    return sent;
  }

  /**
   * Mengirim tes notifikasi nyata berisi metrik live toko saat ini (bukan teks dummy).
   */
  public async sendLiveSnapshotTest(): Promise<{ ok: boolean; message: string }> {
    const perm = await this.requestPermission();
    if (perm !== 'granted') {
      return {
        ok: false,
        message: 'Izin notifikasi perangkat belum diizinkan oleh browser/perangkat.',
      };
    }

    const settings = storage.getSettings();
    const products = storage.getProducts().filter((p) => p.status === 'active');
    const lowStockCount = products.filter((p) => p.currentStock <= p.minStockThreshold).length;
    const todaySales = storage
      .getSales()
      .filter((s) => s.status === 'COMPLETED' && isSameLocalDate(s.timestamp));
    const todayRev = todaySales.reduce((acc, s) => acc + s.totalAmount, 0);

    const ok = await this.showNativeNotification(
      `${settings.storeName} · Pantauan Toko Aktif`,
      `Hari ini: ${todaySales.length} transaksi (Rp ${todayRev.toLocaleString('id-ID')}) · ${lowStockCount} stok perlu dicek.`,
      `live-test-${Date.now()}`
    );

    if (ok) {
      feedbackAudio.playNotify(true);
      return {
        ok: true,
        message: 'Notifikasi live dengan data riil toko berhasil dikirim ke sistem perangkat.',
      };
    }
    return {
      ok: false,
      message: 'Gagal memicu notifikasi native di lingkungan browser ini.',
    };
  }
}

export const backgroundNotifier = new BackgroundNotificationDispatcher();
