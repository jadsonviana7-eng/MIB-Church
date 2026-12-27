import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  downloadMediaMessage,
  extractMessageContent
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
  } catch (_) { }
}

loadEnvFile(path.join(__dirname, ".env.local"));
loadEnvFile(path.join(__dirname, ".env"));

const PORT = Number(process.env.WA_PORT || process.env.PORT || 3001);
const AUTH_DIR = path.join(__dirname, "whatsapp_auth_session");
const BRIDGE_TABLE = "whatsapp_bridge_mib";
const INBOX_TABLE = "whatsapp_mensagens_recebidas";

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
let lastDisconnectCode = null;
let lastDisconnectMessage = "";
let consecutiveDisconnects = 0;
let isReconnecting = false;
let isProcessingBridge = false;
let authBackupTimer = null;
const recentSentMessages = new Map();
const recentIncomingEnvelopes = new Map(); // { messageId -> WAMessage } para reply citado (responder_a)
const pausaHumanoPorJid = new Map(); // { remoteJid -> expiresAt } pausa IA quando pastor responde manualmente no aparelho
const avisoEncaminhamentoPorJid = new Map(); // { remoteJid -> expiresAt } evita repetir aviso de encaminhamento pastoral
const recentDeliveryEvents = [];
const pendingAckWaiters = new Map();
const processedIncomingMsgIds = new Set();
const incomingMenuState = new Map(); // { jid -> expiresAt }
const incomingPresencaState = new Map(); // { jid -> { sessaoId, codigo, titulo, dataCulto, pessoaId, pessoaNome, familiaIds, expiresAt } }
const incomingRateLimit = new Map(); // { jid -> lastReplyTs }
let cachedBridgeConfig = { data: {}, fetchedAt: 0 };
let groupsCache = { items: [], fetchedAt: 0 };
let cacheContextoPublicoGemini = { texto: "", fetchedAt: 0 };
let ultimaLimpezaInboxTs = 0;

function getHojeBrasiliaISO(offsetDays = 0) {
  const d = new Date();
  if (offsetDays !== 0) d.setDate(d.getDate() + offsetDays);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(d);
}

