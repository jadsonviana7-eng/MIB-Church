// ============================================================================
// Utilitários do Módulo Social — PIX BR Code (EMVCo/BCB), Links Públicos e Helpers
// ============================================================================

function getCRC16(payload) {
  payload += '6304';
  let crc = 0xFFFF;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc <<= 1;
      }
    }
  }
  return (crc & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
}

export function limparChavePix(chave) {
  if (!chave) return '';
  const limpa = String(chave).trim();
  if (limpa.includes('@')) return limpa; // E-mail
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(limpa)) {
    return limpa.toLowerCase(); // Chave aleatória (EVP)
  }
  const apenasNumeros = limpa.replace(/\D/g, '');
  if (limpa.startsWith('+55') && (apenasNumeros.length === 12 || apenasNumeros.length === 13)) {
    return `+${apenasNumeros}`;
  }
  if (apenasNumeros.length === 14) return apenasNumeros; // CNPJ
  if (apenasNumeros.length === 11) {
    // Se tiver formatação de telefone (parênteses ou espaço), trata como celular +55
    if (/[()\s]/.test(limpa) && !limpa.includes('.')) {
      return `+55${apenasNumeros}`;
    }
    return apenasNumeros; // CPF
  }
  if (apenasNumeros.length === 10) return `+55${apenasNumeros}`;
  return limpa;
}

/**
 * Gera payload padrão Banco Central (BR Code / EMVCo) para PIX Copia e Cola e QR Code.
 */
export function gerarPayloadPixSocial({
  chave,
  nome = 'MIB CHURCH',
  cidade = 'GARANHUNS',
  valor = 0,
  identificador = '***',
  descricao = ''
}) {
  const chaveLimpa = limparChavePix(chave);
  if (!chaveLimpa) return '';

  const formatField = (id, value) => {
    const valStr = String(value);
    return `${id}${valStr.length.toString().padStart(2, '0')}${valStr}`;
  };

  const cleanText = (txt, max) =>
    String(txt || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9\s]/g, '')
      .trim()
      .slice(0, max);

  const gui = formatField('00', 'br.gov.bcb.pix');
  const key = formatField('01', chaveLimpa);
  const descLimpa = cleanText(descricao, 45);
  const desc = descLimpa ? formatField('02', descLimpa) : '';
  const merchantAccountInfo = formatField('26', `${gui}${key}${desc}`);

  const mcc = formatField('52', '0000');
  const currency = formatField('53', '986');
  const numValor = Number(valor);
  const amount = numValor > 0 ? formatField('54', numValor.toFixed(2)) : '';
  const country = formatField('58', 'BR');
  const merchantName = formatField('59', cleanText(nome, 25) || 'MIB CHURCH');
  const merchantCity = formatField('60', cleanText(cidade, 15) || 'SAO PAULO');

  const txidClean =
    !identificador || identificador === '***'
      ? '***'
      : String(identificador).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const additionalData = formatField('62', formatField('05', txidClean));

  const payload = `000201${merchantAccountInfo}${mcc}${currency}${amount}${country}${merchantName}${merchantCity}${additionalData}`;
  return `${payload}6304${getCRC16(payload)}`;
}

export function gerarSlugVaquinha(titulo = '') {
  const base = String(titulo)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const sufixo = Math.random().toString(36).slice(2, 6);
  return `${base || 'campanha'}-${sufixo}`;
}

export function gerarTxIdSocial(prefixo = 'MIBSOC') {
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  return `${prefixo}${ts}${rand}`.slice(0, 20);
}

