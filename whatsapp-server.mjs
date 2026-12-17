import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers
} from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import pino from "pino";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carrega variáveis de .env.local / .env sem dependências extras
function loadEnvFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return;
    const content = fs.readFileSync(filePath, "utf-8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const idx = line.indexOf("=");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (_) {}
}

loadEnvFile(path.join(__dirname, ".env.local"));
loadEnvFile(path.join(__dirname, ".env"));

const PORT = Number(process.env.WA_PORT || process.env.PORT || 3001);
const AUTH_DIR = path.join(__dirname, "whatsapp_auth_session");
const BRIDGE_TABLE = "whatsapp_bridge_mib";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  "";
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

let sock = null;
let connectionStatus = "starting"; // "starting" | "qr" | "connected" | "disconnected"
let currentQrDataUrl = "";
let connectedUser = null;
let isReconnecting = false;
let isProcessingBridge = false;
let authBackupTimer = null;
const recentSentMessages = new Map();
const recentDeliveryEvents = [];
const pendingAckWaiters = new Map();

function aguardarConfirmacaoAck(messageId, timeoutMs = 1600) {
  if (!messageId) return Promise.resolve({ ok: true });
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingAckWaiters.delete(messageId);
      resolve({ ok: true, timedOut: true });
    }, timeoutMs);

    pendingAckWaiters.set(messageId, (ack) => {
      clearTimeout(timer);
      pendingAckWaiters.delete(messageId);
      resolve(ack);
    });
  });
}

function validarAckOuLancarErro(ack, jid) {
  if (!ack?.error) return;
  const code = String(ack.error);
  if (code === "463") {
    throw new Error(
      `WhatsApp reteve o envio para ${jid} (erro 463 — conta com restrição temporária ou sem histórico/token de privacidade prévio). Peça para o contato enviar um "Oi" primeiro ao número da igreja.`
    );
  }
  if (code === "479") {
    throw new Error(`WhatsApp rejeitou o pacote para ${jid} (erro 479 — sessão/dispositivo desatualizado).`);
  }
  throw new Error(`Servidor do WhatsApp recusou a entrega para ${jid} (código ${code}).`);
}

function registrarMensagemEnviadaCache(sentMsg) {
  const msgId = sentMsg?.key?.id;
  if (!msgId || !sentMsg?.message) return;
  recentSentMessages.set(msgId, sentMsg.message);
  if (recentSentMessages.size > 500) {
    const oldestKey = recentSentMessages.keys().next().value;
    if (oldestKey) recentSentMessages.delete(oldestKey);
  }
}

function registrarEventoEntrega(evento) {
  recentDeliveryEvents.unshift({
    at: new Date().toISOString(),
    ...evento
  });
  if (recentDeliveryEvents.length > 30) {
    recentDeliveryEvents.length = 30;
  }
}

// ─── Backup e Restauração da Sessão do WhatsApp no Supabase (Nuvem 24h / Render) ───
async function restoreAuthSessionFromSupabase() {
  if (!supabase) return false;
  try {
    const credsPath = path.join(AUTH_DIR, "creds.json");
    if (fs.existsSync(credsPath)) return true;

    const { data: row, error } = await supabase
      .from(BRIDGE_TABLE)
      .select("auth_backup")
      .eq("id", 1)
      .maybeSingle();

    const backup = row?.auth_backup;
    if (error || !backup || typeof backup !== "object" || !backup["creds.json"]) {
      return false;
    }

    if (!fs.existsSync(AUTH_DIR)) {
      fs.mkdirSync(AUTH_DIR, { recursive: true });
    }

    for (const [fileName, fileContent] of Object.entries(backup)) {
      if (!fileName.endsWith(".json") || fileName.includes("/") || fileName.includes("\\")) continue;
      fs.writeFileSync(path.join(AUTH_DIR, fileName), String(fileContent), "utf-8");
    }
    console.log("[WhatsApp MIB] Sessão restaurada automaticamente do Supabase!");
    return true;
  } catch (err) {
    console.warn("[WhatsApp MIB] Aviso ao restaurar sessão do Supabase:", err.message);
    return false;
  }
}

