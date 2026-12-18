import { supabase } from '../supabaseClient';

export const LIMITE_ESTUDOS_VISIVEIS = 3;

const _estudosCachePorChave = new Map();
const _estudosRequisicoesEmCurso = new Map();

function chaveCacheEstudos(celulaIds = null) {
  if (!Array.isArray(celulaIds) || celulaIds.length === 0) return 'all';
  return [...new Set(celulaIds.map(String))].sort().join(',');
}

/**
 * Retorna dados em cache em memória para renderização imediata da aba Estudos.
 */
export function obterCacheEstudos(celulaIds = null) {
  const chave = chaveCacheEstudos(celulaIds);
  const direto = _estudosCachePorChave.get(chave);
  if (direto) return direto;

  // Se já existe cache global ('all'), filtra instantaneamente pelas células solicitadas
  if (chave !== 'all') {
    const globalCache = _estudosCachePorChave.get('all');
    if (globalCache) {
      const idsSet = new Set(celulaIds.map(String));
      return {
        estudos: globalCache.estudos,
        liberacoes: (globalCache.liberacoes || []).filter((l) => idsSet.has(String(l.celula_id))),
        pastas: globalCache.pastas || [],
        pastasDisponivel: globalCache.pastasDisponivel ?? true,
        tabelaDisponivel: globalCache.tabelaDisponivel,
        erro: globalCache.erro,
        atualizadoEm: globalCache.atualizadoEm
      };
    }
  }
  return null;
}

export function invalidarCacheEstudos() {
  _estudosCachePorChave.clear();
}

export function formatarNumeroEstudo(num) {
  const n = Number(num) || 0;
  return `#${String(n).padStart(2, '0')}`;
}

export function formatarDataBR(dataStr) {
  if (!dataStr) return '—';
  const base = String(dataStr).split('T')[0];
  const partes = base.split('-');
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }
  const d = new Date(dataStr);
  return Number.isNaN(d.getTime()) ? String(dataStr) : d.toLocaleDateString('pt-BR');
}

/**
 * Carrega estudos cadastrados e registros de liberação por célula em paralelo,
 * atualizando o cache em memória e evitando requisições duplicadas em voo.
 */
export async function carregarEstudosELiberacoes(
  celulaIds = null,
  { forcar = false, incluirPastas = !Array.isArray(celulaIds) || celulaIds.length === 0 } = {}
) {
  const chave = chaveCacheEstudos(celulaIds);

  if (!forcar && _estudosRequisicoesEmCurso.has(chave)) {
    return _estudosRequisicoesEmCurso.get(chave);
  }

  const promessa = (async () => {
    try {
      const reqEstudos = supabase
        .from('estudos_celula')
        .select('*')
        .order('numero_sequencial', { ascending: false })
        .order('data_postagem', { ascending: false })
        .order('created_at', { ascending: false });

      let queryLib = supabase
        .from('estudos_celula_liberacoes')
        .select('*')
        .order('liberado_em', { ascending: false });

      if (Array.isArray(celulaIds) && celulaIds.length > 0) {
        queryLib = queryLib.in('celula_id', celulaIds.map(String));
      }

      const reqPastas = incluirPastas
        ? supabase
            .from('estudos_celula_pastas')
            .select('*')
            .order('ordem', { ascending: true })
            .order('nome', { ascending: true })
        : Promise.resolve({ data: [], error: null });

      const [
        { data: estudos, error: erroEstudos },
        { data: liberacoes, error: erroLib },
        { data: pastas, error: erroPastas }
      ] = await Promise.all([reqEstudos, queryLib, reqPastas]);

      if (erroEstudos) {
        return {
          estudos: [],
          liberacoes: [],
          pastas: [],
          pastasDisponivel: false,
          tabelaDisponivel: false,
          erro: erroEstudos
        };
      }

      const resultado = {
        estudos: estudos || [],
        liberacoes: erroLib ? [] : (liberacoes || []),
        pastas: erroPastas ? [] : (pastas || []),
        pastasDisponivel: incluirPastas ? !erroPastas : true,
        tabelaDisponivel: !erroLib,
        erro: erroLib || null,
        atualizadoEm: Date.now()
      };

      if (!erroEstudos) {
        _estudosCachePorChave.set(chave, resultado);
      }

      return resultado;
    } catch (err) {
      return {
        estudos: [],
        liberacoes: [],
        pastas: [],
        pastasDisponivel: false,
        tabelaDisponivel: false,
        erro: err
      };
    } finally {
      _estudosRequisicoesEmCurso.delete(chave);
    }
  })();

  _estudosRequisicoesEmCurso.set(chave, promessa);
  return promessa;
}

