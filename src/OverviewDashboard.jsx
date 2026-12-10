import { useMemo, useState, useEffect, useCallback } from 'react';
import { Avatar, DoughnutCard, CombinationCard, ColumnChart, Recentes, PageHeader, StatCard } from './ui';
import { meses, faixasEtarias, faixaDaIdade, agrupamentoPor, nomeZona, extrairDataInfo, ehAniversarianteHoje, gerarLinkWhatsappAniversario } from './churchUtils';
import PainelAprovacoes from './PainelAprovacoes';
import CarteirinhaMembroModal from './CarteirinhaMembroModal';
import { supabase } from './supabaseClient';
import {
  Users, Home, Calendar, DollarSign, Award, ArrowUpRight,
  TrendingUp, TrendingDown, Target, UserCheck, Percent,
  BookOpen, ChevronRight, ChevronLeft, Sparkles, Zap, Activity, Plus, ShieldAlert,
  Smile, Coins, HelpCircle, Cake, MessageCircle, CreditCard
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
  Legend,
  AreaChart,
  Area
} from 'recharts';

export default function OverviewDashboard({
  pessoas = [],
  celulas = [],
  zonas = [],
  relatoriosCelula = [],
  indicadores = {},
  carregando = false,
  periodoConvertidos = 'mes',
  setPeriodoConvertidos = () => { },
  onVerMembro = () => { },
  onVerReuniao = () => { },
  membroLogado = null,
  usuarioLogado = null,
  onNavigate = () => { },
  hasAccess = () => false,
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

  // Estados para dados financeiros (carregados sob demanda com tratamento de erro/RLS)
  const [financeLoading, setFinanceLoading] = useState(false);
  const [financeData, setFinanceData] = useState(null);
  const [hasFinanceAccess, setHasFinanceAccess] = useState(true);
  const podeVerFinanceiro = hasAccess('Financeiro');

  // Estados para Banners de Eventos (Transição deslizar Direita -> Esquerda)
  const [bannersEventos, setBannersEventos] = useState([]);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [isBannerHovered, setIsBannerHovered] = useState(false);

  // Carrega eventos e avisos ativos para o carrossel de banners
  useEffect(() => {
    let isMounted = true;
    async function carregarBanners() {
      try {
        const hoje = new Date().toISOString().split('T')[0];

        const [{ data: avisosData }, { data: eventosData }] = await Promise.all([
          // 1. Mural de Avisos
          supabase
            .from('mural_avisos')
            .select('*')
            .eq('ativo', true)
            .or(`data_expiracao.is.null,data_expiracao.gte.${hoje}`)
            .order('prioridade', { ascending: false }),
          // 2. Agenda de Eventos
          supabase
            .from('agenda_eventos')
            .select('*')
            .eq('publicado', true)
            .order('data_inicio', { ascending: true })
            .limit(5)
        ]);

        const listaBanners = [];

        if (eventosData && eventosData.length > 0) {
          eventosData.forEach(ev => {
            listaBanners.push({
              id: `evento-${ev.id}`,
              titulo: ev.titulo,
              subtitulo: ev.subtitulo || (ev.data_inicio ? `Data: ${new Date(ev.data_inicio).toLocaleDateString('pt-BR')}` : 'Evento Especial MIB'),
              imagem_url: ev.capa_url || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1200&q=80',
              tipo: ev.tipo || 'Evento Especial',
              badge: 'Próximo Evento',
              link: `/inscricao-evento/${ev.id}`,
              isEvento: true,
              eventoId: ev.id
            });
          });
        }

        if (avisosData && avisosData.length > 0) {
          avisosData.forEach(av => {
            listaBanners.push({
              id: `aviso-${av.id}`,
              titulo: av.titulo,
              subtitulo: av.subtitulo || (av.conteudo_html ? av.conteudo_html.replace(/<[^>]+>/g, '') : ''),
              imagem_url: av.imagem_url || 'https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=1200&q=80',
              tipo: 'Comunicado',
              badge: 'Destaque',
              link: av.link_externo,
              isEvento: false
            });
          });
        }

        // Banners demonstrativos padrão se a base estiver vazia
        if (listaBanners.length === 0) {
          listaBanners.push(
            {
              id: 'def-1',
              titulo: 'Grande Culto de Celebração & Louvor',
              subtitulo: 'Venha cultuar conosco e experimentar a presença de Deus neste domingo às 18h.',
              imagem_url: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1200&q=80',
              tipo: 'Celebração',
              badge: 'Domingo • 18h'
            },
            {
              id: 'def-2',
              titulo: 'Conferência de Células & Liderança MIB',
              subtitulo: 'Treinamento, unção e capacitação para todos os líderes e membros de células.',
              imagem_url: 'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=1200&q=80',
              tipo: 'Conferência',
              badge: 'Inscrições Abertas'
            },
            {
              id: 'def-3',
              titulo: 'Rede de Jovens MIB — Movimento Teen & Jovens',
              subtitulo: 'Todos os sábados às 19h30 no templo principal. Traga um amigo!',
              imagem_url: 'https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=1200&q=80',
              tipo: 'Rede de Jovens',
              badge: 'Sábado • 19:30h'
            }
          );
        }

        if (isMounted) {
          setBannersEventos(listaBanners);
        }
      } catch (err) {
        console.warn('Erro ao carregar banners:', err);
      }
    }
    carregarBanners();
    return () => { isMounted = false; };
  }, []);

  // 1. Processamento Geral de Pessoas Ativas
  const pessoasAtivas = useMemo(() => pessoas.filter(p => p.status !== 'inativo'), [pessoas]);
  const totalPessoasAtivas = pessoasAtivas.length;
  const totalCelulas = useMemo(() => celulas.length, [celulas]);

  // Avisos automáticos para aniversariantes do dia (prioridade no início do carrossel)
  const bannersAniversariantes = useMemo(() => {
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
            ? `Clique neste aviso para enviar uma mensagem de felicitações no WhatsApp de ${pessoa.nome.split(' ')[0]}.`
            : `Clique neste aviso para abrir o WhatsApp e enviar os parabéns para ${pessoa.nome.split(' ')[0]}.`,
          tipo: pessoa.celulas?.nome ? `Célula ${pessoa.celulas.nome}` : 'Aniversariante do Dia',
          badge: 'Aniversariante do Dia',
          whatsappUrl: url,
          temTelefone
        };
      });
  }, [pessoasAtivas]);

  const bannersExibidos = useMemo(() => {
    return [...bannersAniversariantes, ...bannersEventos];
  }, [bannersAniversariantes, bannersEventos]);

  useEffect(() => {
    if (bannerIndex >= bannersExibidos.length && bannersExibidos.length > 0) {
      setBannerIndex(0);
    }
  }, [bannerIndex, bannersExibidos.length]);

  // Rotação automática dos Banners (a cada 5s com transição deslizar da direita para a esquerda)
  useEffect(() => {
    if (bannersExibidos.length <= 1 || isBannerHovered) return;
    const timer = setInterval(() => {
      setBannerIndex(prev => (prev + 1) % bannersExibidos.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [bannersExibidos.length, isBannerHovered]);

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
      .reduce((acc, r) => acc + Number(r.oferta || r.valor_oferta || 0), 0);
  }, [relatoriosCelula]);

  // 6. Dados do Usuário Logado
  const nomeUsuario = useMemo(() => {
    return membroLogado?.nome || usuarioLogado?.nome || usuarioLogado?.email?.split('@')[0] || 'Usuário';
  }, [membroLogado, usuarioLogado]);

  const cargoUsuario = useMemo(() => {
    return membroLogado?.tipo_membro || 'Membro';
  }, [membroLogado]);

  // 7. Dados Demográficos e Células
  const zonasDados = useMemo(() => agrupamentoPor(pessoasAtivas, (p) => nomeZona(zonas, p.zona_id)), [pessoasAtivas, zonas]);
  const faixasDados = useMemo(() => agrupamentoPor(pessoasAtivas, (p) => faixasEtarias.find((f) => f.id === faixaDaIdade(p.data_nascimento))?.curto || 'Não informada'), [pessoasAtivas]);
  const faixasCelulas = useMemo(() => agrupamentoPor(celulas, (c) => c.faixa_etaria || 'Não informada'), [celulas]);
  const celulasPorZonaDados = useMemo(() => agrupamentoPor(celulas, (c) => nomeZona(zonas, c.zona_id)), [celulas, zonas]);
  const membrosCelulaDados = useMemo(() => {
    const emCelula = pessoasAtivas.filter(p => !!p.celula_id).length;
    const semCelula = pessoasAtivas.filter(p => !p.celula_id).length;
    return {
      'Em Célula': emCelula,
      'Sem Célula': semCelula
    };
  }, [pessoasAtivas]);

  const estadosCivisDados = useMemo(() => agrupamentoPor(pessoasAtivas, (p) => p.estado_civil || 'Não informado'), [pessoasAtivas]);
  const cargosDados = useMemo(() => agrupamentoPor(pessoasAtivas, (p) => p.cargo || 'Membro'), [pessoasAtivas]);
  const atuacoesDados = useMemo(() => {
    const contagem = {};
    pessoasAtivas.forEach(p => {
      const at = p.atuacao ? p.atuacao.split(',').map(s => s.trim()).filter(Boolean) : ['Geral'];
      at.forEach(campo => {
        contagem[campo] = (contagem[campo] || 0) + 1;
      });
    });
    return contagem;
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

  const novosConvertidosTrend = useMemo(() => {
    const dados = agrupamentoPor(pessoas.filter(p => p.data_conversao), (p) => {
      const data = new Date(`${p.data_conversao}T00:00:00`);
      return periodoConvertidos === 'mes' ? meses[data.getMonth()] : String(data.getFullYear());
    });
    if (periodoConvertidos === 'mes') {
      return Object.fromEntries(meses.filter(m => dados[m]).map(m => [m, dados[m]]));
    }
    return dados;
  }, [pessoas, periodoConvertidos]);

  const aniversariosDados = useMemo(() => {
    const dados = agrupamentoPor(pessoas.filter(p => p.data_nascimento), (p) => {
      const data = new Date(`${p.data_nascimento}T00:00:00`);
      return meses[data.getMonth()];
    });
    return Object.fromEntries(meses.filter(m => dados[m]).map(m => [m, dados[m]]));
  }, [pessoas]);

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

  // 8. Consulta de Finanças (Efetuada apenas se necessário / Aba ativa)
  const fetchFinanceData = useCallback(async () => {
    setFinanceLoading(true);
    try {
      const { data, error } = await supabase
        .from('transacoes_financeiras')
        .select('*');

      if (error) {
        setHasFinanceAccess(false);
        console.warn('Permissão de acesso financeiro negada ou tabela indisponível:', error);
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

  const [carteirinhaAberta, setCarteirinhaAberta] = useState(false);
  const membroCompletoLogado = useMemo(
    () => pessoas.find((p) => String(p.id) === String(membroLogado?.id)) || membroLogado || null,
    [pessoas, membroLogado]
  );

  return (
    <div className={`space-y-6 relative ${abaAtiva === 'visao_geral' ? 'lg:pr-[272px] xl:pr-[328px]' : ''}`}>

      {/* 1. CABEÇALHO DE BOAS-VINDAS PREMIUM */}
      <div className="relative md:-mt-2 overflow-hidden rounded-b-3xl rounded-t-none bg-linear-to-r from-[#202046] via-[#2a2a6b] to-[#3b3b8c] dark:from-[#0f2454] dark:via-[#1d4ed8] dark:to-[#0284c7] dark:border dark:border-t-0 dark:border-blue-400/30 p-6 sm:p-8 text-white shadow-xl dark:shadow-[0_12px_32px_-8px_rgba(37,99,235,0.45)] animate-in fade-in duration-500">
        <div className="absolute right-0 top-0 -mr-16 -mt-16 h-56 w-56 rounded-full bg-white/5 dark:bg-cyan-300/20 blur-3xl pointer-events-none"></div>
        <div className="absolute left-1/3 bottom-0 -ml-16 -mb-16 h-44 w-44 rounded-full bg-blue-500/10 dark:bg-blue-300/20 blur-2xl pointer-events-none"></div>

        <div className="relative flex flex-col sm:flex-row items-center sm:justify-between gap-6">
          <div className="flex items-center gap-4 text-center sm:text-left flex-col sm:flex-row">
            {membroLogado?.foto_url ? (
              <img
                src={membroLogado.foto_url}
                alt={nomeUsuario}
                className="w-16 h-16 rounded-2xl object-cover ring-4 ring-white/10 dark:ring-cyan-300/40 shadow-lg"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-white/10 dark:bg-white/15 flex items-center justify-center text-2xl font-bold ring-4 ring-white/10 dark:ring-cyan-300/40 shadow-lg text-blue-200 dark:text-white">
                {nomeUsuario.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Olá, {nomeUsuario}! 👋
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 dark:text-blue-100/90 font-medium mt-1 uppercase tracking-wider">
                Perfil: <span className="text-blue-300 dark:text-cyan-200 font-bold">{cargoUsuario}</span> • MIB Church Dashboard
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2.5 shrink-0">
            {membroCompletoLogado && (
              <button
                type="button"
                onClick={() => setCarteirinhaAberta(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 dark:bg-white/15 dark:hover:bg-white/25 backdrop-blur-md border border-white/25 text-white text-xs font-extrabold shadow-sm transition active:scale-95 cursor-pointer"
                title="Abrir minha carteirinha de membro"
              >
                <CreditCard size={16} />
                <span>Minha Carteirinha</span>
              </button>
            )}
            <div className="bg-white/10 dark:bg-slate-950/35 backdrop-blur-md rounded-2xl px-4 py-2.5 text-center sm:text-right border border-white/10 dark:border-white/20 shadow-sm shrink-0">
              <span className="block text-[10px] font-bold text-slate-300 dark:text-cyan-200 uppercase tracking-widest">Data de Hoje</span>
              <span className="text-sm font-extrabold text-blue-100 dark:text-white">
                {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {carteirinhaAberta && membroCompletoLogado && (
        <CarteirinhaMembroModal
          pessoa={membroCompletoLogado}
          onFechar={() => setCarteirinhaAberta(false)}
        />
      )}

      {/* 2. BANNERS DE EVENTOS E AVISOS (CARROSSEL COM TRANSIÇÃO DESLIZAR DA DIREITA PARA A ESQUERDA) */}
      {bannersExibidos.length > 0 && (
        <div
          className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md group"
          onMouseEnter={() => setIsBannerHovered(true)}
          onMouseLeave={() => setIsBannerHovered(false)}
        >
          {/* Trilha do Carrossel (Horizontal flex layout: transform translateX move os elementos deslizando da direita para a esquerda) */}
          <div
            className="flex transition-transform duration-500 ease-in-out w-full"
            style={{ transform: `translateX(-${bannerIndex * 100}%)` }}
          >
            {bannersExibidos.map((item, idx) => (
              item.isAniversario ? (
                <div
                  key={item.id || idx}
                  role="button"
                  tabIndex={0}
                  onClick={() => window.open(item.whatsappUrl, '_blank', 'noopener,noreferrer')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      window.open(item.whatsappUrl, '_blank', 'noopener,noreferrer');
                    }
                  }}
                  title="Clique para enviar felicitações no WhatsApp"
                  className="w-full shrink-0 min-w-full relative h-48 sm:h-56 md:h-64 overflow-hidden bg-gradient-to-r from-[#1e3a8a] via-indigo-700 to-purple-800 dark:from-[#0f172a] dark:via-[#1e3a8a] dark:to-indigo-950 cursor-pointer select-none"
                >
                  <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-amber-400/20 blur-3xl pointer-events-none" />
                  <div className="absolute left-1/3 -bottom-16 w-52 h-52 rounded-full bg-emerald-400/15 blur-3xl pointer-events-none" />
                  <div className="relative h-full flex items-center justify-between gap-4 sm:gap-6 px-6 sm:px-10 py-5 text-white">
                    <div className="flex items-center gap-4 sm:gap-6 min-w-0">
                      <div className="relative shrink-0">
                        <Avatar pessoa={item.pessoa} tamanho="w-16 h-16 sm:w-24 sm:h-24 ring-4 ring-amber-300/60 shadow-xl" />
                        <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-md border-2 border-indigo-900">
                          <Cake size={15} />
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          <span className="inline-flex items-center gap-1.5 bg-amber-400 text-slate-950 text-[10px] font-black uppercase px-3 py-1 rounded-full tracking-wider shadow-sm">
                            <Cake size={12} />
                            {item.badge}
                          </span>
                          <span className="text-[10px] font-bold text-blue-100 uppercase tracking-widest bg-white/15 backdrop-blur-md px-2.5 py-0.5 rounded-full">
                            {item.tipo}
                          </span>
                        </div>
                        <h3 className="text-lg sm:text-2xl font-black tracking-tight leading-tight line-clamp-1">
                          {item.titulo}
                        </h3>
                        <p className="text-xs sm:text-sm text-blue-100/90 mt-1 font-medium line-clamp-2 max-w-xl">
                          {item.subtitulo}
                        </p>
                        <div className="mt-3">
                          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-xs shadow-md transition-all">
                            <MessageCircle size={15} />
                            <span>Enviar Parabéns no WhatsApp</span>
                            <ChevronRight size={14} />
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  key={item.id || idx}
                  className="w-full shrink-0 min-w-full relative h-48 sm:h-56 md:h-64 overflow-hidden"
                >
                  <img
                    src={item.imagem_url}
                    alt={item.titulo}
                    className="w-full h-full object-cover"
                  />
                  {/* Overlay gradiente escuro */}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/40 to-transparent flex flex-col justify-end p-5 sm:p-7 text-white">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="bg-blue-600/90 backdrop-blur-md text-white text-[10px] font-black uppercase px-3 py-1 rounded-full tracking-wider shadow-sm">
                        {item.badge || item.tipo || 'Evento'}
                      </span>
                      <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest bg-white/10 backdrop-blur-md px-2.5 py-0.5 rounded-full">
                        {item.tipo}
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-2xl font-black tracking-tight leading-tight line-clamp-1">
                      {item.titulo}
                    </h3>
                    {item.subtitulo && (
                      <p className="text-xs sm:text-sm text-slate-200 mt-1 font-medium line-clamp-2 max-w-2xl">
                        {item.subtitulo}
                      </p>
                    )}
                    {item.link && (
                      <div className="mt-3">
                        <button
                          onClick={() => {
                            if (item.link.startsWith('http')) {
                              window.open(item.link, '_blank');
                            } else if (item.isEvento) {
                              onNavigate('agenda', 'eventos');
                            }
                          }}
                          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-white text-slate-900 font-bold text-xs hover:bg-blue-50 transition-all shadow-sm active:scale-95 cursor-pointer"
                        >
                          <span>Saiba mais</span>
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )
            ))}
          </div>

          {/* Setas de Navegação Manual */}
          {bannersExibidos.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setBannerIndex(prev => (prev === 0 ? bannersExibidos.length - 1 : prev - 1));
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-900/40 hover:bg-slate-900/80 backdrop-blur-md text-white border border-white/20 flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 z-10 cursor-pointer active:scale-90"
                aria-label="Banner anterior"
              >
                <ChevronLeft size={20} strokeWidth={2.5} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setBannerIndex(prev => (prev + 1) % bannersExibidos.length);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-900/40 hover:bg-slate-900/80 backdrop-blur-md text-white border border-white/20 flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 z-10 cursor-pointer active:scale-90"
                aria-label="Próximo banner"
              >
                <ChevronRight size={20} strokeWidth={2.5} />
              </button>

              {/* Bolinhas Indicadoras (Dots Pagination) */}
              <div className="absolute bottom-3 right-5 flex items-center gap-1.5 z-10 bg-slate-950/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10">
                {bannersExibidos.map((_, i) => (
                  <button
                    key={i}
                    onClick={(e) => {
                      e.stopPropagation();
                      setBannerIndex(i);
                    }}
                    className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${i === bannerIndex ? 'w-6 bg-white' : 'w-2 bg-white/40 hover:bg-white/70'
                      }`}
                    aria-label={`Ir para banner ${i + 1}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. MENU DE ABAS PREMIUM (TABS NAVIGATION) */}
      <div className="flex bg-white/70 dark:bg-slate-900/80 backdrop-blur-md p-1.5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-800 overflow-x-auto scrollbar-hide gap-1.5">
        {[
          { id: 'visao_geral', label: 'Visão Geral', icon: <Users size={16} /> },
          { id: 'celulas', label: 'Células & Engajamento', icon: <Home size={16} /> },
          { id: 'demografia', label: 'Crescimento & Demografia', icon: <Activity size={16} /> },
          { id: 'financas', label: 'Painel Financeiro', icon: <Coins size={16} /> }
        ].filter(tab => tab.id !== 'financas' || podeVerFinanceiro).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setAbaAtiva(tab.id)}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-wider transition-all duration-300 whitespace-nowrap cursor-pointer ${abaAtiva === tab.id
              ? 'bg-[#1e3a8a] text-white shadow-md shadow-blue-900/10 dark:bg-blue-600 dark:shadow-blue-900/30'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/50 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/80'
              }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* 3. AÇÕES RÁPIDAS (LAUNCHPAD) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-3 px-1">
          <Zap size={16} className="text-amber-500" />
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">Ações e Atalhos Rápidos</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Cadastrar Membro', action: () => onNavigate('pessoas', 'todos'), color: 'hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700', icon: <Plus size={16} className="text-blue-500" /> },
            { label: 'Lançar Reunião', action: () => onNavigate('celulas', 'reunioes'), color: 'hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700', icon: <Plus size={16} className="text-emerald-500" /> },
            { label: 'Nova Transação', action: () => onNavigate('financeiro', 'transacoes'), color: 'hover:bg-purple-50 hover:border-purple-200 hover:text-purple-700', icon: <Plus size={16} className="text-purple-500" /> },
            { label: 'Escalas de Culto', action: () => onNavigate('gestao', 'escalas'), color: 'hover:bg-amber-50 hover:border-amber-200 hover:text-amber-700', icon: <Calendar size={16} className="text-amber-500" /> }
          ].filter(item => item.label !== 'Nova Transação' || podeVerFinanceiro).map((item, idx) => (
            <button
              key={idx}
              onClick={item.action}
              className={`flex items-center justify-between px-3 py-2.5 sm:px-3.5 sm:py-3 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-800/70 text-left text-xs font-bold text-slate-600 dark:text-slate-300 shadow-2xs hover:shadow-sm cursor-pointer transition-all duration-200 active:scale-95 ${item.color}`}
            >
              <span className="truncate leading-tight">{item.label}</span>
              <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-2xs shrink-0 ml-1.5">
                {item.icon}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 4. CONTEÚDO DAS ABAS */}

      {carregando ? (
        <div className="py-20 text-center animate-pulse text-slate-400 font-medium italic">
          Sincronizando estatísticas da igreja...
        </div>
      ) : (
        <div className="animate-in fade-in duration-300">

          {/* ── ABA 1: VISÃO GERAL ── */}
          {abaAtiva === 'visao_geral' && (
            <div className="space-y-6">
              {/* StatCards para Desktop */}
              <div className="hidden sm:grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  label="Total de Pessoas"
                  valor={totalPessoasAtivas}
                  detalhe="Membros Ativos (clique para ver)"
                  onClick={() => handleNavegarPessoas({})}
                  icone={<div className="p-2 rounded-xl bg-blue-50 border border-blue-100 dark:bg-blue-950/60 dark:border-blue-800/60"><Users className="w-6 h-6 text-blue-600 dark:text-blue-400" /></div>}
                />
                <StatCard
                  label="Células"
                  valor={totalCelulas}
                  detalhe="Ativas (clique para ver)"
                  onClick={() => onNavigate('celulas', 'todas')}
                  icone={<div className="p-2 rounded-xl bg-emerald-50 border border-emerald-100 dark:bg-emerald-950/60 dark:border-emerald-800/60"><Home className="w-6 h-6 text-emerald-600 dark:text-emerald-400" /></div>}
                />
                <StatCard
                  label="Novos Convertidos"
                  valor={novosConvertidosMes}
                  detalhe="Este Mês (clique para ver)"
                  onClick={() => {
                    const mesAtual = meses[new Date().getMonth()];
                    handleNavegarPessoas({ mesConversao: mesAtual, novoConvertido: true });
                  }}
                  icone={<div className="p-2 rounded-xl bg-purple-50 border border-purple-100 dark:bg-purple-950/60 dark:border-purple-800/60"><Sparkles className="w-6 h-6 text-purple-600 dark:text-purple-400" /></div>}
                />
                <StatCard
                  label="Taxa de Batismo"
                  valor={`${taxaBatismo}%`}
                  detalhe={`${totalBatizados} batizados (clique para ver)`}
                  onClick={() => handleNavegarPessoas({ batizado: 'sim', relatorioCampo: 'Batismo', relatorioValor: 'Batizado' })}
                  icone={<div className="p-2 rounded-xl bg-amber-50 border border-amber-100 dark:bg-amber-950/60 dark:border-amber-800/60"><Award className="w-6 h-6 text-amber-600 dark:text-amber-400" /></div>}
                />
              </div>

              {/* StatCards para Mobile com Cores Sólidas */}
              <div className="sm:hidden grid grid-cols-1 gap-4">
                <CardMobileIndicador
                  label="Total de Pessoas"
                  valor={totalPessoasAtivas}
                  detalhe="Membros Ativos (clique para ver)"
                  icon={Users}
                  colorBg="bg-blue-600"
                  onClick={() => handleNavegarPessoas({})}
                />
                <CardMobileIndicador
                  label="Células"
                  valor={totalCelulas}
                  detalhe="Ativas (clique para ver)"
                  icon={Home}
                  colorBg="bg-emerald-600"
                  onClick={() => onNavigate('celulas', 'todas')}
                />
                <CardMobileIndicador
                  label="Novos Convertidos"
                  valor={novosConvertidosMes}
                  detalhe="Este Mês (clique para ver)"
                  icon={Sparkles}
                  colorBg="bg-purple-600"
                  onClick={() => {
                    const mesAtual = meses[new Date().getMonth()];
                    handleNavegarPessoas({ mesConversao: mesAtual, novoConvertido: true });
                  }}
                />
                <CardMobileIndicador
                  label="Taxa de Batismo"
                  valor={`${taxaBatismo}%`}
                  detalhe={`${totalBatizados} batizados (clique para ver)`}
                  icon={Award}
                  colorBg="bg-amber-500"
                  onClick={() => handleNavegarPessoas({ batizado: 'sim', relatorioCampo: 'Batismo', relatorioValor: 'Batizado' })}
                />
              </div>

              {/* Gráficos da Visão Geral */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <CombinationCard
                  titulo="Novos convertidos"
                  dados={novosConvertidosTrend}
                  periodo={periodoConvertidos}
                  setPeriodo={setPeriodoConvertidos}
                  onBarClick={(entry) => {
                    if (!entry || !entry.name) return;
                    if (periodoConvertidos === 'ano') {
                      handleNavegarPessoas({
                        anoConversao: entry.name,
                        relatorioCampo: 'Data de conversao',
                        relatorioValor: entry.name
                      });
                    } else {
                      handleNavegarPessoas({
                        mesConversao: entry.name,
                        novoConvertido: true
                      });
                    }
                  }}
                />
                <ColumnChart
                  titulo="Aniversariantes por mês"
                  dados={aniversariosDados}
                  hideLegend={true}
                  onBarClick={(entry) => {
                    if (!entry || !entry.name) return;
                    handleNavegarPessoas({
                      mesAniversario: entry.name,
                      relatorioCampo: 'Aniversarios',
                      relatorioValor: entry.name
                    });
                  }}
                />
              </div>

              {/* Coluna da Direita: Sidebar Fixa no Desktop */}
              <aside
                className="w-full lg:w-[276px] xl:w-[324px] shrink-0 space-y-6 lg:fixed lg:right-1 xl:right-5 lg:top-16 lg:bottom-6 lg:overflow-y-auto z-20 transition-all duration-300 scrollbar-hide [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
                aria-label="Painéis laterais de aprovações e aniversariantes"
              >
                <PainelAprovacoes pessoas={pessoas} onVerDetalhes={onVerMembro} onAprovado={() => { }} />

                {/* Aniversariantes do Mês Estilizado */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <Smile className="text-amber-500" size={18} />
                      <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Aniversariantes do Mês</h4>
                    </div>
                    <span className="text-[10px] font-black uppercase bg-amber-50 dark:bg-amber-950/60 border border-amber-100 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full">
                      {aniversariantesMes.length} Membros
                    </span>
                  </div>

                  {aniversariantesMes.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 italic py-4">Sem aniversariantes no mês atual.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {aniversariantesMes.map((pessoa) => (
                        <div
                          key={pessoa.id}
                          onClick={() => onVerMembro(pessoa.id)}
                          className="flex items-center justify-between p-2.5 rounded-xl border border-transparent hover:border-slate-100 dark:hover:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-all duration-200"
                        >
                          <div className="flex items-center gap-3">
                            <Avatar pessoa={pessoa} tamanho="w-9 h-9" />
                            <div>
                              <p className="font-bold text-slate-800 dark:text-slate-200 text-xs truncate max-w-[140px]">{pessoa.nome}</p>
                              <p className="text-[10px] text-slate-400 font-semibold uppercase mt-0.5">
                                {pessoa.celulas?.nome || 'Sem Célula'}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-lg">
                            <span className="text-[11px] font-black text-slate-600 dark:text-slate-300">
                              {new Date(`${pessoa.data_nascimento}T00:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </aside>
            </div>
          )}

          {/* ── ABA 2: CÉLULAS & ENGAJAMENTO ── */}
          {abaAtiva === 'celulas' && (
            <div className="space-y-6">
              {/* StatCards de Células */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  label="Total de Células"
                  valor={totalCelulas}
                  detalhe="Grupos Ativos (clique para ver)"
                  onClick={() => onNavigate('celulas', 'todas')}
                  icone={<div className="p-2 rounded-xl bg-blue-50 border border-blue-100 dark:bg-blue-950/60 dark:border-blue-800/60"><Home className="w-6 h-6 text-blue-600 dark:text-blue-400" /></div>}
                />
                <StatCard
                  label="Reuniões Realizadas"
                  valor={totalReunioes}
                  detalhe="Relatórios Entregues (clique)"
                  onClick={() => onNavigate('celulas', 'reunioes')}
                  icone={<div className="p-2 rounded-xl bg-purple-50 border border-purple-100 dark:bg-purple-950/60 dark:border-purple-800/60"><BookOpen className="w-6 h-6 text-purple-600 dark:text-purple-400" /></div>}
                />
                <StatCard
                  label="Membros em Célula"
                  valor={membrosCelulaDados['Em Célula'] || 0}
                  detalhe="Integrados (clique para ver)"
                  onClick={() => handleNavegarPessoas({ temCelula: 'sim' })}
                  icone={<div className="p-2 rounded-xl bg-pink-50 border border-pink-100 dark:bg-pink-950/60 dark:border-pink-800/60"><Users className="w-6 h-6 text-pink-600 dark:text-pink-400" /></div>}
                />
                <StatCard
                  label="Ofertas Coletadas (Mês)"
                  valor={formatarBRL(ofertasCelulasMes)}
                  detalhe="Soma de Células (clique)"
                  onClick={() => onNavigate('financeiro', 'dashboard')}
                  icone={<div className="p-2 rounded-xl bg-emerald-50 border border-emerald-100 dark:bg-emerald-950/60 dark:border-emerald-800/60"><Coins className="w-6 h-6 text-emerald-600 dark:text-emerald-400" /></div>}
                />
              </div>

              {/* Layout da Aba Células: Gráficos de Distribuição Interativos */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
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
              </div>

              {/* Relatório Recente de Reuniões */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Relatório Recente de Reuniões</h4>
                    <p className="text-[11px] text-slate-400 mt-0.5 font-medium">Histórico recente de atividades de células (clique na célula para filtrar membros)</p>
                  </div>
                </div>

                {relatoriosCelula.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 italic py-10">Nenhuma reunião registrada recentemente.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                          <th className="py-2.5 px-3">Célula</th>
                          <th className="py-2.5 px-3 text-center">Participantes</th>
                          <th className="py-2.5 px-3 text-center">Visitantes</th>
                          <th className="py-2.5 px-3 text-right">Data</th>
                          <th className="py-2.5 px-3 text-right">Membros</th>
                        </tr>
                      </thead>
                      <tbody>
                        {relatoriosCelula.slice(0, 6).map((relatorio) => {
                          const isUsuarioPastor = ['pastor', 'admin'].includes(membroLogado?.permissao);
                          const isNovo = isUsuarioPastor && !reunioesVistas.includes(String(relatorio.id));

                          return (
                            <tr
                              key={relatorio.id}
                              className={`border-b border-slate-50 dark:border-slate-800/50 last:border-0 transition-colors ${isNovo
                                ? 'bg-blue-50/30 dark:bg-blue-950/25 hover:bg-blue-50/50 dark:hover:bg-blue-950/45'
                                : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/50'
                                }`}
                            >
                              <td
                                onClick={() => handleNavegarPessoas({ celula: relatorio.celula_id, celulaNome: relatorio.celulas?.nome })}
                                className="py-3 px-3 font-bold text-slate-800 dark:text-slate-200 cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-2"
                                title="Clique para filtrar pessoas desta célula"
                              >
                                {isNovo && (
                                  <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse shrink-0" title="Não visualizado" />
                                )}
                                <span>{relatorio.celulas?.nome || 'Célula'}</span>
                              </td>
                              <td className="py-3 px-3 text-center shrink-0">
                                <span className="inline-block px-3 py-1 rounded-lg font-black text-xs bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/60 text-blue-700 dark:text-blue-400">
                                  {relatorio.presencas_relatorio?.[0]?.count || 0}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-center shrink-0">
                                <span className="inline-block px-3 py-1 rounded-lg font-black text-xs bg-purple-50 dark:bg-purple-950/60 border border-purple-100 dark:border-purple-800/60 text-purple-700 dark:text-purple-400">
                                  {Number(relatorio.visitantes_presentes || 0)}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right text-slate-500 font-medium">
                                {relatorio.data_reuniao ? new Date(`${relatorio.data_reuniao}T00:00:00`).toLocaleDateString('pt-BR') : 'Sem data'}
                              </td>
                              <td className="py-3 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleNavegarPessoas({ celula: relatorio.celula_id, celulaNome: relatorio.celulas?.nome })}
                                  className="text-[10px] font-bold text-blue-600 hover:text-blue-800 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 px-2 py-1 rounded-lg cursor-pointer"
                                  title="Filtrar pessoas desta célula"
                                >
                                  Ver pessoas
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── ABA 3: CRESCIMENTO & DEMOGRAFIA ── */}
          {abaAtiva === 'demografia' && (
            <div className="space-y-6">

              {/* Gráficos Principais: Linha 1 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

                {/* 1. Zona de Moradia */}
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

                {/* 2. Faixa Etária dos Membros */}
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

                {/* 3. Proporção de Gênero Premium & Progresso de Batismo */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between min-h-[420px]">
                  <div>
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                      <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Perfil Demográfico</h4>
                      <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/60 px-2 py-0.5 rounded-lg flex items-center gap-1">
                        <span>🔍</span> Filtrar pessoas
                      </span>
                    </div>

                    {/* Gênero */}
                    <div className="mt-5 space-y-4">
                      <div className="flex justify-between items-center text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <span>Homens vs Mulheres</span>
                        <span className="text-[10px] text-slate-400 font-normal lowercase">(clique para filtrar)</span>
                      </div>
                      <div className="flex h-5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
                        <div
                          onClick={() => handleNavegarPessoas({ genero: 'Masculino', relatorioCampo: 'Sexo', relatorioValor: 'Masculino' })}
                          className="rounded-full bg-linear-to-r from-blue-400 to-blue-600 cursor-pointer hover:opacity-90 transition-all duration-300"
                          style={{ width: `${generoStats.pctHomens}%` }}
                          title="Filtrar Homens"
                        />
                        <div
                          onClick={() => handleNavegarPessoas({ genero: 'Feminino', relatorioCampo: 'Sexo', relatorioValor: 'Feminino' })}
                          className="rounded-full bg-linear-to-r from-rose-400 to-rose-600 cursor-pointer hover:opacity-90 transition-all duration-300 ml-1"
                          style={{ width: `${generoStats.pctMulheres}%` }}
                          title="Filtrar Mulheres"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4 text-center">
                        <div
                          onClick={() => handleNavegarPessoas({ genero: 'Masculino', relatorioCampo: 'Sexo', relatorioValor: 'Masculino' })}
                          className="p-3 bg-blue-50/50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-800/50 hover:border-blue-300 dark:hover:border-blue-600 rounded-2xl cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-all group"
                          title="Clique para ver os membros masculinos"
                        >
                          <span className="block text-2xl font-black text-blue-700 dark:text-blue-400 group-hover:scale-105 transition-transform">{generoStats.homens}</span>
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mt-1">Homens ({generoStats.pctHomens}%)</span>
                        </div>
                        <div
                          onClick={() => handleNavegarPessoas({ genero: 'Feminino', relatorioCampo: 'Sexo', relatorioValor: 'Feminino' })}
                          className="p-3 bg-rose-50/50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-800/50 hover:border-rose-300 dark:hover:border-rose-600 rounded-2xl cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-all group"
                          title="Clique para ver os membros femininos"
                        >
                          <span className="block text-2xl font-black text-rose-700 dark:text-rose-400 group-hover:scale-105 transition-transform">{generoStats.mulheres}</span>
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mt-1">Mulheres ({generoStats.pctMulheres}%)</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Batismo de águas progresso */}
                  <div
                    onClick={() => handleNavegarPessoas({ batizado: 'sim', relatorioCampo: 'Batismo', relatorioValor: 'Batizado' })}
                    className="border-t border-slate-100 dark:border-slate-800 pt-5 mt-5 p-3 rounded-2xl hover:bg-amber-50/50 dark:hover:bg-amber-950/20 border border-transparent hover:border-amber-200 dark:hover:border-amber-800/60 cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-all"
                    title="Clique para ver os membros batizados nas águas"
                  >
                    <div className="flex justify-between items-center text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                      <span className="flex items-center gap-1.5">
                        Membros Batizados nas Águas
                        <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 px-1.5 py-0.5 rounded-md">
                          Filtrar
                        </span>
                      </span>
                      <span className="text-amber-600 dark:text-amber-400 font-extrabold">{taxaBatismo}%</span>
                    </div>
                    <div className="relative w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden border border-slate-200 dark:border-slate-700">
                      <div
                        className="absolute top-0 left-0 h-full bg-linear-to-r from-amber-400 to-amber-600 rounded-full transition-all duration-500"
                        style={{ width: `${taxaBatismo}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 font-medium">
                      Atualmente, {totalBatizados} de {totalPessoasAtivas} membros ativos já passaram pelo batismo nas águas.
                    </p>
                  </div>
                </div>
              </div>

              {/* Gráficos Demográficos: Linha 2 (Estado Civil, Cargos, Ministérios) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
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

            </div>
          )}

          {/* ── ABA 4: PAINEL FINANCEIRO ── */}
          {abaAtiva === 'financas' && (
            <div className="space-y-6">
              {!hasFinanceAccess ? (
                /* LOCK SCREEN */
                <div className="flex flex-col items-center justify-center py-20 px-6 bg-white border border-slate-200 rounded-3xl text-center shadow-sm">
                  <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 mb-4 animate-bounce">
                    <ShieldAlert size={28} />
                  </div>
                  <h3 className="font-extrabold text-slate-800 text-lg uppercase tracking-tight">Acesso Restrito ao Painel Financeiro</h3>
                  <p className="text-xs text-slate-500 mt-2 max-w-sm leading-relaxed">
                    Você não tem as permissões administrativas necessárias na tabela de transações para carregar as estatísticas financeiras do dashboard.
                  </p>
                </div>
              ) : financeLoading ? (
                /* LOAD SPINNER */
                <div className="py-20 text-center animate-pulse text-slate-400 font-medium italic">
                  Carregando dados do caixa...
                </div>
              ) : financeData ? (
                /* DADOS FINANCEIROS */
                <div className="space-y-6 border-slate-100">
                  {/* Stats Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard
                      label="Receitas (Mês)"
                      valor={formatarBRL(financeData.receitasMes)}
                      detalhe="Entradas (clique para ver)"
                      onClick={() => onNavigate('financeiro', 'transacoes')}
                      icone={<div className="p-2 rounded-xl bg-blue-50 border border-blue-100 dark:bg-blue-950/60 dark:border-blue-800/60"><TrendingUp className="w-6 h-6 text-blue-600 dark:text-blue-400" /></div>}
                      className="flex-col"
                    />
                    <StatCard
                      label="Despesas (Mês)"
                      valor={formatarBRL(financeData.despesasMes)}
                      detalhe="Saídas (clique para ver)"
                      onClick={() => onNavigate('financeiro', 'transacoes')}
                      icone={<div className="p-2 rounded-xl bg-rose-50 border border-rose-100 dark:bg-rose-950/60 dark:border-rose-800/60"><TrendingDown className="w-6 h-6 text-rose-600 dark:text-rose-400" /></div>}
                      className="flex-col"
                    />
                    <StatCard
                      label="Resultado do Mês"
                      valor={formatarBRL(financeData.saldoMes)}
                      detalhe="Balanço mensal (clique)"
                      onClick={() => onNavigate('financeiro', 'dashboard')}
                      icone={<div className={`p-2 rounded-xl border ${financeData.saldoMes >= 0 ? 'bg-emerald-50 border-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-emerald-400' : 'bg-rose-50 border-rose-100 text-rose-600 dark:bg-rose-950/60 dark:border-rose-800/60 dark:text-rose-400'}`}>
                        {financeData.saldoMes >= 0 ? <TrendingUp className="w-6 h-6" /> : <TrendingDown className="w-6 h-6" />}
                      </div>}
                      className={`flex-col ${financeData.saldoMes >= 0 ? 'border-emerald-500/20' : 'border-rose-500/20'} animate-in fade-in duration-200`}
                    />
                    <StatCard
                      label="Saldo Geral Caixa"
                      valor={formatarBRL(financeData.saldoTotal)}
                      detalhe="Disponível em Contas (clique)"
                      onClick={() => onNavigate('financeiro', 'dashboard')}
                      icone={<div className="p-2 rounded-xl bg-amber-50 border border-amber-100 dark:bg-amber-950/60 dark:border-amber-800/60"><Coins className="w-6 h-6 text-amber-600 dark:text-amber-400" /></div>}
                      className="flex-col"
                    />
                  </div>

                  {/* Fluxo e Recentes */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                    {/* Gráfico do Fluxo */}
                    <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between">
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 mb-4">
                        <div>
                          <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Fluxo de Caixa Mensal</h4>
                          <p className="text-[11px] text-slate-400 mt-0.5 font-medium">Entradas e saídas pagas nos últimos 6 meses (clique para ver transações)</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('financeiro', 'transacoes')}
                          className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/60 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-all"
                        >
                          <span>🔍</span> Ver transações
                        </button>
                      </div>

                      <div className="w-full h-80 min-w-0">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                          <ComposedChart
                            data={financeData.graficoData}
                            style={{ outline: 'none', cursor: 'pointer' }}
                            onClick={() => onNavigate('financeiro', 'transacoes')}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                            <Tooltip
                              contentStyle={{
                                background: 'rgba(255, 255, 255, 0.95)',
                                border: '1px solid #e2e8f0',
                                borderRadius: '12px',
                                boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.05)',
                                fontSize: '11px',
                                fontFamily: "'Roboto', sans-serif"
                              }}
                            />
                            <Legend wrapperStyle={{ fontSize: 10, pt: 10 }} />
                            <Bar
                              dataKey="Receitas"
                              fill="#3b82f6"
                              radius={[4, 4, 0, 0]}
                              barSize={20}
                              cursor="pointer"
                              onClick={() => onNavigate('financeiro', 'transacoes')}
                            />
                            <Bar
                              dataKey="Despesas"
                              fill="#f43f5e"
                              radius={[4, 4, 0, 0]}
                              barSize={20}
                              cursor="pointer"
                              onClick={() => onNavigate('financeiro', 'transacoes')}
                            />
                            <Line
                              type="monotone"
                              dataKey="Saldo"
                              stroke="#eab308"
                              strokeWidth={3}
                              dot={{ r: 3, fill: '#eab308' }}
                            />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Últimos Lançamentos */}
                    <div className="lg:col-span-1 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4 lg:sticky lg:top-20 lg:self-start">
                      <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                        <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Últimos Lançamentos Pagos</h4>
                        <p className="text-[11px] text-slate-400 mt-0.5 font-medium">Transações liquidadas (toque para abrir)</p>
                      </div>

                      {financeData.transacoesRecentes.length === 0 ? (
                        <p className="text-center text-xs text-slate-400 italic py-10">Nenhuma transação liquidada encontrada.</p>
                      ) : (
                        <div className="space-y-3">
                          {financeData.transacoesRecentes.map((t) => (
                            <div
                              key={t.id}
                              onClick={() => onNavigate('financeiro', 'transacoes')}
                              className="flex justify-between items-start p-2.5 rounded-xl border border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                              title="Ver transação no Financeiro"
                            >
                              <div className="min-w-0 pr-2">
                                <p className="font-bold text-slate-800 dark:text-slate-200 text-xs truncate">{t.descricao}</p>
                                <span className="block text-[10px] text-slate-400 font-semibold mt-0.5 uppercase tracking-wide">
                                  {new Date(t.data + 'T00:00:00').toLocaleDateString('pt-BR')}
                                </span>
                              </div>
                              <div className="text-right shrink-0">
                                <span className={`block font-extrabold text-xs ${t.tipo === 'receita' ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400'}`}>
                                  {t.tipo === 'receita' ? '+' : '-'} {formatarBRL(t.valor)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                  </div>
                </div>
              ) : (
                <div className="py-20 text-center text-slate-400">Sem dados financeiros para exibir.</div>
              )}
            </div>
          )}

        </div>
      )}
    </div>
  );
}

function CardMobileIndicador({ label, valor, detalhe, icon: Icon, colorBg = 'bg-blue-600', onClick = null }) {
  return (
    <div
      onClick={onClick}
      className={`p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-xs flex items-center gap-5 text-slate-850 animate-in fade-in slide-in-from-top-1 duration-300 ${onClick ? 'cursor-pointer active:scale-95 transition-all' : ''}`}
    >
      <div className={`w-14 h-14 rounded-2xl ${colorBg} flex items-center justify-center shrink-0 text-white shadow-sm`}>
        <Icon className="w-8 h-8 text-white" strokeWidth={1.8} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 leading-none">
          {label}
        </p>
        <div className="flex items-baseline gap-2 mt-2 leading-none">
          <span className="text-3xl font-black text-slate-800 dark:text-slate-100 tracking-tight">
            {valor}
          </span>
          {detalhe && (
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
              • {detalhe}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
