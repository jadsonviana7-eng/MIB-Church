import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { PageHeader, InfoTooltipButton } from '../ui';
import ModalPixQRCode from './ModalPixQRCode';
import ModalKitMidiasSociais from './ModalKitMidiasSociais';
import ModalCartaoAgradecimento from './ModalCartaoAgradecimento';
import ListaAlimentosManager from './ListaAlimentosManager';
import {
  ModalVaquinha,
  ModalBeneficiario,
  ModalEntregaSocial,
  ModalDoacaoSocial,
  ModalSaidaEstoque
} from './SocialModais';
import {
  formatarMoedaBRL,
  calcularProgresso,
  calcularDiasRestantes,
  mascararCPFPrivado,
  getLinkPublicoVaquinha,
  getLinkPublicoPortalDoacoes,
  getLinkCompartilhamentoDoarSocial,
  getLinkConfirmacaoEntrega,
  getLinkComprovanteDoacao,
  abrirWhatsAppCompartilhar,
  calcularEstoqueCategoria,
  URGENCIA_CONFIG,
  VULNERABILIDADE_CONFIG
} from './socialUtils';
import {
  HeartHandshake,
  LayoutDashboard,
  Users,
  Package,
  Gift,
  Plus,
  QrCode,
  Link as LinkIcon,
  Share2,
  CheckCircle2,
  Clock,
  Search,
  Edit3,
  Trash2,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  PanelRightClose,
  PanelRightOpen,
  Copy,
  Check,
  LayoutGrid,
  List,
  Phone,
  MapPin,
  FileCheck2,
  Database,
  RefreshCw,
  MessageCircleHeart,
  ShoppingBasket,
  X,
  ChevronRight,
  ArrowUpRight
} from 'lucide-react';

const cacheSocial = {
  vaquinhas: null,
  beneficiarios: null,
  tiposAcao: null,
  entregas: null,
  doacoes: null
};

const ABAS_SOCIAL = [
  { id: 'resumo', label: 'Visão Geral', short: 'Geral', icon: LayoutDashboard },
  { id: 'vaquinhas', label: 'Vaquinhas', short: 'Vaquinhas', icon: HeartHandshake },
  { id: 'alimentos', label: 'Lista de Alimentos', short: 'Alimentos', icon: ShoppingBasket },
  { id: 'beneficiarios', label: 'Beneficiários', short: 'Pessoas', icon: Users },
  { id: 'acoes', label: 'Ações & Tipos', short: 'Ações', icon: Package },
  { id: 'doacoes', label: 'Doações', short: 'Doações', icon: Gift }
];

const HEADER_POR_ABA = {
  resumo: {
    titulo: 'Ação Social & Vaquinhas',
    subtitulo: 'Cuidado com famílias, doações via PIX, campanhas emergenciais e transparência pública.'
  },
  vaquinhas: {
    titulo: 'Vaquinhas & Campanhas Solidárias',
    subtitulo: 'Arrecadação transparente com QR Code PIX, link público e prestação de contas.'
  },
  alimentos: {
    titulo: 'Lista Digital de Alimentos',
    subtitulo: 'Acompanhe os doadores, metas de cestas básicas, edição de itens e lembretes via WhatsApp.'
  },
  beneficiarios: {
    titulo: 'Pessoas & Famílias Assistidas',
    subtitulo: 'Cadastro acolhedor com privacidade de dados (CPF mascarado) e histórico de entregas.'
  },
  acoes: {
    titulo: 'Ações & Tipos Sociais',
    subtitulo: 'Gerencie entregas com link público de confirmação e o catálogo de tipos de ação social.'
  },
  doacoes: {
    titulo: 'Doações & Confirmações',
    subtitulo: 'Confirme PIX recebidos para atualizar automaticamente o progresso das vaquinhas.'
  }
};