export function construirMapaPastas(pastas = []) {
  const mapa = new Map();
  for (const p of (pastas || [])) {
    if (p?.id) mapa.set(String(p.id), p);
  }
  return mapa;
}

export function obterCaminhoPasta(pastaId, pastasMap) {
  if (!pastaId || !pastasMap) return [];
  const caminho = [];
  const visitados = new Set();
  let atualId = String(pastaId);

  while (atualId && !visitados.has(atualId)) {
    visitados.add(atualId);
    const pasta = pastasMap.get(atualId);
    if (!pasta) break;
    caminho.unshift(pasta);
    atualId = pasta.pasta_pai_id ? String(pasta.pasta_pai_id) : '';
  }

  return caminho;
}

export function obterCaminhoPastaTexto(pastaId, pastasMap) {
  const caminho = obterCaminhoPasta(pastaId, pastasMap);
  return caminho.map((p) => p.nome).join(' / ');
}

export function obterIdsSubarvorePasta(pastaId, pastas = []) {
  const resultado = new Set();
  if (!pastaId) return resultado;

  const porPai = new Map();
  for (const p of (pastas || [])) {
    const pai = p.pasta_pai_id ? String(p.pasta_pai_id) : '__root__';
    if (!porPai.has(pai)) porPai.set(pai, []);
    porPai.get(pai).push(String(p.id));
  }

  const fila = [String(pastaId)];
  while (fila.length > 0) {
    const atual = fila.shift();
    if (resultado.has(atual)) continue;
    resultado.add(atual);
    const filhos = porPai.get(atual) || [];
    for (const f of filhos) {
      if (!resultado.has(f)) fila.push(f);
    }
  }

  return resultado;
}

export function listarPastasComIndentacao(pastas = [], ignorarIds = null) {
  const ignorarSet = ignorarIds instanceof Set ? ignorarIds : new Set((ignorarIds || []).map(String));
  const pastasMap = construirMapaPastas(pastas);
  const porPai = new Map();

  for (const p of (pastas || [])) {
    if (ignorarSet.has(String(p.id))) continue;
    const pai = p.pasta_pai_id && pastasMap.has(String(p.pasta_pai_id)) && !ignorarSet.has(String(p.pasta_pai_id))
      ? String(p.pasta_pai_id)
      : '__root__';
    if (!porPai.has(pai)) porPai.set(pai, []);
    porPai.get(pai).push(p);
  }

  for (const lista of porPai.values()) {
    lista.sort((a, b) => {
      const diffOrd = (Number(a.ordem) || 0) - (Number(b.ordem) || 0);
      if (diffOrd !== 0) return diffOrd;
      return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
    });
  }

  const resultado = [];
  const visitados = new Set();

  function visitar(paiKey, nivel, prefixo) {
    const filhos = porPai.get(paiKey) || [];
    for (const pasta of filhos) {
      const idStr = String(pasta.id);
      if (visitados.has(idStr)) continue;
      visitados.add(idStr);
      const caminho = prefixo ? `${prefixo} / ${pasta.nome}` : pasta.nome;
      resultado.push({ pasta, nivel, caminho });
      visitar(idStr, nivel + 1, caminho);
    }
  }

  visitar('__root__', 0, '');
  return resultado;
}

/**
 * Pré-carrega estudos em segundo plano para abertura imediata da aba Estudos.
 */
export function prefetchEstudosELiberacoes(celulaIds = null) {
  return carregarEstudosELiberacoes(celulaIds).catch(() => null);
}