function formatarDataHoraEventoBrasilia(raw) {
  const str = String(raw || "").trim();
  if (!str) return { label: "Data a definir", ts: 0 };

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [ano, mes, dia] = str.split("-").map(Number);
    const dOnly = new Date(Date.UTC(ano, mes - 1, dia, 12, 0, 0));
    const dias = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
    const dStr = `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
    return { label: `${dias[dOnly.getUTCDay()]}, ${dStr}`, ts: dOnly.getTime() };
  }

  const clean = !str.includes("Z") && !/[+-]\d{2}(:?\d{2})?$/.test(str)
    ? `${str.replace(" ", "T")}Z`
    : str;
  const date = new Date(clean);
  if (Number.isNaN(date.getTime())) return { label: str, ts: 0 };

  const bDate = new Date(date.getTime() - 3 * 3600 * 1000);
  const dias = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const diaSemana = dias[bDate.getUTCDay()];
  const dia = String(bDate.getUTCDate()).padStart(2, "0");
  const mes = String(bDate.getUTCMonth() + 1).padStart(2, "0");
  const ano = bDate.getUTCFullYear();
  const hh = String(bDate.getUTCHours()).padStart(2, "0");
  const mm = String(bDate.getUTCMinutes()).padStart(2, "0");
  const anoAtual = new Date(Date.now() - 3 * 3600 * 1000).getUTCFullYear();
  const dataFmt = ano !== anoAtual ? `${dia}/${mes}/${ano}` : `${dia}/${mes}`;

  return {
    label: `${diaSemana}, ${dataFmt} às ${hh}:${mm}`,
    ts: date.getTime()
  };
}

function formatarStatusEscalaBot(status) {
  const s = String(status || "").toLowerCase();
  if (s === "confirmado") return "Confirmado";
  if (s === "recusado") return "Recusado";
  if (s === "pendente") return "Pendente";
  return status || "Pendente";
}

function formatarHorarioCelula(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : s;
}

async function obterConfigRemotaCached(force = false) {
  if (!supabase) return cachedBridgeConfig.data || {};
  if (!force && Date.now() - cachedBridgeConfig.fetchedAt < 60000) {
    return cachedBridgeConfig.data || {};
  }
  try {
    const { data, error } = await supabase
      .from(BRIDGE_TABLE)
      .select("config")
      .eq("id", 1)
      .maybeSingle();
    if (!error && data?.config && typeof data.config === "object") {
      cachedBridgeConfig = { data: data.config, fetchedAt: Date.now() };
    }
  } catch (_) { }
  return cachedBridgeConfig.data || {};
}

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
    } catch (_) { }
  }, 3000);
}

async function clearAuthSessionInSupabase() {
  if (!supabase) return;
  try {
    await supabase
      .from(BRIDGE_TABLE)
      .upsert({ id: 1, auth_backup: null, updated_at: new Date().toISOString() }, { onConflict: "id" });
  } catch (_) { }
}

async function syncBridgeStatusToSupabase() {
  if (!supabase) return;
  try {
    const bridgeStatus = {
      status: connectionStatus,
      connected: connectionStatus === "connected",
      qrDataUrl: currentQrDataUrl,
      user: connectedUser,
      lastDisconnectCode,
      lastDisconnectMessage,
      consecutiveDisconnects,
      heartbeat: Date.now()
    };

    await supabase
      .from(BRIDGE_TABLE)
      .upsert({ id: 1, bridge_status: bridgeStatus, updated_at: new Date().toISOString() }, { onConflict: "id" });
  } catch (_) { }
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
    } catch (_) { }
    sock = null;
  }

  try {
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  } catch (_) { }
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
  const bruto = String(rawPhone || "").trim();
  if (bruto.endsWith("@g.us")) {
    return { jid: bruto, verified: true, isGroup: true, candidates: [] };
  }
  if (bruto.endsWith("@s.whatsapp.net") || bruto.endsWith("@lid")) {
    return { jid: bruto, verified: true, isGroup: false, candidates: [] };
  }

  const candidates = normalizeBrazilPhones(bruto);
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

async function sendTextMessageToPhone({ phone, text, responderA = null, responder_a = null }) {
  if (connectionStatus !== "connected" || !sock) {
    throw new Error("O WhatsApp não está conectado. Vá em Configurações → WhatsApp Automático e conecte.");
  }
  if (!phone || !text) {
    throw new Error("Telefone e mensagem são obrigatórios.");
  }

  const { jid, verified } = await resolveWhatsAppJid(phone);
  const refMsgId = responderA || responder_a;
  const quotedMsg = refMsgId ? recentIncomingEnvelopes.get(String(refMsgId)) : null;
  const sentMsg = await sock.sendMessage(
    jid,
    { text: String(text) },
    quotedMsg ? { quoted: quotedMsg } : undefined
  );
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
  responderA = null,
  responder_a = null,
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

  const refMsgId = responderA || responder_a;
  const quotedMsg = refMsgId ? recentIncomingEnvelopes.get(String(refMsgId)) : null;
  const sentMsg = await sock.sendMessage(
    jid,
    msgPayload,
    quotedMsg ? { quoted: quotedMsg } : undefined
  );
  registrarMensagemEnviadaCache(sentMsg);

  const messageId = sentMsg?.key?.id || null;
  const ack = await aguardarConfirmacaoAck(messageId);
  validarAckOuLancarErro(ack, jid);

  registrarEventoEntrega({ tipo: midia.tipo, jid, verified, messageId });
  scheduleAuthSessionBackupToSupabase();
  console.log(`[WhatsApp MIB] Mídia (${midia.tipo}${isPtt ? ":voz" : ""}) enviada para ${jid} (verified=${verified}, id=${messageId})`);
  return { jid, verified, messageId, mediaType: midia.tipo };
}

async function listWhatsAppGroups(forceRefresh = false) {
  if (connectionStatus !== "connected" || !sock) {
    throw new Error("O WhatsApp não está conectado. Vá em Configurações → WhatsApp Automático e conecte.");
  }
  if (!forceRefresh && groupsCache.items.length > 0 && Date.now() - groupsCache.fetchedAt < 5 * 60 * 1000) {
    return groupsCache.items;
  }

  const participating = await sock.groupFetchAllParticipating();
  const mePn = String(connectedUser?.id || "").split("@")[0].split(":")[0];
  const meLid = String(sock?.authState?.creds?.me?.lid || "").split("@")[0].split(":")[0];

  const lista = Object.values(participating || {})
    .map((g) => {
      const participants = Array.isArray(g.participants) ? g.participants : [];
      const mePart = participants.find((p) => {
        const pUser = String(p?.id || "").split("@")[0].split(":")[0];
        return (mePn && pUser === mePn) || (meLid && pUser === meLid);
      });
      return {
        id: g.id,
        nome: g.subject || "Grupo sem nome",
        participantes: g.size || participants.length || 0,
        somente_admins: Boolean(g.announce),
        sou_admin: Boolean(mePart?.admin === "admin" || mePart?.admin === "superadmin")
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  groupsCache = { items: lista, fetchedAt: Date.now() };
  return lista;
}

async function sendLocationToPhone({ phone, latitude, longitude, name = "", address = "" }) {
  if (connectionStatus !== "connected" || !sock) {
    throw new Error("O WhatsApp não está conectado. Vá em Configurações → WhatsApp Automático e conecte.");
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!phone || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Error("Telefone/grupo e coordenadas válidas (latitude/longitude) são obrigatórios.");
  }

  const { jid, verified } = await resolveWhatsAppJid(phone);
  const sentMsg = await sock.sendMessage(jid, {
    location: {
      degreesLatitude: lat,
      degreesLongitude: lng,
      ...(name ? { name: String(name).trim() } : {}),
      ...(address ? { address: String(address).trim() } : {})
    }
  });
  registrarMensagemEnviadaCache(sentMsg);

  const messageId = sentMsg?.key?.id || null;
  const ack = await aguardarConfirmacaoAck(messageId);
  validarAckOuLancarErro(ack, jid);

  registrarEventoEntrega({ tipo: "location", jid, verified, messageId });
  scheduleAuthSessionBackupToSupabase();
  console.log(`[WhatsApp MIB] Localização enviada para ${jid} (id=${messageId})`);
  return { jid, verified, messageId };
}

async function sendPollToPhone({ phone, question, options = [], multiple = false }) {
  if (connectionStatus !== "connected" || !sock) {
    throw new Error("O WhatsApp não está conectado. Vá em Configurações → WhatsApp Automático e conecte.");
  }
  const pergunta = String(question || "").trim();
  const opcoes = (Array.isArray(options) ? options : [])
    .map((o) => String(o || "").trim())
    .filter(Boolean)
    .slice(0, 12);

  if (!phone || !pergunta || opcoes.length < 2) {
    throw new Error("Informe destinatário, pergunta e pelo menos 2 opções para a enquete (máx. 12).");
  }

  const { jid, verified } = await resolveWhatsAppJid(phone);
  const sentMsg = await sock.sendMessage(jid, {
    poll: {
      name: pergunta,
      values: opcoes,
      selectableCount: multiple ? 0 : 1
    }
  });
  registrarMensagemEnviadaCache(sentMsg);

  const messageId = sentMsg?.key?.id || null;
  const ack = await aguardarConfirmacaoAck(messageId);
  validarAckOuLancarErro(ack, jid);

  registrarEventoEntrega({ tipo: "poll", jid, verified, messageId });
  scheduleAuthSessionBackupToSupabase();
  console.log(`[WhatsApp MIB] Enquete enviada para ${jid} (id=${messageId})`);
  return { jid, verified, messageId };
}

async function resolverTelefoneRemetenteIncoming(msg) {
  const remoteJid = String(msg?.key?.remoteJid || "");
  const ehGrupo = remoteJid.endsWith("@g.us");
  const jidAlvo = ehGrupo
    ? String(msg?.key?.participantAlt || msg?.key?.participant || "")
    : String(msg?.key?.remoteJidAlt || remoteJid);

  if (jidAlvo.endsWith("@s.whatsapp.net")) {
    return jidAlvo.split("@")[0].split(":")[0];
  }
  if (remoteJid.endsWith("@s.whatsapp.net") && !ehGrupo) {
    return remoteJid.split("@")[0].split(":")[0];
  }
  const lidAlvo = ehGrupo ? String(msg?.key?.participant || "") : remoteJid;
  if (lidAlvo.endsWith("@lid") && sock?.signalRepository?.lidMapping?.getPNForLID) {
    try {
      const pn = await sock.signalRepository.lidMapping.getPNForLID(lidAlvo);
      if (pn) return String(pn).split("@")[0].split(":")[0];
    } catch (_) { }
  }
  return "";
}

async function buscarPessoaPorTelefoneSupabase(rawPhone) {
  if (!supabase || !rawPhone) return null;
  const candidates = normalizeBrazilPhones(rawPhone);
  if (!candidates.length) return null;
  const ultimos8 = candidates[0].slice(-8);
  if (ultimos8.length < 8) return null;

  const { data, error } = await supabase
    .from("pessoas")
    .select("id, nome, telefone, status, conjuge_id")
    .neq("status", "excluido")
    .ilike("telefone", `%${ultimos8.slice(-4)}`)
    .limit(40);

  if (error || !Array.isArray(data)) return null;
  for (const p of data) {
    const candsPessoa = normalizeBrazilPhones(p.telefone);
    if (candsPessoa.some((cp) => candidates.includes(cp))) {
      return p;
    }
  }
  return null;
}

async function buscarFamiliaresParaBotWhatsApp(pessoa) {
  if (!supabase || !pessoa?.id) return [];
  const pessoaId = String(pessoa.id);
  const paisRef = new Set([pessoaId]);

  const [{ data: conjRev }, { data: relProprias }] = await Promise.all([
    supabase.from("pessoas").select("id, nome, status").eq("conjuge_id", pessoaId),
    supabase.from("relacoes_familiares").select("id_pai_mae, id_filho").or(`id_pai_mae.eq.${pessoaId},id_filho.eq.${pessoaId}`)
  ]);

  const idsFam = new Set();
  if (pessoa.conjuge_id) {
    const cid = String(pessoa.conjuge_id);
    idsFam.add(cid);
    paisRef.add(cid);
  }
  for (const c of (conjRev || [])) {
    if (c?.id && String(c.id) !== pessoaId) {
      idsFam.add(String(c.id));
      paisRef.add(String(c.id));
    }
  }
  for (const r of (relProprias || [])) {
    if (r?.id_pai_mae && String(r.id_pai_mae) !== pessoaId) idsFam.add(String(r.id_pai_mae));
    if (r?.id_filho && String(r.id_filho) !== pessoaId) idsFam.add(String(r.id_filho));
  }

  // Também busca filhos vinculados ao cônjuge (casais costumam cadastrar filhos em apenas um dos pais)
  const paisExtras = [...paisRef].filter((id) => id !== pessoaId);
  if (paisExtras.length > 0) {
    const { data: relConj } = await supabase
      .from("relacoes_familiares")
      .select("id_pai_mae, id_filho")
      .in("id_pai_mae", paisExtras);
    for (const r of (relConj || [])) {
      if (r?.id_filho && String(r.id_filho) !== pessoaId) idsFam.add(String(r.id_filho));
    }
  }

  idsFam.delete(pessoaId);
  if (idsFam.size === 0) return [];

  const { data: membros } = await supabase
    .from("pessoas")
    .select("id, nome, status")
    .in("id", [...idsFam]);

  return (membros || []).filter((m) => String(m.status || "ativo").toLowerCase() !== "excluido");
}

function desencapsularMensagemBaileys(messageObj) {
  let raw = messageObj && typeof messageObj === "object" ? messageObj : null;
  if (!raw) return null;

  for (let i = 0; i < 6; i++) {
    const inner =
      raw?.ephemeralMessage?.message ||
      raw?.viewOnceMessage?.message ||
      raw?.viewOnceMessageV2?.message ||
      raw?.viewOnceMessageV2Extension?.message ||
      raw?.documentWithCaptionMessage?.message ||
      raw?.deviceSentMessage?.message ||
      raw?.editedMessage?.message ||
      raw?.botInvokeMessage?.message ||
      raw?.associatedChildMessage?.message ||
      raw?.protocolMessage?.editedMessage ||
      null;

    if (!inner || typeof inner !== "object") break;
    raw = inner;
  }

  try {
    const extracted = extractMessageContent(raw);
    if (extracted && typeof extracted === "object") {
      raw = extracted;
    }
  } catch {
    // mantém raw já desencapsulado
  }
  return raw;
}

function extrairTextoRecursivoFallback(obj, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 5) return "";
  if (typeof obj.conversation === "string" && obj.conversation.trim()) {
    return obj.conversation.trim();
  }
  if (typeof obj.extendedTextMessage?.text === "string" && obj.extendedTextMessage.text.trim()) {
    return obj.extendedTextMessage.text.trim();
  }
  if (typeof obj.text === "string" && obj.text.trim() && !obj.url && !obj.mimetype) {
    return obj.text.trim();
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === "contextInfo" || k === "messageContextInfo" || k === "quotedMessage") continue;
    if (v && typeof v === "object") {
      const achado = extrairTextoRecursivoFallback(v, depth + 1);
      if (achado) return achado;
    }
  }
  return "";
}

function extrairConteudoMensagemRecebida(msg) {
  const raw = desencapsularMensagemBaileys(msg?.message);
  if (!raw || typeof raw !== "object") {
    return { tipo: "ignorar", texto: "", ignorar: true };
  }

  const chavesRelevantes = Object.keys(raw).filter(
    (k) =>
      k !== "messageContextInfo" &&
      k !== "senderKeyDistributionMessage" &&
      k !== "reactionMessage" &&
      k !== "encReactionMessage"
  );

  // Stubs sem conteúdo (ex.: pré-chave Signal antes de decriptar ou reação/protocolo não-edição)
  if (chavesRelevantes.length === 0) {
    return { tipo: "ignorar", texto: "", ignorar: true };
  }
  if (chavesRelevantes.length === 1 && raw.protocolMessage && !raw.protocolMessage.editedMessage) {
    return { tipo: "ignorar", texto: "", ignorar: true };
  }

  const textoDireto = String(
    raw.conversation ||
    raw.extendedTextMessage?.text ||
    raw.imageMessage?.caption ||
    raw.videoMessage?.caption ||
    raw.documentMessage?.caption ||
    raw.buttonsResponseMessage?.selectedDisplayText ||
    raw.templateButtonReplyMessage?.selectedDisplayText ||
    raw.listResponseMessage?.title ||
    raw.listResponseMessage?.description ||
    raw.interactiveResponseMessage?.body?.text ||
    ""
  ).trim();

  const texto = textoDireto || extrairTextoRecursivoFallback(raw);

  if (
    typeof raw.conversation === "string" ||
    raw.extendedTextMessage ||
    raw.buttonsResponseMessage ||
    raw.templateButtonReplyMessage ||
    raw.listResponseMessage ||
    raw.interactiveResponseMessage
  ) {
    return { tipo: "texto", texto };
  }
  if (raw.audioMessage) {
    return {
      tipo: "audio",
      texto: texto || "",
      audioMime: String(raw.audioMessage.mimetype || "audio/ogg; codecs=opus").split(";")[0].trim(),
      audioSeconds: Number(raw.audioMessage.seconds || 0)
    };
  }
  if (raw.imageMessage) return { tipo: "imagem", texto };
  if (raw.documentMessage) {
    return {
      tipo: "documento",
      texto: texto || (raw.documentMessage.fileName ? `[Documento: ${raw.documentMessage.fileName}]` : "")
    };
  }
  if (raw.videoMessage) return { tipo: "video", texto };
  if (raw.locationMessage || raw.liveLocationMessage) {
    const loc = raw.locationMessage || raw.liveLocationMessage;
    return {
      tipo: "localizacao",
      texto: texto || `[Localização: ${loc?.degreesLatitude ?? ""}, ${loc?.degreesLongitude ?? ""}]`
    };
  }
  if (raw.contactMessage || raw.contactsArrayMessage) {
    return {
      tipo: "contato",
      texto: texto || String(raw.contactMessage?.displayName || "[Contato compartilhado]")
    };
  }

  if (texto) {
    return { tipo: "texto", texto };
  }

  console.warn(`[WhatsApp Inbox] Estrutura de mensagem não mapeada (chaves: ${chavesRelevantes.join(", ")})`);
  return { tipo: "outro", texto: "" };
}

function registrarEnvelopeRecebidoCache(msg) {
  const id = msg?.key?.id;
  if (!id) return;
  recentIncomingEnvelopes.set(String(id), msg);
  if (recentIncomingEnvelopes.size > 300) {
    const oldest = recentIncomingEnvelopes.keys().next().value;
    if (oldest) recentIncomingEnvelopes.delete(oldest);
  }
}

function obterChaveGeminiEnv() {
  return String(process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || "").trim();
}

async function chamarGeminiTextoJson({ parts, responseMimeType = "text/plain", temperature = 0.25 }) {
  const apiKey = obterChaveGeminiEnv();
  if (!apiKey) return null;

  const modelos = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.0-flash", "gemini-2.5-flash"];
  for (const modelo of modelos) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: { temperature, responseMimeType }
          })
        }
      );
      if (!resp.ok) {
        if ([404, 429, 503].includes(resp.status)) continue;
        return null;
      }
      const data = await resp.json().catch(() => null);
      const out = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
      if (out) return out;
    } catch {
      // tenta próximo modelo fallback
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function transcreverAudioRecebidoGemini(msg, audioMime = "audio/ogg") {
  if (!obterChaveGeminiEnv() || !sock) return null;
  try {
    const buf = await downloadMediaMessage(
      msg,
      "buffer",
      {},
      { logger: pino({ level: "silent" }), reuploadRequest: sock.updateMediaMessage }
    );
    if (!buf || buf.byteLength === 0 || buf.byteLength > 4 * 1024 * 1024) return null;
    const transcricao = await chamarGeminiTextoJson({
      parts: [
        { inlineData: { mimeType: audioMime || "audio/ogg", data: buf.toString("base64") } },
        {
          text: "Transcreva fielmente em português brasileiro este áudio de WhatsApp enviado para a igreja. Retorne apenas a transcrição em texto limpo, sem comentários adicionais."
        }
      ],
      responseMimeType: "text/plain",
      temperature: 0.1
    });
    return transcricao ? transcricao.slice(0, 2000) : null;
  } catch {
    return null;
  }
}

async function obterContextoPublicoIgrejaGemini(cfg = {}) {
  if (!supabase) return "";
  if (cacheContextoPublicoGemini.texto && Date.now() - cacheContextoPublicoGemini.fetchedAt < 180000) {
    return cacheContextoPublicoGemini.texto;
  }

  try {
    const hoje = getHojeBrasiliaISO();
    const [{ data: igr }, { data: celulas }, { data: agendaEventos }, { data: cultosProximos }] = await Promise.all([
      supabase.from("dados_igreja").select("nome_igreja, endereco, numero, bairro, cidade, estado").eq("id", 1).maybeSingle(),
      supabase.from("celulas").select("nome, dia_semana, horario, bairro, genero, faixa_etaria, status, excluida").order("nome").limit(25),
      supabase.from("agenda_eventos").select("titulo, subtitulo, data_inicio, local_nome, descricao").eq("publicado", true).gte("data_inicio", hoje).order("data_inicio", { ascending: true }).limit(8),
      supabase.from("eventos_ministeriais").select("titulo, data_evento, local, pregador").gte("data_evento", hoje).order("data_evento", { ascending: true }).limit(8)
    ]);

    const nomeIgreja = igr?.nome_igreja || "MIB Church (Igreja Batista Betesda Mundaú)";
    const endTexto = [igr?.endereco, igr?.numero, igr?.bairro, igr?.cidade, igr?.estado].filter(Boolean).join(", ");
    const horariosCultos = String(cfg?.botHorarioCultos || "").trim() || "Consulte nossa programação semanal.";

    const celulasTxt = (celulas || [])
      .filter((c) => !c?.excluida && !["inativa", "excluida", "encerrada"].includes(String(c?.status || "ativa").toLowerCase()))
      .map((c) => {
        const hora = formatarHorarioCelula(c.horario);
        return `- ${c.nome}: ${c.genero || ""} ${c.faixa_etaria || ""} | ${c.dia_semana || ""} ${hora ? `às ${hora}` : ""} | Bairro: ${c.bairro || "a confirmar"}`;
      })
      .join("\n");

    const agendaTxt = (agendaEventos || [])
      .map((e) => `- ${e.titulo}${e.subtitulo ? ` (${e.subtitulo})` : ""} · ${formatarDataHoraEventoBrasilia(e.data_inicio).label}${e.local_nome ? ` | Local: ${e.local_nome}` : ""}`)
      .join("\n");

    const cultosTxt = (cultosProximos || [])
      .map((e) => `- ${e.titulo}: ${formatarDataHoraEventoBrasilia(e.data_evento).label}${e.local ? ` | Local: ${e.local}` : ""}${e.pregador ? ` | Pregador: ${e.pregador}` : ""}`)
      .join("\n");

    const guiaSistemaMib = [
      "Guia do App MIB Church:",
      "- Desbloquear estudo semanal da célula: o líder acessa Células → Reuniões e salva o relatório da reunião da semana; assim que salva, o próximo estudo é liberado automaticamente (na ordem do mais antigo ainda não ministrado).",
      "- Confirmar ou recusar escalas pelo WhatsApp: o voluntário pode digitar MINHAS ESCALAS, CONFIRMO ou RECUSO <motivo>.",
      "- Confirmar presença no culto: apontar a câmera para o QR Code do telão ou enviar PRESENÇA <código> (e opcionalmente FAMÍLIA) neste WhatsApp.",
      "- Enviar pedido de oração: iniciar a mensagem com ORAR seguido do pedido."
    ].join("\n");

    const bloco = [
      `Igreja: ${nomeIgreja}`,
      endTexto ? `Endereço: ${endTexto}` : "",
      `Horários dos cultos: ${horariosCultos}`,
      cultosTxt ? `Próximos cultos na agenda:\n${cultosTxt}` : "",
      agendaTxt ? `Eventos públicos publicados:\n${agendaTxt}` : "",
      celulasTxt ? `Células ativas:\n${celulasTxt}` : "",
      guiaSistemaMib,
      cfg?.botIaInstrucoesExtras ? `Orientações extras da igreja:\n${String(cfg.botIaInstrucoesExtras).slice(0, 1000)}` : ""
    ]
      .filter(Boolean)
      .join("\n\n");

    cacheContextoPublicoGemini = { texto: bloco, fetchedAt: Date.now() };
    return bloco;
  } catch {
    return "";
  }
}

async function obterContextoPessoalSeguroGemini(pessoa) {
  if (!supabase || !pessoa?.id) return "";
  try {
    const hoje = getHojeBrasiliaISO();
    const [{ data: escalas }, { data: celulaPessoa }, { data: celulasLider }] = await Promise.all([
      supabase
        .from("escalas")
        .select("status, ministerios(nome), ministerio_funcoes(nome), eventos_ministeriais!inner(titulo, data_evento, local)")
        .eq("pessoa_id", pessoa.id)
        .gte("eventos_ministeriais.data_evento", hoje)
        .limit(10),
      pessoa.celula_id
        ? supabase.from("celulas").select("nome, dia_semana, horario, bairro").eq("id", pessoa.celula_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("celulas")
        .select("nome, dia_semana, horario, bairro")
        .or(`lider_id.eq.${pessoa.id},co_lider_id.eq.${pessoa.id}`)
        .limit(3)
    ]);

    const partes = [`Membro identificado pelo WhatsApp: ${pessoa.nome}`];

    if (Array.isArray(celulasLider) && celulasLider.length > 0) {
      partes.push(
        `Célula(s) que lidera: ${celulasLider.map((c) => `${c.nome} (${c.dia_semana || ""} ${formatarHorarioCelula(c.horario) || ""})`.trim()).join(", ")}`
      );
    } else if (celulaPessoa?.nome) {
      partes.push(
        `Sua célula: ${celulaPessoa.nome} (${celulaPessoa.dia_semana || ""} ${formatarHorarioCelula(celulaPessoa.horario) || ""} · ${celulaPessoa.bairro || ""})`
      );
    }

    const escalasOrd = [...(escalas || [])].sort((a, b) => {
      const tsA = formatarDataHoraEventoBrasilia(a?.eventos_ministeriais?.data_evento).ts;
      const tsB = formatarDataHoraEventoBrasilia(b?.eventos_ministeriais?.data_evento).ts;
      return tsA - tsB;
    });

    if (escalasOrd.length > 0) {
      const linhasEsc = escalasOrd.slice(0, 6).map((e) => {
        const dt = formatarDataHoraEventoBrasilia(e.eventos_ministeriais?.data_evento).label;
        const min = e.ministerios?.nome || "";
        const func = e.ministerio_funcoes?.nome || "Voluntário";
        return `- ${dt}: ${e.eventos_ministeriais?.titulo || "Culto"} | Ministério: ${min} | Função: ${func} | Status: ${formatarStatusEscalaBot(e.status)}`;
      });
      partes.push(`Próximas escalas EXCLUSIVAS deste membro:\n${linhasEsc.join("\n")}`);
    } else {
      partes.push("Próximas escalas EXCLUSIVAS deste membro: nenhuma escala futura encontrada.");
    }

    return partes.join("\n\n");
  } catch {
    return "";
  }
}

async function obterHistoricoConversaInbox(telefoneDigits, messageIdAtual = "") {
  if (!supabase || !telefoneDigits) return "";
  const ultimos8 = String(telefoneDigits).replace(/\D/g, "").slice(-8);
  if (ultimos8.length < 8) return "";
  try {
    const desde12h = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();
    const { data } = await supabase
      .from(INBOX_TABLE)
      .select("message_id, texto, resposta_texto, recebida_em")
      .ilike("telefone", `%${ultimos8}`)
      .is("grupo_jid", null)
      .gte("recebida_em", desde12h)
      .order("recebida_em", { ascending: false })
      .limit(8);

    const turnos = (data || [])
      .filter((r) => String(r.message_id || "") !== String(messageIdAtual || "") && (r.texto || r.resposta_texto))
      .reverse()
      .map((r) => {
        const u = r.texto ? `Usuário: ${String(r.texto).slice(0, 350)}` : "";
        const a = r.resposta_texto ? `Atendimento: ${String(r.resposta_texto).slice(0, 350)}` : "";
        return [u, a].filter(Boolean).join("\n");
      })
      .filter(Boolean);

    return turnos.join("\n");
  } catch {
    return "";
  }
}

async function classificarEResponderComGemini({ texto, nomeContato, pessoa, phone, messageId, cfg }) {
  if (!obterChaveGeminiEnv() || !texto) return null;
  const [contextoPublico, contextoPessoal, historico] = await Promise.all([
    obterContextoPublicoIgrejaGemini(cfg),
    obterContextoPessoalSeguroGemini(pessoa),
    obterHistoricoConversaInbox(phone, messageId)
  ]);
  const nomeRef = pessoa?.nome?.split(" ")[0] || (nomeContato ? nomeContato.split(" ")[0] : "");
  const jaRespondeuAntes = /(?:^|\n)Atendimento:\s*\S/i.test(historico || "");
  const nomeAssistente = String(cfg?.botIaNomeAssistente || "Ester").trim() || "Ester";
  const identidadeAssistente =
    String(cfg?.botIaIdentidade || "").trim() ||
    "assistente digital da Betesda Mundaú / MIB Church (auxiliando o Pr. Jadson e a equipe pastoral)";

  const prompt = `Você é ${nomeAssistente}, ${identidadeAssistente}, atendendo em tempo real no WhatsApp oficial da igreja. Converse de forma natural, acolhedora, objetiva e cristã (sem exagerar em emojis).

SUA IDENTIDADE:
- Nome: ${nomeAssistente}
- Papel: ${identidadeAssistente}
- Se perguntarem quem está falando ("Com quem estou falando?", "Quem é você?", "É o pastor?"), apresente-se de forma natural e cordial usando esse nome e papel (deixando claro que você é a assistente digital da igreja e pode ajudar com dúvidas ou encaminhar ao Pr. Jadson quando necessário).

DADOS PÚBLICOS E GUIA DO SISTEMA:
${contextoPublico || "MIB Church — consulte nossos cultos e células."}

${contextoPessoal ? `${contextoPessoal}\n` : "REMETENTE: Visitante ou número não vinculado a cadastro.\n"}
${historico ? `HISTÓRICO RECENTE DESTA CONVERSA (para continuidade natural):\n${historico}\n` : ""}
NOVA MENSAGEM DE ${nomeRef || "Visitante/Membro"}:
"${String(texto).slice(0, 1500)}"

REGRAS ESTRITAS:
1. Defina "pode_responder_sozinho": true e escreva uma "resposta" natural e útil sempre que a mensagem for:
   - saudação, agradecimento, despedida, pergunta sobre quem está atendendo ("com quem estou falando?", "quem é você?") ou continuação simples de conversa (ex.: "estou aguardando", "ok", "entendi");
   - dúvida sobre horários, endereço, localização, células, eventos publicados ou funcionamento do App MIB Church (ex.: desbloquear estudo de célula, confirmar escala, check-in);
   - pergunta DO PRÓPRIO MEMBRO IDENTIFICADO acima sobre SUAS próprias escalas ou SUA célula (use exatamente os dados exclusivos dele acima!).
2. Defina "pode_responder_sozinho": false SOMENTE quando exigir decisão/atenção pastoral humana: pedido de oração sem comando ORAR, aconselhamento espiritual/pessoal, conflito/reclamação, pedido financeiro, agendamento direto com o pastor, ou pergunta sobre dados privados de TERCEIROS. Nesses casos preencha "mensagem_acolhida_espera" com uma resposta breve e gentil avisando que encaminhou ao pastor/equipe pastoral para retorno em breve (nunca deixe a pessoa falando sozinha).
3. NUNCA finja ser o pastor pessoalmente; deixe claro, quando pertinente ou ao se apresentar, que você é ${nomeAssistente} (${identidadeAssistente}).
4. NUNCA invente datas/horários nem divulgue dados/telefones de terceiros.
5. ${
    jaRespondeuAntes
      ? 'CONVERSA JÁ INICIADA: NÃO comece sua resposta nem "mensagem_acolhida_espera" com "Shalom", "Olá", "Oi", "Bom dia", "Boa tarde", "Boa noite" nem "Seja bem-vindo". Vá direto ao assunto de forma natural e gentil.'
      : 'PRIMEIRA RESPOSTA: cumprimente brevemente uma única vez no início (ex.: "Shalom" ou saudação do horário).'
  }

Responda APENAS JSON válido neste formato exato:
{"pode_responder_sozinho":true,"categoria":"informativa_simples","resposta":"","mensagem_acolhida_espera":"","resumo_para_ester":"Resumo curto em 1 frase"}`;

  const raw = await chamarGeminiTextoJson({
    parts: [{ text: prompt }],
    responseMimeType: "application/json",
    temperature: 0.25
  });
  if (!raw) return null;

  const limparSaudacaoRepetida = (txt) => {
    let s = String(txt || "").trim();
    if (!jaRespondeuAntes || !s) return s;
    s = s
      .replace(/^(?:shalom|ol[áa]|oi|bom dia|boa tarde|boa noite)(?:\s*,\s*[A-Za-zÀ-ÿ]+)?[!.,:\s]+/i, "")
      .trim();
    if (s.length > 0) {
      s = s.charAt(0).toUpperCase() + s.slice(1);
    }
    return s || String(txt || "").trim();
  };

  try {
    const startIdx = raw.indexOf("{");
    const endIdx = raw.lastIndexOf("}");
    const jsonTxt = startIdx >= 0 && endIdx > startIdx ? raw.slice(startIdx, endIdx + 1) : raw;
    const parsed = JSON.parse(jsonTxt);
    return {
      podeResponder: Boolean(parsed?.pode_responder_sozinho && String(parsed?.resposta || "").trim()),
      categoria: parsed?.categoria === "informativa_simples" ? "informativa_simples" : "pastoral_ou_pessoal",
      resposta: limparSaudacaoRepetida(parsed?.resposta).slice(0, 1200),
      mensagemEspera: limparSaudacaoRepetida(parsed?.mensagem_acolhida_espera).slice(0, 500),
      resumoEster: String(parsed?.resumo_para_ester || "").trim().slice(0, 300)
    };
  } catch {
    return null;
  }
}

async function limparMensagensAntigasInboxSeNecessario() {
  if (!supabase) return;
  const agora = Date.now();
  if (agora - ultimaLimpezaInboxTs < 6 * 60 * 60 * 1000) return;
  ultimaLimpezaInboxTs = agora;
  try {
    const limite90Dias = new Date(agora - 90 * 24 * 60 * 60 * 1000).toISOString();
    await supabase.from(INBOX_TABLE).delete().lt("recebida_em", limite90Dias);
  } catch {
    // falha silenciosa (ex.: tabela ainda não criada no SQL Editor)
  }
}

async function salvarMensagemRecebidaInbox({
  msg,
  remoteJid,
  ehGrupo,
  phone,
  pessoa,
  tipo,
  texto
}) {
  if (!supabase || !msg?.key?.id) return false;
  try {
    let grupoNome = null;
    if (ehGrupo && sock) {
      const cachedGrp = (groupsCache.items || []).find((g) => g.id === remoteJid);
      if (cachedGrp?.name) {
        grupoNome = cachedGrp.name;
      } else {
        try {
          const meta = await sock.groupMetadata(remoteJid);
          grupoNome = meta?.subject || null;
        } catch {
          grupoNome = null;
        }
      }
    }

    const tsSec = Number(msg?.messageTimestamp || 0);
    const recebidaEm = tsSec > 1000000000 ? new Date(tsSec * 1000).toISOString() : new Date().toISOString();
    const nomeContato = String(msg?.pushName || pessoa?.nome || "").trim() || null;

    // Se já existir por conta de um evento anterior sem texto (ex: retry de criptografia), preenche texto/tipo
    const { data: existente } = await supabase
      .from(INBOX_TABLE)
      .select("id, tipo, texto")
      .eq("message_id", String(msg.key.id))
      .maybeSingle();

    if (existente) {
      if ((!existente.texto || existente.tipo === "outro") && (texto || (tipo && tipo !== "outro"))) {
        await supabase
          .from(INBOX_TABLE)
          .update({
            tipo: tipo || "texto",
            texto: texto || null,
            ...(nomeContato ? { nome_contato: nomeContato } : {}),
            ...(pessoa?.id ? { pessoa_id: pessoa.id } : {})
          })
          .eq("id", existente.id);
      }
      return true;
    }

    const { error } = await supabase
      .from(INBOX_TABLE)
      .insert([
        {
          message_id: String(msg.key.id),
          telefone: String(phone || remoteJid.split("@")[0] || "").replace(/\D/g, "") || remoteJid,
          nome_contato: nomeContato,
          pessoa_id: pessoa?.id || null,
          grupo_jid: ehGrupo ? remoteJid : null,
          grupo_nome: grupoNome,
          tipo: tipo || "texto",
          texto: texto || null,
          midia_url: null,
          recebida_em: recebidaEm,
          lida_pela_ester: false,
          respondida: false
        }
      ]);

    if (!error) {
      limparMensagensAntigasInboxSeNecessario();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function atualizarMensagemInboxPorMessageId(messageId, patch = {}) {
  if (!supabase || !messageId) return;
  try {
    await supabase.from(INBOX_TABLE).update(patch).eq("message_id", String(messageId));
  } catch {
    // falha silenciosa caso a tabela ainda não exista
  }
}

async function processarMensagemRecebidaBot(msg) {
  if (!supabase || !sock || connectionStatus !== "connected") return;
  const key = msg?.key;
  if (!key) return;

  const remoteJid = String(key.remoteJid || "");
  if (!remoteJid || remoteJid === "status@broadcast" || remoteJid.endsWith("@newsletter")) {
    return;
  }

  // Se foi enviada manualmente pelo celular oficial (fromMe=true, recente e NÃO disparada pelo nosso bot/API),
  // pausa a IA livre nesta conversa por 30 min para não atropelar atendimento humano.
  if (key.fromMe) {
    const tsMs = Number(msg?.messageTimestamp || 0) * 1000;
    const ehRecente = !tsMs || (Date.now() - tsMs) < 120000;
    const conteudoFromMe = extrairConteudoMensagemRecebida(msg);
    if (key.id && !recentSentMessages.has(key.id) && ehRecente && !conteudoFromMe.ignorar) {
      pausaHumanoPorJid.set(remoteJid, Date.now() + 30 * 60 * 1000);
    }
    return;
  }

  // Extrai conteúdo antes de marcar como processado: se for stub vazio/pré-chave sem mensagem real, aguarda o próximo evento decriptado
  const conteudo = extrairConteudoMensagemRecebida(msg);
  if (conteudo.ignorar) {
    return;
  }

  if (key.id && processedIncomingMsgIds.has(key.id)) return;
  if (key.id) {
    processedIncomingMsgIds.add(key.id);
    if (processedIncomingMsgIds.size > 500) {
      const firstId = processedIncomingMsgIds.values().next().value;
      if (firstId) processedIncomingMsgIds.delete(firstId);
    }
  }

  registrarEnvelopeRecebidoCache(msg);

  const ehGrupo = remoteJid.endsWith("@g.us");
  const cfg = await obterConfigRemotaCached();
  let textoOriginal = conteudo.texto || "";

  const phone = await resolverTelefoneRemetenteIncoming(msg);
  const pessoa = !ehGrupo ? await buscarPessoaPorTelefoneSupabase(phone) : null;

  // Transcrição opcional de áudio em RAM via Gemini (0 bytes no Storage)
  if (
    conteudo.tipo === "audio" &&
    !textoOriginal &&
    !ehGrupo &&
    cfg?.botTranscreverAudioGemini !== false &&
    Number(conteudo.audioSeconds || 0) <= 180
  ) {
    const transcrito = await transcreverAudioRecebidoGemini(msg, conteudo.audioMime);
    if (transcrito) textoOriginal = transcrito;
  }

  // Salva na caixa de entrada do Supabase para a Ester ler via API (privado sempre ativo; grupos apenas se habilitado)
  const deveSalvarInbox =
    cfg?.salvarCaixaEntradaWhatsapp !== false &&
    (!ehGrupo || Boolean(cfg?.salvarMensagensGrupos));

  let salvoNoInbox = false;
  if (deveSalvarInbox) {
    salvoNoInbox = await salvarMensagemRecebidaInbox({
      msg,
      remoteJid,
      ehGrupo,
      phone,
      pessoa,
      tipo: conteudo.tipo,
      texto: textoOriginal
    });
  }

  if (ehGrupo) return;

  const agora = Date.now();
  const responder = async (texto, opcoes = {}) => {
    incomingRateLimit.set(remoteJid, Date.now());
    const sent = await sock.sendMessage(
      remoteJid,
      { text: texto },
      opcoes.quoted ? { quoted: opcoes.quoted } : undefined
    );
    registrarMensagemEnviadaCache(sent);
    registrarEventoEntrega({ tipo: "bot_reply", jid: remoteJid, messageId: sent?.key?.id || null });

    if (salvoNoInbox && key.id) {
      await atualizarMensagemInboxPorMessageId(key.id, {
        lida_pela_ester: opcoes.marcarLidaEster !== undefined ? Boolean(opcoes.marcarLidaEster) : true,
        respondida: true,
        respondida_por: opcoes.respondidaPor || "bot_comando",
        ia_categoria: opcoes.categoria || "comando_bot",
        ...(opcoes.resumoEster ? { ia_sugestao_resposta: opcoes.resumoEster } : {}),
        resposta_texto: String(texto).slice(0, 2000),
        respondida_em: new Date().toISOString()
      });
    }
  };

  const ultimoEnvio = incomingRateLimit.get(remoteJid) || 0;
  const emCooldown = agora - ultimoEnvio < 2500;
  const norm = textoOriginal
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const menuExpira = incomingMenuState.get(remoteJid) || 0;
  const menuRecente = agora < menuExpira;

  // Camada 1: Comandos estruturados do Bot (se ativo)
  if (cfg?.botRecepcaoAtivo && !emCooldown && norm) {

  // 1. Menu principal
  if (/^(menu|#menu|ajuda|oi mib|comandos|opcoes)$/.test(norm)) {
    incomingMenuState.set(remoteJid, agora + 5 * 60 * 1000);
    await responder(
      "*MIB Church — Autoatendimento*\n\n" +
      "Digite uma das opções abaixo:\n" +
      "*1.*  *HORÁRIOS* — Dias e horários dos cultos\n" +
      "*2.*  *ENDEREÇO* — Endereço e localização no mapa\n" +
      "*3.*  *CÉLULAS* — Células ativas e horários\n" +
      "*4.*  *ORAR <seu pedido>* — Enviar pedido de oração\n" +
      "*5.*  *PRESENÇA <código>* — Confirmar presença no culto\n\n" +
      "_Membros escalados também podem digitar *MINHAS ESCALAS*, *CONFIRMO* ou *RECUSO <motivo>*._"
    );
    return;
  }

  // 2. Horários dos cultos
  if (norm === "horarios" || norm === "horario" || norm === "cultos" || (menuRecente && norm === "1")) {
    const { data: igr } = await supabase
      .from("dados_igreja")
      .select("nome_igreja, endereco, numero, bairro, cidade")
      .eq("id", 1)
      .maybeSingle();
    const horarios = String(cfg.botHorarioCultos || "").trim() || "Consulte nossa programação semanal com a secretaria.";
    const nomeIgr = igr?.nome_igreja || "MIB Church";
    const endTexto = [igr?.endereco, igr?.numero, igr?.bairro, igr?.cidade].filter(Boolean).join(", ");
    await responder(
      `*${nomeIgr} — Horários de Culto*\n\n${horarios}` + (endTexto ? `\n\nLocal: ${endTexto}` : "")
    );
    return;
  }

  // 3. Endereço e Localização no Mapa
  if (norm === "endereco" || norm === "localizacao" || norm === "onde fica" || (menuRecente && norm === "2")) {
    const { data: igr } = await supabase
      .from("dados_igreja")
      .select("nome_igreja, endereco, numero, bairro, cidade, estado")
      .eq("id", 1)
      .maybeSingle();
    const nomeIgr = igr?.nome_igreja || "MIB Church";
    const endTexto = [igr?.endereco, igr?.numero, igr?.bairro, igr?.cidade, igr?.estado].filter(Boolean).join(", ");
    const lat = Number(cfg.botLatitude);
    const lng = Number(cfg.botLongitude);
    const temCoord = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);

    await responder(`*${nomeIgr} — Endereço*\n\n${endTexto || "Endereço disponível na secretaria da igreja."}`);
    if (temCoord) {
      const sentLoc = await sock.sendMessage(remoteJid, {
        location: { degreesLatitude: lat, degreesLongitude: lng, name: nomeIgr, address: endTexto }
      });
      registrarMensagemEnviadaCache(sentLoc);
    }
    return;
  }

  // 4. Células (somente nome, perfil, dia, horário e bairro — sem telefones privados)
  if (norm === "celulas" || norm === "celula" || (menuRecente && norm === "3")) {
    const { data: celulas } = await supabase
      .from("celulas")
      .select("nome, dia_semana, horario, bairro, genero, faixa_etaria, status, excluida")
      .order("nome", { ascending: true })
      .limit(30);

    const celulasAtivas = (celulas || []).filter(
      (c) => !c?.excluida && !["inativa", "excluida", "encerrada"].includes(String(c?.status || "ativa").toLowerCase())
    );

    if (celulasAtivas.length === 0) {
      await responder("No momento não há células listadas. Fale com nossa equipe para mais informações.");
      return;
    }

    const normalizarFaixa = (f) => {
      const s = String(f || "").trim();
      if (!s) return "";
      if (/^criancas$/i.test(s)) return "Crianças";
      return s;
    };

    const linhas = celulasAtivas.map((c) => {
      const dia = String(c.dia_semana || "").trim();
      const hora = formatarHorarioCelula(c.horario);
      const bairro = String(c.bairro || "").trim();
      const genero = String(c.genero || "").trim();
      const faixa = normalizarFaixa(c.faixa_etaria);

      const quando = dia && hora ? `${dia} às ${hora}` : (dia || (hora ? `às ${hora}` : "Horário a confirmar"));
      const subLinhas = [];
      if (faixa) subLinhas.push(` • Faixa etária: ${faixa}`);
      if (quando) subLinhas.push(` • Dia e hora: ${quando}`);
      if (bairro) subLinhas.push(` • Local: ${bairro}`);

      return `*${c.nome}*${genero ? ` (${genero})` : ""}\n${subLinhas.join("\n")}`;
    });
    await responder(`*Células MIB Church*\n\n${linhas.join("\n\n")}\n\n_Venha participar de uma célula perto de você!_`);
    return;
  }

  // 5. Pedidos de Oração
  if (cfg.botPedidosOracao !== false && (/^(orar|oracao|#orar)\b/.test(norm) || (menuRecente && norm === "4"))) {
    const textoPedido = textoOriginal.replace(/^(orar|oração|oracao|#orar|4)[:\s-]*/i, "").trim();
    if (!textoPedido || textoPedido.length < 4) {
      await responder("Para registrar seu pedido de oração, envie:\n*ORAR* seguido do seu pedido.\n\nExemplo: _ORAR pela saúde da minha família_");
      return;
    }
    const phone = await resolverTelefoneRemetenteIncoming(msg);
    const pessoa = await buscarPessoaPorTelefoneSupabase(phone);
    const nomePush = String(msg?.pushName || "").trim();
    const prefixo = pessoa ? "" : `[WhatsApp${nomePush ? ` - ${nomePush}` : ""}] `;

    const { error } = await supabase.from("pedidos_oracao").insert([
      {
        pessoa_id: pessoa?.id || null,
        pedido: `${prefixo}${textoPedido}`.slice(0, 1000),
        urgente: /\burgente\b/i.test(textoOriginal)
      }
    ]);
    if (error) {
      await responder("Não foi possível registrar seu pedido agora. Tente novamente em instantes.");
      return;
    }
    await responder(
      `Shalom${pessoa?.nome ? `, ${pessoa.nome.split(" ")[0]}` : ""}! Seu pedido de oração foi recebido e já está com nossa equipe pastoral. Estamos orando com você!`
    );
    return;
  }

  // 5B. Confirmar Presença no Culto por WhatsApp (PRESENÇA <CODIGO> [FAMILIA])
  const presencaCtx = incomingPresencaState.get(remoteJid);
  if (
    cfg.botPresencaCulto !== false &&
    presencaCtx &&
    agora < presencaCtx.expiresAt &&
    /^(familia|todos|sim|marcar familia)$/.test(norm) &&
    Array.isArray(presencaCtx.familia) &&
    presencaCtx.familia.length > 0
  ) {
    incomingPresencaState.delete(remoteJid);
    const linhasFam = presencaCtx.familia.map((f) => ({
      culto_sessao_id: presencaCtx.sessaoId,
      pessoa_id: f.id,
      origem: "auto_checkin",
      registrado_por_id: presencaCtx.pessoaId,
      registrado_por_nome: `${presencaCtx.pessoaNome} (WhatsApp)`
    }));
    const { error: famErr } = await supabase
      .from("cultos_presencas")
      .upsert(linhasFam, { onConflict: "culto_sessao_id,pessoa_id", ignoreDuplicates: true });

    if (famErr) {
      await responder("Não foi possível registrar a presença dos familiares agora. Tente pelo link oficial no telão.");
      return;
    }
    const nomesFam = presencaCtx.familia.map((f) => `• ${f.nome}`).join("\n");
    await responder(
      `Presença da sua família confirmada no *${presencaCtx.titulo}*!\n\n${nomesFam}\n\nQue Deus abençoe a casa de vocês!`
    );
    return;
  }

  const ehComandoPresenca =
    /^(presenca|checkin|check-in|#presenca)\b/.test(norm) || (menuRecente && norm === "5");

  if (cfg.botPresencaCulto !== false && ehComandoPresenca) {
    const corpoSemPrefixo = textoOriginal
      .replace(/^(#?presen[cç]a|check[-\s]?in|5)\b[:\s-]*/i, "")
      .trim();

    const incluirFamilia = /\b(fam[ií]lia|todos)\b/i.test(corpoSemPrefixo);
    const matchCodigo = corpoSemPrefixo
      .replace(/\b(fam[ií]lia|todos|e|mais|\+)\b/gi, " ")
      .trim()
      .match(/[A-Za-z0-9]{4,16}/);
    const codigoInformado = matchCodigo ? matchCodigo[0].toUpperCase() : "";

    if (!codigoInformado) {
      await responder(
        "Para confirmar sua presença no culto, envie *PRESENÇA* seguido do código exibido no telão ou na recepção.\n\n" +
        "Exemplo: *PRESENÇA MIB123ABC*\n" +
        "_Se sua família também estiver no culto, adicione *FAMÍLIA*:_ *PRESENÇA MIB123ABC FAMÍLIA*"
      );
      return;
    }

    const phone = await resolverTelefoneRemetenteIncoming(msg);
    const pessoa = await buscarPessoaPorTelefoneSupabase(phone);
    if (!pessoa) {
      await responder(
        "Não encontramos seu número vinculado ao cadastro de membros. Procure a equipe da Recepção/Introdução para registrar sua presença e atualizar seu WhatsApp."
      );
      return;
    }

    const { data: sessao, error: errSessao } = await supabase
      .from("cultos_sessoes")
      .select("id, data_culto, titulo, horario, codigo_checkin, checkin_aberto")
      .ilike("codigo_checkin", codigoInformado)
      .limit(1)
      .maybeSingle();

    if (errSessao || !sessao) {
      await responder(`Código *${codigoInformado}* não encontrado. Confira o código exibido no telão ou na recepção.`);
      return;
    }

    if (!sessao.checkin_aberto) {
      await responder(`O auto check-in para *${sessao.titulo}* já foi encerrado.`);
      return;
    }

    const ontem = getHojeBrasiliaISO(-1);
    const amanha = getHojeBrasiliaISO(1);
    if (sessao.data_culto < ontem || sessao.data_culto > amanha) {
      await responder(`O código *${codigoInformado}* pertence a outra data e está fora da janela de check-in de hoje.`);
      return;
    }

    const familia = await buscarFamiliaresParaBotWhatsApp(pessoa);
    const registros = [
      {
        culto_sessao_id: sessao.id,
        pessoa_id: pessoa.id,
        origem: "auto_checkin",
        registrado_por_id: pessoa.id,
        registrado_por_nome: `${pessoa.nome} (WhatsApp)`
      }
    ];

    if (incluirFamilia && familia.length > 0) {
      for (const fam of familia) {
        registros.push({
          culto_sessao_id: sessao.id,
          pessoa_id: fam.id,
          origem: "auto_checkin",
          registrado_por_id: pessoa.id,
          registrado_por_nome: `${pessoa.nome} (WhatsApp)`
        });
      }
    }

    const { error: insErr } = await supabase
      .from("cultos_presencas")
      .upsert(registros, { onConflict: "culto_sessao_id,pessoa_id", ignoreDuplicates: true });

    if (insErr) {
      await responder("Não foi possível registrar sua presença agora. Tente pelo QR Code no telão.");
      return;
    }

    const primeiroNome = pessoa.nome.split(" ")[0];
    if (incluirFamilia && familia.length > 0) {
      incomingPresencaState.delete(remoteJid);
      const listaNomes = [`• ${pessoa.nome}`, ...familia.map((f) => `• ${f.nome}`)].join("\n");
      await responder(
        `Presença confirmada com sucesso no *${sessao.titulo}*!\n\n${listaNomes}\n\nQue Deus abençoe você e sua família neste culto!`
      );
      return;
    }

    let msgExtraFamilia = "";
    if (familia.length > 0) {
      incomingPresencaState.set(remoteJid, {
        sessaoId: sessao.id,
        codigo: sessao.codigo_checkin,
        titulo: sessao.titulo,
        pessoaId: pessoa.id,
        pessoaNome: pessoa.nome,
        familia,
        expiresAt: agora + 5 * 60 * 1000
      });
      const nomesSugestao = familia.map((f) => f.nome.split(" ")[0]).join(", ");
      msgExtraFamilia = `\n\n_Se *${nomesSugestao}* também estiverem no culto com você, responda *FAMÍLIA* em até 5 minutos para confirmar todos!_`;
    }

    await responder(
      `Shalom, *${primeiroNome}*! Sua presença foi confirmada no *${sessao.titulo}* (${sessao.data_culto.split("-").reverse().join("/")}).${msgExtraFamilia}`
    );
    return;
  }

  // 6. Confirmação / Recusa de Escalas por WhatsApp (somente o próprio voluntário pelo telefone cadastrado)
  const ehComandoEscala =
    /^(minhas escalas|escalas|confirmo|confirmar|sim)$/.test(norm) ||
    /^(recuso|recusar|nao posso|não posso|falta)\b/.test(norm);

  if (cfg.botConfirmarEscala !== false && ehComandoEscala) {
    const phone = await resolverTelefoneRemetenteIncoming(msg);
    const pessoa = await buscarPessoaPorTelefoneSupabase(phone);
    if (!pessoa) {
      await responder("Seu número não está vinculado a nenhum cadastro de voluntário. Procure o líder do seu ministério para atualizar seu telefone.");
      return;
    }

    const hoje = getHojeBrasiliaISO();
    const { data: escalas, error } = await supabase
      .from("escalas")
      .select("id, status, ministerios(nome), ministerio_funcoes(nome), eventos_ministeriais!inner(titulo, data_evento)")
      .eq("pessoa_id", pessoa.id)
      .gte("eventos_ministeriais.data_evento", hoje)
      .order("created_at", { ascending: true })
      .limit(15);

    if (error) {
      await responder("Erro ao consultar suas escalas. Tente novamente pelo link oficial.");
      return;
    }

    const escalasOrdenadas = [...(escalas || [])].sort((a, b) => {
      const tsA = formatarDataHoraEventoBrasilia(a?.eventos_ministeriais?.data_evento).ts;
      const tsB = formatarDataHoraEventoBrasilia(b?.eventos_ministeriais?.data_evento).ts;
      return tsA - tsB;
    });

    const pendentes = escalasOrdenadas.filter((e) => e.status === "pendente");

    if (/^(minhas escalas|escalas)$/.test(norm)) {
      if (escalasOrdenadas.length === 0) {
        await responder(`${pessoa.nome.split(" ")[0]}, você não possui escalas futuras cadastradas no momento.`);
        return;
      }
      const listaTxt = escalasOrdenadas.map((e, idx) => {
        const dtFmt = formatarDataHoraEventoBrasilia(e.eventos_ministeriais?.data_evento).label;
        const stFmt = formatarStatusEscalaBot(e.status);
        const minNome = e.ministerios?.nome || "";
        const funcNome = e.ministerio_funcoes?.nome || "Voluntário";
        return (
          `*${idx + 1}. ${dtFmt}* (${stFmt})\n` +
          ` • Culto: ${e.eventos_ministeriais?.titulo || "Culto"}\n` +
          ` • Ministério: ${minNome ? `${minNome} — ${funcNome}` : funcNome}`
        );
      });
      await responder(
        `*Próximas escalas de ${pessoa.nome.split(" ")[0]}:*\n\n${listaTxt.join("\n\n")}` +
        (pendentes.length > 0 ? "\n\nPara confirmar todas as pendentes, responda *CONFIRMO*." : "")
      );
      return;
    }

    if (pendentes.length === 0) {
      await responder(`${pessoa.nome.split(" ")[0]}, você não possui escalas pendentes para responder no momento.`);
      return;
    }

    const idsPendentes = pendentes.map((p) => p.id);
    if (/^(confirmo|confirmar|sim)$/.test(norm)) {
      const { error: upErr } = await supabase
        .from("escalas")
        .update({ status: "confirmado", pedido_substituicao: false })
        .in("id", idsPendentes)
        .eq("pessoa_id", pessoa.id);

      if (upErr) {
        await responder("Não foi possível confirmar suas escalas agora. Use o link oficial enviado anteriormente.");
        return;
      }
      const resumo = pendentes
        .map((e) => {
          const dtFmt = formatarDataHoraEventoBrasilia(e.eventos_ministeriais?.data_evento).label;
          return `• *${dtFmt}* — ${e.eventos_ministeriais?.titulo || "Culto"} (${e.ministerios?.nome || ""})`;
        })
        .join("\n");
      await responder(`Presença confirmada com sucesso, *${pessoa.nome.split(" ")[0]}*!\n\n${resumo}\n\nQue Deus abençoe seu ministério!`);
      return;
    }

    const motivo = textoOriginal.replace(/^(recuso|recusar|não posso|nao posso|falta)[:\s-]*/i, "").trim() || "Ausência informada via WhatsApp";
    const { error: recErr } = await supabase
      .from("escalas")
      .update({ status: "recusado", justificativa: motivo.slice(0, 300), pedido_substituicao: true })
      .in("id", idsPendentes)
      .eq("pessoa_id", pessoa.id);

    if (recErr) {
      await responder("Não foi possível registrar sua justificativa agora. Use o link oficial enviado anteriormente.");
      return;
    }
    await responder(
      `Aviso registrado, *${pessoa.nome.split(" ")[0]}*. Suas ${pendentes.length} escala(s) pendente(s) foram marcadas como recusadas e a liderança será notificada para substituição.`
    );
    return;
  }
  } // fim da Camada 1 (cfg?.botRecepcaoAtivo)

  // Camada 2: Gemini em tempo real com memória de conversa e escalas próprias do membro;
  // assuntos pastorais/sensíveis ficam com respondida=false para a Ester pedir aprovação do pastor.
  const pausaAte = pausaHumanoPorJid.get(remoteJid) || 0;
  if (
    cfg?.botIaGeminiHibrido === true &&
    !emCooldown &&
    agora >= pausaAte &&
    textoOriginal.length >= 2
  ) {
    const analise = await classificarEResponderComGemini({
      texto: textoOriginal,
      nomeContato: msg?.pushName || "",
      pessoa,
      phone: phone || remoteJid.split("@")[0] || "",
      messageId: key.id || "",
      cfg
    });

    if (analise) {
      if (analise.podeResponder && analise.resposta) {
        await responder(analise.resposta, {
          quoted: msg,
          marcarLidaEster: false,
          respondidaPor: "gemini_auto",
          categoria: analise.categoria,
          resumoEster: analise.resumoEster
        });
      } else {
        const avisoExpira = avisoEncaminhamentoPorJid.get(remoteJid) || 0;
        const deveEnviarAcolhida = analise.mensagemEspera && agora >= avisoExpira;
        if (deveEnviarAcolhida) {
          avisoEncaminhamentoPorJid.set(remoteJid, agora + 30 * 60 * 1000);
          incomingRateLimit.set(remoteJid, Date.now());
          const sentEspera = await sock.sendMessage(remoteJid, { text: analise.mensagemEspera }, { quoted: msg });
          registrarMensagemEnviadaCache(sentEspera);
        }
        if (salvoNoInbox && key.id) {
          await atualizarMensagemInboxPorMessageId(key.id, {
            ia_categoria: analise.categoria || "pastoral_ou_pessoal",
            ia_sugestao_resposta: analise.resumoEster || null,
            ...(deveEnviarAcolhida ? { resposta_texto: analise.mensagemEspera } : {})
          });
        }
      }
    }
  }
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
          text: cmd.text,
          responderA: cmd.responderA || null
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
          ptt: cmd.ptt,
          responderA: cmd.responderA || null
        });
      } else if (cmd.action === "send-location") {
        resultData = await sendLocationToPhone({
          phone: cmd.phone,
          latitude: cmd.latitude,
          longitude: cmd.longitude,
          name: cmd.name,
          address: cmd.address
        });
      } else if (cmd.action === "send-poll") {
        resultData = await sendPollToPhone({
          phone: cmd.phone,
          question: cmd.question,
          options: cmd.options,
          multiple: cmd.multiple
        });
      } else if (cmd.action === "list-groups") {
        const groups = await listWhatsAppGroups(Boolean(cmd.forceRefresh));
        resultData = { groups };
      } else if (cmd.action === "send-batch") {
        resultData = await sendBatchMessagesSafely({
          items: cmd.items,
          delayMs: cmd.delayMs
        });
      } else if (cmd.action === "logout") {
        if (sock) await sock.logout().catch(() => { });
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        await clearAuthSessionInSupabase();
        connectionStatus = "disconnected";
        connectedUser = null;
        currentQrDataUrl = "";
        lastDisconnectCode = null;
        lastDisconnectMessage = "";
        consecutiveDisconnects = 0;
        isReconnecting = false;
        setTimeout(() => startWhatsApp(true), 800);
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
      lastDisconnectCode,
      lastDisconnectMessage,
      consecutiveDisconnects,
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
    } catch (_) { }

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

    sock.ev.on("messages.update", async (updates) => {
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
        } else if (u?.key && !u.key.fromMe && u?.update?.message) {
          try {
            await processarMensagemRecebidaBot({
              key: u.key,
              message: u.update.message,
              pushName: u.pushName || u.update?.pushName
            });
          } catch (errUp) {
            console.warn("[WhatsApp MIB Bot] Erro ao processar atualização de mensagem:", errUp?.message || errUp);
          }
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

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify" || !Array.isArray(messages)) return;
      for (const m of messages) {
        try {
          await processarMensagemRecebidaBot(m);
        } catch (errBot) {
          console.warn("[WhatsApp MIB Bot] Erro ao processar mensagem recebida:", errBot?.message || errBot);
        }
      }
    });

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        connectionStatus = "qr";
        connectedUser = null;
        lastDisconnectCode = null;
        lastDisconnectMessage = "";
        consecutiveDisconnects = 0;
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
        lastDisconnectCode = null;
        lastDisconnectMessage = "";
        consecutiveDisconnects = 0;
        connectedUser = {
          id: sock.user?.id?.split(":")[0] || sock.user?.id || "",
          name: sock.user?.name || "WhatsApp MIB Church"
        };
        console.log(`[WhatsApp MIB] Conectado com sucesso como: ${connectedUser.name} (${connectedUser.id})`);
        syncBridgeStatusToSupabase();
        scheduleAuthSessionBackupToSupabase();
      }

      if (connection === "close") {
        const statusCode = lastDisconnect?.error?.output?.statusCode ?? null;
        const errMsg = String(lastDisconnect?.error?.message || lastDisconnect?.error || "");
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        lastDisconnectCode = statusCode;
        lastDisconnectMessage = errMsg.slice(0, 220);
        consecutiveDisconnects += 1;
        console.log(
          `[WhatsApp MIB] Conexão fechada (#${consecutiveDisconnects}). Status:`,
          statusCode,
          "Reconectar:",
          shouldReconnect,
          errMsg ? `Motivo: ${errMsg}` : ""
        );

        connectionStatus = "disconnected";
        connectedUser = null;
        currentQrDataUrl = "";
        syncBridgeStatusToSupabase();

        if (!shouldReconnect) {
          try {
            fs.rmSync(AUTH_DIR, { recursive: true, force: true });
          } catch (_) { }
          await clearAuthSessionInSupabase();
        }

        const delayReconnectMs = Math.min(15000, 2500 * Math.min(consecutiveDisconnects, 6));
        setTimeout(() => {
          isReconnecting = false;
          startWhatsApp();
        }, delayReconnectMs);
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
        lastDisconnectCode,
        lastDisconnectMessage,
        consecutiveDisconnects,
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
        await sock.logout().catch(() => { });
      }
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      await clearAuthSessionInSupabase();
      connectionStatus = "disconnected";
      connectedUser = null;
      currentQrDataUrl = "";
      lastDisconnectCode = null;
      lastDisconnectMessage = "";
      consecutiveDisconnects = 0;
      isReconnecting = false;
      setTimeout(() => startWhatsApp(true), 800);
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

  if (req.method === "GET" && url.pathname === "/groups") {
    try {
      const force = url.searchParams.get("refresh") === "true";
      const groups = await listWhatsAppGroups(force);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, groups }));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message || "Falha ao listar grupos" }));
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/send-location") {
    try {
      const payload = await readJsonBody(req);
      const result = await sendLocationToPhone(payload);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      console.error("[WhatsApp MIB] Erro ao enviar localização:", err);
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message || "Falha ao enviar localização" }));
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/send-poll") {
    try {
      const payload = await readJsonBody(req);
      const result = await sendPollToPhone(payload);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      console.error("[WhatsApp MIB] Erro ao enviar enquete:", err);
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.message || "Falha ao enviar enquete" }));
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
          ${connectionStatus === "connected"
        ? `<div class="status ok">✅ Conectado (${connectedUser?.id || ""})</div><p style="font-size:0.9rem;color:#cbd5e1;">Pronto para enviar recibos em PDF e mensagens automaticamente!</p>`
        : currentQrDataUrl
          ? `<div class="status wait">📱 Escaneie o QR Code no WhatsApp</div><br><img src="${currentQrDataUrl}" width="240" height="240" alt="QR Code">`
          : connectionStatus === "disconnected"
            ? `<div class="status wait">⚠️ WhatsApp Desconectado (Servidor Online)</div><p style="font-size:0.85rem;color:#cbd5e1;">Código: ${lastDisconnectCode ?? "N/A"}${lastDisconnectMessage ? `<br>${lastDisconnectMessage}` : ""}</p>`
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
    } catch (_) { }

    // Fallback leve a cada 20s (consulta apenas id quando há comando pendente)
    setInterval(pollSupabaseBridgeCommands, 20000);
    // Heartbeat de status a cada 5 minutos (mudanças de estado já sincronizam na hora)
    setInterval(syncBridgeStatusToSupabase, 5 * 60 * 1000);
  }
  if (RENDER_URL) {
    setInterval(() => {
      fetch(`${RENDER_URL}/status`).catch(() => { });
    }, 10 * 60 * 1000);
  }
});