export function formatarMoedaBRL(valor) {
  return Number(valor || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

export function calcularProgresso(arrecadado, meta) {
  const m = Number(meta || 0);
  const a = Number(arrecadado || 0);
  if (m <= 0) return 0;
  return Math.min(100, Math.round((a / m) * 100));
}

export function calcularDiasRestantes(dataLimite) {
  if (!dataLimite) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const alvo = new Date(`${dataLimite}T00:00:00`);
  if (Number.isNaN(alvo.getTime())) return null;
  return Math.ceil((alvo.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
}

export function mascararCPFPrivado(cpf) {
  const d = String(cpf || '').replace(/\D/g, '');
  if (d.length !== 11) return cpf || '';
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

// ============================================================================
// Links Públicos
// ============================================================================
function getOrigin() {
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function getLinkPublicoVaquinha(slug) {
  return `${getOrigin()}/vaquinha?slug=${encodeURIComponent(slug)}`;
}

export function getLinkCompartilhamentoOG(slug) {
  return `${getOrigin()}/api/share-vaquinha?slug=${encodeURIComponent(slug)}`;
}

export function getLinkPublicoPortalDoacoes() {
  return `${getOrigin()}/doar-social`;
}

export function getLinkCompartilhamentoDoarSocial() {
  return `${getOrigin()}/api/share-doar-social`;
}

export function getLinkPublicoListaAlimentos() {
  return `${getOrigin()}/lista-alimentos`;
}

export function getLinkCompartilhamentoListaAlimentos() {
  return `${getOrigin()}/api/share-lista-alimentos`;
}

export function getLinkConfirmacaoEntrega(token) {
  return `${getOrigin()}/confirmar-social?entrega=${encodeURIComponent(token)}`;
}

export function getLinkComprovanteDoacao(token) {
  return `${getOrigin()}/confirmar-social?doacao=${encodeURIComponent(token)}`;
}

export function abrirWhatsAppCompartilhar(texto, telefone = '') {
  const num = String(telefone || '').replace(/\D/g, '');
  const base = num ? `https://wa.me/55${num}` : 'https://wa.me/';
  const url = `${base}?text=${encodeURIComponent(texto)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function abrirFacebookCompartilhar(url, quote = '') {
  const shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}${quote ? `&quote=${encodeURIComponent(quote)}` : ''}`;
  window.open(shareUrl, '_blank', 'noopener,noreferrer');
}

export const URGENCIA_CONFIG = {
  emergencia: {
    label: 'Emergência Extrema',
    short: 'EMERGÊNCIA',
    badge: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    bar: 'from-rose-500 to-orange-500'
  },
  alta: {
    label: 'Prioridade Alta',
    short: 'ALTA',
    badge: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    bar: 'from-amber-500 to-emerald-500'
  },
  normal: {
    label: 'Campanha Contínua',
    short: 'CAMPANHA',
    badge: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    bar: 'from-emerald-500 to-teal-500'
  }
};

export const VULNERABILIDADE_CONFIG = {
  emergencia: {
    label: 'Emergência',
    badge: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
  },
  alta: {
    label: 'Alta',
    badge: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
  },
  media: {
    label: 'Média',
    badge: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
  },
  baixa: {
    label: 'Baixa',
    badge: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
  }
};

// ============================================================================
// Cálculo de Estoque por Categoria (Entradas Confirmadas - Saídas / Entregas)
// ============================================================================
export function normalizarChaveItem(nome = '') {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function parsearPartesItens(texto = '', qtdFallback = 1) {
  const raw = String(texto || '').trim();
  if (!raw) return [];
  const partes = raw.split(/\s*•\s*/).filter(Boolean);
  return partes.map((parte) => {
    const matchQtd = parte.match(/^(\d+(?:[.,]\d+)?)\s*x\s+(.+)$/i);
    const qtd = matchQtd
      ? (parseFloat(matchQtd[1].replace(',', '.')) || 1)
      : (partes.length === 1 ? (Number(qtdFallback) || 1) : 1);
    const nome = (matchQtd ? matchQtd[2] : parte).trim();
    return { nome, chave: normalizarChaveItem(nome), qtd };
  });
}

export function calcularEstoqueCategoria(tipoAcaoId, doacoes = [], entregas = []) {
  const mapa = new Map();
  let totalDinheiroConfirmado = 0;
  let totalDinheiroPendente = 0;
  let totalDinheiroSaidas = 0;

  const doacoesCat = doacoes.filter(
    (d) => String(d.tipo_acao_id) === String(tipoAcaoId) && d.status !== 'cancelada'
  );

  for (const d of doacoesCat) {
    if (d.tipo_doacao === 'dinheiro') {
      if (d.status === 'confirmada') totalDinheiroConfirmado += Number(d.valor) || 0;
      else totalDinheiroPendente += Number(d.valor) || 0;
      continue;
    }

    const itens = parsearPartesItens(d.descricao_item, d.quantidade_item);
    for (const { nome, chave, qtd } of itens) {
      if (!chave) continue;
      if (!mapa.has(chave)) {
        mapa.set(chave, { chave, nome, entradas: 0, saidas: 0, disponivel: 0, aReceber: 0 });
      }
      const reg = mapa.get(chave);
      if (d.status === 'confirmada') reg.entradas += qtd;
      else reg.aReceber += qtd;
    }
  }

  const entregasCategoria = entregas.filter(
    (e) => String(e.tipo_acao_id) === String(tipoAcaoId)
  );

  for (const e of entregasCategoria) {
    if (e.status === 'cancelado') continue;
    if (String(e.unidade || '').toUpperCase() === 'R$') {
      totalDinheiroSaidas += Number(e.quantidade) || 0;
      continue;
    }

    const itens = parsearPartesItens(e.titulo, e.quantidade);
    for (const { nome, chave, qtd } of itens) {
      if (!chave) continue;
      if (!mapa.has(chave)) {
        mapa.set(chave, { chave, nome, entradas: 0, saidas: 0, disponivel: 0, aReceber: 0 });
      }
      const reg = mapa.get(chave);
      reg.saidas += qtd;
    }
  }

  const itens = Array.from(mapa.values())
    .map((reg) => ({
      ...reg,
      disponivel: Math.max(0, Math.round((reg.entradas - reg.saidas) * 100) / 100)
    }))
    .sort((a, b) => b.disponivel - a.disponivel || b.aReceber - a.aReceber || a.nome.localeCompare(b.nome));

  const totalEntradas = itens.reduce((acc, i) => acc + i.entradas, 0);
  const totalSaidas = itens.reduce((acc, i) => acc + i.saidas, 0);
  const totalDisponivel = itens.reduce((acc, i) => acc + i.disponivel, 0);
  const totalAReceber = itens.reduce((acc, i) => acc + i.aReceber, 0);
  const totalDinheiroDisponivel = Math.max(0, totalDinheiroConfirmado - totalDinheiroSaidas);

  return {
    itens,
    totalEntradas,
    totalSaidas,
    totalDisponivel,
    totalAReceber,
    totalDinheiroConfirmado,
    totalDinheiroPendente,
    totalDinheiroSaidas,
    totalDinheiroDisponivel,
    entregasCategoria
  };
}
