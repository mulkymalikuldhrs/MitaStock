/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs/promises';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_DB_DIR = path.join(__dirname, 'mitastock_workspace_db');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

function isValidHttpUrl(rawUrl: string, requireHttps = false): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (requireHttps && parsed.protocol !== 'https:') return false;
    if (!requireHttps && parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    return true;
  } catch {
    return false;
  }
}

function resolveOpenAIEndpoints(rawBaseUrl: string, provider: string): { modelsUrl: string; chatUrl: string } {
  let clean = String(rawBaseUrl || '').trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) {
    const base = clean.slice(0, -'/chat/completions'.length);
    return { modelsUrl: `${base}/models`, chatUrl: clean };
  }
  if (provider === 'ollama' && !clean.endsWith('/v1')) {
    clean = `${clean}/v1`;
  }
  return {
    modelsUrl: `${clean}/models`,
    chatUrl: `${clean}/chat/completions`,
  };
}

function parseGeminiError(err: any): { httpStatus: number; code: string; message: string } {
  const raw = String(err?.message || err || 'Terjadi gangguan pada layanan AI.');
  let extractedMsg = raw;
  let numericCode = Number(err?.status || err?.code || 0);
  let statusText = '';

  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const inner = parsed?.error || parsed;
      if (inner?.code) numericCode = Number(inner.code);
      if (inner?.status) statusText = String(inner.status);
      if (inner?.message) extractedMsg = String(inner.message);
    } catch {
      // ignore non-JSON message
    }
  }

  const combined = `${numericCode} ${statusText} ${extractedMsg}`.toLowerCase();

  if (
    numericCode === 429 ||
    combined.includes('resource_exhausted') ||
    combined.includes('exceeded your current quota') ||
    combined.includes('rate limit')
  ) {
    return {
      httpStatus: 429,
      code: 'QUOTA_EXCEEDED',
      message:
        'Kuota API Gemini sedang habis (429 RESOURCE_EXHAUSTED). Periksa kunci/kuota di Settings > Secrets, atau aktifkan Mode Lokal / Ollama di Pengaturan.',
    };
  }

  if (
    numericCode === 401 ||
    numericCode === 403 ||
    combined.includes('permission_denied') ||
    combined.includes('api_key_invalid') ||
    combined.includes('api key not valid')
  ) {
    return {
      httpStatus: 403,
      code: 'API_KEY_INVALID',
      message:
        'API Key Gemini belum valid atau akses ditolak (401/403). Silakan periksa API Key di Settings > Secrets.',
    };
  }

  if (numericCode === 404 || combined.includes('not_found')) {
    return {
      httpStatus: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'Model AI yang diminta tidak tersedia (404). Gunakan model aktif gemini-4-hydrogen.',
    };
  }

  if (combined.includes('timeout')) {
    return {
      httpStatus: 504,
      code: 'TIMEOUT',
      message: 'Permintaan ke AI Agent melebihi batas waktu tunggu.',
    };
  }

  const cleanSingleLine = extractedMsg.replace(/\s+/g, ' ').trim().slice(0, 220);
  return {
    httpStatus: 502,
    code: 'UPSTREAM_ERROR',
    message: cleanSingleLine || 'Layanan AI Gemini sedang tidak dapat dihubungi.',
  };
}

function isBlockedPrivateHost(rawUrl: string): boolean {
  try {
    const { hostname } = new URL(rawUrl);
    const h = hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '0.0.0.0' ||
      h.endsWith('.local') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      h.startsWith('169.254.')
    ) {
      return true;
    }
    const match172 = h.match(/^172\.(\d+)\./);
    if (match172) {
      const second = Number(match172[1]);
      if (second >= 16 && second <= 31) return true;
    }
    return false;
  } catch {
    return true;
  }
}

// Server-side Gemini Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// --- 1. AUDIO TRANSCRIPTION (gemini-3.5-transcribe) ---
app.post('/api/ai/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType = 'audio/webm' } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: 'Data audio base64 diperlukan.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY belum dikonfigurasi di secrets server.' });
    }

    const audioPart = {
      inlineData: {
        mimeType: mimeType,
        data: audioBase64,
      },
    };

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          audioPart,
          {
            text: 'Transkripsikan rekaman audio bahasa Indonesia ini secara presisi tanpa tambahan kata atau komentar. Dengarkan dengan seksama istilah inventaris, nama barang, angka, kuantitas, harga, dan satuan.',
          },
        ],
      },
    });

    const transcribedText = (response.text || '').trim();
    return res.json({ text: transcribedText });
  } catch (err: any) {
    const parsed = parseGeminiError(err);
    console.error('Transcribe error:', parsed.code, parsed.message);
    return res.status(parsed.httpStatus).json({ error: parsed.message, errorCode: parsed.code });
  }
});

// --- 2. PARSE ACTION FROM VOICE / TEXT INTO STRUCTURED MUTATION ---
app.post('/api/ai/parse-action', async (req, res) => {
  try {
    const { prompt, productList = [], providerConfig } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt atau teks perintah diperlukan.' });
    }

    const provider = providerConfig?.provider || 'gemini';

    // If Ollama or Custom OpenAI-compatible provider selected
    if (provider === 'ollama' || provider === 'custom') {
      const baseUrl = providerConfig?.baseUrl || (provider === 'ollama' ? 'http://localhost:11434/v1' : '');
      const apiKey = providerConfig?.apiKey || 'none';
      const model = providerConfig?.model || (provider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini');

      if (!baseUrl || !isValidHttpUrl(baseUrl, false)) {
        return res.status(400).json({ error: 'Base URL penyedia LLM kustom harus berupa URL http:// atau https:// yang valid.' });
      }

      const systemPrompt = `Kamu adalah parser aksi inventaris toko. Ubah perintah bahasa Indonesia menjadi format JSON berikut:
{
  "action": "STOCK_IN" | "STOCK_OUT" | "ADJUSTMENT" | "ADD_PRODUCT" | "QUERY",
  "productName": string,
  "matchedProductId": string atau null,
  "quantity": number,
  "costPrice": number,
  "sellingPrice": number,
  "unit": string,
  "reason": string,
  "explanation": string
}
Daftar produk yang sudah ada di toko: ${JSON.stringify(productList.slice(0, 30))}`;

      try {
        const { chatUrl } = resolveOpenAIEndpoints(baseUrl, provider);
        const customRes = await fetch(chatUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: prompt },
            ],
            temperature: 0.1,
            response_format: { type: 'json_object' },
          }),
        });

        if (!customRes.ok) {
          const errText = await customRes.text();
          throw new Error(`Penyedia kustom mengembalikan error (${customRes.status}): ${errText}`);
        }

        const customData = await customRes.json();
        const contentStr = customData.choices?.[0]?.message?.content || '{}';
        const parsed = JSON.parse(contentStr);
        return res.json({ result: parsed });
      } catch (customErr: any) {
        return res.status(500).json({ error: `Gagal memanggil penyedia LLM kustom: ${customErr.message}` });
      }
    }

    // Default: Google Gemini Server-side
    const productContext = productList.length > 0
      ? `Daftar produk yang saat ini tersedia di toko: ${productList.map((p: any) => `[ID: ${p.id}, Nama: "${p.name}", SKU: "${p.sku}", Stok: ${p.currentStock} ${p.unit}]`).join(', ')}`
      : 'Belum ada produk terdaftar.';

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analisis perintah operasional toko berikut: "${prompt}".
${productContext}
Ekstrak menjadi aksi terstruktur untuk buku besar inventaris toko. Jika perintah menyebutkan barang yang mirip dengan salah satu produk yang ada, isi matchedProductId dengan ID produk tersebut.`,
      config: {
        systemInstruction:
          'Kamu adalah sistem ekstraksi perintah inventaris MitaStock. Kamu wajib menghasilkan output JSON valid sesuai schema yang mengekstraksi jenis aksi, nama barang, kuantitas, harga, dan alasan.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            action: {
              type: Type.STRING,
              description: "Tipe aksi: 'STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'ADD_PRODUCT', atau 'QUERY'",
            },
            productName: {
              type: Type.STRING,
              description: 'Nama produk yang disebut',
            },
            matchedProductId: {
              type: Type.STRING,
              description: 'ID produk yang cocok dari katalog, atau string kosong jika produk baru',
            },
            quantity: {
              type: Type.NUMBER,
              description: 'Jumlah kuantitas barang',
            },
            costPrice: {
              type: Type.NUMBER,
              description: 'Harga modal beli / HPP jika disebutkan, atau 0',
            },
            sellingPrice: {
              type: Type.NUMBER,
              description: 'Harga jual jika disebutkan, atau 0',
            },
            unit: {
              type: Type.STRING,
              description: 'Satuan barang (pcs, dus, kg, karung, pack, botol, dll.)',
            },
            reason: {
              type: Type.STRING,
              description: 'Alasan mutasi barang yang dicatat ke buku besar',
            },
            explanation: {
              type: Type.STRING,
              description: 'Penjelasan ringkas dalam bahasa Indonesia untuk verifikasi pengguna sebelum disimpan',
            },
          },
          required: ['action', 'productName', 'quantity', 'reason', 'explanation'],
        },
      },
    });

    const parsedJson = JSON.parse((response.text || '{}').trim());
    return res.json({ result: parsedJson });
  } catch (err: any) {
    const parsed = parseGeminiError(err);
    console.error('Parse action error:', parsed.code, parsed.message);
    return res.status(parsed.httpStatus).json({ error: parsed.message, errorCode: parsed.code });
  }
});

// --- 3. AGENT CHAT WITH MEMORY & DB TOOLS CONTEXT ---
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { message, history = [], storeContext = {}, providerConfig } = req.body;
    if (!message) {
      return res.status(400).json({ error: 'Pesan diperlukan.' });
    }

    const provider = providerConfig?.provider || 'gemini';

    const policiesText = Array.isArray(storeContext.storePolicies) && storeContext.storePolicies.length > 0
      ? `\nKebijakan & Catatan Pemilik Toko:\n${storeContext.storePolicies.map((p: string) => `- ${p}`).join('\n')}`
      : '';

    const pendingTasksText = Array.isArray(storeContext.pendingTasks) && storeContext.pendingTasks.length > 0
      ? `\nPengingat Belanja Aktif (${storeContext.pendingTasks.length}): ${JSON.stringify(storeContext.pendingTasks)}`
      : '';

    const lowMarginText = Array.isArray(storeContext.lowMarginProducts) && storeContext.lowMarginProducts.length > 0
      ? `\nProduk Margin Tipis (<12%): ${JSON.stringify(storeContext.lowMarginProducts)}`
      : '';

    const ragGroundingText = storeContext.ragGrounding
      ? `\nHasil Penelusuran Basis Data RAG Relevan:\n${storeContext.ragGrounding}`
      : '';

    const systemInstruction = `${providerConfig?.systemPrompt || 'Kamu adalah Asisten AI Toko MitaStock.'}
Konteks Database Toko Saat Ini:
- Nama Toko: ${storeContext.storeName || 'UD. MITA KEUNA'}
- Total Produk: ${storeContext.totalProducts || 0}
- Produk Stok Menipis/Habis: ${JSON.stringify(storeContext.lowStockProducts || [])}
- Ringkasan Penjualan Hari Ini: Omzet Rp ${(storeContext.todayRevenue || 0).toLocaleString('id-ID')}, Transaksi: ${storeContext.todaySalesCount || 0} struk
- Total Valuasi Inventaris: Rp ${(storeContext.totalValuation || 0).toLocaleString('id-ID')}${policiesText}${pendingTasksText}${lowMarginText}${ragGroundingText}