function compararEstudoMaisAntigoPrimeiro(a, b) {
  const diffSeq = (Number(a?.numero_sequencial) || 0) - (Number(b?.numero_sequencial) || 0);
  if (diffSeq !== 0) return diffSeq;
  const diffPost = String(a?.data_postagem || '').localeCompare(String(b?.data_postagem || ''));
  if (diffPost !== 0) return diffPost;
  return String(a?.created_at || '').localeCompare(String(b?.created_at || ''));
}

/**
 * Calcula quais estudos estão liberados (limitado aos últimos 3) e qual o próximo estudo em ordem sequencial a liberar.
 */
export function classificarEstudosParaLider(estudos = [], liberacoes = [], celulaIds = []) {
  const ativos = (estudos || [])
    .filter((e) => e.ativo !== false)
    .sort((a, b) => compararEstudoMaisAntigoPrimeiro(b, a));

  const ativosOrdemCronologica = [...ativos].sort(compararEstudoMaisAntigoPrimeiro);

  const idsCelulaSet = new Set((celulaIds || []).map(String));
  const idsLiberados = new Set();
  const liberadoEmPorEstudo = new Map();

  for (const l of (liberacoes || [])) {
    if (idsCelulaSet.size > 0 && !idsCelulaSet.has(String(l.celula_id))) continue;
    const estId = String(l.estudo_id);
    idsLiberados.add(estId);
    const ts = l.liberado_em ? String(l.liberado_em) : '';
    const anterior = liberadoEmPorEstudo.get(estId) || '';
    if (ts > anterior) {
      liberadoEmPorEstudo.set(estId, ts);
    }
  }

  // Ordem sequencial rigorosa: o próximo estudo bloqueado a liberar é sempre o mais antigo ainda não liberado
  const bloqueadosPendentes = ativosOrdemCronologica.filter((e) => !idsLiberados.has(String(e.id)));
  const proximoBloqueado = bloqueadosPendentes[0] || null;
  const estudoMaisRecente = ativos[0] || null;

  // Apenas os últimos 3 estudos liberados ficam disponíveis para o líder (prioriza liberações mais recentes)
  const todosLiberados = ativos
    .filter((e) => idsLiberados.has(String(e.id)))
    .sort((a, b) => {
      const tsA = liberadoEmPorEstudo.get(String(a.id)) || '';
      const tsB = liberadoEmPorEstudo.get(String(b.id)) || '';
      const diffTs = tsB.localeCompare(tsA);
      if (diffTs !== 0) return diffTs;
      return compararEstudoMaisAntigoPrimeiro(b, a);
    });
  const estudosDisponiveis = todosLiberados.slice(0, LIMITE_ESTUDOS_VISIVEIS);
  const estudosExpiradosCount = Math.max(0, todosLiberados.length - LIMITE_ESTUDOS_VISIVEIS);

  return {
    estudoMaisRecente,
    proximoBloqueado,
    maisRecenteBloqueado: proximoBloqueado,
    estudosDisponiveis,
    estudosExpiradosCount,
    bloqueadosPendentes,
    totalAtivos: ativos.length
  };
}

/**
 * Libera o estudo ativo mais antigo ainda não liberado para a célula ao salvar um novo relatório de reunião.
 * Retorna o estudo desbloqueado (ou null se não houver estudo novo bloqueado ou tabelas não criadas).
 */
