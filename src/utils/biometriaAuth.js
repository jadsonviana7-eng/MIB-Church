// ============================================================================
// Login Biométrico (Impressão Digital / Face ID / Windows Hello)
// Usa WebAuthn Platform Authenticator + Cofre criptografado AES-GCM em IndexedDB
// ============================================================================

const DB_NAME = 'mib_church_biometria_db';
const DB_VERSION = 1;
const STORE_NAME = 'vault';
const RECORD_KEY = 'credencial_principal';
const META_STORAGE_KEY = 'mibChurchBiometriaMeta';

function bufferToBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function abrirBanco() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB indisponível neste navegador.'));
    }
    let finalizado = false;
    const timer = setTimeout(() => {
      if (!finalizado) {
        finalizado = true;
        reject(new Error('Tempo esgotado ao acessar o cofre biométrico do dispositivo.'));
      }
    }, 5000);

    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      if (finalizado) {
        req.result.close();
        return;
      }
      finalizado = true;
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      reject(req.error || new Error('Erro ao abrir cofre biométrico.'));
    };
    req.onblocked = () => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      reject(new Error('Cofre biométrico ocupado em outra aba. Feche outras abas e tente novamente.'));
    };
  });
}

async function salvarNoCofre(registro) {
  const db = await abrirBanco();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(registro, RECORD_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Erro ao salvar credencial biométrica.'));
    };
  });
}

async function lerDoCofre() {
  const db = await abrirBanco();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
    req.onsuccess = () => {
      db.close();
      resolve(req.result || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Erro ao ler credencial biométrica.'));
    };
  });
}

async function limparCofre() {
  try {
    const db = await abrirBanco();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(RECORD_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignora erro ao limpar
  }
}

/**
 * Verifica se o dispositivo e navegador suportam biometria nativa (impressão digital, Face ID, Windows Hello).
 */
export async function suportaBiometria() {
  try {
    if (typeof window === 'undefined') return false;
    if (!window.isSecureContext) return false;
    if (!window.PublicKeyCredential || !navigator.credentials) return false;
    if (!window.crypto?.subtle || !window.indexedDB) return false;
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return false;
    }
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/**
 * Retorna metadados públicos (nome e e-mail) da biometria cadastrada neste dispositivo.
 */
export function obterMetaBiometria() {
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.email) return parsed;
    return null;
  } catch {
    return null;
  }
}

/**
 * Remove completamente a biometria cadastrada neste dispositivo.
 */
export async function removerBiometria() {
  try {
    localStorage.removeItem(META_STORAGE_KEY);
  } catch {
    // ignore
  }
  await limparCofre();
}

/**
 * Cadastra a impressão digital do dispositivo via WebAuthn e guarda as credenciais criptografadas (AES-GCM).
 */
export async function cadastrarBiometria({ email, password, nome = '' }) {
  const disponivel = await suportaBiometria();
  if (!disponivel) {
    throw new Error('Este dispositivo ou navegador não suporta login por impressão digital.');
  }

  const emailLimpo = String(email || '').trim().toLowerCase();
  if (!emailLimpo || !password) {
    throw new Error('Informe e-mail e senha para ativar a biometria.');
  }

  const encoder = new TextEncoder();

  // Se já existe uma credencial WebAuthn válida salva para este e-mail, apenas atualiza a senha criptografada (instantâneo, sem travar no Android)
  let credentialIdB64 = '';
  try {
    const existente = await lerDoCofre();
    if (existente?.credentialIdB64 && existente?.email === emailLimpo) {
      credentialIdB64 = existente.credentialIdB64;
    }
  } catch {
    // segue para criar nova credencial
  }

  if (!credentialIdB64) {
    const challenge = window.crypto.getRandomValues(new Uint8Array(32));
    const userIdHash = await window.crypto.subtle.digest('SHA-256', encoder.encode(emailLimpo));
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const abortTimer = controller ? setTimeout(() => controller.abort(), 25000) : null;

    let credential;
    try {
      credential = await navigator.credentials.create({
        signal: controller?.signal,
        publicKey: {
          challenge,
          rp: {
            name: 'MIB Church',
            id: window.location.hostname
          },
          user: {
            id: new Uint8Array(userIdHash).slice(0, 32),
            name: emailLimpo,
            displayName: String(nome || emailLimpo).trim()
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },   // ES256 (Android, iOS, Windows Hello)
            { alg: -257, type: 'public-key' }  // RS256 (fallback)
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred'
          },
          timeout: 25000,
          attestation: 'none'
        }
      });
    } finally {
      if (abortTimer) clearTimeout(abortTimer);
    }

    if (!credential || !credential.rawId) {
      throw new Error('Não foi possível registrar a impressão digital.');
    }
    credentialIdB64 = bufferToBase64Url(credential.rawId);
  }

  // Gera chave AES-GCM 256-bit não-exportável armazenada apenas no IndexedDB do dispositivo
  const cryptoKey = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = encoder.encode(JSON.stringify({ email: emailLimpo, password }));
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    plainBytes
  );

  const registro = {
    credentialIdB64,
    email: emailLimpo,
    nome: String(nome || '').trim(),
    ivB64: bufferToBase64Url(iv),
    cipherB64: bufferToBase64Url(cipherBuffer),
    key: cryptoKey,
    criadoEm: new Date().toISOString()
  };

  await salvarNoCofre(registro);

  const meta = {
    email: emailLimpo,
    nome: String(nome || '').trim(),
    credentialIdB64,
    criadoEm: registro.criadoEm
  };
  localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  return meta;
}

