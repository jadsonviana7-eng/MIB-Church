import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import {
  getLinkPublicoListaAlimentos,
  abrirWhatsAppCompartilhar
} from './socialUtils';
import {
  ShoppingBasket,
  Copy,
  ExternalLink,
  Share2,
  MessageCircle,
  CheckCircle2,
  Clock,
  Calendar,
  MapPin,
  Search,
  Plus,
  Trash2,
  RefreshCw,
  BellRing,
  Phone
} from 'lucide-react';

export default function ListaAlimentosManager({ onToast }) {
  const [itens, setItens] = useState([]);
  const [compromissos, setCompromissos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [tabelaAusente, setTabelaAusente] = useState(false);

  const [subAba, setSubAba] = useState('compromissos'); // 'compromissos' | 'itens'
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');

  // Form novo item
  const [novoNome, setNovoNome] = useState('');
  const [novaUnidade, setNovaUnidade] = useState('Pct');
  const [novaMeta, setNovaMeta] = useState('20');
  const [novaCategoria, setNovaCategoria] = useState('Cesta Básica');

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    try {
      const [resItens, resComp] = await Promise.all([
        supabase
          .from('social_lista_alimentos_itens')
          .select('*')
          .order('ordem', { ascending: true })
          .order('nome', { ascending: true }),
        supabase
          .from('social_lista_alimentos_compromissos')
          .select('*')
          .order('data_entrega', { ascending: true })
          .order('criado_em', { ascending: false })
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

  const kpis = useMemo(() => {
    const metaTotal = itens.filter((i) => i.ativo).reduce((acc, i) => acc + (Number(i.quantidade_meta) || 0), 0);
    const garantidos = compromissos
      .filter((c) => c.status !== 'cancelado')
      .reduce((acc, c) => acc + (Number(c.quantidade) || 0), 0);
    const entregues = compromissos
      .filter((c) => c.status === 'entregue')
      .reduce((acc, c) => acc + (Number(c.quantidade) || 0), 0);
    const pendentes = compromissos.filter((c) => c.status === 'comprometido').length;
    return { metaTotal, garantidos, entregues, pendentes };
  }, [itens, compromissos]);

  const compromissosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return compromissos.filter((c) => {
      if (filtroStatus && c.status !== filtroStatus) return false;
      if (!q) return true;
      return (
        String(c.doador_nome || '').toLowerCase().includes(q) ||
        String(c.item_nome || '').toLowerCase().includes(q) ||
        String(c.local_entrega || '').toLowerCase().includes(q)
      );
    });
  }, [compromissos, busca, filtroStatus]);

  const linkPublico = getLinkPublicoListaAlimentos();

  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(linkPublico);
      onToast?.('Link público da Lista de Alimentos copiado!');
    } catch {
      onToast?.('Não foi possível copiar o link.');
    }
  };

  const lembrarDoadorWhatsApp = async (comp) => {
    const dataFormatada = comp.data_entrega
      ? new Date(`${comp.data_entrega}T00:00:00`).toLocaleDateString('pt-BR')
      : 'em breve';

    const mensagem =
      `Olá ${comp.doador_nome}, a paz do Senhor! 🙏\n\n` +
      `Passando com carinho para lembrar do seu compromisso na *Lista Solidária de Alimentos da MIB Church*:\n` +
      `🥫 *Item:* ${comp.quantidade} ${comp.unidade || 'UN'} de ${comp.item_nome}\n` +
      `📅 *Data prevista:* ${dataFormatada}\n` +
      `📍 *Local de entrega:* ${comp.local_entrega || 'Templo MIB Church'}\n\n` +
      `Muito obrigado por abençoar famílias através da sua generosidade! ❤️`;

    abrirWhatsAppCompartilhar(mensagem, comp.doador_telefone);

    const { error } = await supabase
      .from('social_lista_alimentos_compromissos')
      .update({
        lembretes_enviados: (Number(comp.lembretes_enviados) || 0) + 1,
        ultimo_lembrete_em: new Date().toISOString()
      })
      .eq('id', comp.id);

    if (!error) {
      onToast?.(`Lembrete aberto no WhatsApp para ${comp.doador_nome}!`);
      carregar(true);
    }
  };

  const marcarEntregue = async (comp) => {
    const { error } = await supabase
      .from('social_lista_alimentos_compromissos')
      .update({
        status: 'entregue',
        entregue_em: new Date().toISOString()
      })
      .eq('id', comp.id);
    if (!error) {
      onToast?.(`Entrega de ${comp.doador_nome} confirmada!`);
      carregar(true);
    }
  };

  const excluirCompromisso = async (id) => {
    if (!window.confirm('Remover este compromisso da lista?')) return;
    await supabase.from('social_lista_alimentos_compromissos').delete().eq('id', id);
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
          As tabelas <code className="font-mono">social_lista_alimentos_itens</code> e <code className="font-mono">social_lista_alimentos_compromissos</code> foram adicionadas ao final de <strong>supabase_modulo_social.sql</strong>. Execute-o no SQL Editor do Supabase e clique em atualizar.
        </p>
        <button type="button" onClick={() => carregar(false)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
          <RefreshCw size={14} /> Verificar Novamente
        </button>
      </div>
    );
  }

  const hojeISO = new Date().toISOString().split('T')[0];

  return (
    <div className="space-y-4">
      {/* Banner do Link Público da Lista de Alimentos */}
      <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-white/15 px-2.5 py-0.5 rounded-full">
            <ShoppingBasket size={12} /> Lista Digital Pública de Alimentos
          </div>
          <h3 className="text-base font-black">Envie o link nos grupos para a igreja marcar os alimentos</h3>
          <p className="text-xs text-emerald-50/90">
            Cada item marcado aparece aqui na hora com nome, data, local e botão de lembrete no WhatsApp.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={copiarLink}
            className="px-3.5 py-2 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Copy size={14} /> Copiar Link
          </button>
          <button
            type="button"
            onClick={() =>
              abrirWhatsAppCompartilhar(
                `🥫 *Lista Solidária de Alimentos — MIB Church*\n\nAcesse o link, marque os alimentos que deseja doar e informe a data de entrega no templo:\n${linkPublico}`
              )
            }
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
          <p className="text-[10px] font-black uppercase text-slate-400">Aguardando Entrega</p>
          <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">{kpis.pendentes}</p>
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
            Doadores & Compromissos ({compromissos.length})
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

      {/* SUB-ABA 1: COMPROMISSOS DOS DOADORES */}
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
              <option value="">Todos os status</option>
              <option value="comprometido">⏳ Aguardando Entrega</option>
              <option value="entregue">✓ Entregues</option>
            </select>
          </div>

          {compromissosFiltrados.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-[#17223b] border border-dashed border-slate-300 dark:border-[#2b3954] text-center text-xs text-slate-500">
              Nenhum compromisso registrado ainda. Compartilhe o link da lista acima!
            </div>
          ) : (
            <div className="space-y-2.5">
              {compromissosFiltrados.map((comp) => {
                const entregue = comp.status === 'entregue';
                const atrasado = !entregue && comp.data_entrega && comp.data_entrega < hojeISO;
                const ehHoje = !entregue && comp.data_entrega === hojeISO;
                return (
                  <div
                    key={comp.id}
                    className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            entregue
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : atrasado
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : ehHoje
                                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                          }`}
                        >
                          {entregue ? '✓ Entregue' : atrasado ? '⚠️ Data vencida' : ehHoje ? '📌 Entrega hoje' : '⏳ Comprometido'}
                        </span>
                        <h4 className="font-extrabold text-sm text-slate-800 dark:text-white">
                          {comp.quantidade} {comp.unidade || 'UN'} — {comp.item_nome}
                        </h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <span><strong>Doador:</strong> {comp.doador_nome}</span>
                        <span className="flex items-center gap-1"><Phone size={12} /> {comp.doador_telefone}</span>
                        <span className="flex items-center gap-1">
                          <Calendar size={12} /> {comp.data_entrega ? new Date(`${comp.data_entrega}T00:00:00`).toLocaleDateString('pt-BR') : '-'}
                        </span>
                        <span className="flex items-center gap-1"><MapPin size={12} /> {comp.local_entrega}</span>
                      </div>

                      {comp.observacoes && (
                        <p className="text-[11px] italic text-slate-500 dark:text-slate-400">“{comp.observacoes}”</p>
                      )}

                      {Number(comp.lembretes_enviados) > 0 && (
                        <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <BellRing size={12} /> Lembrado {comp.lembretes_enviados}x
                          {comp.ultimo_lembrete_em && ` • último em ${new Date(comp.ultimo_lembrete_em).toLocaleString('pt-BR')}`}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => lembrarDoadorWhatsApp(comp)}
                        className="px-3 py-2 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer transition"
                      >
                        <MessageCircle size={14} /> Lembrar no WhatsApp
                      </button>

                      {!entregue && (
                        <button
                          type="button"
                          onClick={() => marcarEntregue(comp)}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 size={14} /> Entregue
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => excluirCompromisso(comp.id)}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Excluir compromisso"
                      >
                        <Trash2 size={14} />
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
    </div>
  );
}