function scheduleAuthSessionBackupToSupabase() {
  if (!supabase) return;
  if (authBackupTimer) clearTimeout(authBackupTimer);
  authBackupTimer = setTimeout(async () => {
    try {
      const credsPath = path.join(AUTH_DIR, "creds.json");
      if (!fs.existsSync(credsPath)) return;

      const files = fs.readdirSync(AUTH_DIR).filter((f) => f.endsWith(".json"));
      const backup = {};
      for (const file of files.slice(0, 500)) {
        if (
          file === "creds.json" ||
          file.startsWith("app-state-sync-key") ||
          file.startsWith("session-") ||
          file.startsWith("lid-mapping-") ||
          file.startsWith("device-list-") ||
          file.startsWith("tctoken-") ||
          file.startsWith("pre-key-") ||
          file.startsWith("sender-key-")
        ) {
          backup[file] = fs.readFileSync(path.join(AUTH_DIR, file), "utf-8");
        }
      }

      if (!backup["creds.json"]) return;

      await supabase
        .from(BRIDGE_TABLE)
        .upsert({ id: 1, auth_backup: backup, updated_at: new Date().toISOString() }, { onConflict: "id" });
    } catch (_) {}
  }, 3000);
}

async function clearAuthSessionInSupabase() {
  if (!supabase) return;
  try {
    await supabase
      .from(BRIDGE_TABLE)
      .upsert({ id: 1, auth_backup: null, updated_at: new Date().toISOString() }, { onConflict: "id" });
  } catch (_) {}
}

async function syncBridgeStatusToSupabase() {
  if (!supabase) return;
  try {
    const bridgeStatus = {
      status: connectionStatus,
      connected: connectionStatus === "connected",
      qrDataUrl: currentQrDataUrl,
      user: connectedUser,
      heartbeat: Date.now()
    };

    await supabase
      .from(BRIDGE_TABLE)
      .upsert({ id: 1, bridge_status: bridgeStatus, updated_at: new Date().toISOString() }, { onConflict: "id" });
  } catch (_) {}
}

async function generatePairingCodeForPhone(rawPhone) {
  let digits = String(rawPhone || "").replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }

  if (!digits || digits.length < 12) {
    throw new Error("Informe o número do WhatsApp com DDD (ex: 82999999999).");
  }

  if (sock && connectionStatus !== "connected") {
    try {
      sock.ev.removeAllListeners();
      sock.ws?.close();
    } catch (_) {}
    sock = null;
  }

  try {
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  } catch (_) {}
  await clearAuthSessionInSupabase();

  isReconnecting = false;
  await startWhatsApp(true);

  for (let i = 0; i < 25; i++) {
    if (sock && (connectionStatus === "qr" || sock.authState?.creds)) {
      break;
    }
    await new Promise((r) => setTimeout(r, 300));
  }

  await new Promise((r) => setTimeout(r, 800));

  if (!sock) {
    throw new Error("Servidor ainda inicializando. Tente novamente em 3 segundos.");
  }

  const code = await sock.requestPairingCode(digits);
  const formattedCode = code?.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
  console.log(`[WhatsApp MIB] Código de pareamento gerado para ${digits}: ${formattedCode}`);
  return { code: formattedCode, phone: digits };
}

function normalizeBrazilPhones(rawPhone) {
  let digits = String(rawPhone || "").replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return [];
  if (digits.length === 10 || digits.length === 11) {
    digits = "55" + digits;
  }

  const candidates = [digits];
  if (digits.startsWith("55") && digits.length === 13 && digits[4] === "9") {
    candidates.push(digits.slice(0, 4) + digits.slice(5));
  } else if (digits.startsWith("55") && digits.length === 12) {
    candidates.push(digits.slice(0, 4) + "9" + digits.slice(4));
  }
  return candidates;
}

async function resolveWhatsAppJid(rawPhone) {
  const candidates = normalizeBrazilPhones(rawPhone);
  if (!candidates.length) {
    throw new Error("Número de telefone inválido.");
  }

  let checkExecutadoSemErro = false;
  try {
    const results = await sock.onWhatsApp(...candidates);
    checkExecutadoSemErro = true;
    const valid = Array.isArray(results) ? results.find((r) => r?.exists && r?.jid) : null;
    if (valid?.jid) {
      return { jid: valid.jid, verified: true, candidates };
    }
  } catch (err) {
    console.warn("[WhatsApp MIB] Aviso no lote onWhatsApp, tentando individual:", err?.message);
  }

  for (const candidate of candidates) {
    try {
      const results = await sock.onWhatsApp(candidate);
      checkExecutadoSemErro = true;
      if (Array.isArray(results) && results.length > 0 && results[0].exists && results[0].jid) {
        return { jid: results[0].jid, verified: true, candidates };
      }
    } catch (err) {
      console.warn(`[WhatsApp MIB] Erro ao verificar ${candidate} no onWhatsApp:`, err?.message);
    }
  }

  if (checkExecutadoSemErro) {
    throw new Error(`Número não encontrado no WhatsApp (${candidates.join(" / ")}). Confira DDD e dígitos.`);
  }

  return { jid: `${candidates[0]}@s.whatsapp.net`, verified: false, candidates };
}

