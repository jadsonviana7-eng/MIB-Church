import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export const MODULOS_AGENTE = [
  'pessoas',
  'celulas',
  'ministerial',
  'escolas',
  'agenda',
  'utilitarios',
  'social',
  'whatsapp'
];

const PADROES_BLOQUEADOS_FINANCEIRO = /financ|conta|transac|categoria_financ|carne|receita|despesa|dizim|oferta_financeir/i;

export function hashChaveApi(chavePlana) {
  return crypto.createHash('sha256').update(String(chavePlana || '').trim()).digest('hex');
}

function normalizarDigitosTelefone(telefone) {
  let d = String(telefone || '').replace(/\D/g, '');
  if (d.startsWith('55') && d.length >= 12) {
    d = d.slice(2);
  }
  return d;
}

function telefonesCorrespondem(telA, telB) {
  const a = normalizarDigitosTelefone(telA);
  const b = normalizarDigitosTelefone(telB);
  if (!a || !b) return false;
  if (a === b) return true;
  // Tolerância para dígito 9 opcional em celulares BR (últimos 8 dígitos + DDD)
  if (a.length >= 10 && b.length >= 10) {
    const dddA = a.slice(0, 2);
    const dddB = b.slice(0, 2);
    if (dddA === dddB && a.slice(-8) === b.slice(-8)) {
      return true;
    }
  }
  return false;
}

function extrairTokenRequisicao(headers = {}) {
  const auth = String(headers.authorization || headers.Authorization || '').trim();
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const xKey = String(headers['x-api-key'] || headers['X-Api-Key'] || '').trim();
  return xKey || '';
}

function extrairTelefoneRemetente(headers = {}, query = {}, body = {}) {
  return String(
    headers['x-whatsapp-sender'] ||
      headers['x-sender-phone'] ||
      query?.telefone_remetente ||
      query?.remetente ||
      body?.telefone_remetente ||
      body?.remetente ||
      ''
  ).trim();
}

function gerarEspecificacaoOpenAPI(baseUrl = '') {
  return {
    openapi: '3.1.0',
    info: {
      title: 'MIB Church — API do Agente de IA (WhatsApp / Muse)',
      version: '1.0.0',
      description:
        'API autenticada por chave Bearer com controle manual por módulo e restrição exclusiva para Pastor/Admin. O módulo Financeiro e operações de exclusão são bloqueados no servidor.'
    },
    servers: baseUrl ? [{ url: baseUrl }] : [{ url: '/' }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'MIB-API-KEY'
        }
      }
    },
    paths: {
      '/api/agente': {
        get: {
          summary: 'Consultar dados de um módulo autorizado',
          parameters: [
            {
              name: 'modulo',
              in: 'query',
              required: true,
              schema: {
                type: 'string',
                enum: ['sistema', ...MODULOS_AGENTE]
              }
            },
            {
              name: 'acao',
              in: 'query',
              required: false,
              schema: { type: 'string' },
              description:
                'Ex.: status, monitoramento (sistema); listar, aniversariantes, resumo, frequencia_cultos (pessoas); listar, reunioes, estudos (celulas); ministerios, escalas, repertorio (ministerial); resumo, cursos, alunos, aulas, avaliacoes (escolas); eventos, avisos (agenda); oracoes, visitantes (utilitarios); vaquinhas, beneficiarios (social); status, grupos, mensagens_recebidas (whatsapp)'
            },
            { name: 'busca', in: 'query', schema: { type: 'string' } },
            { name: 'turma_id', in: 'query', schema: { type: 'string' }, description: 'Opcional: filtra alunos, aulas ou avaliações por turma.' },
            { name: 'desde', in: 'query', schema: { type: 'string' }, description: 'Data/hora ISO para filtrar novidades no monitoramento ou mensagens_recebidas.' },
            { name: 'apenas_nao_lidas', in: 'query', schema: { type: 'string' }, description: 'Em whatsapp/mensagens_recebidas: "1" para retornar apenas mensagens com lida_pela_ester=false.' },
            { name: 'apenas_nao_respondidas', in: 'query', schema: { type: 'string' }, description: 'Em whatsapp/mensagens_recebidas: "1" para filtrar apenas respondida=false.' },
            { name: 'telefone', in: 'query', schema: { type: 'string' }, description: 'Opcional: filtra mensagens_recebidas por número remetente.' },
            { name: 'incluir_grupos', in: 'query', schema: { type: 'string' }, description: 'Em whatsapp/mensagens_recebidas: "1" para incluir grupos (por padrão só individuais).' },
            { name: 'horas', in: 'query', schema: { type: 'integer', default: 2 }, description: 'Janela de horas retroativa para monitoramento (padrão 2h).' },
            { name: 'limite', in: 'query', schema: { type: 'integer', default: 25 } },
            {
              name: 'x-whatsapp-sender',
              in: 'header',
              required: false,
              schema: { type: 'string' },
              description: 'Telefone WhatsApp do Pastor/Admin solicitante para validação na whitelist.'
            }
          ],
          responses: {
            200: { description: 'Consulta realizada com sucesso.' },
            401: { description: 'Chave API ausente ou inválida.' },
            403: { description: 'Módulo desativado, financeiro bloqueado ou remetente não autorizado.' }
          }
        },
        post: {
          summary: 'Executar ação de criação/registro em um módulo com permissão leitura_escrita',
          parameters: [
            {
              name: 'modulo',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: MODULOS_AGENTE }
            },
            {
              name: 'acao',
              in: 'query',
              required: false,
              schema: { type: 'string' }
            }
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    modulo: { type: 'string' },
                    acao: { type: 'string' },
                    telefone_remetente: { type: 'string' },
                    dados: {
                      type: 'object',
                      description:
                        'Para modulo=whatsapp: acao=enviar ou enviar_midia (envie "telefone"/"pessoa_id"/"grupo_jid" + "mensagem" ou "tipo": "imagem"|"audio"|"voz"|"pdf"|"video" + "url"/"base64", opcional "responder_a" com message_id original); acao=marcar_mensagem ("id" ou "ids", "lida_pela_ester", "respondida", "resposta_texto"); acao=enviar_localizacao; acao=enviar_enquete; acao=enviar_aniversariantes_hoje. Para lote (até 20): array "mensagens".'
                    }
                  }
                }
              }
            }
          },
          responses: {
            200: { description: 'Registro criado/atualizado com sucesso.' },
            403: { description: 'Módulo sem permissão de escrita ou bloqueado.' }
          }
        }
      }
    }
  };
}

async function registrarLogAgente(supabase, payload) {
  try {
    await supabase.from('agente_api_logs').insert([payload]);
  } catch (err) {
    console.warn('Falha ao gravar log da API do agente:', err?.message || err);
  }
}

function obterUrlServidorWhatsAppPublica(env, bridgeRow) {
  const candidata = String(env?.WHATSAPP_SERVER_URL || bridgeRow?.config?.serverUrl || '')
    .trim()
    .replace(/\/+$/, '');
  if (!candidata) return '';
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(candidata)) return '';
  return candidata;
}

