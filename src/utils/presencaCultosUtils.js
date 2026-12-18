import { supabase } from '../supabaseClient';

const CACHE_TTL_MS = 60 * 1000;
const _cachePainel = new Map();

export function invalidarCachePresencaCultos() {
  _cachePainel.clear();
}

export function dataHojeBrasilia(deslocamentoDias = 0) {
  const agora = new Date();
  if (deslocamentoDias !== 0) {
    agora.setDate(agora.getDate() + deslocamentoDias);
  }
  return agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

export function formatarDataCultoBR(dataStr) {
  if (!dataStr) return '—';
  const base = String(dataStr).split('T')[0];
  const partes = base.split('-');
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }
  const d = new Date(dataStr);
  return Number.isNaN(d.getTime()) ? String(dataStr) : d.toLocaleDateString('pt-BR');
}

export function sugerirTituloCultoHoje() {
  const dia = new Date().toLocaleDateString('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short'
  });
  if (dia === 'Sun') return 'Culto da Família';
  if (dia === 'Thu') return 'Culto de Ensino';
  if (dia === 'Wed') return 'Culto de Oração';
  if (dia === 'Sat') return 'Culto de Jovens';
  return 'Culto MIB Church';
}

export function gerarCodigoCheckin() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'MIB';
  for (let i = 0; i < 6; i += 1) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

/**
 * Extrai o UUID do membro a partir de qualquer QR Code da Carteirinha Digital ou UUID direto.
 */
export function extrairUuidCredencialQr(textoQr) {
  const raw = String(textoQr || '').trim();
  if (!raw) return null;
  const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const match = raw.match(uuidRegex);
  return match ? match[0].toLowerCase() : null;
}

/**
 * Identifica se o membro tem vínculo com equipe de Introdução / Recepção / Acolhimento.
 */
