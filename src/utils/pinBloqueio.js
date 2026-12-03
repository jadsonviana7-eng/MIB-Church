// ============================================================================
// PIN Rápido de Desbloqueio (6 dígitos) — SHA-256 + Salt + Limite de Tentativas
// ============================================================================

const PIN_STORAGE_KEY = 'mibChurchPinBloqueio';
export const PIN_TAMANHO = 6;
export const MAX_TENTATIVAS_PIN = 5;

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function gerarSaltHex() {
  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  return toHex(bytes);
}

async function calcularHashPin(email, pin, salt) {
  const normEmail = String(email || '').trim().toLowerCase();
  const texto = `${salt}:${normEmail}:${String(pin || '').trim()}`;
  const encoded = new TextEncoder().encode(texto);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return toHex(digest);
}

function lerRegistroBruto() {
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.hashHex && parsed.salt && parsed.email ? parsed : null;
  } catch {
    return null;
  }
}

function salvarRegistroBruto(reg) {
  localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(reg));
}

export function obterMetaPin(email = '') {
  const reg = lerRegistroBruto();
  if (!reg) {
    return { configurado: false, bloqueadoPorErros: false, tentativasRestantes: MAX_TENTATIVAS_PIN, email: '' };
  }
  const normEmail = String(email || '').trim().toLowerCase();
  if (normEmail && reg.email !== normEmail) {
    return { configurado: false, bloqueadoPorErros: false, tentativasRestantes: MAX_TENTATIVAS_PIN, email: reg.email };
  }
  const tentativas = Number(reg.tentativas) || 0;
  const bloqueadoPorErros = Boolean(reg.bloqueadoPorErros) || tentativas >= MAX_TENTATIVAS_PIN;
  return {
    configurado: true,
    bloqueadoPorErros,
    tentativasRestantes: Math.max(0, MAX_TENTATIVAS_PIN - tentativas),
    email: reg.email,
    criadoEm: reg.criadoEm
  };
}

export async function cadastrarPinBloqueio(email, pin) {
  const limpo = String(pin || '').replace(/\D/g, '');
  if (limpo.length !== PIN_TAMANHO) {
    throw new Error(`O PIN deve ter exatamente ${PIN_TAMANHO} dígitos numéricos.`);
  }
  const normEmail = String(email || '').trim().toLowerCase();
  if (!normEmail) {
    throw new Error('Não foi possível identificar o e-mail da conta logada.');
  }
  if (!window.crypto?.subtle) {
    throw new Error('Recurso de criptografia indisponível neste navegador.');
  }

  const salt = gerarSaltHex();
  const hashHex = await calcularHashPin(normEmail, limpo, salt);

  salvarRegistroBruto({
    email: normEmail,
    salt,
    hashHex,
    tentativas: 0,
    bloqueadoPorErros: false,
    criadoEm: new Date().toISOString()
  });

  return obterMetaPin(normEmail);
}

export async function verificarPinBloqueio(email, pin) {
  const reg = lerRegistroBruto();
  const normEmail = String(email || '').trim().toLowerCase();
  if (!reg || (normEmail && reg.email !== normEmail)) {
    return { ok: false, bloqueado: false, restantes: 0, erro: 'PIN não configurado para esta conta.' };
  }

  const tentativasAtuais = Number(reg.tentativas) || 0;
  if (reg.bloqueadoPorErros || tentativasAtuais >= MAX_TENTATIVAS_PIN) {
    return {
      ok: false,
      bloqueado: true,
      restantes: 0,
      erro: 'PIN bloqueado após 5 tentativas incorretas. Desbloqueie com sua senha.'
    };
  }

  const limpo = String(pin || '').replace(/\D/g, '');
  const hashTeste = await calcularHashPin(reg.email, limpo, reg.salt);

  if (hashTeste === reg.hashHex) {
    salvarRegistroBruto({ ...reg, tentativas: 0, bloqueadoPorErros: false });
    return { ok: true, bloqueado: false, restantes: MAX_TENTATIVAS_PIN };
  }

  const novasTentativas = tentativasAtuais + 1;
  const bloqueou = novasTentativas >= MAX_TENTATIVAS_PIN;
  const restantes = Math.max(0, MAX_TENTATIVAS_PIN - novasTentativas);

  salvarRegistroBruto({
    ...reg,
    tentativas: novasTentativas,
    bloqueadoPorErros: bloqueou
  });

  return {
    ok: false,
    bloqueado: bloqueou,
    restantes,
    erro: bloqueou
      ? 'PIN bloqueado após 5 tentativas incorretas. Digite sua senha para desbloquear.'
      : `PIN incorreto. Restam ${restantes} ${restantes === 1 ? 'tentativa' : 'tentativas'}.`
  };
}

export function resetarBloqueioPin(email = '') {
  const reg = lerRegistroBruto();
  if (!reg) return;
  const normEmail = String(email || '').trim().toLowerCase();
  if (normEmail && reg.email !== normEmail) return;
  salvarRegistroBruto({ ...reg, tentativas: 0, bloqueadoPorErros: false });
}

export function removerPinBloqueio() {
  try {
    localStorage.removeItem(PIN_STORAGE_KEY);
  } catch {
    // ignore
  }
}