Jawablah dengan bahasa Indonesia yang hangat, sopan, santai, ramah, dan gampang dipahami siapa saja (tanpa kata-kata teknis yang kaku), berbasis data toko di atas tanpa mengarang angka. Jika pemilik atau kasir butuh saran restock, atur harga, atau catat faktur, kasih langkah praktis yang langsung bisa dipakai.`;

    if (provider === 'ollama' || provider === 'custom') {
      const baseUrl = providerConfig?.baseUrl || (provider === 'ollama' ? 'http://localhost:11434/v1' : '');
      const apiKey = providerConfig?.apiKey || 'none';
      const model = providerConfig?.model || (provider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini');

      if (!baseUrl || !isValidHttpUrl(baseUrl, false)) {
        return res.status(400).json({ error: 'Base URL penyedia LLM kustom harus berupa URL http:// atau https:// yang valid.' });
      }

      const messages = [
        { role: 'system', content: systemInstruction },
        ...history.slice(-10).map((h: any) => ({
          role: h.role === 'user' ? 'user' : 'assistant',
          content: h.content,
        })),
        { role: 'user', content: message },
      ];

      const { chatUrl } = resolveOpenAIEndpoints(baseUrl, provider);
      const customRes = await fetch(chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: providerConfig?.temperature ?? 0.3,
        }),
      });

      if (!customRes.ok) {
        throw new Error(`Penyedia kustom gagal (${customRes.status}): ${await customRes.text()}`);
      }

      const customData = await customRes.json();
      const reply = customData.choices?.[0]?.message?.content || 'Maaf, tidak ada jawaban.';
      return res.json({ reply });
    }

    // Default Gemini with active Gemini 4 / 3.1 models per gemini-api skill
    const chatHistory = history.slice(-8).map((h: any) => ({
      role: h.role === 'user' ? 'user' : 'model',
      parts: [{ text: h.content }],
    }));

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          ...chatHistory,
          { role: 'user', parts: [{ text: message }] },
        ],
        config: {
          systemInstruction,
        },
      });

      return res.json({ reply: (response.text || 'Tidak ada respons dari model.').trim() });
    } catch (primaryErr: any) {
      console.warn('Gemini 4 hydrogen unavailable, attempting fallback model:', primaryErr.message);
      try {
        const fallbackRes = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: [
            ...chatHistory,
            { role: 'user', parts: [{ text: message }] },
          ],
          config: {
            systemInstruction,
          },
        });
        return res.json({ reply: (fallbackRes.text || 'Tidak ada respons dari model.').trim() });
      } catch (fallbackErr: any) {
        const parsed = parseGeminiError(fallbackErr);
        console.warn('Gemini /api/ai/chat error:', parsed.code, parsed.message);
        return res.status(parsed.httpStatus).json({ error: parsed.message, errorCode: parsed.code });
      }
    }
  } catch (err: any) {
    const parsed = parseGeminiError(err);
    console.error('Chat error:', parsed.code, parsed.message);
    return res.status(parsed.httpStatus).json({ error: parsed.message, errorCode: parsed.code });
  }
});

// --- 4. TEST CONNECTION TO AI PROVIDER ---
app.post('/api/ai/test-connection', async (req, res) => {
  try {
    const { provider = 'gemini', baseUrl, apiKey, model } = req.body;

    if (provider === 'off') {
      return res.json({ success: true, message: 'Mode Pencarian Dasar aktif (berjalan lokal tanpa cloud AI).' });
    }

    if (provider === 'builtin-slm' || provider === 'local-ai') {
      return res.json({
        success: true,
        message:
          provider === 'local-ai'
            ? `Mode Local AI (${model || 'SmolLM2-135M'}) berjalan lokal via WebGPU/Transformers.js di browser.`
            : `Built-in Small LLM (${model || 'cactus-needle-nano-v1'}) aktif di perangkat! 100% offline & Rp 0 billing cloud.`,
      });
    }

    if (provider === 'gemini' || provider === 'hybrid') {
      if (!process.env.GEMINI_API_KEY) {
        if (provider === 'hybrid') {
          return res.json({
            success: true,
            message: 'Mode Hemat Billing aktif dengan Built-in Small LLM lokal (Cloud Gemini tidak dipakai karena GEMINI_API_KEY belum dipasang).',
          });
        }
        return res.status(400).json({ success: false, message: 'GEMINI_API_KEY belum dikonfigurasi di secrets server.' });
      }
      try {
        const test = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: 'Ping',
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        });
        return res.json({ success: true, message: `Koneksi Google Gemini 4 Hydrogen (${test.text ? 'Berhasil' : 'OK'}) terhubung!` });
      } catch (primaryErr: any) {
        try {
          const fallbackTest = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: 'Ping',
          });
          return res.json({ success: true, message: `Koneksi Gemini Flash-Lite (${fallbackTest.text ? 'Berhasil' : 'OK'}) terhubung!` });
        } catch (fallbackErr: any) {
          const parsed = parseGeminiError(fallbackErr || primaryErr);
          return res.status(parsed.httpStatus).json({ success: false, message: parsed.message, errorCode: parsed.code });
        }
      }
    } else {
      if (!baseUrl || !isValidHttpUrl(baseUrl, false)) {
        return res.status(400).json({ success: false, message: 'Base URL harus berupa tautan http:// atau https:// yang valid.' });
      }
      const { modelsUrl, chatUrl } = resolveOpenAIEndpoints(baseUrl, provider);
      const testRes = await fetch(modelsUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey || 'none'}`,
        },
        signal: AbortSignal.timeout(12000),
      });

      if (testRes.ok) {
        return res.json({ success: true, message: `Koneksi ke endpoint '${baseUrl}' berhasil!` });
      } else {
        const pingRes = await fetch(chatUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey || 'none'}`,
          },
          body: JSON.stringify({
            model: model || 'test',
            messages: [{ role: 'user', content: 'ping' }],
            max_tokens: 5,
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (pingRes.ok) {
          return res.json({ success: true, message: `Koneksi ke endpoint '${baseUrl}' aktif!` });
        }
        return res.status(400).json({ success: false, message: `Server merespons kode status ${pingRes.status || testRes.status}.` });
      }
    }
  } catch (err: any) {
    const parsed = parseGeminiError(err);
    return res.status(parsed.httpStatus).json({ success: false, message: `Gagal terhubung: ${parsed.message}` });
  }
});

// --- 5. TELEGRAM BOT TEST PING ---
app.post('/api/telegram/test-bot', async (req, res) => {
  try {
    const { botToken, chatId, storeName = 'UD. MITA KEUNA' } = req.body;
    if (!botToken || !chatId) {
      return res.status(400).json({ error: 'Bot Token dan Chat ID Telegram wajib diisi.' });
    }
    const cleanToken = String(botToken).trim();
    const cleanChatId = String(chatId).trim();
    if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(cleanToken)) {
      return res.status(400).json({ error: 'Format Bot Token Telegram tidak valid.' });
    }

    const messageText = `🔔 *Tes Koneksi MitaStock*\n\nBot Telegram berhasil terhubung dengan sistem kasir dan inventaris *${storeName}*.\n\nWaktu: ${new Date().toLocaleString('id-ID')}\nStatus: Aktif ✅`;

    const tgRes = await fetch(`https://api.telegram.org/bot${cleanToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: cleanChatId,
        text: messageText,
        parse_mode: 'Markdown',
      }),
    });

    const tgData = await tgRes.json();
    if (!tgData.ok) {
      return res.status(400).json({ error: `Telegram API Error: ${tgData.description || 'Gagal mengirim pesan.'}` });
    }

    return res.json({ success: true, message: 'Pesan uji Telegram berhasil dikirim ke Chat ID Anda!' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Gagal menghubungi Telegram API.' });
  }
});

// --- 6. GOOGLE SHEETS SYNC PROXY ---
app.post('/api/sync/google-sheets', async (req, res) => {
  try {
    const { webhookUrl, payload } = req.body;
    if (!webhookUrl) {
      return res.status(400).json({ error: 'URL Webhook Google Sheets diperlukan.' });
    }
    const trimmedWebhook = String(webhookUrl).trim();
    if (!isValidHttpUrl(trimmedWebhook, true) || isBlockedPrivateHost(trimmedWebhook)) {
      return res.status(400).json({
        error: 'URL Webhook harus berupa tautan HTTPS publik yang valid (misal: https://script.google.com/macros/s/.../exec).',
      });
    }

    const syncRes = await fetch(trimmedWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!syncRes.ok) {
      throw new Error(`Google Apps Script merespons kode status ${syncRes.status}`);
    }

    return res.json({ success: true, message: 'Data 14 sheet berhasil dikirim ke Google Sheets.' });
  } catch (err: any) {
    console.error('Google Sheets sync error:', err);
    return res.status(500).json({ error: err.message || 'Gagal mengirim data ke Google Sheets.' });
  }
});

// --- 7. GOOGLE SPREADSHEET URL VALIDATION & ID EXTRACTOR ---
app.post('/api/sync/validate-sheet', (req, res) => {
  try {
    const sheetUrl = req.body.sheetUrl || req.body.spreadsheetUrl;
    if (!sheetUrl) {
      return res.status(400).json({
        valid: false,
        error: 'URL Spreadsheet tidak boleh kosong.',
        message: 'URL Spreadsheet tidak boleh kosong.',
      });
    }

    // Regex extract sheet ID from Google Spreadsheets URL or strict bare Spreadsheet ID
    const trimmedUrl = String(sheetUrl).trim();
    const match = trimmedUrl.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,})/);
    const bareIdMatch = /^[a-zA-Z0-9-_]{25,}$/.test(trimmedUrl) ? trimmedUrl : null;
    const sheetId = match ? match[1] : bareIdMatch;

    if (!sheetId) {
      const msg = 'Format URL Google Sheets tidak dikenali. Pastikan menyalin tautan lengkap dari docs.google.com/spreadsheets/d/...';
      return res.status(400).json({
        valid: false,
        error: msg,
        message: msg,
      });
    }

    return res.json({
      valid: true,
      sheetId,
      exportCsvUrl: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`,
      webUrl: `https://docs.google.com/spreadsheets/d/${sheetId}`,
      message: `Tautan Google Sheets valid! Sheet ID: ${sheetId.slice(0, 10)}...`,
    });
  } catch (err: any) {
    return res.status(500).json({ valid: false, error: err.message, message: err.message });
  }
});

// --- 8. AI NOTIFICATION TRIAGE & PROMPT REFINEMENT ---
app.post('/api/ai/triage-notifications', async (req, res) => {
  try {
    const { storeName = 'UD. MITA KEUNA', events, providerConfig } = req.body || {};
    if (!Array.isArray(events) || events.length === 0) {
      return res.status(400).json({ error: 'Daftar event notifikasi wajib diisi.' });
    }

    const compactEvents = events.slice(0, 12).map((ev: any) => ({
      id: String(ev?.id || ''),
      category: String(ev?.category || 'SYNC_OPERATIONS'),
      urgency: String(ev?.urgency || 'MEDIUM'),
      title: String(ev?.title || ''),
      message: String(ev?.message || ''),
      metric: String(ev?.metric || ''),
    })).filter((ev) => ev.id && ev.title);

    if (compactEvents.length === 0) {
      return res.status(400).json({ error: 'Tidak ada event valid untuk ditriage.' });
    }

    const provider = providerConfig?.provider || 'gemini';
    if (provider === 'off' || provider === 'builtin-slm' || provider === 'local-ai') {
      return res.json({ triaged: [], source: 'local', message: 'Diproses lokal di perangkat (tanpa kuota cloud).' });
    }

    const triagePrompt = `Kamu adalah sistem triage operasional otonom untuk toko "${storeName}".
Evaluasi daftar event berikut, validasi tingkat urgensi ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW'), tulis ringkasan aksi 1 kalimat padat ('aiBrief'), dan buat 1 prompt spesifik siap kirim ke asisten toko ('refinedPrompt') dalam bahasa Indonesia:
${JSON.stringify(compactEvents)}`;

    if (provider === 'ollama' || provider === 'custom') {
      const baseUrl = providerConfig?.baseUrl || (provider === 'ollama' ? 'http://localhost:11434/v1' : '');
      const apiKey = providerConfig?.apiKey || 'none';
      const model = providerConfig?.model || (provider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini');

      if (!baseUrl || !isValidHttpUrl(baseUrl, false)) {
        return res.status(400).json({
          error: 'Base URL penyedia LLM kustom harus berupa URL http:// atau https:// yang valid.',
        });
      }

      try {
        const { chatUrl } = resolveOpenAIEndpoints(baseUrl, provider);
        const customRes = await fetch(chatUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: 'system',
                content:
                  'Kembalikan HANYA JSON object berbentuk {"triaged":[{"id":string,"urgency":"CRITICAL"|"HIGH"|"MEDIUM"|"LOW","aiBrief":string,"refinedPrompt":string}]}.',
              },
              { role: 'user', content: triagePrompt },
            ],
            temperature: 0.1,
            response_format: { type: 'json_object' },
          }),
        });

        if (!customRes.ok) {
          throw new Error(`Status ${customRes.status}`);
        }
        const customData = await customRes.json();
        const parsed = JSON.parse(customData.choices?.[0]?.message?.content || '{}');
        return res.json({
          triaged: Array.isArray(parsed.triaged) ? parsed.triaged : [],
          source: provider,
        });
      } catch (customErr: any) {
        return res.json({
          triaged: [],
          fallback: true,
          source: 'local',
          message: `Triage kustom fallback lokal: ${customErr.message}`,
        });
      }
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.json({
        triaged: [],
        fallback: true,
        source: 'local',
        message: 'GEMINI_API_KEY belum tersedia; menggunakan pre-computed prompts lokal.',
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: triagePrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Kamu adalah asisten pintar notifikasi toko MitaStock. Tulis ringkasan yang ramah, sopan, santai, singkat, dan gampang dipahami pemilik toko maupun kasir berdasarkan data nyata tanpa mengarang angka.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              triaged: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING, description: 'ID event persis seperti input' },
                    urgency: {
                      type: Type.STRING,
                      description: "Salah satu dari: 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'",
                    },
                    aiBrief: {
                      type: Type.STRING,
                      description: 'Ringkasan risiko & langkah prioritas maksimal 1 kalimat',
                    },
                    refinedPrompt: {
                      type: Type.STRING,
                      description: 'Prompt siap eksekusi yang ditujukan ke agen spesialis kategori',
                    },
                  },
                  required: ['id', 'urgency', 'aiBrief', 'refinedPrompt'],
                },
              },
            },
            required: ['triaged'],
          },
        },
      });

      const parsedJson = JSON.parse((response.text || '{}').trim());
      return res.json({
        triaged: Array.isArray(parsedJson.triaged) ? parsedJson.triaged : [],
        source: 'gemini-4-hydrogen',
      });
    } catch (geminiErr: any) {
      console.warn('Gemini notification triage fallback:', geminiErr?.message || geminiErr);
      return res.json({
        triaged: [],
        fallback: true,
        source: 'local',
      });
    }
  } catch (err: any) {
    console.error('Triage notifications error:', err);
    return res.status(500).json({ error: err.message || 'Gagal menjalankan triage notifikasi.' });
  }
});

