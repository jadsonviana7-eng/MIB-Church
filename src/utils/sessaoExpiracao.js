// ============================================================================
// Configuração e controle de expiração de sessão por inatividade
// ============================================================================

export const EXPIRACAO_STORAGE_KEY = 'mibChurchTempoExpiracaoMin';
export const ATIVIDADE_STORAGE_KEY = 'mibChurchUltimaAtividade';
export const BLOQUEIO_STORAGE_KEY = 'mibChurchTelaBloqueada';
export const EXPIRACAO_EVENT = 'mib-expiracao-alterada';
export const SESSAO_EXPIRADA_MSG_KEY = 'mibSessaoExpiradaMsg';
export const AVISO_PREVIO_SEGUNDOS = 60;
export const EXPIRACAO_PADRAO_MIN = 60; // 1 hora por padrão

export const OPCOES_EXPIRACAO_SESSAO = [
  { valor: 15, label: '15 min', desc: 'Máxima segurança (PC compartilhado)' },
  { valor: 30, label: '30 min', desc: 'Recomendado para secretaria/tesouraria' },
  { valor: 60, label: '1 hora', desc: 'Equilíbrio no dia a dia' },
  { valor: 120, label: '2 horas', desc: 'Uso contínuo no expediente' },
  { valor: 720, label: '12 horas', desc: 'Confortável no celular pessoal' },
  { valor: 1440, label: '24 horas', desc: '1 dia sem atividade' },
  { valor: 10080, label: '7 dias', desc: 'Longa duração' },
  { valor: 0, label: 'Desativado', desc: 'Não expira por inatividade' }
];

export function obterTempoExpiracaoMin() {
  try {
    const raw = localStorage.getItem(EXPIRACAO_STORAGE_KEY);
    if (raw === null || raw === '') return EXPIRACAO_PADRAO_MIN;
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) return EXPIRACAO_PADRAO_MIN;
    return num;
  } catch {
    return EXPIRACAO_PADRAO_MIN;
  }
}

export function salvarTempoExpiracaoMin(minutos) {
  const valor = Number.isFinite(Number(minutos)) && Number(minutos) >= 0 ? Number(minutos) : EXPIRACAO_PADRAO_MIN;
  try {
    localStorage.setItem(EXPIRACAO_STORAGE_KEY, String(valor));
    localStorage.setItem(ATIVIDADE_STORAGE_KEY, String(Date.now()));
    window.dispatchEvent(new CustomEvent(EXPIRACAO_EVENT, { detail: valor }));
  } catch {
    // ignore
  }
  return valor;
}

export function formatarLabelExpiracao(minutos) {
  const encontrado = OPCOES_EXPIRACAO_SESSAO.find((o) => o.valor === Number(minutos));
  if (encontrado) return encontrado.label;
  if (!minutos || Number(minutos) <= 0) return 'Desativado';
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 1440) return `${Math.round(minutos / 60)}h`;
  return `${Math.round(minutos / 1440)}d`;
}

export function registrarAtividadeSessao() {
  try {
    localStorage.setItem(ATIVIDADE_STORAGE_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function obterUltimaAtividadeSessao() {
  try {
    const raw = localStorage.getItem(ATIVIDADE_STORAGE_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : Date.now();
  } catch {
    return Date.now();
  }
}

export function sessaoEstaExpirada() {
  try {
    const min = obterTempoExpiracaoMin();
    if (!min || min <= 0) return false;
    const raw = localStorage.getItem(ATIVIDADE_STORAGE_KEY);
    const ultima = Number(raw);
    if (!Number.isFinite(ultima) || ultima <= 0) return false;
    return Date.now() - ultima >= min * 60 * 1000;
  } catch {
    return false;
  }
}

export function estaTelaBloqueada() {
  try {
    return localStorage.getItem(BLOQUEIO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function marcarTelaBloqueada() {
  try {
    localStorage.setItem(BLOQUEIO_STORAGE_KEY, '1');
  } catch {
    // ignore
  }
}

export function limparTelaBloqueada() {
  try {
    localStorage.removeItem(BLOQUEIO_STORAGE_KEY);
  } catch {
    // ignore
  }
}
