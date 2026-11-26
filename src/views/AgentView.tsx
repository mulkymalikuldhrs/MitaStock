/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Bot,
  Send,
  Mic,
  MicOff,
  MonitorUp,
  MonitorOff,
  Users,
  Sliders,
  Sparkles,
  RefreshCw,
  Code2,
  Globe,
  PlugZap,
  Clock,
  Download,
  CheckCircle2,
  FileText,
  Trash2,
  Volume2,
  VolumeX,
  BookOpen,
  Layers,
  X,
  MapPin,
  Brain,
  AlertTriangle,
  Plus,
  Cpu,
  Wifi,
  WifiOff,
  Cloud,
} from 'lucide-react';
import { storage } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { storeRAGEngine, AutonomousActionProposal } from '../core/ragEngine';
import {
  agentHarness,
  AutonomousTurnOutcome,
  ContactDirectoryEntry,
} from '../core/agentHarness';
import { localTransformersLlm } from '../core/localTransformersLlm';
import { habitEngine } from '../core/habitEngine';
import { ExportEngine } from '../core/export';
import { AgentFact, AgentMemory, AgentReportExport, EcosystemContextCheckpoint } from '../types';
import { feedbackAudio } from '../core/feedbackAudio';
import { isSafeHttpUrl } from '../core/dateUtils';

interface AgentViewProps {
  onNavigateTab?: (tab: any) => void;
  onRefresh?: () => void;
  onRequestWorkspaceSync?: () => void;
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
}