async function sendPdfDocumentToPhone({ phone, fileName, caption, pdfBase64, mimetype }) {
  if (connectionStatus !== "connected" || !sock) {
    throw new Error("O WhatsApp não está conectado. Vá em Configurações → WhatsApp Automático e conecte.");
  }
  if (!phone || !pdfBase64) {
    throw new Error("Telefone e arquivo PDF são obrigatórios.");
  }

  const { jid, verified } = await resolveWhatsAppJid(phone);
  const cleanBase64 = String(pdfBase64).includes(",")
    ? String(pdfBase64).split(",")[1]
    : String(pdfBase64);
  const pdfBuffer = Buffer.from(cleanBase64, "base64");

  const sentMsg = await sock.sendMessage(jid, {
    document: pdfBuffer,
    mimetype: mimetype || "application/pdf",
    fileName: fileName || "Recibo_MIB_Church.pdf",
    caption: caption || ""
  });
  registrarMensagemEnviadaCache(sentMsg);

  const messageId = sentMsg?.key?.id || null;
  const ack = await aguardarConfirmacaoAck(messageId);
  validarAckOuLancarErro(ack, jid);

  registrarEventoEntrega({ tipo: "document", jid, verified, messageId });
  scheduleAuthSessionBackupToSupabase();
  console.log(`[WhatsApp MIB] Documento ${fileName || "PDF"} enviado para ${jid} (verified=${verified}, id=${messageId})`);
  return { jid, verified, messageId };
}

async function sendTextMessageToPhone({ phone, text }) {
  if (connectionStatus !== "connected" || !sock) {
    throw new Error("O WhatsApp não está conectado. Vá em Configurações → WhatsApp Automático e conecte.");
  }
  if (!phone || !text) {
    throw new Error("Telefone e mensagem são obrigatórios.");
  }

  const { jid, verified } = await resolveWhatsAppJid(phone);
  const sentMsg = await sock.sendMessage(jid, { text: String(text) });
  registrarMensagemEnviadaCache(sentMsg);

  const messageId = sentMsg?.key?.id || null;
  const ack = await aguardarConfirmacaoAck(messageId);
  validarAckOuLancarErro(ack, jid);

  registrarEventoEntrega({ tipo: "text", jid, verified, messageId });
  scheduleAuthSessionBackupToSupabase();
  console.log(`[WhatsApp MIB] Mensagem enviada para ${jid} (verified=${verified}, id=${messageId})`);
  return { jid, verified, messageId };
}

function isSafePublicHttpUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || "").trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function baixarBufferDeUrl(mediaUrl, maxBytes = 15 * 1024 * 1024) {
  if (!isSafePublicHttpUrl(mediaUrl)) {
    throw new Error("URL de mídia inválida ou não permitida. Use um link público http(s).");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch(mediaUrl, { method: "GET", signal: controller.signal });
    if (!resp.ok) {
      throw new Error(`Falha ao baixar mídia da URL (HTTP ${resp.status}).`);
    }
    const lenHeader = Number(resp.headers.get("content-length") || 0);
    if (lenHeader > maxBytes) {
      throw new Error("Arquivo de mídia excede o limite máximo de 15 MB.");
    }
    const ab = await resp.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error("Arquivo de mídia excede o limite máximo de 15 MB.");
    }
    const contentType = String(resp.headers.get("content-type") || "").split(";")[0].trim();
    const urlPath = new URL(mediaUrl).pathname;
    const fileNameFromUrl = path.basename(urlPath || "") || "";
    return { buffer: Buffer.from(ab), contentType, fileNameFromUrl };
  } finally {
    clearTimeout(timer);
  }
}

function normalizarTipoMidia(tipoBruto = "image") {
  const t = String(tipoBruto || "").toLowerCase().trim();
  if (["imagem", "image", "foto", "img"].includes(t)) return "image";
  if (["audio", "áudio", "voz", "voice", "ptt"].includes(t)) return "audio";
  if (["video", "vídeo", "mp4"].includes(t)) return "video";
  if (["pdf", "documento", "document", "arquivo", "file"].includes(t)) return "document";
  return "image";
}