async function fetchStatusHttpComTimeout(url, timeoutMs = 8500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function calcularResumoFrequenciaCultosAgente(supabase, limite = 25) {
  const agora = new Date();
  const hoje = agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const dt45 = new Date(agora.getTime() - 45 * 24 * 60 * 60 * 1000)
    .toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const dt14 = new Date(agora.getTime() - 14 * 24 * 60 * 60 * 1000)
    .toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

  try {
    const { data: sessoesRaw, error: errSess } = await supabase
      .from('cultos_sessoes')
      .select('id, data_culto, titulo, horario, checkin_aberto')
      .gte('data_culto', dt45)
      .lte('data_culto', hoje)
      .order('data_culto', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(20);

    if (errSess) {
      return { disponivel: false, motivo: 'Tabelas de presença em cultos ainda não ativadas.' };
    }

    const sessoes = sessoesRaw || [];
    if (sessoes.length === 0) {
      return {
        disponivel: true,
        cultos_analisados: 0,
        ultimo_culto: null,
        ausentes_prioridade_alta: [],
        ausentes_atencao: [],
        ativos_na_celula_mesmo_faltando_culto: 0
      };
    }

    const sessaoIds = sessoes.map((s) => s.id);
    const [
      { data: presencasRaw },
      { data: pessoasAtivas },
      { data: relCelRaw },
      { data: cuidadosRaw },
      { data: celulasRaw }
    ] = await Promise.all([
      supabase
        .from('cultos_presencas')
        .select('culto_sessao_id, pessoa_id, origem')
        .in('culto_sessao_id', sessaoIds),
      supabase
        .from('pessoas')
        .select('id, nome, telefone, celula_id, status')
        .eq('status', 'ativo'),
      supabase
        .from('relatorios_celula')
        .select('data_reuniao, presencas_relatorio(pessoa_id, presente)')
        .gte('data_reuniao', dt14),
      supabase
        .from('cuidado_pastoral_registros')
        .select('pessoa_id, motivo_suspeito, status, data_contato, observacao')
        .order('created_at', { ascending: false })
        .limit(120),
      supabase
        .from('celulas')
        .select('id, nome')
    ]);

    const presentesPorSessao = new Map();
    const ultimoCultoPorPessoa = new Map();
    const sessaoDataPorId = new Map(sessoes.map((s) => [String(s.id), s.data_culto]));

    for (const pr of (presencasRaw || [])) {
      const sid = String(pr.culto_sessao_id);
      const pid = String(pr.pessoa_id);
      if (!presentesPorSessao.has(sid)) presentesPorSessao.set(sid, new Set());
      presentesPorSessao.get(sid).add(pid);

      const dt = sessaoDataPorId.get(sid) || '';
      if (dt > (ultimoCultoPorPessoa.get(pid) || '')) ultimoCultoPorPessoa.set(pid, dt);
    }

    const presentesCelula14d = new Set();
    for (const rel of (relCelRaw || [])) {
      for (const p of (rel.presencas_relatorio || [])) {
        if (p?.presente && p?.pessoa_id) presentesCelula14d.add(String(p.pessoa_id));
      }
    }

    const ultimoCuidadoPorPessoa = new Map();
    for (const c of (cuidadosRaw || [])) {
      const pid = String(c.pessoa_id);
      if (!ultimoCuidadoPorPessoa.has(pid)) ultimoCuidadoPorPessoa.set(pid, c);
    }

    const celulaNomePorId = new Map((celulasRaw || []).map((c) => [String(c.id), c.nome]));

    const ultSessao = sessoes[0];
    const presUltSessao = (presencasRaw || []).filter((p) => String(p.culto_sessao_id) === String(ultSessao.id));

    const alta = [];
    const atencao = [];
    let ativosCelulaCount = 0;

    if (sessoes.length >= 2) {
      for (const m of (pessoasAtivas || [])) {
        const pid = String(m.id);
        let faltas = 0;
        for (const s of sessoes) {
          const set = presentesPorSessao.get(String(s.id));
          if (set && set.has(pid)) break;
          faltas += 1;
        }
        if (faltas < 2) continue;

        const foiCelula = presentesCelula14d.has(pid);
        if (foiCelula) {
          ativosCelulaCount += 1;
          continue;
        }

        const item = {
          pessoa_id: m.id,
          nome: m.nome,
          telefone: m.telefone || null,
          celula: m.celula_id ? (celulaNomePorId.get(String(m.celula_id)) || null) : null,
          faltas_seguidas_culto: faltas,
          ultimo_culto_presente: ultimoCultoPorPessoa.get(pid) || null,
          ultimo_cuidado: ultimoCuidadoPorPessoa.get(pid) || null
        };

        if (faltas >= 3) alta.push(item);
        else atencao.push(item);
      }
    }

    return {
      disponivel: true,
      cultos_analisados: sessoes.length,
      ultimo_culto: {
        id: ultSessao.id,
        titulo: ultSessao.titulo,
        data_culto: ultSessao.data_culto,
        presentes_total: presUltSessao.length,
        por_origem: {
          auto_checkin: presUltSessao.filter((p) => p.origem === 'auto_checkin').length,
          qr_carteirinha: presUltSessao.filter((p) => p.origem === 'qr_carteirinha').length,
          recepcao: presUltSessao.filter((p) => p.origem === 'recepcao' || p.origem === 'familia').length
        }
      },
      ausentes_prioridade_alta: alta.slice(0, limite),
      ausentes_atencao: atencao.slice(0, limite),
      ativos_na_celula_mesmo_faltando_culto: ativosCelulaCount
    };
  } catch (err) {
    return { disponivel: false, erro: err?.message || String(err) };
  }
}

async function executarLeituraModulo(supabase, modulo, acao, query, env = {}) {
  const limite = Math.min(100, Math.max(1, Number(query?.limite) || 25));
  const busca = String(query?.busca || '').trim();

  switch (modulo) {
    case 'pessoas': {
      if (acao === 'resumo') {
        const { data, error } = await supabase
          .from('pessoas')
          .select('id, status, cargo, genero, celula_id, permissao')
          .neq('status', 'excluido');
        if (error) throw error;
        const ativos = (data || []).filter((p) => p.status !== 'inativo' && p.status !== 'pendente');
        return {
          total_ativos: ativos.length,
          em_celulas: ativos.filter((p) => !!p.celula_id).length,
          pendentes: (data || []).filter((p) => p.status === 'pendente').length
        };
      }

      if (acao === 'aniversariantes') {
        const mesAlvo = Math.min(12, Math.max(1, Number(query?.mes) || (new Date().getMonth() + 1)));
        const { data, error } = await supabase
          .from('pessoas')
          .select('id, nome, telefone, data_nascimento, cargo, celula_id')
          .eq('status', 'ativo')
          .not('data_nascimento', 'is', null);
        if (error) throw error;
        const filtrados = (data || []).filter((p) => {
          const partes = String(p.data_nascimento || '').split('-');
          return Number(partes[1]) === mesAlvo;
        });
        return { mes: mesAlvo, total: filtrados.length, aniversariantes: filtrados.slice(0, limite) };
      }

      if (acao === 'frequencia_cultos' || acao === 'ausentes_cultos' || acao === 'cuidado_pastoral') {
        return await calcularResumoFrequenciaCultosAgente(supabase, limite);
      }

      // Padrão: listar / buscar (sem expor CPF/RG por segurança)
      let req = supabase
        .from('pessoas')
        .select('id, nome, telefone, email, cargo, atuacao, genero, estado_civil, data_nascimento, celula_id, zona_id, status, permissao, batizado_aguas')
        .neq('status', 'excluido')
        .order('nome', { ascending: true })
        .limit(limite);

      if (busca) {
        req = req.ilike('nome', `%${busca}%`);
      }
      if (query?.celula_id) {
        req = req.eq('celula_id', String(query.celula_id));
      }
      const { data, error } = await req;
      if (error) throw error;
      return { total: (data || []).length, pessoas: data || [] };
    }

    case 'celulas': {
      if (acao === 'reunioes') {
        let req = supabase
          .from('relatorios_celula')
          .select('id, celula_id, data_reuniao, visitantes_presentes, oferta, observacoes, celulas(nome)')
          .order('data_reuniao', { ascending: false })
          .limit(limite);
        if (query?.celula_id) req = req.eq('celula_id', String(query.celula_id));
        const { data, error } = await req;
        if (error) throw error;
        return { total: (data || []).length, reunioes: data || [] };
      }

      if (acao === 'estudos') {
        const [{ data: estudos, error: e1 }, { data: liberacoes, error: e2 }] = await Promise.all([
          supabase
            .from('estudos_celula')
            .select('id, numero_sequencial, titulo, referencia_biblica, resumo, data_postagem, ativo')
            .order('numero_sequencial', { ascending: false })
            .limit(limite),
          supabase
            .from('estudos_celula_liberacoes')
            .select('celula_id, estudo_id, liberado_em')
            .order('liberado_em', { ascending: false })
            .limit(50)
        ]);
        if (e1) throw e1;
        return { estudos: estudos || [], liberacoes: e2 ? [] : (liberacoes || []) };
      }

      let req = supabase
        .from('celulas')
        .select('id, nome, dia_semana, horario, faixa_etaria, genero, bairro, endereco, numero, lider_id, co_lider_id, zona_id')
        .order('nome', { ascending: true })
        .limit(limite);
      if (busca) req = req.ilike('nome', `%${busca}%`);
      const { data, error } = await req;
      if (error) throw error;
      return { total: (data || []).length, celulas: data || [] };
    }

    case 'ministerial': {
      if (acao === 'escalas') {
        let req = supabase
          .from('escalas')
          .select('id, status, justificativa, pessoa_id, ministerio_id, funcao_id, evento_id, created_at, pessoas:pessoa_id(id, nome), ministerios(id, nome), ministerio_funcoes(id, nome), eventos_ministeriais(id, titulo, data_evento)')
          .order('created_at', { ascending: false })
          .limit(limite);
        if (query?.ministerio_id) req = req.eq('ministerio_id', String(query.ministerio_id));
        if (query?.status) req = req.eq('status', String(query.status));
        const { data, error } = await req;
        if (error) throw error;
        return { total: (data || []).length, escalas: data || [] };
      }

      if (acao === 'repertorio') {
        const { data, error } = await supabase
          .from('repertorio_cultos')
          .select('id, evento_id, tema_culto, observacoes_gerais, musicas, updated_at')
          .order('updated_at', { ascending: false })
          .limit(limite);
        if (error) throw error;
        return { total: (data || []).length, repertorios: data || [] };
      }

      const { data, error } = await supabase
        .from('ministerios')
        .select('id, nome, descricao, lider_id')
        .order('nome', { ascending: true })
        .limit(limite);
      if (error) throw error;
      return { total: (data || []).length, ministerios: data || [] };
    }

    case 'escolas': {
      const limiteEscolas = Math.min(200, Math.max(1, Number(query?.limite) || (query?.turma_id ? 100 : 25)));
      const turmaIdFiltro = query?.turma_id ? String(query.turma_id).trim() : '';

      if (acao === 'alunos') {
        let req = supabase
          .from('alunos_turmas')
          .select('id, turma_id, status, alunos(id, pessoa_id, pessoas(nome, telefone)), turmas(nome, escolas(nome))')
          .limit(limiteEscolas);
        if (turmaIdFiltro) req = req.eq('turma_id', turmaIdFiltro);
        const { data, error } = await req;
        if (error) throw error;
        let listaAlunos = data || [];
        if (busca) {
          const b = busca.toLowerCase();
          listaAlunos = listaAlunos.filter((a) => String(a?.alunos?.pessoas?.nome || '').toLowerCase().includes(b));
        }
        return { total: listaAlunos.length, alunos: listaAlunos };
      }

      if (acao === 'aulas') {
        let discIdsFiltro = null;
        if (turmaIdFiltro) {
          const { data: tdRows } = await supabase
            .from('turmas_disciplinas')
            .select('id')
            .eq('turma_id', turmaIdFiltro);
          discIdsFiltro = (tdRows || []).map((r) => r.id);
          if (discIdsFiltro.length === 0) return { total: 0, aulas: [] };
        }

        let req = supabase
          .from('aulas')
          .select('id, data_aula, conteudo_proposto, observacoes, turma_disciplina_id, turmas_disciplinas(turma_id, disciplinas(nome))')
          .order('data_aula', { ascending: false })
          .limit(limiteEscolas);
        if (discIdsFiltro) req = req.in('turma_disciplina_id', discIdsFiltro);
        const { data, error } = await req;
        if (error) throw error;
        return { total: (data || []).length, aulas: data || [] };
      }

      if (acao === 'avaliacoes' || acao === 'notas') {
        let discIdsFiltro = null;
        if (turmaIdFiltro) {
          const { data: tdRows } = await supabase
            .from('turmas_disciplinas')
            .select('id')
            .eq('turma_id', turmaIdFiltro);
          discIdsFiltro = (tdRows || []).map((r) => r.id);
          if (discIdsFiltro.length === 0) {
            return { total: 0, avaliacoes_itens: [], notas_detalhadas: [], notas_consolidadas: [] };
          }
        }

        let reqItens = supabase
          .from('avaliacoes_itens')
          .select('id, turma_disciplina_id, nome, peso, ordem, data_avaliacao, turmas_disciplinas(turma_id, disciplinas(nome))')
          .order('ordem', { ascending: true })
          .limit(100);
        if (discIdsFiltro) reqItens = reqItens.in('turma_disciplina_id', discIdsFiltro);

        let reqConsolidadas = supabase
          .from('avaliacoes')
          .select('id, turma_disciplina_id, aluno_id, nota, observacao, created_at, alunos(id, pessoa_id, pessoas(nome)), turmas_disciplinas(turma_id, disciplinas(nome))')
          .order('created_at', { ascending: false })
          .limit(limiteEscolas);
        if (discIdsFiltro) reqConsolidadas = reqConsolidadas.in('turma_disciplina_id', discIdsFiltro);

        const [{ data: itensData, error: errItens }, { data: consolidadasData, error: errCons }] = await Promise.all([
          reqItens,
          reqConsolidadas
        ]);
        if (errCons) throw errCons;

        let itens = errItens ? [] : (itensData || []);
        const buscaLower = busca.toLowerCase();
        if (buscaLower && itens.length > 0) {
          const itensFiltrados = itens.filter((it) =>
            String(it.nome || '').toLowerCase().includes(buscaLower) ||
            String(it.turmas_disciplinas?.disciplinas?.nome || '').toLowerCase().includes(buscaLower)
          );
          if (itensFiltrados.length > 0) {
            itens = itensFiltrados;
          }
        }

        let notasDetalhadas = [];
        const itemIds = itens.map((it) => it.id).filter(Boolean);
        if (itemIds.length > 0 || !turmaIdFiltro) {
          let reqNotas = supabase
            .from('alunos_avaliacoes_notas')
            .select('id, avaliacao_item_id, aluno_id, nota, observacao, updated_at, alunos(id, pessoa_id, pessoas(nome)), avaliacoes_itens(id, nome, peso, ordem, turma_disciplina_id, turmas_disciplinas(turma_id, disciplinas(nome)))')
            .order('updated_at', { ascending: false })
            .limit(limiteEscolas);
          if (itemIds.length > 0) reqNotas = reqNotas.in('avaliacao_item_id', itemIds);

          const { data: notasData, error: errNotas } = await reqNotas;
          if (!errNotas && Array.isArray(notasData)) {
            notasDetalhadas = notasData.map((n) => ({
              id: n.id,
              aluno_id: n.aluno_id,
              aluno: n.alunos?.pessoas?.nome || 'Aluno',
              disciplina: n.avaliacoes_itens?.turmas_disciplinas?.disciplinas?.nome || 'Módulo',
              avaliacao: n.avaliacoes_itens?.nome || 'Avaliação',
              avaliacao_item_id: n.avaliacao_item_id,
              peso: n.avaliacoes_itens?.peso ?? 1,
              nota: n.nota,
              observacao: n.observacao || null,
              atualizado_em: n.updated_at || null
            }));

            if (buscaLower) {
              notasDetalhadas = notasDetalhadas.filter((n) =>
                n.avaliacao.toLowerCase().includes(buscaLower) ||
                n.disciplina.toLowerCase().includes(buscaLower) ||
                n.aluno.toLowerCase().includes(buscaLower)
              );
            }
          }
        }

        const notasConsolidadas = (consolidadasData || []).map((c) => ({
          id: c.id,
          aluno_id: c.aluno_id,
          aluno: c.alunos?.pessoas?.nome || 'Aluno',
          disciplina: c.turmas_disciplinas?.disciplinas?.nome || 'Módulo',
          nota_media: c.nota,
          observacao: c.observacao || null,
          created_at: c.created_at
        }));

        return {
          total_itens: itens.length,
          total_notas_detalhadas: notasDetalhadas.length,
          total_notas_consolidadas: notasConsolidadas.length,
          avaliacoes_itens: itens,
          notas_detalhadas: notasDetalhadas,
          notas_consolidadas: notasConsolidadas
        };
      }

      const [{ data: escolas, error: e1 }, { data: turmas, error: e2 }] = await Promise.all([
        supabase.from('escolas').select('id, nome, descricao').order('nome', { ascending: true }),
        supabase.from('turmas').select('id, nome, escola_id, status, ano_letivo').order('nome', { ascending: true })
      ]);
      if (e1) throw e1;
      return { escolas: escolas || [], turmas: e2 ? [] : (turmas || []) };
    }

    case 'agenda': {
      if (acao === 'avisos') {
        const { data, error } = await supabase
          .from('mural_avisos')
          .select('id, titulo, subtitulo, ativo, prioridade, data_expiracao, link_externo')
          .eq('ativo', true)
          .order('prioridade', { ascending: false })
          .limit(limite);
        if (error) throw error;
        return { total: (data || []).length, avisos: data || [] };
      }

      let req = supabase
        .from('agenda_eventos')
        .select('id, titulo, subtitulo, descricao, data_inicio, data_fim, local_nome, tipo, vagas, valor_tipo')
        .order('data_inicio', { ascending: true })
        .limit(limite);
      if (String(query?.futuros || '') === 'true') {
        req = req.gte('data_inicio', new Date().toISOString().split('T')[0]);
      }
      const { data, error } = await req;
      if (error) throw error;
      return { total: (data || []).length, eventos: data || [] };
    }

    case 'utilitarios': {
      if (acao === 'visitantes') {
        const { data, error } = await supabase
          .from('visitantes_culto')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(limite);
        if (error) throw error;
        return { total: (data || []).length, visitantes: data || [] };
      }

      const { data, error } = await supabase
        .from('pedidos_oracao')
        .select('id, pedido, urgente, pessoa_id, created_at, pessoas(nome)')
        .order('created_at', { ascending: false })
        .limit(limite);
      if (error) throw error;
      return { total: (data || []).length, pedidos_oracao: data || [] };
    }

    case 'social': {
      if (acao === 'beneficiarios') {
        const { data, error } = await supabase
          .from('social_beneficiarios')
          .select('*')
          .limit(limite);
        if (error) throw error;
        return { total: (data || []).length, beneficiarios: data || [] };
      }

      const [{ data: vaquinhas, error: e1 }, { data: alimentos, error: e2 }] = await Promise.all([
        supabase
          .from('social_vaquinhas')
          .select('id, titulo, resumo, meta_valor, valor_arrecadado, status, visibilidade_publica')
          .limit(limite),
        supabase
          .from('social_lista_alimentos_itens')
          .select('id, nome, categoria, quantidade_meta, quantidade_doada, unidade')
          .limit(limite)
      ]);
      if (e1) throw e1;
      return { vaquinhas: vaquinhas || [], lista_alimentos: e2 ? [] : (alimentos || []) };
    }

    case 'whatsapp': {
      if (acao === 'mensagens_recebidas') {
        const limiteMsg = Math.max(1, Math.min(100, Number(query?.limite) || 25));
        const apenasNaoLidas = ['1', 'true', 'sim'].includes(String(query?.apenas_nao_lidas || '').toLowerCase());
        const apenasNaoRespondidas = ['1', 'true', 'sim'].includes(String(query?.apenas_nao_respondidas || '').toLowerCase());
        const incluirGrupos = ['1', 'true', 'sim'].includes(String(query?.incluir_grupos || '').toLowerCase());
        const telFiltroDigits = String(query?.telefone || '').replace(/\D/g, '');

        let reqInbox = supabase
          .from('whatsapp_mensagens_recebidas')
          .select(
            'id, message_id, telefone, nome_contato, pessoa_id, grupo_jid, grupo_nome, tipo, texto, midia_url, recebida_em, lida_pela_ester, respondida, respondida_por, ia_categoria, ia_sugestao_resposta, resposta_texto, respondida_em'
          )
          .order('recebida_em', { ascending: false })
          .limit(limiteMsg);

        if (query?.desde) {
          const dtDesde = new Date(String(query.desde));
          if (!Number.isNaN(dtDesde.getTime())) {
            reqInbox = reqInbox.gt('recebida_em', dtDesde.toISOString());
          }
        }
        if (apenasNaoLidas) {
          reqInbox = reqInbox.eq('lida_pela_ester', false);
        }
        if (apenasNaoRespondidas) {
          reqInbox = reqInbox.eq('respondida', false);
        }
        if (!incluirGrupos) {
          reqInbox = reqInbox.is('grupo_jid', null);
        }
        if (telFiltroDigits.length >= 4) {
          reqInbox = reqInbox.ilike('telefone', `%${telFiltroDigits.slice(-8)}%`);
        }

        const { data: msgs, error: errInbox } = await reqInbox;
        if (errInbox) {
          if (/whatsapp_mensagens_recebidas|42P01|does not exist|Could not find the table/i.test(String(errInbox.message || ''))) {
            throw Object.assign(
              new Error('Tabela whatsapp_mensagens_recebidas ainda não criada. Execute supabase/add-whatsapp-mensagens-recebidas.sql no Supabase.'),
              { statusCode: 503 }
            );
          }
          throw errInbox;
        }

        return {
          total: (msgs || []).length,
          mensagens: msgs || []
        };
      }

      const { data: row, error } = await supabase
        .from('whatsapp_bridge_mib')
        .select('bridge_status, pending_cmd, config, updated_at')
        .eq('id', 1)
        .maybeSingle();

      const serverUrl = obterUrlServidorWhatsAppPublica(env, row);
      const bs = row?.bridge_status || {};
      const recente = bs.heartbeat && (Date.now() - bs.heartbeat) < 12 * 60 * 1000;
      const conectadoBridge = Boolean(!error && recente && bs.connected);

      if (acao === 'grupos' || acao === 'listar_grupos') {
        if (serverUrl) {
          const force = String(query?.atualizar || query?.refresh || '') === 'true';
          const httpGroups = await fetchStatusHttpComTimeout(`${serverUrl}/groups${force ? '?refresh=true' : ''}`, 8500);
          if (httpGroups && httpGroups.ok && Array.isArray(httpGroups.groups)) {
            return { total: httpGroups.groups.length, grupos: httpGroups.groups, canal: 'http_direto' };
          }
        }
        if (!conectadoBridge) {
          throw Object.assign(
            new Error('WhatsApp da igreja desconectado para listar grupos.'),
            { statusCode: 503 }
          );
        }
        const cmdId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await supabase
          .from('whatsapp_bridge_mib')
          .upsert({ id: 1, pending_cmd: { id: cmdId, action: 'list-groups', forceRefresh: true, status: 'pending', createdAt: Date.now() }, updated_at: new Date().toISOString() }, { onConflict: 'id' });
        for (let t = 0; t < 6; t++) {
          await new Promise((r) => setTimeout(r, 1100));
          const { data: chk } = await supabase.from('whatsapp_bridge_mib').select('pending_cmd').eq('id', 1).maybeSingle();
          if (chk?.pending_cmd?.id === cmdId && chk.pending_cmd.status === 'done') {
            const groups = chk.pending_cmd.result?.groups || [];
            return { total: groups.length, grupos: groups, canal: 'ponte_supabase' };
          }
          if (chk?.pending_cmd?.id === cmdId && chk.pending_cmd.status === 'error') {
            throw Object.assign(new Error(chk.pending_cmd.error || 'Erro ao listar grupos.'), { statusCode: 502 });
          }
        }
        throw Object.assign(new Error('Tempo limite ao listar grupos pela ponte.'), { statusCode: 504 });
      }

      if (conectadoBridge) {
        return {
          conectado: true,
          status_conexao: bs.status || 'connected',
          numero_igreja: bs.user?.id || null,
          nome_igreja_whatsapp: bs.user?.name || null,
          fila_ocupada: row?.pending_cmd?.status === 'pending' || row?.pending_cmd?.status === 'processing',
          canal: 'ponte_supabase',
          ultimo_batimento: bs.heartbeat ? new Date(bs.heartbeat).toISOString() : null
        };
      }

      // Fallback HTTP direto quando o servidor público (ex: Render) está configurado mas sem heartbeat na ponte Supabase
      if (serverUrl) {
        const httpStatus = await fetchStatusHttpComTimeout(`${serverUrl}/status`, 8500);
        if (httpStatus && httpStatus.ok !== false) {
          const conectadoHttp = Boolean(httpStatus.connected);
          return {
            conectado: conectadoHttp,
            status_conexao: httpStatus.status || (conectadoHttp ? 'connected' : 'disconnected'),
            numero_igreja: conectadoHttp ? (httpStatus.user?.id || null) : null,
            nome_igreja_whatsapp: conectadoHttp ? (httpStatus.user?.name || null) : null,
            fila_ocupada: false,
            canal: 'http_direto',
            servidor_url: serverUrl
          };
        }
      }

      if (error && !serverUrl) {
        return {
          conectado: false,
          status_conexao: 'nao_configurado',
          mensagem: 'Tabela whatsapp_bridge_mib não encontrada no Supabase e WHATSAPP_SERVER_URL não configurada.'
        };
      }

      return {
        conectado: false,
        status_conexao: recente ? (bs.status || 'disconnected') : 'offline',
        numero_igreja: null,
        nome_igreja_whatsapp: null,
        fila_ocupada: row?.pending_cmd?.status === 'pending' || row?.pending_cmd?.status === 'processing',
        ultimo_batimento: bs.heartbeat ? new Date(bs.heartbeat).toISOString() : null
      };
    }

    default:
      throw Object.assign(new Error(`Módulo '${modulo}' não suportado.`), { statusCode: 400 });
  }
}

function inferirTipoMidia(dados = {}, url = '', fileName = '', mimetype = '') {
  const bruto = String(dados?.tipo || dados?.mediaType || dados?.media_type || '').toLowerCase().trim();
  if (['imagem', 'image', 'foto', 'img'].includes(bruto)) return 'image';
  if (['voz', 'voice', 'ptt'].includes(bruto)) return 'voz';
  if (['audio', 'áudio'].includes(bruto)) return 'audio';
  if (['video', 'vídeo'].includes(bruto)) return 'video';
  if (['pdf', 'documento', 'document', 'arquivo', 'file'].includes(bruto)) return 'document';

  const mimeLower = String(mimetype || '').toLowerCase();
  if (mimeLower.startsWith('image/')) return 'image';
  if (mimeLower.startsWith('audio/')) return 'audio';
  if (mimeLower.startsWith('video/')) return 'video';
  if (mimeLower.includes('pdf') || mimeLower.startsWith('application/')) return 'document';

  const alvo = `${url} ${fileName}`.toLowerCase();
  if (/\.(png|jpe?g|webp|gif)(\?|$)/i.test(alvo)) return 'image';
  if (/\.(ogg|opus|mp3|m4a|wav|aac)(\?|$)/i.test(alvo)) return 'audio';
  if (/\.(mp4|mov|webm)(\?|$)/i.test(alvo)) return 'video';
  if (/\.(pdf|docx?|xlsx?|pptx?|txt)(\?|$)/i.test(alvo) || dados?.pdfBase64) return 'document';

  return 'document';
}

function validarUrlMidiaPublica(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function prepararItensEnvioWhatsApp(supabase, dados = {}) {
  const entradaBruta = [];

  if (Array.isArray(dados?.mensagens)) {
    dados.mensagens.forEach((m) => entradaBruta.push(m));
  } else if (Array.isArray(dados?.destinatarios)) {
    const textoPadrao = String(dados?.mensagem || dados?.text || dados?.legenda || dados?.caption || '').trim();
    const mediaUrlPadrao = String(dados?.url || dados?.mediaUrl || dados?.media_url || dados?.arquivo_url || '').trim();
    const base64Padrao = String(dados?.base64 || dados?.pdfBase64 || dados?.arquivo_base64 || '').trim();
    dados.destinatarios.forEach((d) => {
      if (typeof d === 'string') {
        entradaBruta.push({
          telefone: d,
          mensagem: textoPadrao,
          tipo: dados?.tipo || dados?.mediaType,
          url: mediaUrlPadrao,
          base64: base64Padrao,
          fileName: dados?.nome_arquivo || dados?.fileName,
          mimetype: dados?.mimetype,
          ptt: dados?.ptt
        });
      } else if (d && typeof d === 'object') {
        entradaBruta.push({
          tipo: dados?.tipo || dados?.mediaType,
          url: mediaUrlPadrao,
          base64: base64Padrao,
          fileName: dados?.nome_arquivo || dados?.fileName,
          mimetype: dados?.mimetype,
          ptt: dados?.ptt,
          ...d,
          mensagem: d.mensagem || d.text || d.legenda || d.caption || textoPadrao
        });
      }
    });
  } else if (dados?.telefone || dados?.phone || dados?.pessoa_id || dados?.grupo_jid || dados?.grupo) {
    entradaBruta.push({
      telefone: dados?.grupo_jid || dados?.grupo || dados?.telefone || dados?.phone || '',
      pessoa_id: dados?.pessoa_id || null,
      mensagem: dados?.mensagem || dados?.text || dados?.legenda || dados?.caption || '',
      tipo: dados?.tipo || dados?.mediaType || dados?.media_type || '',
      url: dados?.url || dados?.mediaUrl || dados?.media_url || dados?.arquivo_url || dados?.link || '',
      base64: dados?.base64 || dados?.pdfBase64 || dados?.arquivo_base64 || '',
      fileName: dados?.nome_arquivo || dados?.fileName || dados?.filename || '',
      mimetype: dados?.mimetype || '',
      ptt: Boolean(dados?.ptt)
    });
  }

  if (entradaBruta.length === 0) {
    throw Object.assign(
      new Error('Informe telefone/pessoa_id e mensagem ou mídia (ou array "mensagens" / "destinatarios").'),
      { statusCode: 400 }
    );
  }

  if (entradaBruta.length > 20) {
    throw Object.assign(
      new Error('Limite de segurança anti-bloqueio: envie no máximo 20 destinatários por lote.'),
      { statusCode: 400 }
    );
  }

  // Resolve telefones automaticamente quando informado pessoa_id
  const idsParaBuscar = [...new Set(entradaBruta.map((it) => it?.pessoa_id).filter(Boolean).map(String))];
  const mapaPessoas = new Map();
  if (idsParaBuscar.length > 0) {
    const { data: pessoasData } = await supabase
      .from('pessoas')
      .select('id, nome, telefone')
      .in('id', idsParaBuscar);
    (pessoasData || []).forEach((p) => mapaPessoas.set(String(p.id), p));
  }

  const itensValidos = [];
  for (const item of entradaBruta) {
    const pessoa = item?.pessoa_id ? mapaPessoas.get(String(item.pessoa_id)) : null;
    const phone = String(item?.grupo_jid || item?.grupo || item?.telefone || item?.phone || pessoa?.telefone || '').trim();
    const text = String(item?.mensagem || item?.text || item?.legenda || item?.caption || '').trim();
    const mediaUrl = String(item?.url || item?.mediaUrl || item?.media_url || item?.arquivo_url || item?.link || '').trim();
    const base64 = String(item?.base64 || item?.pdfBase64 || item?.arquivo_base64 || '').trim();
    const fileName = String(item?.nome_arquivo || item?.fileName || item?.filename || '').trim();
    const mimetype = String(item?.mimetype || '').trim();
    const ehGrupoJid = phone.endsWith('@g.us');
    const digitos = phone.replace(/\D/g, '');

    if (!ehGrupoJid && digitos.length < 10) continue;
    const temMidia = Boolean(mediaUrl || base64);
    if (!temMidia && !text) continue;

    if (mediaUrl && !validarUrlMidiaPublica(mediaUrl)) {
      throw Object.assign(
        new Error('URL de mídia inválida. Use um link público iniciado por https:// ou http://.'),
        { statusCode: 400 }
      );
    }
    if (base64 && base64.length > 3.8 * 1024 * 1024) {
      throw Object.assign(
        new Error('Arquivo em base64 muito grande para função serverless. Envie por URL pública (https://...) para economizar banda.'),
        { statusCode: 413 }
      );
    }

    const tipoInferido = temMidia ? inferirTipoMidia(item, mediaUrl, fileName, mimetype) : 'text';
    const isPtt = Boolean(item?.ptt || tipoInferido === 'voz');
    const mediaType = tipoInferido === 'voz' ? 'audio' : tipoInferido;

    itensValidos.push({
      phone,
      text,
      caption: text,
      nome: item?.nome || pessoa?.nome || null,
      temMidia,
      mediaType,
      mediaUrl,
      base64,
      fileName,
      mimetype,
      ptt: isPtt,
      responderA: item?.responder_a || item?.responderA || dados?.responder_a || dados?.responderA || null
    });
  }

  if (itensValidos.length === 0) {
    throw Object.assign(
      new Error('Nenhum destinatário possui telefone válido (com DDD) e texto ou mídia preenchidos.'),
      { statusCode: 400 }
    );
  }

  return itensValidos;
}

async function executarEscritaModulo(supabase, modulo, acao, dados = {}, env = process.env) {
  switch (modulo) {
    case 'celulas': {
      if (acao === 'lancar_reuniao') {
        const celulaId = dados?.celula_id;
        const dataReuniao = dados?.data_reuniao || new Date().toISOString().split('T')[0];
        if (!celulaId) {
          throw Object.assign(new Error('Informe celula_id para lançar o relatório da reunião.'), { statusCode: 400 });
        }
        const { data, error } = await supabase
          .from('relatorios_celula')
          .insert([{
            celula_id: celulaId,
            data_reuniao: dataReuniao,
            visitantes_presentes: Number(dados?.visitantes_presentes) || 0,
            oferta: Number(dados?.oferta) || 0,
            observacoes: String(dados?.observacoes || '').trim()
          }])
          .select()
          .single();
        if (error) throw error;
        return { mensagem: 'Relatório da reunião lançado com sucesso.', relatorio: data };
      }
      throw Object.assign(new Error(`Ação de escrita '${acao}' não suportada em células.`), { statusCode: 400 });
    }

    case 'agenda': {
      if (acao === 'criar_aviso') {
        const titulo = String(dados?.titulo || '').trim();
        if (!titulo) throw Object.assign(new Error('Informe o título do aviso.'), { statusCode: 400 });
        const { data, error } = await supabase
          .from('mural_avisos')
          .insert([{
            titulo,
            subtitulo: String(dados?.subtitulo || '').trim(),
            conteudo_html: String(dados?.conteudo || dados?.conteudo_html || '').trim(),
            ativo: dados?.ativo !== false,
            prioridade: Number(dados?.prioridade) || 1
          }])
          .select()
          .single();
        if (error) throw error;
        return { mensagem: 'Aviso publicado no mural.', aviso: data };
      }

      if (acao === 'criar_evento' || !acao) {
        const titulo = String(dados?.titulo || '').trim();
        const dataInicio = String(dados?.data_inicio || '').trim();
        if (!titulo || !dataInicio) {
          throw Object.assign(new Error('Informe titulo e data_inicio (YYYY-MM-DD) do evento.'), { statusCode: 400 });
        }
        const { data, error } = await supabase
          .from('agenda_eventos')
          .insert([{
            titulo,
            descricao: String(dados?.descricao || dados?.subtitulo || '').trim(),
            data_inicio: dataInicio,
            data_fim: dados?.data_fim || dataInicio,
            local_nome: String(dados?.local || dados?.local_nome || 'Templo Local').trim(),
            tipo: String(dados?.tipo || 'evento').trim(),
            cor: String(dados?.cor || '#1e3a8a').trim()
          }])
          .select()
          .single();
        if (error) throw error;
        return { mensagem: 'Evento criado na agenda.', evento: data };
      }
      throw Object.assign(new Error(`Ação de escrita '${acao}' não suportada em agenda.`), { statusCode: 400 });
    }

    case 'utilitarios': {
      if (acao === 'criar_oracao' || !acao) {
        const pedido = String(dados?.pedido || '').trim();
        if (!pedido) throw Object.assign(new Error('Informe o texto do pedido de oração.'), { statusCode: 400 });
        const { data, error } = await supabase
          .from('pedidos_oracao')
          .insert([{
            pedido,
            urgente: Boolean(dados?.urgente),
            pessoa_id: dados?.pessoa_id || null
          }])
          .select()
          .single();
        if (error) throw error;
        return { mensagem: 'Pedido de oração registrado.', pedido: data };
      }
      throw Object.assign(new Error(`Ação de escrita '${acao}' não suportada em utilitários.`), { statusCode: 400 });
    }

    case 'pessoas': {
      if (acao === 'cadastrar_visitante') {
        const nome = String(dados?.nome || '').trim();
        if (!nome) throw Object.assign(new Error('Informe o nome do visitante.'), { statusCode: 400 });
        const { data, error } = await supabase
          .from('pessoas')
          .insert([{
            nome,
            telefone: String(dados?.telefone || '').trim(),
            email: String(dados?.email || '').trim() || null,
            status: 'visitante',
            permissao: 'membro'
          }])
          .select('id, nome, telefone, status')
          .single();
        if (error) throw error;
        return { mensagem: 'Visitante cadastrado com sucesso.', pessoa: data };
      }

      if (acao === 'registrar_cuidado_pastoral') {
        const pessoaId = dados?.pessoa_id ? String(dados.pessoa_id).trim() : '';
        if (!pessoaId) {
          throw Object.assign(new Error('Informe pessoa_id para registrar acompanhamento pastoral.'), { statusCode: 400 });
        }
        const motivosValidos = ['ausencia_cultos', 'doenca', 'desanimo', 'viagem', 'trabalho', 'outro'];
        const statusValidos = ['em_acompanhamento', 'contatado', 'visitado', 'resolvido'];
        const motivo = motivosValidos.includes(dados?.motivo_suspeito) ? dados.motivo_suspeito : 'ausencia_cultos';
        const status = statusValidos.includes(dados?.status) ? dados.status : 'em_acompanhamento';

        const { data, error } = await supabase
          .from('cuidado_pastoral_registros')
          .insert([{
            pessoa_id: pessoaId,
            motivo_suspeito: motivo,
            status,
            observacao: dados?.observacao ? String(dados.observacao).trim() : null,
            responsavel_nome: String(dados?.responsavel_nome || 'Muse / Pastor').trim(),
            data_contato: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
          }])
          .select('id, pessoa_id, motivo_suspeito, status, observacao, data_contato, created_at')
          .single();
        if (error) throw error;
        return { mensagem: 'Acompanhamento pastoral registrado com sucesso.', registro: data };
      }
      throw Object.assign(new Error(`Ação de escrita '${acao}' não suportada em pessoas.`), { statusCode: 400 });
    }

    case 'whatsapp': {
      const acoesValidas = [
        '',
        'enviar',
        'enviar_lote',
        'enviar_whatsapp',
        'enviar_midia',
        'enviar_audio',
        'enviar_imagem',
        'enviar_pdf',
        'enviar_localizacao',
        'enviar_enquete',
        'enviar_aniversariantes_hoje',
        'marcar_mensagem'
      ];
      if (acao && !acoesValidas.includes(acao)) {
        throw Object.assign(new Error(`Ação '${acao}' não suportada no módulo whatsapp.`), { statusCode: 400 });
      }

      if (acao === 'marcar_mensagem') {
        const idsLista = Array.isArray(dados?.ids)
          ? dados.ids.filter(Boolean).map(String)
          : (dados?.id ? [String(dados.id)] : []);
        const msgIdAlvo = dados?.message_id ? String(dados.message_id) : '';

        if (idsLista.length === 0 && !msgIdAlvo) {
          throw Object.assign(
            new Error('Informe dados.id (ou dados.ids / dados.message_id) para marcar a mensagem.'),
            { statusCode: 400 }
          );
        }

        const patch = {};
        if (dados?.lida_pela_ester !== undefined) {
          patch.lida_pela_ester = Boolean(dados.lida_pela_ester);
        } else {
          patch.lida_pela_ester = true;
        }
        if (dados?.respondida !== undefined) {
          patch.respondida = Boolean(dados.respondida);
          if (patch.respondida) {
            patch.respondida_em = dados?.respondida_em || new Date().toISOString();
            patch.respondida_por = dados?.respondida_por || 'ester';
          }
        }
        if (dados?.resposta_texto !== undefined) {
          patch.resposta_texto = dados.resposta_texto ? String(dados.resposta_texto).slice(0, 2000) : null;
        }

        let queryUp = supabase.from('whatsapp_mensagens_recebidas').update(patch);
        if (idsLista.length > 0) {
          queryUp = queryUp.in('id', idsLista);
        } else {
          queryUp = queryUp.eq('message_id', msgIdAlvo);
        }

        const { data: atualizadas, error: errUp } = await queryUp.select('id, lida_pela_ester, respondida');
        if (errUp) {
          if (/whatsapp_mensagens_recebidas|42P01|does not exist|Could not find the table/i.test(String(errUp.message || ''))) {
            throw Object.assign(
              new Error('Tabela whatsapp_mensagens_recebidas ainda não criada. Execute supabase/add-whatsapp-mensagens-recebidas.sql no Supabase.'),
              { statusCode: 503 }
            );
          }
          throw errUp;
        }
        if (!atualizadas || atualizadas.length === 0) {
          throw Object.assign(new Error('Mensagem não encontrada na caixa de entrada.'), { statusCode: 404 });
        }

        return {
          id: atualizadas[0]?.id || null,
          total_atualizadas: atualizadas.length
        };
      }

      // 1. Verifica ponte Supabase (whatsapp_bridge_mib) e URL pública salva na config/env
      const { data: bridgeRow, error: errBridge } = await supabase
        .from('whatsapp_bridge_mib')
        .select('bridge_status, pending_cmd, config')
        .eq('id', 1)
        .maybeSingle();

      const serverUrl = obterUrlServidorWhatsAppPublica(env, bridgeRow);
      const bs = bridgeRow?.bridge_status || {};
      const recente = bs.heartbeat && (Date.now() - bs.heartbeat) < 12 * 60 * 1000;
      const conectadoBridge = Boolean(!errBridge && recente && bs.connected);

      // Ação especial: enviar localização no mapa (usa coordenadas informadas ou as configuradas da igreja)
      if (acao === 'enviar_localizacao' || String(dados?.tipo || '').toLowerCase() === 'localizacao') {
        const destino = String(dados?.grupo_jid || dados?.grupo || dados?.telefone || dados?.phone || '').trim();
        if (!destino) {
          throw Object.assign(new Error('Informe telefone ou grupo_jid de destino para enviar a localização.'), { statusCode: 400 });
        }
        const cfgSaved = bridgeRow?.config || {};
        const lat = Number(dados?.latitude ?? cfgSaved.botLatitude);
        const lng = Number(dados?.longitude ?? cfgSaved.botLongitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
          throw Object.assign(
            new Error('Informe latitude/longitude ou cadastre as coordenadas do templo em Configurações → WhatsApp Automático.'),
            { statusCode: 400 }
          );
        }
        let nomeLoc = String(dados?.nome || '').trim();
        let endLoc = String(dados?.endereco || '').trim();
        if (!nomeLoc || !endLoc) {
          const { data: igr } = await supabase
            .from('dados_igreja')
            .select('nome_igreja, endereco, numero, bairro, cidade, estado')
            .eq('id', 1)
            .maybeSingle();
          if (!nomeLoc) nomeLoc = igr?.nome_igreja || 'MIB Church';
          if (!endLoc) endLoc = [igr?.endereco, igr?.numero, igr?.bairro, igr?.cidade, igr?.estado].filter(Boolean).join(', ');
        }

        if (serverUrl) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8500);
          const resp = await fetch(`${serverUrl}/send-location`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: destino, latitude: lat, longitude: lng, name: nomeLoc, address: endLoc }),
            signal: controller.signal
          }).finally(() => clearTimeout(timer));
          const json = await resp.json().catch(() => ({}));
          if (resp.ok && json.ok) {
            return { enviado: true, canal: 'whatsapp_igreja_http', tipo: 'localizacao', jid: json.jid || null, message_id: json.messageId || null };
          }
          if (!conectadoBridge || resp.status >= 400) {
            throw Object.assign(new Error(json.error || 'Erro ao enviar localização pelo WhatsApp.'), { statusCode: 502 });
          }
        }
        if (!conectadoBridge) {
          throw Object.assign(new Error('WhatsApp da igreja desconectado.'), { statusCode: 503 });
        }
        const cmdId = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await supabase.from('whatsapp_bridge_mib').upsert({
          id: 1,
          pending_cmd: { id: cmdId, action: 'send-location', phone: destino, latitude: lat, longitude: lng, name: nomeLoc, address: endLoc, status: 'pending', createdAt: Date.now() },
          updated_at: new Date().toISOString()
        }, { onConflict: 'id' });
        return { enfileirado: true, canal: 'whatsapp_igreja_bridge', tipo: 'localizacao', destino };
      }

      // Ação especial: enviar enquete nativa do WhatsApp
      if (acao === 'enviar_enquete' || String(dados?.tipo || '').toLowerCase() === 'enquete') {
        const destino = String(dados?.grupo_jid || dados?.grupo || dados?.telefone || dados?.phone || '').trim();
        const pergunta = String(dados?.pergunta || dados?.mensagem || dados?.titulo || '').trim();
        const opcoes = Array.isArray(dados?.opcoes) ? dados.opcoes.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 12) : [];
        if (!destino || !pergunta || opcoes.length < 2) {
          throw Object.assign(new Error('Informe telefone/grupo_jid, pergunta e pelo menos 2 opcoes para a enquete.'), { statusCode: 400 });
        }
        const multiple = Boolean(dados?.multipla_escolha || dados?.multiple);
        if (serverUrl) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8500);
          const resp = await fetch(`${serverUrl}/send-poll`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: destino, question: pergunta, options: opcoes, multiple }),
            signal: controller.signal
          }).finally(() => clearTimeout(timer));
          const json = await resp.json().catch(() => ({}));
          if (resp.ok && json.ok) {
            return { enviado: true, canal: 'whatsapp_igreja_http', tipo: 'enquete', jid: json.jid || null, message_id: json.messageId || null };
          }
          if (!conectadoBridge || resp.status >= 400) {
            throw Object.assign(new Error(json.error || 'Erro ao enviar enquete pelo WhatsApp.'), { statusCode: 502 });
          }
        }
        if (!conectadoBridge) {
          throw Object.assign(new Error('WhatsApp da igreja desconectado.'), { statusCode: 503 });
        }
        const cmdId = `poll_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await supabase.from('whatsapp_bridge_mib').upsert({
          id: 1,
          pending_cmd: { id: cmdId, action: 'send-poll', phone: destino, question: pergunta, options: opcoes, multiple, status: 'pending', createdAt: Date.now() },
          updated_at: new Date().toISOString()
        }, { onConflict: 'id' });
        return { enfileirado: true, canal: 'whatsapp_igreja_bridge', tipo: 'enquete', destino };
      }

      const dadosComAcao = { ...dados };
      if (acao === 'enviar_aniversariantes_hoje') {
        const ctxHoje = obterContextoHorarioSaoPaulo();
        const mesHoje = Number(ctxHoje.hojeISO.split('-')[1]);
        const diaHoje = Number(ctxHoje.hojeISO.split('-')[2]);
        const { data: pessoasAniv, error: errAniv } = await supabase
          .from('pessoas')
          .select('id, nome, telefone, data_nascimento')
          .neq('status', 'excluido')
          .not('data_nascimento', 'is', null);
        if (errAniv) throw errAniv;
        const aniversariantes = (pessoasAniv || []).filter((p) => {
          const [, m, d] = String(p.data_nascimento || '').split('-');
          return Number(m) === mesHoje && Number(d) === diaHoje && String(p.telefone || '').replace(/\D/g, '').length >= 10;
        }).slice(0, 20);
        if (aniversariantes.length === 0) {
          return { enviado: false, total_destinatarios: 0, mensagem: 'Nenhum aniversariante com telefone válido hoje.' };
        }
        const modelosAniv = [
          (nome) => `Shalom, *${nome}*! A família *MIB Church* deseja a você um feliz aniversário! Que a graça, a paz e as bênçãos do Senhor transbordem sobre sua vida neste novo ciclo.`,
          (nome) => `Parabéns, *${nome}*! Hoje celebramos a sua vida com muita alegria na *MIB Church*. Que Deus renove suas forças, realize os sonhos do Seu coração e te abençoe grandemente!`,
          (nome) => `Feliz aniversário, *${nome}*! Somos gratos a Deus por ter você na *MIB Church*. Que o Senhor continue guiando cada passo seu com saúde, alegria e propósito!`
        ];
        dadosComAcao.mensagens = aniversariantes.map((p, idx) => ({
          telefone: p.telefone,
          nome: p.nome,
          mensagem: modelosAniv[idx % modelosAniv.length](String(p.nome || '').split(' ')[0] || 'irmão(ã)')
        }));
      }

      if (!dadosComAcao.tipo && !dadosComAcao.mediaType) {
        if (acao === 'enviar_audio') dadosComAcao.tipo = 'audio';
        else if (acao === 'enviar_imagem') dadosComAcao.tipo = 'imagem';
        else if (acao === 'enviar_pdf') dadosComAcao.tipo = 'pdf';
      }

      const itens = await prepararItensEnvioWhatsApp(supabase, dadosComAcao);
      const temMidia = itens.some((it) => it.temMidia);

      // Economia máxima do Supabase: quando houver servidor HTTP público (Render), prefere HTTP direto para mídias (zero egress no banco)
      if (serverUrl && (temMidia || !conectadoBridge)) {
        try {
          if (itens.length === 1) {
            const item = itens[0];
            const rotaHttp = item.temMidia ? '/send-media' : '/send-message';
            const bodyHttp = item.temMidia
              ? {
                  phone: item.phone,
                  mediaType: item.mediaType,
                  mediaUrl: item.mediaUrl || undefined,
                  base64: item.base64 || undefined,
                  caption: item.caption || undefined,
                  fileName: item.fileName || undefined,
                  mimetype: item.mimetype || undefined,
                  ptt: item.ptt,
                  responderA: item.responderA || undefined
                }
              : { phone: item.phone, text: item.text, responderA: item.responderA || undefined };

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 8500);
            const resp = await fetch(`${serverUrl}${rotaHttp}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(bodyHttp),
              signal: controller.signal
            }).finally(() => clearTimeout(timer));

            const json = await resp.json().catch(() => ({}));
            if (resp.status === 404) {
              throw Object.assign(
                new Error('O servidor WhatsApp no Render ainda está desatualizado (sem a rota /send-media). Faça Manual Deploy no Render para atualizar o whatsapp-server.mjs.'),
                { statusCode: 502, naoFazerFallback: true }
              );
            }
            if (!resp.ok || !json.ok) {
              throw Object.assign(new Error(json.error || 'Erro ao enviar pelo servidor WhatsApp HTTP.'), {
                statusCode: 502,
                naoFazerFallback: resp.status >= 400 && resp.status < 500
              });
            }
            return {
              enviado: true,
              canal: 'whatsapp_igreja_http',
              tipo: item.temMidia ? (item.ptt ? 'voz' : item.mediaType) : 'texto',
              destinatario: item.nome || item.phone,
              jid: json.jid || null,
              message_id: json.messageId || null
            };
          }

          const resp = await fetch(`${serverUrl}/send-batch`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: itens, delayMs: 4500, async: true })
          });
          const json = await resp.json().catch(() => ({}));
          if (!resp.ok || !json.ok) {
            throw Object.assign(new Error(json.error || 'Erro ao enfileirar lote no servidor WhatsApp HTTP.'), { statusCode: 502 });
          }
          return {
            enfileirado: true,
            canal: 'whatsapp_igreja_http',
            total_destinatarios: itens.length,
            mensagem: `Lote de ${itens.length} envio(s) enfileirado com pausa anti-bloqueio.`
          };
        } catch (errHttp) {
          if (errHttp?.naoFazerFallback || !conectadoBridge) {
            throw errHttp;
          }
        }
      }

      if (!conectadoBridge) {
        throw Object.assign(
          new Error('WhatsApp da igreja desconectado. Inicie o servidor (npm run whatsapp / Render) e conecte em Configurações → WhatsApp Automático.'),
          { statusCode: 503 }
        );
      }

      // Proteção ao plano gratuito do Supabase: impede trafegar base64 grande pela tabela pending_cmd
      const tamanhoBase64Total = itens.reduce((acc, it) => acc + (it.base64 ? it.base64.length : 0), 0);
      if (tamanhoBase64Total > 550000) {
        throw Object.assign(
          new Error('Para proteger o plano gratuito do Supabase, envie arquivos maiores via "url" pública (https://...) ou garanta a URL do servidor Render salva.'),
          { statusCode: 413 }
        );
      }

      if (bridgeRow?.pending_cmd?.status === 'processing' || bridgeRow?.pending_cmd?.status === 'pending') {
        const idadeCmd = Date.now() - (Number(bridgeRow.pending_cmd.createdAt) || 0);
        if (idadeCmd < 90000) {
          throw Object.assign(
            new Error('Já há um envio em andamento na fila do WhatsApp da igreja. Aguarde alguns segundos e tente novamente.'),
            { statusCode: 409 }
          );
        }
      }

      const cmdId = `ag_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      if (itens.length === 1) {
        const item = itens[0];
        const pendingCmd = item.temMidia
          ? {
              id: cmdId,
              action: 'send-media',
              phone: item.phone,
              mediaType: item.mediaType,
              mediaUrl: item.mediaUrl || undefined,
              base64: item.base64 || undefined,
              caption: item.caption || undefined,
              fileName: item.fileName || undefined,
              mimetype: item.mimetype || undefined,
              ptt: item.ptt,
              responderA: item.responderA || undefined,
              status: 'pending',
              createdAt: Date.now()
            }
          : {
              id: cmdId,
              action: 'send-message',
              phone: item.phone,
              text: item.text,
              responderA: item.responderA || undefined,
              status: 'pending',
              createdAt: Date.now()
            };

        const { error: upErr } = await supabase
          .from('whatsapp_bridge_mib')
          .upsert({
            id: 1,
            pending_cmd: pendingCmd,
            updated_at: new Date().toISOString()
          }, { onConflict: 'id' });

        if (upErr) throw upErr;

        // Aguarda até ~6s (dentro do timeout de 10s da Vercel) pela confirmação em tempo real
        for (let tentativa = 0; tentativa < 5; tentativa++) {
          await new Promise((r) => setTimeout(r, 1150));
          const { data: checkRow } = await supabase
            .from('whatsapp_bridge_mib')
            .select('pending_cmd')
            .eq('id', 1)
            .maybeSingle();

          const atual = checkRow?.pending_cmd;
          if (atual?.id === cmdId && atual.status === 'done') {
            if (!atual.result?.jid && !atual.result?.messageId) {
              throw Object.assign(
                new Error('O servidor WhatsApp no Render retornou sem confirmar o envio (versão antiga do whatsapp-server.mjs). Faça Manual Deploy no Render.'),
                { statusCode: 502 }
              );
            }
            return {
              enviado: true,
              canal: 'whatsapp_igreja_bridge',
              tipo: item.temMidia ? (item.ptt ? 'voz' : item.mediaType) : 'texto',
              destinatario: item.nome || item.phone,
              jid: atual.result?.jid || null,
              message_id: atual.result?.messageId || null
            };
          }
          if (atual?.id === cmdId && atual.status === 'error') {
            throw Object.assign(new Error(atual.error || 'Falha ao enviar pelo WhatsApp da igreja.'), { statusCode: 502 });
          }
        }

        return {
          enfileirado: true,
          canal: 'whatsapp_igreja_bridge',
          destinatario: item.nome || item.phone,
          mensagem: 'Envio entregue à fila do WhatsApp oficial da igreja para processamento imediato.'
        };
      }

      // Lote de 2 a 20 envios com pausa segura anti-bloqueio no servidor WhatsApp
      const { error: upErr } = await supabase
        .from('whatsapp_bridge_mib')
        .upsert({
          id: 1,
          pending_cmd: {
            id: cmdId,
            action: 'send-batch',
            items: itens,
            delayMs: 4500,
            status: 'pending',
            createdAt: Date.now()
          },
          updated_at: new Date().toISOString()
        }, { onConflict: 'id' });

      if (upErr) throw upErr;

      return {
        enfileirado: true,
        canal: 'whatsapp_igreja_bridge',
        total_destinatarios: itens.length,
        intervalo_segundos: '4.5 a 7.0',
        mensagem: `Lote de ${itens.length} envios encaminhado ao WhatsApp da igreja com pausa anti-bloqueio.`
      };
    }

    default:
      throw Object.assign(
        new Error(`Escrita via agente não habilitada para o módulo '${modulo}'.`),
        { statusCode: 400 }
      );
  }
}

function obterContextoHorarioSaoPaulo(query = {}) {
  const agora = new Date();
  const fmtData = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const fmtHora = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const fmtDiaSemana = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short'
  });

  const hojeISO = fmtData.format(agora); // YYYY-MM-DD
  const [anoStr, mesStr, diaStr] = hojeISO.split('-');
  const anoAtual = Number(anoStr);
  const mesAtual = Number(mesStr);
  const diaMes = Number(diaStr);

  const diaCurto = fmtDiaSemana.format(agora); // Sun, Mon, Tue, Wed, Thu, Fri, Sat
  const mapaDia = { Sun: 'domingo', Mon: 'segunda', Tue: 'terca', Wed: 'quarta', Thu: 'quinta', Fri: 'sexta', Sat: 'sabado' };
  const diaSemana = mapaDia[diaCurto] || diaCurto.toLowerCase();

  let desdeISO = '';
  if (query?.desde) {
    const dt = new Date(String(query.desde));
    if (!Number.isNaN(dt.getTime())) {
      desdeISO = dt.toISOString();
    }
  }
  if (!desdeISO) {
    const horas = Math.min(168, Math.max(1, Number(query?.horas) || 2));
    desdeISO = new Date(agora.getTime() - horas * 3600 * 1000).toISOString();
  }

  return {
    agoraISO: agora.toISOString(),
    hojeISO,
    horaBrasilia: fmtHora.format(agora),
    diaSemana,
    diaMes,
    mesAtual,
    anoAtual,
    ehDia1DoMes: diaMes === 1,
    ehSegundaOuSexta: diaSemana === 'segunda' || diaSemana === 'sexta',
    desdeISO
  };
}

function extrairNomeInscricaoAgenda(dados = {}) {
  if (!dados || typeof dados !== 'object') return 'Participante';
  return (
    dados.nome ||
    dados.Nome ||
    dados['Nome Completo'] ||
    dados.nome_completo ||
    Object.values(dados).find((v) => typeof v === 'string' && v.trim().length > 2) ||
    'Participante'
  );
}

async function executarMonitoramentoHorario(supabase, permissoes = {}, query = {}) {
  const ctx = obterContextoHorarioSaoPaulo(query);
  const ativo = (mod) => (permissoes[mod] || 'desativado') !== 'desativado';

  const inicioMes = `${ctx.anoAtual}-${String(ctx.mesAtual).padStart(2, '0')}-01`;
  const ultimoDiaMes = new Date(ctx.anoAtual, ctx.mesAtual, 0).getDate();
  const fimMes = `${ctx.anoAtual}-${String(ctx.mesAtual).padStart(2, '0')}-${String(ultimoDiaMes).padStart(2, '0')}`;

  const data7DiasAtras = new Date(Date.now() - 7 * 86400 * 1000).toISOString().split('T')[0];
  const data4DiasAtras = new Date(Date.now() - 4 * 86400 * 1000).toISOString().split('T')[0];
  const data3DiasFrente = new Date(Date.now() + 3 * 86400 * 1000).toISOString().split('T')[0];

  const snapshot = {
    contexto: ctx,
    alertas_prioritarios: []
  };

  const tarefas = [];

  // 1. MINISTERIAL: confirmações, recusas, pendentes no dia do culto e checagem do dia 1º
  if (ativo('ministerial')) {
    tarefas.push((async () => {
      const [{ data: ministerios }, { data: eventosMes }, { data: escalasRaw }] = await Promise.all([
        supabase.from('ministerios').select('id, nome'),
        supabase
          .from('eventos_ministeriais')
          .select('id, titulo, data_evento')
          .gte('data_evento', inicioMes)
          .lte('data_evento', `${fimMes}T23:59:59`),
        supabase
          .from('escalas')
          .select('id, status, justificativa, created_at, ministerio_id, evento_id, pessoas:pessoa_id(id, nome, telefone), ministerios(id, nome), ministerio_funcoes(id, nome), eventos_ministeriais(id, titulo, data_evento)')
          .order('created_at', { ascending: false })
          .limit(200)
      ]);

      const escalas = escalasRaw || [];
      const escalasFuturasOuHoje = escalas.filter((e) => {
        const dt = String(e.eventos_ministeriais?.data_evento || '').slice(0, 10);
        return !dt || dt >= ctx.hojeISO;
      });

      const recusas = escalasFuturasOuHoje.filter(
        (e) =>
          ['recusado', 'falta', 'falta_justificada'].includes(String(e.status || '').toLowerCase()) &&
          !String(e.justificativa || '').includes('[SUBSTITUIDO_POR:')
      );

      const confirmadas = escalasFuturasOuHoje.filter(
        (e) => String(e.status || '').toLowerCase() === 'confirmado'
      );

      const pendentesHoje = escalas.filter((e) => {
        const dt = String(e.eventos_ministeriais?.data_evento || '').slice(0, 10);
        return dt === ctx.hojeISO && String(e.status || '').toLowerCase() === 'pendente';
      });

      const eventosMesIds = new Set((eventosMes || []).map((ev) => String(ev.id)));
      const escalasDoMes = escalas.filter((e) => eventosMesIds.has(String(e.evento_id)));
      const minComEscalaNoMes = new Set(escalasDoMes.map((e) => String(e.ministerio_id)));
      const ministeriosSemEscalaMes = (ministerios || []).filter((m) => !minComEscalaNoMes.has(String(m.id)));

      const mapEscalaResumo = (e) => ({
        id: e.id,
        voluntario: e.pessoas?.nome || 'Voluntário',
        ministerio: e.ministerios?.nome || 'Ministério',
        funcao: e.ministerio_funcoes?.nome || 'Função',
        evento: e.eventos_ministeriais?.titulo || 'Culto',
        data_evento: String(e.eventos_ministeriais?.data_evento || '').slice(0, 16),
        status: e.status,
        justificativa: e.justificativa || null
      });

      snapshot.ministerial = {
        escalas_confirmadas_proximas: confirmadas.slice(0, 30).map(mapEscalaResumo),
        escalas_recusadas_ou_faltas: recusas.map(mapEscalaResumo),
        escalas_pendentes_hoje: pendentesHoje.map(mapEscalaResumo),
        checagem_mensal: {
          mes: ctx.mesAtual,
          ano: ctx.anoAtual,
          eh_dia_1: ctx.ehDia1DoMes,
          total_eventos_mes: (eventosMes || []).length,
          total_escalas_mes: escalasDoMes.length,
          ministerios_sem_escala: ministeriosSemEscalaMes.map((m) => m.nome),
          alerta_escalas_nao_feitas: ctx.ehDia1DoMes && (escalasDoMes.length === 0 || ministeriosSemEscalaMes.length > 0)
        }
      };

      if (pendentesHoje.length > 0) {
        snapshot.alertas_prioritarios.push(
          `Culto hoje (${ctx.hojeISO}) com ${pendentesHoje.length} escala(s) ainda PENDENTE(s) de confirmação.`
        );
      }
      if (recusas.length > 0) {
        snapshot.alertas_prioritarios.push(
          `Há ${recusas.length} escala(s) recusada(s)/falta(s) aguardando substituição.`
        );
      }
      if (ctx.ehDia1DoMes && (escalasDoMes.length === 0 || ministeriosSemEscalaMes.length > 0)) {
        snapshot.alertas_prioritarios.push(
          `Dia 1º do mês: escalas pendentes para ${ministeriosSemEscalaMes.length} ministério(s).`
        );
      }
    })());
  }

  // 2. CÉLULAS: novos relatórios, faltas na semana, células sem relatório, novos visitantes
  if (ativo('celulas')) {
    tarefas.push((async () => {
      const [
        { data: celulasRaw },
        { data: relatorios7dRaw },
        { data: membrosCelulasRaw },
        { data: visitantesRaw }
      ] = await Promise.all([
        supabase.from('celulas').select('id, nome, status, excluida, dia_semana'),
        supabase
          .from('relatorios_celula')
          .select('id, celula_id, data_reuniao, visitantes_presentes, oferta, observacoes, created_at, celulas(nome), presencas_relatorio(count)')
          .gte('data_reuniao', data7DiasAtras)
          .order('data_reuniao', { ascending: false }),
        supabase
          .from('pessoas')
          .select('id, nome, telefone, celula_id, status')
          .not('celula_id', 'is', null)
          .neq('status', 'inativo')
          .neq('status', 'excluido')
          .neq('status', 'visitante'),
        supabase
          .from('visitantes')
          .select('id, nome, telefone, endereco, celula_id, created_at, celulas(nome)')
          .order('created_at', { ascending: false })
          .limit(30)
      ]);

      const celulasAtivas = (celulasRaw || []).filter((c) => c.excluida !== 'sim' && c.status !== 'inativa');
      const relatorios7d = relatorios7dRaw || [];
      const relIds = relatorios7d.map((r) => r.id);

      let presencas7d = [];
      if (relIds.length > 0) {
        const { data: pData } = await supabase
          .from('presencas_relatorio')
          .select('relatorio_id, pessoa_id')
          .in('relatorio_id', relIds);
        presencas7d = pData || [];
      }

      const novosRelatorios = relatorios7d.filter(
        (r) => r.created_at && new Date(r.created_at) >= new Date(ctx.desdeISO)
      );

      // Membros ativos que faltaram às reuniões da última semana da sua célula
      const faltantesPorCelula = [];
      const celulasComRelatorioIds = new Set();
      relatorios7d.forEach((rel) => {
        celulasComRelatorioIds.add(String(rel.celula_id));
        const presentesSet = new Set(
          presencas7d.filter((p) => String(p.relatorio_id) === String(rel.id)).map((p) => String(p.pessoa_id))
        );
        const membrosDaCelula = (membrosCelulasRaw || []).filter(
          (m) => String(m.celula_id) === String(rel.celula_id)
        );
        const ausentes = membrosDaCelula
          .filter((m) => !presentesSet.has(String(m.id)))
          .map((m) => ({ id: m.id, nome: m.nome, telefone: m.telefone || null }));

        if (ausentes.length > 0) {
          faltantesPorCelula.push({
            relatorio_id: rel.id,
            celula_id: rel.celula_id,
            celula: rel.celulas?.nome || 'Célula',
            data_reuniao: rel.data_reuniao,
            total_membros_celula: membrosDaCelula.length,
            total_faltantes: ausentes.length,
            faltantes: ausentes
          });
        }
      });

      const celulasSemRelatorio7d = celulasAtivas
        .filter((c) => !celulasComRelatorioIds.has(String(c.id)))
        .map((c) => ({ id: c.id, nome: c.nome, dia_semana: c.dia_semana || null }));

      const novosVisitantesCelulas = (visitantesRaw || [])
        .filter((v) => v.created_at && new Date(v.created_at) >= new Date(ctx.desdeISO))
        .map((v) => ({
          id: v.id,
          nome: v.nome,
          telefone: v.telefone || null,
          celula: v.celulas?.nome || 'Célula',
          created_at: v.created_at
        }));

      snapshot.celulas = {
        novos_relatorios_reuniao: novosRelatorios.map((r) => ({
          id: r.id,
          celula: r.celulas?.nome || 'Célula',
          data_reuniao: r.data_reuniao,
          presentes: r.presencas_relatorio?.[0]?.count || 0,
          visitantes: Number(r.visitantes_presentes || 0),
          created_at: r.created_at
        })),
        faltantes_semanais: faltantesPorCelula,
        celulas_sem_relatorio_ultimos_7_dias: celulasSemRelatorio7d,
        novos_visitantes_celulas: novosVisitantesCelulas
      };

      if (novosRelatorios.length > 0) {
        snapshot.alertas_prioritarios.push(`${novosRelatorios.length} novo(s) relatório(s) de reunião de célula recebido(s).`);
      }
      if (novosVisitantesCelulas.length > 0) {
        snapshot.alertas_prioritarios.push(`${novosVisitantesCelulas.length} novo(s) visitante(s) cadastrado(s) em células.`);
      }
    })());
  }

  // 3. UTILITÁRIOS: visitantes dos cultos (domingo/quinta) e novos pedidos de oração
  if (ativo('utilitarios')) {
    tarefas.push((async () => {
      const [{ data: visCultoRaw }, { data: oracoesRaw }] = await Promise.all([
        supabase
          .from('visitantes_culto')
          .select('id, nome, telefone, culto, data, quantas_vezes, esta_de_passagem, observacoes, created_at')
          .gte('data', data4DiasAtras)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('pedidos_oracao')
          .select('id, pedido, urgente, created_at, pessoas(nome)')
          .gte('created_at', ctx.desdeISO)
          .order('created_at', { ascending: false })
          .limit(20)
      ]);

      const visCulto = visCultoRaw || [];
      const visDomQui = visCulto.filter((v) => {
        const dtStr = String(v.data || '').slice(0, 10);
        const dt = dtStr ? new Date(`${dtStr}T12:00:00-03:00`) : null;
        const dw = dt && !Number.isNaN(dt.getTime()) ? dt.getDay() : -1; // 0 = Domingo, 4 = Quinta
        const cultoTxt = String(v.culto || '').toLowerCase();
        return dw === 0 || dw === 4 || cultoTxt.includes('domingo') || cultoTxt.includes('quinta');
      });

      snapshot.utilitarios = {
        checagem_segunda_ou_sexta_ativa: ctx.ehSegundaOuSexta,
        visitantes_cultos_domingo_quinta_ultimos_4d: visDomQui,
        todos_visitantes_culto_ultimos_4d: visCulto,
        novos_pedidos_oracao: (oracoesRaw || []).map((o) => ({
          id: o.id,
          solicitante: o.pessoas?.nome || 'Membro / Anônimo',
          pedido: o.pedido,
          urgente: Boolean(o.urgente),
          created_at: o.created_at
        }))
      };

      if (ctx.ehSegundaOuSexta && visDomQui.length > 0) {
        snapshot.alertas_prioritarios.push(
          `Checagem (${ctx.diaSemana}): ${visDomQui.length} visitante(s) registrado(s) nos cultos de domingo/quinta recentes.`
        );
      }
      if ((oracoesRaw || []).length > 0) {
        snapshot.alertas_prioritarios.push(`${oracoesRaw.length} novo(s) pedido(s) de oração registrado(s).`);
      }
    })());
  }

  // 4. PESSOAS: aniversariantes do dia e cadastros pendentes de aprovação
  if (ativo('pessoas')) {
    tarefas.push((async () => {
      const [{ data: pessoasNasc }, { data: pendentes }] = await Promise.all([
        supabase
          .from('pessoas')
          .select('id, nome, telefone, data_nascimento, cargo')
          .eq('status', 'ativo')
          .not('data_nascimento', 'is', null),
        supabase
          .from('pessoas')
          .select('id, nome, telefone, created_at')
          .eq('status', 'pendente')
          .order('created_at', { ascending: false })
          .limit(20)
      ]);

      const aniversariantesHoje = (pessoasNasc || [])
        .filter((p) => {
          const partes = String(p.data_nascimento || '').split('-');
          return partes.length === 3 && Number(partes[1]) === ctx.mesAtual && Number(partes[2]) === ctx.diaMes;
        })
        .map((p) => ({ id: p.id, nome: p.nome, telefone: p.telefone || null, cargo: p.cargo || null }));

      snapshot.pessoas = {
        aniversariantes_hoje: aniversariantesHoje,
        cadastros_aguardando_aprovacao: pendentes || []
      };

      const resumoCultos = await calcularResumoFrequenciaCultosAgente(supabase, 20);
      if (resumoCultos?.disponivel) {
        snapshot.pessoas.frequencia_cultos = resumoCultos;
        if (ctx.ehSegundaOuSexta && (resumoCultos.ausentes_prioridade_alta?.length || 0) > 0) {
          snapshot.alertas_prioritarios.push(
            `Cuidado Pastoral (${ctx.diaSemana}): ${resumoCultos.ausentes_prioridade_alta.length} membro(s) frequente(s) com 3+ faltas seguidas em cultos e ausentes na célula.`
          );
        }
      }

      if (aniversariantesHoje.length > 0) {
        snapshot.alertas_prioritarios.push(
          `Hoje há ${aniversariantesHoje.length} aniversariante(s): ${aniversariantesHoje.map((a) => a.nome).join(', ')}.`
        );
      }
      if ((pendentes || []).length > 0) {
        snapshot.alertas_prioritarios.push(`${pendentes.length} cadastro(s) aguardando aprovação em Pessoas.`);
      }
    })());
  }

  // 5. AGENDA: novas inscrições em eventos e eventos próximos
  if (ativo('agenda')) {
    tarefas.push((async () => {
      const [{ data: inscRaw }, { data: proxEventos }] = await Promise.all([
        supabase
          .from('agenda_inscricoes')
          .select('id, evento_id, dados_inscricao, status_pagamento, created_at, agenda_eventos(titulo, data_inicio)')
          .gte('created_at', ctx.desdeISO)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('agenda_eventos')
          .select('id, titulo, data_inicio, local_nome, vagas')
          .gte('data_inicio', ctx.hojeISO)
          .lte('data_inicio', data3DiasFrente)
          .order('data_inicio', { ascending: true })
      ]);

      const novasInscricoes = (inscRaw || []).map((i) => ({
        id: i.id,
        participante: extrairNomeInscricaoAgenda(i.dados_inscricao),
        evento: i.agenda_eventos?.titulo || 'Evento',
        data_evento: i.agenda_eventos?.data_inicio || null,
        status_pagamento: i.status_pagamento || null,
        created_at: i.created_at
      }));

      snapshot.agenda = {
        novas_inscricoes_eventos: novasInscricoes,
        eventos_proximos_3_dias: proxEventos || []
      };

      if (novasInscricoes.length > 0) {
        snapshot.alertas_prioritarios.push(`${novasInscricoes.length} nova(s) inscrição(ões) em eventos.`);
      }
    })());
  }

  // 6. ESCOLAS (extra): inscrições pendentes de cursos
  if (ativo('escolas')) {
    tarefas.push((async () => {
      const { data } = await supabase
        .from('inscricoes_publicas')
        .select('id, nome_candidato, created_at, turmas(nome)')
        .eq('status_analise', 'pendente')
        .order('created_at', { ascending: false })
        .limit(20);
      snapshot.escolas = {
        inscricoes_cursos_pendentes: data || []
      };
    })());
  }

  // 7. SOCIAL (extra): novos compromissos de doação de alimentos
  if (ativo('social')) {
    tarefas.push((async () => {
      const { data } = await supabase
        .from('social_lista_alimentos_compromissos')
        .select('id, doador_nome, doador_telefone, item_nome, quantidade, unidade, data_entrega, status, criado_em')
        .gte('criado_em', ctx.desdeISO)
        .order('criado_em', { ascending: false })
        .limit(20);
      snapshot.social = {
        novos_compromissos_alimentos: data || []
      };
    })());
  }

  // 8. WHATSAPP OFICIAL: mensagens recebidas aguardando atenção da Ester
  if (ativo('whatsapp')) {
    tarefas.push((async () => {
      const { data, error } = await supabase
        .from('whatsapp_mensagens_recebidas')
        .select('id, message_id, telefone, nome_contato, pessoa_id, tipo, texto, recebida_em, lida_pela_ester, respondida, respondida_por, ia_categoria, ia_sugestao_resposta')
        .eq('lida_pela_ester', false)
        .is('grupo_jid', null)
        .order('recebida_em', { ascending: false })
        .limit(20);

      if (error) return;
      const lista = data || [];
      const aguardandoResposta = lista.filter((m) => !m.respondida);

      snapshot.whatsapp = {
        nao_lidas_total: lista.length,
        aguardando_resposta_total: aguardandoResposta.length,
        mensagens_nao_lidas: lista
      };

      if (aguardandoResposta.length > 0) {
        snapshot.alertas_prioritarios.push(
          `WhatsApp Oficial: ${aguardandoResposta.length} mensagem(ns) recebida(s) aguardando resposta/aprovação pastoral.`
        );
      }
    })());
  }

  await Promise.all(tarefas);
  return snapshot;
}

export async function executarRequisicaoAgente({ method = 'GET', query = {}, headers = {}, body = {}, env = process.env, ip = '' }) {
  const m = String(method || 'GET').toUpperCase();

  // OpenAPI JSON público para importação no Muse / OpenAI / n8n (não expõe dados)
  if (m === 'GET' && String(query?.acao || '').toLowerCase() === 'openapi') {
    const host = headers.host || headers.Host || '';
    const proto = headers['x-forwarded-proto'] || 'https';
    const baseUrl = host ? `${proto}://${host}` : '';
    return { status: 200, data: gerarEspecificacaoOpenAPI(baseUrl) };
  }

  // Bloqueio rígido contra qualquer método de exclusão
  if (m === 'DELETE') {
    return {
      status: 405,
      data: { ok: false, error: 'Operações de exclusão (DELETE) são bloqueadas na API do agente.' }
    };
  }

  const supabaseUrl = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim();
  const serviceRoleKey = (
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.VITE_SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      status: 503,
      data: {
        ok: false,
        error: 'Variável SUPABASE_SERVICE_ROLE_KEY não configurada no servidor (Vercel/.env.local).'
      }
    };
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const token = extrairTokenRequisicao(headers);
  if (!token) {
    return {
      status: 401,
      data: { ok: false, error: 'Chave API ausente. Envie no header Authorization: Bearer <chave>.' }
    };
  }

  const tokenHash = hashChaveApi(token);
  const { data: chave, error: erroChave } = await supabase
    .from('agente_api_chaves')
    .select('*')
    .eq('chave_hash', tokenHash)
    .maybeSingle();

  if (erroChave || !chave) {
    await registrarLogAgente(supabase, {
      chave_nome: 'Desconhecida',
      telefone_remetente: extrairTelefoneRemetente(headers, query, body) || null,
      modulo: String(query?.modulo || body?.modulo || ''),
      acao: String(query?.acao || body?.acao || ''),
      metodo: m,
      status_http: 401,
      sucesso: false,
      resumo: 'Tentativa com chave API inválida.',
      ip_origem: ip || null
    });
    return { status: 401, data: { ok: false, error: 'Chave API inválida ou revogada.' } };
  }

  if (!chave.ativo) {
    await registrarLogAgente(supabase, {
      chave_id: chave.id,
      chave_nome: chave.nome,
      telefone_remetente: extrairTelefoneRemetente(headers, query, body) || null,
      modulo: String(query?.modulo || body?.modulo || ''),
      acao: String(query?.acao || body?.acao || ''),
      metodo: m,
      status_http: 403,
      sucesso: false,
      resumo: 'Chave pausada/desativada manualmente.',
      ip_origem: ip || null
    });
    return { status: 403, data: { ok: false, error: 'Integração pausada pelo administrador.' } };
  }

  const modulo = String(query?.modulo || body?.modulo || 'sistema').toLowerCase().trim();
  const acao = String(query?.acao || body?.acao || '').toLowerCase().trim();
  const telefoneRemetente = extrairTelefoneRemetente(headers, query, body);

  // Bloqueio rígido e inegociável do módulo Financeiro
  if (PADROES_BLOQUEADOS_FINANCEIRO.test(modulo) || PADROES_BLOQUEADOS_FINANCEIRO.test(acao)) {
    await registrarLogAgente(supabase, {
      chave_id: chave.id,
      chave_nome: chave.nome,
      telefone_remetente: telefoneRemetente || null,
      modulo,
      acao,
      metodo: m,
      status_http: 403,
      sucesso: false,
      resumo: 'Bloqueio de segurança: tentativa de acesso ao módulo Financeiro.',
      ip_origem: ip || null
    });
    return {
      status: 403,
      data: {
        ok: false,
        error: 'O módulo Financeiro é permanentemente bloqueado na API do agente.'
      }
    };
  }

  // Bloqueio contra ações de exclusão passadas via query/body
  if (/excluir|deletar|apagar|remover/.test(acao)) {
    await registrarLogAgente(supabase, {
      chave_id: chave.id,
      chave_nome: chave.nome,
      telefone_remetente: telefoneRemetente || null,
      modulo,
      acao,
      metodo: m,
      status_http: 403,
      sucesso: false,
      resumo: 'Tentativa de exclusão bloqueada na API do agente.',
      ip_origem: ip || null
    });
    return {
      status: 403,
      data: { ok: false, error: 'Ações de exclusão são bloqueadas nesta API.' }
    };
  }

  // Validação estrita: apenas Pastor ou Admin no WhatsApp
  if (chave.exigir_telefone_autorizado !== false) {
    if (!telefoneRemetente) {
      await registrarLogAgente(supabase, {
        chave_id: chave.id,
        chave_nome: chave.nome,
        modulo,
        acao,
        metodo: m,
        status_http: 403,
        sucesso: false,
        resumo: 'Telefone remetente do WhatsApp não informado.',
        ip_origem: ip || null
      });
      return {
        status: 403,
        data: {
          ok: false,
          error: 'Informe o telefone do remetente (x-whatsapp-sender ou telefone_remetente). Acesso restrito a Pastor ou Admin.'
        }
      };
    }

    const listaAutorizados = Array.isArray(chave.telefones_autorizados) ? chave.telefones_autorizados : [];
    let autorizado = false;

    if (listaAutorizados.length > 0) {
      autorizado = listaAutorizados.some((item) => {
        const telItem = typeof item === 'string' ? item : item?.telefone;
        return telefonesCorrespondem(telefoneRemetente, telItem);
      });
    } else {
      // Fallback: se nenhuma whitelist explícita foi preenchida, valida direto nos cadastros ativos com perfil pastor/admin
      const { data: gestores } = await supabase
        .from('pessoas')
        .select('id, nome, telefone, permissao, status')
        .in('permissao', ['admin', 'pastor', 'Admin', 'Pastor']);
      autorizado = (gestores || []).some(
        (g) => g.status !== 'inativo' && telefonesCorrespondem(telefoneRemetente, g.telefone)
      );
    }

    if (!autorizado) {
      await registrarLogAgente(supabase, {
        chave_id: chave.id,
        chave_nome: chave.nome,
        telefone_remetente: telefoneRemetente,
        modulo,
        acao,
        metodo: m,
        status_http: 403,
        sucesso: false,
        resumo: 'Número WhatsApp não autorizado (restrito a Pastor/Admin).',
        ip_origem: ip || null
      });
      return {
        status: 403,
        data: {
          ok: false,
          error: 'Número de WhatsApp não autorizado. Este agente atende apenas Pastor ou Admin.'
        }
      };
    }
  }

  const permissoes = chave.modulos_permissoes || {};

  // Endpoint de status/descoberta dos módulos liberados e monitoramento consolidado
  if (modulo === 'sistema') {
    const mapaSeguro = {};
    for (const mod of MODULOS_AGENTE) {
      mapaSeguro[mod] = permissoes[mod] || 'desativado';
    }
    mapaSeguro.financeiro = 'bloqueado_permanente';

    if (acao === 'monitoramento') {
      try {
        const monitoramento = await executarMonitoramentoHorario(supabase, permissoes, query);
        await Promise.all([
          supabase
            .from('agente_api_chaves')
            .update({
              ultimo_uso_em: new Date().toISOString(),
              total_requisicoes: (Number(chave.total_requisicoes) || 0) + 1
            })
            .eq('id', chave.id),
          registrarLogAgente(supabase, {
            chave_id: chave.id,
            chave_nome: chave.nome,
            telefone_remetente: telefoneRemetente || null,
            modulo: 'sistema',
            acao: 'monitoramento',
            metodo: m,
            status_http: 200,
            sucesso: true,
            resumo: 'Monitoramento horário consolidado executado.',
            ip_origem: ip || null
          })
        ]);
        return {
          status: 200,
          data: {
            ok: true,
            agente: chave.nome,
            modulos_autorizados: mapaSeguro,
            ...monitoramento
          }
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err?.message || 'Erro ao executar monitoramento.' }
        };
      }
    }

    await supabase
      .from('agente_api_chaves')
      .update({
        ultimo_uso_em: new Date().toISOString(),
        total_requisicoes: (Number(chave.total_requisicoes) || 0) + 1
      })
      .eq('id', chave.id);

    return {
      status: 200,
      data: {
        ok: true,
        agente: chave.nome,
        modulos_autorizados: mapaSeguro
      }
    };
  }

  if (!MODULOS_AGENTE.includes(modulo)) {
    return {
      status: 400,
      data: { ok: false, error: `Módulo '${modulo}' inválido ou não permitido.` }
    };
  }

  const nivelModulo = permissoes[modulo] || 'desativado';
  const ehEscrita = m === 'POST' || m === 'PUT' || m === 'PATCH';

  if (nivelModulo === 'desativado') {
    await registrarLogAgente(supabase, {
      chave_id: chave.id,
      chave_nome: chave.nome,
      telefone_remetente: telefoneRemetente || null,
      modulo,
      acao,
      metodo: m,
      status_http: 403,
      sucesso: false,
      resumo: `Módulo '${modulo}' desativado nas configurações.`,
      ip_origem: ip || null
    });
    return {
      status: 403,
      data: { ok: false, error: `O módulo '${modulo}' está desativado para esta chave de API.` }
    };
  }

  if (ehEscrita && nivelModulo !== 'leitura_escrita') {
    await registrarLogAgente(supabase, {
      chave_id: chave.id,
      chave_nome: chave.nome,
      telefone_remetente: telefoneRemetente || null,
      modulo,
      acao,
      metodo: m,
      status_http: 403,
      sucesso: false,
      resumo: `Módulo '${modulo}' autorizado apenas para leitura.`,
      ip_origem: ip || null
    });
    return {
      status: 403,
      data: { ok: false, error: `O módulo '${modulo}' está em modo Somente Leitura.` }
    };
  }

  try {
    const dadosPayload = body?.dados && typeof body.dados === 'object' ? body.dados : body;
    const resultado = ehEscrita
      ? await executarEscritaModulo(supabase, modulo, acao, dadosPayload, env)
      : await executarLeituraModulo(supabase, modulo, acao, query, env);

    await Promise.all([
      supabase
        .from('agente_api_chaves')
        .update({
          ultimo_uso_em: new Date().toISOString(),
          total_requisicoes: (Number(chave.total_requisicoes) || 0) + 1
        })
        .eq('id', chave.id),
      registrarLogAgente(supabase, {
        chave_id: chave.id,
        chave_nome: chave.nome,
        telefone_remetente: telefoneRemetente || null,
        modulo,
        acao: acao || (ehEscrita ? 'criar' : 'listar'),
        metodo: m,
        status_http: 200,
        sucesso: true,
        resumo: 'Requisição atendida com sucesso.',
        ip_origem: ip || null
      })
    ]);

    return { status: 200, data: { ok: true, modulo, acao: acao || null, ...resultado } };
  } catch (err) {
    const status = err?.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    await registrarLogAgente(supabase, {
      chave_id: chave.id,
      chave_nome: chave.nome,
      telefone_remetente: telefoneRemetente || null,
      modulo,
      acao,
      metodo: m,
      status_http: status,
      sucesso: false,
      resumo: err?.message || 'Erro ao processar requisição.',
      ip_origem: ip || null
    });
    return { status, data: { ok: false, error: err?.message || 'Erro interno ao processar requisição.' } };
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key, x-whatsapp-sender, x-sender-phone');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body || '{}');
    } catch {
      body = {};
    }
  }

  const ip =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    '';

  const result = await executarRequisicaoAgente({
    method: req.method,
    query: req.query || {},
    headers: req.headers || {},
    body: body || {},
    env: process.env,
    ip
  });

  return res.status(result.status).json(result.data);
}
