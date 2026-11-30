import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { InfoTooltipButton } from '../ui';
import {
  getLinkPublicoListaAlimentos,
  getLinkCompartilhamentoListaAlimentos,
  abrirWhatsAppCompartilhar
} from './socialUtils';
import {
  ShoppingBasket,
  Copy,
  ExternalLink,
  Share2,
  MessageCircle,
  CheckCircle2,
  Calendar,
  MapPin,
  Search,
  Plus,
  Trash2,
  RefreshCw,
  BellRing,
  Phone,
  Edit3,
  X,
  UserCheck,
  ChevronRight,
  Save,
  RotateCcw
} from 'lucide-react';

function normalizarNome(txt = '') {
  return String(txt)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function ultimosDigitosTel(tel = '') {
  const d = String(tel || '').replace(/\D/g, '');
  return d.length >= 8 ? d.slice(-8) : d;
}

function identificarMembro(comp, pessoas = []) {
  if (!Array.isArray(pessoas) || pessoas.length === 0) return null;
  if (comp.pessoa_id) {
    const direto = pessoas.find((p) => String(p.id) === String(comp.pessoa_id));
    if (direto) return direto;
  }
  const telComp = ultimosDigitosTel(comp.doador_telefone);
  if (telComp.length >= 8) {
    const porTel = pessoas.find((p) => {
      const t1 = ultimosDigitosTel(p.telefone);
      const t2 = ultimosDigitosTel(p.celular);
      return (t1 && t1 === telComp) || (t2 && t2 === telComp);
    });
    if (porTel) return porTel;
  }
  const nomeComp = normalizarNome(comp.doador_nome);
  if (nomeComp.length >= 4) {
    const porNome = pessoas.find((p) => normalizarNome(p.nome) === nomeComp);
    if (porNome) return porNome;
  }
  return null;
}

export default function ListaAlimentosManager({ onToast, pessoas = [] }) {
  const [itens, setItens] = useState([]);
  const [compromissos, setCompromissos] = useState([]);
  const [configLista, setConfigLista] = useState({
    titulo: 'Lista Solidária de Alimentos',
    descricao_data: 'Domingo, Culto de Santa Ceia',
    data_evento: '',
    local_padrao: 'Templo MIB Church',
    observacao_publica: ''
  });
  const [modalConfigAberto, setModalConfigAberto] = useState(false);
  const [formConfig, setFormConfig] = useState({
    titulo: 'Lista Solidária de Alimentos',
    descricao_data: 'Domingo, Culto de Santa Ceia',
    data_evento: '',
    local_padrao: 'Templo MIB Church',
    observacao_publica: ''
  });
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [tabelaAusente, setTabelaAusente] = useState(false);

  const [subAba, setSubAba] = useState('compromissos'); // 'compromissos' | 'itens'
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');

  // Modal de detalhes do doador
  const [doadorChaveAtiva, setDoadorChaveAtiva] = useState(null);
  const [editandoId, setEditandoId] = useState(null);
  const [formEdit, setFormEdit] = useState({
    item_id: '',
    quantidade: 1,
    data_entrega: '',
    local_entrega: '',
    observacoes: ''
  });
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);

  // Form novo item da lista
  const [novoNome, setNovoNome] = useState('');
  const [novaUnidade, setNovaUnidade] = useState('Pct');
  const [novaMeta, setNovaMeta] = useState('20');
  const [novaCategoria, setNovaCategoria] = useState('Cesta Básica');

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    try {
      const [resItens, resComp, resCfg] = await Promise.all([
        supabase
          .from('social_lista_alimentos_itens')
          .select('*')
          .order('ordem', { ascending: true })
          .order('nome', { ascending: true }),
        supabase
          .from('social_lista_alimentos_compromissos')
          .select('*')
          .order('data_entrega', { ascending: true })
          .order('criado_em', { ascending: false }),
        supabase
          .from('social_lista_alimentos_config')
          .select('*')
          .eq('id', 'padrao')
          .maybeSingle()
      ]);

      const err = resItens.error || resComp.error;
      if (
        err &&
        (err.code === '42P01' ||
          String(err.message || '').includes('does not exist') ||
          String(err.message || '').includes('Could not find the table'))
      ) {
        setTabelaAusente(true);
        return;
      }

      setTabelaAusente(false);
      setItens(resItens.data || []);
      setCompromissos(resComp.data || []);
      if (!resCfg.error && resCfg.data) {
        setConfigLista({
          titulo: resCfg.data.titulo || 'Lista Solidária de Alimentos',
          descricao_data: resCfg.data.descricao_data || '',
          data_evento: resCfg.data.data_evento || '',
          local_padrao: resCfg.data.local_padrao || 'Templo MIB Church',
          observacao_publica: resCfg.data.observacao_publica || ''
        });
      }
    } catch (e) {
      console.error('Erro ao carregar lista de alimentos:', e);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar(false);
  }, [carregar]);

  // Estatísticas por item
  const statsPorItem = useMemo(() => {
    const map = {};
    for (const c of compromissos) {
      if (c.status === 'cancelado' || !c.item_id) continue;
      if (!map[c.item_id]) map[c.item_id] = { comprometido: 0, entregue: 0 };
      const q = Number(c.quantidade) || 0;
      map[c.item_id].comprometido += q;
      if (c.status === 'entregue') map[c.item_id].entregue += q;
    }
    return map;
  }, [compromissos]);

  // Agrupamento POR DOADOR (identificando automaticamente membros da igreja)
  const doadoresAgrupados = useMemo(() => {
    const mapa = new Map();
    for (const c of compromissos) {
      if (c.status === 'cancelado') continue;
      const membro = identificarMembro(c, pessoas);
      const telKey = ultimosDigitosTel(c.doador_telefone);
      const chave = membro
        ? `membro:${membro.id}`
        : telKey.length >= 8
          ? `tel:${telKey}`
          : `nome:${normalizarNome(c.doador_nome)}`;

      if (!mapa.has(chave)) {
        mapa.set(chave, {
          chave,
          nome: membro?.nome || c.doador_nome,
          telefone: c.doador_telefone || membro?.telefone || membro?.celular || '',
          membro,
          pessoaIdVinculado: c.pessoa_id || membro?.id || null,
          itens: [],
          totalUnidades: 0,
          pendentesCount: 0,
          entreguesCount: 0,
          proximaData: null,
          localPrincipal: c.local_entrega || 'Templo MIB Church',
          lembretesMax: 0,
          ultimoLembrete: null
        });
      }

      const grupo = mapa.get(chave);
      grupo.itens.push(c);
      grupo.totalUnidades += Number(c.quantidade) || 0;
      if (c.status === 'entregue') {
        grupo.entreguesCount += 1;
      } else {
        grupo.pendentesCount += 1;
        if (c.data_entrega && (!grupo.proximaData || c.data_entrega < grupo.proximaData)) {
          grupo.proximaData = c.data_entrega;
          grupo.localPrincipal = c.local_entrega || grupo.localPrincipal;
        }
      }
      const lemb = Number(c.lembretes_enviados) || 0;
      if (lemb > grupo.lembretesMax) grupo.lembretesMax = lemb;
      if (c.ultimo_lembrete_em && (!grupo.ultimoLembrete || c.ultimo_lembrete_em > grupo.ultimoLembrete)) {
        grupo.ultimoLembrete = c.ultimo_lembrete_em;
      }
    }

    return Array.from(mapa.values()).sort((a, b) => {
      if (a.pendentesCount > 0 && b.pendentesCount === 0) return -1;
      if (a.pendentesCount === 0 && b.pendentesCount > 0) return 1;
      if (a.proximaData && b.proximaData) return a.proximaData.localeCompare(b.proximaData);
      return a.nome.localeCompare(b.nome);
    });
  }, [compromissos, pessoas]);

  const doadoresFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return doadoresAgrupados.filter((g) => {
      if (filtroStatus === 'comprometido' && g.pendentesCount === 0) return false;
      if (filtroStatus === 'entregue' && g.pendentesCount > 0) return false;
      if (!q) return true;
      return (
        String(g.nome || '').toLowerCase().includes(q) ||
        String(g.telefone || '').toLowerCase().includes(q) ||
        String(g.localPrincipal || '').toLowerCase().includes(q) ||
        g.itens.some((it) => String(it.item_nome || '').toLowerCase().includes(q))
      );
    });
  }, [doadoresAgrupados, busca, filtroStatus]);

  const doadorModal = useMemo(
    () => doadoresAgrupados.find((g) => g.chave === doadorChaveAtiva) || null,
    [doadoresAgrupados, doadorChaveAtiva]
  );

  const kpis = useMemo(() => {
    const metaTotal = itens.filter((i) => i.ativo).reduce((acc, i) => acc + (Number(i.quantidade_meta) || 0), 0);
    const garantidos = compromissos
      .filter((c) => c.status !== 'cancelado')
      .reduce((acc, c) => acc + (Number(c.quantidade) || 0), 0);
    const entregues = compromissos
      .filter((c) => c.status === 'entregue')
      .reduce((acc, c) => acc + (Number(c.quantidade) || 0), 0);
    const doadoresPendentes = doadoresAgrupados.filter((g) => g.pendentesCount > 0).length;
    return { metaTotal, garantidos, entregues, doadoresPendentes };
  }, [itens, compromissos, doadoresAgrupados]);

  const linkPublico = getLinkPublicoListaAlimentos();
  const linkCompartilhar = getLinkCompartilhamentoListaAlimentos();

  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(linkCompartilhar);
      onToast?.('Link público com preview WhatsApp copiado!');
    } catch {
      onToast?.('Não foi possível copiar o link.');
    }
  };

  // Lembrete UNIFICADO via WhatsApp POR DOADOR (lista todos os itens pendentes dele em 1 mensagem!)
  const lembrarGrupoDoadorWhatsApp = async (grupo) => {
    const pendentes = grupo.itens.filter((i) => i.status !== 'entregue');
    const listaParaMsg = pendentes.length > 0 ? pendentes : grupo.itens;

    const linhasItens = listaParaMsg
      .map((it) => {
        const dt = it.data_entrega ? new Date(`${it.data_entrega}T00:00:00`).toLocaleDateString('pt-BR') : '';
        return `• *${it.quantidade} ${it.unidade || 'UN'}* de ${it.item_nome}${dt ? ` (Entrega: ${dt} — ${it.local_entrega || 'Templo MIB Church'})` : ''}`;
      })
      .join('\n');

    const mensagem =
      `Olá ${grupo.nome}, a paz do Senhor! 🙏\n\n` +
      `Passando com carinho para lembrar do seu compromisso na *Lista Solidária de Alimentos da MIB Church*:\n\n` +
      `${linhasItens}\n\n` +
      `Muito obrigado por abençoar famílias através da sua generosidade! ❤️`;

    abrirWhatsAppCompartilhar(mensagem, grupo.telefone);

    const ids = listaParaMsg.map((i) => i.id);
    const agora = new Date().toISOString();
    await Promise.all(
      listaParaMsg.map((it) =>
        supabase
          .from('social_lista_alimentos_compromissos')
          .update({
            lembretes_enviados: (Number(it.lembretes_enviados) || 0) + 1,
            ultimo_lembrete_em: agora
          })
          .eq('id', it.id)
      )
    );

    if (ids.length > 0) {
      onToast?.(`Lembrete unificado aberto no WhatsApp para ${grupo.nome}!`);
      carregar(true);
    }
  };

  const alternarStatusItem = async (comp) => {
    const proximo = comp.status === 'entregue' ? 'comprometido' : 'entregue';
    const { error } = await supabase
      .from('social_lista_alimentos_compromissos')
      .update({
        status: proximo,
        entregue_em: proximo === 'entregue' ? new Date().toISOString() : null
      })
      .eq('id', comp.id);
    if (!error) {
      onToast?.(proximo === 'entregue' ? 'Item marcado como entregue!' : 'Item reaberto como pendente.');
      carregar(true);
    }
  };

  const marcarTodosEntregues = async (grupo) => {
    const pendentesIds = grupo.itens.filter((i) => i.status !== 'entregue').map((i) => i.id);
    if (pendentesIds.length === 0) return;
    const { error } = await supabase
      .from('social_lista_alimentos_compromissos')
      .update({ status: 'entregue', entregue_em: new Date().toISOString() })
      .in('id', pendentesIds);
    if (!error) {
      onToast?.(`Todos os itens de ${grupo.nome} foram marcados como entregues!`);
      carregar(true);
    }
  };

  const vincularMembroAoGrupo = async (grupo, novoPessoaId) => {
    const ids = grupo.itens.map((i) => i.id);
    if (ids.length === 0) return;
    const { error } = await supabase
      .from('social_lista_alimentos_compromissos')
      .update({ pessoa_id: novoPessoaId || null })
      .in('id', ids);
    if (error) {
      if (String(error.message || '').includes('pessoa_id')) {
        onToast?.('Execute o SQL atualizado (supabase_modulo_social.sql) para ativar o vínculo com membros.');
      } else {
        onToast?.('Erro ao vincular membro.');
      }
      return;
    }
    onToast?.(novoPessoaId ? 'Doador vinculado ao cadastro de membro!' : 'Vínculo de membro removido.');
    if (novoPessoaId) setDoadorChaveAtiva(`membro:${novoPessoaId}`);
    carregar(true);
  };

  const iniciarEdicao = (comp) => {
    setEditandoId(comp.id);
    setFormEdit({
      item_id: comp.item_id || '',
      quantidade: Number(comp.quantidade) || 1,
      data_entrega: comp.data_entrega || '',
      local_entrega: comp.local_entrega || 'Templo MIB Church',
      observacoes: comp.observacoes || ''
    });
  };

  const salvarEdicaoItem = async (comp) => {
    setSalvandoEdicao(true);
    try {
      const itemSelecionado = itens.find((i) => i.id === formEdit.item_id);
      const { error } = await supabase
        .from('social_lista_alimentos_compromissos')
        .update({
          item_id: formEdit.item_id || comp.item_id,
          item_nome: itemSelecionado ? itemSelecionado.nome : comp.item_nome,
          unidade: itemSelecionado ? itemSelecionado.unidade : (comp.unidade || 'UN'),
          quantidade: Math.max(1, parseInt(formEdit.quantidade, 10) || 1),
          data_entrega: formEdit.data_entrega || comp.data_entrega,
          local_entrega: formEdit.local_entrega.trim() || 'Templo MIB Church',
          observacoes: formEdit.observacoes.trim()
        })
        .eq('id', comp.id);
      if (error) throw error;
      setEditandoId(null);
      onToast?.('Item doado atualizado com sucesso!');
      carregar(true);
    } catch {
      onToast?.('Erro ao salvar alteração do item.');
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const excluirCompromisso = async (id) => {
    if (!window.confirm('Remover este item da lista do doador?')) return;
    await supabase.from('social_lista_alimentos_compromissos').delete().eq('id', id);
    if (editandoId === id) setEditandoId(null);
    onToast?.('Item removido.');
    carregar(true);
  };

  const adicionarItem = async (e) => {
    e.preventDefault();
    if (!novoNome.trim()) return;
    const { error } = await supabase.from('social_lista_alimentos_itens').insert([{
      nome: novoNome.trim(),
      unidade: novaUnidade.trim() || 'UN',
      quantidade_meta: Math.max(1, parseInt(novaMeta, 10) || 10),
      categoria: novaCategoria.trim() || 'Cesta Básica',
      ativo: true,
      ordem: itens.length + 1
    }]);
    if (!error) {
      setNovoNome('');
      onToast?.('Alimento adicionado à lista pública!');
      carregar(true);
    }
  };

  const alternarAtivoItem = async (item) => {
    await supabase.from('social_lista_alimentos_itens').update({ ativo: !item.ativo }).eq('id', item.id);
    carregar(true);
  };

  const excluirItem = async (id) => {
    if (!window.confirm('Remover este alimento da lista?')) return;
    await supabase.from('social_lista_alimentos_itens').delete().eq('id', id);
    carregar(true);
  };

  if (tabelaAusente) {
    return (
      <div className="p-6 rounded-3xl bg-white dark:bg-[#17223b] border border-amber-200 dark:border-amber-800/60 space-y-3">
        <h3 className="font-black text-sm text-slate-800 dark:text-white">
          Execute o script atualizado no Supabase
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          As tabelas <code className="font-mono">social_lista_alimentos_itens</code> e <code className="font-mono">social_lista_alimentos_compromissos</code> estão em <strong>supabase_modulo_social.sql</strong>. Execute-o no SQL Editor do Supabase e clique em atualizar.
        </p>
        <button type="button" onClick={() => carregar(false)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
          <RefreshCw size={14} /> Verificar Novamente
        </button>
      </div>
    );
  }

  const salvarConfigLista = async (e) => {
    e.preventDefault();
    setSalvandoConfig(true);
    try {
      const payload = {
        id: 'padrao',
        titulo: formConfig.titulo.trim() || 'Lista Solidária de Alimentos',
        descricao_data: formConfig.descricao_data.trim(),
        data_evento: formConfig.data_evento || null,
        local_padrao: formConfig.local_padrao.trim() || 'Templo MIB Church',
        observacao_publica: formConfig.observacao_publica.trim(),
        atualizado_em: new Date().toISOString()
      };
      const { error } = await supabase
        .from('social_lista_alimentos_config')
        .upsert([payload], { onConflict: 'id' });
      if (error) {
        if (String(error.message || '').includes('does not exist') || error.code === '42P01') {
          onToast?.('Execute o SQL atualizado (supabase_modulo_social.sql) para criar social_lista_alimentos_config.');
        } else {
          onToast?.(error.message || 'Erro ao salvar configurações da lista.');
        }
        return;
      }
      setConfigLista({
        titulo: payload.titulo,
        descricao_data: payload.descricao_data,
        data_evento: payload.data_evento || '',
        local_padrao: payload.local_padrao,
        observacao_publica: payload.observacao_publica
      });
      setModalConfigAberto(false);
      onToast?.('Informações da lista atualizadas!');
    } finally {
      setSalvandoConfig(false);
    }
  };

  const hojeISO = new Date().toISOString().split('T')[0];

  return (
    <div className="space-y-4">
      {/* Banner do Link Público da Lista de Alimentos */}
      <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-white/15 px-2.5 py-0.5 rounded-full">
            <ShoppingBasket size={12} /> Lista Digital Pública de Alimentos
          </div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-black">{configLista.titulo}</h3>
            <InfoTooltipButton
              texto="Cada item marcado na lista pública é agrupado automaticamente por doador aqui, com identificação de membros da igreja, edição de itens e lembrete unificado no WhatsApp."
              variant="onDark"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-emerald-50">
            {(configLista.descricao_data || configLista.data_evento) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-black/20">
                <Calendar size={12} />
                {configLista.descricao_data}
                {configLista.data_evento
                  ? `${configLista.descricao_data ? ' • ' : ''}${new Date(`${configLista.data_evento}T00:00:00`).toLocaleDateString('pt-BR')}`
                  : ''}
              </span>
            )}
            {configLista.local_padrao && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-black/20">
                <MapPin size={12} /> {configLista.local_padrao}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setFormConfig(configLista);
              setModalConfigAberto(true);
            }}
            className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <Edit3 size={14} /> Editar Data / Local
          </button>
          <button
            type="button"
            onClick={copiarLink}
            className="px-3.5 py-2 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Copy size={14} /> Copiar Link
          </button>
          <button
            type="button"
            onClick={() => {
              const dtStr = configLista.data_evento
                ? new Date(`${configLista.data_evento}T00:00:00`).toLocaleDateString('pt-BR')
                : '';
              const ocasiao = [configLista.descricao_data, dtStr].filter(Boolean).join(' • ');
              abrirWhatsAppCompartilhar(
                `🥫 *${configLista.titulo} — MIB Church*\n` +
                  (ocasiao ? `📅 *Quando:* ${ocasiao}\n` : '') +
                  (configLista.local_padrao ? `📍 *Local:* ${configLista.local_padrao}\n` : '') +
                  `\nAcesse o link e marque os alimentos que deseja doar:\n${linkCompartilhar}`
              );
            }}
            className="px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 size={14} /> WhatsApp
          </button>
          <a
            href={linkPublico}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white"
            title="Abrir lista pública"
          >
            <ExternalLink size={15} />
          </a>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
          <p className="text-[10px] font-black uppercase text-slate-400">Meta da Lista</p>
          <p className="text-xl font-black text-slate-800 dark:text-white mt-1">{kpis.metaTotal}</p>
        </div>
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
          <p className="text-[10px] font-black uppercase text-slate-400">Garantidos</p>
          <p className="text-xl font-black text-teal-600 dark:text-teal-400 mt-1">{kpis.garantidos}</p>
        </div>
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
          <p className="text-[10px] font-black uppercase text-slate-400">Já Entregues</p>
          <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{kpis.entregues}</p>
        </div>
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
          <p className="text-[10px] font-black uppercase text-slate-400">Doadores Pendentes</p>
          <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">{kpis.doadoresPendentes}</p>
        </div>
      </div>

      {/* Sub-abas */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex p-1 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
          <button
            type="button"
            onClick={() => setSubAba('compromissos')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${
              subAba === 'compromissos' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Doadores ({doadoresAgrupados.length})
          </button>
          <button
            type="button"
            onClick={() => setSubAba('itens')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${
              subAba === 'itens' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Itens da Lista ({itens.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => carregar(false)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw size={13} className={carregando ? 'animate-spin' : ''} /> Atualizar
        </button>
      </div>

      {/* SUB-ABA 1: LISTA AGRUPADA POR DOADOR */}
      {subAba === 'compromissos' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por doador, alimento ou local..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs outline-none"
              />
            </div>
            <select
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold outline-none"
            >
              <option value="">Todos os doadores</option>
              <option value="comprometido">⏳ Com entregas pendentes</option>
              <option value="entregue">✓ Tudo entregue</option>
            </select>
          </div>

          {doadoresFiltrados.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-[#17223b] border border-dashed border-slate-300 dark:border-[#2b3954] text-center text-xs text-slate-500">
              Nenhum doador registrado ainda. Compartilhe o link da lista acima!
            </div>
          ) : (
            <div className="space-y-2.5">
              {doadoresFiltrados.map((grupo) => {
                const tudoEntregue = grupo.pendentesCount === 0;
                const atrasado = !tudoEntregue && grupo.proximaData && grupo.proximaData < hojeISO;
                const ehHoje = !tudoEntregue && grupo.proximaData === hojeISO;
                return (
                  <div
                    key={grupo.chave}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setEditandoId(null);
                      setDoadorChaveAtiva(grupo.chave);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setEditandoId(null);
                        setDoadorChaveAtiva(grupo.chave);
                      }
                    }}
                    className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] hover:border-emerald-400 dark:hover:border-emerald-600 transition shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-extrabold text-sm text-slate-800 dark:text-white truncate">
                          {grupo.nome}
                        </h4>
                        {grupo.membro && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            <UserCheck size={11} /> Membro MIB
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            tudoEntregue
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : atrasado
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : ehHoje
                                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {tudoEntregue
                            ? `✓ ${grupo.entreguesCount} entregue(s)`
                            : atrasado
                              ? `⚠️ ${grupo.pendentesCount} pendente(s) • vencida`
                              : ehHoje
                                ? `📌 ${grupo.pendentesCount} pendente(s) • hoje`
                                : `⏳ ${grupo.pendentesCount} pendente(s)`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <span><strong>{grupo.itens.length}</strong> alimento(s) ({grupo.totalUnidades} un)</span>
                        {grupo.telefone && (
                          <span className="flex items-center gap-1"><Phone size={12} /> {grupo.telefone}</span>
                        )}
                        {grupo.proximaData && (
                          <span className="flex items-center gap-1">
                            <Calendar size={12} /> {new Date(`${grupo.proximaData}T00:00:00`).toLocaleDateString('pt-BR')}
                          </span>
                        )}
                        <span className="flex items-center gap-1"><MapPin size={12} /> {grupo.localPrincipal}</span>
                      </div>

                      {grupo.lembretesMax > 0 && (
                        <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <BellRing size={12} /> Lembrado {grupo.lembretesMax}x
                          {grupo.ultimoLembrete && ` • último em ${new Date(grupo.ultimoLembrete).toLocaleString('pt-BR')}`}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => lembrarGrupoDoadorWhatsApp(grupo)}
                        className="px-3 py-2 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer transition"
                      >
                        <MessageCircle size={14} /> Lembrar no WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditandoId(null);
                          setDoadorChaveAtiva(grupo.chave);
                        }}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <span>Ver Itens</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* SUB-ABA 2: GERENCIAR ITENS & METAS DA LISTA */
        <div className="space-y-4">
          <form
            onSubmit={adicionarItem}
            className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Alimento</label>
              <input
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                placeholder="Ex: Arroz 5kg, Sardinha, Achocolatado..."
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Unidade</label>
              <input
                value={novaUnidade}
                onChange={(e) => setNovaUnidade(e.target.value)}
                placeholder="Pct / Un / Kg"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Meta (Qtd)</label>
              <input
                type="number"
                min="1"
                value={novaMeta}
                onChange={(e) => setNovaMeta(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Adicionar à Lista
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {itens.map((item) => {
              const st = statsPorItem[item.id] || { comprometido: 0, entregue: 0 };
              const meta = Number(item.quantidade_meta) || 1;
              const pct = Math.min(100, Math.round((st.comprometido / meta) * 100));
              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] space-y-2 ${!item.ativo ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-800 dark:text-white">{item.nome}</h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Garantidos: <strong>{st.comprometido}/{meta} {item.unidade}</strong> • Entregues: <strong>{st.entregue}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => alternarAtivoItem(item)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                          item.ativo ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {item.ativo ? 'Visível' : 'Oculto'}
                      </button>
                      <button type="button" onClick={() => excluirItem(item.id)} className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL DO DOADOR: ITENS MARCADOS + EDIÇÃO + VÍNCULO MEMBRO + WHATSAPP */}
      {doadorModal && (
        <div
          className="fixed inset-0 z-[145] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 pb-4 sm:p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[86dvh]">
            {/* Header */}
            <div className="shrink-0 p-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-black text-base truncate">{doadorModal.nome}</h3>
                  {doadorModal.membro && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/20">
                      <UserCheck size={11} /> Membro MIB
                    </span>
                  )}
                </div>
                <p className="text-xs text-emerald-50/90 mt-0.5">
                  {doadorModal.telefone || 'Sem telefone'} • {doadorModal.itens.length} item(ns) marcado(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditandoId(null);
                  setDoadorChaveAtiva(null);
                }}
                className="p-2 rounded-xl hover:bg-white/15 cursor-pointer"
                aria-label="Fechar"
              >
                <X size={18} />
              </button>
            </div>

            {/* Corpo rolável */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Identificação / Vínculo com Membro da Igreja */}
              {pessoas.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/50 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-blue-800 dark:text-blue-200">
                    <UserCheck size={15} />
                    <span>Vínculo com Membro (exibe na ficha do membro)</span>
                  </div>
                  <select
                    value={doadorModal.pessoaIdVinculado || ''}
                    onChange={(e) => vincularMembroAoGrupo(doadorModal, e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none"
                  >
                    <option value="">Doador externo / Sem vínculo com membro</option>
                    {pessoas.slice(0, 500).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Lista de Itens do Doador */}
              <div className="space-y-2.5">
                {doadorModal.itens.map((comp) => {
                  const entregue = comp.status === 'entregue';
                  const emEdicao = editandoId === comp.id;

                  if (emEdicao) {
                    return (
                      <div key={comp.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-emerald-400 dark:border-emerald-700 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-8">
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Alimento</label>
                            <select
                              value={formEdit.item_id}
                              onChange={(e) => setFormEdit((prev) => ({ ...prev, item_id: e.target.value }))}
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-xs font-bold outline-none"
                            >
                              {itens.map((i) => (
                                <option key={i.id} value={i.id}>{i.nome} ({i.unidade})</option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-4">
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Quantidade</label>
                            <input
                              type="number"
                              min="1"
                              value={formEdit.quantidade}
                              onChange={(e) => setFormEdit((prev) => ({ ...prev, quantidade: e.target.value }))}
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-xs font-bold outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Data Prevista</label>
                            <input
                              type="date"
                              value={formEdit.data_entrega}
                              onChange={(e) => setFormEdit((prev) => ({ ...prev, data_entrega: e.target.value }))}
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-xs font-bold outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Local de Entrega</label>
                            <input
                              value={formEdit.local_entrega}
                              onChange={(e) => setFormEdit((prev) => ({ ...prev, local_entrega: e.target.value }))}
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-xs font-bold outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Observação</label>
                          <input
                            value={formEdit.observacoes}
                            onChange={(e) => setFormEdit((prev) => ({ ...prev, observacoes: e.target.value }))}
                            placeholder="Observação opcional..."
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-xs outline-none"
                          />
                        </div>

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditandoId(null)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={salvandoEdicao}
                            onClick={() => salvarEdicaoItem(comp)}
                            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1 cursor-pointer"
                          >
                            <Save size={13} /> Salvar
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={comp.id}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-[#2b3954] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                              entregue
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {entregue ? '✓ Entregue' : '⏳ Pendente'}
                          </span>
                          <p className="font-extrabold text-sm text-slate-800 dark:text-white">
                            {comp.quantidade} {comp.unidade || 'UN'} — {comp.item_nome}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="flex items-center gap-1">
                            <Calendar size={11} /> {comp.data_entrega ? new Date(`${comp.data_entrega}T00:00:00`).toLocaleDateString('pt-BR') : '-'}
                          </span>
                          <span className="flex items-center gap-1"><MapPin size={11} /> {comp.local_entrega}</span>
                        </div>
                        {comp.observacoes && (
                          <p className="text-[11px] italic text-slate-500">“{comp.observacoes}”</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => iniciarEdicao(comp)}
                          className="p-2 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
                          title="Editar item / quantidade / data"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => alternarStatusItem(comp)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
                            entregue
                              ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          {entregue ? <RotateCcw size={13} /> : <CheckCircle2 size={13} />}
                          <span>{entregue ? 'Reabrir' : 'Entregue'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => excluirCompromisso(comp.id)}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-500 cursor-pointer"
                          title="Excluir item"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Rodapé fixo do modal */}
            <div className="shrink-0 p-3.5 sm:p-4 border-t border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => lembrarGrupoDoadorWhatsApp(doadorModal)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageCircle size={15} /> Lembrar Doador no WhatsApp
              </button>
              {doadorModal.pendentesCount > 0 && (
                <button
                  type="button"
                  onClick={() => marcarTodosEntregues(doadorModal)}
                  className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 size={15} /> Marcar Todos Entregues
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDITAR INFORMAÇÕES DA LISTA (DATA / OCASIÃO / LOCAL) */}
      {modalConfigAberto && (
        <div
          className="fixed inset-0 z-[145] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 pb-4 sm:p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[86dvh]">
            <div className="shrink-0 p-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar size={18} />
                <h3 className="font-black text-sm">Informações da Lista de Alimentos</h3>
              </div>
              <button type="button" onClick={() => setModalConfigAberto(false)} className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={salvarConfigLista} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Título da Lista</label>
                <input
                  value={formConfig.titulo}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, titulo: e.target.value }))}
                  placeholder="Ex: Lista Solidária de Alimentos"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7">
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Ocasião / Descrição da Data</label>
                  <input
                    value={formConfig.descricao_data}
                    onChange={(e) => setFormConfig((prev) => ({ ...prev, descricao_data: e.target.value }))}
                    placeholder="Ex: Domingo, Culto de Santa Ceia"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Data Oficial (Calendário)</label>
                  <input
                    type="date"
                    value={formConfig.data_evento}
                    onChange={(e) => setFormConfig((prev) => ({ ...prev, data_evento: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Local Padrão de Entrega</label>
                <input
                  value={formConfig.local_padrao}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, local_padrao: e.target.value }))}
                  placeholder="Ex: Templo MIB Church — Recepção"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Aviso / Observação na Capa (opcional)</label>
                <textarea
                  rows={2}
                  value={formConfig.observacao_publica}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, observacao_publica: e.target.value }))}
                  placeholder="Ex: Entregar na mesa da Ação Social antes do culto das 18h."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none resize-none"
                />
              </div>
            </form>

            <div className="shrink-0 p-4 border-t border-slate-200 dark:border-[#2b3954] flex justify-end gap-2">
              <button type="button" onClick={() => setModalConfigAberto(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                Cancelar
              </button>
              <button type="button" disabled={salvandoConfig} onClick={salvarConfigLista} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                <Save size={14} /> Salvar Informações
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