function inferirMimetypePadrao(tipoNormalizado, fileName = "", fallback = "") {
  if (fallback) return fallback;
  const lower = String(fileName || "").toLowerCase();
  if (tipoNormalizado === "image") {
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".webp")) return "image/webp";
    return "image/jpeg";
  }
  if (tipoNormalizado === "audio") {
    if (lower.endsWith(".ogg") || lower.endsWith(".opus")) return "audio/ogg; codecs=opus";
    if (lower.endsWith(".mp3")) return "audio/mpeg";
    return "audio/mp4";
  }
  if (tipoNormalizado === "video") {
    return "video/mp4";
  }
  if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return "application/pdf";
}

async function resolverMidiaParaBuffer({ mediaType, mediaUrl, base64, mimetype, fileName }) {
  const tipo = normalizarTipoMidia(mediaType);
  const maxBytes = 15 * 1024 * 1024;
  let buffer = null;
  let mimeDetectado = String(mimetype || "").trim();
  let nomeArquivo = String(fileName || "").trim();

  if (base64) {
    const str = String(base64);
    const dataUriMatch = str.match(/^data:([^;]+);base64,(.+)$/i);
    const cleanB64 = dataUriMatch ? dataUriMatch[2] : (str.includes(",") ? str.split(",")[1] : str);
    if (!mimeDetectado && dataUriMatch?.[1]) {
      mimeDetectado = dataUriMatch[1].trim();
    }
    buffer = Buffer.from(cleanB64, "base64");
    if (buffer.byteLength === 0) {
      throw new Error("Arquivo de mídia em base64 vazio.");
    }
    if (buffer.byteLength > maxBytes) {
      throw new Error("Arquivo de mídia excede o limite máximo de 15 MB.");
    }
  } else if (mediaUrl) {
    const baixado = await baixarBufferDeUrl(mediaUrl, maxBytes);
    buffer = baixado.buffer;
    if (!mimeDetectado && baixado.contentType && baixado.contentType !== "application/octet-stream") {
      mimeDetectado = baixado.contentType;
    }
    if (!nomeArquivo && baixado.fileNameFromUrl) {
      nomeArquivo = baixado.fileNameFromUrl;
    }
  } else {
    throw new Error("Informe mediaUrl (link público) ou base64 para enviar mídia.");
  }

  const resolvedMime = inferirMimetypePadrao(tipo, nomeArquivo, mimeDetectado);
  if (!nomeArquivo && tipo === "document") {
    nomeArquivo = resolvedMime.includes("pdf") ? "Documento_MIB_Church.pdf" : "Arquivo_MIB_Church";
  }

  return { tipo, buffer, resolvedMime, nomeArquivo };
}

async function sendMediaMessageToPhone({
  phone,
  mediaType = "image",
  mediaUrl = "",
  base64 = "",
  caption = "",
  fileName = "",
  mimetype = "",
  ptt = false,
  resolvedMediaCache = null
}) {
  if (connectionStatus !== "connected" || !sock) {
    throw new Error("O WhatsApp não está conectado. Vá em Configurações → WhatsApp Automático e conecte.");
  }
  if (!phone) {
    throw new Error("Telefone do destinatário é obrigatório.");
  }

  const isPtt = Boolean(ptt || ["voz", "voice", "ptt"].includes(String(mediaType || "").toLowerCase().trim()));
  const midia = resolvedMediaCache || await resolverMidiaParaBuffer({ mediaType, mediaUrl, base64, mimetype, fileName });

  const { jid, verified } = await resolveWhatsAppJid(phone);
  let msgPayload;
  if (midia.tipo === "image") {
    msgPayload = { image: midia.buffer, mimetype: midia.resolvedMime, ...(caption ? { caption: String(caption) } : {}) };
  } else if (midia.tipo === "audio") {
    msgPayload = { audio: midia.buffer, mimetype: midia.resolvedMime, ptt: isPtt };
  } else if (midia.tipo === "video") {
    msgPayload = { video: midia.buffer, mimetype: midia.resolvedMime, ...(caption ? { caption: String(caption) } : {}) };
  } else {
    msgPayload = {
      document: midia.buffer,
      mimetype: midia.resolvedMime,
      fileName: midia.nomeArquivo || "Documento_MIB_Church.pdf",
      ...(caption ? { caption: String(caption) } : {})
    };
  }

  const sentMsg = await sock.sendMessage(jid, msgPayload);
  registrarMensagemEnviadaCache(sentMsg);

  const messageId = sentMsg?.key?.id || null;
  const ack = await aguardarConfirmacaoAck(messageId);
  validarAckOuLancarErro(ack, jid);

  registrarEventoEntrega({ tipo: midia.tipo, jid, verified, messageId });
  scheduleAuthSessionBackupToSupabase();
  console.log(`[WhatsApp MIB] Mídia (${midia.tipo}${isPtt ? ":voz" : ""}) enviada para ${jid} (verified=${verified}, id=${messageId})`);
  return { jid, verified, messageId, mediaType: midia.tipo };
}