export async function liberarEstudoAoSalvarRelatorio({ celulaId, relatorioId, liderId = null }) {
  if (!celulaId) return null;

  try {
    const [
      { data: estudosAtivos, error: errEst },
      { data: liberacoesExistentes, error: errLib }
    ] = await Promise.all([
      supabase
        .from('estudos_celula')
        .select('*')
        .eq('ativo', true)
        .order('numero_sequencial', { ascending: true })
        .order('data_postagem', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('estudos_celula_liberacoes')
        .select('estudo_id')
        .eq('celula_id', String(celulaId))
    ]);

    if (errEst || errLib || !estudosAtivos || estudosAtivos.length === 0) {
      return null;
    }

    const jaLiberados = new Set((liberacoesExistentes || []).map((l) => String(l.estudo_id)));
    const estudosOrdenados = [...estudosAtivos].sort(compararEstudoMaisAntigoPrimeiro);

    // Encontra o estudo ativo mais antigo ainda não liberado para esta célula (sem pular estudos)
    const estudoAlvo = estudosOrdenados.find((e) => !jaLiberados.has(String(e.id)));
    if (!estudoAlvo) {
      return null;
    }

    const { error: errInsert } = await supabase
      .from('estudos_celula_liberacoes')
      .upsert(
        [{
          celula_id: String(celulaId),
          estudo_id: estudoAlvo.id,
          relatorio_id: relatorioId ? String(relatorioId) : null,
          lider_id: liderId ? String(liderId) : null,
          liberado_em: new Date().toISOString()
        }],
        { onConflict: 'celula_id,estudo_id' }
      );

    if (errInsert) {
      console.warn('Erro ao registrar liberação do estudo:', errInsert);
      return null;
    }

    invalidarCacheEstudos();
    prefetchEstudosELiberacoes();

    return estudoAlvo;
  } catch (err) {
    console.warn('Falha ao liberar estudo semanal:', err);
    return null;
  }
}

export async function enviarArquivoEstudoCelula(file) {
  if (!file) return null;
  const extensao = (file.name.split('.').pop() || 'pdf').toLowerCase();
  const nomeSeguro = `estudos_celula/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${extensao}`;

  const { error } = await supabase.storage
    .from('fotos-membros')
    .upload(nomeSeguro, file, { upsert: true });

  if (error) throw error;

  const { data } = supabase.storage
    .from('fotos-membros')
    .getPublicUrl(nomeSeguro);

  return {
    url: data.publicUrl,
    nome: file.name
  };
}

const TAGS_PERMITIDAS = new Set([
  'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'DIV', 'SPAN'
]);

const ALINHAMENTOS_PERMITIDOS = new Set(['left', 'right', 'center', 'justify']);

export function pareceHtml(valor) {
  return /<\/?(?:p|div|br|strong|b|em|i|u|ul|ol|li|h[1-4]|blockquote)\b[^>]*>/i.test(String(valor || ''));
}

export function textoParaHtmlEstudo(valor) {
  const texto = String(valor || '').trim();
  if (!texto) return '';
  if (pareceHtml(texto)) return sanitizarHtmlEstudo(texto);

  const escapar = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return texto
    .split(/\n{2,}/)
    .map((p) => `<p>${escapar(p.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function sanitizarHtmlEstudo(html) {
  const bruto = String(html || '').trim();
  if (!bruto) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return bruto;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${bruto}</div>`, 'text/html');
    const raiz = doc.body.firstElementChild;
    if (!raiz) return '';

    const limparNo = (node) => {
      const filhos = Array.from(node.childNodes);
      for (const filho of filhos) {
        if (filho.nodeType === Node.TEXT_NODE) continue;
        if (filho.nodeType !== Node.ELEMENT_NODE) {
          filho.remove();
          continue;
        }

        const tag = filho.tagName.toUpperCase();
        if (!TAGS_PERMITIDAS.has(tag)) {
          limparNo(filho);
          const frag = doc.createDocumentFragment();
          while (filho.firstChild) frag.appendChild(filho.firstChild);
          filho.replaceWith(frag);
          continue;
        }

        const alignAttr = filho.style?.textAlign?.toLowerCase() || '';
        const attrs = Array.from(filho.attributes);
        for (const attr of attrs) {
          filho.removeAttribute(attr.name);
        }
        if (ALINHAMENTOS_PERMITIDOS.has(alignAttr)) {
          filho.style.textAlign = alignAttr;
        }

        limparNo(filho);
      }
    };

    limparNo(raiz);
    return raiz.innerHTML;
  } catch {
    return bruto;
  }
}

export function htmlParaTextoPuro(html) {
  const str = String(html || '').trim();
  if (!str) return '';
  if (!pareceHtml(str)) return str;
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const doc = new DOMParser().parseFromString(`<div>${str}</div>`, 'text/html');
  return (doc.body.textContent || '').replace(/\u00a0/g, ' ').trim();
}

