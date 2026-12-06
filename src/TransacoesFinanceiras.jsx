import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Check, ChevronDown, RotateCcw, FileSpreadsheet } from 'lucide-react';
import { supabase } from './supabaseClient';
import { PageHeader, Card, CardHeader, SelectFiltro } from './ui';
import { registrarLogFinanceiro } from './financeiroUtils';
import { mascaraMoeda, desmascararMoeda } from './mascaras';
import ModalImportarNFCe from './ModalImportarNFCe';
import ModalImportarExtratoBB from './ModalImportarExtratoBB';

// Cache em memória para abertura instantânea da aba de Transações
const cacheTransacoes = {
  porFiltro: {},
  contas: null,
  categorias: null,
  pessoas: null
};

const normalizarTransacaoItem = (t) => ({
  ...t,
  contribuinte: t.contribuinte ?? t.pessoas?.nome,
  categoria: t.categoria ?? t.categorias_financeiras?.nome,
  conta: t.conta ?? t.contas_financeiras?.nome
});

const filtrarTransacoesPrecarregadas = (lista, {
  dataInicioFiltro,
  dataFimFiltro,
  tipoTransacaoFiltro,
  statusTransacaoFiltro,
  contasSelecionadas,
  categoriasSelecionadas,
  temAcessoTotal,
  membroId
}) => {
  if (!Array.isArray(lista) || lista.length === 0) return null;
  const tipoAlvo = tipoTransacaoFiltro ? tipoTransacaoFiltro.toLowerCase() : '';
  const statusAlvo = statusTransacaoFiltro ? statusTransacaoFiltro.toLowerCase() : '';
  return lista
    .filter((t) => {
      if (dataInicioFiltro && (!t.data || t.data < dataInicioFiltro)) return false;
      if (dataFimFiltro && (!t.data || t.data > dataFimFiltro)) return false;
      if (tipoAlvo && String(t.tipo || '').toLowerCase() !== tipoAlvo) return false;
      if (statusAlvo && String(t.status || '').toLowerCase() !== statusAlvo) return false;
      if (contasSelecionadas.length > 0 && !contasSelecionadas.map(String).includes(String(t.conta_id))) return false;
      if (categoriasSelecionadas.length > 0 && !categoriasSelecionadas.map(String).includes(String(t.categoria_id))) return false;
      if (!temAcessoTotal && membroId && String(t.pessoa_id) !== String(membroId)) return false;
      return true;
    })
    .map(normalizarTransacaoItem);
};