async function sendBatchMessagesSafely({ items = [], delayMs = 4500 }) {
  if (connectionStatus !== "connected" || !sock) {
    throw new Error("O WhatsApp não está conectado. Vá em Configurações → WhatsApp Automático e conecte.");
  }
  const lista = Array.isArray(items) ? items.slice(0, 25) : [];
  if (lista.length === 0) {
    throw new Error("Nenhum destinatário informado no lote.");
  }

  const baseDelay = Math.max(3500, Math.min(15000, Number(delayMs) || 4500));
  let enviados = 0;
  let falhas = 0;
  const detalhes = [];
  const cacheMidiasLote = new Map();

  for (let i = 0; i < lista.length; i++) {
    const item = lista[i] || {};
    const phone = item.phone || item.telefone;
    const text = item.text || item.mensagem || item.caption || "";
    const mediaType = item.mediaType || item.tipo || "";
    const mediaUrl = item.mediaUrl || item.url || "";
    const base64 = item.base64 || item.pdfBase64 || "";

    try {
      let res;
      if (mediaUrl || base64) {
        const cacheKey = mediaUrl ? `${mediaType}|${mediaUrl}` : "";
        let resolvedMediaCache = cacheKey ? cacheMidiasLote.get(cacheKey) : null;
        if (!resolvedMediaCache && cacheKey) {
          resolvedMediaCache = await resolverMidiaParaBuffer({
            mediaType,
            mediaUrl,
            base64,
            mimetype: item.mimetype,
            fileName: item.fileName
          });
          cacheMidiasLote.set(cacheKey, resolvedMediaCache);
        }
        res = await sendMediaMessageToPhone({
          phone,
          mediaType,
          mediaUrl,
          base64,
          caption: text,
          fileName: item.fileName,
          mimetype: item.mimetype,
          ptt: Boolean(item.ptt),
          resolvedMediaCache
        });
      } else {
        res = await sendTextMessageToPhone({ phone, text });
      }
      enviados++;
      detalhes.push({ phone, ok: true, jid: res.jid });
    } catch (err) {
      falhas++;
      detalhes.push({ phone, ok: false, error: err?.message || "Erro ao enviar" });
    }

    if (i < lista.length - 1) {
      const pausa = baseDelay + Math.floor(Math.random() * 2500);
      await new Promise((r) => setTimeout(r, pausa));
    }
  }

  cacheMidiasLote.clear();
  console.log(`[WhatsApp MIB] Lote concluído: ${enviados} enviada(s), ${falhas} falha(s).`);
  return { enviados, falhas, total: lista.length, detalhes };
}