export function htmlParaTextoWhatsApp(html) {
  const str = String(html || '').trim();
  if (!str) return '';
  if (!pareceHtml(str)) return str;
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return htmlParaTextoPuro(str);
  }

  const doc = new DOMParser().parseFromString(`<div>${str}</div>`, 'text/html');
  const raiz = doc.body.firstElementChild;
  if (!raiz) return '';

  const serializar = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.nodeValue || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const tag = node.tagName.toUpperCase();
    if (tag === 'BR') return '\n';

    const interno = Array.from(node.childNodes).map(serializar).join('');

    if (tag === 'STRONG' || tag === 'B') {
      const t = interno.trim();
      return t ? `*${t}*` : '';
    }
    if (tag === 'EM' || tag === 'I') {
      const t = interno.trim();
      return t ? `_${t}_` : '';
    }
    if (tag === 'LI') {
      return `• ${interno.trim()}\n`;
    }
    if (tag === 'UL' || tag === 'OL') {
      return `${interno.trim()}\n\n`;
    }
    if (['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE'].includes(tag)) {
      const t = interno.trim();
      return t ? `${t}\n\n` : '\n';
    }
    return interno;
  };

  return Array.from(raiz.childNodes)
    .map(serializar)
    .join('')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const REGEX_TITULOS_SECAO = /^(?:quebra[\s-]*gelo|introdu[cç][aã]o|contexto|texto[\s-]*base|leitura[\s-]*b[ií]blica|desenvolvimento|mensagem|palavra|verdade[\s-]*central|aplica[cç][aã]o(?:\s+pr[aá]tica)?|perguntas(?:\s+para\s+discuss[aã]o)?|reflex[aã]o|desafio(?:\s+da\s+semana)?|conclus[aã]o|ora[cç][aã]o(?:\s+final)?|encerramento|compartilhando)\b/i;

const REGEX_TOPICO_NUMERADO = /^(?:(?:\d{1,2}|[IVX]{1,4})[.)\-–ºª]|\d{1,2}\s*[-–—])\s+\S+/i;

const REGEX_LIVROS_BIBLICOS = /\b(?:(?:[1-3]\s*)?(?:G[eê]nesis|Gn|[EÊ]xodo|Ex|Lev[ií]tico|Lv|N[uú]meros|Nm|Deuteron[oô]mio|Dt|Josu[eé]|Js|Ju[ií]zes|Jz|Rute|Rt|Samuel|Sm|Reis|Rs|Cr[oô]nicas|Cr|Esdras|Ed|Neemias|Ne|Ester|Et|J[oó]|Salmos?|Sl|Prov[eé]rbios|Pv|Eclesiastes|Ec|C[aâ]nticos|Ct|Isa[ií]as|Is|Jeremias|Jr|Lamenta[cç][oõ]es|Lm|Ezequiel|Ez|Daniel|Dn|Os[eé]ias|Os|Joel|Jl|Am[oó]s|Am|Obadias|Ob|Jonas|Jn|Miqu[eé]ias|Mq|Naum|Na|Habacuque|Hc|Sofonias|Sf|Ageu|Ag|Zacarias|Zc|Malaquias|Ml|Mateus|Mt|Marcos|Mc|Lucas|Lc|Jo[aã]o|Jo|Atos|At|Romanos|Rm|Cor[ií]ntios|Co|G[aá]latas|Gl|Ef[eé]sios|Ef|Filipenses|Fp|Colossenses|Cl|Tessalonicenses|Ts|Tim[oó]teo|Tm|Tito|Tt|Filemom|Fm|Hebreus|Hb|Tiago|Tg|Pedro|Pe|Judas|Jd|Apocalipse|Ap))\.?\s+\d{1,3}(?:[:.]\d{1,3}(?:\s*[-–,e]\s*\d{1,3})*)?/g;

function ehMaiusculo(str) {
  const letras = str.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  return letras.length >= 4 && letras === letras.toUpperCase();
}

