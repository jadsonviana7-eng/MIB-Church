import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { supabase } from './supabaseClient';
import { Card, CardHeader, Avatar, DoughnutCard, CombinationCard, ColumnChart, StatCard, ModalWrapper } from './ui';
import { MenuIcons } from './icons'; 
import { meses, faixasEtarias, faixaDaIdade, agrupamentoPor, nomeZona, extrairDataInfo, ehAniversarianteHoje, gerarLinkWhatsappAniversario } from './churchUtils';
import PainelAprovacoes from './PainelAprovacoes';
import CarteirinhaMembroModal from './CarteirinhaMembroModal';
import { 
  Users, Home, Flame, Calendar, DollarSign, Award, Sparkles,
  ChevronRight, ChevronLeft, Smile, MapPin, TrendingUp, BookOpen, AlertCircle,
  Coins, Zap, Plus, ShieldAlert, TrendingDown, Activity, Cake, MessageCircle, CreditCard
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  ComposedChart, 
  Bar, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend 
} from 'recharts';

export default function HomePage({ 
  onNavigate, 
  hasAccess, 
  membroLogado, 
  pessoas = [], 
  celulas = [], 
  zonas = [], 
  relatoriosCelula = [],
  onVerMembro = () => {},
  onVerReuniao = () => {},
  reunioesVistas = [],
  abaDashboard,
  setAbaDashboard,
  abrirPessoasFiltradas = null
}) {
  const [localAbaAtiva, setLocalAbaAtiva] = useState('visao_geral');
  const abaAtiva = abaDashboard !== undefined ? abaDashboard : localAbaAtiva;
  const setAbaAtiva = setAbaDashboard !== undefined ? setAbaDashboard : setLocalAbaAtiva;

  const handleNavegarPessoas = useCallback((novosFiltros = {}) => {
    if (abrirPessoasFiltradas) {
      abrirPessoasFiltradas(novosFiltros);
    } else if (onNavigate) {
      onNavigate('pessoas', 'todos');
    }
  }, [abrirPessoasFiltradas, onNavigate]);
  
  // Estados para dados de aviso e igreja
  const [avisos, setAvisos] = useState([]);
  const [carregandoAvisos, setCarregandoAvisos] = useState(true);
  const [dadosIgreja, setDadosIgreja] = useState(null);
  const [modalAvisoAberto, setModalAvisoAberto] = useState(false);
  const [avisoSelecionado, setAvisoSelecionado] = useState(null);
  const [avisoAtivoIdx, setAvisoAtivoIdx] = useState(0);

  // Estados para dados financeiros (carregados sob demanda com tratamento de erro/RLS)
  const [financeLoading, setFinanceLoading] = useState(false);
  const [financeData, setFinanceData] = useState(null);
  const [hasFinanceAccess, setHasFinanceAccess] = useState(true);
  const podeVerFinanceiro = hasAccess('Financeiro');

  // Carrega avisos ativos
  useEffect(() => {
    let isMounted = true;
    async function carregarAvisos() {
      try {
        const hoje = new Date().toISOString().split('T')[0];
        const { data } = await supabase
          .from('mural_avisos')
          .select('*')
          .eq('ativo', true)
          .or(`data_expiracao.is.null,data_expiracao.gte.${hoje}`)
          .order('prioridade', { ascending: false });
        if (isMounted) {
          setAvisos(data || []);
          setCarregandoAvisos(false);
        }
      } catch (err) {
        console.warn('Erro ao carregar avisos:', err);
        if (isMounted) setCarregandoAvisos(false);
      }
    }
    carregarAvisos();
    return () => { isMounted = false; };
  }, []);

  // Carrega dados da igreja (logo, nome, etc.)
  useEffect(() => {
    async function fetchDadosIgreja() {
      try {
        const { data, error } = await supabase.from('dados_igreja').select('*').eq('id', 1).maybeSingle();
        if (!error && data) setDadosIgreja(data);
      } catch (err) {
        console.warn('Erro ao carregar dados da igreja:', err);
      }
    }
    fetchDadosIgreja();
  }, []);

  // 1. Processamento Geral de Pessoas Ativas
  const pessoasAtivas = useMemo(() => pessoas.filter(p => p.status !== 'inativo'), [pessoas]);
  const totalPessoasAtivas = pessoasAtivas.length;
  const totalCelulasAtivas = useMemo(() => celulas.length, [celulas]);

  // Avisos automáticos para aniversariantes do dia (exibidos no início do mural)
  const avisosAniversariantes = useMemo(() => {
    return pessoasAtivas
      .filter(p => ehAniversarianteHoje(p.data_nascimento))
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''))
      .map(pessoa => {
        const { url, temTelefone } = gerarLinkWhatsappAniversario(pessoa);
        return {
          id: `aniversario-hoje-${pessoa.id}`,
          isAniversario: true,
          pessoa,
          titulo: `Hoje é aniversário de ${pessoa.nome}!`,
          subtitulo: temTelefone
            ? `Toque para enviar felicitações no WhatsApp de ${pessoa.nome.split(' ')[0]}.`
            : `Toque para abrir o WhatsApp e enviar parabéns para ${pessoa.nome.split(' ')[0]}.`,
          link_externo: url,
          temTelefone,
          created_at: new Date().toISOString()
        };
      });
  }, [pessoasAtivas]);

  const avisosExibidos = useMemo(() => {
    return [...avisosAniversariantes, ...avisos];
  }, [avisosAniversariantes, avisos]);

  useEffect(() => {
    if (avisoAtivoIdx >= avisosExibidos.length && avisosExibidos.length > 0) {
      setAvisoAtivoIdx(0);
    }
  }, [avisoAtivoIdx, avisosExibidos.length]);

  // Handlers para navegação do mural de avisos
  const avisoAnterior = useCallback((e) => {
    e.stopPropagation();
    setAvisoAtivoIdx((prev) => (prev === 0 ? avisosExibidos.length - 1 : prev - 1));
  }, [avisosExibidos.length]);

  const proximoAviso = useCallback((e) => {
    e.stopPropagation();
    setAvisoAtivoIdx((prev) => (prev + 1) % avisosExibidos.length);
  }, [avisosExibidos.length]);

  // Rotação automática dinâmica do mural de avisos (a cada 6 segundos)
  useEffect(() => {
    if (avisosExibidos.length <= 1) return;

    const interval = setInterval(() => {
      setAvisoAtivoIdx((prev) => (prev + 1) % avisosExibidos.length);
    }, 6000);

    return () => clearInterval(interval);
  }, [avisosExibidos.length]);

  // 2. Taxa de Batismo
  const totalBatizados = useMemo(() => pessoasAtivas.filter(p => p.batizado_aguas === true).length, [pessoasAtivas]);
  const taxaBatismo = useMemo(() => {
    if (totalPessoasAtivas === 0) return 0;
    return Math.round((totalBatizados / totalPessoasAtivas) * 100);
  }, [totalBatizados, totalPessoasAtivas]);

  // 3. Novos Convertidos (Mês Atual)
  const novosConvertidosMes = useMemo(() => {
    const hoje = new Date();
    const mesCorrente = hoje.getMonth();
    const anoCorrente = hoje.getFullYear();
    return pessoasAtivas.filter(p => {
      if (!p.data_conversao) return false;
      const d = new Date(`${p.data_conversao}T00:00:00`);
      return d.getMonth() === mesCorrente && d.getFullYear() === anoCorrente;
    }).length;
  }, [pessoasAtivas]);

  // 4. Média de Visitantes e Frequência das Células
  const totalReunioes = relatoriosCelula.length;
  const mediaVisitantes = useMemo(() => {
    if (totalReunioes === 0) return 0;
    const soma = relatoriosCelula.reduce((acc, r) => acc + Number(r.visitantes_presentes || 0), 0);
    return (soma / totalReunioes).toFixed(1);
  }, [relatoriosCelula, totalReunioes]);

  // 5. Ofertas Coletadas nas Células no Mês Atual
  const ofertasCelulasMes = useMemo(() => {
    const hoje = new Date();
    const mesCorrente = hoje.getMonth();
    const anoCorrente = hoje.getFullYear();
    return relatoriosCelula
      .filter(r => {
        if (!r.data_reuniao) return false;
        const d = new Date(`${r.data_reuniao}T00:00:00`);
        return d.getMonth() === mesCorrente && d.getFullYear() === anoCorrente;
      })
      .reduce((acc, r) => acc + Number(r.valor_oferta || 0), 0);
  }, [relatoriosCelula]);

  // 6. Dados de Localidade e Demografia
  const zonasDados = useMemo(() => agrupamentoPor(pessoasAtivas, (p) => nomeZona(zonas, p.zona_id)), [pessoasAtivas, zonas]);
  const faixasDados = useMemo(() => agrupamentoPor(pessoasAtivas, (p) => faixasEtarias.find((f) => f.id === faixaDaIdade(p.data_nascimento))?.curto || 'Não informada'), [pessoasAtivas]);
  const faixasCelulas = useMemo(() => agrupamentoPor(celulas, (c) => c.faixa_etaria || 'Não informada'), [celulas]);

  const membrosCelulaDados = useMemo(() => {
    return agrupamentoPor(pessoasAtivas, (p) => p.celula_id ? 'Em Célula' : 'Sem Célula');
  }, [pessoasAtivas]);

  const celulasPorZonaDados = useMemo(() => {
    return agrupamentoPor(celulas, (c) => nomeZona(zonas, c.zona_id));
  }, [celulas, zonas]);

  const estadosCivisDados = useMemo(() => {
    return agrupamentoPor(pessoasAtivas, (p) => p.estado_civil || 'Não informado');
  }, [pessoasAtivas]);

  const cargosDados = useMemo(() => {
    return agrupamentoPor(pessoasAtivas, (p) => p.cargo || 'Membro');
  }, [pessoasAtivas]);

  const atuacoesDados = useMemo(() => {
    return agrupamentoPor(pessoasAtivas, (p) => p.campo_atuacao || 'Geral');
  }, [pessoasAtivas]);

  const aniversariantesMes = useMemo(() => {
    return pessoasAtivas
      .filter((p) => {
        if (!p.data_nascimento) return false;
        const parts = p.data_nascimento.split('-');
        if (parts.length >= 2) {
          const m = parseInt(parts[1], 10) - 1;
          return m === new Date().getMonth();
        }
        return new Date(`${p.data_nascimento}T00:00:00`).getMonth() === new Date().getMonth();
      })
      .sort((a, b) => {
        const diaA = parseInt(a.data_nascimento.split('-')[2], 10) || new Date(`${a.data_nascimento}T00:00:00`).getDate();
        const diaB = parseInt(b.data_nascimento.split('-')[2], 10) || new Date(`${b.data_nascimento}T00:00:00`).getDate();
        if (diaA !== diaB) return diaA - diaB;
        return (a.nome || '').localeCompare(b.nome || '');
      });
  }, [pessoasAtivas]);

  // Proporção de Gênero
  const generoStats = useMemo(() => {
    const total = totalPessoasAtivas || 1;
    const homens = pessoasAtivas.filter(p => p.genero?.toLowerCase() === 'masculino').length;
    const mulheres = pessoasAtivas.filter(p => p.genero?.toLowerCase() === 'feminino').length;
    return {
      homens,
      mulheres,
      pctHomens: Math.round((homens / total) * 100),
      pctMulheres: Math.round((mulheres / total) * 100),
    };
  }, [pessoasAtivas, totalPessoasAtivas]);

  // 7. Consulta de Finanças (Efetuada apenas se necessário / Aba ativa)
  const fetchFinanceData = useCallback(async () => {
    setFinanceLoading(true);
    try {
      const { data, error } = await supabase
        .from('transacoes_financeiras')
        .select('*');

      if (error) {
        setHasFinanceAccess(false);
        console.warn('Acesso financeiro negado para o dashboard:', error);
      } else if (data) {
        setHasFinanceAccess(true);
        const hoje = new Date();
        const mesCorrente = hoje.getMonth();
        const anoCorrente = hoje.getFullYear();

        let receitasMes = 0;
        let despesasMes = 0;
        let saldoTotal = 0;

        data.forEach(t => {
          const valor = Number(t.valor) || 0;
          const info = extrairDataInfo(t.data);
          if (!info) return;

          const isMesAtual = info.mes === mesCorrente && info.ano === anoCorrente;
          const tipo = t.tipo?.toLowerCase();

          if (tipo === 'receita') {
            saldoTotal += valor;
            if (isMesAtual) receitasMes += valor;
          } else if (tipo === 'despesa') {
            saldoTotal -= valor;
            if (isMesAtual) despesasMes += valor;
          }
        });

        // Histórico dos últimos 6 meses para o mini-gráfico
        const ultimos6Meses = [];
        for (let i = 5; i >= 0; i--) {
          const d = new Date();
          d.setMonth(hoje.getMonth() - i);
          const mesNome = meses[d.getMonth()].substring(0, 3);
          const anoRef = d.getFullYear();
          const mesIndex = d.getMonth();

          let rec = 0;
          let desp = 0;

          data.forEach(t => {
            const info = extrairDataInfo(t.data);
            if (info && info.mes === mesIndex && info.ano === anoRef) {
              const tipo = t.tipo?.toLowerCase();
              if (tipo === 'receita') rec += Number(t.valor) || 0;
              if (tipo === 'despesa') desp += Number(t.valor) || 0;
            }
          });

          ultimos6Meses.push({
            name: `${mesNome}/${String(anoRef).substring(2)}`,
            Receitas: rec,
            Despesas: desp,
            Saldo: rec - desp
          });
        }

        const transacoesRecentes = [...data]
          .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime())
          .slice(0, 5);

        setFinanceData({
          receitasMes,
          despesasMes,
          saldoMes: receitasMes - despesasMes,
          saldoTotal,
          transacoesRecentes,
          graficoData: ultimos6Meses
        });
      }
    } catch (err) {
      setHasFinanceAccess(false);
      console.warn('Erro ao carregar dados de finanças:', err);
    } finally {
      setFinanceLoading(false);
    }
  }, [meses]);

  useEffect(() => {
    if (abaAtiva === 'financas' && podeVerFinanceiro) {
      fetchFinanceData();
    }
  }, [abaAtiva, fetchFinanceData, podeVerFinanceiro]);

  useEffect(() => {
    if (abaAtiva === 'financas' && !podeVerFinanceiro) {
      setAbaAtiva('visao_geral');
    }
  }, [abaAtiva, podeVerFinanceiro, setAbaAtiva]);

  // Formatador de Moeda BRL
  const formatarBRL = (valor) => {
    return Number(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  const abrirModalAviso = useCallback((aviso) => {
    setAvisoSelecionado(aviso);
    setModalAvisoAberto(true);
  }, []);

  const fecharModalAviso = useCallback(() => {
    setModalAvisoAberto(false);
    setAvisoSelecionado(null);
  }, []);

  const handleActionAviso = useCallback((av) => {
    if (av.link_externo) {
      window.open(av.link_externo, '_blank', 'noopener,noreferrer');
    } else {
      abrirModalAviso(av);
    }
  }, [abrirModalAviso]);

  // Grid de Módulos (Substituído Configurações por Gestor Ministerial)
  const filteredModules = useMemo(() => {
    const rawModules = [
      { id: 'pessoas', label: 'Pessoas', accessLabel: 'Pessoas', icon: MenuIcons.pessoas, submenu: 'todos', iconTone: 'bg-blue-50 text-blue-600 border-blue-200/70 dark:bg-blue-500/15 dark:text-blue-400 dark:border-blue-400/25' },
      { id: 'celulas', label: 'Células', accessLabel: 'Células', icon: MenuIcons.celulas, submenu: 'lista', iconTone: 'bg-orange-50 text-orange-600 border-orange-200/70 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-400/25' },
      { id: 'financeiro', label: 'Financeiro', accessLabel: 'Financeiro', icon: MenuIcons.financeiro, submenu: 'resumo', iconTone: 'bg-emerald-50 text-emerald-600 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-400/25' },
      { id: 'gestao', label: 'Gestor Ministerial', accessLabel: 'Gestão Ministerial', icon: MenuIcons.gestaoMinisterial, submenu: 'escalas', iconTone: 'bg-purple-50 text-purple-600 border-purple-200/70 dark:bg-purple-500/15 dark:text-purple-400 dark:border-purple-400/25' },
      { id: 'escolas', label: 'Escolas', accessLabel: 'Escolas', icon: MenuIcons.escolas, submenu: 'resumo', iconTone: 'bg-yellow-50 text-yellow-600 border-yellow-200/70 dark:bg-yellow-400/15 dark:text-yellow-300 dark:border-yellow-300/25' },
      { id: 'agenda', label: 'Agenda', accessLabel: 'Agenda', icon: MenuIcons.agenda, submenu: 'calendario', iconTone: 'bg-cyan-50 text-cyan-600 border-cyan-200/70 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-400/25' },
      { id: 'utilitarios', label: 'Utilitários', accessLabel: 'Utilitários', icon: MenuIcons.utilitarios, submenu: 'resumo', iconTone: 'bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-slate-400/15 dark:text-slate-300 dark:border-slate-400/25' },
      { id: 'social', label: 'Ação Social', accessLabel: 'Social', icon: MenuIcons.social, submenu: 'resumo', iconTone: 'bg-rose-50 text-rose-600 border-rose-200/70 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-400/25' },
    ];
    return rawModules.filter(mod => hasAccess(mod.accessLabel));
  }, [hasAccess]);

  const nomeUsuario = membroLogado?.nome || 'Usuário';
  const cargoUsuario = membroLogado?.tipo_membro || 'Membro';
  const [carteirinhaAberta, setCarteirinhaAberta] = useState(false);
  const membroCompletoLogado = useMemo(
    () => pessoas.find((p) => String(p.id) === String(membroLogado?.id)) || membroLogado || null,
    [pessoas, membroLogado]
  );

  return (
    <div className="space-y-5 pb-6">
      
      {/* 1. CABEÇALHO MOBILE PREMIUM */}
      <div className="px-4 py-3.5 bg-linear-to-r from-[#202046] to-[#2a2a6b] dark:from-[#0f2454] dark:via-[#1d4ed8] dark:to-[#0284c7] dark:border dark:border-t-0 dark:border-blue-400/30 text-white rounded-b-2xl rounded-t-none shadow-md dark:shadow-[0_8px_24px_-6px_rgba(37,99,235,0.4)]">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {membroLogado?.foto_url ? (
              <img 
                src={membroLogado.foto_url} 
                alt={nomeUsuario} 
                className="w-11 h-11 rounded-xl object-cover ring-2 ring-white/15 dark:ring-cyan-300/40 shrink-0" 
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-white/10 dark:bg-white/15 flex items-center justify-center font-bold text-blue-200 dark:text-white ring-2 ring-white/15 dark:ring-cyan-300/40 shrink-0">
                {nomeUsuario.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <span className="block text-[9px] text-slate-300 dark:text-cyan-200 font-bold uppercase tracking-wider">Bem-vindo</span>
              <h2 className="text-sm font-extrabold truncate text-blue-50 dark:text-white" title={nomeUsuario}>{nomeUsuario}</h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-block px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider bg-blue-500/25 dark:bg-white/15 text-blue-200 dark:text-cyan-100 border border-blue-500/30 dark:border-cyan-200/35">
              {cargoUsuario}
            </span>
            {membroCompletoLogado && (
              <button
                type="button"
                onClick={() => setCarteirinhaAberta(true)}
                className="w-8 h-8 inline-flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white active:scale-90 transition cursor-pointer shadow-xs"
                title="Minha Carteirinha Digital"
                aria-label="Abrir Minha Carteirinha Digital"
              >
                <CreditCard size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      {carteirinhaAberta && membroCompletoLogado && (
        <CarteirinhaMembroModal
          pessoa={membroCompletoLogado}
          onFechar={() => setCarteirinhaAberta(false)}
        />
      )}

      {/* 2. MENU DE ABAS MOBILE (TABS NAVIGATION - GRID SEGMENTADO FIXO) */}
      <div className={`grid ${podeVerFinanceiro ? 'grid-cols-4' : 'grid-cols-3'} bg-white/80 dark:bg-slate-900/90 backdrop-blur-md p-1 rounded-xl shadow-xs border border-slate-200/80 dark:border-slate-800 gap-1 w-full`}>
        {[
          { id: 'visao_geral', label: 'Geral', icon: <Users size={14} /> },
          { id: 'celulas', label: 'Células', icon: <Home size={14} /> },
          { id: 'demografia', label: 'Crescimento', icon: <Activity size={14} /> },
          { id: 'financas', label: 'Finanças', icon: <Coins size={14} /> }
        ].filter(tab => tab.id !== 'financas' || podeVerFinanceiro).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setAbaAtiva(tab.id)}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-lg !text-[10px] font-bold uppercase tracking-tight transition-all duration-200 cursor-pointer ${
              abaAtiva === tab.id 
                ? 'bg-[#1e3a8a] dark:bg-blue-600 text-white shadow-xs dark:shadow-blue-900/30' 
                : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/50 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/80'
            }`}
          >
            {tab.icon}
            <span className="truncate max-w-full">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* 4. CONTEÚDO DAS ABAS ADAPTADAS MOBILE */}
      <div className="animate-in fade-in duration-300">
        
        {/* ── ABA 1: VISÃO GERAL (INCLUI AVISOS E ATALHOS) ── */}
        {abaAtiva === 'visao_geral' && (
          <div className="space-y-5">
            {/* Cards de Indicadores Mobile com Cores Sólidas */}
            <div className="grid grid-cols-2 gap-3">
              <CardMobileIndicador
                label="Membros"
                valor={totalPessoasAtivas}
                detalhe="Ativos (toque)"
                icon={Users}
                colorBg="bg-blue-600"
                onClick={() => handleNavegarPessoas({})}
              />
              <CardMobileIndicador
                label="Células"
                valor={totalCelulasAtivas}
                detalhe="Ativas (toque)"
                icon={Home}
                colorBg="bg-emerald-600"
                onClick={() => onNavigate('celulas', 'todas')}
              />
              <CardMobileIndicador
                label="Convertidos"
                valor={novosConvertidosMes}
                detalhe="Este Mês (toque)"
                icon={Sparkles}
                colorBg="bg-purple-600"
                onClick={() => {
                  const mesAtual = meses[new Date().getMonth()];
                  handleNavegarPessoas({ mesConversao: mesAtual, novoConvertido: true });
                }}
              />
              <CardMobileIndicador
                label="Batismo"
                valor={`${taxaBatismo}%`}
                detalhe={`${totalBatizados} bat. (toque)`}
                icon={Award}
                colorBg="bg-amber-500"
                onClick={() => handleNavegarPessoas({ batizado: 'sim', relatorioCampo: 'Batismo', relatorioValor: 'Batizado' })}
              />
            </div>

            {/* MURAL DE AVISOS (Single active card with overlay arrows) */}
            <div className="w-full">
              {carregandoAvisos && avisosExibidos.length === 0 ? (
                <div className="h-28 bg-white rounded-xl border border-slate-100 animate-pulse flex items-center justify-center text-[10px] text-slate-400">
                  Carregando comunicados...
                </div>
              ) : avisosExibidos.length === 0 ? (
                <div className="p-4 bg-white border border-slate-100 rounded-xl text-center text-[10px] text-slate-400 italic">
                  Nenhum aviso ativo para exibição.
                </div>
              ) : (
                <div className="relative w-full overflow-hidden rounded-xl">
                  {/* Trilha do Carrossel com transição deslizar da direita para a esquerda */}
                  <div 
                    className="flex transition-transform duration-500 ease-in-out w-full"
                    style={{ transform: `translateX(-${avisoAtivoIdx * 100}%)` }}
                  >
                    {avisosExibidos.map((av) => (
                      <div 
                        key={av.id}
                        onClick={() => handleActionAviso(av)}
                        className="w-full shrink-0 min-w-full bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl shadow-3xs overflow-hidden active:scale-[0.99] transition-all cursor-pointer relative"
                      >
                        {av.isAniversario ? (
                          <div className="w-full h-52 sm:h-60 bg-gradient-to-br from-[#1e3a8a] via-indigo-700 to-purple-800 dark:from-[#0f172a] dark:via-[#1e3a8a] dark:to-indigo-950 p-5 flex flex-col items-center justify-center text-center text-white relative overflow-hidden">
                            <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-amber-400/20 blur-2xl pointer-events-none" />
                            <span className="inline-flex items-center gap-1 bg-amber-400 text-slate-950 text-[9px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider mb-2.5 shadow-sm">
                              <Cake size={11} />
                              Aniversariante do Dia
                            </span>
                            <div className="relative mb-2">
                              <Avatar pessoa={av.pessoa} tamanho="w-14 h-14 ring-3 ring-amber-300/70 shadow-lg" />
                            </div>
                            <h3 className="font-extrabold text-sm leading-tight line-clamp-1 max-w-full px-2">
                              {av.pessoa?.nome}
                            </h3>
                            <p className="text-[10px] text-blue-100/90 mt-1 line-clamp-2 max-w-xs">
                              {av.subtitulo}
                            </p>
                            <span className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 text-white font-bold text-[10px] shadow-sm">
                              <MessageCircle size={12} />
                              Enviar Parabéns no WhatsApp
                            </span>
                          </div>
                        ) : av.imagem_url ? (
                          <div className="w-full h-52 sm:h-60 overflow-hidden bg-slate-50 shrink-0 relative">
                            <img src={av.imagem_url} className="w-full h-full object-cover" alt="" />
                          </div>
                        ) : (
                          <div className="w-full h-52 sm:h-60 bg-gradient-to-br from-blue-900 to-indigo-900 p-6 flex flex-col justify-center text-white">
                            <h3 className="font-extrabold text-lg line-clamp-2">{av.titulo}</h3>
                            {av.subtitulo && <p className="text-xs text-blue-200 mt-2 line-clamp-3">{av.subtitulo}</p>}
                          </div>
                        )}
                        <div className="p-3.5 flex items-center justify-between text-[8px] font-black uppercase text-slate-450 dark:text-slate-400 tracking-wider">
                          <span>{av.isAniversario ? (av.pessoa?.celulas?.nome || 'Hoje') : new Date(av.created_at).toLocaleDateString('pt-BR')}</span>
                          {av.isAniversario ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                              <MessageCircle size={11} /> WhatsApp
                            </span>
                          ) : (av.link_externo || av.conteudo_html) && (
                            <span className="text-blue-650 dark:text-blue-400 font-bold">
                              {av.link_externo ? 'Link' : 'Ler mais'}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Setas de navegação (apenas se houver mais de um aviso) */}
                  {avisosExibidos.length > 1 && (
                    <>
                      <button
                        onClick={avisoAnterior}
                        className="absolute left-2.5 top-[104px] sm:top-[120px] -translate-y-1/2 w-8 h-8 rounded-full bg-white/80 hover:bg-white backdrop-blur-xs text-slate-800 shadow-md border border-slate-200/50 flex items-center justify-center active:scale-90 transition-all cursor-pointer z-10"
                        aria-label="Aviso anterior"
                      >
                        <ChevronLeft size={16} strokeWidth={2.5} />
                      </button>
                      <button
                        onClick={proximoAviso}
                        className="absolute right-2.5 top-[104px] sm:top-[120px] -translate-y-1/2 w-8 h-8 rounded-full bg-white/80 hover:bg-white backdrop-blur-xs text-slate-800 shadow-md border border-slate-200/50 flex items-center justify-center active:scale-90 transition-all cursor-pointer z-10"
                        aria-label="Próximo aviso"
                      >
                        <ChevronRight size={16} strokeWidth={2.5} />
                      </button>
                    </>
                  )}

                  {/* Indicadores / Dots centralizados na imagem */}
                  {avisosExibidos.length > 1 && (
                    <div className="absolute bottom-[48px] left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10 bg-black/10 px-2 py-1 rounded-full backdrop-blur-xs">
                      {avisosExibidos.map((_, idx) => (
                        <button
                          key={idx}
                          onClick={(e) => {
                            e.stopPropagation();
                            setAvisoAtivoIdx(idx);
                          }}
                          className={`w-1.5 h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                            idx === avisoAtivoIdx 
                              ? 'bg-white w-3' 
                              : 'bg-white/50'
                          }`}
                          aria-label={`Ir para aviso ${idx + 1}`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ATALHOS DOS MÓDULOS (Settings replaced with Gestor Ministerial) */}
            <div className="space-y-2">
              <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-500 px-1">Módulos de Acesso</h3>
              <div className="grid grid-cols-2 gap-3">
                {filteredModules.map((mod, idx) => (
                  <button
                    key={mod.id}
                    onClick={() => onNavigate(mod.id, mod.submenu)}
                    className={`py-4 px-3.5 bg-white rounded-xl border border-slate-100 shadow-3xs hover:shadow-2xs active:scale-95 transition-all flex flex-col items-center justify-center text-center group cursor-pointer ${
                      idx === filteredModules.length - 1 && filteredModules.length % 2 !== 0 ? 'col-span-2' : ''
                    }`}
                  >
                    <div className={`w-14 h-14 border rounded-xl flex items-center justify-center mb-2.5 group-hover:scale-110 transition-transform ${mod.iconTone}`}>
                      {React.isValidElement(mod.icon)
                        ? React.cloneElement(mod.icon, { className: 'w-9 h-9 shrink-0', strokeWidth: 1.6 })
                        : mod.icon}
                    </div>
                    <h4 className="font-extrabold text-slate-800 dark:text-slate-100 text-[10px] leading-none tracking-tight">{mod.label}</h4>
                  </button>
                ))}
              </div>
            </div>

            {/* Aniversariantes do Mês (Compacto) */}
            <div className="bg-white rounded-xl border border-slate-150 p-4 shadow-3xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-50 pb-2">
                <div className="flex items-center gap-1.5">
                  <Smile className="text-amber-500" size={15} />
                  <h4 className="font-bold text-slate-800 text-xs">Aniversariantes do Mês</h4>
                </div>
                <span className="text-[8px] font-black uppercase bg-amber-50 border border-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">
                  {aniversariantesMes.length}
                </span>
              </div>
              
              {aniversariantesMes.length === 0 ? (
                <p className="text-center text-[10px] text-slate-400 italic py-2">Nenhum aniversariante no mês.</p>
              ) : (
                <div className="space-y-2">
                  {aniversariantesMes.map((pessoa) => (
                    <div 
                      key={pessoa.id} 
                      onClick={() => onVerMembro(pessoa.id)}
                      className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar pessoa={pessoa} tamanho="w-8 h-8" />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 text-[11px] truncate max-w-[120px]">{pessoa.nome}</p>
                          <p className="text-[8px] text-slate-400 font-semibold uppercase">
                            {pessoa.celulas?.nome || 'Sem Célula'}
                          </p>
                        </div>
                      </div>
                      <div className="bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-[10px] font-black text-slate-600 shrink-0">
                        {new Date(`${pessoa.data_nascimento}T00:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Painel de Aprovações */}
            <PainelAprovacoes pessoas={pessoas} onVerDetalhes={onVerMembro} onAprovado={() => {}} />
          </div>
        )}

        {/* ── ABA 2: CÉLULAS & ENGAJAMENTO (MOBILE) ── */}
        {abaAtiva === 'celulas' && (
          <div className="space-y-5">
            {/* StatCards compactas */}
            <div className="grid grid-cols-2 gap-3">
              <StatCard 
                label="Células" 
                valor={totalCelulasAtivas} 
                detalhe="Ativas (toque)" 
                onClick={() => onNavigate('celulas', 'todas')}
                icone={<div className="p-1.5 rounded-lg bg-blue-50 border border-blue-100 dark:bg-blue-950/60 dark:border-blue-800/60"><Home className="w-5 h-5 text-blue-600 dark:text-blue-400" /></div>}
                className="p-3 flex-col"
              />
              <StatCard 
                label="Reuniões" 
                valor={totalReunioes} 
                detalhe="Relatórios (toque)" 
                onClick={() => onNavigate('celulas', 'reunioes')}
                icone={<div className="p-1.5 rounded-lg bg-purple-50 border border-purple-100 dark:bg-purple-950/60 dark:border-purple-800/60"><BookOpen className="w-5 h-5 text-purple-600 dark:text-purple-400" /></div>}
                className="p-3 flex-col"
              />
              <StatCard 
                label="Média Vis." 
                valor={mediaVisitantes} 
                detalhe="Por Reunião (toque)" 
                onClick={() => onNavigate('celulas', 'reunioes')}
                icone={<div className="p-1.5 rounded-lg bg-pink-50 border border-pink-100 dark:bg-pink-950/60 dark:border-pink-800/60"><Users className="w-5 h-5 text-pink-600 dark:text-pink-400" /></div>}
                className="p-3 flex-col"
              />
              <StatCard 
                label="Ofertas" 
                valor={formatarBRL(ofertasCelulasMes)} 
                detalhe="Nas Células (toque)" 
                onClick={() => onNavigate('financeiro', 'dashboard')}
                icone={<div className="p-1.5 rounded-lg bg-emerald-50 border border-emerald-100 dark:bg-emerald-950/60 dark:border-emerald-800/60"><Coins className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /></div>}
                className="p-3 flex-col font-medium"
              />
            </div>

            {/* Roscas de Distribuição das Células Interativas */}
            <DoughnutCard 
              titulo="Faixa etária das células" 
              dados={faixasCelulas} 
              onSliceClick={(slice) => {
                if (!slice || !slice.nome) return;
                handleNavegarPessoas({
                  celulaFaixaEtaria: slice.nome,
                  relatorioCampo: 'Faixa etaria',
                  relatorioValor: slice.nome
                });
              }}
            />
            <DoughnutCard 
              titulo="Integração em Células" 
              dados={membrosCelulaDados} 
              onSliceClick={(slice) => {
                if (!slice || !slice.nome) return;
                handleNavegarPessoas({
                  temCelula: slice.nome === 'Em Célula' ? 'sim' : 'nao'
                });
              }}
            />
            <DoughnutCard 
              titulo="Células por Zona" 
              dados={celulasPorZonaDados} 
              onSliceClick={(slice) => {
                if (!slice || !slice.nome) return;
                const z = zonas.find(item => item.nome === slice.nome);
                handleNavegarPessoas({
                  zona: z ? z.id : '',
                  relatorioCampo: 'Zona de moradia',
                  relatorioValor: slice.nome
                });
              }}
            />

            {/* Reuniões recentes adaptadas para mobile */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-150 dark:border-slate-800 p-4 shadow-3xs space-y-3">
              <div className="border-b border-slate-50 dark:border-slate-800 pb-2">
                <h4 className="font-bold text-slate-800 dark:text-slate-100 text-xs">Reuniões Recentes</h4>
                <p className="text-[9px] text-slate-400">Toque para abrir o relatório ou toque em Membros para filtrar</p>
              </div>

              {relatoriosCelula.length === 0 ? (
                <p className="text-center text-[10px] text-slate-400 italic py-6">Nenhuma reunião registrada.</p>
              ) : (
                <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-0.5 scrollbar-hide">
                  {relatoriosCelula.slice(0, 6).map((relatorio) => {
                    const isUsuarioPastor = ['pastor', 'admin'].includes(membroLogado?.permissao);
                    const isNovo = isUsuarioPastor && !reunioesVistas.includes(String(relatorio.id));

                    return (
                      <div 
                        key={relatorio.id} 
                        onClick={() => onVerReuniao && onVerReuniao(relatorio.id)}
                        className={`p-3 border rounded-xl space-y-2.5 active:bg-slate-100/85 dark:active:bg-slate-800 transition-all cursor-pointer ${
                          isNovo 
                            ? 'bg-blue-50/30 dark:bg-slate-800/90 border-blue-200/85 dark:border-blue-500/40 shadow-3xs' 
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-100 dark:border-slate-700/70'
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-extrabold text-slate-800 dark:text-slate-100 text-xs flex items-center gap-1.5">
                            {isNovo && (
                              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse shrink-0" />
                            )}
                            {relatorio.celulas?.nome || 'Célula'}
                          </span>
                          <span className="text-[9px] text-slate-400 dark:text-slate-400 font-bold">
                            {relatorio.data_reuniao ? new Date(`${relatorio.data_reuniao}T00:00:00`).toLocaleDateString('pt-BR') : 'Sem data'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div 
                            onClick={(e) => {
                              e.stopPropagation();
                              handleNavegarPessoas({ celula: relatorio.celula_id, celulaNome: relatorio.celulas?.nome });
                            }}
                            className="flex flex-col items-center justify-center p-2 rounded-xl bg-blue-50/60 dark:bg-blue-950/60 border border-blue-100/60 dark:border-blue-800/60 shadow-3xs cursor-pointer active:scale-95 transition-all"
                            title="Toque para filtrar membros desta célula"
                          >
                            <span className="text-base font-black text-blue-700 dark:text-blue-300 leading-none">
                              {relatorio.presencas_relatorio?.[0]?.count || 0}
                            </span>
                            <span className="text-[9px] font-bold text-blue-500 dark:text-blue-400 uppercase mt-1.5 flex items-center gap-0.5">
                              Membros <span className="text-[8px]">🔍</span>
                            </span>
                          </div>
                          <div className="flex flex-col items-center justify-center p-2 rounded-xl bg-purple-50/60 dark:bg-purple-950/60 border border-purple-100/60 dark:border-purple-800/60 shadow-3xs">
                            <span className="text-base font-black text-purple-700 dark:text-purple-300 leading-none">
                              {Number(relatorio.visitantes_presentes || 0)}
                            </span>
                            <span className="text-[9px] font-bold text-purple-500 dark:text-purple-400 uppercase mt-1.5">Visitantes</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── ABA 3: CRESCIMENTO & DEMOGRAFIA (MOBILE) ── */}
        {abaAtiva === 'demografia' && (
          <div className="space-y-5">
            <DoughnutCard 
              titulo="Distribuição por Zona" 
              dados={zonasDados} 
              onSliceClick={(slice) => {
                if (!slice || !slice.nome) return;
                const z = zonas.find(item => item.nome === slice.nome);
                handleNavegarPessoas({
                  zona: z ? z.id : '',
                  relatorioCampo: 'Zona de moradia',
                  relatorioValor: slice.nome
                });
              }}
            />
            <DoughnutCard 
              titulo="Faixa Etária (Membros)" 
              dados={faixasDados} 
              onSliceClick={(slice) => {
                if (!slice || !slice.nome) return;
                const f = faixasEtarias.find(item => item.curto === slice.nome || item.nome === slice.nome || item.id === slice.nome);
                handleNavegarPessoas({
                  faixaEtaria: f ? f.id : '',
                  relatorioCampo: 'Faixa etaria',
                  relatorioValor: slice.nome
                });
              }}
            />
            
            {/* Gênero e Batismo */}
            <div className="bg-white rounded-xl border border-slate-150 p-4 shadow-3xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-50 pb-2">
                <h4 className="font-bold text-slate-855 text-xs">Perfil Demográfico</h4>
                <span className="text-[9px] font-bold text-blue-600 bg-blue-50 border border-blue-200/60 px-1.5 py-0.5 rounded-md flex items-center gap-1">
                  🔍 Toque p/ filtrar
                </span>
              </div>
              
              {/* Gênero */}
              <div className="space-y-3">
                <div className="flex justify-between items-center text-[10px] font-bold text-slate-450 uppercase tracking-wider">
                  <span>Proporção por Gênero</span>
                </div>
                <div className="flex h-4 overflow-hidden rounded-full bg-slate-100 p-0.5 border border-slate-200">
                  <div 
                    onClick={() => handleNavegarPessoas({ genero: 'Masculino', relatorioCampo: 'Sexo', relatorioValor: 'Masculino' })}
                    className="rounded-full bg-linear-to-r from-blue-400 to-blue-600 cursor-pointer active:opacity-80 transition-all" 
                    style={{ width: `${generoStats.pctHomens}%` }} 
                    title="Filtrar Homens"
                  />
                  <div 
                    onClick={() => handleNavegarPessoas({ genero: 'Feminino', relatorioCampo: 'Sexo', relatorioValor: 'Feminino' })}
                    className="rounded-full bg-linear-to-r from-rose-400 to-rose-600 ml-0.5 cursor-pointer active:opacity-80 transition-all" 
                    style={{ width: `${generoStats.pctMulheres}%` }} 
                    title="Filtrar Mulheres"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-center text-xs">
                  <div 
                    onClick={() => handleNavegarPessoas({ genero: 'Masculino', relatorioCampo: 'Sexo', relatorioValor: 'Masculino' })}
                    className="py-2 bg-blue-50/50 border border-blue-100 rounded-xl cursor-pointer active:scale-95 transition-all"
                    title="Clique para ver membros masculinos"
                  >
                    <span className="block text-base font-black text-blue-700">{generoStats.homens}</span>
                    <span className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">Homens ({generoStats.pctHomens}%)</span>
                  </div>
                  <div 
                    onClick={() => handleNavegarPessoas({ genero: 'Feminino', relatorioCampo: 'Sexo', relatorioValor: 'Feminino' })}
                    className="py-2 bg-rose-50/50 border border-rose-100 rounded-xl cursor-pointer active:scale-95 transition-all"
                    title="Clique para ver membros femininos"
                  >
                    <span className="block text-base font-black text-rose-700">{generoStats.mulheres}</span>
                    <span className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">Mulheres ({generoStats.pctMulheres}%)</span>
                  </div>
                </div>
              </div>

              {/* Batismo */}
              <div 
                onClick={() => handleNavegarPessoas({ batizado: 'sim', relatorioCampo: 'Batismo', relatorioValor: 'Batizado' })}
                className="border-t border-slate-50 pt-3 cursor-pointer active:bg-amber-50/50 rounded-xl p-1.5 transition-all"
                title="Clique para ver membros batizados nas águas"
              >
                <div className="flex justify-between items-center text-[10px] font-bold text-slate-450 uppercase tracking-wider mb-1.5">
                  <span className="flex items-center gap-1.5">
                    Membros Batizados nas Águas
                    <span className="text-[8px] font-bold text-amber-600 bg-amber-50 border border-amber-200 px-1 py-0.2 rounded">Filtrar</span>
                  </span>
                  <span className="text-amber-600 font-extrabold">{taxaBatismo}%</span>
                </div>
                <div className="relative w-full h-2 rounded-full bg-slate-100 overflow-hidden border border-slate-200">
                  <div 
                    className="absolute top-0 left-0 h-full bg-linear-to-r from-amber-400 to-amber-600 rounded-full"
                    style={{ width: `${taxaBatismo}%` }}
                  />
                </div>
                <p className="text-[9px] text-slate-400 mt-2 font-medium">
                  {totalBatizados} de {totalPessoasAtivas} membros ativos batizados.
                </p>
              </div>
            </div>

            {/* Demais gráficos demográficos adaptados para mobile */}
            <DoughnutCard 
              titulo="Estado Civil" 
              dados={estadosCivisDados} 
              onSliceClick={(slice) => {
                if (!slice || !slice.nome) return;
                handleNavegarPessoas({
                  estadoCivil: slice.nome,
                  relatorioCampo: 'Estado civil',
                  relatorioValor: slice.nome
                });
              }}
            />
            <ColumnChart 
              titulo="Cargos e Liderança" 
              dados={cargosDados} 
              hideLegend={true}
              onBarClick={(entry) => {
                if (!entry || !entry.name) return;
                handleNavegarPessoas({
                  cargo: entry.name,
                  relatorioCampo: 'Cargos',
                  relatorioValor: entry.name
                });
              }}
            />
            <ColumnChart 
              titulo="Campos de Atuação" 
              dados={atuacoesDados} 
              hideLegend={true}
              onBarClick={(entry) => {
                if (!entry || !entry.name) return;
                handleNavegarPessoas({
                  atuacao: entry.name,
                  relatorioCampo: 'Campo de Atuação',
                  relatorioValor: entry.name
                });
              }}
            />
          </div>
        )}

        {/* ── ABA 4: PAINEL FINANCEIRO (MOBILE) ── */}
        {abaAtiva === 'financas' && (
          <div className="space-y-5">
            {!hasFinanceAccess ? (
              <div className="flex flex-col items-center justify-center py-12 px-4 bg-white border border-slate-200 rounded-2xl text-center shadow-3xs">
                <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 mb-3 animate-bounce">
                  <ShieldAlert size={22} />
                </div>
                <h3 className="font-extrabold text-slate-800 text-xs uppercase tracking-tight">Acesso Restrito ao Financeiro</h3>
                <p className="text-[10px] text-slate-500 mt-1 max-w-[200px] leading-relaxed">
                  Permissões insuficientes na tabela de transações.
                </p>
              </div>
            ) : financeLoading ? (
              <div className="py-12 text-center animate-pulse text-slate-400 text-xs font-medium italic">
                Carregando dados financeiros...
              </div>
            ) : financeData ? (
              <div className="space-y-5">
                {/* Stats cards compactos */}
                <div className="grid grid-cols-2 gap-3">
                  <StatCard 
                    label="Receitas (Mês)" 
                    valor={formatarBRL(financeData.receitasMes)} 
                    detalhe="Entradas (toque)" 
                    onClick={() => onNavigate('financeiro', 'transacoes')}
                    icone={<div className="p-1.5 rounded-lg bg-blue-50 border border-blue-100"><TrendingUp className="w-5 h-5 text-blue-600" /></div>}
                    className="p-3 flex-col"
                  />
                  <StatCard 
                    label="Despesas (Mês)" 
                    valor={formatarBRL(financeData.despesasMes)} 
                    detalhe="Saídas (toque)" 
                    onClick={() => onNavigate('financeiro', 'transacoes')}
                    icone={<div className="p-1.5 rounded-lg bg-rose-50 border border-rose-100"><TrendingDown className="w-5 h-5 text-rose-600" /></div>}
                    className="p-3 flex-col"
                  />
                  <StatCard 
                    label="Balanço Mês" 
                    valor={formatarBRL(financeData.saldoMes)} 
                    detalhe="Resultado (toque)" 
                    onClick={() => onNavigate('financeiro', 'dashboard')}
                    icone={<div className={`p-1.5 rounded-lg border ${financeData.saldoMes >= 0 ? 'bg-emerald-50 border-emerald-100 text-emerald-600' : 'bg-rose-50 border-rose-100 text-rose-600'}`}>
                      {financeData.saldoMes >= 0 ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
                    </div>}
                    className={`p-3 flex-col border-transparent ${financeData.saldoMes >= 0 ? 'border-emerald-500/10' : 'border-rose-500/10'}`}
                  />
                  <StatCard 
                    label="Saldo Caixa" 
                    valor={formatarBRL(financeData.saldoTotal)} 
                    detalhe="Disponível (toque)" 
                    onClick={() => onNavigate('financeiro', 'dashboard')}
                    icone={<div className="p-1.5 rounded-lg bg-amber-50 border border-amber-100"><Coins className="w-5 h-5 text-amber-600" /></div>}
                    className="p-3 flex-col font-medium"
                  />
                </div>

                {/* Composed Chart compactado para Mobile */}
                <div className="bg-white rounded-xl border border-slate-150 p-4 shadow-3xs">
                  <div className="flex items-center justify-between border-b border-slate-50 pb-2 mb-3">
                    <div>
                      <h4 className="font-bold text-slate-800 text-xs">Fluxo de Caixa Mensal</h4>
                      <p className="text-[9px] text-slate-400">Últimos 6 meses (toque p/ transações)</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('financeiro', 'transacoes')}
                      className="text-[9px] font-bold text-blue-600 bg-blue-50 border border-blue-200/60 px-2 py-0.5 rounded-lg cursor-pointer"
                    >
                      Ver transações
                    </button>
                  </div>
                  <div className="w-full h-64 min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                      <ComposedChart 
                        data={financeData.graficoData} 
                        margin={{ top: 10, right: 10, bottom: 0, left: -20 }} 
                        style={{ outline: 'none', cursor: 'pointer' }}
                        onClick={() => onNavigate('financeiro', 'transacoes')}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="name" tick={{ fontSize: 8 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 8 }} axisLine={false} tickLine={false} />
                        <Tooltip 
                          contentStyle={{ 
                            background: 'rgba(255, 255, 255, 0.95)', 
                            border: '1px solid #e2e8f0', 
                            borderRadius: '8px',
                            boxShadow: '0 5px 10px rgba(0, 0, 0, 0.05)',
                            fontSize: '9px',
                            fontFamily: "'Roboto', sans-serif"
                          }} 
                        />
                        <Legend wrapperStyle={{ fontSize: 9, pt: 5 }} />
                        <Bar 
                          dataKey="Receitas" 
                          fill="#3b82f6" 
                          radius={[3, 3, 0, 0]} 
                          barSize={10} 
                          cursor="pointer"
                          onClick={() => onNavigate('financeiro', 'transacoes')}
                        />
                        <Bar 
                          dataKey="Despesas" 
                          fill="#f43f5e" 
                          radius={[3, 3, 0, 0]} 
                          barSize={10} 
                          cursor="pointer"
                          onClick={() => onNavigate('financeiro', 'transacoes')}
                        />
                        <Line type="monotone" dataKey="Saldo" stroke="#eab308" strokeWidth={2.5} dot={{ r: 2.5, fill: '#eab308' }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Ultimas Lançamentos */}
                <div className="bg-white rounded-xl border border-slate-150 p-4 shadow-3xs space-y-3">
                  <div className="border-b border-slate-50 pb-2">
                    <h4 className="font-bold text-slate-800 text-xs">Últimos Lançamentos</h4>
                    <p className="text-[9px] text-slate-400">Transações recentes liquidadas (toque p/ abrir)</p>
                  </div>

                  {financeData.transacoesRecentes.length === 0 ? (
                    <p className="text-center text-[10px] text-slate-400 italic py-4">Nenhuma transação liquidada.</p>
                  ) : (
                    <div className="space-y-2">
                      {financeData.transacoesRecentes.map((t) => (
                        <div 
                          key={t.id} 
                          onClick={() => onNavigate('financeiro', 'transacoes')}
                          className="flex justify-between items-center p-3 bg-slate-50 border border-slate-100 rounded-xl cursor-pointer active:bg-slate-100 transition-colors"
                          title="Ver no financeiro"
                        >
                          <div className="min-w-0 pr-2">
                            <p className="font-bold text-slate-800 text-xs truncate max-w-[130px]">{t.descricao}</p>
                            <span className="text-[9px] text-slate-400 font-bold block mt-0.5">
                              {new Date(t.data + 'T00:00:00').toLocaleDateString('pt-BR')}
                            </span>
                          </div>
                          <span className={`font-black text-xs shrink-0 ${t.tipo === 'receita' ? 'text-blue-600' : 'text-red-600'}`}>
                            {t.tipo === 'receita' ? '+' : '-'} {formatarBRL(t.valor)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-slate-400 text-xs">Sem dados para exibição.</div>
            )}
          </div>
        )}

      </div>

      {/* Modal de Detalhes do Aviso */}
      {modalAvisoAberto && avisoSelecionado && (
        <ModalWrapper titulo={avisoSelecionado.titulo} onFechar={fecharModalAviso}>
          <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
            {avisoSelecionado.imagem_url && (
              <img 
                src={avisoSelecionado.imagem_url} 
                alt={avisoSelecionado.titulo} 
                className="w-full rounded-xl object-cover max-h-48" 
              />
            )}
            {avisoSelecionado.subtitulo && (
              <p className="text-xs text-slate-650 font-bold leading-relaxed">{avisoSelecionado.subtitulo}</p>
            )}
            {avisoSelecionado.conteudo_html ? (
              <div 
                className="prose prose-sm text-slate-600 max-w-none text-xs leading-relaxed" 
                dangerouslySetInnerHTML={{ __html: avisoSelecionado.conteudo_html }} 
              />
            ) : (
              <p className="text-xs text-slate-455 italic">Sem conteúdo detalhado.</p>
            )}
            <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-[9px] font-bold text-slate-400 uppercase tracking-widest">
              <span>Postado</span>
              <span>{new Date(avisoSelecionado.created_at).toLocaleDateString('pt-BR')}</span>
            </div>
          </div>
        </ModalWrapper>
      )}
    </div>
  );
}

function CardMobileIndicador({ label, valor, detalhe, icon: Icon, colorBg = 'bg-blue-600', onClick }) {
  return (
    <div 
      onClick={onClick}
      className={`p-4 rounded-2xl bg-white border border-slate-100 shadow-3xs flex items-center gap-4 text-slate-800 animate-in fade-in slide-in-from-top-1 duration-300 ${onClick ? 'cursor-pointer active:scale-95 transition-all' : ''}`}
    >
      <div className={`w-12 h-12 rounded-xl ${colorBg} flex items-center justify-center shrink-0 text-white shadow-xs`}>
        <Icon className="w-6.5 h-6.5 text-white" strokeWidth={1.8} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 leading-none">
          {label}
        </p>
        <div className="flex items-baseline gap-2 mt-1.5 leading-none">
          <span className="text-2xl font-black text-slate-800 tracking-tight">
            {valor}
          </span>
          {detalhe && (
            <span className="text-[9px] text-slate-450 font-bold uppercase tracking-wider">
              • {detalhe}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