async function pollSupabaseBridgeCommands() {
  if (!supabase || isProcessingBridge) return;
  isProcessingBridge = true;

  try {
    // Check ultraleve (~4 bytes) antes de baixar qualquer payload: só busca pending_cmd se status === 'pending'
    const { data: checkRow, error: checkErr } = await supabase
      .from(BRIDGE_TABLE)
      .select("id")
      .eq("id", 1)
      .eq("pending_cmd->>status", "pending")
      .maybeSingle();

    if (checkErr || !checkRow) return;

    const { data: row, error } = await supabase
      .from(BRIDGE_TABLE)
      .select("id, pending_cmd")
      .eq("id", 1)
      .maybeSingle();

    if (error || !row || !row.pending_cmd) return;
    const cmd = row.pending_cmd;

    if (!cmd || cmd.status !== "pending") return;

    if (cmd.createdAt && Date.now() - cmd.createdAt > 120000) {
      await supabase
        .from(BRIDGE_TABLE)
        .update({
          pending_cmd: { ...cmd, status: "error", error: "Tempo limite excedido." },
          updated_at: new Date().toISOString()
        })
        .eq("id", 1);
      return;
    }

    console.log(`[WhatsApp Bridge] Processando comando remoto: ${cmd.action}`);

    if (cmd.action === "send-batch") {
      await supabase
        .from(BRIDGE_TABLE)
        .update({
          pending_cmd: { ...cmd, status: "processing" },
          updated_at: new Date().toISOString()
        })
        .eq("id", 1);
    }

    let updatedCmd;
    try {
      let resultData = {};
      if (cmd.action === "pair-code") {
        resultData = await generatePairingCodeForPhone(cmd.phone);
      } else if (cmd.action === "send-receipt" || cmd.action === "send-document") {
        resultData = await sendPdfDocumentToPhone({
          phone: cmd.phone,
          fileName: cmd.fileName,
          caption: cmd.caption,
          pdfBase64: cmd.pdfBase64,
          mimetype: cmd.mimetype
        });
      } else if (cmd.action === "send-message") {
        resultData = await sendTextMessageToPhone({
          phone: cmd.phone,
          text: cmd.text
        });
      } else if (cmd.action === "send-media") {
        resultData = await sendMediaMessageToPhone({
          phone: cmd.phone,
          mediaType: cmd.mediaType,
          mediaUrl: cmd.mediaUrl,
          base64: cmd.base64,
          caption: cmd.caption,
          fileName: cmd.fileName,
          mimetype: cmd.mimetype,
          ptt: cmd.ptt
        });
      } else if (cmd.action === "send-batch") {
        resultData = await sendBatchMessagesSafely({
          items: cmd.items,
          delayMs: cmd.delayMs
        });
      } else if (cmd.action === "logout") {
        if (sock) await sock.logout().catch(() => {});
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        await clearAuthSessionInSupabase();
        connectionStatus = "disconnected";
        connectedUser = null;
        currentQrDataUrl = "";
        setTimeout(() => startWhatsApp(), 1000);
        resultData = { message: "Desconectado" };
      } else {
        throw new Error(`Ação '${cmd.action}' não suportada por esta versão do servidor WhatsApp. Faça o redeploy no Render.`);
      }

      updatedCmd = {
        id: cmd.id,
        action: cmd.action,
        status: "done",
        result: resultData,
        finishedAt: Date.now()
      };
    } catch (cmdErr) {
      updatedCmd = {
        id: cmd.id,
        action: cmd.action,
        status: "error",
        error: cmdErr.message || "Erro ao processar comando no servidor WhatsApp",
        finishedAt: Date.now()
      };
    }

    const bridgeStatus = {
      status: connectionStatus,
      connected: connectionStatus === "connected",
      qrDataUrl: currentQrDataUrl,
      user: connectedUser,
      heartbeat: Date.now()
    };

    await supabase
      .from(BRIDGE_TABLE)
      .update({
        pending_cmd: updatedCmd,
        bridge_status: bridgeStatus,
        updated_at: new Date().toISOString()
      })
      .eq("id", 1);
  } catch (_) {
  } finally {
    isProcessingBridge = false;
  }
}