function dividirFrasesParaBlocos(texto, maxChars = 340) {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  if (limpo.length <= maxChars) return [limpo];

  // Divide em sentenças preservando abreviações comuns e referências bíblicas (ex: Sl 103.2)
  const frases = limpo.match(/[^.!?]+(?:[.!?]+(?:\s|$)|$)/g) || [limpo];
  const blocos = [];
  let atual = '';

  for (const frase of frases) {
    const f = frase.trim();
    if (!f) continue;
    if (!atual) {
      atual = f;
    } else if (atual.length + 1 + f.length <= maxChars) {
      atual += ` ${f}`;
    } else {
      blocos.push(atual);
      atual = f;
    }
  }
  if (atual) blocos.push(atual);
  return blocos.length > 0 ? blocos : [limpo];
}

function classificarLinhaTexto(linha) {
  const t = String(linha || '').trim();
  if (!t) return { tipo: 'vazio', texto: '' };

  if (/^>\s*/.test(t) || (/^[“"].+[”"]$/.test(t) && t.length <= 260)) {
    return { tipo: 'citacao', texto: t.replace(/^>\s*/, '').trim() };
  }
  if (/^[-•*]\s+/.test(t)) {
    return { tipo: 'bullet', texto: t.replace(/^[-•*]\s+/, '').trim() };
  }
  if (REGEX_TOPICO_NUMERADO.test(t) && t.length <= 130 && !/[.!?]\s+[A-ZÀ-Ú]/.test(t)) {
    return { tipo: 'h2', texto: t };
  }
  if (REGEX_TITULOS_SECAO.test(t) && t.length <= 110) {
    return { tipo: 'h2', texto: t.replace(/:$/, '') };
  }
  if ((t.endsWith('?') || t.endsWith(':')) && t.length <= 140 && !/[.]\s+/.test(t)) {
    return { tipo: t.endsWith('?') ? 'pergunta' : 'h3', texto: t };
  }
  if (ehMaiusculo(t) && t.length <= 95) {
    return { tipo: 'h2', texto: t };
  }
  return { tipo: 'p', texto: t };
}

/**
 * Converte texto bruto ou HTML simples em HTML estruturado (Tópicos, Subtítulos, Perguntas, Listas e Parágrafos confortáveis)
 * usado no botão "Auto-Estruturar" do editor do Pastor.
 */
export function autoEstruturarEstudoHtml(valor) {
  const textoBase = pareceHtml(valor) ? htmlParaTextoWhatsApp(valor) : String(valor || '');
  const linhas = textoBase
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim());

  const escapar = (s) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*([^*]+)\*/g, '<strong>$1</strong>')
      .replace(/_([^_]+)_/g, '<em>$1</em>');

  const htmlPartes = [];
  let bufferBullets = [];

  const descarregarBullets = () => {
    if (bufferBullets.length > 0) {
      htmlPartes.push(`<ul>${bufferBullets.map((b) => `<li>${escapar(b)}</li>`).join('')}</ul>`);
      bufferBullets = [];
    }
  };

  for (const linha of linhas) {
    if (!linha) {
      descarregarBullets();
      continue;
    }

    const cls = classificarLinhaTexto(linha);
    if (cls.tipo === 'bullet') {
      bufferBullets.push(cls.texto);
      continue;
    }

    descarregarBullets();

    if (cls.tipo === 'h2') {
      htmlPartes.push(`<h2>${escapar(cls.texto)}</h2>`);
    } else if (cls.tipo === 'h3' || cls.tipo === 'pergunta') {
      htmlPartes.push(`<h3>${escapar(cls.texto)}</h3>`);
    } else if (cls.tipo === 'citacao') {
      htmlPartes.push(`<blockquote><p>${escapar(cls.texto)}</p></blockquote>`);
    } else {
      const pedacos = dividirFrasesParaBlocos(cls.texto, 340);
      pedacos.forEach((p) => {
        htmlPartes.push(`<p style="text-align: justify">${escapar(p)}</p>`);
      });
    }
  }

  descarregarBullets();
  return htmlPartes.join('');
}

/**
 * Aplica tratamento inteligente de leitura sobre HTML sanitizado ou texto legado:
 * - Promove títulos de seções e tópicos numerados se ainda não houver headings explícitos
 * - Quebra parágrafos muito densos para leitura confortável no celular
 * - Destaca perguntas reflexivas e referências bíblicas inline
 */