export default function ModuloSocial({
  submenu = 'resumo',
  onNavigate,
  pessoas = [],
  membroLogado,
  usuarioLogado
}) {
  const [abaAtiva, setAbaAtiva] = useState(submenu || 'resumo');
  const [painelRecolhido, setPainelRecolhido] = useState(false);

  const [vaquinhas, setVaquinhas] = useState(() => cacheSocial.vaquinhas || []);
  const [beneficiarios, setBeneficiarios] = useState(() => cacheSocial.beneficiarios || []);
  const [tiposAcao, setTiposAcao] = useState(() => cacheSocial.tiposAcao || []);
  const [entregas, setEntregas] = useState(() => cacheSocial.entregas || []);
  const [doacoes, setDoacoes] = useState(() => cacheSocial.doacoes || []);
  const [carregando, setCarregando] = useState(() => !cacheSocial.vaquinhas);
  const [tabelasAusentes, setTabelasAusentes] = useState(false);

  // Filtros e estados de interface
  const [buscaBenef, setBuscaBenef] = useState('');
  const [filtroVuln, setFiltroVuln] = useState('');
  const [modoListaBenef, setModoListaBenef] = useState('blocos');
  const [subAbaAcoes, setSubAbaAcoes] = useState('entregas'); // 'entregas' | 'tipos'
  const [filtroDoacaoStatus, setFiltroDoacaoStatus] = useState('');
  const [filtroDoacaoTipo, setFiltroDoacaoTipo] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Novo Tipo de Ação inline
  const [novoTipoNome, setNovoTipoNome] = useState('');
  const [novoTipoUnidade, setNovoTipoUnidade] = useState('UN');
  const [novoTipoValor, setNovoTipoValor] = useState('');
  const [novoTipoCor, setNovoTipoCor] = useState('#10b981');

  // Modais
  const [modalVaquinha, setModalVaquinha] = useState({ aberto: false, dados: null });
  const [modalBenef, setModalBenef] = useState({ aberto: false, dados: null });
  const [modalEntrega, setModalEntrega] = useState({ aberto: false, beneficiarioId: '' });
  const [modalSaida, setModalSaida] = useState({ aberto: false, tipoAcaoId: '', item: null });
  const [abaModalTipo, setAbaModalTipo] = useState('estoque');
  const [modalDoacao, setModalDoacao] = useState({ aberto: false, vaquinhaId: '', tipoAcaoId: '' });
  const [modalPix, setModalPix] = useState({ aberto: false, dados: null });
  const [modalKitMidias, setModalKitMidias] = useState({ aberto: false, vaquinha: null });
  const [cartaoAgradecimento, setCartaoAgradecimento] = useState(null);
  const [modalAtualizacao, setModalAtualizacao] = useState({ aberto: false, vaquinha: null, texto: '' });
  const [tipoAcaoModal, setTipoAcaoModal] = useState(null);

  useEffect(() => {
    if (submenu) setAbaAtiva(submenu);
  }, [submenu]);

  const mostrarToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 3000);
  }, []);

  const copiarLink = async (url, label = 'Link copiado!') => {
    try {
      await navigator.clipboard.writeText(url);
      mostrarToast(label);
    } catch {
      mostrarToast('Não foi possível copiar automaticamente.');
    }
  };

  const carregarTudo = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    try {
      const [resVaq, resBen, resTip, resEnt, resDoa] = await Promise.all([
        supabase.from('social_vaquinhas').select('*').order('destaque', { ascending: false }).order('criado_em', { ascending: false }),
        supabase.from('social_beneficiarios').select('*').order('criado_em', { ascending: false }),
        supabase.from('social_tipos_acao').select('*').order('nome', { ascending: true }),
        supabase.from('social_acoes_entregas').select('*').order('criado_em', { ascending: false }),
        supabase.from('social_doacoes').select('*').order('criado_em', { ascending: false })
      ]);

      const erros = [resVaq.error, resBen.error, resTip.error, resEnt.error, resDoa.error].filter(Boolean);
      const faltaTabela = erros.some(
        (e) =>
          e.code === '42P01' ||
          String(e.message || '').includes('does not exist') ||
          String(e.message || '').includes('Could not find the table')
      );

      if (faltaTabela) {
        setTabelasAusentes(true);
        return;
      }

      setTabelasAusentes(false);
      cacheSocial.vaquinhas = resVaq.data || [];
      cacheSocial.beneficiarios = resBen.data || [];
      cacheSocial.tiposAcao = resTip.data || [];
      cacheSocial.entregas = resEnt.data || [];
      cacheSocial.doacoes = resDoa.data || [];

      setVaquinhas(cacheSocial.vaquinhas);
      setBeneficiarios(cacheSocial.beneficiarios);
      setTiposAcao(cacheSocial.tiposAcao);
      setEntregas(cacheSocial.entregas);
      setDoacoes(cacheSocial.doacoes);
    } catch (err) {
      console.error('Erro ao carregar Módulo Social:', err);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarTudo(Boolean(cacheSocial.vaquinhas));
  }, [carregarTudo]);

  const mudarAba = (novaAba) => {
    setAbaAtiva(novaAba);
    onNavigate?.(novaAba);
  };

  // Mapas de lookup rápidos
  const mapaBenef = useMemo(() => Object.fromEntries(beneficiarios.map((b) => [b.id, b])), [beneficiarios]);
  const mapaVaquinha = useMemo(() => Object.fromEntries(vaquinhas.map((v) => [v.id, v])), [vaquinhas]);
  const mapaTipo = useMemo(() => Object.fromEntries(tiposAcao.map((t) => [t.id, t])), [tiposAcao]);

  // Métricas consolidadas
  const kpis = useMemo(() => {
    const familiasAtivas = beneficiarios.filter((b) => b.status !== 'arquivado').length;
    const emergencias = beneficiarios.filter((b) => b.vulnerabilidade === 'emergencia' && b.status !== 'arquivado').length;
    const entregasConcluidas = entregas.filter((e) => e.status === 'entregue').length;
    const totalArrecadado = doacoes
      .filter((d) => d.status === 'confirmada' && d.tipo_doacao === 'dinheiro')
      .reduce((acc, d) => acc + (Number(d.valor) || 0), 0);
    const pendentes = doacoes.filter((d) => d.status === 'pendente').length;
    const vaquinhasAtivas = vaquinhas.filter((v) => v.status === 'ativa').length;
    return { familiasAtivas, emergencias, entregasConcluidas, totalArrecadado, pendentes, vaquinhasAtivas };
  }, [beneficiarios, entregas, doacoes, vaquinhas]);

  // Ações de banco
  const confirmarDoacao = async (doacao) => {
    const { error } = await supabase
      .from('social_doacoes')
      .update({ status: 'confirmada', confirmado_em: new Date().toISOString() })
      .eq('id', doacao.id);
    if (error) return mostrarToast('Erro ao confirmar doação.');

    if (doacao.vaquinha_id && doacao.tipo_doacao === 'dinheiro') {
      const { data: somaRows } = await supabase
        .from('social_doacoes')
        .select('valor')
        .eq('vaquinha_id', doacao.vaquinha_id)
        .eq('status', 'confirmada')
        .eq('tipo_doacao', 'dinheiro');
      const total = (somaRows || []).reduce((acc, r) => acc + (Number(r.valor) || 0), 0);
      await supabase
        .from('social_vaquinhas')
        .update({ valor_arrecadado: Math.round(total * 100) / 100 })
        .eq('id', doacao.vaquinha_id);
    }
    mostrarToast('Doação confirmada e saldo atualizado!');
    carregarTudo(true);

    // Gera e abre automaticamente o Cartão de Agradecimento para envio ao doador
    const vaq = mapaVaquinha[doacao.vaquinha_id];
    const tipoCat = mapaTipo[doacao.tipo_acao_id];
    const resumo =
      doacao.tipo_doacao === 'dinheiro'
        ? `Doação via ${(doacao.forma_pagamento || 'PIX').toUpperCase()} — ${formatarMoedaBRL(doacao.valor)}`
        : String(doacao.descricao_item || '').trim() || `${doacao.quantidade_item || 1}x Item doado`;
    setCartaoAgradecimento({
      nomeDoador: doacao.anonimo ? 'Querido(a) Apoiador(a)' : (doacao.doador_nome || 'Querido(a) Apoiador(a)'),
      telefone: doacao.doador_telefone || '',
      resumoDoacao: resumo,
      categoria: vaq?.titulo || tipoCat?.nome || 'Ação Social MIB',
      linkComprovante: doacao.token_comprovante ? getLinkComprovanteDoacao(doacao.token_comprovante) : ''
    });
  };

  const marcarEntregaRealizada = async (entrega) => {
    const { error } = await supabase
      .from('social_acoes_entregas')
      .update({
        status: 'entregue',
        data_entrega: new Date().toISOString(),
        confirmado_em: entrega.confirmado_em || new Date().toISOString(),
        confirmado_por: entrega.confirmado_por || membroLogado?.nome || 'Equipe Social'
      })
      .eq('id', entrega.id);
    if (!error) {
      mostrarToast('Entrega marcada como concluída!');
      carregarTudo(true);
    }
  };

  const criarTipoAcao = async (e) => {
    e.preventDefault();
    if (!novoTipoNome.trim()) return;
    const { error } = await supabase.from('social_tipos_acao').insert([{
      nome: novoTipoNome.trim(),
      unidade: novoTipoUnidade.trim() || 'UN',
      valor_estimado: parseFloat(String(novoTipoValor).replace(',', '.')) || 0,
      cor: novoTipoCor || '#10b981',
      ativo: true
    }]);
    if (!error) {
      setNovoTipoNome('');
      setNovoTipoValor('');
      mostrarToast('Tipo de ação social criado!');
      carregarTudo(true);
    }
  };

  const excluirTipoAcao = async (id) => {
    if (!window.confirm('Remover este tipo de ação social?')) return;
    await supabase.from('social_tipos_acao').delete().eq('id', id);
    carregarTudo(true);
  };

  const salvarAtualizacaoVaquinha = async () => {
    const { vaquinha, texto } = modalAtualizacao;
    if (!vaquinha || !texto.trim()) return;
    const listaAtual = Array.isArray(vaquinha.atualizacoes_json) ? vaquinha.atualizacoes_json : [];
    const novaLista = [
      {
        id: String(Date.now()),
        data: new Date().toISOString(),
        autor: membroLogado?.nome || 'Equipe MIB Social',
        texto: texto.trim()
      },
      ...listaAtual
    ];
    const { error } = await supabase
      .from('social_vaquinhas')
      .update({ atualizacoes_json: novaLista, atualizado_em: new Date().toISOString() })
      .eq('id', vaquinha.id);
    if (!error) {
      setModalAtualizacao({ aberto: false, vaquinha: null, texto: '' });
      mostrarToast('Prestação de contas publicada na página da vaquinha!');
      carregarTudo(true);
    }
  };

  const cancelarSaidaEstoque = async (entrega) => {
    if (!entrega?.id) return;
    if (!window.confirm('Estornar/cancelar esta saída? Os itens voltarão a ficar disponíveis no estoque.')) return;
    const { error } = await supabase
      .from('social_acoes_entregas')
      .update({ status: 'cancelado' })
      .eq('id', entrega.id);
    if (!error) {
      mostrarToast('Saída estornada e itens devolvidos ao estoque!');
      carregarTudo(true);
    }
  };

  // Listas filtradas
  const beneficiariosFiltrados = useMemo(() => {
    const q = buscaBenef.trim().toLowerCase();
    return beneficiarios.filter((b) => {
      if (filtroVuln && b.vulnerabilidade !== filtroVuln) return false;
      if (!q) return true;
      return (
        String(b.nome || '').toLowerCase().includes(q) ||
        String(b.bairro || '').toLowerCase().includes(q) ||
        String(b.necessidades || '').toLowerCase().includes(q)
      );
    });
  }, [beneficiarios, buscaBenef, filtroVuln]);

  const doacoesFiltradas = useMemo(() => {
    return doacoes.filter((d) => {
      if (filtroDoacaoStatus && d.status !== filtroDoacaoStatus) return false;
      if (filtroDoacaoTipo && d.tipo_doacao !== filtroDoacaoTipo) return false;
      return true;
    });
  }, [doacoes, filtroDoacaoStatus, filtroDoacaoTipo]);

  const responsavelPadrao = membroLogado?.nome || usuarioLogado?.email || '';

  return (
    <div className="w-full pb-24 lg:pb-10 relative">
      {/* Toast Flutuante */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[150] px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3"
        >
          <CheckCircle2 size={15} className="text-emerald-400 dark:text-white" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Área Principal com margem para o menu lateral direito no desktop */}
      <div className={`transition-all duration-300 ${painelRecolhido ? 'lg:pr-16' : 'lg:pr-[248px]'}`}>
        <PageHeader
          titulo={(HEADER_POR_ABA[abaAtiva] || HEADER_POR_ABA.resumo).titulo}
          subtitulo={(HEADER_POR_ABA[abaAtiva] || HEADER_POR_ABA.resumo).subtitulo}
        >
          {abaAtiva === 'vaquinhas' && (
            <button
              type="button"
              onClick={() => setModalVaquinha({ aberto: true, dados: null })}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-rose-600/20 cursor-pointer"
            >
              <Plus size={15} /> Nova Vaquinha
            </button>
          )}
          {abaAtiva === 'beneficiarios' && (
            <button
              type="button"
              onClick={() => setModalBenef({ aberto: true, dados: null })}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-blue-600/20 cursor-pointer"
            >
              <Plus size={15} /> Cadastrar Pessoa
            </button>
          )}
          {abaAtiva === 'doacoes' && (
            <button
              type="button"
              onClick={() => setModalDoacao({ aberto: true, vaquinhaId: '' })}
              className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-violet-600/20 cursor-pointer"
            >
              <Plus size={15} /> Registrar Doação
            </button>
          )}
        </PageHeader>

        {/* Navegação Mobile (Grid 3x2 — 3 colunas em 2 linhas, sem cortar textos) */}
        <div className="lg:hidden mb-4">
          <div className="grid grid-cols-3 bg-white/90 dark:bg-[#17223b] p-1.5 rounded-2xl border border-slate-200 dark:border-[#2b3954] shadow-xs gap-1.5">
            {ABAS_SOCIAL.map((aba) => {
              const Icon = aba.icon;
              const ativo = abaAtiva === aba.id;
              return (
                <button
                  key={aba.id}
                  type="button"
                  onClick={() => mudarAba(aba.id)}
                  className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                    ativo
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon size={17} className="mb-1 shrink-0" />
                  <span className="leading-tight text-center">{aba.short}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Alerta caso o SQL ainda não tenha sido executado no Supabase */}
        {tabelasAusentes ? (
          <div className="p-6 rounded-3xl bg-white dark:bg-[#17223b] border border-amber-200 dark:border-amber-800/60 shadow-sm space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-3 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 shrink-0">
                <Database size={24} />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-800 dark:text-white">
                  Ativação Inicial do Módulo Social no Supabase
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  As tabelas do Módulo Social (<code className="font-mono">social_vaquinhas</code>, <code className="font-mono">social_beneficiarios</code>, <code className="font-mono">social_tipos_acao</code>, <code className="font-mono">social_acoes_entregas</code> e <code className="font-mono">social_doacoes</code>) ainda não foram criadas no seu banco Supabase.
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                  Execute o arquivo <strong>supabase_modulo_social.sql</strong> (salvo na raiz do projeto) no <strong>SQL Editor</strong> do seu painel Supabase e depois clique em <strong>Verificar Novamente</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => carregarTudo(false)}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw size={15} />
              <span>Verificar Novamente</span>
            </button>
          </div>
        ) : (
          <>
            {/* ============================================================== */}
            {/* ABA 1: VISÃO GERAL                                             */}
            {/* ============================================================== */}
            {abaAtiva === 'resumo' && (
              <div className="space-y-5">
                {/* KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Famílias Assistidas</span>
                      <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400"><Users size={16} /></div>
                    </div>
                    <p className="text-2xl font-black text-slate-800 dark:text-white mt-2">{kpis.familiasAtivas}</p>
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 font-bold mt-0.5">
                      {kpis.emergencias > 0 ? `${kpis.emergencias} em emergência` : 'Todas acompanhadas'}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Ações Entregues</span>
                      <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"><Package size={16} /></div>
                    </div>
                    <p className="text-2xl font-black text-slate-800 dark:text-white mt-2">{kpis.entregasConcluidas}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                      de {entregas.length} registradas
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Arrecadado (PIX)</span>
                      <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400"><HeartHandshake size={16} /></div>
                    </div>
                    <p className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2 truncate">
                      {formatarMoedaBRL(kpis.totalArrecadado)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                      {kpis.vaquinhasAtivas} vaquinha(s) ativa(s)
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Pendentes</span>
                      <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400"><Clock size={16} /></div>
                    </div>
                    <p className="text-2xl font-black text-slate-800 dark:text-white mt-2">{kpis.pendentes}</p>
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 font-bold mt-0.5">
                      Aguardando confirmação
                    </p>
                  </div>
                </div>

                {/* Banner Portal Público de Doações + Ações Rápidas */}
                <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-800 via-teal-800 to-slate-900 border border-emerald-700/40 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase tracking-wider">
                      <Sparkles size={12} /> Portal Público MIB Social
                    </div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-black leading-tight">Compartilhe a Página Pública de Doações & Vaquinhas</h3>
                      <InfoTooltipButton
                        texto="Qualquer pessoa pode acessar sem login, escolher uma vaquinha emergencial, escanear o QR Code PIX, deixar uma mensagem de apoio ou oferecer itens físicos."
                        variant="onDark"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => copiarLink(getLinkCompartilhamentoDoarSocial(), 'Link do Portal Público (com preview WhatsApp) copiado!')}
                      className="px-4 py-2.5 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition"
                    >
                      <Copy size={14} /> Copiar Link Público
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        abrirWhatsAppCompartilhar(
                          `❤️ *MIB Social — Juntos podemos transformar vidas na nossa cidade!*\n\nApoie nossas ações sociais via PIX ou doe alimentos, roupas, agasalhos e medicamentos:\n${getLinkCompartilhamentoDoarSocial()}`
                        )
                      }
                      className="px-3.5 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition"
                    >
                      <Share2 size={14} /> WhatsApp
                    </button>
                    <a
                      href={getLinkPublicoPortalDoacoes()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <ExternalLink size={14} /> Abrir
                    </a>
                  </div>
                </div>

                {/* Atalhos Rápidos */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div role="button" tabIndex={0} onClick={() => setModalVaquinha({ aberto: true, dados: null })} onKeyDown={(e) => e.key === 'Enter' && setModalVaquinha({ aberto: true, dados: null })} className="p-3.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] hover:border-rose-400 dark:hover:border-rose-500 text-left transition cursor-pointer group">
                    <div className="flex items-start justify-between mb-2">
                      <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center group-hover:scale-105 transition"><HeartHandshake size={18} /></div>
                      <div onClick={(e) => e.stopPropagation()}><InfoTooltipButton texto="Criar nova vaquinha solidária ou campanha emergencial com QR Code PIX." size={13} /></div>
                    </div>
                    <p className="text-xs font-extrabold text-slate-800 dark:text-white">+ Nova Vaquinha</p>
                  </div>
                  <div role="button" tabIndex={0} onClick={() => setModalBenef({ aberto: true, dados: null })} onKeyDown={(e) => e.key === 'Enter' && setModalBenef({ aberto: true, dados: null })} className="p-3.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] hover:border-blue-400 dark:hover:border-blue-500 text-left transition cursor-pointer group">
                    <div className="flex items-start justify-between mb-2">
                      <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:scale-105 transition"><Users size={18} /></div>
                      <div onClick={(e) => e.stopPropagation()}><InfoTooltipButton texto="Cadastrar nova pessoa ou família para receber acompanhamento e ações sociais." size={13} /></div>
                    </div>
                    <p className="text-xs font-extrabold text-slate-800 dark:text-white">+ Beneficiário</p>
                  </div>
                  <div role="button" tabIndex={0} onClick={() => setModalEntrega({ aberto: true, beneficiarioId: '' })} onKeyDown={(e) => e.key === 'Enter' && setModalEntrega({ aberto: true, beneficiarioId: '' })} className="p-3.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] hover:border-emerald-400 dark:hover:border-emerald-500 text-left transition cursor-pointer group">
                    <div className="flex items-start justify-between mb-2">
                      <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-105 transition"><Package size={18} /></div>
                      <div onClick={(e) => e.stopPropagation()}><InfoTooltipButton texto="Registrar entrega de cesta básica, medicamentos, kits ou outro atendimento social." size={13} /></div>
                    </div>
                    <p className="text-xs font-extrabold text-slate-800 dark:text-white">+ Registrar Entrega</p>
                  </div>
                  <div role="button" tabIndex={0} onClick={() => setModalDoacao({ aberto: true, vaquinhaId: '' })} onKeyDown={(e) => e.key === 'Enter' && setModalDoacao({ aberto: true, vaquinhaId: '' })} className="p-3.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] hover:border-violet-400 dark:hover:border-violet-500 text-left transition cursor-pointer group">
                    <div className="flex items-start justify-between mb-2">
                      <div className="w-9 h-9 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center group-hover:scale-105 transition"><Gift size={18} /></div>
                      <div onClick={(e) => e.stopPropagation()}><InfoTooltipButton texto="Registrar doação recebida via PIX, dinheiro ou itens físicos." size={13} /></div>
                    </div>
                    <p className="text-xs font-extrabold text-slate-800 dark:text-white">+ Nova Doação</p>
                  </div>
                </div>

                {/* Vaquinhas em Destaque */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Vaquinhas & Campanhas Ativas
                    </h3>
                    <button type="button" onClick={() => mudarAba('vaquinhas')} className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer">
                      Ver todas →
                    </button>
                  </div>
                  {vaquinhas.filter((v) => v.status === 'ativa').length === 0 ? (
                    <div className="p-6 rounded-2xl bg-white dark:bg-[#17223b] border border-dashed border-slate-300 dark:border-[#2b3954] text-center space-y-2">
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Nenhuma vaquinha ativa no momento.</p>
                      <button type="button" onClick={() => setModalVaquinha({ aberto: true, dados: null })} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer">
                        Criar Primeira Vaquinha
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {vaquinhas.filter((v) => v.status === 'ativa').slice(0, 4).map((v) => {
                        const pct = calcularProgresso(v.valor_arrecadado, v.meta_valor);
                        const urg = URGENCIA_CONFIG[v.urgencia] || URGENCIA_CONFIG.normal;
                        return (
                          <div key={v.id} className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-xs space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <span className={`inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${urg.badge}`}>
                                  {urg.short}
                                </span>
                                <h4 className="font-extrabold text-sm text-slate-800 dark:text-white mt-1.5">{v.titulo}</h4>
                              </div>
                              <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">{pct}%</span>
                            </div>
                            <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div className={`h-full rounded-full bg-gradient-to-r ${urg.bar} transition-all duration-500`} style={{ width: `${pct}%` }} />
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-black text-slate-800 dark:text-white">{formatarMoedaBRL(v.valor_arrecadado)}</span>
                              <span className="text-slate-500 dark:text-slate-400">Meta: {formatarMoedaBRL(v.meta_valor)}</span>
                            </div>
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setModalPix({ aberto: true, dados: v })}
                                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <QrCode size={14} /> QR Code PIX
                              </button>
                              <button
                                type="button"
                                onClick={() => copiarLink(getLinkPublicoVaquinha(v.slug), 'Link público da vaquinha copiado!')}
                                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <LinkIcon size={13} /> Link
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* ABA 2: VAQUINHAS & SITUAÇÕES EXTREMAS                          */}
            {/* ============================================================== */}
            {abaAtiva === 'vaquinhas' && (
              <div className="space-y-4">
                {vaquinhas.length === 0 ? (
                  <div className="p-10 rounded-3xl bg-white dark:bg-[#17223b] border border-dashed border-slate-300 dark:border-[#2b3954] text-center space-y-3">
                    <HeartHandshake size={36} className="mx-auto text-rose-400" />
                    <div className="inline-flex items-center justify-center gap-1.5">
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Crie sua primeira vaquinha para emergências ou campanhas</p>
                      <InfoTooltipButton texto="Cada vaquinha gera automaticamente um link público moderno e QR Code PIX pronto para compartilhar no WhatsApp, Instagram, Facebook e cultos." />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {vaquinhas.map((v) => {
                      const pct = calcularProgresso(v.valor_arrecadado, v.meta_valor);
                      const dias = calcularDiasRestantes(v.data_limite);
                      const urg = URGENCIA_CONFIG[v.urgencia] || URGENCIA_CONFIG.normal;
                      const qtdDoadores = doacoes.filter((d) => d.vaquinha_id === v.id && d.status === 'confirmada').length;
                      const linkPub = getLinkPublicoVaquinha(v.slug);
                      return (
                        <div key={v.id} className="rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] overflow-hidden shadow-xs flex flex-col">
                          {/* Capa ou Gradiente */}
                          <div className={`h-28 relative p-4 flex flex-col justify-between bg-gradient-to-br ${v.urgencia === 'emergencia' ? 'from-rose-600 to-orange-600' : v.urgencia === 'alta' ? 'from-amber-500 to-emerald-600' : 'from-emerald-600 to-teal-700'}`}>
                            {v.imagem_capa && (
                              <img src={v.imagem_capa} alt={v.titulo} className="absolute inset-0 w-full h-full object-cover opacity-35" />
                            )}
                            <div className="relative flex items-center justify-between gap-2">
                              <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-black/30 backdrop-blur-xs text-white">
                                {urg.label}
                              </span>
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white/20 text-white">
                                {v.status}
                              </span>
                            </div>
                            <h4 className="relative text-white font-black text-base leading-tight line-clamp-2 drop-shadow-xs">
                              {v.titulo}
                            </h4>
                          </div>

                          <div className="p-4 space-y-3 flex-1 flex flex-col">
                            {v.resumo && (
                              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{v.resumo}</p>
                            )}

                            <div className="space-y-1.5">
                              <div className="flex items-end justify-between">
                                <div>
                                  <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 leading-none">
                                    {formatarMoedaBRL(v.valor_arrecadado)}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    de {formatarMoedaBRL(v.meta_valor)} • {qtdDoadores} apoio(s)
                                  </p>
                                </div>
                                <div className="text-right">
                                  <span className="text-sm font-black text-slate-800 dark:text-white">{pct}%</span>
                                  {dias !== null && (
                                    <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                      {dias > 0 ? `${dias}d restantes` : dias === 0 ? 'Último dia' : 'Prazo encerrado'}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div className={`h-full rounded-full bg-gradient-to-r ${urg.bar}`} style={{ width: `${pct}%` }} />
                              </div>
                            </div>

                            {/* Ações */}
                            <div className="grid grid-cols-2 gap-2 pt-2 mt-auto">
                              <button
                                type="button"
                                onClick={() => setModalPix({ aberto: true, dados: v })}
                                className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <QrCode size={14} /> QR Code PIX
                              </button>
                              <button
                                type="button"
                                onClick={() => setModalDoacao({ aberto: true, vaquinhaId: v.id })}
                                className="py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Gift size={14} /> + Doação
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-[#2b3954]">
                              <button
                                type="button"
                                onClick={() => setModalKitMidias({ aberto: true, vaquinha: v })}
                                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-pink-500/15 to-purple-500/15 text-pink-700 dark:text-pink-300 border border-pink-200/70 dark:border-pink-800/50 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                              >
                                <Sparkles size={12} /> Kit Redes (IG/FB/WA)
                              </button>
                              <button
                                type="button"
                                onClick={() => copiarLink(linkPub, 'Link público da vaquinha copiado!')}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                <LinkIcon size={12} /> Copiar Link
                              </button>
                              <a
                                href={linkPub}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[11px] font-bold flex items-center gap-1 hover:bg-blue-100"
                              >
                                <ExternalLink size={12} /> Página Pública
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  abrirWhatsAppCompartilhar(
                                    `❤️ *${v.titulo}* — MIB Social\n${v.resumo ? v.resumo + '\n\n' : ''}Meta: ${formatarMoedaBRL(v.meta_valor)} (${pct}% alcançado)\n\nApoie via PIX ou acompanhe aqui:\n${linkPub}`
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Share2 size={12} /> WhatsApp
                              </button>
                              <button
                                type="button"
                                onClick={() => setModalAtualizacao({ aberto: true, vaquinha: v, texto: '' })}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <MessageCircleHeart size={12} /> Prestação
                              </button>
                              <button
                                type="button"
                                onClick={() => setModalVaquinha({ aberto: true, dados: v })}
                                className="ml-auto p-1.5 rounded-lg text-slate-400 hover:text-blue-600 cursor-pointer"
                                title="Editar vaquinha"
                              >
                                <Edit3 size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* ABA: LISTA DIGITAL DE ALIMENTOS                                */}
            {/* ============================================================== */}
            {abaAtiva === 'alimentos' && (
              <ListaAlimentosManager onToast={mostrarToast} pessoas={pessoas} />
            )}

            {/* ============================================================== */}
            {/* ABA 3: BENEFICIÁRIOS                                           */}
            {/* ============================================================== */}
            {abaAtiva === 'beneficiarios' && (
              <div className="space-y-4">
                {/* Barra de busca e filtros */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={buscaBenef}
                      onChange={(e) => setBuscaBenef(e.target.value)}
                      placeholder="Buscar por nome, bairro ou necessidade..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs text-slate-800 dark:text-slate-100 outline-none"
                    />
                  </div>
                  <select
                    value={filtroVuln}
                    onChange={(e) => setFiltroVuln(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
                  >
                    <option value="">Todas vulnerabilidades</option>
                    <option value="emergencia">🚨 Emergência</option>
                    <option value="alta">🟠 Alta</option>
                    <option value="media">🔵 Média</option>
                    <option value="baixa">🟢 Baixa</option>
                  </select>
                  <div className="flex p-1 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
                    <button type="button" onClick={() => setModoListaBenef('blocos')} className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${modoListaBenef === 'blocos' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}><LayoutGrid size={13} /> Blocos</button>
                    <button type="button" onClick={() => setModoListaBenef('lista')} className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${modoListaBenef === 'lista' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}><List size={13} /> Lista</button>
                  </div>
                </div>

                {beneficiariosFiltrados.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white dark:bg-[#17223b] border border-dashed border-slate-300 dark:border-[#2b3954] text-center text-xs text-slate-500 dark:text-slate-400">
                    Nenhum beneficiário encontrado.
                  </div>
                ) : (
                  <div className={modoListaBenef === 'blocos' ? 'grid grid-cols-1 md:grid-cols-2 gap-3.5' : 'space-y-2.5'}>
                    {beneficiariosFiltrados.map((b) => {
                      const vConf = VULNERABILIDADE_CONFIG[b.vulnerabilidade] || VULNERABILIDADE_CONFIG.media;
                      const qtdAcoes = entregas.filter((e) => e.beneficiario_id === b.id).length;
                      return (
                        <div key={b.id} className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-xs flex flex-col gap-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-extrabold text-sm text-slate-800 dark:text-white truncate">{b.nome}</h4>
                                <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${vConf.badge}`}>
                                  {vConf.label}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                <span>👨‍👩‍👧 {b.membros_familia || 1} na casa</span>
                                {b.bairro && <span className="flex items-center gap-0.5"><MapPin size={11} /> {b.bairro}</span>}
                                {b.cpf && <span>CPF: {mascararCPFPrivado(b.cpf)}</span>}
                                <span>📦 {qtdAcoes} ação(ões)</span>
                              </div>
                            </div>
                            <button type="button" onClick={() => setModalBenef({ aberto: true, dados: b })} className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 cursor-pointer" title="Editar"><Edit3 size={15} /></button>
                          </div>

                          {b.necessidades && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 rounded-xl">
                              <strong>Necessidades:</strong> {b.necessidades}
                            </p>
                          )}

                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setModalEntrega({ aberto: true, beneficiarioId: b.id })}
                              className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Package size={13} /> + Registrar Ação / Entrega
                            </button>
                            {b.telefone && (
                              <button
                                type="button"
                                onClick={() => abrirWhatsAppCompartilhar(`Olá ${b.nome}, paz! Aqui é a equipe da Ação Social MIB Church.`, b.telefone)}
                                className="px-3 py-2 rounded-xl bg-[#25D366]/15 text-[#1a9c4b] dark:text-[#4ade80] text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Phone size={13} /> WhatsApp
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* ABA 4: AÇÕES / ENTREGAS & TIPOS DE AÇÃO SOCIAL                 */}
            {/* ============================================================== */}
            {abaAtiva === 'acoes' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex p-1 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
                    <button type="button" onClick={() => setSubAbaAcoes('entregas')} className={`px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${subAbaAcoes === 'entregas' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                      Entregas & Atendimentos ({entregas.length})
                    </button>
                    <button type="button" onClick={() => setSubAbaAcoes('tipos')} className={`px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${subAbaAcoes === 'tipos' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                      Tipos de Ação Social ({tiposAcao.length})
                    </button>
                  </div>

                  {subAbaAcoes === 'entregas' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setModalSaida({ aberto: true, tipoAcaoId: '', item: null })}
                        className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowUpRight size={15} /> Saída de Estoque
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalEntrega({ aberto: true, beneficiarioId: '' })}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus size={15} /> Nova Entrega
                      </button>
                    </div>
                  )}
                </div>

                {subAbaAcoes === 'entregas' ? (
                  entregas.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-white dark:bg-[#17223b] border border-dashed border-slate-300 dark:border-[#2b3954] text-center text-xs text-slate-500">
                      Nenhuma entrega registrada ainda.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {entregas.map((ent) => {
                        const benef = mapaBenef[ent.beneficiario_id];
                        const linkConf = getLinkConfirmacaoEntrega(ent.token_confirmacao);
                        const entregue = ent.status === 'entregue';
                        return (
                          <div key={ent.id} className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${entregue ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'}`}>
                                  {entregue ? '✓ Entregue' : ent.status}
                                </span>
                                <h4 className="font-extrabold text-sm text-slate-800 dark:text-white">{ent.titulo} ({ent.quantidade} {ent.unidade})</h4>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300">
                                Beneficiário: <strong>{benef?.nome || 'Não vinculado'}</strong> • Previsto: {ent.data_prevista ? new Date(`${ent.data_prevista}T00:00:00`).toLocaleDateString('pt-BR') : '-'}
                              </p>
                              {ent.confirmado_em && (
                                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                                  Confirmado por {ent.confirmado_por || 'Beneficiário'} em {new Date(ent.confirmado_em).toLocaleString('pt-BR')}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {!entregue && ent.status !== 'cancelado' && (
                                <button type="button" onClick={() => marcarEntregaRealizada(ent)} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
                                  <CheckCircle2 size={13} /> Confirmar
                                </button>
                              )}
                              {ent.status !== 'cancelado' && (
                                <button
                                  type="button"
                                  onClick={() => cancelarSaidaEstoque(ent)}
                                  className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 hover:bg-rose-100 text-xs font-bold cursor-pointer"
                                  title="Estornar saída e devolver ao estoque"
                                >
                                  Estornar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => copiarLink(linkConf, 'Link público de confirmação copiado!')}
                                className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <FileCheck2 size={13} /> Link Confirmação
                              </button>
                              {benef?.telefone && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    abrirWhatsAppCompartilhar(
                                      `Olá ${benef.nome}! Confirme o recebimento da ação social *${ent.titulo}* pelo link:\n${linkConf}`,
                                      benef.telefone
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-xl bg-[#25D366]/15 text-[#1a9c4b] dark:text-[#4ade80] text-xs font-bold cursor-pointer"
                                >
                                  <Share2 size={13} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <div className="space-y-4">
                    {/* Formulário rápido para novo tipo */}
                    <form onSubmit={criarTipoAcao} className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Novo Tipo de Ação Social</label>
                        <input value={novoTipoNome} onChange={(e) => setNovoTipoNome(e.target.value)} placeholder="Ex: Kit Escolar, Cesta Básica, Consulta..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none" required />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Unidade</label>
                        <input value={novoTipoUnidade} onChange={(e) => setNovoTipoUnidade(e.target.value)} placeholder="Kit / UN" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Valor Est. (R$)</label>
                        <input type="number" step="0.01" value={novoTipoValor} onChange={(e) => setNovoTipoValor(e.target.value)} placeholder="0,00" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none" />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Cor</label>
                        <input type="color" value={novoTipoCor} onChange={(e) => setNovoTipoCor(e.target.value)} className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent cursor-pointer" />
                      </div>
                      <div className="sm:col-span-2">
                        <button type="submit" className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer">
                          + Adicionar
                        </button>
                      </div>
                    </form>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {tiposAcao.map((t) => {
                        const estTipo = calcularEstoqueCategoria(t.id, doacoes, entregas);
                        return (
                          <div
                            key={t.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setAbaModalTipo('estoque');
                              setTipoAcaoModal(t);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                setAbaModalTipo('estoque');
                                setTipoAcaoModal(t);
                              }
                            }}
                            className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] hover:border-emerald-400 dark:hover:border-emerald-600 transition cursor-pointer flex items-center justify-between gap-2 group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 group-hover:scale-105 transition" style={{ backgroundColor: t.cor || '#10b981' }}>
                                <Package size={18} />
                              </div>
                              <div className="min-w-0">
                                <p className="font-extrabold text-sm text-slate-800 dark:text-white truncate">{t.nome}</p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {t.unidade} {Number(t.valor_estimado) > 0 ? `• ~${formatarMoedaBRL(t.valor_estimado)}` : ''}
                                </p>
                                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                    {estTipo.totalDisponivel} disp.
                                  </span>
                                  {estTipo.totalSaidas > 0 && (
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300">
                                      {estTipo.totalSaidas} {estTipo.totalSaidas === 1 ? 'saída' : 'saídas'}
                                    </span>
                                  )}
                                  {estTipo.totalAReceber > 0 && (
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                                      +{estTipo.totalAReceber} a receber
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <ChevronRight size={15} className="text-slate-400 group-hover:text-emerald-500 transition" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  excluirTipoAcao(t.id);
                                }}
                                className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                                title="Excluir"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* ABA 5: DOAÇÕES & CONFIRMAÇÕES                                  */}
            {/* ============================================================== */}
            {abaAtiva === 'doacoes' && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <select value={filtroDoacaoStatus} onChange={(e) => setFiltroDoacaoStatus(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-700 dark:text-slate-200 outline-none">
                    <option value="">Todos os status</option>
                    <option value="pendente">⏳ Pendentes</option>
                    <option value="confirmada">✓ Confirmadas</option>
                  </select>
                  <select value={filtroDoacaoTipo} onChange={(e) => setFiltroDoacaoTipo(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-700 dark:text-slate-200 outline-none">
                    <option value="">Dinheiro e Itens</option>
                    <option value="dinheiro">💰 Dinheiro / PIX</option>
                    <option value="item">📦 Itens Físicos</option>
                  </select>
                </div>

                {doacoesFiltradas.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white dark:bg-[#17223b] border border-dashed border-slate-300 dark:border-[#2b3954] text-center text-xs text-slate-500">
                    Nenhuma doação registrada com este filtro.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {doacoesFiltradas.map((d) => {
                      const vaq = mapaVaquinha[d.vaquinha_id];
                      const tipoAcao = mapaTipo[d.tipo_acao_id];
                      const linkRecibo = getLinkComprovanteDoacao(d.token_comprovante);
                      return (
                        <div key={d.id} className="p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${d.status === 'confirmada' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'}`}>
                                {d.status === 'confirmada' ? '✓ Confirmada' : '⏳ Pendente'}
                              </span>
                              <span className="font-black text-sm text-slate-800 dark:text-white">
                                {d.tipo_doacao === 'dinheiro'
                                  ? formatarMoedaBRL(d.valor)
                                  : `${d.quantidade_item}x ${d.descricao_item}`}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                por <strong>{d.anonimo ? 'Anônimo' : d.doador_nome}</strong>
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Destino: <strong>{vaq?.titulo || tipoAcao?.nome || 'Fundo Social Geral'}</strong> • {String(d.forma_pagamento || 'pix').toUpperCase()} • {new Date(d.criado_em).toLocaleString('pt-BR')}
                            </p>
                            {d.mensagem_apoio && (
                              <p className="text-xs italic text-slate-600 dark:text-slate-300">“{d.mensagem_apoio}”</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {d.status === 'pendente' ? (
                              <button
                                type="button"
                                onClick={() => confirmarDoacao(d)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 size={13} /> Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setCartaoAgradecimento({
                                    nomeDoador: d.anonimo ? 'Querido(a) Apoiador(a)' : (d.doador_nome || 'Querido(a) Apoiador(a)'),
                                    telefone: d.doador_telefone || '',
                                    resumoDoacao:
                                      d.tipo_doacao === 'dinheiro'
                                        ? `Doação via ${(d.forma_pagamento || 'PIX').toUpperCase()} — ${formatarMoedaBRL(d.valor)}`
                                        : String(d.descricao_item || '').trim() || `${d.quantidade_item || 1}x Item doado`,
                                    categoria: vaq?.titulo || tipoAcao?.nome || 'Ação Social MIB',
                                    linkComprovante: d.token_comprovante ? getLinkComprovanteDoacao(d.token_comprovante) : ''
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 hover:bg-amber-100 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <HeartHandshake size={13} /> Cartão
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => copiarLink(linkRecibo, 'Link de comprovante copiado!')}
                              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <LinkIcon size={12} /> Comprovante
                            </button>
                            {d.doador_telefone && (
                              <button
                                type="button"
                                onClick={() =>
                                  abrirWhatsAppCompartilhar(
                                    `Olá ${d.doador_nome}! Muito obrigado pela sua doação para a Ação Social MIB Church. Acompanhe o comprovante aqui:\n${linkRecibo}`,
                                    d.doador_telefone
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-xl bg-[#25D366]/15 text-[#1a9c4b] dark:text-[#4ade80] text-xs font-bold cursor-pointer"
                                title="Enviar agradecimento no WhatsApp"
                              >
                                <Share2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Menu Lateral Direito Fixo (Desktop — padrão MIB Church) */}
      <aside
        aria-label="Navegação do Módulo Social"
        className={`hidden lg:flex flex-col fixed right-6 top-20 z-30 transition-all duration-300 ${
          painelRecolhido ? 'w-12' : 'w-[224px]'
        }`}
      >
        <div className="rounded-3xl bg-white/95 dark:bg-[#17223b]/95 backdrop-blur-md border border-slate-200/80 dark:border-[#2b3954] shadow-lg p-2 space-y-1">
          <div className={`flex items-center ${painelRecolhido ? 'justify-center' : 'justify-between px-2.5'} py-1.5`}>
            {!painelRecolhido && (
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Módulo Social
              </span>
            )}
            <button
              type="button"
              onClick={() => setPainelRecolhido((p) => !p)}
              title={painelRecolhido ? 'Expandir menu' : 'Recolher menu'}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {painelRecolhido ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
            </button>
          </div>

          {ABAS_SOCIAL.map((aba) => {
            const Icon = aba.icon;
            const ativo = abaAtiva === aba.id;
            return (
              <button
                key={aba.id}
                type="button"
                onClick={() => mudarAba(aba.id)}
                title={aba.label}
                className={`w-full flex items-center ${painelRecolhido ? 'justify-center px-0' : 'gap-2.5 px-3'} py-2.5 rounded-2xl text-xs font-extrabold transition cursor-pointer ${
                  ativo
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <Icon size={16} className="shrink-0" />
                {!painelRecolhido && <span className="truncate">{aba.label}</span>}
              </button>
            );
          })}

          {!painelRecolhido && (
            <div className="pt-2 mt-2 border-t border-slate-100 dark:border-[#2b3954] px-1">
              <button
                type="button"
                onClick={() => setModalVaquinha({ aberto: true, dados: null })}
                className="w-full py-2.5 px-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition"
              >
                <Plus size={14} /> Nova Vaquinha
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Modais */}
      <ModalVaquinha
        aberto={modalVaquinha.aberto}
        onFechar={() => setModalVaquinha({ aberto: false, dados: null })}
        vaquinha={modalVaquinha.dados}
        beneficiarios={beneficiarios}
        onSalvo={() => {
          mostrarToast('Vaquinha salva com sucesso!');
          carregarTudo(true);
        }}
      />

      <ModalBeneficiario
        aberto={modalBenef.aberto}
        onFechar={() => setModalBenef({ aberto: false, dados: null })}
        beneficiario={modalBenef.dados}
        pessoas={pessoas}
        onSalvo={() => {
          mostrarToast('Beneficiário salvo!');
          carregarTudo(true);
        }}
      />

      <ModalEntregaSocial
        aberto={modalEntrega.aberto}
        onFechar={() => setModalEntrega({ aberto: false, beneficiarioId: '' })}
        beneficiarios={beneficiarios}
        tiposAcao={tiposAcao}
        doacoes={doacoes}
        entregas={entregas}
        beneficiarioPreSelecionado={modalEntrega.beneficiarioId}
        responsavelPadrao={responsavelPadrao}
        onSalvo={() => {
          mostrarToast('Ação social registrada e estoque atualizado!');
          carregarTudo(true);
        }}
      />

      <ModalDoacaoSocial
        aberto={modalDoacao.aberto}
        onFechar={() => setModalDoacao({ aberto: false, vaquinhaId: '', tipoAcaoId: '' })}
        vaquinhas={vaquinhas}
        tiposAcao={tiposAcao}
        vaquinhaPreSelecionada={modalDoacao.vaquinhaId}
        tipoAcaoPreSelecionado={modalDoacao.tipoAcaoId}
        onSalvo={() => {
          mostrarToast('Doação registrada com sucesso!');
          carregarTudo(true);
        }}
      />

      {/* Modal: Estoque / Lista Item por Item + Histórico de Saídas nesta Categoria */}
      {tipoAcaoModal && (() => {
        const ehCesta = String(tipoAcaoModal.nome || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .includes('cesta');

        const est = calcularEstoqueCategoria(tipoAcaoModal.id, doacoes, entregas);
        const itensEstoque = est.itens;
        const totalDisponivelGeral = est.totalDisponivel;
        const totalSaidasGeral = est.totalSaidas;
        const totalAReceberGeral = est.totalAReceber;
        const entregasCat = est.entregasCategoria;

        return (
          <div
            className="fixed inset-0 z-[145] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 pb-4 sm:p-4 animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[86dvh]">
              <div
                className="shrink-0 p-4 text-white flex items-center justify-between gap-2"
                style={{ backgroundColor: tipoAcaoModal.cor || '#10b981' }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-black/20 shrink-0">
                    <Package size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-widest text-white/80">
                      Estoque Disponível & Saídas
                    </p>
                    <h3 className="font-black text-base truncate">{tipoAcaoModal.nome}</h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTipoAcaoModal(null)}
                  className="p-1.5 rounded-xl hover:bg-black/20 cursor-pointer"
                  aria-label="Fechar"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                {/* Resumo de quantidades */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50">
                    <p className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-400">Disponível</p>
                    <p className="text-lg font-black text-emerald-700 dark:text-emerald-300">{totalDisponivelGeral} un</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-orange-50/80 dark:bg-orange-950/30 border border-orange-200/70 dark:border-orange-800/50">
                    <p className="text-[10px] font-black uppercase text-orange-700 dark:text-orange-400">Saídas</p>
                    <p className="text-lg font-black text-orange-700 dark:text-orange-300">{totalSaidasGeral} un</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50">
                    <p className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">A Receber</p>
                    <p className="text-lg font-black text-amber-700 dark:text-amber-300">{totalAReceberGeral} un</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-[#2b3954]">
                    <p className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">Itens</p>
                    <p className="text-lg font-black text-slate-800 dark:text-white">{itensEstoque.length}</p>
                  </div>
                </div>

                {(est.totalDinheiroConfirmado > 0 || est.totalDinheiroPendente > 0 || est.totalDinheiroSaidas > 0) && (
                  <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-blue-800 dark:text-blue-200">Recurso em dinheiro nesta categoria:</span>
                    <span className="font-black text-emerald-700 dark:text-emerald-400">
                      {formatarMoedaBRL(est.totalDinheiroDisponivel)} disponível
                      {est.totalDinheiroSaidas > 0 ? ` • ${formatarMoedaBRL(est.totalDinheiroSaidas)} usado` : ''}
                      {est.totalDinheiroPendente > 0 ? ` • ${formatarMoedaBRL(est.totalDinheiroPendente)} pendente` : ''}
                    </span>
                  </div>
                )}

                {/* Mini-abas Estoque vs Histórico de Saídas */}
                <div className="flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-900/80 border border-slate-200/70 dark:border-[#2b3954]">
                  <button
                    type="button"
                    onClick={() => setAbaModalTipo('estoque')}
                    className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      abaModalTipo === 'estoque'
                        ? 'bg-white dark:bg-[#17223b] text-emerald-700 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Estoque Atual ({itensEstoque.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAbaModalTipo('saidas')}
                    className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      abaModalTipo === 'saidas'
                        ? 'bg-white dark:bg-[#17223b] text-orange-600 dark:text-orange-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Histórico de Saídas ({entregasCat.length})
                  </button>
                </div>

                {abaModalTipo === 'estoque' ? (
                  itensEstoque.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-[#2b3954] text-center space-y-2">
                      <Gift size={28} className="mx-auto text-slate-400" />
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        Nenhum item doado ainda em <strong>{tipoAcaoModal.nome}</strong>.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 dark:border-[#2b3954] overflow-hidden divide-y divide-slate-100 dark:divide-[#2b3954]">
                      {itensEstoque.map((it) => (
                        <div
                          key={it.chave}
                          className="px-4 py-3 bg-white dark:bg-[#17223b] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-extrabold text-sm text-slate-800 dark:text-white truncate">{it.nome}</p>
                            {it.saidas > 0 && (
                              <p className="text-[10px] font-bold text-slate-400">
                                Entradas: {it.entradas} • Saídas: {it.saidas}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                            <span
                              className={`px-2.5 py-1 rounded-xl text-xs font-black ${
                                it.disponivel > 0
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {it.disponivel} disp.
                            </span>
                            {it.aReceber > 0 && (
                              <span className="px-2 py-1 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                                +{it.aReceber}
                              </span>
                            )}
                            {it.disponivel > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setModalSaida({
                                    aberto: true,
                                    tipoAcaoId: tipoAcaoModal.id,
                                    item: { nome: it.nome, disponivel: it.disponivel }
                                  })
                                }
                                className="px-2.5 py-1 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition"
                              >
                                <ArrowUpRight size={12} /> Saída
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : entregasCat.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-[#2b3954] text-center space-y-2">
                    <ArrowUpRight size={28} className="mx-auto text-slate-400" />
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      Nenhuma saída registrada ainda em <strong>{tipoAcaoModal.nome}</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {entregasCat.map((ent) => {
                      const benef = mapaBenef[ent.beneficiario_id];
                      const cancelada = ent.status === 'cancelado';
                      return (
                        <div
                          key={ent.id}
                          className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            cancelada
                              ? 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-65'
                              : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-[#2b3954]'
                          }`}
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                  cancelada
                                    ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                    : ent.status === 'entregue'
                                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                }`}
                              >
                                {cancelada ? 'Estornada' : ent.status === 'entregue' ? '✓ Entregue' : ent.status}
                              </span>
                              <span className="text-[11px] font-bold text-slate-400">
                                {ent.data_prevista ? new Date(`${ent.data_prevista}T00:00:00`).toLocaleDateString('pt-BR') : '-'}
                              </span>
                            </div>
                            <p className="font-extrabold text-xs text-slate-800 dark:text-white">
                              {ent.unidade === 'R$' ? `${formatarMoedaBRL(ent.quantidade)} — ${ent.titulo}` : ent.titulo}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {benef ? `Beneficiário: ${benef.nome}` : 'Saída direta'}
                              {ent.descricao ? ` • ${ent.descricao}` : ''}
                            </p>
                          </div>
                          {!cancelada && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => copiarLink(getLinkConfirmacaoEntrega(ent.token_confirmacao), 'Link de confirmação copiado!')}
                                className="px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[11px] font-bold cursor-pointer"
                              >
                                Recibo
                              </button>
                              <button
                                type="button"
                                onClick={() => cancelarSaidaEstoque(ent)}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 hover:bg-rose-100 text-[11px] font-bold cursor-pointer"
                              >
                                Estornar
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="shrink-0 p-3.5 sm:p-4 border-t border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {ehCesta && (
                    <button
                      type="button"
                      onClick={() => {
                        setTipoAcaoModal(null);
                        mudarAba('alimentos');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingBasket size={14} /> Lista de Alimentos
                    </button>
                  )}
                  {totalAReceberGeral > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTipoAcaoModal(null);
                        setFiltroDoacaoStatus('pendente');
                        mudarAba('doacoes');
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
                    >
                      Confirmar em Doações →
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setModalSaida({ aberto: true, tipoAcaoId: tipoAcaoModal.id, item: null })
                    }
                    className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpRight size={14} /> Registrar Saída
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const idCat = tipoAcaoModal.id;
                      setTipoAcaoModal(null);
                      setModalDoacao({ aberto: true, vaquinhaId: '', tipoAcaoId: idCat });
                    }}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} /> Nova Doação
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <ModalSaidaEstoque
        aberto={modalSaida.aberto}
        onFechar={() => setModalSaida({ aberto: false, tipoAcaoId: '', item: null })}
        tiposAcao={tiposAcao}
        beneficiarios={beneficiarios}
        doacoes={doacoes}
        entregas={entregas}
        tipoAcaoPreSelecionado={modalSaida.tipoAcaoId}
        itemPreSelecionado={modalSaida.item}
        responsavelPadrao={responsavelPadrao}
        onSalvo={() => {
          mostrarToast('Saída de estoque registrada com sucesso!');
          carregarTudo(true);
        }}
      />

      <ModalPixQRCode
        aberto={modalPix.aberto}
        onFechar={() => setModalPix({ aberto: false, dados: null })}
        titulo={modalPix.dados?.titulo || 'Ação Social MIB'}
        chavePix={modalPix.dados?.chave_pix || ''}
        nomeRecebedor={modalPix.dados?.nome_recebedor_pix || 'MIB CHURCH'}
        cidade={modalPix.dados?.cidade_pix || 'GARANHUNS'}
        slugVaquinha={modalPix.dados?.slug || ''}
        descricaoPix={modalPix.dados?.titulo || 'ACAO SOCIAL MIB'}
      />

      <ModalKitMidiasSociais
        aberto={modalKitMidias.aberto}
        onFechar={() => setModalKitMidias({ aberto: false, vaquinha: null })}
        vaquinha={modalKitMidias.vaquinha}
      />

      <ModalCartaoAgradecimento
        aberto={Boolean(cartaoAgradecimento)}
        onFechar={() => setCartaoAgradecimento(null)}
        dados={cartaoAgradecimento}
      />

      {/* Modal de Prestação de Contas (Atualização Pública da Vaquinha) */}
      {modalAtualizacao.aberto && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-md p-5 space-y-4">
            <h3 className="font-black text-sm text-slate-800 dark:text-white">
              Publicar Prestação de Contas — {modalAtualizacao.vaquinha?.titulo}
            </h3>
            <textarea
              rows={4}
              value={modalAtualizacao.texto}
              onChange={(e) => setModalAtualizacao((prev) => ({ ...prev, texto: e.target.value }))}
              placeholder="Ex: Compramos os medicamentos e entregamos hoje à família! Muito obrigado a todos os apoiadores..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none resize-y"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalAtualizacao({ aberto: false, vaquinha: null, texto: '' })} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                Cancelar
              </button>
              <button type="button" onClick={salvarAtualizacaoVaquinha} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer">
                Publicar Atualização
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