async function startWhatsApp(forceFresh = false) {
  if (isReconnecting && !forceFresh) return;
  isReconnecting = true;

  try {
    if (!forceFresh) {
      await restoreAuthSessionFromSupabase();
    }
    if (!fs.existsSync(AUTH_DIR)) {
      fs.mkdirSync(AUTH_DIR, { recursive: true });
    }

    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let version = [2, 3000, 1015901307];
    try {
      const latest = await fetchLatestBaileysVersion();
      if (latest?.version) version = latest.version;
    } catch (_) {}

    sock = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
      logger: pino({ level: "warn" }),
      browser: Browsers.ubuntu("Chrome"),
      syncFullHistory: false,
      markOnlineOnConnect: false,
      getMessage: async (key) => {
        if (!key?.id) return undefined;
        return recentSentMessages.get(key.id);
      }
    });

    sock.ev.on("messages.update", (updates) => {
      for (const u of updates || []) {
        if (u?.key?.fromMe && u?.update?.status !== undefined) {
          registrarEventoEntrega({
            tipo: "ack",
            jid: u.key.remoteJid,
            messageId: u.key.id,
            ackStatus: u.update.status,
            detalhes: u.update.messageStubParameters || null
          });
          console.log(`[WhatsApp MIB] ACK msg ${u.key.id} -> status ${u.update.status} (${u.key.remoteJid})`, u.update.messageStubParameters || "");
        }
      }
    });

    sock.ws.on("CB:ack,class:message", (node) => {
      const a = node?.attrs || {};
      const ackInfo = {
        messageId: a.id || null,
        from: a.from || null,
        error: a.error || null,
        phash: Boolean(a.phash)
      };
      registrarEventoEntrega({
        tipo: "wa_ack",
        ...ackInfo
      });
      if (a.id && pendingAckWaiters.has(a.id)) {
        const resolver = pendingAckWaiters.get(a.id);
        resolver?.(ackInfo);
      }
      if (a.error) {
        console.warn(`[WhatsApp MIB] Servidor WhatsApp rejeitou msg ${a.id}: erro ${a.error} (${a.from})`);
        if (String(a.error) === "463") {
          setTimeout(() => scheduleAuthSessionBackupToSupabase(), 2500);
        }
      }
    });

    sock.ws.on("CB:receipt", (node) => {
      const a = node?.attrs || {};
      registrarEventoEntrega({
        tipo: "wa_receipt",
        messageId: a.id || null,
        from: a.from || null,
        receiptType: a.type || "delivered"
      });
    });

    sock.ev.on("creds.update", async () => {
      await saveCreds();
      scheduleAuthSessionBackupToSupabase();
    });

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        connectionStatus = "qr";
        connectedUser = null;
        try {
          currentQrDataUrl = await QRCode.toDataURL(qr, {
            margin: 2,
            width: 280,
            color: { dark: "#0f172a", light: "#ffffff" }
          });
          console.log("[WhatsApp MIB] Novo QR Code gerado. Escaneie em Configurações → WhatsApp Automático ou em http://localhost:" + PORT);
          syncBridgeStatusToSupabase();
        } catch (err) {
          console.error("[WhatsApp MIB] Erro ao gerar imagem do QR Code:", err);
        }
      }

      if (connection === "open") {
        connectionStatus = "connected";
        currentQrDataUrl = "";
        connectedUser = {
          id: sock.user?.id?.split(":")[0] || sock.user?.id || "",
          name: sock.user?.name || "WhatsApp MIB Church"
        };
        console.log(`[WhatsApp MIB] Conectado com sucesso como: ${connectedUser.name} (${connectedUser.id})`);
        syncBridgeStatusToSupabase();
        scheduleAuthSessionBackupToSupabase();
      }

      if (connection === "close") {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        console.log("[WhatsApp MIB] Conexão fechada. Status:", statusCode, "Reconectar:", shouldReconnect);

        connectionStatus = "disconnected";
        connectedUser = null;
        currentQrDataUrl = "";
        syncBridgeStatusToSupabase();

        if (!shouldReconnect) {
          try {
            fs.rmSync(AUTH_DIR, { recursive: true, force: true });
          } catch (_) {}
          await clearAuthSessionInSupabase();
        }

        setTimeout(() => {
          isReconnecting = false;
          startWhatsApp();
        }, 2500);
      }
    });
  } catch (err) {
    console.error("[WhatsApp MIB] Erro ao iniciar Baileys:", err);
    connectionStatus = "disconnected";
    setTimeout(() => {
      isReconnecting = false;
      startWhatsApp();
    }, 5000);
  } finally {
    isReconnecting = false;
  }
}

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, apikey");
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 35 * 1024 * 1024) {
        reject(new Error("Payload muito grande"));
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(new Error("JSON inválido"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === "GET" && url.pathname === "/status") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(
      JSON.stringify({
        ok: true,
        status: connectionStatus,
        connected: connectionStatus === "connected",
        qrDataUrl: currentQrDataUrl,
        user: connectedUser,
        recentEvents: recentDeliveryEvents.slice(0, 10)
      })
    );
    return;
  }

  if (req.method === "POST" && url.pathname === "/pair-code") {
    try {
      const payload = await readJsonBody(req);
      const result = await generatePairingCodeForPhone(payload.phone);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message || "Não foi possível gerar o código de pareamento." }));
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/logout") {
    try {
      if (sock) {
        await sock.logout().catch(() => {});
      }
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      await clearAuthSessionInSupabase();
      connectionStatus = "disconnected";
      connectedUser = null;
      currentQrDataUrl = "";
      setTimeout(() => startWhatsApp(), 1000);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, message: "Sessão desconectada. Um novo QR Code será gerado." }));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  if (req.method === "POST" && (url.pathname === "/send-receipt" || url.pathname === "/send-document" || url.pathname === "/")) {
    try {
      const payload = await readJsonBody(req);
      const result = await sendPdfDocumentToPhone(payload);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      console.error("[WhatsApp MIB] Erro ao enviar documento:", err);
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message || "Falha ao enviar PDF no WhatsApp" }));
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/send-message") {
    try {
      const payload = await readJsonBody(req);
      const result = await sendTextMessageToPhone(payload);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      console.error("[WhatsApp MIB] Erro ao enviar mensagem:", err);
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message || "Falha ao enviar mensagem no WhatsApp" }));
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/send-media") {
    try {
      const payload = await readJsonBody(req);
      const result = await sendMediaMessageToPhone(payload);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      console.error("[WhatsApp MIB] Erro ao enviar mídia:", err);
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message || "Falha ao enviar mídia no WhatsApp" }));
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/send-batch") {
    try {
      const payload = await readJsonBody(req);
      const items = Array.isArray(payload?.items) ? payload.items.slice(0, 25) : [];
      if (items.length === 0) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: "Nenhum destinatário informado." }));
        return;
      }
      if (connectionStatus !== "connected" || !sock) {
        res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: "WhatsApp desconectado." }));
        return;
      }

      if (payload?.async !== false) {
        sendBatchMessagesSafely({ items, delayMs: payload?.delayMs }).catch((err) => {
          console.error("[WhatsApp MIB] Erro no lote assíncrono:", err);
        });
        res.writeHead(202, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, enfileirado: true, total: items.length }));
        return;
      }

      const result = await sendBatchMessagesSafely({ items, delayMs: payload?.delayMs });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      console.error("[WhatsApp MIB] Erro ao processar lote:", err);
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message || "Falha no envio em lote" }));
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <meta http-equiv="refresh" content="5">
        <title>Provedor WhatsApp — MIB Church</title>
        <style>
          body { font-family: system-ui, sans-serif; background: #0b1329; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
          .box { background: #17223b; border: 1px solid #2b3954; padding: 28px; border-radius: 20px; box-shadow: 0 20px 40px rgba(0,0,0,0.4); text-align: center; max-width: 390px; width: 100%; }
          h2 { margin: 0 0 6px; color: #ffffff; }
          .status { display: inline-block; padding: 6px 14px; border-radius: 999px; font-weight: 700; font-size: 0.85rem; margin: 12px 0; }
          .ok { background: rgba(16,185,129,0.2); color: #34d399; border: 1px solid rgba(16,185,129,0.4); }
          .wait { background: rgba(245,158,11,0.2); color: #fbbf24; border: 1px solid rgba(245,158,11,0.4); }
          img { background: #ffffff; border-radius: 14px; padding: 10px; margin-top: 10px; }
        </style>
      </head>
      <body>
        <div class="box">
          <h2>Provedor WhatsApp</h2>
          <small style="color:#94a3b8;">MIB Church • Envios Automáticos</small><br>
          ${
            connectionStatus === "connected"
              ? `<div class="status ok">✅ Conectado (${connectedUser?.id || ""})</div><p style="font-size:0.9rem;color:#cbd5e1;">Pronto para enviar recibos em PDF e mensagens automaticamente!</p>`
              : currentQrDataUrl
                ? `<div class="status wait">📱 Escaneie o QR Code no WhatsApp</div><br><img src="${currentQrDataUrl}" width="240" height="240" alt="QR Code">`
                : `<div class="status wait">⏳ Gerando conexão... aguarde alguns segundos</div>`
          }
        </div>
      </body>
      </html>
    `);
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ ok: false, error: "Rota não encontrada" }));
});

const RENDER_URL = process.env.RENDER_EXTERNAL_URL || "";

server.listen(PORT, "0.0.0.0", () => {
  console.log(`====================================================`);
  console.log(`[WhatsApp MIB] Servidor Próprio rodando na porta ${PORT}`);
  console.log(`[WhatsApp MIB] Ponte Supabase: ${supabase ? "ATIVA (Realtime + Economia de Egress)" : "INATIVA"}`);
  console.log(`====================================================`);
  startWhatsApp();
  if (supabase) {
    // Escuta em tempo real (0 bytes de egress em repouso)
    try {
      supabase
        .channel("mib-whatsapp-bridge")
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: BRIDGE_TABLE, filter: "id=eq.1" },
          () => {
            pollSupabaseBridgeCommands();
          }
        )
        .subscribe();
    } catch (_) {}

    // Fallback leve a cada 20s (consulta apenas id quando há comando pendente)
    setInterval(pollSupabaseBridgeCommands, 20000);
    // Heartbeat de status a cada 5 minutos (mudanças de estado já sincronizam na hora)
    setInterval(syncBridgeStatusToSupabase, 5 * 60 * 1000);
  }
  if (RENDER_URL) {
    setInterval(() => {
      fetch(`${RENDER_URL}/status`).catch(() => {});
    }, 10 * 60 * 1000);
  }
});
