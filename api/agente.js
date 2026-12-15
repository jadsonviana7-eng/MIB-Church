import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export const MODULOS_AGENTE = [
  'pessoas',
  'celulas',
  'ministerial',
  'escolas',
  'agenda',
  'utilitarios',
  'social'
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
                'Ex.: status (sistema); listar, aniversariantes, resumo (pessoas); listar, reunioes, estudos (celulas); ministerios, escalas, repertorio (ministerial); resumo, cursos, alunos, aulas, avaliacoes (escolas); eventos, avisos (agenda); oracoes, visitantes (utilitarios); vaquinhas, beneficiarios (social)'
            },
            { name: 'busca', in: 'query', schema: { type: 'string' } },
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
                    dados: { type: 'object' }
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

async function executarLeituraModulo(supabase, modulo, acao, query) {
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
          .select('id, titulo, mes, ano, ministerio_id, status, criado_em, ministerios(nome)')
          .order('ano', { ascending: false })
          .order('mes', { ascending: false })
          .limit(limite);
        if (query?.ministerio_id) req = req.eq('ministerio_id', String(query.ministerio_id));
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
      if (acao === 'alunos') {
        let req = supabase
          .from('alunos_turmas')
          .select('id, turma_id, status, alunos(id, pessoa_id, pessoas(nome, telefone)), turmas(nome, escolas(nome))')
          .limit(limite);
        if (query?.turma_id) req = req.eq('turma_id', String(query.turma_id));
        const { data, error } = await req;
        if (error) throw error;
        return { total: (data || []).length, alunos: data || [] };
      }

      if (acao === 'aulas') {
        const { data, error } = await supabase
          .from('aulas')
          .select('id, data_aula, tema, turmas_disciplinas(turma_id, disciplinas(nome))')
          .order('data_aula', { ascending: false })
          .limit(limite);
        if (error) throw error;
        return { total: (data || []).length, aulas: data || [] };
      }

      if (acao === 'avaliacoes') {
        const { data, error } = await supabase
          .from('avaliacoes')
          .select('id, titulo, data_avaliacao, peso, turmas_disciplinas(turma_id, disciplinas(nome))')
          .order('data_avaliacao', { ascending: false })
          .limit(limite);
        if (error) throw error;
        return { total: (data || []).length, avaliacoes: data || [] };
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

    default:
      throw Object.assign(new Error(`Módulo '${modulo}' não suportado.`), { statusCode: 400 });
  }
}

async function executarEscritaModulo(supabase, modulo, acao, dados = {}) {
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
      throw Object.assign(new Error(`Ação de escrita '${acao}' não suportada em pessoas.`), { statusCode: 400 });
    }

    default:
      throw Object.assign(
        new Error(`Escrita via agente não habilitada para o módulo '${modulo}'.`),
        { statusCode: 400 }
      );
  }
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

  // Endpoint de status/descoberta dos módulos liberados
  if (modulo === 'sistema') {
    const mapaSeguro = {};
    for (const mod of MODULOS_AGENTE) {
      mapaSeguro[mod] = permissoes[mod] || 'desativado';
    }
    mapaSeguro.financeiro = 'bloqueado_permanente';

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
      ? await executarEscritaModulo(supabase, modulo, acao, dadosPayload)
      : await executarLeituraModulo(supabase, modulo, acao, query);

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
