/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  CloudRain,
  Info,
  Layers,
  Loader2,
  MessageSquareShare,
  Play,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { storage } from '../core/storage';
import { storeRAGEngine } from '../core/ragEngine';
import { ExportEngine } from '../core/export';
import { habitEngine } from '../core/habitEngine';
import { agentHarness } from '../core/agentHarness';
import { feedbackAudio } from '../core/feedbackAudio';
import { builtinSmallLlm } from '../core/builtinSmallLlm';
import {
  CategoryPromptPack,
  NOTIFICATION_CATEGORIES,
  URGENCY_META,
  notificationEngine,
} from '../core/notificationEngine';
import {
  NotificationAgentAction,
  NotificationUrgency,
  PrecomputedAgentPrompt,
  StoreNotification,
} from '../types';

export interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab: (tab: string) => void;
  onAskAgent: (prompt: string) => void;
  onRefresh: () => void;
}

type UrgencyFilter = 'ALL' | NotificationUrgency;

interface ServerTriageEntry {
  urgency?: NotificationUrgency;
  aiBrief?: string;
  refinedPrompt?: string;
}

const URGENCY_FILTERS: { id: UrgencyFilter; label: string }[] = [
  { id: 'ALL', label: 'Semua' },
  { id: 'CRITICAL', label: 'Penting Banget' },
  { id: 'HIGH', label: 'Perlu Segera' },
  { id: 'MEDIUM', label: 'Sedang' },
  { id: 'LOW', label: 'Info' },
];

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  onNavigateTab,
  onAskAgent,
  onRefresh,
}) => {
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [executionFeedback, setExecutionFeedback] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});
  const [triageBanner, setTriageBanner] = useState<string | null>(null);
  const [isTriaging, setIsTriaging] = useState(false);
  const [triagedById, setTriagedById] = useState<Record<string, ServerTriageEntry>>({});
  const [liveAiReplyById, setLiveAiReplyById] = useState<Record<string, string>>({});
  const [loadingAiId, setLoadingAiId] = useState<string | null>(null);

  const ecosystemContext = isOpen ? habitEngine.getCompactedEcosystemContext(true) : null;
  const notifications = isOpen ? storage.getNotifications() : [];

  const enrichedNotifications = useMemo(() => {
    return notifications
      .map((n) => {
        const triage = triagedById[n.id];
        const urgency = triage?.urgency || n.urgency || 'MEDIUM';
        return {
          ...n,
          urgency,
          aiEnrichedSummary: triage?.aiBrief || n.aiEnrichedSummary,
          refinedPrompt: triage?.refinedPrompt,
        };
      })
      .sort((a, b) => {
        const rankDiff = URGENCY_META[b.urgency].rank - URGENCY_META[a.urgency].rank;
        if (rankDiff !== 0) return rankDiff;
        const scoreDiff = (b.urgencyScore ?? 0) - (a.urgencyScore ?? 0);
        if (scoreDiff !== 0) return scoreDiff;
        if (a.read !== b.read) return a.read ? 1 : -1;
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      });
  }, [notifications, triagedById]);

  const categoryPacks = useMemo<CategoryPromptPack[]>(
    () => notificationEngine.getCategoryPromptPacks(enrichedNotifications),
    [enrichedNotifications]
  );

  if (!isOpen) return null;

  const unreadCount = enrichedNotifications.filter((n) => !n.read).length;
  const criticalCount = enrichedNotifications.filter((n) => n.urgency === 'CRITICAL').length;
  const actionableCount = enrichedNotifications.filter((n) =>
    Boolean(n.proposedAction?.executable)
  ).length;

  const countsByUrgency: Record<UrgencyFilter, number> = {
    ALL: enrichedNotifications.length,
    CRITICAL: criticalCount,
    HIGH: enrichedNotifications.filter((n) => n.urgency === 'HIGH').length,
    MEDIUM: enrichedNotifications.filter((n) => n.urgency === 'MEDIUM').length,
    LOW: enrichedNotifications.filter((n) => n.urgency === 'LOW').length,
  };

  const filteredNotifications = enrichedNotifications.filter((n) => {
    if (unreadOnly && n.read) return false;
    if (urgencyFilter !== 'ALL' && n.urgency !== urgencyFilter) return false;
    return true;
  });

  const handleOpenPage = (notif: StoreNotification) => {
    storage.markNotificationRead(notif.id, notif.signature);
    if (notif.actionTab) {
      onNavigateTab(notif.actionTab);
    }
    onRefresh();
    onClose();
  };

  const handleMarkRead = (notif: StoreNotification) => {
    storage.markNotificationRead(notif.id, notif.signature);
    onRefresh();
  };

  const handleMarkAllRead = () => {
    storage.markAllNotificationsRead();
    onRefresh();
  };

  const handleClearAll = () => {
    storage.clearNotifications();
    setExecutionFeedback({});
    setLiveAiReplyById({});
    setTriagedById({});
    setTriageBanner(null);
    onRefresh();
  };

  const handleRunSmartTriage = async () => {
    setIsTriaging(true);
    try {
      const audit = storeRAGEngine.runAutonomousStoreAudit();
      const freshNotifs = storage.getNotifications();
      const settings = storage.getSettings();

      let aiCount = 0;
      if (freshNotifs.length > 0 && settings.aiConfig.provider !== 'off') {
        const enriched = await notificationEngine.enrichWithServerAI(
          freshNotifs,
          settings.storeName,
          settings.aiConfig
        );
        aiCount = Object.keys(enriched).length;
        if (aiCount > 0) {
          setTriagedById((prev) => ({ ...prev, ...enriched }));
        }
      }

      setTriageBanner(
        `Sudah dicek AI nih: ${audit.criticalCount} stok menipis, ${audit.thinMarginCount} margin tipis, ${audit.tasksCreated} daftar belanja baru${
          aiCount > 0 ? `, dan ${aiCount} info dirangkum AI` : ''
        }.`
      );
      onRefresh();
    } catch {
      const audit = storeRAGEngine.runAutonomousStoreAudit();
      setTriageBanner(
        `Pengecekan selesai: ${audit.criticalCount} stok menipis, ${audit.thinMarginCount} margin tipis, ${audit.tasksCreated} daftar belanja baru.`
      );
      onRefresh();
    } finally {
      setIsTriaging(false);
    }
  };

  const handleExecuteAgentAction = async (
    notif: StoreNotification,
    action: NotificationAgentAction
  ) => {
    setExecutingId(notif.id);
    try {
      let resultText = '';
      let ok = true;

      if (action.actionType === 'SYNC_SHEETS') {
        const syncRes = await ExportEngine.syncToGoogleSheetsWebhook();
        ok = syncRes.success;
        resultText = syncRes.message;
      } else {
        const res = await agentHarness.executeStoreAction({
          actionType: action.actionType as any,
          title: action.title,
          summary: action.summary || 'Aksi dari Kabar & Notifikasi Toko',
          payload: action.payload || {},
          executable: true,
        });
        ok = res.success;
        resultText = res.message;
      }

      if (ok) {
        feedbackAudio.playProductSaved();
        storage.markNotificationRead(notif.id, notif.signature);
        storage.addAgentMemory('assistant', `[Aksi Notifikasi] ${resultText}`, [
          'notification-action',
        ]);
      }
      setExecutionFeedback((prev) => ({
        ...prev,
        [notif.id]: { ok, text: resultText },
      }));
      onRefresh();
    } catch (err: any) {
      setExecutionFeedback((prev) => ({
        ...prev,
        [notif.id]: { ok: false, text: err?.message || 'Maaf, aksinya belum berhasil dijalankan.' },
      }));
    } finally {
      setExecutingId(null);
    }
  };

  const handleQuickAnalyzeInline = async (notif: StoreNotification) => {
    const prompt =
      notif.precomputedPrompts?.[0]?.prompt ||
      notif.agentPrompt ||
      `${notif.title}: ${notif.message}. Tolong kasih saran paling praktis dan ramah buat toko saya ya.`;
    setLoadingAiId(notif.id);
    try {
      const settings = storage.getSettings();
      const provider = settings.aiConfig?.provider || 'hybrid';
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      if (
        provider === 'builtin-slm' ||
        provider === 'hybrid' ||
        provider === 'off' ||
        settings.aiConfig?.preferLocalForRoutine !== false ||
        isOffline
      ) {
        const slmRes = builtinSmallLlm.generateChatReply(prompt);
        setLiveAiReplyById((prev) => ({ ...prev, [notif.id]: slmRes.reply }));
        storage.markNotificationRead(notif.id, notif.signature);
        onRefresh();
        return;
      }

      const products = storage.getProducts().filter((p) => p.status === 'active');
      const ragDocs = storeRAGEngine.search(prompt, 4);
      const localRes = builtinSmallLlm.generateChatReply(prompt);

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `${prompt}\nJawab dengan bahasa santai, sopan, dan sederhana maksimal 3 poin langkah nyata.`,
          history: [],
          storeContext: {
            storeName: settings.storeName,
            totalProducts: products.length,
            ragGrounding: ragDocs.map((d) => `${d.title}: ${d.content}`).join('\n'),
          },
          providerConfig: settings.aiConfig,
        }),
      });

      let replyText = localRes.reply;
      if (res.ok) {
        const data = await res.json();
        if (!data.isAutonomousLocal && data.reply) {
          replyText = data.reply;
        }
      }

      setLiveAiReplyById((prev) => ({ ...prev, [notif.id]: replyText }));
      storage.markNotificationRead(notif.id, notif.signature);
      onRefresh();
    } catch {
      const fallback = builtinSmallLlm.generateChatReply(prompt);
      setLiveAiReplyById((prev) => ({ ...prev, [notif.id]: fallback.reply }));
    } finally {
      setLoadingAiId(null);
    }
  };

  const handleLaunchPrecomputedPrompt = (
    promptText: string,
    notif?: StoreNotification
  ) => {
    if (notif) {
      storage.markNotificationRead(notif.id, notif.signature);
    }
    onRefresh();
    onClose();
    onAskAgent(promptText);
  };

  const getCategoryIcon = (type: StoreNotification['type']) => {
    switch (type) {
      case 'LOW_STOCK':
        return <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
      case 'PRICE_DISCREPANCY':
        return <Tag className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'SALES_TREND':
        return <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'RESTOCK_SUGGESTION':
        return <ShoppingBag className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case 'HABIT_ALERT':
        return <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'WEATHER_GREETING':
        return ecosystemContext?.weather &&
          (ecosystemContext.weather.precipitationMm >= 0.5 ||
            ecosystemContext.weather.weatherCode >= 51) ? (
          <CloudRain className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        ) : (
          <Sun className="w-4 h-4 text-amber-500 dark:text-amber-400" />
        );
      case 'SYNC_DETECTED':
      default:
        return <RefreshCw className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
    }
  };

  const getUrgencyBadge = (urgency: NotificationUrgency) => {
    switch (urgency) {
      case 'CRITICAL':
        return (
          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
            <AlertOctagon className="w-3 h-3" />
            <span>{URGENCY_META.CRITICAL.label}</span>
          </span>
        );
      case 'HIGH':
        return (
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
            <AlertTriangle className="w-3 h-3" />
            <span>{URGENCY_META.HIGH.label}</span>
          </span>
        );
      case 'MEDIUM':
        return (
          <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300 text-[11px] font-semibold">
            <Clock className="w-3 h-3" />
            <span>{URGENCY_META.MEDIUM.label}</span>
          </span>
        );
      case 'LOW':
      default:
        return (
          <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
            <Info className="w-3 h-3" />
            <span>{URGENCY_META.LOW.label}</span>
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45" onClick={onClose}>
      <div
        className="glass-card w-full max-w-lg h-full shadow-2xl border-l border-slate-200/80 dark:border-slate-800/80 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header & Urgency Controls */}
        <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 border border-emerald-600/20">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-sm tracking-tight">
                  Kabar & Asisten Notifikasi Toko
                </h3>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {unreadCount} baru · {criticalCount} perlu segera · {actionableCount} bisa langsung jalan
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  title="Tandai semua sudah dibaca"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                </button>
              )}
              {enrichedNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  title="Bersihkan catatan notifikasi"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                title="Tutup panel"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Ecosystem Context: Greeting, Weather, Timestamp Continuity & Habit Baseline */}
          {ecosystemContext && (
            <div className="skeuo-well px-3.5 py-2.5 rounded-xl text-[11px] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                  <span>
                    {ecosystemContext.greeting}! · {ecosystemContext.city}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    ({ecosystemContext.localTimeStr})
                  </span>
                  {ecosystemContext.weather && (
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      · {ecosystemContext.weather.conditionLabel} {ecosystemContext.weather.temperatureC}°C
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate font-mono tabular-nums">
                  Terakhir buka: {ecosystemContext.lastTab} (
                  {ecosystemContext.hoursSinceLastInteraction < 0.05
                    ? 'baru saja'
                    : `${ecosystemContext.hoursSinceLastInteraction.toFixed(1)} jam lalu`}
                  ) · Hari ini {ecosystemContext.todayActions} aktivitas
                  {ecosystemContext.habitDropPct > 0
                    ? ` (turun ${ecosystemContext.habitDropPct}% vs biasa)`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleLaunchPrecomputedPrompt(
                    `${ecosystemContext.greeting}! Tolong rangkum kondisi toko sekarang di ${ecosystemContext.city} (${ecosystemContext.weather ? `${ecosystemContext.weather.conditionLabel} ${ecosystemContext.weather.temperatureC}°C` : ecosystemContext.localTimeStr}) dan lanjutkan obrolan terakhir kita tentang "${ecosystemContext.lastTopic}".`
                  )
                }
                className="skeuo-btn-primary px-3 py-1.5 rounded-lg text-[11px] shrink-0 cursor-pointer whitespace-nowrap"
              >
                Lanjut bareng AI
              </button>
            </div>
          )}

          {/* Urgency Filter Strip + Triage Button */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="skeuo-well flex items-center gap-1 p-0.5 rounded-lg text-[11px] overflow-x-auto">
              {URGENCY_FILTERS.map((uf) => (
                <button
                  key={uf.id}
                  type="button"
                  onClick={() => setUrgencyFilter(uf.id)}
                  className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer font-mono tabular-nums whitespace-nowrap shrink-0 ${
                    urgencyFilter === uf.id
                      ? 'skeuo-btn-primary'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {uf.label} ({countsByUrgency[uf.id]})
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setUnreadOnly((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer whitespace-nowrap shrink-0 ${
                  unreadOnly ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                }`}
              >
                Belum dibaca ({unreadCount})
              </button>

              <button
                type="button"
                disabled={isTriaging}
                onClick={handleRunSmartTriage}
                className="skeuo-btn-primary px-2.5 py-1.5 rounded-lg text-[11px] disabled:opacity-60 flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                {isTriaging ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                <span>Cek Ulang AI</span>
              </button>
            </div>
          </div>

          {triageBanner && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-start justify-between gap-2">
              <span>{triageBanner}</span>
              <button
                type="button"
                onClick={() => setTriageBanner(null)}
                className="text-emerald-600 hover:text-emerald-800 dark:hover:text-emerald-200 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Pre-Computed Category Prompt Packs */}
          {categoryPacks.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Pintasan Tanya Agen per Topik</span>
                </h4>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {categoryPacks.length} topik aktif
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {categoryPacks.map((pack) => (
                  <div
                    key={pack.category}
                    className="skeuo-well p-3 rounded-lg flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-slate-900 dark:text-white text-[11px] truncate">
                          {pack.meta.label}
                        </span>
                        {getUrgencyBadge(pack.highestUrgency)}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {pack.meta.agentName} ·{' '}
                        <span className="font-mono tabular-nums">{pack.count} kabar</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleLaunchPrecomputedPrompt(pack.batchPrompt)}
                      className="skeuo-btn-secondary w-full px-2.5 py-1.5 rounded-md text-[11px] flex items-center justify-between gap-1 cursor-pointer"
                    >
                      <span className="truncate">{pack.actionLabel}</span>
                      <ArrowRight className="w-3 h-3 shrink-0" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Event Stream Classified by Urgency */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Daftar Kabar & Saran ({filteredNotifications.length})
              </h4>
            </div>

            {filteredNotifications.length === 0 ? (
              <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60">
                <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-600/70" />
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Aman semua nih! Belum ada kabar di filter ini
                </p>
                <p>
                  Stok toko aman, untung terjaga, dan asisten selalu siap memantau transaksi berikutnya.
                </p>
              </div>
            ) : (
              filteredNotifications.map((n) => {
                const feedback = executionFeedback[n.id];
                const aiReply = liveAiReplyById[n.id];
                const isExecuting = executingId === n.id;
                const isLoadingAi = loadingAiId === n.id;
                const categoryMeta =
                  NOTIFICATION_CATEGORIES[n.category || 'SYNC_OPERATIONS'];
                const prompts: PrecomputedAgentPrompt[] = n.precomputedPrompts || [];

                return (
                  <div
                    key={n.id}
                    className={`p-3.5 rounded-xl border transition-colors space-y-2.5 ${
                      n.read
                        ? 'bg-slate-50/90 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 opacity-90'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 shadow-xs'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 mt-0.5">
                        {getCategoryIcon(n.type)}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {getUrgencyBadge(n.urgency)}
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {categoryMeta.label}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {n.metricLabel ? `${n.metricLabel} · ` : ''}
                              {new Date(n.timestamp).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {!n.read && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(n)}
                                title="Tandai sudah dibaca"
                                className="p-1 rounded text-slate-400 hover:text-emerald-600 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <h4 className="font-bold text-slate-900 dark:text-white text-xs leading-snug">
                          {n.title}
                        </h4>

                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {n.message}
                        </p>
                      </div>
                    </div>

                    {/* Enriched Server AI Triage Summary */}
                    {n.aiEnrichedSummary && (
                      <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 text-[11px] text-slate-800 dark:text-slate-100 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            Ringkasan Saran AI
                          </span>
                          {n.refinedPrompt && (
                            <button
                              type="button"
                              onClick={() => handleLaunchPrecomputedPrompt(n.refinedPrompt!, n)}
                              className="px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
                            >
                              Bahas di AI Agent
                            </button>
                          )}
                        </div>
                        <p className="leading-relaxed">{n.aiEnrichedSummary}</p>
                      </div>
                    )}

                    {/* Deterministic Agent Suggestion */}
                    {n.agentSuggestion && (
                      <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          Saran {categoryMeta.agentName}:{' '}
                        </span>
                        {n.agentSuggestion}
                      </div>
                    )}

                    {/* Pre-Computed Category-Specific Agent Prompts */}
                    {prompts.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Minta bantuan cepat ke AI:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {prompts.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              title={p.expectedOutcome}
                              onClick={() => handleLaunchPrecomputedPrompt(p.prompt, n)}
                              className="skeuo-btn-secondary px-2.5 py-1 rounded-md text-[11px] flex items-center gap-1 cursor-pointer"
                            >
                              <MessageSquareShare className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>{p.actionLabel}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Inline Live AI Analysis Result */}
                    {aiReply && (
                      <div className="skeuo-well p-2.5 rounded-lg text-[11px] text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1 flex items-center gap-1">
                          <Bot className="w-3.5 h-3.5" />
                          <span>Saran {categoryMeta.agentName}</span>
                        </div>
                        {aiReply}
                      </div>
                    )}

                    {/* Execution Feedback */}
                    {feedback && (
                      <div
                        className={`p-2 rounded-lg border text-[11px] font-medium flex items-start gap-1.5 ${
                          feedback.ok
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                            : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{feedback.text}</span>
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="pt-1 flex flex-wrap items-center gap-1.5 border-t border-slate-100 dark:border-slate-800">
                      {n.proposedAction?.executable && !feedback?.ok && (
                        <button
                          type="button"
                          disabled={isExecuting}
                          onClick={() => handleExecuteAgentAction(n, n.proposedAction!)}
                          className="skeuo-btn-primary px-2.5 py-1.5 rounded-md disabled:opacity-50 text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          {isExecuting ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          <span>{n.proposedAction.label}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isLoadingAi}
                        onClick={() => handleQuickAnalyzeInline(n)}
                        className="skeuo-btn-secondary px-2.5 py-1.5 rounded-md text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        {isLoadingAi ? (
                          <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                        ) : (
                          <Bot className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <span>Tanya AI di Sini</span>
                      </button>

                      {n.actionTab && (
                        <button
                          type="button"
                          onClick={() => handleOpenPage(n)}
                          className="ml-auto px-2 py-1.5 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                        >
                          <span>Lihat</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