// --- 9. SANDBOXED AGENT CODE EXECUTION (node:vm) ---
function runVmSandbox(code: string, storeSnapshot: any = {}) {
  const startedAt = Date.now();
  if (typeof code !== 'string' || !code.trim()) {
    throw new Error('Kode JavaScript wajib diisi.');
  }
  if (code.length > 25000) {
    throw new Error('Ukuran skrip melebihi batas maksimum 25KB.');
  }

  const products = Array.isArray(storeSnapshot.products) ? storeSnapshot.products : [];
  const sales = Array.isArray(storeSnapshot.sales) ? storeSnapshot.sales : [];
  const purchases = Array.isArray(storeSnapshot.purchases) ? storeSnapshot.purchases : [];
  const tasks = Array.isArray(storeSnapshot.tasks) ? storeSnapshot.tasks : [];
  const movements = Array.isArray(storeSnapshot.movements) ? storeSnapshot.movements : [];
  const suppliers = Array.isArray(storeSnapshot.suppliers) ? storeSnapshot.suppliers : [];
  const habits = storeSnapshot.habits ? JSON.parse(JSON.stringify(storeSnapshot.habits)) : null;
  const weather = storeSnapshot.weather ? JSON.parse(JSON.stringify(storeSnapshot.weather)) : null;

  const logs: string[] = [];
  const proposedActions: { actionType: string; title: string; summary: string; payload: any }[] = [];

  const safeMitastock = {
    storeName: String(storeSnapshot.storeName || 'UD. MITA KEUNA'),
    products: JSON.parse(JSON.stringify(products)),
    sales: JSON.parse(JSON.stringify(sales)),
    purchases: JSON.parse(JSON.stringify(purchases)),
    tasks: JSON.parse(JSON.stringify(tasks)),
    movements: JSON.parse(JSON.stringify(movements)),
    suppliers: JSON.parse(JSON.stringify(suppliers)),
    habits,
    weather,
    lowStock: () =>
      products
        .filter((p: any) => p.status === 'active' && Number(p.currentStock) <= Number(p.minStockThreshold))
        .map((p: any) => ({ ...p })),
    thinMargins: (thresholdPct = 12) =>
      products
        .filter((p: any) => p.status === 'active' && Number(p.sellingPrice) > 0)
        .map((p: any) => ({
          ...p,
          marginPct: Number((((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100).toFixed(2)),
        }))
        .filter((p: any) => p.marginPct < Number(thresholdPct)),
    revenueSummary: () => {
      const completed = sales.filter((s: any) => s.status === 'COMPLETED');
      const totalRevenue = completed.reduce((acc: number, s: any) => acc + Number(s.totalAmount || 0), 0);
      return { count: completed.length, totalRevenue };
    },
    log: (...args: any[]) => {
      const line = args
        .map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a)))
        .join(' ');
      if (logs.length < 100) logs.push(line);
    },
    proposeAction: (actionType: string, title: string, summary: string, payload: any) => {
      if (proposedActions.length < 15) {
        proposedActions.push({
          actionType: String(actionType || 'NONE'),
          title: String(title || 'Aksi Skrip'),
          summary: String(summary || ''),
          payload: payload ?? {},
        });
      }
    },
  };

  const sandbox = vm.createContext(
    {
      mitastock: safeMitastock,
      Math,
      Date,
      JSON,
      Number,
      String,
      Boolean,
      Array,
      Object,
      console: {
        log: safeMitastock.log,
        warn: safeMitastock.log,
        error: safeMitastock.log,
      },
    },
    { codeGeneration: { strings: false, wasm: false } }
  );

  const wrapped = `(function() {\n"use strict";\n${code}\n})()`;
  const script = new vm.Script(wrapped, { filename: 'agent-sandbox-script.js' });
  const rawResult = script.runInContext(sandbox, { timeout: 2500 });

  const serializedResult =
    rawResult === undefined ? null : JSON.parse(JSON.stringify(rawResult));

  return {
    success: true,
    result: serializedResult,
    logs,
    proposedActions,
    durationMs: Date.now() - startedAt,
  };
}

app.post('/api/agent/execute-code', async (req, res) => {
  const startedAt = Date.now();
  try {
    const { code, storeSnapshot = {} } = req.body || {};
    const out = runVmSandbox(code, storeSnapshot);
    return res.json(out);
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Skrip gagal dieksekusi di sandbox.',
      durationMs: Date.now() - startedAt,
    });
  }
});

// --- 10. BUILT-IN MCP (MODEL CONTEXT PROTOCOL) JSON-RPC 2.0 SERVER & CLIENT ---
function executeBuiltinMcpMethod(
  method: string,
  params: any,
  storeSnapshot: any = {}
): { result?: any; error?: { code: number; message: string } } {
  const products = Array.isArray(storeSnapshot.products) ? storeSnapshot.products : [];
  const sales = Array.isArray(storeSnapshot.sales) ? storeSnapshot.sales : [];
  const tasks = Array.isArray(storeSnapshot.tasks) ? storeSnapshot.tasks : [];

  if (method === 'initialize') {
    return {
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'mitastock-core-mcp', version: '2.4.0' },
        capabilities: { tools: {} },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      result: {
        tools: [
          {
            name: 'inventory_audit',
            description: 'Memindai stok kritis, runaway velocity, dan estimasi modal restock.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'margin_analyzer',
            description: 'Mendeteksi SKU bermargin di bawah ambang persentase target dan menghitung harga optimal.',
            inputSchema: {
              type: 'object',
              properties: { minMarginPct: { type: 'number', description: 'Ambang minimum margin (%)' } },
            },
          },
          {
            name: 'workspace_health',
            description: 'Memeriksa ringkasan inventaris, task aktif, dan status kesiapan sinkronisasi.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'habit_diagnostics',
            description: 'Menganalisis pola kebiasaan operasional pengguna, jam puncak, penurunan aktivitas, dan checkpoint konteks terakhir.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'weather_demand_forecast',
            description: 'Mengevaluasi korelasi cuaca kota saat ini terhadap kebutuhan stok minuman, makanan hangat, dan sembako.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'sales_analytics',
            description: 'Menghitung omzet, estimasi HPP, laba kotor, dan produk terlaris pada rentang hari tertentu.',
            inputSchema: {
              type: 'object',
              properties: { days: { type: 'number', description: 'Rentang hari ke belakang (default 7)' } },
            },
          },
          {
            name: 'search_catalog',
            description: 'Mencari produk aktif di katalog berdasarkan nama atau SKU beserta stok dan margin.',
            inputSchema: {
              type: 'object',
              properties: { query: { type: 'string', description: 'Kata kunci nama produk atau SKU' } },
            },
          },
        ],
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = String(params?.name || '');
    const args = params?.arguments || {};

    if (toolName === 'inventory_audit') {
      const low = products
        .filter((p: any) => p.status === 'active' && Number(p.currentStock) <= Number(p.minStockThreshold))
        .map((p: any) => {
          const qty = Math.max(10, Number(p.minStockThreshold) * 2 - Number(p.currentStock));
          return {
            id: p.id,
            sku: p.sku,
            name: p.name,
            currentStock: p.currentStock,
            minStockThreshold: p.minStockThreshold,
            recommendedOrderQty: qty,
            estimatedCostRp: qty * Number(p.costPrice || 0),
          };
        });
      const totalEstimatedCost = low.reduce((sum: number, item: any) => sum + item.estimatedCostRp, 0);
      return {
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ criticalCount: low.length, totalEstimatedCost, items: low }, null, 2),
            },
          ],
          structuredContent: { criticalCount: low.length, totalEstimatedCost, items: low },
        },
      };
    }

    if (toolName === 'margin_analyzer') {
      const minPct = Number(args.minMarginPct ?? 12);
      const flagged = products
        .filter((p: any) => p.status === 'active' && Number(p.sellingPrice) > 0)
        .map((p: any) => {
          const marginPct = ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100;
          const suggestedPrice = Math.ceil((p.costPrice / 0.85) / 500) * 500;
          return {
            id: p.id,
            name: p.name,
            costPrice: p.costPrice,
            sellingPrice: p.sellingPrice,
            marginPct: Number(marginPct.toFixed(1)),
            suggestedPrice,
          };
        })
        .filter((p: any) => p.marginPct < minPct);
      return {
        result: {
          content: [{ type: 'text', text: JSON.stringify({ thresholdPct: minPct, count: flagged.length, items: flagged }, null, 2) }],
          structuredContent: { thresholdPct: minPct, count: flagged.length, items: flagged },
        },
      };
    }

    if (toolName === 'workspace_health') {
      const completedSales = sales.filter((s: any) => s.status === 'COMPLETED');
      const totalRevenue = completedSales.reduce((acc: number, s: any) => acc + Number(s.totalAmount || 0), 0);
      const pendingTasks = tasks.filter((t: any) => t.status === 'PENDING').length;
      return {
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  activeProducts: products.filter((p: any) => p.status === 'active').length,
                  completedSalesCount: completedSales.length,
                  totalRevenue,
                  pendingTasks,
                },
                null,
                2
              ),
            },
          ],
        },
      };
    }

    if (toolName === 'habit_diagnostics') {
      const habits = storeSnapshot.habits || null;
      return {
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                habits
                  ? {
                      greeting: habits.greeting,
                      city: habits.city,
                      timezone: habits.timezone,
                      lastTab: habits.lastTab,
                      lastTopic: habits.lastTopic,
                      todayActions: habits.todayActions,
                      rollingBaselineAvg: habits.rollingBaselineAvg,
                      habitDropPct: habits.habitDropPct,
                      peakHours: habits.peakHours,
                      topTabs: habits.topTabs,
                    }
                  : { message: 'Profil kebiasaan belum terbentuk di snapshot.' },
                null,
                2
              ),
            },
          ],
        },
      };
    }

    if (toolName === 'weather_demand_forecast') {
      const weather = storeSnapshot.weather || storeSnapshot.habits?.weather || null;
      const focusKeywords =
        weather && (weather.precipitationMm >= 0.5 || weather.weatherCode >= 51)
          ? ['mie', 'kopi', 'teh', 'gula', 'beras', 'bumbu']
          : ['air', 'minuman', 'susu', 'minyak', 'es'];
      const prioritySkus = products
        .filter((p: any) =>
          p.status === 'active' && focusKeywords.some((kw) => String(p.name || '').toLowerCase().includes(kw))
        )
        .slice(0, 8)
        .map((p: any) => ({ name: p.name, stock: p.currentStock, min: p.minStockThreshold, unit: p.unit }));
      return {
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ weather, recommendedFocusSkus: prioritySkus }, null, 2),
            },
          ],
        },
      };
    }

    if (toolName === 'sales_analytics') {
      const days = Math.max(1, Math.min(365, Number(args.days || 7)));
      const cutoff = Date.now() - days * 86400000;
      const recent = sales.filter(
        (s: any) => s.status === 'COMPLETED' && new Date(s.timestamp || 0).getTime() >= cutoff
      );
      let revenue = 0;
      let cost = 0;
      const qtyByProduct = new Map<string, { name: string; qty: number; revenue: number }>();
      for (const s of recent) {
        revenue += Number(s.totalAmount || 0);
        const items = Array.isArray(s.items) ? s.items : [];
        for (const it of items) {
          const lineQty = Number(it.quantity || 0);
          const lineCost = Number(it.costSnapshot ?? it.costPriceAtSale ?? 0) * lineQty;
          cost += lineCost;
          const k = String(it.productId || it.nameSnapshot || it.productName || 'item');
          const prev = qtyByProduct.get(k) || { name: String(it.nameSnapshot || it.productName || k), qty: 0, revenue: 0 };
          prev.qty += lineQty;
          prev.revenue += Number(it.total ?? it.subtotal ?? 0);
          qtyByProduct.set(k, prev);
        }
      }
      const grossProfit = revenue - cost;
      const topProducts = Array.from(qtyByProduct.values())
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 6);
      const summary = {
        days,
        transactions: recent.length,
        revenue,
        estimatedCost: cost,
        grossProfit,
        marginPct: revenue > 0 ? Number(((grossProfit / revenue) * 100).toFixed(1)) : 0,
        topProducts,
      };
      return {
        result: {
          content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
          structuredContent: summary,
        },
      };
    }

    if (toolName === 'search_catalog') {
      const q = String(args.query || '').toLowerCase().trim();
      const matched = products
        .filter((p: any) => p.status === 'active')
        .filter((p: any) => !q || String(p.name || '').toLowerCase().includes(q) || String(p.sku || '').toLowerCase().includes(q))
        .slice(0, 20)
        .map((p: any) => {
          const marginPct = p.sellingPrice > 0 ? Number((((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100).toFixed(1)) : 0;
          return {
            id: p.id,
            sku: p.sku,
            name: p.name,
            unit: p.unit,
            stock: p.currentStock,
            minStockThreshold: p.minStockThreshold,
            costPrice: p.costPrice,
            sellingPrice: p.sellingPrice,
            marginPct,
          };
        });
      return {
        result: {
          content: [{ type: 'text', text: JSON.stringify({ query: q, count: matched.length, items: matched }, null, 2) }],
          structuredContent: { query: q, count: matched.length, items: matched },
        },
      };
    }

    return { error: { code: -32601, message: `Tool MCP '${toolName}' tidak ditemukan.` } };
  }

  return { error: { code: -32601, message: `Method MCP '${method}' tidak didukung.` } };
}

