/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AudioFeedbackConfig } from '../types';

const SETTINGS_KEY = 'mitastock_settings_v1';

const DEFAULT_AUDIO: AudioFeedbackConfig = {
  soundEnabled: true,
  vibrateEnabled: true,
  introSoundEnabled: true,
};

function readAudioConfig(): AudioFeedbackConfig {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_AUDIO;
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_AUDIO;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_AUDIO,
      ...(parsed?.audioFeedback || {}),
    };
  } catch {
    return DEFAULT_AUDIO;
  }
}

class FeedbackAudioEngine {
  private ctx: AudioContext | null = null;
  private introPlayed = false;

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private triggerVibrate(pattern: number | number[], force = false): void {
    const cfg = readAudioConfig();
    if (!force && !cfg.vibrateEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore on unsupported webviews
      }
    }
  }

  /**
   * Play a harmonic tone sequence guaranteed strictly < 1000ms total duration
   */
  private playNotes(
    notes: { freq: number; startOffsetMs: number; durationMs: number; gain: number; type?: OscillatorType }[],
    force = false
  ): void {
    const cfg = readAudioConfig();
    if (!force && !cfg.soundEnabled) return;
    const ctx = this.getAudioContext();
    if (!ctx) return;

    const baseTime = ctx.currentTime + 0.01;
    notes.forEach((n) => {
      // Strictly clamp every note envelope so total effect never exceeds 900ms (< 1s)
      const safeStart = Math.min(0.65, Math.max(0, n.startOffsetMs / 1000));
      const safeDur = Math.min(0.32, Math.max(0.04, n.durationMs / 1000));

      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = n.type || 'triangle';
      osc.frequency.setValueAtTime(n.freq, baseTime + safeStart);

      gainNode.gain.setValueAtTime(0.0001, baseTime + safeStart);
      gainNode.gain.exponentialRampToValueAtTime(Math.min(0.18, n.gain), baseTime + safeStart + 0.018);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, baseTime + safeStart + safeDur);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(baseTime + safeStart);
      osc.stop(baseTime + safeStart + safeDur + 0.02);
    });
  }

  /** App Intro chime (~560ms total, plays once on first user unlock) */
  public playIntro(force = false): void {
    const cfg = readAudioConfig();
    if (!force && (!cfg.introSoundEnabled || this.introPlayed)) return;
    this.introPlayed = true;
    this.playNotes(
      [
        { freq: 523.25, startOffsetMs: 0, durationMs: 180, gain: 0.08, type: 'sine' },
        { freq: 659.25, startOffsetMs: 110, durationMs: 200, gain: 0.09, type: 'sine' },
        { freq: 783.99, startOffsetMs: 220, durationMs: 260, gain: 0.1, type: 'triangle' },
      ],
      force
    );
    this.triggerVibrate([18, 25, 22], force);
  }

  /** POS Sale Completed chime (~420ms) */
  public playSaleSuccess(force = false): void {
    this.playNotes(
      [
        { freq: 659.25, startOffsetMs: 0, durationMs: 120, gain: 0.11, type: 'triangle' },
        { freq: 880.0, startOffsetMs: 95, durationMs: 140, gain: 0.12, type: 'triangle' },
        { freq: 1046.5, startOffsetMs: 200, durationMs: 210, gain: 0.13, type: 'sine' },
      ],
      force
    );
    this.triggerVibrate([32, 30, 50], force);
  }

  /** Product Saved crisp mechanical click-chime (~260ms) */
  public playProductSaved(force = false): void {
    this.playNotes(
      [
        { freq: 587.33, startOffsetMs: 0, durationMs: 100, gain: 0.09, type: 'sine' },
        { freq: 880.0, startOffsetMs: 85, durationMs: 165, gain: 0.1, type: 'triangle' },
      ],
      force
    );
    this.triggerVibrate([24], force);
  }

  /** Document / Excel / Backup Exported (~460ms) */
  public playExportDone(force = false): void {
    this.playNotes(
      [
        { freq: 523.25, startOffsetMs: 0, durationMs: 110, gain: 0.08, type: 'sine' },
        { freq: 659.25, startOffsetMs: 90, durationMs: 120, gain: 0.09, type: 'sine' },
        { freq: 1046.5, startOffsetMs: 190, durationMs: 240, gain: 0.11, type: 'triangle' },
      ],
      force
    );
    this.triggerVibrate([25, 25, 40], force);
  }

  /** Gentle Notification Bell (~320ms) */
  public playNotify(force = false): void {
    this.playNotes(
      [
        { freq: 783.99, startOffsetMs: 0, durationMs: 140, gain: 0.09, type: 'sine' },
        { freq: 987.77, startOffsetMs: 120, durationMs: 185, gain: 0.08, type: 'sine' },
      ],
      force
    );
    this.triggerVibrate([35, 30, 35], force);
  }

  /** Subtle hardware key tap (~90ms) */
  public playTap(): void {
    this.playNotes([{ freq: 420, startOffsetMs: 0, durationMs: 55, gain: 0.04, type: 'sine' }]);
    this.triggerVibrate(10);
  }
}

export const feedbackAudio = new FeedbackAudioEngine();