function renderInlineMarkdown(text: string, isUser: boolean): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${keyCounter++}`} className="font-bold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyCounter++}`}
          className={`px-1 py-0.5 rounded font-mono text-[11px] ${
            isUser
              ? 'bg-white/15 text-white'
              : 'bg-slate-100 dark:bg-slate-900/80 text-emerald-700 dark:text-emerald-300 border border-slate-200/70 dark:border-slate-700/70'
          }`}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      nodes.push(
        <em key={`i-${keyCounter++}`} className="italic opacity-90">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

const FormattedAgentText: React.FC<{ content: string; isUser?: boolean }> = ({ content, isUser = false }) => {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      elements.push(
        <pre
          key={`pre-${blockKey++}`}
          className="p-2.5 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[10.5px] overflow-x-auto border border-slate-800"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Markdown headings
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      elements.push(
        <h4
          key={`h-${blockKey++}`}
          className={`font-bold tracking-tight ${
            headingMatch[1].length === 1 ? 'text-[13px]' : 'text-xs'
          } ${isUser ? 'text-white' : 'text-emerald-800 dark:text-emerald-300'} pt-1`}
        >
          {renderInlineMarkdown(headingMatch[2], isUser)}
        </h4>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      elements.push(
        <blockquote
          key={`q-${blockKey++}`}
          className={`pl-3 py-1 border-l-2 ${
            isUser
              ? 'border-white/50 text-white/90'
              : 'border-emerald-500/70 bg-emerald-50/50 dark:bg-emerald-950/30 text-slate-700 dark:text-slate-200 rounded-r-lg pr-2'
          }`}
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx}>{renderInlineMarkdown(ql, isUser)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      elements.push(
        <ol key={`ol-${blockKey++}`} className="list-decimal pl-4 space-y-1">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item, isUser)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      elements.push(
        <ul key={`ul-${blockKey++}`} className="list-disc pl-4 space-y-1">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item, isUser)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Normal paragraph line(s)
    const paraLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s+|```|>|\d+\.\s+|[-*•]\s+)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    elements.push(
      <p key={`p-${blockKey++}`} className="leading-relaxed whitespace-pre-line">
        {renderInlineMarkdown(paraLines.join('\n'), isUser)}
      </p>
    );
  }

  return <div className="space-y-1.5">{elements}</div>;
};

export const AgentView: React.FC<AgentViewProps> = ({
  onNavigateTab,
  onRefresh,
  onRequestWorkspaceSync,
  pendingPrompt,
  onConsumePendingPrompt,
}) => {
  useTheme();
  const settings = storage.getSettings();

  const [messages, setMessages] = useState<AgentMemory[]>(() => storage.getAgentMemories());
  const [ecoContext, setEcoContext] = useState<EcosystemContextCheckpoint>(() =>
    habitEngine.getCompactedEcosystemContext(false)
  );
  const [outcomesByMsgId, setOutcomesByMsgId] = useState<Record<string, AutonomousTurnOutcome>>(() => {
    const map: Record<string, AutonomousTurnOutcome> = {};
    storage.getAgentMemories().forEach((m) => {
      if (m.outcome) map[m.id] = m.outcome as AutonomousTurnOutcome;
    });
    return map;
  });
  const [proposalsByMsgId, setProposalsByMsgId] = useState<Record<string, AutonomousActionProposal>>(() => {
    const map: Record<string, AutonomousActionProposal> = {};
    storage.getAgentMemories().forEach((m) => {
      if (m.outcome?.proposedStoreAction && m.outcome.proposedStoreAction.actionType !== 'NONE') {
        map[m.id] = m.outcome.proposedStoreAction as AutonomousActionProposal;
      }
    });
    return map;
  });
  const [executedProposalIds, setExecutedProposalIds] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    storage.getAgentMemories().forEach((m) => {
      if (m.executedProposalResult) map[m.id] = m.executedProposalResult;
    });
    return map;
  });
  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [agentNotice, setAgentNotice] = useState<string>('');
  const [isFactsOpen, setIsFactsOpen] = useState(false);
  const [agentFacts, setAgentFacts] = useState<AgentFact[]>(() => storage.getAgentFacts());
  const [newFactKey, setNewFactKey] = useState('');
  const [newFactCategory, setNewFactCategory] = useState<AgentFact['category']>('preference');
  const [newFactContent, setNewFactContent] = useState('');

  // Voice Interaction State (Speech-to-Text + Text-to-Speech)
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [isListeningMic, setIsListeningMic] = useState(false);
  const [voiceTtsEnabled, setVoiceTtsEnabled] = useState(true);
  const recognitionRef = useRef<any>(null);

  // Screen Share Multimodal State
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenPreviewFrame, setScreenPreviewFrame] = useState<string>('');
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  // Phone & Store Contacts Directory Drawer
  const [contactsList, setContactsList] = useState<ContactDirectoryEntry[] | null>(null);
  const [contactsNote, setContactsNote] = useState('');
  const [attachedContactsSummary, setAttachedContactsSummary] = useState('');

  // Chat scroll container
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Live counters for subtle built-in status
  const [activeCapabilities, setActiveCapabilities] = useState(() => ({
    skillsCount: storage.getAgentSkills().filter((s) => s.enabled).length,
    mcpCount: storage.getMcpServers().filter((m) => m.enabled).length,
    cronCount: storage.getCronJobs().filter((c) => c.enabled).length,
    scriptsCount: storage.getAgentScripts().length,
    factsCount: storage.getAgentFacts().length,
  }));

  const [routeStatus, setRouteStatus] = useState(() => agentHarness.getActiveRouteStatus());
  const [localDownloadPct, setLocalDownloadPct] = useState<number | null>(() => {
    const s = localTransformersLlm.getState();
    return s.downloadStatus === 'downloading' ? s.progressPct : null;
  });

  const refreshCapabilityCounts = () => {
    const latestMems = storage.getAgentMemories();
    setMessages(latestMems);
    setAgentFacts(storage.getAgentFacts());
    setEcoContext(habitEngine.getCompactedEcosystemContext(false));
    setRouteStatus(agentHarness.getActiveRouteStatus());
    setOutcomesByMsgId((prev) => {
      const next = { ...prev };
      latestMems.forEach((m) => {
        if (m.outcome) next[m.id] = m.outcome as AutonomousTurnOutcome;
      });
      return next;
    });
    setProposalsByMsgId((prev) => {
      const next = { ...prev };
      latestMems.forEach((m) => {
        if (m.outcome?.proposedStoreAction && m.outcome.proposedStoreAction.actionType !== 'NONE') {
          next[m.id] = m.outcome.proposedStoreAction as AutonomousActionProposal;
        }
      });
      return next;
    });
    setExecutedProposalIds((prev) => {
      const next = { ...prev };
      latestMems.forEach((m) => {
        if (m.executedProposalResult) next[m.id] = m.executedProposalResult;
      });
      return next;
    });
    setActiveCapabilities({
      skillsCount: storage.getAgentSkills().filter((s) => s.enabled).length,
      mcpCount: storage.getMcpServers().filter((m) => m.enabled).length,
      cronCount: storage.getCronJobs().filter((c) => c.enabled).length,
      scriptsCount: storage.getAgentScripts().length,
      factsCount: storage.getAgentFacts().length,
    });
  };

  useEffect(() => {
    const unsubAgent = agentHarness.subscribe(refreshCapabilityCounts);
    const unsubLocalLlm = localTransformersLlm.subscribe(() => {
      setRouteStatus(agentHarness.getActiveRouteStatus());
      const st = localTransformersLlm.getState();
      setLocalDownloadPct(st.downloadStatus === 'downloading' ? st.progressPct : null);
    });
    const unsubHabit = habitEngine.subscribe(() => {
      setEcoContext(habitEngine.getCompactedEcosystemContext(false));
    });
    return () => {
      unsubAgent();
      unsubLocalLlm();
      unsubHabit();
      stopScreenShare();
      stopVoiceSession();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages.length, isSending]);

  // Execute prompt handed off from Notifications / Dynamic Island
  useEffect(() => {
    if (pendingPrompt && pendingPrompt.trim()) {
      const promptText = pendingPrompt.trim();
      if (onConsumePendingPrompt) onConsumePendingPrompt();
      handleSendMessage(promptText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  // Bind screen stream to hidden video preview when active
  useEffect(() => {
    if (isScreenSharing && screenStreamRef.current && screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStreamRef.current;
      screenVideoRef.current.play().catch(() => {});
    }
  }, [isScreenSharing]);

  const speakIndonesian = (text: string) => {
    if (!isVoiceActive || !voiceTtsEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const cleaned = text.replace(/[*_`#[\]]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 420);
      if (!cleaned) return;
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = 'id-ID';
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors on restricted environments
    }
  };

  const stopVoiceSession = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListeningMic(false);
    setIsVoiceActive(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const toggleVoiceMode = () => {
    if (isVoiceActive) {
      stopVoiceSession();
      setAgentNotice('Mode suara dimatikan.');
      return;
    }

    setIsVoiceActive(true);
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setAgentNotice(
        'Mode Suara aktif (balasan dibacakan). Input mikrofon langsung belum didukung browser ini—ketik perintah seperti biasa.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'id-ID';
      rec.continuous = false;
      rec.interimResults = true;

      rec.onstart = () => setIsListeningMic(true);
      rec.onend = () => setIsListeningMic(false);
      rec.onerror = () => {
        setIsListeningMic(false);
        setAgentNotice('Mikrofon tidak menangkap suara. Pastikan izin mikrofon aktif ya.');
      };
      rec.onresult = (event: any) => {
        let finalTranscript = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalTranscript += piece;
          else interim += piece;
        }
        if (interim) setInputMessage(interim);
        if (finalTranscript.trim()) {
          setInputMessage('');
          handleSendMessage(finalTranscript.trim(), { forceVoiceSpeak: true });
        }
      };
      recognitionRef.current = rec;
      rec.start();
      setAgentNotice('Mode Suara aktif! Silakan bicara langsung dalam bahasa Indonesia...');
    } catch {
      setAgentNotice('Mode Suara aktif untuk membacakan jawaban agen.');
    }
  };

  const listenOneUtterance = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setAgentNotice('Browser ini belum mendukung rekaman suara langsung.');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'id-ID';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onstart = () => setIsListeningMic(true);
      rec.onend = () => setIsListeningMic(false);
      rec.onerror = () => setIsListeningMic(false);
      rec.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          handleSendMessage(transcript, { forceVoiceSpeak: true });
        }
      };
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListeningMic(false);
    }
  };

  const captureScreenFrameBase64 = (): string => {
    const video = screenVideoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return screenPreviewFrame || '';
    }
    const maxW = 960;
    const scale = Math.min(1, maxW / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    setScreenPreviewFrame(dataUrl);
    return dataUrl;
  };

  const stopScreenShare = () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setIsScreenSharing(false);
    setScreenPreviewFrame('');
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShare();
      setAgentNotice('Berbagi layar dihentikan.');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setAgentNotice('Perangkat atau WebView ini belum mendukung tangkap layar langsung.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 2 },
        audio: false,
      });
      screenStreamRef.current = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        stopScreenShare();
      });
      setIsScreenSharing(true);
      setAgentNotice('Berbagi layar aktif! Agen sekarang bisa melihat tampilan layarmu saat kamu bertanya.');
      setTimeout(() => {
        captureScreenFrameBase64();
      }, 600);
    } catch {
      setAgentNotice('Berbagi layar dibatalkan.');
    }
  };

  const handleOpenPhoneContacts = async () => {
    const dir = await agentHarness.pickContactsDirectory(true);
    setContactsList(dir.entries);
    setContactsNote(dir.note);
    const summary = dir.entries
      .slice(0, 12)
      .map((c) => `${c.name} (${c.source}): ${c.phone}`)
      .join('; ');
    setAttachedContactsSummary(summary);
  };

  const handleSendMessage = async (
    textToSend?: string,
    opts?: { forceVoiceSpeak?: boolean }
  ) => {
    const text = (textToSend ?? inputMessage).trim();
    if (!text || isSending) return;

    setInputMessage('');
    setIsSending(true);
    setAgentNotice('');

    const capturedFrame = isScreenSharing ? captureScreenFrameBase64() : '';
    const userMem = storage.addAgentMemory('user', text);
    const nextHistory = [...messages, userMem];
    setMessages(nextHistory);

    try {
      const outcome = await agentHarness.runAutonomousTurn(text, nextHistory, {
        screenFrameBase64: capturedFrame || undefined,
        contactsSummary: attachedContactsSummary || undefined,
      });

      const botMem = storage.addAgentMemory('assistant', outcome.reply, [outcome.source], outcome);
      setOutcomesByMsgId((prev) => ({ ...prev, [botMem.id]: outcome }));
      if (outcome.proposedStoreAction && outcome.proposedStoreAction.actionType !== 'NONE') {
        setProposalsByMsgId((prev) => ({ ...prev, [botMem.id]: outcome.proposedStoreAction! }));
      }

      refreshCapabilityCounts();
      if (opts?.forceVoiceSpeak || (isVoiceActive && voiceTtsEnabled)) {
        speakIndonesian(outcome.reply);
      }
      if (onRefresh) onRefresh();
    } finally {
      setIsSending(false);
    }
  };

  const handleExecuteProposal = async (msgId: string, proposal: AutonomousActionProposal) => {
    try {
      feedbackAudio.playTap();
      if (proposal.actionType === 'REQUEST_GOOGLE_WORKSPACE' || proposal.actionType === 'SYNC_SHEETS') {
        if (onRequestWorkspaceSync) {
          onRequestWorkspaceSync();
          const msg = 'Membuka panel konfirmasi Google Drive & Google Sheets...';
          storage.updateAgentMemoryMeta(msgId, { executedProposalResult: msg });
          setExecutedProposalIds((prev) => ({ ...prev, [msgId]: msg }));
        } else if (proposal.payload?.hasWebhook) {
          const syncRes = await ExportEngine.syncToGoogleSheetsWebhook();
          storage.updateAgentMemoryMeta(msgId, { executedProposalResult: syncRes.message });
          setExecutedProposalIds((prev) => ({ ...prev, [msgId]: syncRes.message }));
        } else if (onNavigateTab) {
          onNavigateTab('settings');
        }
        return;
      }

      const result = await agentHarness.executeStoreAction(proposal);
      if (result.success) feedbackAudio.playProductSaved();
      storage.updateAgentMemoryMeta(msgId, { executedProposalResult: result.message });
      setExecutedProposalIds((prev) => ({ ...prev, [msgId]: result.message }));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      const errMsg = `Error: ${err.message}`;
      storage.updateAgentMemoryMeta(msgId, { executedProposalResult: errMsg });
      setExecutedProposalIds((prev) => ({ ...prev, [msgId]: errMsg }));
    }
  };

  const handleAddFact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFactKey.trim() || !newFactContent.trim()) return;
    feedbackAudio.playProductSaved();
    storage.saveAgentFact({
      key: newFactKey.trim(),
      category: newFactCategory,
      content: newFactContent.trim(),
      source: 'user',
    });
    setNewFactKey('');
    setNewFactContent('');
    refreshCapabilityCounts();
  };

  const handleDeleteFact = (idOrKey: string) => {
    feedbackAudio.playTap();
    storage.deleteAgentFact(idOrKey);
    refreshCapabilityCounts();
  };

  const handleClearChat = () => {
    storage.clearAgentMemories();
    setMessages([]);
    setOutcomesByMsgId({});
    setProposalsByMsgId({});
    setExecutedProposalIds({});
    setAgentNotice('Riwayat obrolan dibersihkan. Skill, Memori Persisten (AgentFact), dan skrip tetap aman.');
  };

  const quickPrompts = [
    'Cek stok kritis hari ini, barang untung tipis, dan apa yang harus disiapkan sesuai cuaca.',
    'Buatkan laporan penjualan & stok hari ini dalam format dokumen yang rapi.',
    'Riset info harga sembako dan tren kebutuhan pelanggan hari ini di web.',
    'Tuliskan & jalankan kode analisis margin laba seluruh barang aktif.',
  ];

  return (
    <div className="space-y-4">
      {/* Single Calm Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Asisten AI Toko</span>
          </h1>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
            <span className="inline-flex items-center gap-1">
              {routeStatus.online ? (
                <Wifi className="w-3 h-3 text-emerald-600" />
              ) : (
                <WifiOff className="w-3 h-3 text-amber-600" />
              )}
              <span>{routeStatus.online ? 'Online' : 'Offline'}</span>
            </span>
            <span>·</span>
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                const curr = storage.getSettings().aiConfig;
                const order: Array<'gemini' | 'local-ai' | 'hybrid' | 'builtin-slm'> = [
                  'gemini',
                  'local-ai',
                  'hybrid',
                  'builtin-slm',
                ];
                const idx = order.indexOf(curr.provider as any);
                const nextProvider = order[(idx + 1) % order.length];
                const localModelId =
                  curr.localWebGpuModel || 'HuggingFaceTB/SmolLM2-135M-Instruct';
                storage.saveSettings({
                  aiConfig: {
                    ...curr,
                    provider: nextProvider,
                    model:
                      nextProvider === 'gemini'
                        ? 'gemini-4-hydrogen'
                        : nextProvider === 'local-ai'
                        ? localModelId
                        : curr.builtinModel || 'cactus-needle-nano-v1',
                  },
                });
                setRouteStatus(agentHarness.getActiveRouteStatus());
                setAgentNotice(
                  nextProvider === 'gemini'
                    ? 'Mode AI: Cloud AI (Gemini) — otomatis fallback ke model lokal saat offline.'
                    : nextProvider === 'local-ai'
                    ? `Mode AI: Local AI (${localTransformersLlm.getShortName(localModelId)}) — fallback ke Cloud jika belum siap.`
                    : nextProvider === 'hybrid'
                    ? 'Mode AI: Auto Hemat Billing.'
                    : 'Mode AI: Cactus-Needle Built-in (100% Offline).'
                );
                if (onRefresh) onRefresh();
              }}
              className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              title="Klik untuk ganti mode AI"
            >
              <Cpu className="w-3 h-3" />
              <span>{routeStatus.label}</span>
            </button>
            {localDownloadPct !== null && (
              <>
                <span>·</span>
                <span className="font-mono text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 tabular-nums">
                  <Download className="w-3 h-3 animate-bounce" />
                  <span>Unduh {localDownloadPct}%</span>
                </span>
              </>
            )}
            <span className="hidden md:inline">·</span>
            <span className="hidden md:inline tabular-nums">
              {ecoContext.city}
              {ecoContext.weather ? ` ${ecoContext.weather.temperatureC}°C` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              feedbackAudio.playTap();
              setIsFactsOpen((v) => !v);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              isFactsOpen ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
            }`}
            title="Memori fakta toko"
          >
            <Brain className="w-3.5 h-3.5 text-emerald-600" />
            <span>Memori ({agentFacts.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const audit = storeRAGEngine.runAutonomousStoreAudit();
              storage.addAgentMemory('assistant', audit.summary, ['autonomous-audit']);
              refreshCapabilityCounts();
              if (onRefresh) onRefresh();
            }}
            className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title="Audit kondisi stok & margin toko"
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-600" />
            <span>Audit</span>
          </button>

          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('settings')}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              title="Atur Skills, MCP & Model AI"
            >
              <Sliders className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              <span className="hidden sm:inline">Atur AI</span>
            </button>
          )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              className="p-2 rounded-xl text-slate-400 hover:text-rose-500 cursor-pointer"
              title="Bersihkan riwayat chat"
              aria-label="Bersihkan Chat"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live Notice Banner */}
      {agentNotice && (
        <div className="px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>{agentNotice}</span>
          <button
            type="button"
            onClick={() => setAgentNotice('')}
            className="text-emerald-700 dark:text-emerald-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Screen Share Preview Strip */}
      {isScreenSharing && (
        <div className="p-3 rounded-2xl glass-card border border-blue-300/80 dark:border-blue-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <video
              ref={screenVideoRef}
              muted
              autoPlay
              playsInline
              className="w-28 h-16 rounded-lg object-cover bg-slate-900 border border-slate-700 shrink-0"
            />
            <div className="min-w-0 text-xs">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                <span>Layar Dibagikan ke AI Agent</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Setiap pertanyaanmu sekarang otomatis menyertakan tangkapan layar terbaru supaya agen bisa bantu langsung.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              handleSendMessage('Tolong lihat layar yang sedang saya bagikan ini dan bantu bereskan masalahnya ya.')
            }
            className="skeuo-btn-primary px-3 py-1.5 rounded-xl text-xs shrink-0 cursor-pointer"
          >
            Analisa Layar Sekarang
          </button>
        </div>
      )}

      {/* Persistent Long-Term Memory (AgentFact) Drawer */}
      {isFactsOpen && (
        <div className="p-4 rounded-2xl glass-card space-y-3 text-xs animate-in fade-in duration-150">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-700/60">
            <div>
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Brain className="w-4 h-4 text-emerald-600" />
                <span>Memori Persisten Toko (AgentFact · {agentFacts.length})</span>
              </span>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Fakta, aturan margin, &amp; preferensi pemilik yang tetap diingat agen walau chat dibersihkan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsFactsOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
            {agentFacts.length === 0 ? (
              <div className="sm:col-span-2 skeuo-well p-3 rounded-xl text-[11px] text-slate-500 dark:text-slate-400 text-center">
                Belum ada fakta persisten. Tambahkan aturan margin, info pemasok, atau preferensi toko di bawah agar selalu diingat agen.
              </div>
            ) : (
              agentFacts.map((f) => (
                <div key={f.id} className="skeuo-well p-2.5 rounded-xl flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-[10px] text-emerald-700 dark:text-emerald-400 truncate">
                        {f.key}
                      </span>
                      <span className="text-[9px] uppercase font-semibold text-slate-400">
                        {f.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-200 mt-0.5 leading-snug">
                      {f.content}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteFact(f.id)}
                    className="p-1 text-rose-500 hover:text-rose-700 shrink-0 cursor-pointer"
                    title="Hapus fakta memori"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddFact} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
            <input
              type="text"
              value={newFactKey}
              onChange={(e) => setNewFactKey(e.target.value)}
              placeholder="Kunci (cth: supplier_utama_gula)"
              required
              className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-[11px] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <select
              value={newFactCategory}
              onChange={(e) => setNewFactCategory(e.target.value as AgentFact['category'])}
              className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-[11px] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="preference">Preferensi</option>
              <option value="supplier">Pemasok</option>
              <option value="pricing">Harga</option>
              <option value="operations">Operasional</option>
              <option value="general">Umum</option>
            </select>
            <input
              type="text"
              value={newFactContent}
              onChange={(e) => setNewFactContent(e.target.value)}
              placeholder="Aturan / fakta yang ingin selalu diingat AI Agent..."
              required
              className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-[11px] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              className="sm:col-span-2 skeuo-btn-primary px-3 py-1.5 rounded-lg text-[11px] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Simpan</span>
            </button>
          </form>
        </div>
      )}

      {/* Optional Contacts Picker Panel */}
      {contactsList && (
        <div className="p-4 rounded-2xl glass-card space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <span className="font-bold text-slate-900 dark:text-white">
                Direktori Kontak Toko &amp; Telepon ({contactsList.length})
              </span>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{contactsNote}</p>
            </div>
            <button
              type="button"
              onClick={() => setContactsList(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto">
            {contactsList.map((c, idx) => (
              <button
                key={`${c.name}-${idx}`}
                type="button"
                onClick={() => {
                  setInputMessage((prev) =>
                    `${prev ? `${prev} ` : ''}Kirim info stok/order untuk ${c.name} (${c.phone})`.trim()
                  );
                  setContactsList(null);
                }}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-slate-700 text-left transition-colors cursor-pointer"
              >
                <div className="font-semibold text-slate-900 dark:text-white truncate">{c.name}</div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center justify-between mt-0.5">
                  <span>{c.phone}</span>
                  <span className="uppercase text-[10px] text-emerald-700 dark:text-emerald-400 font-sans font-semibold">
                    {c.source}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Clean Main Chat & Multi-Agent Workspace */}
      <div className="glass-card rounded-2xl overflow-hidden flex flex-col h-[clamp(440px,68vh,680px)]">
        <div ref={chatScrollRef} className="flex-1 p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          {messages.length === 0 ? (
            <div className="py-8 text-center text-slate-500 dark:text-slate-400 space-y-4 max-w-xl mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-800">
                <Bot className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">
                  {ecoContext.greeting}! Ada yang bisa kubantu di {settings.storeName}?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Tanya stok, ubah harga, buat laporan, atau bagikan layar langsung dari kolom chat di bawah.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left pt-1">
                {quickPrompts.map((qp, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(qp)}
                    className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 transition-colors text-left text-xs font-medium border border-slate-200/80 dark:border-slate-700 cursor-pointer"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const outcome = outcomesByMsgId[m.id];
              const proposal = proposalsByMsgId[m.id];

              return (
                <div
                  key={m.id}
                  className={`flex gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role !== 'user' && (
                    <div className="w-7 h-7 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed space-y-2.5 ${
                      m.role === 'user'
                        ? 'bg-slate-900 text-white dark:bg-emerald-700'
                        : 'bg-white/95 dark:bg-slate-800/95 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700 shadow-xs'
                    }`}
                  >
                    <FormattedAgentText content={m.content} isUser={m.role === 'user'} />

                    {/* Intelligent Cache Instant Hit Chip */}
                    {outcome?.cacheHit && (
                      <div className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[10.5px] text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          Dijawab instan dari Cache Cerdas Lokal (Hit ke-{outcome.cacheHitCount || 1})
                          {outcome.hotProductNames && outcome.hotProductNames.length > 0
                            ? ` · ${outcome.hotProductNames.join(', ')}`
                            : ''}
                        </span>
                      </div>
                    )}

                    {/* Bidirectional Auto-Fallback Notice */}
                    {outcome?.fallbackNotice && (
                      <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[11px] text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                        {outcome.source.startsWith('gemini') ||
                        outcome.activeModeLabel?.toLowerCase().includes('cloud') ? (
                          <Cloud className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        ) : (
                          <WifiOff className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        )}
                        <span>{outcome.fallbackNotice}</span>
                      </div>
                    )}

                    {/* Error Notice with Real Retry */}
                    {outcome?.errorMessage && (
                      <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                          <span>{outcome.errorMessage}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const mIdx = messages.findIndex((x) => x.id === m.id);
                            const prevUser = [...messages.slice(0, mIdx)].reverse().find((x) => x.role === 'user');
                            if (prevUser) handleSendMessage(prevUser.content);
                          }}
                          className="skeuo-btn-secondary px-2.5 py-1 rounded-lg text-[10px] cursor-pointer"
                        >
                          Coba Lagi
                        </button>
                      </div>
                    )}

                    {/* Active Tools Used Badges */}
                    {outcome?.toolsUsed && outcome.toolsUsed.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {outcome.toolsUsed.map((tName, idx) => (
                          <span
                            key={`${tName}-${idx}`}
                            className="px-2 py-0.5 rounded-md skeuo-well text-[10px] font-mono text-emerald-700 dark:text-emerald-300"
                          >
                            {tName}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Persistent Fact Memories Saved */}
                    {outcome?.savedFacts && outcome.savedFacts.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] space-y-1">
                        <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                          <Brain className="w-3.5 h-3.5 shrink-0" />
                          <span>Disimpan ke Memori Persisten ({outcome.savedFacts.length}):</span>
                        </div>
                        {outcome.savedFacts.map((f) => (
                          <div key={f.id} className="text-emerald-900 dark:text-emerald-200 text-[11px]">
                            <code className="font-mono font-bold">{f.key}</code>: {f.content}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Delegated Sub-Agents Collaboration Trace */}
                    {outcome?.delegatedSubAgents && outcome.delegatedSubAgents.length > 0 && (
                      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Delegasi Sub-Agent:</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {outcome.delegatedSubAgents.map((sub, i) => (
                            <div
                              key={i}
                              className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/70 text-[11px]"
                            >
                              <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                                {sub.role} · <span className="font-normal text-slate-500">{sub.specialty}</span>
                              </div>
                              <div className="text-slate-700 dark:text-slate-200 mt-0.5">{sub.finding}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Self-Improving Meta Prompt Notice */}
                    {outcome?.metaPromptUpdated && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Agen memperbarui strategi internalnya dari pola interaksi terbaru.</span>
                      </div>
                    )}

                    {/* Built-in AI Code Execution Result */}
                    {outcome?.createdScript && (
                      <div className="p-3 rounded-xl bg-slate-950 text-slate-100 border border-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                            <Code2 className="w-3.5 h-3.5" />
                            <span>{outcome.createdScript.name}</span>
                          </span>
                          {outcome.scriptExecution && (
                            <span className="text-[10px] font-mono text-slate-400">
                              {outcome.scriptExecution.durationMs} ms
                            </span>
                          )}
                        </div>
                        {outcome.scriptExecution && (
                          <pre className="text-[10px] font-mono text-emerald-300 overflow-x-auto max-h-44">
                            {outcome.scriptExecution.success
                              ? JSON.stringify(
                                  outcome.scriptExecution.result ?? outcome.scriptExecution.logs,
                                  null,
                                  2
                                )
                              : `Error: ${outcome.scriptExecution.error}`}
                          </pre>
                        )}
                      </div>
                    )}

                    {/* Web Research (Google Search Grounding) */}
                    {outcome?.webResearchResult && (
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 space-y-2 text-[11px]">
                        <div className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5" />
                          <span>Riset Web: {outcome.webResearchResult.query}</span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                          {outcome.webResearchResult.summary}
                        </p>
                        {outcome.webResearchResult.sources.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {outcome.webResearchResult.sources
                              .filter((src) => isSafeHttpUrl(src.url))
                              .map((src, i) => (
                                <a
                                  key={i}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-300 hover:underline truncate max-w-[220px]"
                                >
                                  {src.title || src.url}
                                </a>
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* WebFetch Outcome */}
                    {outcome?.webFetchResult && (
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-[11px]">
                        <div className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {outcome.webFetchResult.success
                              ? `WebFetch: ${outcome.webFetchResult.title || outcome.webFetchResult.url}`
                              : `Gagal WebFetch: ${outcome.webFetchResult.error}`}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* MCP Connected or Tool Result */}
                    {outcome?.connectedMcp && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <PlugZap className="w-3.5 h-3.5 text-emerald-600" />
                          <span>
                            MCP <strong>{outcome.connectedMcp.name}</strong> tersambung ({outcome.connectedMcp.tools.length} tool)
                          </span>
                        </span>
                        {onNavigateTab && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('settings')}
                            className="font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                          >
                            Pengaturan
                          </button>
                        )}
                      </div>
                    )}

                    {outcome?.mcpCallResult && (
                      <div className="p-2.5 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[10px] overflow-x-auto">
                        <div className="text-slate-400 mb-1">
                          MCP: {outcome.mcpCallResult.serverName}.{outcome.mcpCallResult.toolName}
                        </div>
                        {outcome.mcpCallResult.outputText}
                      </div>
                    )}

                    {/* Skill Learned Notice */}
                    {outcome?.addedSkill && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
                          <span>
                            Skill Baru Dipelajari: <strong>{outcome.addedSkill.name}</strong>
                          </span>
                        </span>
                        {onNavigateTab && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('settings')}
                            className="font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                          >
                            Atur di Pengaturan
                          </button>
                        )}
                      </div>
                    )}

                    {/* Cron Schedule Created */}
                    {outcome?.createdCron && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Jadwal Rutin Aktif: <strong>{outcome.createdCron.name}</strong> (
                          <code className="font-mono">{outcome.createdCron.cronExpression}</code>)
                        </span>
                      </div>
                    )}

                    {/* Downloadable Document Report */}
                    {outcome?.reportExport && (
                      <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {outcome.reportExport.title}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 uppercase">
                              Format: {outcome.reportExport.format} · Siap Diunduh
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => agentHarness.downloadReportFile(outcome.reportExport as AgentReportExport)}
                          className="skeuo-btn-primary px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh Dokumen</span>
                        </button>
                      </div>
                    )}

                    {/* Auto-executed Workspace Sync Message */}
                    {outcome?.executedStoreActionMessage && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] flex items-center gap-1.5 text-emerald-800 dark:text-emerald-200">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{outcome.executedStoreActionMessage}</span>
                      </div>
                    )}

                    {/* Executable Store Action Proposal */}
                    {m.role === 'assistant' && proposal && (
                      <div className="p-3 rounded-xl skeuo-well space-y-2">
                        <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center justify-between gap-2">
                          <span>{proposal.title}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            {proposal.actionType}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">{proposal.summary}</p>
                        {executedProposalIds[m.id] ? (
                          <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{executedProposalIds[m.id]}</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleExecuteProposal(m.id, proposal)}
                            className="skeuo-btn-primary px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Jalankan Sekarang</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex gap-2.5 items-center text-slate-500 dark:text-slate-400 text-xs">
              <div className="w-7 h-7 rounded-lg bg-emerald-700 text-white flex items-center justify-center animate-pulse">
                <Bot className="w-4 h-4" />
              </div>
              <span className="italic">
                Agen &amp; tim sub-agent lagi memproses data toko{isScreenSharing ? ' + layar Anda' : ''}...
              </span>
            </div>
          )}
        </div>

        {/* Clean Composer Bar with Integrated Voice, Screen Share & Contacts */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="p-2.5 sm:p-3.5 border-t border-slate-200/70 dark:border-slate-800/70 bg-slate-50/70 dark:bg-slate-900/70 flex items-center gap-1.5 sm:gap-2"
        >
          <button
            type="button"
            onClick={toggleVoiceMode}
            className={`min-h-[40px] min-w-[40px] p-2 rounded-xl transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
              isVoiceActive ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
            }`}
            title={isVoiceActive ? 'Matikan mode suara' : 'Aktifkan perintah suara'}
            aria-label="Mode Suara"
          >
            {isVoiceActive ? (
              <Mic className={`w-4 h-4 ${isListeningMic ? 'animate-pulse' : ''}`} />
            ) : (
              <MicOff className="w-4 h-4 text-slate-500 dark:text-slate-300" />
            )}
          </button>

          {isVoiceActive && (
            <>
              <button
                type="button"
                onClick={listenOneUtterance}
                disabled={isSending || isListeningMic}
                className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
                  isListeningMic
                    ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                    : 'skeuo-btn-secondary text-emerald-600'
                }`}
                title="Rekam satu kalimat sekarang"
                aria-label="Rekam Suara"
              >
                <Mic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setVoiceTtsEnabled((v) => !v)}
                className="min-h-[40px] min-w-[40px] p-2 rounded-xl skeuo-btn-secondary cursor-pointer shrink-0 flex items-center justify-center"
                title={voiceTtsEnabled ? 'Bisukan suara balasan' : 'Nyalakan suara balasan'}
                aria-label="Toggle Suara Balasan"
              >
                {voiceTtsEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleScreenShare}
            className={`min-h-[40px] min-w-[40px] p-2 rounded-xl cursor-pointer shrink-0 flex items-center justify-center ${
              isScreenSharing ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
            }`}
            title={isScreenSharing ? 'Hentikan berbagi layar' : 'Bagikan layar ke AI'}
            aria-label="Bagikan Layar"
          >
            {isScreenSharing ? (
              <MonitorOff className="w-4 h-4" />
            ) : (
              <MonitorUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenPhoneContacts}
            className="hidden sm:flex min-h-[40px] min-w-[40px] p-2 rounded-xl skeuo-btn-secondary cursor-pointer shrink-0 items-center justify-center"
            title="Lampirkan kontak pemasok / pelanggan"
            aria-label="Kontak"
          >
            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </button>

          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder="Ketik perintah untuk asisten toko..."
            disabled={isSending}
            className="flex-1 min-w-0 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={!inputMessage.trim() || isSending}
            onClick={() => feedbackAudio.playTap()}
            className="min-h-[40px] skeuo-btn-primary px-3.5 sm:px-4 py-2 rounded-xl disabled:opacity-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </form>
      </div>
    </div>
  );
};