/**
 * Pré-carrega o credentialIdB64 (ID público WebAuthn) para disparo instantâneo (0ms) na Tela de Bloqueio.
 */
export async function obterCredentialIdRapido() {
  const meta = obterMetaBiometria();
  if (meta?.credentialIdB64) return meta.credentialIdB64;
  try {
    const reg = await lerDoCofre();
    if (reg?.credentialIdB64) {
      if (meta) {
        localStorage.setItem(META_STORAGE_KEY, JSON.stringify({ ...meta, credentialIdB64: reg.credentialIdB64 }));
      }
      return reg.credentialIdB64;
    }
  } catch {
    // ignore
  }
  return '';
}

/**
 * Dispara o leitor biométrico nativo IMEDIATAMENTE (sem aguardar IndexedDB antes do gesto do usuário).
 * Ideal para desbloqueio instantâneo na TelaBloqueio.
 */
export async function verificarDigitalRapida(credentialIdB64) {
  if (!credentialIdB64 || !navigator.credentials) {
    throw new Error('Nenhuma impressão digital configurada neste dispositivo.');
  }
  const challenge = window.crypto.getRandomValues(new Uint8Array(32));
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const abortTimer = controller ? setTimeout(() => controller.abort(), 30000) : null;

  try {
    const assertion = await navigator.credentials.get({
      signal: controller?.signal,
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            id: base64UrlToBuffer(credentialIdB64),
            type: 'public-key',
            transports: ['internal']
          }
        ],
        userVerification: 'required',
        timeout: 30000
      }
    });
    if (!assertion) throw new Error('Verificação biométrica não concluída.');
    return true;
  } finally {
    if (abortTimer) clearTimeout(abortTimer);
  }
}

/**
 * Descriptografa credenciais do cofre em segundo plano (após digital já validada) caso o token do Supabase tenha expirado.
 */
export async function lerCredenciaisCofreAposDigital() {
  const registro = await lerDoCofre();
  if (!registro?.key || !registro?.cipherB64 || !registro?.ivB64) return null;
  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(base64UrlToBuffer(registro.ivB64)) },
    registro.key,
    base64UrlToBuffer(registro.cipherB64)
  );
  return JSON.parse(new TextDecoder().decode(plainBuffer));
}

/**
 * Solicita a impressão digital ao sistema operacional e descriptografa as credenciais para login automático.
 */
export async function autenticarComBiometria() {
  const disponivel = await suportaBiometria();
  if (!disponivel) {
    throw new Error('Biometria indisponível neste dispositivo.');
  }

  const registro = await lerDoCofre();
  if (!registro || !registro.credentialIdB64 || !registro.key || !registro.cipherB64 || !registro.ivB64) {
    await removerBiometria();
    throw new Error('Nenhuma impressão digital configurada neste dispositivo.');
  }

  const challenge = window.crypto.getRandomValues(new Uint8Array(32));
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const abortTimer = controller ? setTimeout(() => controller.abort(), 30000) : null;

  let assertion;
  try {
    assertion = await navigator.credentials.get({
      signal: controller?.signal,
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            id: base64UrlToBuffer(registro.credentialIdB64),
            type: 'public-key',
            transports: ['internal']
          }
        ],
        userVerification: 'required',
        timeout: 30000
      }
    });
  } finally {
    if (abortTimer) clearTimeout(abortTimer);
  }

  if (!assertion) {
    throw new Error('Verificação biométrica não concluída.');
  }

  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(base64UrlToBuffer(registro.ivB64)) },
    registro.key,
    base64UrlToBuffer(registro.cipherB64)
  );

  const dados = JSON.parse(new TextDecoder().decode(plainBuffer));
  return {
    email: dados.email,
    password: dados.password,
    nome: registro.nome || ''
  };
}

export function traduzirErroBiometria(err) {
  const nome = err?.name || '';
  const msg = String(err?.message || '');
  if (nome === 'NotAllowedError' || msg.toLowerCase().includes('cancel')) {
    return 'Verificação por impressão digital cancelada ou tempo esgotado.';
  }
  if (nome === 'InvalidStateError') {
    return 'Esta impressão digital já está cadastrada neste dispositivo.';
  }
  if (nome === 'SecurityError') {
    return 'A biometria requer conexão segura (HTTPS ou localhost).';
  }
  if (nome === 'NotSupportedError') {
    return 'Seu navegador não suporta login por impressão digital.';
  }
  return msg || 'Não foi possível validar sua impressão digital.';
}