export default function TransacoesFinanceiras({
  dataInicioFiltro, setDataInicioFiltro,
  dataFimFiltro, setDataFimFiltro,
  tipoTransacaoFiltro, setTipoTransacaoFiltro,
  statusTransacaoFiltro, setStatusTransacaoFiltro,
  contaFiltro, setContaFiltro,
  categoriaFiltro, setCategoriaFiltro,
  transacoesIniciais,
  contasIniciais,
  categoriasIniciais,
  usuarioLogado,
  membroLogado,
  hasAccess,
  filtrosMobileAberto, setFiltrosMobileAberto,
  onVoltar,
}) {
  const [modalTransacao, setModalTransacao] = useState({ aberto: false, tipo: 'receita', dados: null });
  const [calendarioAberto, setCalendarioAberto] = useState(false);
  const [viewDate, setViewDate] = useState(new Date());
  const [contasDisponiveis, setContasDisponiveis] = useState(() => (
    Array.isArray(contasIniciais) && contasIniciais.length > 0 ? contasIniciais : (cacheTransacoes.contas || [])
  ));
  const [categoriasDisponiveis, setCategoriasDisponiveis] = useState(() => (
    Array.isArray(categoriasIniciais) && categoriasIniciais.length > 0 ? categoriasIniciais : (cacheTransacoes.categorias || [])
  ));
  const [pessoasDisponiveis, setPessoasDisponiveis] = useState(() => cacheTransacoes.pessoas || []);

  const podeEditar = hasAccess('Financeiro', 'Transações', 'editar');
  const temAcessoFinanceiro = hasAccess('Financeiro');

  // Normaliza filtros de Conta e Categoria como arrays para suportar multi-seleção
  const contasSelecionadas = useMemo(() => (
    Array.isArray(contaFiltro) ? contaFiltro : (contaFiltro ? [contaFiltro] : [])
  ), [contaFiltro]);

  const categoriasSelecionadas = useMemo(() => (
    Array.isArray(categoriaFiltro) ? categoriaFiltro : (categoriaFiltro ? [categoriaFiltro] : [])
  ), [categoriaFiltro]);

  const filtroCacheKey = useMemo(() => [
    dataInicioFiltro || '',
    dataFimFiltro || '',
    tipoTransacaoFiltro || '',
    statusTransacaoFiltro || '',
    contasSelecionadas.join(','),
    categoriasSelecionadas.join(','),
    temAcessoFinanceiro ? '1' : '0',
    membroLogado?.id || ''
  ].join('|'), [
    dataInicioFiltro, dataFimFiltro, tipoTransacaoFiltro, statusTransacaoFiltro,
    contasSelecionadas, categoriasSelecionadas, temAcessoFinanceiro, membroLogado?.id
  ]);

  const listaInicialTransacoes = useMemo(() => {
    if (cacheTransacoes.porFiltro[filtroCacheKey]) {
      return cacheTransacoes.porFiltro[filtroCacheKey];
    }
    return filtrarTransacoesPrecarregadas(transacoesIniciais, {
      dataInicioFiltro,
      dataFimFiltro,
      tipoTransacaoFiltro,
      statusTransacaoFiltro,
      contasSelecionadas,
      categoriasSelecionadas,
      temAcessoTotal: temAcessoFinanceiro,
      membroId: membroLogado?.id
    });
  }, [
    filtroCacheKey, transacoesIniciais, dataInicioFiltro, dataFimFiltro,
    tipoTransacaoFiltro, statusTransacaoFiltro, contasSelecionadas,
    categoriasSelecionadas, temAcessoFinanceiro, membroLogado?.id
  ]);

  const [transacoes, setTransacoes] = useState(() => listaInicialTransacoes || []);
  const [carregando, setCarregando] = useState(() => !listaInicialTransacoes);
  const [buscaNome, setBuscaNome] = useState('');
  const [filtroPix, setFiltroPix] = useState(''); // '' (todos), 'pix' (apenas pix), 'outros' (não pix)

  useEffect(() => {
    if (listaInicialTransacoes) {
      setTransacoes(listaInicialTransacoes);
      setCarregando(false);
    }
  }, [listaInicialTransacoes]);

  // Lógica para o seletor de período simplificado (Mobile)
  const labelPeriodoMobile = useMemo(() => {
    if (!dataInicioFiltro) return 'Todo o período';
    const d = new Date(dataInicioFiltro + 'T00:00:00');
    return d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
  }, [dataInicioFiltro]);

  const mudarMesMobile = (offset) => {
    const dataBase = dataInicioFiltro ? new Date(dataInicioFiltro + 'T00:00:00') : new Date();
    const novaData = new Date(dataBase.getFullYear(), dataBase.getMonth() + offset, 1);
    const y = novaData.getFullYear();
    const m = String(novaData.getMonth() + 1).padStart(2, '0');
    const ultimoDia = new Date(y, novaData.getMonth() + 1, 0).getDate();

    setDataInicioFiltro(`${y}-${m}-01`);
    setDataFimFiltro(`${y}-${m}-${String(ultimoDia).padStart(2, '0')}`);
  };

  const abrirModal = (tipo, transacao = null) => {
    setModalTransacao({ aberto: true, tipo, dados: transacao });
  };

  useEffect(() => {
    const onNovaTransacao = (e) => {
      if (!podeEditar) return;
      const tipo = e?.detail === 'despesa' ? 'despesa' : 'receita';
      setModalTransacao({ aberto: true, tipo, dados: null });
    };
    window.addEventListener('mib-financeiro-nova-transacao', onNovaTransacao);
    return () => window.removeEventListener('mib-financeiro-nova-transacao', onNovaTransacao);
  }, [podeEditar]);

  const [modalExtratoAberto, setModalExtratoAberto] = useState(false);

  // Helper para evitar problemas de fuso horário ao converter para YYYY-MM-DD
  const formatarParaISO = (date) => {
    if (!date) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const formatarExibicao = (iso) => {
    if (!iso) return '__/__/__';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y.slice(-2)}`;
  };

  // Fecha o calendário ao clicar fora
  useEffect(() => {
    if (!calendarioAberto) return;
    const handleClickOutside = (e) => {
      if (!e.target.closest('.datepicker-container')) {
        setCalendarioAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [calendarioAberto]);

  // Lógica para gerar os dias do calendário
  const diasCalendario = useMemo(() => {
    const ano = viewDate.getFullYear();
    const mes = viewDate.getMonth();
    const primeiroDiaMes = new Date(ano, mes, 1).getDay();
    const ultimoDiaMes = new Date(ano, mes + 1, 0).getDate();

    const dias = [];
    // Dias vazios para alinhar o início da semana (ajustado para começar na segunda ou domingo conforme preferência)
    for (let i = 0; i < (primeiroDiaMes === 0 ? 6 : primeiroDiaMes - 1); i++) {
      dias.push(null);
    }
    for (let d = 1; d <= ultimoDiaMes; d++) {
      dias.push(new Date(ano, mes, d));
    }
    return dias;
  }, [viewDate]);

  const handleSelecionarDia = (data) => {
    const dataStr = formatarParaISO(data);

    if (!dataInicioFiltro || (dataInicioFiltro && dataFimFiltro)) {
      setDataInicioFiltro(dataStr);
      setDataFimFiltro('');
    } else {
      if (dataStr < dataInicioFiltro) {
        setDataFimFiltro(dataInicioFiltro);
        setDataInicioFiltro(dataStr);
      } else {
        setDataFimFiltro(dataStr);
      }
      setCalendarioAberto(false);
    }
  };

  const estaNoRange = (data) => {
    if (!data || !dataInicioFiltro || !dataFimFiltro) return false;
    const d = formatarParaISO(data);
    return d >= dataInicioFiltro && d <= dataFimFiltro;
  };

  const mesNome = viewDate.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });

  const CalendarPopup = () => (
    <div className="absolute top-full right-0 mt-2 z-[100] bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-2xl rounded-2xl p-4 w-72 animate-in fade-in zoom-in duration-200">
      <div className="flex items-center justify-between mb-4">
        <button
          type="button" // Adicionado type="button" para evitar submit de formulário
          onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))}
          className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 dark:text-slate-300"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <span className="text-sm font-normal text-slate-700 dark:text-slate-200">{mesNome}</span>
        <button
          type="button" // Adicionado type="button"
          onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))}
          className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 dark:text-slate-300"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 mb-2">
        {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => (
          <div key={i} className="text-sm font-normal text-slate-300 text-center">{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {diasCalendario.map((dia, i) => {
          if (!dia) return <div key={`empty-${i}`} />;
          const dStr = formatarParaISO(dia);
          const isInicio = dStr === dataInicioFiltro;
          const isFim = dStr === dataFimFiltro;
          const isRange = estaNoRange(dia);
          const isHoje = dStr === formatarParaISO(new Date());

          return (
            <button
              key={dStr}
              onClick={() => handleSelecionarDia(dia)}
              className={`
                h-9 w-9 text-sm font-normal rounded-lg transition-all border border-transparent
                ${isInicio || isFim ? 'bg-[#1e3a8a] dark:bg-blue-600 text-white shadow-md !font-bold' :
                  isRange ? 'bg-blue-50 dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-300' :
                    isHoje ? 'text-[#2563eb] dark:text-blue-400 border border-blue-200 dark:border-blue-700' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}
              `}
            >
              {dia.getDate()}
            </button>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between gap-2">
        <button
          type="button" // Adicionado type="button"
          onClick={() => { setDataInicioFiltro(''); setDataFimFiltro(''); setCalendarioAberto(false); }}
          className="text-sm font-normal text-rose-500 hover:underline"
        >
          Limpar
        </button>
        <button
          type="button" // Adicionado type="button"
          onClick={() => setCalendarioAberto(false)}
          className="text-sm font-normal text-slate-400 hover:text-slate-600"
        >
          Fechar
        </button>
      </div>
    </div>
  );

  const formatarDataExibicao = (iso) => {
    if (!iso) return '__/__/__';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y.slice(-2)}`;
  };

  // Função principal para carregar transações com filtros
  const carregarTransacoes = useCallback(async () => {
    if (!cacheTransacoes.porFiltro[filtroCacheKey] && !(Array.isArray(transacoesIniciais) && transacoesIniciais.length > 0)) {
      setCarregando(true);
    }
    try {
      let query = supabase
        .from('transacoes_financeiras')
        .select('*, pessoas(nome), categorias_financeiras(nome), contas_financeiras(nome)')
        .order('data', { ascending: false });

      if (dataInicioFiltro) query = query.gte('data', dataInicioFiltro);
      if (dataFimFiltro) query = query.lte('data', dataFimFiltro);
      if (tipoTransacaoFiltro) query = query.eq('tipo', tipoTransacaoFiltro.toLowerCase());
      if (statusTransacaoFiltro) query = query.eq('status', statusTransacaoFiltro.toLowerCase());
      if (contasSelecionadas.length === 1) query = query.eq('conta_id', contasSelecionadas[0]);
      else if (contasSelecionadas.length > 1) query = query.in('conta_id', contasSelecionadas);
      if (categoriasSelecionadas.length === 1) query = query.eq('categoria_id', categoriasSelecionadas[0]);
      else if (categoriasSelecionadas.length > 1) query = query.in('categoria_id', categoriasSelecionadas);
      if (!hasAccess('Financeiro') && membroLogado?.id) query = query.eq('pessoa_id', membroLogado.id);

      const { data, error } = await query;
      if (error) throw error;

      const normalizadas = (data || []).map(normalizarTransacaoItem);
      cacheTransacoes.porFiltro[filtroCacheKey] = normalizadas;
      setTransacoes(normalizadas);
    } catch (error) {
      console.error('Erro ao carregar transações:', error);
    } finally {
      setCarregando(false);
    }
  }, [filtroCacheKey, transacoesIniciais, dataInicioFiltro, dataFimFiltro, tipoTransacaoFiltro, statusTransacaoFiltro, contasSelecionadas, categoriasSelecionadas, hasAccess, membroLogado?.id]);

  useEffect(() => {
    // Carrega dados auxiliares em paralelo ao montar o componente
    const carregarAuxiliares = async () => {
      try {
        const [resContas, resCategorias, resPessoas] = await Promise.all([
          supabase.from('contas_financeiras').select('id, nome').order('nome'),
          supabase.from('categorias_financeiras').select('id, nome, tipo').order('nome'),
          supabase.from('pessoas').select('id, nome').neq('status', 'excluido').order('nome')
        ]);

        if (resContas.error) console.warn('Erro ao carregar contas financeiras:', resContas.error.message);
        if (resContas.data) {
          cacheTransacoes.contas = resContas.data;
          setContasDisponiveis(resContas.data);
        }

        if (resCategorias.error) console.warn('Erro ao carregar categorias financeiras:', resCategorias.error.message);
        if (resCategorias.data) {
          cacheTransacoes.categorias = resCategorias.data;
          setCategoriasDisponiveis(resCategorias.data);
        }

        if (resPessoas.error) console.warn('Erro ao carregar pessoas:', resPessoas.error.message);
        if (resPessoas.data) {
          cacheTransacoes.pessoas = resPessoas.data;
          setPessoasDisponiveis(resPessoas.data);
        }
      } catch (error) {
        console.error('Erro ao carregar dados financeiros:', error);
      }
    };

    carregarAuxiliares();
  }, []); // Array de dependência vazio para rodar apenas uma vez

  const handleQuickDelete = async (e, t) => {
    e.stopPropagation();
    if (!(await window.confirmModal('Excluir Lançamento', 'Tem certeza que deseja excluir este lançamento permanentemente?'))) return;
    try {
      const { error } = await supabase
        .from('transacoes_financeiras')
        .delete()
        .eq('id', t.id);
      if (error) throw error;
      await registrarLogFinanceiro(
        usuarioLogado?.email,
        'Exclusão de Transação',
        `Removeu ${t.tipo}: ${t.descricao} (R$ ${t.valor})`
      );
      carregarTransacoes();
    } catch (err) {
      alert('Erro ao excluir lançamento: ' + err.message);
    }
  };

  useEffect(() => {
    carregarTransacoes();
  }, [carregarTransacoes]);

  // Funções de atalho para o seletor de data (inspirado no ngb-datepicker)
  const setPeriodoRapido = (tipo) => {
    const hoje = new Date();
    let inicio = new Date();
    let fim = new Date();

    switch (tipo) {
      case 'hoje': break;
      case 'ontem':
        inicio.setDate(hoje.getDate() - 1);
        fim.setDate(hoje.getDate() - 1);
        break;
      case '7dias':
        inicio.setDate(hoje.getDate() - 7);
        break;
      case '30dias':
        inicio.setDate(hoje.getDate() - 30);
        break;
      case 'mes_atual':
        inicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
        break;
      case 'mes_anterior':
        inicio = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
        fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
        break;
      case 'limpar':
        setDataInicioFiltro('');
        setDataFimFiltro('');
        setBuscaNome('');
        setFiltroPix('');
        return;
    }
    setDataInicioFiltro(formatarParaISO(inicio));
    setDataFimFiltro(formatarParaISO(fim));
  };

  // Limpa todos os filtros e retorna ao período padrão: 1º dia do mês atual até a data atual
  const limparFiltros = () => {
    const hoje = new Date();
    const inicioMesAtual = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    setDataInicioFiltro(formatarParaISO(inicioMesAtual));
    setDataFimFiltro(formatarParaISO(hoje));
    setTipoTransacaoFiltro('');
    setStatusTransacaoFiltro('');
    setContaFiltro([]);
    setCategoriaFiltro([]);
    setBuscaNome('');
    setFiltroPix('');
    setViewDate(hoje);
    setCalendarioAberto(false);
  };

  // Helper para normalizar textos removendo acentos e convertendo para minúsculas
  const normalizarTexto = (str) => {
    if (!str) return '';
    return String(str)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  };

  // Helper para identificar se a transação é uma entrada/recebimento via PIX
  const ehTransacaoPix = (t) => {
    return Boolean(
      t.via_pix === true ||
      t.forma_pagamento?.toUpperCase() === 'PIX' ||
      t.anotacoes?.includes('[Via Pix]')
    );
  };

  // Filtra as transações em tempo real por nome e por PIX
  const transacoesFiltradas = useMemo(() => {
    let lista = transacoes;

    // Filtro específico para entradas via PIX
    if (filtroPix === 'pix') {
      lista = lista.filter(t => ehTransacaoPix(t));
    } else if (filtroPix === 'outros') {
      lista = lista.filter(t => !ehTransacaoPix(t));
    }

    if (!buscaNome.trim()) return lista;
    const termo = normalizarTexto(buscaNome.trim());

    return lista.filter(t => {
      const contribuinte = normalizarTexto(t.contribuinte || t.pessoas?.nome);
      const descricao = normalizarTexto(t.descricao);
      const obs = normalizarTexto(t.observacoes || t.observacao || t.anotacoes);
      const categoria = normalizarTexto(t.categoria || t.categorias_financeiras?.nome);
      const conta = normalizarTexto(t.conta || t.contas_financeiras?.nome);

      return (
        contribuinte.includes(termo) ||
        descricao.includes(termo) ||
        obs.includes(termo) ||
        categoria.includes(termo) ||
        conta.includes(termo)
      );
    });
  }, [transacoes, buscaNome, filtroPix]);

  // Filtra as categorias com base no tipo selecionado
  const categoriasFiltradas = useMemo(() => {
    const tipoBusca = tipoTransacaoFiltro?.toLowerCase();
    if (tipoBusca === 'receita') return categoriasDisponiveis.filter(c => c.tipo === 'receita');
    if (tipoBusca === 'despesa') return categoriasDisponiveis.filter(c => c.tipo === 'despesa');
    return categoriasDisponiveis;
  }, [categoriasDisponiveis, tipoTransacaoFiltro]);

  // Cálculo do sumário baseado nas transações filtradas
  const resumoMensal = useMemo(() => {
    return transacoesFiltradas.reduce((acc, t) => {
      const tipo = t.tipo?.toLowerCase();
      const status = t.status?.toLowerCase();
      const valor = Number(t.valor) || 0;

      if (tipo === 'receita' && status === 'pago') acc.recebido += valor;
      if (tipo === 'despesa' && status === 'pago') acc.pago += valor;
      if (tipo === 'despesa' && status === 'pendente') acc.aPagar += valor;
      return acc;
    }, { recebido: 0, pago: 0, aPagar: 0 });
  }, [transacoesFiltradas]);

  // Efeito para remover categorias selecionadas que não pertençam mais ao tipo escolhido
  useEffect(() => {
    if (categoriasSelecionadas.length > 0 && tipoTransacaoFiltro) {
      const tipoAtual = tipoTransacaoFiltro.toLowerCase();
      if (tipoAtual === 'receita' || tipoAtual === 'despesa') {
        const validas = categoriasSelecionadas.filter(
          (catId) => categoriasDisponiveis.find(c => c.id === catId)?.tipo === tipoAtual
        );
        if (validas.length !== categoriasSelecionadas.length) {
          setCategoriaFiltro(validas);
        }
      }
    }
  }, [tipoTransacaoFiltro, categoriasDisponiveis, categoriasSelecionadas, setCategoriaFiltro]);

  return (
    <div className="space-y-6 mx-1">
      {/* Seção de Filtros e Atalhos - Desktop */}
      <div className="space-y-4">
        <div className="hidden md:grid md:grid-cols-3 lg:grid-cols-4 gap-3 items-end">
          {/* Campo de Pesquisa por Nome */}
          <div className="md:col-span-2 lg:col-span-2 min-w-0">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">Pesquisar por Nome</label>
            <div className="relative flex items-center">
              <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Nome do contribuinte ou descrição..."
                value={buscaNome}
                onChange={(e) => setBuscaNome(e.target.value)}
                className="w-full pl-9 pr-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#1e3a8a] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#1e3a8a]/10 transition-all shadow-sm h-[42px]"
              />
              {buscaNome && (
                <button
                  type="button"
                  onClick={() => setBuscaNome('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-full cursor-pointer text-xs font-bold flex items-center justify-center"
                  title="Limpar busca"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
          <div className="min-w-0 relative datepicker-container">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">Data da Movimentação</label>
            <div
              onClick={() => setCalendarioAberto(!calendarioAberto)}
              className={`flex items-center gap-2 px-3 h-[42px] bg-white dark:bg-slate-900 border rounded-xl cursor-pointer transition-all shadow-sm group ${calendarioAberto ? 'border-[#1e3a8a] dark:border-blue-500 ring-2 ring-[#1e3a8a]/10' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'}`}
            >
              <svg className="w-4 h-4 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <div className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-200 tracking-tight truncate">
                <span>{formatarDataExibicao(dataInicioFiltro)}</span>
                <span className="text-slate-300 dark:text-slate-600">→</span>
                <span>{formatarDataExibicao(dataFimFiltro)}</span>
              </div>
            </div>
            {calendarioAberto && <CalendarPopup />}
          </div>
          <div className="min-w-0"><SelectFiltro label="Tipo" valor={tipoTransacaoFiltro} onChange={setTipoTransacaoFiltro} opcoes={['Receita', 'Despesa', 'Transferência']} /></div>
          <div className="min-w-0"><SelectFiltro label="Status" valor={statusTransacaoFiltro} onChange={setStatusTransacaoFiltro} opcoes={['Pago', 'Pendente', 'Cancelado']} /></div>
          <div className="min-w-0">
            <MultiSelectCheckboxFiltro
              label="Conta"
              selecionados={contasSelecionadas}
              onChange={setContaFiltro}
              opcoes={contasDisponiveis.map(c => ({ valor: c.id, label: c.nome }))}
              placeholder="Todas"
            />
          </div>
          <div className="min-w-0">
            <MultiSelectCheckboxFiltro
              label="Categoria"
              selecionados={categoriasSelecionadas}
              onChange={setCategoriaFiltro}
              opcoes={categoriasFiltradas.map(c => ({ valor: c.id, label: c.nome }))}
              placeholder="Todas"
            />
          </div>
          <div className="min-w-0">
            <SelectFiltro
              label="Via PIX"
              valor={filtroPix}
              onChange={setFiltroPix}
              opcoes={[
                { valor: 'pix', label: 'Apenas PIX' },
                { valor: 'outros', label: 'Não PIX' }
              ]}
            />
          </div>
        </div>

        {/* Atalhos de Período (Desktop) e Ações (Ambos) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 md:border-t md:border-slate-200">
          <div className="hidden md:flex flex-wrap gap-1.5 items-center">
            <BtnAtalho label="Hoje" onClick={() => setPeriodoRapido('hoje')} />
            <BtnAtalho label="Ontem" onClick={() => setPeriodoRapido('ontem')} />
            <BtnAtalho label="7 Dias" onClick={() => setPeriodoRapido('7dias')} />
            <BtnAtalho label="30 Dias" onClick={() => setPeriodoRapido('30dias')} />
            <BtnAtalho label="Mês Anterior" onClick={() => setPeriodoRapido('mes_anterior')} />
            <BtnAtalho label="Todo o período" onClick={() => setPeriodoRapido('limpar')} destaque />

            <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

            <button
              type="button"
              onClick={() => setFiltroPix(prev => prev === 'pix' ? '' : 'pix')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 ${filtroPix === 'pix'
                  ? 'bg-teal-600 text-white shadow-teal-600/30 ring-2 ring-teal-300 dark:ring-teal-800'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40'
                }`}
              title="Filtrar apenas entradas via PIX"
            >
              <span>{filtroPix === 'pix' ? '✓ Apenas PIX' : 'Filtrar PIX'}</span>
            </button>

            <button
              type="button"
              onClick={limparFiltros}
              className="px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60"
              title="Limpar todos os filtros e voltar ao período do mês atual até hoje"
            >
              <RotateCcw size={13} strokeWidth={2.5} />
              <span>Limpar Filtros</span>
            </button>

            {podeEditar && (
              <button
                type="button"
                onClick={() => setModalExtratoAberto(true)}
                className="px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 bg-blue-600 hover:bg-blue-700 text-white border border-blue-500/40"
                title="Importar extrato bancário (.OFX / .CSV) do Banco do Brasil com conciliação e anti-duplicidade"
              >
                <FileSpreadsheet size={13} strokeWidth={2.5} />
                <span>Importar Extrato</span>
              </button>
            )}
          </div>

          {podeEditar && (
            <button
              type="button"
              onClick={() => setModalExtratoAberto(true)}
              className="md:hidden w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-xs active:scale-95 cursor-pointer transition"
            >
              <FileSpreadsheet size={14} />
              <span>Importar Extrato Bancário (OFX / CSV)</span>
            </button>
          )}

          {podeEditar && (
            <div className="hidden md:flex lg:hidden items-center gap-2 w-full md:w-auto">
              <button
                type="button"
                onClick={() => abrirModal('receita')}
                className="group relative overflow-hidden flex-1 md:min-w-[140px] justify-center px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:via-teal-500 hover:to-emerald-600 text-white text-xs font-black uppercase tracking-wider border border-emerald-400/30 shadow-md shadow-emerald-600/20 hover:shadow-lg hover:shadow-emerald-600/35 transition-all duration-200 active:scale-95 cursor-pointer flex items-center gap-2"
              >
                <div className="w-5 h-5 rounded-lg bg-white/20 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-110 transition-transform">
                  <span className="text-sm font-black leading-none">+</span>
                </div>
                <span>Receita</span>
              </button>
              <button
                type="button"
                onClick={() => abrirModal('despesa')}
                className="group relative overflow-hidden flex-1 md:min-w-[140px] justify-center px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 hover:from-rose-500 hover:via-red-500 hover:to-rose-600 text-white text-xs font-black uppercase tracking-wider border border-rose-400/30 shadow-md shadow-rose-600/20 hover:shadow-lg hover:shadow-rose-600/35 transition-all duration-200 active:scale-95 cursor-pointer flex items-center gap-2"
              >
                <div className="w-5 h-5 rounded-lg bg-white/20 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-110 transition-transform">
                  <span className="text-sm font-black leading-none">+</span>
                </div>
                <span>Despesa</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Drawer de Filtros para Mobile */}
      <div className={`${filtrosMobileAberto ? 'fixed inset-0 z-[60] flex items-end justify-center sm:items-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm' : 'hidden'} md:hidden transition-all`}>
        <div className={`${filtrosMobileAberto ? 'bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] rounded-t-[32px] sm:rounded-3xl w-full max-w-md animate-in slide-in-from-bottom duration-300' : ''} overflow-hidden`}>
          {filtrosMobileAberto && (
            <div className="p-5 border-b border-slate-100 dark:border-[#2b3954] flex items-center justify-between bg-slate-50/50 dark:bg-[#1c2b4a]">
              <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm uppercase tracking-wider">Filtrar Transações</h4>
              <button onClick={() => setFiltrosMobileAberto(false)} className="w-8 h-8 flex items-center justify-center rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-300">✕</button>
            </div>
          )}
          <div className="p-6 space-y-5 overflow-y-auto max-h-[70vh]">
            {/* Pesquisar por Nome (Mobile Drawer) */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5 pl-1">Pesquisar por Nome</label>
              <div className="relative flex items-center">
                <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  placeholder="Nome do contribuinte ou descrição..."
                  value={buscaNome}
                  onChange={(e) => setBuscaNome(e.target.value)}
                  className="w-full pl-9 pr-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#1e3a8a] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#1e3a8a]/10 transition-all shadow-sm h-[42px]"
                />
                {buscaNome && (
                  <button
                    type="button"
                    onClick={() => setBuscaNome('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-full cursor-pointer text-xs font-bold flex items-center justify-center"
                    title="Limpar busca"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            <div className="relative datepicker-container">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5 pl-1">Período</label>
              <div
                onClick={() => setCalendarioAberto(!calendarioAberto)}
                className={`flex items-center gap-3 px-3 py-2.5 bg-white dark:bg-slate-900 border rounded-xl cursor-pointer transition-all shadow-sm group ${calendarioAberto ? 'border-[#1e3a8a] dark:border-blue-500 ring-2 ring-[#1e3a8a]/10' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'}`}
              >
                <svg className="w-4 h-4 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <div className="flex items-center gap-1.5 text-sm font-normal text-slate-700 dark:text-slate-200 tracking-tight">
                  <span>{formatarDataExibicao(dataInicioFiltro)}</span>
                  <span className="text-slate-300 dark:text-slate-600 font-medium">→</span>
                  <span>{formatarExibicao(dataFimFiltro)}</span>
                </div>
              </div>
              {calendarioAberto && <CalendarPopup />}
            </div>

            <SelectFiltro label="Tipo" valor={tipoTransacaoFiltro} onChange={setTipoTransacaoFiltro} opcoes={['Receita', 'Despesa', 'Transferência']} />
            <SelectFiltro label="Status" valor={statusTransacaoFiltro} onChange={setStatusTransacaoFiltro} opcoes={['Pago', 'Pendente', 'Cancelado']} />
            <MultiSelectCheckboxFiltro
              label="Conta"
              selecionados={contasSelecionadas}
              onChange={setContaFiltro}
              opcoes={contasDisponiveis.map(c => ({ valor: c.id, label: c.nome }))}
              placeholder="Todas"
            />
            <MultiSelectCheckboxFiltro
              label="Categoria"
              selecionados={categoriasSelecionadas}
              onChange={setCategoriaFiltro}
              opcoes={categoriasFiltradas.map(c => ({ valor: c.id, label: c.nome }))}
              placeholder="Todas"
            />
            <SelectFiltro
              label="Via PIX"
              valor={filtroPix}
              onChange={setFiltroPix}
              opcoes={[
                { valor: 'pix', label: 'Apenas PIX' },
                { valor: 'outros', label: 'Não PIX' }
              ]}
            />

            <div className="flex flex-wrap gap-2 pt-4 border-t border-slate-100 dark:border-[#2b3954]">
              <BtnAtalho label="Hoje" onClick={() => setPeriodoRapido('hoje')} />
              <BtnAtalho label="7 Dias" onClick={() => setPeriodoRapido('7dias')} />
              <button
                type="button"
                onClick={limparFiltros}
                className="px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60"
              >
                <RotateCcw size={13} strokeWidth={2.5} />
                <span>Limpar Filtros</span>
              </button>
              <button
                type="button"
                onClick={() => setFiltroPix(prev => prev === 'pix' ? '' : 'pix')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${filtroPix === 'pix'
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400 border border-teal-300 dark:border-teal-700'
                  }`}
              >
                <span className="text-[10px] font-black">PIX</span>
                <span>{filtroPix === 'pix' ? '✓ Apenas PIX' : 'Filtrar PIX'}</span>
              </button>
            </div>

            <button
              onClick={() => setFiltrosMobileAberto(false)}
              className="w-full py-4 bg-[#1e3a8a] dark:bg-blue-600 text-white rounded-2xl font-black uppercase text-xs tracking-widest shadow-xl mt-4 active:scale-[0.98] transition-all"
            >
              Aplicar Filtros
            </button>
          </div>
        </div>
      </div>

      {/* Barra de Pesquisa Rápida por Nome (Mobile) */}
      <div className="md:hidden relative mb-2 -top-[20px]">
        <div className="relative flex items-center">
          <svg className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Pesquisar por nome..."
            value={buscaNome}
            onChange={(e) => setBuscaNome(e.target.value)}
            className="w-full pl-10 pr-9 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#1e3a8a] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#1e3a8a]/10 transition-all shadow-sm h-[42px]"
          />
          {buscaNome && (
            <button
              type="button"
              onClick={() => setBuscaNome('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-full cursor-pointer text-xs font-bold flex items-center justify-center"
              title="Limpar busca"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Sumário de Transações (Baseado no filtro atual) */}
      <div className="max-md:bg-white max-md:dark:bg-[#17223b] max-md:p-[5px] max-md:rounded-[16px] max-md:border max-md:border-slate-100 max-md:dark:border-[#2b3954] max-md:shadow-sm max-md:mt-[-19px]">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-1 md:gap-4">
          {/* Total Recebido */}
          <div className="flex items-center gap-4 p-1 md:p-5 md:bg-white dark:md:bg-[#17223b] md:rounded-2xl md:border md:border-slate-200 dark:md:border-[#2b3954] md:shadow-sm">
            <img src="https://raw.githubusercontent.com/jadsonviana7-eng/Icones/refs/heads/main/Recebido.svg" alt="Recebido" className="w-10 h-10 shrink-0" />
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 md:mb-1">Total Recebido</p>
              <p className="text-xl md:text-2xl font-black text-emerald-600 dark:text-emerald-400 leading-tight">R$ {resumoMensal.recebido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
            </div>
          </div>

          <div className="md:hidden border-t border-slate-50 dark:border-slate-800 my-0.5 mx-2" />

          {/* Total Pago */}
          <div className="flex items-center gap-4 p-1 md:p-5 md:bg-white dark:md:bg-[#17223b] md:rounded-2xl md:border md:border-slate-200 dark:md:border-[#2b3954] md:shadow-sm">
            <img src="https://raw.githubusercontent.com/jadsonviana7-eng/Icones/refs/heads/main/pago.svg" alt="Pago" className="w-10 h-10 shrink-0" />
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 md:mb-1">Total Pago</p>
              <p className="text-xl md:text-2xl font-black text-rose-600 dark:text-rose-400 leading-tight">R$ {resumoMensal.pago.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
            </div>
          </div>

          <div className="md:hidden border-t border-slate-50 dark:border-slate-800 my-0.5 mx-2" />

          {/* Total a Pagar */}
          <div className="flex items-center gap-4 p-1 md:p-5 md:bg-white dark:md:bg-[#17223b] md:rounded-2xl md:border md:border-slate-200 dark:md:border-[#2b3954] md:shadow-sm">
            <img src="https://raw.githubusercontent.com/jadsonviana7-eng/Icones/refs/heads/main/a%20pagar.svg" alt="A Pagar" className="w-10 h-10 shrink-0" />
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 md:mb-1">Total a Pagar</p>
              <p className="text-xl md:text-2xl font-black text-amber-500 dark:text-amber-400 leading-tight">R$ {resumoMensal.aPagar.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Seletor de Período Mobile - Navegação Mês a Mês */}
      <div className="sm:hidden flex items-center justify-between bg-white dark:bg-[#17223b] p-4 rounded-2xl border border-slate-200 dark:border-[#2b3954] shadow-sm mt-[-18px] mb-2">
        <button
          type="button"
          onClick={() => mudarMesMobile(-1)}
          className="p-2 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-100 dark:border-slate-700 text-slate-600 dark:text-slate-300 active:scale-90 transition-transform cursor-pointer"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <div className="text-center">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Mês de Referência</p>
          <p className="text-sm font-black text-[#1e3a8a] dark:text-blue-400 capitalize">{labelPeriodoMobile}</p>
        </div>

        <button
          type="button"
          onClick={() => mudarMesMobile(1)}
          className="p-2 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-100 dark:border-slate-700 text-slate-600 dark:text-slate-300 active:scale-90 transition-transform cursor-pointer"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      {/* Tabela de Transações Recentes Abaixo */}
      <Card className="p-0">
        <CardHeader titulo="Transações Recentes" />

        {/* Badge informando filtro por nome ativo */}
        {buscaNome.trim() && (
          <div className="p-3 bg-blue-50/80 border-b border-blue-100 flex items-center justify-between text-xs text-blue-900 px-4">
            <span className="font-semibold">
              Filtrando por nome: <strong>"{buscaNome}"</strong> ({transacoesFiltradas.length} lançamento{transacoesFiltradas.length !== 1 ? 's' : ''} encontrado{transacoesFiltradas.length !== 1 ? 's' : ''})
            </span>
            <button
              type="button"
              onClick={() => setBuscaNome('')}
              className="font-bold text-blue-700 hover:text-blue-950 underline cursor-pointer"
            >
              Limpar busca
            </button>
          </div>
        )}

        {carregando ? (
          <div className="p-10 text-center text-sm text-slate-400">Carregando transações...</div>
        ) : transacoesFiltradas.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            {buscaNome.trim() ? (
              <div className="space-y-2">
                <p className="font-semibold text-slate-600">Nenhuma transação encontrada para o nome "{buscaNome}".</p>
                <button
                  type="button"
                  onClick={() => setBuscaNome('')}
                  className="px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-bold hover:bg-blue-100 transition cursor-pointer"
                >
                  Limpar filtro de pesquisa
                </button>
              </div>
            ) : (
              'Nenhuma transação encontrada com os filtros.'
            )}
          </div>
        ) : (
          <div className="overflow-x-auto hidden sm:block"> {/* Tabela visível apenas em telas maiores */}
            <table className="table-mib">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Contribuinte</th>
                  <th>Tipo</th>
                  <th>Categoria</th>
                  <th>Conta</th>
                  <th>Status</th>
                  <th className="text-right pr-6">Valor / Ações</th>
                </tr>
              </thead>
              <tbody>
                {transacoesFiltradas.map(t => {
                  const tipoNormalizado = t.tipo?.toLowerCase();
                  return (
                    <tr key={t.id} onClick={() => podeEditar && abrirModal(tipoNormalizado, t)} className={`${podeEditar ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60' : ''} transition`}>
                      <td>{t.data ? new Date(t.data + 'T00:00:00').toLocaleDateString('pt-BR') : '—'}</td>
                      <td className="text-slate-600 dark:text-slate-300 font-normal">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{t.descricao}</span>
                          {(t.via_pix === true || t.forma_pagamento?.toUpperCase() === 'PIX' || t.anotacoes?.includes('[Via Pix]')) && (
                            <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800" title="Recebimento via PIX">
                              PIX
                            </span>
                          )}
                        </div>
                        {t.quantidade && t.valor_unitario && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                            {t.quantidade} un × R$ {Number(t.valor_unitario).toFixed(2)}
                          </div>
                        )}
                      </td>
                      <td className="font-medium text-slate-900 dark:text-slate-100">{t.contribuinte || '—'}</td>
                      <td>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${tipoNormalizado === 'receita' ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' :
                          tipoNormalizado === 'despesa' ? 'bg-red-100 dark:bg-rose-950/60 text-red-800 dark:text-rose-300' :
                            'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                          }`}>
                          {t.tipo}
                        </span>
                      </td>
                      <td className="text-slate-700 dark:text-slate-300">{t.categoria}</td>
                      <td className="text-slate-700 dark:text-slate-300">{t.conta}</td>
                      <td>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${t.status?.toLowerCase() === 'pago' ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' :
                          t.status?.toLowerCase() === 'pendente' ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300' :
                            'bg-red-100 dark:bg-rose-950/60 text-red-800 dark:text-rose-300'
                          }`}>
                          {t.status}
                        </span>
                      </td>
                      <td className="text-right pr-6">
                        <div className="flex items-center justify-end gap-2">
                          {podeEditar ? (
                            <> {/* Botões de editar e excluir ficam no modal, mas o ícone de editar na tabela ainda é útil */}
                              <span className={`font-bold mr-2 ${tipoNormalizado === 'receita' ? 'text-emerald-600 dark:text-emerald-400' : tipoNormalizado === 'despesa' ? 'text-red-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}`}>
                                {t.valor.toFixed(2)}
                              </span>
                              <button onClick={(e) => { e.stopPropagation(); abrirModal(tipoNormalizado, t); }} className="text-[#202046] dark:text-slate-300 hover:text-[#2F2F80] dark:hover:text-blue-400 transition p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Editar Lançamento">
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                </svg>
                              </button>
                              <button onClick={(e) => handleQuickDelete(e, t)} className="text-rose-500 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300 transition p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer" title="Excluir Lançamento">
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </>
                          ) : (
                            <span className={`font-bold ${tipoNormalizado === 'receita' ? 'text-emerald-600 dark:text-emerald-400' : tipoNormalizado === 'despesa' ? 'text-red-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}`}>
                              {t.valor.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Lista Compacta para Telas Pequenas */}
        <div className="sm:hidden divide-y divide-slate-100/50 dark:divide-slate-800 border-y border-slate-100/50 dark:border-slate-800">
          {carregando ? (
            <div className="p-10 text-center text-sm text-slate-400">Carregando transações...</div>
          ) : transacoesFiltradas.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              {buscaNome.trim() ? (
                <div className="space-y-2">
                  <p className="font-semibold text-slate-600 dark:text-slate-300">Nenhuma transação encontrada para "{buscaNome}".</p>
                  <button
                    type="button"
                    onClick={() => setBuscaNome('')}
                    className="px-3 py-1.5 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-bold hover:bg-blue-100 dark:hover:bg-blue-900/60 transition cursor-pointer"
                  >
                    Limpar filtro
                  </button>
                </div>
              ) : (
                'Nenhuma transação encontrada com os filtros.'
              )}
            </div>
          ) : (
            transacoesFiltradas.map((t, idx) => {
              const tipoNormalizado = t.tipo?.toLowerCase();
              const valorColor = tipoNormalizado === 'receita' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-rose-400';
              const statusNormalizado = t.status?.toLowerCase();
              const statusColor = statusNormalizado === 'pago' ? 'text-emerald-700 dark:text-emerald-300' : statusNormalizado === 'pendente' ? 'text-amber-700 dark:text-amber-300' : 'text-red-700 dark:text-rose-300';
              const statusBg = statusNormalizado === 'pago' ? 'bg-emerald-50 dark:bg-emerald-950/60' : statusNormalizado === 'pendente' ? 'bg-amber-50 dark:bg-amber-950/60' : 'bg-red-50 dark:bg-rose-950/60';

              // Alternância de tom de fundo
              const bgRow = idx % 2 === 0 ? 'bg-white dark:bg-[#17223b]' : 'bg-slate-50/40 dark:bg-[#151e34]';

              // Borda lateral para representar Receita vs Despesa
              const borderType =
                tipoNormalizado === 'receita' ? 'border-l-4 border-l-emerald-500' :
                  tipoNormalizado === 'despesa' ? 'border-l-4 border-l-red-500' :
                    'border-l-4 border-l-blue-500';

              return (
                <div
                  key={t.id}
                  onClick={() => podeEditar && abrirModal(tipoNormalizado, t)}
                  className={`${podeEditar ? 'cursor-pointer hover:bg-slate-100/50 dark:hover:bg-slate-800/60' : ''} p-4 flex items-center justify-between transition active:scale-[0.98] ${bgRow} ${borderType}`}
                >
                  <div className="flex flex-col flex-1 min-w-0 pr-2">
                    {/* Metadados: Data e Conta */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">
                        {t.data ? new Date(t.data + 'T00:00:00').toLocaleDateString('pt-BR') : '—'}
                      </span>
                      <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-600"></span>
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider ${tipoNormalizado === 'receita' ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' :
                        tipoNormalizado === 'despesa' ? 'bg-red-100 dark:bg-rose-950/60 text-red-800 dark:text-rose-300' :
                          'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                        }`}>
                        {t.tipo}
                      </span>
                      <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-600"></span>
                      <span className="text-[9px] font-black bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 px-1.5 py-0.5 rounded uppercase tracking-wider">
                        {t.conta || 'Principal'}
                      </span>
                    </div>

                    {/* Descrição principal */}
                    <div className="flex items-center gap-1.5 mt-1">
                      <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100 leading-tight truncate">{t.descricao}</p>
                      {(t.via_pix === true || t.forma_pagamento?.toUpperCase() === 'PIX' || t.anotacoes?.includes('[Via Pix]')) && (
                        <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800 shrink-0">
                          PIX
                        </span>
                      )}
                    </div>
                    {t.quantidade && t.valor_unitario && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 font-bold mt-0.5">
                        {t.quantidade} un × R$ {Number(t.valor_unitario).toFixed(2)}
                      </p>
                    )}

                    {/* Informação adicional (Doador/Categoria) */}
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                      {tipoNormalizado === 'receita' ? (
                        `Contribuinte: ${t.contribuinte || '—'}`
                      ) : (
                        `Categoria: ${t.categoria || '—'}`
                      )}
                    </p>
                  </div>

                  {/* Lado Direito: Valor e Status */}
                  <div className="flex flex-col items-end shrink-0 pl-1">
                    <span className={`text-base font-black tracking-tight ${valorColor}`}>
                      {Number(t.valor).toFixed(2)}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase mt-1.5 tracking-wider ${statusBg} ${statusColor}`}>
                      {t.status}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Botão flutuante para adicionar transação em mobile */}
        {podeEditar && (
          <div className="fixed bottom-20 right-6 z-50 flex gap-3 md:hidden">
            <button
              type="button"
              onClick={() => abrirModal('receita')}
              className="w-13 h-13 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-700/30 border border-emerald-400/30 flex items-center justify-center text-xl font-bold active:scale-95 transition-all"
              title="Nova Receita"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => abrirModal('despesa')}
              className="w-13 h-13 rounded-full bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white shadow-lg shadow-rose-700/30 border border-rose-400/30 flex items-center justify-center text-xl font-bold active:scale-95 transition-all"
              title="Nova Despesa"
            >
              —
            </button>
          </div>
        )}
      </Card>

      {modalTransacao.aberto && (
        <ModalLancarTransacao
          tipo={modalTransacao.tipo}
          transacaoParaEditar={modalTransacao.dados}
          onFechar={() => setModalTransacao({ aberto: false, tipo: 'receita', dados: null })}
          contas={contasDisponiveis}
          categorias={categoriasDisponiveis.filter(c => c.tipo === modalTransacao.tipo)}
          pessoas={pessoasDisponiveis}
          usuarioLogado={usuarioLogado}
          onSucesso={() => {
            setModalTransacao({ aberto: false, tipo: 'receita', dados: null });
            carregarTransacoes();
          }}
        />
      )}

      <ModalImportarExtratoBB
        aberto={modalExtratoAberto}
        onFechar={() => setModalExtratoAberto(false)}
        contas={contasDisponiveis}
        categorias={categoriasDisponiveis}
        usuarioLogado={usuarioLogado}
        onImportado={() => {
          cacheTransacoes.porFiltro = {};
          carregarTransacoes();
        }}
      />
    </div>
  );
}

export function ModalLancarTransacao({ tipo, onFechar, contas, categorias, pessoas, onSucesso, pessoaIdInicial = '', transacaoParaEditar = null, usuarioLogado }) {
  const isReceita = tipo === 'receita';
  const [data, setData] = useState(transacaoParaEditar?.data || new Date().toISOString().split('T')[0]);
  const [descricao, setDescricao] = useState(transacaoParaEditar?.descricao || '');
  const [valor, setValor] = useState(transacaoParaEditar?.valor != null ? mascaraMoeda(Math.round(Number(transacaoParaEditar.valor) * 100)) : '');
  const [quantidade, setQuantidade] = useState(transacaoParaEditar?.quantidade != null ? String(transacaoParaEditar.quantidade) : '');
  const [valorUnitario, setValorUnitario] = useState(transacaoParaEditar?.valor_unitario != null ? mascaraMoeda(Math.round(Number(transacaoParaEditar.valor_unitario) * 100)) : '');
  const [status, setStatus] = useState(transacaoParaEditar?.status?.toLowerCase() || 'pago'); // 'pago' ou 'pendente'
  const [pessoaId, setPessoaId] = useState(transacaoParaEditar?.pessoa_id || pessoaIdInicial);
  const [categoriaId, setCategoriaId] = useState(transacaoParaEditar?.categoria_id || '');
  const [contaId, setContaId] = useState(transacaoParaEditar?.conta_id || '');
  const [tipoLancamento, setTipoLancamento] = useState('unico'); // 'unico' ou 'repetido'
  const [frequencia, setFrequencia] = useState('mensal');
  const [repeticoes, setRepeticoes] = useState(2);
  const [diaVencimento, setDiaVencimento] = useState(() => {
    if (transacaoParaEditar?.data) {
      return new Date(transacaoParaEditar.data + 'T00:00:00').getDate();
    }
    return new Date().getDate();
  });
  const [anotacoes, setAnotacoes] = useState(transacaoParaEditar?.anotacoes || '');
  const anotacoesRef = useRef(null);

  useEffect(() => {
    const el = anotacoesRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 68), 240)}px`;
  }, [anotacoes]);
  const [viaPix, setViaPix] = useState(() => {
    if (transacaoParaEditar?.via_pix != null) return Boolean(transacaoParaEditar.via_pix);
    if (transacaoParaEditar?.forma_pagamento) return transacaoParaEditar.forma_pagamento.toUpperCase() === 'PIX';
    if (transacaoParaEditar?.anotacoes?.includes('[Via Pix]')) return true;
    return false;
  });
  const [enviando, setEnviando] = useState(false);
  const [modalNFCeAberto, setModalNFCeAberto] = useState(false);

  function handleImportarNFCe(dadosNota) {
    if (!dadosNota) return;

    if (dadosNota.data) setData(dadosNota.data);
    if (dadosNota.descricaoSugerida) setDescricao(dadosNota.descricaoSugerida);
    if (dadosNota.valorTotal != null) {
      setValor(mascaraMoeda(Math.round(Number(dadosNota.valorTotal) * 100)));
    }

    if (dadosNota.categoriaSugerida && categorias?.length) {
      const catEncontrada = categorias.find(c =>
        c.nome.toLowerCase().includes(dadosNota.categoriaSugerida)
      );
      if (catEncontrada) {
        setCategoriaId(catEncontrada.id);
      }
    }

    if (dadosNota.itens?.length) {
      setQuantidade(String(dadosNota.itens.length));
      if (dadosNota.itens.length === 1) {
        setValorUnitario(mascaraMoeda(Math.round(Number(dadosNota.itens[0].valorUnitario) * 100)));
      }
    }

    if (dadosNota.textoAnotacoes) {
      setAnotacoes(prev => (prev ? `${prev}\n\n${dadosNota.textoAnotacoes}` : dadosNota.textoAnotacoes));
    }
  }

  async function handleImportarNFCeLote(lote) {
    if (!lote || !Array.isArray(lote.itens) || lote.itens.length === 0) return;

    const dataRef = lote.data || data || new Date().toISOString().split('T')[0];
    const compStr = dataRef.slice(0, 7);
    const fornecedorNome = lote.fornecedor?.nomeFantasia || lote.fornecedor?.razaoSocial || 'Nota Fiscal';
    const refNota = lote.numeroNota ? `NFC-e nº ${lote.numeroNota}${lote.serie ? ` (Série ${lote.serie})` : ''}` : 'NFC-e';

    const payloads = lote.itens.map((item) => {
      const qtdNum = Number(item.quantidade) || 1;
      const unitNum = Number(item.valorUnitario) || 0;
      const descNum = Number(item.desconto) || 0;
      const totalLiq = Math.max(0, Math.round((Number(item.valorTotal) || 0) * 100) / 100);

      const linhasObs = [
        `🧾 ${fornecedorNome} · ${refNota}`,
        `${qtdNum} ${item.unidade || 'UN'} × R$ ${unitNum.toFixed(2).replace('.', ',')}` +
          (descNum > 0 ? ` (desc. -R$ ${descNum.toFixed(2).replace('.', ',')})` : '')
      ];
      if (lote.chaveAcesso) linhasObs.push(`Chave: ${lote.chaveAcesso}`);

      return {
        tipo: 'despesa',
        descricao: item.descricao,
        valor: totalLiq,
        quantidade: qtdNum > 0 ? Math.round(qtdNum * 100) / 100 : null,
        valor_unitario: unitNum > 0 ? Math.round(unitNum * 100) / 100 : null,
        status: lote.status || 'pago',
        pessoa_id: pessoaId || null,
        categoria_id: item.categoria_id || null,
        conta_id: lote.conta_id || null,
        anotacoes: linhasObs.join('\n'),
        data: dataRef,
        competencia: compStr
      };
    });

    let { error } = await supabase.from('transacoes_financeiras').insert(payloads);

    if (error && error.message?.includes('does not exist')) {
      const payloadsFallback = payloads.map(({ quantidade: _q, valor_unitario: _u, ...rest }) => rest);
      const resFallback = await supabase.from('transacoes_financeiras').insert(payloadsFallback);
      error = resFallback.error;
    }

    if (error) throw error;

    const totalGeral = payloads.reduce((acc, p) => acc + p.valor, 0);
    await registrarLogFinanceiro(
      usuarioLogado,
      'IMPORTAÇÃO DE NOTA FISCAL',
      `Importou ${payloads.length} itens da ${refNota} (${fornecedorNome}) — Total líquido: R$ ${totalGeral.toFixed(2)}`
    );

    setModalNFCeAberto(false);
    onSucesso();
  }

  const categoriaSelecionada = useMemo(() => {
    return categorias?.find(c => String(c.id) === String(categoriaId));
  }, [categorias, categoriaId]);

  const ehLimpezaOuConsumo = useMemo(() => {
    if (tipo !== 'despesa' || !categoriaSelecionada?.nome) return false;
    const nomeNorm = categoriaSelecionada.nome
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    return (
      nomeNorm.includes('limpeza') ||
      nomeNorm.includes('consumo') ||
      nomeNorm.includes('combustivel') ||
      nomeNorm.includes('viagem') ||
      nomeNorm.includes('viagens')
    );
  }, [tipo, categoriaSelecionada]);

  const handleQuantidadeChange = (novaQtd) => {
    setQuantidade(novaQtd);
    const qtdNum = parseFloat(String(novaQtd).replace(',', '.'));
    const unitNum = desmascararMoeda(valorUnitario);
    if (!isNaN(qtdNum) && qtdNum > 0 && unitNum && unitNum > 0) {
      const totalCalc = qtdNum * unitNum;
      setValor(mascaraMoeda(Math.round(totalCalc * 100)));
    }
  };

  const handleValorUnitarioChange = (novoUnit) => {
    const valorFormatado = mascaraMoeda(novoUnit);
    setValorUnitario(valorFormatado);
    const qtdNum = parseFloat(String(quantidade).replace(',', '.'));
    const unitNum = desmascararMoeda(valorFormatado);
    if (!isNaN(qtdNum) && qtdNum > 0 && unitNum && unitNum > 0) {
      const totalCalc = qtdNum * unitNum;
      setValor(mascaraMoeda(Math.round(totalCalc * 100)));
    }
  };

  const corPrincipal = tipo === 'receita' ? 'emerald' : 'rose';
  const labelStatus = tipo === 'receita' ? (status === 'pago' ? 'Recebido' : 'Pendente') : (status === 'pago' ? 'Pago' : 'Pendente');

  async function handleExcluir() {
    if (!transacaoParaEditar?.id) return;
    if (!(await window.confirmModal('Excluir Lançamento', 'Tem certeza que deseja excluir este lançamento permanentemente?'))) return;

    setEnviando(true);
    try {
      const { error } = await supabase
        .from('transacoes_financeiras')
        .delete()
        .eq('id', transacaoParaEditar.id);
      if (error) throw error;
      await registrarLogFinanceiro(
        usuarioLogado?.email,
        'Exclusão de Transação',
        `Removeu ${tipo}: ${transacaoParaEditar.descricao} (R$ ${transacaoParaEditar.valor})`
      );
      onSucesso();
    } catch (err) {
      alert('Erro ao excluir lançamento: ' + err.message);
    } finally {
      setEnviando(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setEnviando(true);

    const qtdNum = parseFloat(String(quantidade).replace(',', '.'));
    const unitNum = desmascararMoeda(valorUnitario);
    const valorFinal = desmascararMoeda(valor);

    // Formata anotações para marcar [Via Pix] de forma retrocompatível
    let anotacoesLimpa = (anotacoes || '').replace(/\[Via Pix\]/gi, '').trim();
    const anotacoesFinal = (isReceita && viaPix)
      ? (anotacoesLimpa ? `${anotacoesLimpa}\n[Via Pix]` : '[Via Pix]')
      : anotacoesLimpa;

    const payloadBase = {
      tipo,
      descricao: descricao.trim(),
      valor: valorFinal !== null ? Math.round(valorFinal * 100) / 100 : 0,
      quantidade: (ehLimpezaOuConsumo && !isNaN(qtdNum) && qtdNum > 0) ? Math.round(qtdNum * 100) / 100 : null,
      valor_unitario: (ehLimpezaOuConsumo && unitNum && unitNum > 0) ? Math.round(unitNum * 100) / 100 : null,
      status: (tipoLancamento === 'repetido' && !transacaoParaEditar) ? 'pendente' : status,
      pessoa_id: pessoaId || null,
      categoria_id: categoriaId || null,
      conta_id: contaId || null,
      anotacoes: anotacoesFinal,
      via_pix: isReceita ? viaPix : false,
      forma_pagamento: (isReceita && viaPix) ? 'PIX' : (transacaoParaEditar?.forma_pagamento || null)
    };

    // Helper resiliente para salvar no Supabase sem quebrar caso as colunas via_pix ou forma_pagamento ainda não existam no banco
    const salvarDados = async (dadosPayload, operacao, id = null) => {
      let p = { ...dadosPayload };
      let res;
      if (operacao === 'update') {
        res = await supabase.from('transacoes_financeiras').update(p).eq('id', id);
      } else {
        res = await supabase.from('transacoes_financeiras').insert(Array.isArray(p) ? p : [p]);
      }

      if (res.error && res.error.message?.includes('does not exist')) {
        console.warn('Coluna via_pix/forma_pagamento não encontrada, aplicando fallback nas anotações:', res.error.message);
        const limparCampos = (obj) => {
          const copia = { ...obj };
          delete copia.via_pix;
          delete copia.forma_pagamento;
          return copia;
        };
        const payloadSemNovasColunas = Array.isArray(p) ? p.map(limparCampos) : limparCampos(p);
        if (operacao === 'update') {
          return await supabase.from('transacoes_financeiras').update(payloadSemNovasColunas).eq('id', id);
        } else {
          return await supabase.from('transacoes_financeiras').insert(Array.isArray(payloadSemNovasColunas) ? payloadSemNovasColunas : [payloadSemNovasColunas]);
        }
      }
      return res;
    };

    try {
      if (transacaoParaEditar) {
        const compStr = data.slice(0, 7);
        const { error } = await salvarDados({ ...payloadBase, data, competencia: compStr }, 'update', transacaoParaEditar.id);
        if (error) throw error;
        await registrarLogFinanceiro(usuarioLogado?.email, 'Edição de Transação', `Editou ${tipo}: ${descricao} (R$ ${valor})${viaPix ? ' [PIX]' : ''}`);
      } else if (tipoLancamento === 'unico') {
        const compStr = data.slice(0, 7);
        const { error } = await salvarDados({ ...payloadBase, data, competencia: compStr }, 'insert');
        if (error) throw error;
        await registrarLogFinanceiro(usuarioLogado?.email, 'Criação de Transação', `Lançou ${tipo}: ${descricao} (R$ ${valor})${viaPix ? ' [PIX]' : ''}`);
      } else {
        // Lançamento Repetido (Recorrência)
        const items = [];
        let dataRef = new Date(data + 'T00:00:00');
        let compRef = new Date(data.slice(0, 7) + '-01T00:00:00');

        for (let i = 0; i < repeticoes; i++) {
          const d = new Date(dataRef);
          const c = new Date(compRef);

          if (frequencia === 'semanal') {
            d.setDate(dataRef.getDate() + (i * 7));
          } else if (frequencia === 'mensal') {
            d.setMonth(dataRef.getMonth() + i);
            c.setMonth(compRef.getMonth() + i);
          } else if (frequencia === 'anual') {
            d.setFullYear(dataRef.getFullYear() + i);
            c.setFullYear(compRef.getFullYear() + i);
          }

          // Ajusta o dia para o dia de vencimento escolhido (respeitando o limite do mês)
          if (frequencia === 'mensal' || frequencia === 'anual') {
            const ultimoDiaDoMes = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
            d.setDate(Math.min(diaVencimento, ultimoDiaDoMes));
          }

          const dataFinal = d.toISOString().split('T')[0];
          items.push({
            ...payloadBase,
            data: dataFinal,
            competencia: dataFinal.slice(0, 7),
            descricao: repeticoes > 1 ? `${payloadBase.descricao} (${i + 1}/${repeticoes})` : payloadBase.descricao
          });
        }
        const { error } = await salvarDados(items, 'insert');
        if (error) throw error;
        await registrarLogFinanceiro(usuarioLogado?.email, 'Criação de Recorrência', `Lançou ${repeticoes}x ${tipo}: ${descricao}${viaPix ? ' [PIX]' : ''}`);
      }
      onSucesso();
    } catch (err) {
      console.error('Erro ao salvar transação:', err);
      alert('Erro ao salvar: ' + (err.message || 'Verifique sua conexão ou permissões.'));
    } finally {
      setEnviando(false);
    }
  }

  // Estilos dinâmicos modernos para botões de confirmação de receita e despesa
  const gradienteBtnSalvar = isReceita
    ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:via-teal-500 hover:to-emerald-600 border-emerald-400/30 shadow-emerald-600/25 hover:shadow-emerald-600/40'
    : 'bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 hover:from-rose-500 hover:via-red-500 hover:to-rose-600 border-rose-400/30 shadow-rose-600/25 hover:shadow-rose-600/40';
  const corHeader = isReceita
    ? 'bg-emerald-50/40 dark:bg-emerald-950/40 border-b border-emerald-100 dark:border-emerald-900/40'
    : 'bg-rose-50/40 dark:bg-rose-950/40 border-b border-rose-100 dark:border-rose-900/40';

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 sm:p-4">
      <div className="bg-white dark:bg-[#17223b] rounded-none sm:rounded-3xl border-none sm:border sm:border-slate-200 dark:sm:border-[#2b3954] shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col h-full sm:h-auto sm:max-h-[95vh]">
        <div className={`p-3 sm:p-4 flex items-center justify-between ${corHeader}`}>
          <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base uppercase tracking-tight">{transacaoParaEditar ? 'Editar' : 'Nova'} {tipo}</h3>
            {tipo === 'despesa' && !transacaoParaEditar && (
              <button
                type="button"
                onClick={() => setModalNFCeAberto(true)}
                className="flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition active:scale-95 cursor-pointer"
                title="Escanear QR Code, colar link da SEFAZ ou importar arquivo XML"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                </svg>
                <span>Ler Nota Fiscal (QR Code)</span>
              </button>
            )}
          </div>
          <button type="button" onClick={onFechar} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-bold p-2 text-xl">✕</button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 sm:space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Data</label>
              <input type="date" required value={data} onChange={e => setData(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-normal text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-[#2563eb]/20 outline-none" />
            </div>
            <div className="sm:col-span-6">
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Descrição</label>
              <input type="text" required placeholder="Ex: Oferta de domingo, Manutenção..." value={descricao} onChange={e => setDescricao(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-normal text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-[#202046]/20 outline-none" />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Valor (R$)</label>
              <input type="text" required placeholder="R$ 0,00" value={valor} onChange={e => setValor(mascaraMoeda(e.target.value))} className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-[#202046]/20 outline-none" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">{tipo === 'despesa' ? 'Pago à' : 'Membro'}</label>
              <select value={pessoaId} onChange={e => setPessoaId(e.target.value)} className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-normal bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none">
                <option value="">Selecione um membro (opcional)</option>
                {pessoas.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Categoria</label>
              <select required value={categoriaId} onChange={e => setCategoriaId(e.target.value)} className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-normal bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none">
                <option value="">Selecione...</option>
                {categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Conta / Caixa</label>
              <select required value={contaId} onChange={e => setContaId(e.target.value)} className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-normal bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none">
                <option value="">Selecione...</option>
                {contas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Status</label>
              <button
                type="button"
                onClick={() => setStatus(status === 'pago' ? 'pendente' : 'pago')}
                className={`w-full py-2 rounded-xl border text-[10px] font-black uppercase tracking-widest transition flex items-center justify-center gap-2 shadow-xs ${status === 'pago'
                  ? `bg-emerald-600 border-emerald-600 text-white shadow-emerald-200`
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-600 dark:hover:text-slate-100'
                  }`}
              >
                {status === 'pago' ? '✓' : '○'} {labelStatus}
              </button>
            </div>
          </div>

          {/* Campo Entrada via PIX (Exclusivo para Receitas) */}
          {isReceita && (
            <div
              onClick={() => setViaPix(!viaPix)}
              className={`p-3 sm:p-3.5 rounded-2xl border transition-all cursor-pointer select-none flex items-center justify-between gap-3 ${viaPix
                  ? 'bg-gradient-to-r from-teal-50/90 via-emerald-50/50 to-teal-50/30 dark:from-teal-950/40 dark:via-emerald-950/20 dark:to-transparent border-teal-300 dark:border-teal-700/80 shadow-xs'
                  : 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-[11px] tracking-wider shrink-0 transition-all ${viaPix
                      ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30 ring-2 ring-teal-200 dark:ring-teal-900'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                >
                  PIX
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                      Entrada via PIX
                    </p>
                    {viaPix && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-700">
                        Ativado
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Identificar este recebimento como transferência instantânea PIX
                  </p>
                </div>
              </div>

              {/* Toggle Switch */}
              <div className="shrink-0 flex items-center">
                <div
                  className={`w-11 h-6 rounded-full transition-colors relative p-0.5 ${viaPix ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${viaPix ? 'translate-x-5' : 'translate-x-0'
                      }`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Campos dinâmicos: Quantidade e Valor Unitário para Produtos de Limpeza e Consumo */}
          {ehLimpezaOuConsumo && (
            <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-2xl space-y-2.5 animate-in fade-in duration-200">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                  <span className="text-xs font-black text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                    Detalhamento do Item ({categoriaSelecionada?.nome})
                  </span>
                </div>
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-100/90 dark:bg-amber-900/60 px-2 py-0.5 rounded-md">
                  Calcula o Valor Total automaticamente
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-amber-900 dark:text-amber-200 mb-1">
                    Quantidade
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="Ex: 5"
                    value={quantidade}
                    onChange={e => handleQuantidadeChange(e.target.value)}
                    className="w-full px-3 py-2 border border-amber-300 dark:border-amber-700/60 rounded-xl text-sm font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-amber-500/20 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-amber-900 dark:text-amber-200 mb-1">
                    Valor Unitário (R$)
                  </label>
                  <input
                    type="text"
                    placeholder="R$ 0,00"
                    value={valorUnitario}
                    onChange={e => handleValorUnitarioChange(e.target.value)}
                    className="w-full px-3 py-2 border border-amber-300 dark:border-amber-700/60 rounded-xl text-sm font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-amber-500/20 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Anotações Internas e Tipo de Lançamento */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
            <div className={!transacaoParaEditar ? "sm:col-span-7" : "sm:col-span-12"}>
              <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Anotações Internas</label>
              <textarea
                ref={anotacoesRef}
                rows={2}
                value={anotacoes}
                onChange={e => setAnotacoes(e.target.value)}
                className="w-full min-h-[68px] max-h-[240px] px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-xl text-sm font-normal leading-relaxed focus:ring-2 focus:ring-[#2563eb]/20 outline-none resize-y overflow-y-auto"
                placeholder="Detalhes adicionais sobre este lançamento..."
              />
            </div>
            {!transacaoParaEditar && (
              <div className="sm:col-span-5">
                <label className="block text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Tipo de Lançamento</label>
                <select
                  value={tipoLancamento}
                  onChange={e => setTipoLancamento(e.target.value)}
                  className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-normal bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-[#2563eb]/20 outline-none"
                >
                  <option value="unico">Lançamento Único</option>
                  <option value="repetido">Repetido / Fixo</option>
                </select>
              </div>
            )}
          </div>

          {!transacaoParaEditar && tipoLancamento === 'repetido' && (
            <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 space-y-3 animate-in fade-in duration-200">
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Dia Venc.</label>
                  <select
                    value={diaVencimento}
                    onChange={e => setDiaVencimento(parseInt(e.target.value))}
                    className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Frequência</label>
                  <select
                    value={frequencia}
                    onChange={e => setFrequencia(e.target.value)}
                    className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none"
                  >
                    <option value="semanal">Semanal</option>
                    <option value="mensal">Mensal</option>
                    <option value="anual">Anual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">Repetições</label>
                  <select
                    value={repeticoes}
                    onChange={e => setRepeticoes(parseInt(e.target.value))}
                    className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none"
                  >
                    {Array.from({ length: 35 }, (_, i) => i + 2).map(n => (
                      <option key={n} value={n}>{n}x</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <div className="pt-1 border-t border-slate-100 dark:border-[#2b3954] flex flex-col sm:flex-row items-center justify-end gap-3">
            {transacaoParaEditar && (
              <button
                type="button"
                onClick={handleExcluir}
                disabled={enviando}
                className="
                  fixed bottom-6 left-6 w-14 h-14 rounded-full bg-white dark:bg-slate-900 border border-rose-100 dark:border-rose-950/80 shadow-2xl z-[120] 
                  sm:static sm:w-auto sm:h-auto sm:p-2 sm:rounded-xl sm:bg-transparent sm:border-transparent sm:shadow-none
                  text-rose-500 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition sm:mr-auto order-3 sm:order-first 
                  flex items-center justify-center gap-0
                "
              >
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                <span className="hidden sm:inline">Excluir Registro</span>
              </button>
            )}

            <button
              type="button"
              onClick={onFechar}
              className="w-full sm:w-auto px-5 py-2.5 border border-slate-200 dark:border-[#2b3954] hover:border-slate-300 dark:hover:border-slate-600 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c2b4a] transition-all active:scale-95 cursor-pointer text-center order-2 sm:order-1"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className={`group relative overflow-hidden fixed bottom-6 right-6 w-14 h-14 rounded-full flex items-center justify-center shadow-2xl z-[120] 
                sm:static sm:w-auto sm:h-auto sm:px-6 sm:py-2.5 sm:rounded-xl sm:shadow-md hover:sm:shadow-lg
                ${gradienteBtnSalvar} text-white text-xs font-black uppercase tracking-wider border transition-all duration-200 active:scale-95 cursor-pointer disabled:opacity-50 order-1 sm:order-1
              `}
            >
              {enviando ? (
                <div className="flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>
                  <span className="hidden sm:inline">Salvando...</span>
                </div>
              ) : (
                <>
                  <div className="w-5 h-5 rounded-lg bg-white/20 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-110 transition-transform">
                    <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />
                  </div>
                  <span className="hidden sm:inline">{transacaoParaEditar ? 'Salvar Alterações' : `Confirmar ${tipo}`}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {modalNFCeAberto && (
        <ModalImportarNFCe
          onFechar={() => setModalNFCeAberto(false)}
          onImportar={handleImportarNFCe}
          onImportarLote={handleImportarNFCeLote}
          categorias={categorias}
          contas={contas}
        />
      )}
    </div>
  );
}

function BtnAtalho({ label, onClick, destaque }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-5 py-1.5 rounded-lg text-sm font-normal transition ${destaque
        ? 'bg-[#1e3a8a] text-white hover:bg-[#1e40af]'
        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200 dark:border-slate-700'
        }`}
    >
      {label}
    </button>
  );
}

function MultiSelectCheckboxFiltro({ label, selecionados = [], onChange, opcoes = [], placeholder = 'Todas' }) {
  const [aberto, setAberto] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!aberto) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [aberto]);

  const toggleValor = (valor) => {
    if (selecionados.includes(valor)) {
      onChange(selecionados.filter((v) => v !== valor));
    } else {
      onChange([...selecionados, valor]);
    }
  };

  const textoResumo = useMemo(() => {
    if (selecionados.length === 0) return placeholder;
    if (selecionados.length === 1) {
      return opcoes.find((o) => o.valor === selecionados[0])?.label || '1 selecionada';
    }
    return `${selecionados.length} selecionadas`;
  }, [selecionados, opcoes, placeholder]);

  return (
    <div ref={containerRef} className="relative w-full">
      {label && (
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
          {label}
        </label>
      )}
      <button
        type="button"
        onClick={() => setAberto((prev) => !prev)}
        className={`w-full h-[42px] px-3 bg-white dark:bg-slate-900 border rounded-xl text-xs flex items-center justify-between gap-2 transition-all shadow-sm cursor-pointer ${aberto
            ? 'border-[#1e3a8a] dark:border-blue-500 ring-2 ring-[#1e3a8a]/10'
            : selecionados.length > 0
              ? 'border-blue-400 dark:border-blue-500/70'
              : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
          }`}
      >
        <span className={`truncate ${selecionados.length > 0 ? 'font-bold text-slate-800 dark:text-blue-300' : 'text-slate-600 dark:text-slate-300'}`}>
          {textoResumo}
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {selecionados.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black leading-none">
              {selecionados.length}
            </span>
          )}
          <ChevronDown
            size={15}
            className={`text-slate-400 transition-transform duration-200 ${aberto ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {aberto && (
        <div className="absolute left-0 right-0 sm:min-w-[230px] top-full mt-1.5 z-[90] bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-[#2b3954] bg-slate-50/80 dark:bg-[#1c2b4a]">
            <button
              type="button"
              onClick={() => onChange(opcoes.map((o) => o.valor))}
              className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Todas
            </button>
            <span className="text-[10px] font-semibold text-slate-400">
              {selecionados.length}/{opcoes.length}
            </span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
            >
              Limpar
            </button>
          </div>
          <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
            {opcoes.length === 0 ? (
              <p className="text-xs text-slate-400 italic text-center py-4">Nenhuma opção disponível</p>
            ) : (
              opcoes.map((op) => {
                const marcado = selecionados.includes(op.valor);
                return (
                  <label
                    key={op.valor}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors select-none ${marcado
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-bold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => toggleValor(op.valor)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                    />
                    <span className="truncate">{op.label}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