export function usuarioEhEquipeRecepcao({ membroLogado, ministeriosDoUsuario = [] } = {}) {
  if (!membroLogado) return false;
  const p = String(membroLogado.permissao || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (['admin', 'administrador', 'pastor', 'pastores', 'secretaria', 'secretario', 'lider', 'lider-celula', 'supervisor'].includes(p)) {
    return true;
  }

  const regexRecepcao = /(introdu|recep|acolhim|portaria)/i;
  const atuacaoStr = Array.isArray(membroLogado.atuacao)
    ? membroLogado.atuacao.join(' ')
    : String(membroLogado.atuacao || '');
  if (regexRecepcao.test(atuacaoStr)) return true;

  if (Array.isArray(ministeriosDoUsuario)) {
    return ministeriosDoUsuario.some((nome) => regexRecepcao.test(String(nome || '')));
  }
  return false;
}

/**
 * Carrega apenas os últimos `dias` (padrão 60d) com colunas enxutas para minimizar tráfego no Supabase.
 */
export async function carregarDadosPresencaCultos({
  dias = 60,
  incluirCuidado = false,
  incluirCelulas = false,
  forcar = false
} = {}) {
  const chave = `${dias}_${incluirCuidado ? 1 : 0}_${incluirCelulas ? 1 : 0}`;
  const emCache = !forcar ? _cachePainel.get(chave) : null;
  if (emCache && Date.now() - emCache.atualizadoEm < CACHE_TTL_MS) {
    return emCache;
  }

  const dataLimite = dataHojeBrasilia(-dias);

  try {
    const { data: sessoesRaw, error: errSessoes } = await supabase
      .from('cultos_sessoes')
      .select('id, data_culto, titulo, horario, codigo_checkin, checkin_aberto, created_at')
      .gte('data_culto', dataLimite)
      .order('data_culto', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(60);

    if (errSessoes) {
      return {
        tabelaDisponivel: false,
        erro: errSessoes,
        sessoes: [],
        presencas: [],
        registrosCuidado: [],
        presencasCelula: []
      };
    }

    const sessoes = sessoesRaw || [];
    const sessaoIds = sessoes.map((s) => s.id);

    const reqPresencas = sessaoIds.length > 0
      ? supabase
          .from('cultos_presencas')
          .select('id, culto_sessao_id, pessoa_id, origem, registrado_por_nome, created_at')
          .in('culto_sessao_id', sessaoIds)
      : Promise.resolve({ data: [], error: null });

    const reqCuidado = incluirCuidado
      ? supabase
          .from('cuidado_pastoral_registros')
          .select('id, pessoa_id, motivo_suspeito, status, observacao, responsavel_nome, data_contato, created_at')
          .order('created_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [], error: null });

    const reqCelulas = incluirCelulas
      ? supabase
          .from('relatorios_celula')
          .select('id, celula_id, data_reuniao, presencas_relatorio(pessoa_id, presente)')
          .gte('data_reuniao', dataHojeBrasilia(-30))
          .order('data_reuniao', { ascending: false })
          .limit(150)
      : Promise.resolve({ data: [], error: null });

    const [resPres, resCuid, resCel] = await Promise.all([reqPresencas, reqCuidado, reqCelulas]);

    const resultado = {
      tabelaDisponivel: !resPres.error,
      erro: resPres.error || null,
      sessoes,
      presencas: resPres.data || [],
      registrosCuidado: resCuid.error ? [] : (resCuid.data || []),
      presencasCelula: resCel.error ? [] : (resCel.data || []),
      atualizadoEm: Date.now()
    };

    _cachePainel.set(chave, resultado);
    return resultado;
  } catch (err) {
    return {
      tabelaDisponivel: false,
      erro: err,
      sessoes: [],
      presencas: [],
      registrosCuidado: [],
      presencasCelula: []
    };
  }
}

/**
 * Consulta ultraleve (~<1KB) para o Painel do Membro / Líder exibir botão de Auto Check-in no culto aberto hoje.
 */
export async function buscarCultoAbertoHojeParaMembro(pessoaId) {
  if (!pessoaId) return { sessao: null, jaPresente: false, tabelaDisponivel: true };

  const ontem = dataHojeBrasilia(-1);
  const amanha = dataHojeBrasilia(1);

  try {
    const { data: sessoes, error } = await supabase
      .from('cultos_sessoes')
      .select('id, data_culto, titulo, horario, codigo_checkin, checkin_aberto')
      .eq('checkin_aberto', true)
      .gte('data_culto', ontem)
      .lte('data_culto', amanha)
      .order('data_culto', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(3);

    if (error) {
      return { sessao: null, jaPresente: false, tabelaDisponivel: false };
    }

    if (!sessoes || sessoes.length === 0) {
      return { sessao: null, jaPresente: false, tabelaDisponivel: true };
    }

    const hoje = dataHojeBrasilia();
    const sessaoAlvo = sessoes.find((s) => s.data_culto === hoje) || sessoes[0];

    const { data: pres } = await supabase
      .from('cultos_presencas')
      .select('id, origem')
      .eq('culto_sessao_id', sessaoAlvo.id)
      .eq('pessoa_id', pessoaId)
      .maybeSingle();

    return {
      sessao: sessaoAlvo,
      jaPresente: Boolean(pres?.id),
      origemPresenca: pres?.origem || null,
      tabelaDisponivel: true
    };
  } catch {
    return { sessao: null, jaPresente: false, tabelaDisponivel: false };
  }
}

/**
 * Busca familiares vinculados (cônjuge + filhos/pais em relacoes_familiares) para marcação em 1 toque.
 */
export async function buscarFamiliaresVinculados(pessoaId) {
  if (!pessoaId) return [];
  try {
    const [{ data: pessoaBase }, { data: conjugesReverso }] = await Promise.all([
      supabase
        .from('pessoas')
        .select('id, conjuge_id')
        .eq('id', pessoaId)
        .maybeSingle(),
      supabase
        .from('pessoas')
        .select('id, nome, status')
        .eq('conjuge_id', pessoaId)
    ]);

    const idsPaisReferencia = new Set([String(pessoaId)]);
    const parentescoPorId = new Map();

    if (pessoaBase?.conjuge_id) {
      const cid = String(pessoaBase.conjuge_id);
      idsPaisReferencia.add(cid);
      parentescoPorId.set(cid, 'Cônjuge');
    }
    for (const c of (conjugesReverso || [])) {
      if (c?.id) {
        const cid = String(c.id);
        idsPaisReferencia.add(cid);
        parentescoPorId.set(cid, 'Cônjuge');
      }
    }

    const listaPaisRef = [...idsPaisReferencia];
    const filtroOr = listaPaisRef
      .map((id) => `id_pai_mae.eq.${id},id_filho.eq.${id}`)
      .join(',');

    const { data: relacoes } = await supabase
      .from('relacoes_familiares')
      .select('id_pai_mae, id_filho')
      .or(filtroOr);

    const idsFamilia = new Set(parentescoPorId.keys());
    for (const r of (relacoes || [])) {
      const paiId = r?.id_pai_mae ? String(r.id_pai_mae) : '';
      const filhoId = r?.id_filho ? String(r.id_filho) : '';
      if (paiId && idsPaisReferencia.has(paiId) && filhoId && filhoId !== String(pessoaId)) {
        idsFamilia.add(filhoId);
        if (!parentescoPorId.has(filhoId)) parentescoPorId.set(filhoId, 'Filho(a)');
      }
      if (filhoId === String(pessoaId) && paiId && paiId !== String(pessoaId)) {
        idsFamilia.add(paiId);
        if (!parentescoPorId.has(paiId)) parentescoPorId.set(paiId, 'Pai/Mãe');
      }
    }
    idsFamilia.delete(String(pessoaId));

    if (idsFamilia.size === 0) return [];

    const { data: membrosFam } = await supabase
      .from('pessoas')
      .select('id, nome, status, cargo')
      .in('id', [...idsFamilia]);

    return (membrosFam || [])
      .filter((m) => (m.status || 'ativo').toLowerCase() !== 'excluido')
      .map((m) => ({
        ...m,
        parentesco: parentescoPorId.get(String(m.id)) || 'Familiar'
      }));
  } catch {
    return [];
  }
}

/**
 * Cruza presenças em cultos + células + registros de cuidado pastoral para identificar quem precisa de acompanhamento.
 */
export function calcularTermometroCuidado({
  pessoas = [],
  sessoes = [],
  presencas = [],
  relatoriosCelula = [],
  registrosCuidado = []
}) {
  const hoje = dataHojeBrasilia();
  const limite14d = dataHojeBrasilia(-14);

  const sessoesValidas = [...(sessoes || [])]
    .filter((s) => String(s.data_culto || '') <= hoje)
    .sort((a, b) => String(b.data_culto || '').localeCompare(String(a.data_culto || '')));

  // Agrupa presenças por sessão
  const presentesPorSessao = new Map();
  const presencasPorPessoa = new Map();
  for (const pr of (presencas || [])) {
    const sid = String(pr.culto_sessao_id);
    const pid = String(pr.pessoa_id);
    if (!presentesPorSessao.has(sid)) presentesPorSessao.set(sid, new Set());
    presentesPorSessao.get(sid).add(pid);

    if (!presencasPorPessoa.has(pid)) presencasPorPessoa.set(pid, []);
    presencasPorPessoa.get(pid).push(pr);
  }

  // Última presença em célula por pessoa
  const ultimaCelulaPorPessoa = new Map();
  for (const rel of (relatoriosCelula || [])) {
    const dt = String(rel.data_reuniao || '').slice(0, 10);
    for (const pr of (rel.presencas_relatorio || [])) {
      if (!pr?.presente || !pr?.pessoa_id) continue;
      const pid = String(pr.pessoa_id);
      const prev = ultimaCelulaPorPessoa.get(pid) || '';
      if (dt > prev) ultimaCelulaPorPessoa.set(pid, dt);
    }
  }

  // Último registro de cuidado pastoral por pessoa
  const cuidadoPorPessoa = new Map();
  for (const reg of (registrosCuidado || [])) {
    const pid = String(reg.pessoa_id);
    if (!cuidadoPorPessoa.has(pid)) {
      cuidadoPorPessoa.set(pid, reg);
    }
  }

  const sessaoPorId = new Map(sessoesValidas.map((s) => [String(s.id), s]));

  const membrosAtivos = (pessoas || []).filter((p) => {
    const st = String(p.status || 'ativo').toLowerCase().trim();
    return st === 'ativo' || st === '' || st === 'membro';
  });

  return membrosAtivos
    .map((pessoa) => {
      const pid = String(pessoa.id);
      let faltasSeguidas = 0;

      for (const sessao of sessoesValidas) {
        const setSessao = presentesPorSessao.get(String(sessao.id));
        if (setSessao && setSessao.has(pid)) {
          break;
        }
        faltasSeguidas += 1;
      }

      const listaPresPessoa = presencasPorPessoa.get(pid) || [];
      let ultimaDataCulto = '';
      for (const pr of listaPresPessoa) {
        const s = sessaoPorId.get(String(pr.culto_sessao_id));
        if (s?.data_culto && s.data_culto > ultimaDataCulto) {
          ultimaDataCulto = s.data_culto;
        }
      }

      const ultimaDataCelula = ultimaCelulaPorPessoa.get(pid) || '';
      const presenteCelulaRecente = Boolean(ultimaDataCelula && ultimaDataCelula >= limite14d);
      const ultimoCuidado = cuidadoPorPessoa.get(pid) || null;

      let nivel = 'regular'; // 'vermelho' | 'amarelo' | 'celula_ativa' | 'regular'
      if (sessoesValidas.length >= 2) {
        if (faltasSeguidas >= 3) {
          nivel = presenteCelulaRecente ? 'celula_ativa' : 'vermelho';
        } else if (faltasSeguidas === 2) {
          nivel = presenteCelulaRecente ? 'celula_ativa' : 'amarelo';
        }
      }

      return {
        pessoa,
        nivel,
        faltasSeguidas,
        totalPresencasPeriodo: listaPresPessoa.length,
        totalSessoesPeriodo: sessoesValidas.length,
        ultimaDataCulto,
        ultimaDataCelula,
        presenteCelulaRecente,
        ultimoCuidado
      };
    })
    .sort((a, b) => {
      const peso = { vermelho: 0, amarelo: 1, celula_ativa: 2, regular: 3 };
      const diffPeso = peso[a.nivel] - peso[b.nivel];
      if (diffPeso !== 0) return diffPeso;
      const diffFaltas = b.faltasSeguidas - a.faltasSeguidas;
      if (diffFaltas !== 0) return diffFaltas;
      return String(a.pessoa.nome || '').localeCompare(String(b.pessoa.nome || ''), 'pt-BR');
    });
}