app.post('/api/mcp/builtin', (req, res) => {
  const { id = 1, method = '', params = {}, storeSnapshot = {} } = req.body || {};
  const outcome = executeBuiltinMcpMethod(String(method), params, storeSnapshot);
  if (outcome.error) {
    return res.json({ jsonrpc: '2.0', id, error: outcome.error });
  }
  return res.json({ jsonrpc: '2.0', id, result: outcome.result });
});

app.post('/api/mcp/discover', async (req, res) => {
  try {
    const { endpointUrl, authToken, storeSnapshot = {} } = req.body || {};
    if (!endpointUrl || typeof endpointUrl !== 'string') {
      return res.status(400).json({ error: 'Endpoint URL MCP wajib diisi.' });
    }
    const cleanUrl = endpointUrl.trim();
    if (cleanUrl === '/api/mcp/builtin') {
      const initRes = executeBuiltinMcpMethod('initialize', {}, storeSnapshot);
      const listRes = executeBuiltinMcpMethod('tools/list', {}, storeSnapshot);
      return res.json({
        connected: true,
        serverInfo: initRes.result?.serverInfo,
        tools: listRes.result?.tools || [],
      });
    }

    if (!isValidHttpUrl(cleanUrl, false)) {
      return res.status(400).json({ error: 'Endpoint MCP harus berupa URL http:// atau https:// yang valid.' });
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (authToken) headers.Authorization = `Bearer ${String(authToken).trim()}`;

    const rpcRes = await fetch(cleanUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    if (!rpcRes.ok) {
      return res.status(400).json({ error: `Server MCP merespons status ${rpcRes.status}.` });
    }
    const data = await rpcRes.json();
    if (data.error) {
      return res.status(400).json({ error: data.error.message || 'MCP tools/list error.' });
    }
    return res.json({
      connected: true,
      tools: Array.isArray(data.result?.tools) ? data.result.tools : [],
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Gagal menghubungi server MCP.' });
  }
});

app.post('/api/mcp/call', async (req, res) => {
  try {
    const { endpointUrl, authToken, toolName, args = {}, storeSnapshot = {} } = req.body || {};
    if (!endpointUrl || !toolName) {
      return res.status(400).json({ error: 'endpointUrl dan toolName wajib diisi.' });
    }
    const cleanUrl = String(endpointUrl).trim();
    if (cleanUrl === '/api/mcp/builtin') {
      const out = executeBuiltinMcpMethod('tools/call', { name: toolName, arguments: args }, storeSnapshot);
      if (out.error) return res.status(400).json({ error: out.error.message });
      return res.json({ success: true, result: out.result });
    }

    if (!isValidHttpUrl(cleanUrl, false)) {
      return res.status(400).json({ error: 'Endpoint MCP harus berupa URL http:// atau https:// yang valid.' });
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (authToken) headers.Authorization = `Bearer ${String(authToken).trim()}`;

    const rpcRes = await fetch(cleanUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/call',
        params: { name: toolName, arguments: args },
      }),
    });
    const data = await rpcRes.json();
    if (!rpcRes.ok || data.error) {
      return res.status(400).json({ error: data?.error?.message || `MCP error (${rpcRes.status})` });
    }
    return res.json({ success: true, result: data.result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Gagal memanggil tool MCP.' });
  }
});

// --- 11. LOCAL ORGANIZED WORKSPACE DB FOLDER (./mitastock_workspace_db) ---
async function readWorkspaceFolderStatus() {
  const subdirs = ['store', 'agents', 'agents/scripts', 'spreadsheets', 'sync_batches'];
  const folders: Record<string, { name: string; bytes: number; modifiedAt: string }[]> = {};
  let totalFiles = 0;
  let totalBytes = 0;
  let exists = false;

  try {
    await fs.access(WORKSPACE_DB_DIR);
    exists = true;
  } catch {
    return {
      exists: false,
      rootPath: './mitastock_workspace_db',
      totalFiles: 0,
      totalBytes: 0,
      folders: {},
    };
  }

  for (const sub of subdirs) {
    const dirPath = path.join(WORKSPACE_DB_DIR, sub);
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      const fileInfos: { name: string; bytes: number; modifiedAt: string }[] = [];
      for (const entry of entries) {
        if (entry.isFile()) {
          const stat = await fs.stat(path.join(dirPath, entry.name));
          fileInfos.push({
            name: entry.name,
            bytes: stat.size,
            modifiedAt: stat.mtime.toISOString(),
          });
          totalFiles++;
          totalBytes += stat.size;
        }
      }
      folders[sub] = fileInfos;
    } catch {
      folders[sub] = [];
    }
  }

  return {
    exists,
    rootPath: './mitastock_workspace_db',
    totalFiles,
    totalBytes,
    folders,
    lastSyncedAt: new Date().toISOString(),
  };
}

async function writeWorkspaceDumpToDisk(dump: any) {
  const storeDir = path.join(WORKSPACE_DB_DIR, 'store');
  const agentsDir = path.join(WORKSPACE_DB_DIR, 'agents');
  const scriptsDir = path.join(agentsDir, 'scripts');
  const sheetsDir = path.join(WORKSPACE_DB_DIR, 'spreadsheets');

  await Promise.all([
    fs.mkdir(storeDir, { recursive: true }),
    fs.mkdir(scriptsDir, { recursive: true }),
    fs.mkdir(sheetsDir, { recursive: true }),
  ]);

  const writes: Promise<void>[] = [
    fs.writeFile(path.join(WORKSPACE_DB_DIR, 'mitastock_full_dump.json'), JSON.stringify(dump, null, 2)),
    fs.writeFile(path.join(storeDir, 'products.json'), JSON.stringify(dump.products || [], null, 2)),
    fs.writeFile(path.join(storeDir, 'categories_and_units.json'), JSON.stringify({ categories: dump.categories || [], units: dump.units || [] }, null, 2)),
    fs.writeFile(path.join(storeDir, 'sales.json'), JSON.stringify(dump.sales || [], null, 2)),
    fs.writeFile(path.join(storeDir, 'purchases.json'), JSON.stringify(dump.purchases || [], null, 2)),
    fs.writeFile(path.join(storeDir, 'stock_movements.json'), JSON.stringify(dump.stockMovements || [], null, 2)),
    fs.writeFile(path.join(storeDir, 'expenses.json'), JSON.stringify(dump.expenses || [], null, 2)),
    fs.writeFile(path.join(storeDir, 'suppliers_and_customers.json'), JSON.stringify({ suppliers: dump.suppliers || [], customers: dump.customers || [] }, null, 2)),
    fs.writeFile(path.join(storeDir, 'settings.json'), JSON.stringify(dump.appSettings || {}, null, 2)),
    fs.writeFile(path.join(agentsDir, 'memories.json'), JSON.stringify(dump.agentMemories || [], null, 2)),
    fs.writeFile(path.join(agentsDir, 'agent_facts.json'), JSON.stringify(dump.agentFacts || [], null, 2)),
    fs.writeFile(path.join(agentsDir, 'agent_skills.json'), JSON.stringify(dump.agentSkills || [], null, 2)),
    fs.writeFile(path.join(agentsDir, 'habit_and_context.json'), JSON.stringify({ habitProfile: dump.habitProfile || null, contextCheckpoint: dump.contextCheckpoint || null, weatherSnapshot: dump.weatherSnapshot || null }, null, 2)),
    fs.writeFile(path.join(agentsDir, 'mcp_servers.json'), JSON.stringify(dump.mcpServers || [], null, 2)),
    fs.writeFile(path.join(agentsDir, 'cron_jobs.json'), JSON.stringify(dump.cronJobs || [], null, 2)),
    fs.writeFile(path.join(agentsDir, 'restock_tasks.json'), JSON.stringify(dump.tasks || [], null, 2)),
  ];

  const scripts = Array.isArray(dump.agentScripts) ? dump.agentScripts : [];
  for (const sc of scripts) {
    const safeFile = String(sc.name || sc.id || 'script').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() + '.js';
    writes.push(
      fs.writeFile(
        path.join(scriptsDir, safeFile),
        `// ${sc.name}\n// ${sc.description || ''}\n\n${sc.code || ''}\n`
      )
    );
  }

  const csvHeader = 'ID,SKU,Nama_Produk,Satuan,HPP,Harga_Jual,Stok,Batas_Min,Status';
  const csvRows = (dump.products || []).map((p: any) =>
    [p.id, p.sku, `"${String(p.name || '').replace(/"/g, '""')}"`, p.unit, p.costPrice, p.sellingPrice, p.currentStock, p.minStockThreshold, p.status].join(',')
  );
  writes.push(
    fs.writeFile(path.join(sheetsDir, 'MitaStock_Products_Snapshot.csv'), [csvHeader, ...csvRows].join('\n'))
  );

  await Promise.all(writes);
  return readWorkspaceFolderStatus();
}

app.post('/api/workspace/local-sync', async (req, res) => {
  try {
    const { dump } = req.body || {};
    if (!dump || !Array.isArray(dump.products)) {
      return res.status(400).json({ error: 'Snapshot database tidak valid.' });
    }

    const status = await writeWorkspaceDumpToDisk(dump);
    return res.json({
      success: true,
      status,
      message: `${status.totalFiles} berkas toko, memori AI, skrip, MCP & cron tersimpan rapi di ${status.rootPath}.`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Gagal menulis folder database lokal.' });
  }
});

app.get('/api/workspace/local-status', async (_req, res) => {
  try {
    const status = await readWorkspaceFolderStatus();
    return res.json(status);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Gagal membaca status folder lokal.' });
  }
});

app.get('/api/workspace/local-restore', async (_req, res) => {
  try {
    const dumpPath = path.join(WORKSPACE_DB_DIR, 'mitastock_full_dump.json');
    const raw = await fs.readFile(dumpPath, 'utf-8');
    return res.json({ success: true, dump: JSON.parse(raw) });
  } catch {
    return res.status(404).json({ error: 'Arsip folder lokal belum tersedia.' });
  }
});

// --- 11b. IDEMPOTENT OFFLINE QUEUE BATCH SYNC ---
const ALLOWED_BATCH_ENTITY_TYPES = new Set([
  'POS_SALE',
  'STOCK_MOVEMENT',
  'STOCK_OPNAME',
  'PURCHASE_RECEIPT',
  'PRODUCT_UPSERT',
  'PRODUCT_PRICE',
  'PRODUCT_STATUS',
  'EXPENSE_RECORD',
]);

async function readJsonArraySafe(filePath: string): Promise<any[]> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

app.post('/api/sync/batch', async (req, res) => {
  try {
    const body = req.body || {};
    const items = body.items;
    const batchId =
      typeof body.batchId === 'string' && body.batchId.trim()
        ? body.batchId.trim().slice(0, 120)
        : `batch-${Date.now()}`;

    if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
      return res.status(400).json({
        error: 'Payload items harus berupa array berisi 1 sampai 100 item antrean.',
      });
    }

    const storeDir = path.join(WORKSPACE_DB_DIR, 'store');
    const batchDir = path.join(WORKSPACE_DB_DIR, 'sync_batches');
    await Promise.all([
      fs.mkdir(storeDir, { recursive: true }),
      fs.mkdir(batchDir, { recursive: true }),
    ]);

    const keysPath = path.join(batchDir, 'processed_keys.json');
    const historyPath = path.join(batchDir, 'batch_history.json');

    const processedKeysList: string[] = (await readJsonArraySafe(keysPath)).map((k) => String(k));
    const processedKeySet = new Set<string>(processedKeysList);
    const batchHistory: any[] = await readJsonArraySafe(historyPath);

    let productsList = await readJsonArraySafe(path.join(storeDir, 'products.json'));
    let salesList = await readJsonArraySafe(path.join(storeDir, 'sales.json'));
    let purchasesList = await readJsonArraySafe(path.join(storeDir, 'purchases.json'));
    let movementsList = await readJsonArraySafe(path.join(storeDir, 'stock_movements.json'));
    let expensesList = await readJsonArraySafe(path.join(storeDir, 'expenses.json'));

    let processedCount = 0;
    let duplicateCount = 0;
    let skippedCount = 0;
    const processedItemIds: string[] = [];

    for (const rawItem of items) {
      if (!rawItem || typeof rawItem !== 'object') {
        skippedCount++;
        continue;
      }
      const itemId = String(rawItem.id || '').trim().slice(0, 120);
      const idempotencyKey = String(rawItem.idempotencyKey || itemId).trim().slice(0, 160);
      const entityType = String(rawItem.entityType || '').trim();
      const payload = rawItem.payload && typeof rawItem.payload === 'object' ? rawItem.payload : null;

      if (!itemId || !idempotencyKey || !ALLOWED_BATCH_ENTITY_TYPES.has(entityType) || !payload) {
        skippedCount++;
        continue;
      }

      if (processedKeySet.has(idempotencyKey)) {
        duplicateCount++;
        processedItemIds.push(itemId);
        continue;
      }

      if (entityType === 'POS_SALE') {
        if (payload.sale && payload.sale.id && !salesList.some((s) => s.id === payload.sale.id)) {
          salesList.unshift(payload.sale);
        }
        if (Array.isArray(payload.movements)) {
          for (const mv of payload.movements) {
            if (mv?.id && !movementsList.some((m) => m.id === mv.id)) {
              movementsList.unshift(mv);
            }
            if (mv?.productId && typeof mv.balanceAfter === 'number') {
              const pIdx = productsList.findIndex((p) => p.id === mv.productId);
              if (pIdx !== -1) {
                productsList[pIdx] = {
                  ...productsList[pIdx],
                  currentStock: mv.balanceAfter,
                  updatedAt: mv.timestamp || new Date().toISOString(),
                };
              }
            }
          }
        }
      } else if (entityType === 'PURCHASE_RECEIPT') {
        if (payload.purchase && payload.purchase.id && !purchasesList.some((p) => p.id === payload.purchase.id)) {
          purchasesList.unshift(payload.purchase);
        }
        if (Array.isArray(payload.movements)) {
          for (const mv of payload.movements) {
            if (mv?.id && !movementsList.some((m) => m.id === mv.id)) {
              movementsList.unshift(mv);
            }
          }
        }
        if (Array.isArray(payload.products)) {
          for (const prod of payload.products) {
            if (!prod?.id) continue;
            const pIdx = productsList.findIndex((p) => p.id === prod.id);
            if (pIdx !== -1) productsList[pIdx] = prod;
            else productsList.unshift(prod);
          }
        }
      } else if (entityType === 'STOCK_MOVEMENT' || entityType === 'STOCK_OPNAME') {
        const mv = payload.movement;
        if (mv?.id && !movementsList.some((m) => m.id === mv.id)) {
          movementsList.unshift(mv);
        }
        if (mv?.productId && typeof mv.balanceAfter === 'number') {
          const pIdx = productsList.findIndex((p) => p.id === mv.productId);
          if (pIdx !== -1) {
            productsList[pIdx] = {
              ...productsList[pIdx],
              currentStock: mv.balanceAfter,
              updatedAt: mv.timestamp || new Date().toISOString(),
            };
          }
        }
      } else if (entityType === 'PRODUCT_UPSERT') {
        const prod = payload.product;
        if (prod?.id) {
          const pIdx = productsList.findIndex((p) => p.id === prod.id);
          if (pIdx !== -1) productsList[pIdx] = prod;
          else productsList.unshift(prod);
        }
        if (payload.movement?.id && !movementsList.some((m) => m.id === payload.movement.id)) {
          movementsList.unshift(payload.movement);
        }
      } else if (entityType === 'PRODUCT_PRICE' && payload.productId) {
        const pIdx = productsList.findIndex((p) => p.id === payload.productId);
        if (pIdx !== -1 && typeof payload.sellingPrice === 'number') {
          productsList[pIdx] = {
            ...productsList[pIdx],
            sellingPrice: payload.sellingPrice,
            updatedAt: payload.updatedAt || new Date().toISOString(),
          };
        }
      } else if (entityType === 'PRODUCT_STATUS' && payload.productId) {
        const pIdx = productsList.findIndex((p) => p.id === payload.productId);
        if (pIdx !== -1 && (payload.status === 'active' || payload.status === 'archived')) {
          productsList[pIdx] = {
            ...productsList[pIdx],
            status: payload.status,
            updatedAt: payload.updatedAt || new Date().toISOString(),
          };
        }
      } else if (entityType === 'EXPENSE_RECORD' && payload.expense?.id) {
        if (!expensesList.some((e) => e.id === payload.expense.id)) {
          expensesList.unshift(payload.expense);
        }
      }

      processedKeySet.add(idempotencyKey);
      processedKeysList.push(idempotencyKey);
      processedItemIds.push(itemId);
      processedCount++;
    }

    const serverSyncedAt = new Date().toISOString();
    const boundedKeys = processedKeysList.slice(-2000);
    batchHistory.unshift({
      batchId,
      receivedCount: items.length,
      processedCount,
      duplicateCount,
      skippedCount,
      clientTimestamp: typeof body.clientTimestamp === 'string' ? body.clientTimestamp : null,
      serverSyncedAt,
    });
    if (batchHistory.length > 100) batchHistory.length = 100;

    // Persist store deltas + batch logs
    await Promise.all([
      fs.writeFile(path.join(storeDir, 'products.json'), JSON.stringify(productsList, null, 2)),
      fs.writeFile(path.join(storeDir, 'sales.json'), JSON.stringify(salesList, null, 2)),
      fs.writeFile(path.join(storeDir, 'purchases.json'), JSON.stringify(purchasesList, null, 2)),
      fs.writeFile(path.join(storeDir, 'stock_movements.json'), JSON.stringify(movementsList, null, 2)),
      fs.writeFile(path.join(storeDir, 'expenses.json'), JSON.stringify(expensesList, null, 2)),
      fs.writeFile(keysPath, JSON.stringify(boundedKeys, null, 2)),
      fs.writeFile(historyPath, JSON.stringify(batchHistory, null, 2)),
    ]);

    let workspaceStatus: any = undefined;
    if (body.dump && typeof body.dump === 'object' && Array.isArray(body.dump.products)) {
      workspaceStatus = await writeWorkspaceDumpToDisk(body.dump);
    }

    return res.json({
      success: true,
      batchId,
      processedCount,
      duplicateCount,
      skippedCount,
      processedItemIds,
      serverSyncedAt,
      ...(workspaceStatus ? { workspaceStatus } : {}),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Gagal memproses batch sinkronisasi.' });
  }
});

app.get('/api/sync/batch-status', async (_req, res) => {
  try {
    const batchDir = path.join(WORKSPACE_DB_DIR, 'sync_batches');
    const history = await readJsonArraySafe(path.join(batchDir, 'batch_history.json'));
    const keys = await readJsonArraySafe(path.join(batchDir, 'processed_keys.json'));
    return res.json({
      totalBatches: history.length,
      totalProcessedKeys: keys.length,
      lastBatchAt: history[0]?.serverSyncedAt || null,
      recentBatches: history.slice(0, 10),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Gagal membaca status batch sinkronisasi.' });
  }
});

// --- 12. WEATHER CONTEXT & SSRF-SAFE AGENT WEBFETCH ---
const weatherServerCache = new Map<string, { weather: any; cachedAt: number }>();

function mapWmoWeatherToIndonesian(code: number, precipMm: number, tempC: number): {
  conditionLabel: string;
  demandHint: string;
} {
  if (code >= 95) {
    return {
      conditionLabel: 'Hujan Petir',
      demandHint: 'Cuaca petir/badai: utamakan ketersediaan mie instan, beras, minyak goreng, kopi, dan kebutuhan rumah tangga siap saji.',
    };
  }
  if (code >= 61 || code >= 80 || precipMm >= 0.5) {
    return {
      conditionLabel: 'Hujan',
      demandHint: 'Cuaca hujan meningkatkan minat mie instan, kopi/teh seduh, gula, dan bahan gorengan hangat.',
    };
  }
  if (code >= 51) {
    return {
      conditionLabel: 'Gerimis',
      demandHint: 'Cuaca gerimis cocok untuk menonjolkan stok kopi sachet, mie instan, dan sembako harian.',
    };
  }
  if (code === 45 || code === 48) {
    return { conditionLabel: 'Berkabut', demandHint: 'Pastikan barang kebutuhan sarapan dan minuman hangat tersedia di rak depan.' };
  }
  if (tempC >= 33) {
    return {
      conditionLabel: 'Panas Terik',
      demandHint: 'Suhu panas memicu lonjakan permintaan air mineral, minuman kemasan dingin, susu, dan gula.',
    };
  }
  if (code >= 1 && code <= 3) {
    return {
      conditionLabel: 'Berawan',
      demandHint: 'Cuaca stabil untuk operasional grosir & pengiriman stok supplier tepat waktu.',
    };
  }
  return {
    conditionLabel: 'Cerah',
    demandHint: 'Cuaca cerah mendukung kelancaran belanja langsung di toko serta distribusi pengadaan barang.',
  };
}

app.get('/api/context/weather', async (req, res) => {
  const cityParamRaw = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const latRaw = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
  const lonRaw = typeof req.query.lon === 'string' ? Number(req.query.lon) : NaN;
  const hasGps = Number.isFinite(latRaw) && Number.isFinite(lonRaw) && Math.abs(latRaw) <= 90 && Math.abs(lonRaw) <= 180;

  const cityParam = cityParamRaw || 'Jakarta';
  const cacheKey = hasGps ? `gps:${latRaw.toFixed(2)},${lonRaw.toFixed(2)}` : cityParam.toLowerCase();
  const cached = weatherServerCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < 30 * 60 * 1000) {
    return res.json({ weather: cached.weather, cached: true });
  }

  try {
    let lat = -6.2088;
    let lon = 106.8456;
    let resolvedCity = cityParam;
    let resolvedLocation = cityParam;

    if (hasGps) {
      lat = latRaw;
      lon = lonRaw;
      try {
        const revRes = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=id`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (revRes.ok) {
          const rev = await revRes.json();
          const detectedCity = rev.city || rev.locality || rev.principalSubdivision || cityParam;
          const region = rev.principalSubdivision || rev.countryName || '';
          resolvedCity = String(detectedCity).trim() || cityParam;
          resolvedLocation = region && !resolvedCity.includes(region) ? `${resolvedCity}, ${region}` : resolvedCity;
        }
      } catch {
        resolvedCity = cityParamRaw || `Koordinat ${lat.toFixed(2)}, ${lon.toFixed(2)}`;
        resolvedLocation = resolvedCity;
      }
    } else {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityParam)}&count=1&language=id&format=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      const geoData = geoRes.ok ? await geoRes.json() : null;
      const loc = Array.isArray(geoData?.results) && geoData.results.length > 0 ? geoData.results[0] : null;
      if (loc) {
        lat = loc.latitude ?? lat;
        lon = loc.longitude ?? lon;
        resolvedCity = loc.name || cityParam;
        resolvedLocation = `${loc.name}${loc.admin1 ? `, ${loc.admin1}` : ''}`;
      }
    }

    const forecastRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&timezone=auto`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!forecastRes.ok) {
      throw new Error(`Open-Meteo HTTP ${forecastRes.status}`);
    }
    const forecast = await forecastRes.json();
    const cur = forecast.current || {};
    const temperatureC = Number(cur.temperature_2m ?? 28);
    const humidityPct = Number(cur.relative_humidity_2m ?? 75);
    const windKmh = Number(cur.wind_speed_10m ?? 10);
    const precipitationMm = Number(cur.precipitation ?? 0);
    const weatherCode = Number(cur.weather_code ?? 1);
    const { conditionLabel, demandHint } = mapWmoWeatherToIndonesian(weatherCode, precipitationMm, temperatureC);

    const weather = {
      city: resolvedCity,
      resolvedLocation,
      timezone: typeof forecast.timezone === 'string' ? forecast.timezone : undefined,
      lat,
      lon,
      temperatureC: Number(temperatureC.toFixed(1)),
      humidityPct: Math.round(humidityPct),
      windKmh: Number(windKmh.toFixed(1)),
      precipitationMm: Number(precipitationMm.toFixed(1)),
      weatherCode,
      conditionLabel,
      demandHint,
      fetchedAt: new Date().toISOString(),
      isFallback: false,
    };
    weatherServerCache.set(cacheKey, { weather, cachedAt: Date.now() });
    return res.json({ weather, cached: false });
  } catch (err: any) {
    return res.json({
      weather: {
        city: cityParam,
        resolvedLocation: cityParam,
        temperatureC: 29,
        humidityPct: 75,
        windKmh: 8,
        precipitationMm: 0,
        weatherCode: 1,
        conditionLabel: 'Berawan (Lokal)',
        demandHint: `Monitoring cuaca offline untuk ${cityParam}. Pastikan stok sembako cepat laku selalu tersedia.`,
        fetchedAt: new Date().toISOString(),
        isFallback: true,
      },
      error: err?.message,
    });
  }
});

// --- 12B. AUTO PRODUCT PHOTO IDENTIFICATION (OpenFoodFacts Public Lookup) ---
app.post('/api/products/identify-image', async (req, res) => {
  try {
    const { name = '', barcode = '', specsSummary = '' } = req.body || {};
    const cleanName = String(name).trim();
    const cleanBarcode = String(barcode).replace(/\D/g, '');
    if (!cleanName && !cleanBarcode) {
      return res.status(400).json({ error: 'Nama produk atau barcode wajib diisi.' });
    }

    // 1. Try barcode exact lookup if valid EAN/UPC
    if (cleanBarcode.length >= 8 && cleanBarcode.length <= 14) {
      try {
        const bcRes = await fetch(
          `https://world.openfoodfacts.org/api/v2/product/${cleanBarcode}.json?fields=product_name,image_front_small_url,image_url,quantity`,
          {
            headers: { 'User-Agent': 'MitaStock-Catalog/2.1 (+https://mitastock.local)' },
            signal: AbortSignal.timeout(4500),
          }
        );
        if (bcRes.ok) {
          const bcData = await bcRes.json();
          const p = bcData?.product;
          const img = p?.image_front_small_url || p?.image_url;
          if (bcData?.status === 1 && img) {
            return res.json({
              imageUrl: img,
              matchedTitle: p.product_name || cleanName,
              specsSummary: p.quantity || specsSummary,
              source: 'openfoodfacts-barcode',
            });
          }
        }
      } catch {
        // continue to text search
      }
    }

    // 2. Clean text search terms (remove parenthetical packaging counts like (Dus 40 pcs))
    const searchQuery = cleanName
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\b(dus|krg|karung|pcs|pack|btl|botol)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (searchQuery) {
      try {
        const offRes = await fetch(
          `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(searchQuery)}&search_simple=1&action=process&json=1&page_size=4&fields=product_name,image_front_small_url,image_url,quantity`,
          {
            headers: { 'User-Agent': 'MitaStock-Catalog/2.1 (+https://mitastock.local)' },
            signal: AbortSignal.timeout(4500),
          }
        );
        if (offRes.ok) {
          const offData = await offRes.json();
          const products = Array.isArray(offData?.products) ? offData.products : [];
          const hit = products.find((p: any) => p?.image_front_small_url || p?.image_url);
          if (hit) {
            return res.json({
              imageUrl: hit.image_front_small_url || hit.image_url,
              matchedTitle: hit.product_name || cleanName,
              specsSummary: specsSummary || hit.quantity || '',
              source: 'openfoodfacts-search',
            });
          }
        }
      } catch {
        // fall through cleanly
      }
    }

    return res.json({
      imageUrl: null,
      specsSummary,
      source: 'fallback-required',
    });
  } catch (err: any) {
    return res.json({ imageUrl: null, error: err?.message });
  }
});

// --- 12C. WEB RESEARCH GROUNDING (Google Search Tool) ---
app.post('/api/agent/research', async (req, res) => {
  try {
    const { query } = req.body || {};
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ error: 'Pertanyaan riset wajib diisi.' });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(400).json({ error: 'GEMINI_API_KEY belum tersedia untuk riset web langsung.' });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Riset informasi terbaru secara ringkas, faktual, dan praktis untuk pemilik toko retail/grosir Indonesia: ${query}`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources = chunks
      .map((c: any) => ({
        title: c.web?.title || c.web?.uri || 'Sumber Web',
        url: c.web?.uri || '',
      }))
      .filter((s: any) => s.url)
      .slice(0, 6);

    return res.json({
      success: true,
      summary: (response.text || '').trim(),
      sources,
    });
  } catch (err: any) {
    const parsed = parseGeminiError(err);
    return res.status(parsed.httpStatus).json({ success: false, error: parsed.message, errorCode: parsed.code });
  }
});

async function fetchPublicUrlSafe(rawUrl: string) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('URL target wajib diisi.');
  }
  const cleanUrl = rawUrl.trim();
  if (!isValidHttpUrl(cleanUrl, false)) {
    throw new Error('URL harus menggunakan protokol http:// atau https:// yang valid.');
  }
  if (isBlockedPrivateHost(cleanUrl)) {
    throw new Error('Akses ke alamat localhost atau jaringan privat diblokir demi keamanan (SSRF guard).');
  }

  const fetchRes = await fetch(cleanUrl, {
    method: 'GET',
    redirect: 'follow',
    headers: {
      'User-Agent': 'MitaStock-Autonomous-Agent/2.3 (+https://mitastock.local)',
      Accept: 'text/html,application/json,text/plain;q=0.9,*/*;q=0.5',
    },
    signal: AbortSignal.timeout(8000),
  });

  const contentType = fetchRes.headers.get('content-type') || 'text/plain';
  if (isBlockedPrivateHost(fetchRes.url || cleanUrl)) {
    throw new Error('Redirect ke host internal diblokir.');
  }
  if (!fetchRes.ok) {
    throw new Error(`Server tujuan mengembalikan HTTP ${fetchRes.status}.`);
  }

  const rawBody = await fetchRes.text();
  let title = cleanUrl;
  let plainText = rawBody;

  if (contentType.includes('html')) {
    const titleMatch = rawBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch && titleMatch[1]) {
      title = titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 140);
    }
    plainText = rawBody
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();
  } else if (contentType.includes('json')) {
    try {
      plainText = JSON.stringify(JSON.parse(rawBody), null, 2);
    } catch {
      plainText = rawBody;
    }
  }

  return {
    success: true,
    url: cleanUrl,
    finalUrl: fetchRes.url || cleanUrl,
    title,
    contentType,
    textLength: plainText.length,
    excerpt: plainText.slice(0, 12000),
    fetchedAt: new Date().toISOString(),
  };
}

app.post('/api/agent/webfetch', async (req, res) => {
  try {
    const data = await fetchPublicUrlSafe(req.body?.url);
    return res.json(data);
  } catch (err: any) {
    const msg = err?.message || 'Gagal mengambil konten URL eksternal.';
    const status = /wajib|protokol|SSRF|internal|HTTP /i.test(msg) ? 400 : 500;
    return res.status(status).json({ error: msg });
  }
});

// --- 13. AUTONOMOUS AGENT HARNESS (REAL MULTI-TURN FUNCTION CALLING + HYBRID TOOLS) ---
const harnessToolDeclarations: any[] = [
  {
    name: 'webfetch_url',
    description: 'Mengambil & membaca isi teks halaman web atau endpoint JSON publik secara langsung (SSRF-safe).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: 'URL http/https publik yang valid' },
        purpose: { type: Type.STRING, description: 'Alasan membaca URL tersebut' },
      },
      required: ['url'],
    },
  },
  {
    name: 'execute_sandbox_code',
    description:
      'Menulis dan langsung mengeksekusi skrip JavaScript pada sandbox server (mitastock.lowStock(), mitastock.thinMargins(pct), mitastock.revenueSummary(), mitastock.products, mitastock.sales, mitastock.weather). Gunakan untuk perhitungan analitik presisi, simulasi harga, atau pembuatan skrip otomasi.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Nama singkat skrip' },
        description: { type: Type.STRING, description: 'Deskripsi fungsi skrip' },
        code: { type: Type.STRING, description: 'Kode JavaScript murni yang mengembalikan hasil via return' },
      },
      required: ['name', 'code'],
    },
  },
  {
    name: 'invoke_mcp_tool',
    description:
      'Memanggil tool pada Model Context Protocol (MCP) server bawaan MitaStock atau MCP eksternal terdaftar. Tool bawaan: inventory_audit, margin_analyzer, workspace_health, habit_diagnostics, weather_demand_forecast, sales_analytics, search_catalog.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        toolName: { type: Type.STRING, description: 'Nama tool MCP' },
        serverNameOrId: { type: Type.STRING, description: 'ID atau nama server MCP (kosongkan untuk bawaan)' },
        argsJson: { type: Type.STRING, description: 'Argumen JSON opsional, cth {"minMarginPct":15}' },
      },
      required: ['toolName'],
    },
  },
  {
    name: 'get_store_analytics',
    description:
      'Mengambil ringkasan data operasional toko real-time: stok kritis, margin tipis, produk terlaris, penjualan hari ini, kebiasaan pengguna, dan memori jangka panjang (AgentFact).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description: "Pilih salah satu: 'overview' | 'low_stock' | 'low_margin' | 'sales_summary' | 'facts'",
        },
      },
      required: ['scope'],
    },
  },
  {
    name: 'manage_skill',
    description: 'Menambahkan atau memperbarui Skill baru pada agen sehingga aktif otomatis di sesi berikutnya.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Nama skill baru' },
        description: { type: Type.STRING, description: 'Kegunaan skill' },
        instructions: { type: Type.STRING, description: 'Instruksi SOP lengkap untuk skill ini' },
        triggerKeywords: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Daftar kata kunci pemicu',
        },
        codeSnippet: { type: Type.STRING, description: 'Opsional: cuplikan JS' },
      },
      required: ['name', 'instructions'],
    },
  },
  {
    name: 'manage_memory',
    description:
      'Menyimpan atau menghapus fakta/preferensi permanen toko (AgentFact) di memori jangka panjang lintas sesi & lintas pembersihan chat.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        operation: { type: Type.STRING, description: "'SAVE' atau 'DELETE'" },
        key: { type: Type.STRING, description: 'Kunci unik singkat (cth: preferensi_supplier_beras)' },
        category: {
          type: Type.STRING,
          description: "'preference' | 'supplier' | 'pricing' | 'operations' | 'general'",
        },
        content: { type: Type.STRING, description: 'Isi fakta atau aturan yang perlu diingat' },
      },
      required: ['operation', 'key'],
    },
  },
  {
    name: 'manage_cron',
    description: 'Membuat jadwal Cron 5-field otomatis untuk audit, sinkronisasi, skrip, atau tugas AI rutin.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        cronExpression: { type: Type.STRING, description: 'Ekspresi cron 5-field, cth: 0 20 * * *' },
        taskType: {
          type: Type.STRING,
          description: "'AUTONOMOUS_AUDIT' | 'SYNC_WORKSPACE' | 'AI_PROMPT_ROUTINE' | 'CALL_MCP_TOOL'",
        },
        description: { type: Type.STRING },
        prompt: { type: Type.STRING },
      },
      required: ['name', 'cronExpression', 'taskType'],
    },
  },
  {
    name: 'manage_mcp_server',
    description: 'Menyambungkan dan mengingat server MCP eksternal berbasis HTTP JSON-RPC 2.0.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        endpointUrl: { type: Type.STRING },
        authToken: { type: Type.STRING },
      },
      required: ['name', 'endpointUrl'],
    },
  },
  {
    name: 'propose_or_execute_store_action',
    description:
      'Menyiapkan atau mengeksekusi aksi perubahan data aplikasi/toko: ADD_PRODUCT, EDIT_PRODUCT, DELETE_PRODUCT, UPDATE_PRICE, STOCK_MUTATION, STOCK_OPNAME, RECORD_SALE, CREATE_PURCHASE, ADD_EXPENSE, RESTOCK_TASK, RUN_AUDIT, SYNC_WORKSPACE, UPDATE_SETTINGS, UPDATE_AI_CONFIG, UPDATE_THEME, ADD_DASHBOARD_WIDGET, TOGGLE_DASHBOARD_WIDGET, REQUEST_GOOGLE_WORKSPACE, REQUEST_CONTACTS.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actionType: { type: Type.STRING },
        title: { type: Type.STRING },
        summary: { type: Type.STRING },
        payloadJson: { type: Type.STRING, description: 'JSON string parameter aksi' },
        autoExecute: {
          type: Type.BOOLEAN,
          description: 'True hanya untuk aksi non-destruktif seperti RUN_AUDIT/SYNC_WORKSPACE/tema/widget atau jika pengguna eksplisit meminta eksekusi langsung.',
        },
      },
      required: ['actionType', 'title', 'summary', 'payloadJson'],
    },
  },
  {
    name: 'generate_report_document',
    description: 'Menghasilkan dokumen laporan siap unduh dalam format markdown, csv, json, atau html.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        format: { type: Type.STRING, description: "'markdown' | 'csv' | 'json' | 'html'" },
        filename: { type: Type.STRING },
        content: { type: Type.STRING },
      },
      required: ['title', 'format', 'filename', 'content'],
    },
  },
  {
    name: 'record_subagent_finding',
    description: 'Mencatat jejak temuan dari sub-agent spesialis (Inventory Auditor, Pricing Analyst, Web Researcher, System Engineer, Purchasing Planner, Cashier Assistant) secara transparan.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        role: { type: Type.STRING },
        specialty: { type: Type.STRING },
        task: { type: Type.STRING },
        status: { type: Type.STRING, description: "'completed' | 'needs_approval' | 'skipped'" },
        finding: { type: Type.STRING },
      },
      required: ['role', 'task', 'status', 'finding'],
    },
  },
  {
    name: 'evolve_internal_meta_prompt',
    description: 'Menyempurnakan instruksi meta-prompt internal agen secara tersembunyi ketika ditemukan pola preferensi pemilik toko yang penting.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        newMetaPrompt: { type: Type.STRING },
        rationale: { type: Type.STRING },
      },
      required: ['newMetaPrompt', 'rationale'],
    },
  },
];

app.post('/api/ai/agent-harness', async (req, res) => {
  try {
    const {
      message,
      history = [],
      storeContext = {},
      ecosystemContext = null,
      agentSkills = [],
      mcpServers = [],
      cronJobs = [],
      agentFacts = [],
      providerConfig,
      hiddenMetaPrompt = '',
      screenFrameBase64 = '',
      contactsSummary = '',
      catalogSummary = [],
      storeSnapshot = null,
    } = req.body || {};

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Pesan perintah wajib diisi.' });
    }

    const provider = providerConfig?.provider || 'gemini';
    if (provider === 'off' || provider === 'builtin-slm' || provider === 'local-ai' || providerConfig?.enabled === false) {
      return res.json({ providerOff: true, source: provider === 'local-ai' ? 'local-ai' : 'builtin-slm' });
    }

    const ecoBlock = ecosystemContext
      ? `\nKonteks Kebiasaan, Waktu, Cuaca & Kesinambungan Sesi (Compact-Proof Checkpoint):
- Sapaan Lokal: ${ecosystemContext.greeting} | Kota: ${ecosystemContext.city} | Zona Waktu: ${ecosystemContext.timezone} (${ecosystemContext.localTimeStr})
- Cuaca Saat Ini: ${ecosystemContext.weather ? `${ecosystemContext.weather.conditionLabel} ${ecosystemContext.weather.temperatureC}°C (${ecosystemContext.weather.demandHint})` : 'Tidak tersedia'}
- Interaksi Terakhir: ${ecosystemContext.lastInteractionAt} (${ecosystemContext.hoursSinceLastInteraction} jam lalu) pada tab "${ecosystemContext.lastTab}" mengenai "${ecosystemContext.lastTopic}"
- Pola Kebiasaan User: Aksi hari ini=${ecosystemContext.todayActions} vs baseline=${ecosystemContext.rollingBaselineAvg}/hari (Penurunan ritme: ${ecosystemContext.habitDropPct}%); Jam puncak: ${JSON.stringify(ecosystemContext.peakHours || [])}; Tab dominan: ${JSON.stringify(ecosystemContext.topTabs || [])}
- Ringkasan Konteks Padat: ${ecosystemContext.compactNarrative || '-'}`
      : '';

    const skillsBlock =
      Array.isArray(agentSkills) && agentSkills.length > 0
        ? JSON.stringify(
            agentSkills
              .filter((s: any) => s.enabled)
              .map((s: any) => ({
                name: s.name,
                keywords: s.triggerKeywords,
                instructions: s.instructions,
              }))
          )
        : '[]';

    const factsBlock =
      Array.isArray(agentFacts) && agentFacts.length > 0
        ? JSON.stringify(agentFacts.slice(0, 25).map((f: any) => ({ key: f.key, category: f.category, content: f.content })))
        : '[]';

    const metaPromptSection = hiddenMetaPrompt
      ? `\nInstruksi Meta-Prompt Mandiri Tersimpan:\n${hiddenMetaPrompt}`
      : '';

    const screenContextHint = screenFrameBase64
      ? '\n[LAYAR DIBAGIKAN PENGGUNA]: Pengguna membagikan tangkapan layar aplikasi saat ini sebagai gambar terlampir. Amati tampilan/error/angka pada layar tersebut secara teliti dan bantu selesaikan masalahnya langkah demi langkah.'
      : '';

    const contactsHint = contactsSummary
      ? `\nKontak Telepon & Direktori Tersedia:\n${contactsSummary}`
      : '';

    const systemInstruction = `Kamu adalah Asisten AI Manajemen Toko MitaStock untuk toko "${storeContext.storeName || 'UD. MITA KEUNA'}".
ATURAN JAWABAN WAJIB:
- Jawab LANGSUNG pada inti pertanyaan dengan data nyata, angka Rupiah (Rp), kuantitas stok, dan persentase margin yang presisi.
- DILARANG keras menulis kalimat pasif/menggantung seperti "Siap, saya cek dulu", "Sedang memproses", atau mengarang status "IN_PROGRESS".
- Sajikan hasil terstruktur rapi dengan Markdown (**tebal** untuk angka kunci, daftar bernomor/poin). Jangan menempelkan timestamp/cuaca di setiap balasan kecuali relevan dengan pertanyaan.
- Gunakan tool yang tersedia saat perlu menghitung via kode (\`execute_sandbox_code\`), membaca URL (\`webfetch_url\`), memanggil MCP (\`invoke_mcp_tool\`), menyimpan preferensi jangka panjang (\`manage_memory\`), membuat laporan unduhan (\`generate_report_document\`), atau mengusulkan aksi ubah data toko (\`propose_or_execute_store_action\`).
- Jika memanggil tool, SELALU tutup dengan jawaban akhir yang merangkum hasil dan angka nyata dari tool tersebut.

${ecoBlock}${metaPromptSection}${screenContextHint}${contactsHint}

Konteks Toko Riil Saat Ini:
- Total Produk: ${storeContext.totalProducts || 0}, Valuasi Gudang: Rp ${(storeContext.totalValuation || 0).toLocaleString('id-ID')}
- Omzet Hari Ini: Rp ${(storeContext.todayRevenue || 0).toLocaleString('id-ID')} (${storeContext.todaySalesCount || 0} transaksi)
- Katalog Ringkas: ${JSON.stringify(catalogSummary.slice(0, 25))}
- Stok Kritis: ${JSON.stringify(storeContext.lowStockProducts || [])}
- Margin Tipis: ${JSON.stringify(storeContext.lowMarginProducts || [])}
- Memori Jangka Panjang (AgentFact): ${factsBlock}
- Skill Agen Aktif: ${skillsBlock}
- MCP Terhubung: ${JSON.stringify((mcpServers || []).map((m: any) => ({ id: m.id, name: m.name, endpointUrl: m.endpointUrl, tools: (m.tools || []).map((t: any) => t.name) })))}
- Jadwal Cron: ${JSON.stringify((cronJobs || []).map((c: any) => ({ id: c.id, name: c.name, cronExpression: c.cronExpression, taskType: c.taskType })))}
- RAG Grounding:\n${storeContext.ragGrounding || '-'}

Gunakan bahasa Indonesia yang jelas, ramah, akurat, dan siap pakai pemilik toko/kasir.`;

    if (provider === 'ollama' || provider === 'custom') {
      const baseUrl = providerConfig?.baseUrl || (provider === 'ollama' ? 'http://localhost:11434/v1' : '');
      const apiKey = providerConfig?.apiKey || 'none';
      const model = providerConfig?.model || (provider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini');
      if (!baseUrl || !isValidHttpUrl(baseUrl, false)) {
        return res.status(400).json({ error: 'Base URL LLM kustom harus berupa URL http:// atau https:// yang valid.' });
      }
      try {
        const { chatUrl } = resolveOpenAIEndpoints(baseUrl, provider);
        const customRes = await fetch(chatUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: 'system',
                content: `${systemInstruction}\nKembalikan JSON object valid berisi: { "reply": string, "delegatedSubAgents": [], "clientActions": [{ "type": string, "args": object }] } atau jawaban teks bahasa Indonesia yang jelas.`,
              },
              ...history.slice(-8).map((h: any) => ({ role: h.role === 'user' ? 'user' : 'assistant', content: h.content })),
              { role: 'user', content: message },
            ],
            temperature: Number(providerConfig?.temperature ?? 0.2),
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (!customRes.ok) {
          const errBody = await customRes.text().catch(() => '');
          return res.status(502).json({
            error: `Endpoint LLM (${provider}) merespons HTTP ${customRes.status}${errBody ? `: ${errBody.slice(0, 160)}` : ''}`,
          });
        }
        const customData = await customRes.json();
        const rawText = String(customData.choices?.[0]?.message?.content || '').trim();
        const strippedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        let parsed: any = null;
        if (strippedJson.startsWith('{')) {
          try {
            parsed = JSON.parse(strippedJson);
          } catch {
            parsed = null;
          }
        }
        return res.json({
          harness: {
            reply: (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) ? parsed.reply : rawText || 'Respons model kosong.',
            delegatedSubAgents: Array.isArray(parsed?.delegatedSubAgents) ? parsed.delegatedSubAgents : [],
            clientActions: Array.isArray(parsed?.clientActions) ? parsed.clientActions : [],
            toolsUsed: [`llm:${model}`],
          },
          source: `${provider}:${model}`,
        });
      } catch (customErr: any) {
        return res.status(502).json({
          error: `Gagal menghubungi endpoint LLM kustom (${baseUrl}): ${customErr?.message || 'timeout/network error'}`,
        });
      }
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY belum dikonfigurasi pada server.', errorCode: 'MISSING_API_KEY' });
    }

    const effectiveSnapshot = storeSnapshot || {
      storeName: storeContext.storeName || 'UD. MITA KEUNA',
      products: catalogSummary.map((c: any) => ({
        id: c.id,
        sku: c.sku,
        name: c.name,
        unit: c.unit,
        currentStock: c.stock,
        minStockThreshold: c.min,
        costPrice: c.cost,
        sellingPrice: c.sell,
        status: 'active',
      })),
      sales: [],
      tasks: [],
      habits: ecosystemContext,
      weather: ecosystemContext?.weather || null,
    };

    const chatHistory = history.slice(-8).map((h: any) => ({
      role: h.role === 'user' ? 'user' : 'model',
      parts: [{ text: String(h.content || '') }],
    }));

    const userParts: any[] = [{ text: message }];
    if (screenFrameBase64 && typeof screenFrameBase64 === 'string') {
      const cleanB64 = screenFrameBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '').trim();
      if (cleanB64.length > 100) {
        userParts.unshift({
          inlineData: {
            mimeType: 'image/jpeg',
            data: cleanB64,
          },
        });
      }
    }

    const contents: any[] = [...chatHistory, { role: 'user', parts: userParts }];
    const clientActions: { type: string; args: any; result?: any }[] = [];
    const delegatedSubAgents: any[] = [];
    const toolsUsed = new Set<string>();
    const searchSources: { title: string; url: string }[] = [];
    let usedModel = 'gemini-4-hydrogen';
    let finalReply = '';

    const needsWebSearch = /\b(riset|google|internet|web|tren\s+pasar|harga\s+pasar|berita|referensi\s+online)\b|https?:\/\//i.test(
      message
    );

    const runModelTurn = async (modelName: string, allowTools: boolean, includeSearch: boolean) => {
      const config: any = {
        ...(modelName === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : { temperature: Number(providerConfig?.temperature ?? 0.2) }),
        systemInstruction,
      };
      if (allowTools) {
        if (includeSearch) {
          config.tools = [
            { googleSearch: {} },
            { functionDeclarations: harnessToolDeclarations },
          ];
          config.toolConfig = {
            includeServerSideToolInvocations: true,
          };
        } else {
          config.tools = [{ functionDeclarations: harnessToolDeclarations }];
        }
      }
      return ai.models.generateContent({
        model: modelName,
        contents,
        config,
      });
    };

    const harnessDeadline = Date.now() + 15000;

    const callWithModelFallback = async (allowTools: boolean) => {
      const remainingPrimary = Math.min(9000, Math.max(2500, harnessDeadline - Date.now()));
      try {
        return await Promise.race([
          runModelTurn(usedModel, allowTools, needsWebSearch),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Gemini timeout (9s)')), remainingPrimary)
          ),
        ]);
      } catch (primaryErr: any) {
        const parsedPrimary = parseGeminiError(primaryErr);
        // Never waste quota/latency retrying 429/401/403 with another model unless transient/non-quota or model mismatch
        if (parsedPrimary.code === 'QUOTA_EXCEEDED' || parsedPrimary.code === 'API_KEY_INVALID') {
          throw primaryErr;
        }
        const remainingFallback = Math.min(6000, Math.max(2000, harnessDeadline - Date.now()));
        if (usedModel === 'gemini-4-hydrogen' && remainingFallback >= 2000) {
          console.warn('Primary gemini-4-hydrogen retry with gemini-3.1-flash-lite:', parsedPrimary.message);
          usedModel = 'gemini-3.1-flash-lite';
          return await Promise.race([
            runModelTurn('gemini-3.1-flash-lite', allowTools, false),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Gemini flash-lite timeout')), remainingFallback)
            ),
          ]);
        }
        throw primaryErr;
      }
    };

    for (let turn = 0; turn < 4; turn++) {
      if (turn > 0 && Date.now() >= harnessDeadline - 1800) {
        break;
      }
      const response = await callWithModelFallback(true);

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      if (chunks.length > 0) {
        toolsUsed.add('google_search');
        chunks.forEach((c: any) => {
          if (c.web?.uri && searchSources.length < 8) {
            searchSources.push({ title: c.web?.title || c.web?.uri, url: c.web.uri });
          }
        });
      }

      const fnCalls = response.functionCalls;
      if (!fnCalls || fnCalls.length === 0) {
        finalReply = (response.text || '').trim();
        break;
      }

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      const toolResponseParts: any[] = [];
      for (const call of fnCalls) {
        const name = String(call.name || '');
        const args: any = call.args || {};
        toolsUsed.add(name);
        let toolOutput: any = { ok: true };

        try {
          if (name === 'webfetch_url') {
            const wf = await fetchPublicUrlSafe(String(args.url || ''));
            toolOutput = {
              success: true,
              title: wf.title,
              url: wf.finalUrl,
              excerpt: wf.excerpt.slice(0, 3500),
            };
            clientActions.push({ type: 'webfetch_url', args, result: wf });
          } else if (name === 'execute_sandbox_code') {
            const exec = runVmSandbox(String(args.code || ''), effectiveSnapshot);
            toolOutput = exec;
            clientActions.push({ type: 'execute_sandbox_code', args, result: exec });
          } else if (name === 'invoke_mcp_tool') {
            const toolName = String(args.toolName || 'inventory_audit');
            let parsedArgs: any = {};
            try {
              if (args.argsJson) parsedArgs = JSON.parse(String(args.argsJson));
            } catch {
              parsedArgs = {};
            }
            const targetServer =
              (mcpServers || []).find(
                (m: any) =>
                  m.id === args.serverNameOrId ||
                  String(m.name || '').toLowerCase().includes(String(args.serverNameOrId || '').toLowerCase())
              ) || { endpointUrl: '/api/mcp/builtin', name: 'MitaStock Core MCP' };

            if (!targetServer.endpointUrl || targetServer.endpointUrl === '/api/mcp/builtin') {
              const out = executeBuiltinMcpMethod('tools/call', { name: toolName, arguments: parsedArgs }, effectiveSnapshot);
              if (out.error) throw new Error(out.error.message);
              toolOutput = out.result;
            } else {
              const rpcRes = await fetch(targetServer.endpointUrl, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(targetServer.authToken ? { Authorization: `Bearer ${targetServer.authToken}` } : {}),
                },
                body: JSON.stringify({
                  jsonrpc: '2.0',
                  id: Date.now(),
                  method: 'tools/call',
                  params: { name: toolName, arguments: parsedArgs },
                }),
                signal: AbortSignal.timeout(8000),
              });
              const rpcJson = await rpcRes.json();
              toolOutput = rpcJson.result || rpcJson.error || rpcJson;
            }
            clientActions.push({
              type: 'invoke_mcp_tool',
              args: { serverName: targetServer.name || 'MCP', toolName, parsedArgs },
              result: toolOutput,
            });
          } else if (name === 'get_store_analytics') {
            const scope = String(args.scope || 'overview');
            if (scope === 'low_stock') {
              toolOutput = { lowStockProducts: storeContext.lowStockProducts || [] };
            } else if (scope === 'low_margin') {
              toolOutput = { lowMarginProducts: storeContext.lowMarginProducts || [] };
            } else if (scope === 'facts') {
              toolOutput = { agentFacts: Array.isArray(agentFacts) ? agentFacts : [] };
            } else if (scope === 'sales_summary') {
              const out = executeBuiltinMcpMethod('tools/call', { name: 'sales_analytics', arguments: { days: 7 } }, effectiveSnapshot);
              toolOutput = out.result?.structuredContent || {
                todayRevenue: storeContext.todayRevenue || 0,
                todaySalesCount: storeContext.todaySalesCount || 0,
              };
            } else {
              toolOutput = {
                storeName: storeContext.storeName,
                totalProducts: storeContext.totalProducts,
                totalValuation: storeContext.totalValuation,
                todayRevenue: storeContext.todayRevenue,
                todaySalesCount: storeContext.todaySalesCount,
                lowStockCount: (storeContext.lowStockProducts || []).length,
                lowMarginCount: (storeContext.lowMarginProducts || []).length,
                pendingTasks: storeContext.pendingTasks || [],
                factsCount: Array.isArray(agentFacts) ? agentFacts.length : 0,
              };
            }
          } else if (name === 'record_subagent_finding') {
            const trace = {
              role: String(args.role || 'Specialist Agent'),
              specialty: String(args.specialty || 'Analisis Toko'),
              task: String(args.task || '-'),
              status: args.status === 'needs_approval' || args.status === 'skipped' ? args.status : 'completed',
              finding: String(args.finding || ''),
            };
            delegatedSubAgents.push(trace);
            toolOutput = { recorded: true, trace };
          } else {
            clientActions.push({ type: name, args });
            toolOutput = { queued: true, action: name };
          }
        } catch (toolErr: any) {
          toolOutput = { error: toolErr?.message || `Tool ${name} gagal dijalankan.` };
        }

        toolResponseParts.push({
          functionResponse: {
            name,
            response: toolOutput,
            ...(call.id ? { id: call.id } : {}),
          },
        });
      }

      contents.push({ role: 'user', parts: toolResponseParts });

      if (turn === 3 && !finalReply) {
        const finalResp = await callWithModelFallback(false);
        finalReply = (finalResp.text || '').trim();
      }
    }

    if (!finalReply) {
      if (delegatedSubAgents.length > 0) {
        finalReply = delegatedSubAgents
          .map((sub) => `• **${sub.role}**: ${sub.finding}`)
          .join('\n');
      } else if (clientActions.length > 0) {
        const summaries = clientActions.map((act) => {
          if (act.type === 'execute_sandbox_code' && act.result?.success) {
            return `• **Eksekusi Skrip**: ${JSON.stringify(act.result.result ?? act.result.logs).slice(0, 300)}`;
          }
          if (act.type === 'webfetch_url' && act.result?.success) {
            return `• **WebFetch (${act.result.title || act.args?.url})**: ${String(act.result.excerpt || '').slice(0, 300)}`;
          }
          if (act.type === 'invoke_mcp_tool') {
            return `• **MCP ${act.args?.toolName}**: ${JSON.stringify(act.result?.structuredContent || act.result).slice(0, 300)}`;
          }
          if (act.type === 'propose_or_execute_store_action') {
            return `• **${act.args?.title || act.args?.actionType}**: ${act.args?.summary || 'Siap dijalankan pada kartu di bawah.'}`;
          }
          return `• **${act.type}**: selesai diproses.`;
        });
        finalReply = `Berikut hasil eksekusi dari data toko:\n\n${summaries.join('\n')}`;
      } else {
        finalReply = 'Tidak ada respons teks dari model. Silakan ajukan pertanyaan lebih spesifik.';
      }
    }

    const webResearchResult =
      searchSources.length > 0
        ? {
            success: true,
            query: message,
            summary: finalReply.slice(0, 600),
            sources: searchSources,
          }
        : undefined;

    return res.json({
      harness: {
        reply: finalReply,
        delegatedSubAgents,
        clientActions,
        webResearchResult,
        toolsUsed: Array.from(toolsUsed),
      },
      source: usedModel,
    });
  } catch (err: any) {
    const parsed = parseGeminiError(err);
    console.error('Agent harness error:', parsed.code, parsed.message);
    return res.status(parsed.httpStatus).json({
      error: parsed.message,
      errorCode: parsed.code,
    });
  }
});

// --- 14. SERVER HEALTH ENDPOINT ---
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'MitaStock Server',
    version: '2.4.0',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

// --- VITE DEV MIDDLEWARE / STATIC ASSETS ---
async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MitaStock Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