export function enriquecerParaLeituraEstudo(valor) {
  const bruto = String(valor || '').trim();
  if (!bruto) return '';

  const htmlBase = pareceHtml(bruto)
    ? sanitizarHtmlEstudo(bruto)
    : autoEstruturarEstudoHtml(bruto);

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return htmlBase;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${htmlBase}</div>`, 'text/html');
    const raiz = doc.body.firstElementChild;
    if (!raiz) return htmlBase;

    const jaTemHeadings = Boolean(raiz.querySelector('h1, h2, h3, h4'));

    // 1. Se for HTML sem headings explícitos (ex: só <p>), promove tópicos/perguntas e divide blocos muito longos
    const blocos = Array.from(raiz.children);
    for (const bloco of blocos) {
      const tag = bloco.tagName.toUpperCase();
      if (tag === 'P') {
        const txt = (bloco.textContent || '').trim();
        if (!txt) continue;

        if (!jaTemHeadings) {
          const cls = classificarLinhaTexto(txt);
          if (cls.tipo === 'h2') {
            const h2 = doc.createElement('h2');
            h2.innerHTML = bloco.innerHTML;
            bloco.replaceWith(h2);
            continue;
          }
          if (cls.tipo === 'h3' || cls.tipo === 'pergunta') {
            const h3 = doc.createElement(cls.tipo === 'pergunta' ? 'div' : 'h3');
            if (cls.tipo === 'pergunta') h3.className = 'estudo-pergunta';
            h3.innerHTML = bloco.innerHTML;
            bloco.replaceWith(h3);
            continue;
          }
        } else if (txt.endsWith('?') && txt.length <= 150 && !/[.]\s+/.test(txt)) {
          const perg = doc.createElement('div');
          perg.className = 'estudo-pergunta';
          perg.innerHTML = bloco.innerHTML;
          bloco.replaceWith(perg);
          continue;
        }

        // Quebra parágrafos muito extensos sem markup interno complexo
        const soTextoOuBr = !bloco.querySelector('strong, b, em, i, u, ul, ol');
        if (soTextoOuBr && txt.length > 380) {
          const pedacos = dividirFrasesParaBlocos(txt, 320);
          if (pedacos.length > 1) {
            const frag = doc.createDocumentFragment();
            const align = bloco.style?.textAlign;
            pedacos.forEach((ped) => {
              const p = doc.createElement('p');
              if (align) p.style.textAlign = align;
              p.textContent = ped;
              frag.appendChild(p);
            });
            bloco.replaceWith(frag);
          }
        }
      } else if ((tag === 'H3' || tag === 'H4') && (bloco.textContent || '').trim().endsWith('?')) {
        bloco.classList.add('estudo-pergunta-titulo');
      }
    }

    // 2. Destaca referências bíblicas nos nós de texto
    const destacarRefs = (node) => {
      const filhos = Array.from(node.childNodes);
      for (const filho of filhos) {
        if (filho.nodeType === Node.TEXT_NODE) {
          const txt = filho.nodeValue || '';
          REGEX_LIVROS_BIBLICOS.lastIndex = 0;
          if (!REGEX_LIVROS_BIBLICOS.test(txt)) continue;

          REGEX_LIVROS_BIBLICOS.lastIndex = 0;
          const frag = doc.createDocumentFragment();
          let ultimoIdx = 0;
          let match;
          while ((match = REGEX_LIVROS_BIBLICOS.exec(txt)) !== null) {
            if (match.index > ultimoIdx) {
              frag.appendChild(doc.createTextNode(txt.slice(ultimoIdx, match.index)));
            }
            const span = doc.createElement('span');
            span.className = 'estudo-ref-biblica';
            span.textContent = match[0];
            frag.appendChild(span);
            ultimoIdx = match.index + match[0].length;
          }
          if (ultimoIdx < txt.length) {
            frag.appendChild(doc.createTextNode(txt.slice(ultimoIdx)));
          }
          filho.replaceWith(frag);
        } else if (filho.nodeType === Node.ELEMENT_NODE && !filho.classList.contains('estudo-ref-biblica')) {
          destacarRefs(filho);
        }
      }
    };

    destacarRefs(raiz);
    return raiz.innerHTML;
  } catch {
    return htmlBase;
  }
}
