import { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import { Card, CardHeader, PageHeader, InfoTooltipButton } from './ui';
import {
  mascaraTelefone,
  mascaraCNPJ,
  desmascararTelefone,
  desmascararCNPJ
} from './mascaras';
import {
  Building2, MapPin, Briefcase, CreditCard, Search, X, Check, Trash2, Edit2, Palette, Sun, Moon, Globe, Activity, Bell, Smartphone,
  ArrowRight, User, Clock, FileText, Database, ShieldCheck, Filter, LayoutGrid, List, ChevronLeft, Award, Fingerprint, KeyRound, Bot
} from 'lucide-react';
import {
  OPCOES_EXPIRACAO_SESSAO,
  obterTempoExpiracaoMin,
  salvarTempoExpiracaoMin,
  formatarLabelExpiracao
} from './utils/sessaoExpiracao';
import { obterMetaBiometria, removerBiometria } from './utils/biometriaAuth';
import {
  obterMetaPin,
  cadastrarPinBloqueio,
  removerPinBloqueio,
  PIN_TAMANHO
} from './utils/pinBloqueio';
import { aplicarTema } from './themeUtils';
import EditorCarteirinhaConfig from './EditorCarteirinhaConfig';
import PainelWhatsAppConfig from './PainelWhatsAppConfig';
import PainelAgenteApiConfig from './PainelAgenteApiConfig';
import { isBadgingSupported, getBadgePermissionStatus, requestBadgePermission, setAppBadge, clearAppBadge, isStandalone, syncAndroidNotificationBadge } from './badgeUtils';
import { 
  formatarDataHoraAuditoria, 
  extrairAlteracoesLog, 
  gerarDescricaoResumoLog, 
  formatarNomeTabela 
} from './services/auditLogger';

// Dicionário de Tradução de Exemplo para a tela de configurações (Proof of Concept i18n)
const t = {
  pt: {
    configuracoes: "Configurações do Sistema",
    subtitulo: "Gerencie as informações institucionais, localizações, atuações e parâmetros financeiros.",
    voltar: "Voltar ao Dashboard",
    categorias: "Categorias",
    institucional: "Institucional",
    localizacao: "Localização & Zonas",
    atuacoes: "Campos de Atuação",
    cargos: "Cargos",
    financeiro: "Financeiro & Carnê",
    aparencia: "Aparência",
    salvar: "Salvar",
    salvando: "Salvando...",
    excluir: "Excluir",
    editar: "Editar",
    adicionar: "Adicionar",
    limpar: "Limpar",
    nomeIgreja: "Nome da Igreja",
    pastorLocal: "Pastor Local / Responsável",
    cnpj: "CNPJ",
    telefone: "Telefone",
    email: "E-mail de Contato",
    logo: "Logotipo da Igreja",
    logoSub: "Insira a URL de uma imagem válida (PNG, JPG) para cabeçalhos e relatórios.",
    enderecoLogradouro: "Endereço / Logradouro",
    numero: "Número",
    bairro: "Bairro",
    cidade: "Cidade",
    estado: "Estado (UF)",
    cep: "CEP",
    instrucoesCarne: "Instruções de Pagamento",
    localPagamento: "Local de Pagamento Padrão",
    formasPagamento: "Formas de Pagamento",
    aparenciaTitulo: "Preferências Visuais",
    aparenciaSub: "Personalize o tema, a cor principal de destaque e o idioma de exibição do sistema.",
    modoInterface: "Modo da Interface",
    claro: "Modo Claro",
    escuro: "Modo Escuro",
    corDestaque: "Cor de Destaque",
    idiomaSelecionado: "Idioma do Sistema",
    idiomaAjuda: "Selecione o idioma padrão para os menus e formulários.",
    selecioneCor: "Escolha uma cor de destaque para os botões e detalhes do sistema."
  },
  en: {
    configuracoes: "System Settings",
    subtitulo: "Manage institutional information, locations, roles, and financial parameters.",
    voltar: "Back to Dashboard",
    categorias: "Categories",
    institucional: "Institutional",
    localizacao: "Location & Zones",
    atuacoes: "Fields of Action",
    cargos: "Roles / Positions",
    financeiro: "Financial & Slip",
    aparencia: "Appearance",
    salvar: "Save",
    salvando: "Saving...",
    excluir: "Delete",
    editar: "Edit",
    adicionar: "Add",
    limpar: "Clear",
    nomeIgreja: "Church Name",
    pastorLocal: "Local Pastor / Responsible",
    cnpj: "CNPJ/Tax ID",
    telefone: "Phone Number",
    email: "Contact E-mail",
    logo: "Church Logo",
    logoSub: "Enter the URL of a valid image (PNG, JPG) for headers and reports.",
    enderecoLogradouro: "Address / Street",
    numero: "Number",
    bairro: "Neighborhood",
    cidade: "City",
    estado: "State/Province",
    cep: "ZIP Code",
    instrucoesCarne: "Payment Instructions",
    localPagamento: "Default Payment Place",
    formasPagamento: "Payment Methods",
    aparenciaTitulo: "Visual Preferences",
    aparenciaSub: "Personalize the theme, main accent color, and display language.",
    modoInterface: "Interface Mode",
    claro: "Light Mode",
    escuro: "Dark Mode",
    corDestaque: "Accent Color",
    idiomaSelecionado: "System Language",
    idiomaAjuda: "Select the default language for menus and forms.",
    selecioneCor: "Choose an accent color for buttons and system highlights."
  },
  es: {
    configuracoes: "Configuración del Sistema",
    subtitulo: "Administre la información institucional, ubicaciones, roles y parámetros financieros.",
    voltar: "Volver al Panel",
    categorias: "Categorías",
    institucional: "Institucional",
    localizacao: "Ubicación y Zonas",
    atuacoes: "Campos de Actuación",
    cargos: "Cargos",
    financeiro: "Financiero y Carnet",
    aparencia: "Apariencia",
    salvar: "Guardar",
    salvando: "Guardando...",
    excluir: "Eliminar",
    editar: "Editar",
    adicionar: "Agregar",
    limpar: "Limpiar",
    nomeIgreja: "Nombre de la Iglesia",
    pastorLocal: "Pastor Local / Responsable",
    cnpj: "CNPJ / Identificación",
    telefone: "Teléfono",
    email: "Correo de Contacto",
    logo: "Logotipo de la Iglesia",
    logoSub: "Ingrese la URL de una imagen válida (PNG, JPG) para encabezados e informes.",
    enderecoLogradouro: "Dirección / Calle",
    numero: "Número",
    bairro: "Barrio",
    cidade: "Ciudad",
    estado: "Estado",
    cep: "Código Postal",
    instrucoesCarne: "Instrucciones de Pago",
    localPagamento: "Lugar de Pago Predeterminado",
    formasPagamento: "Métodos de Pago",
    aparenciaTitulo: "Preferencias Visuales",
    aparenciaSub: "Personalice el tema, el color de acento principal y el idioma de visualización.",
    modoInterface: "Modo de Interfaz",
    claro: "Modo Claro",
    escuro: "Modo Oscuro",
    corDestaque: "Color de Acento",
    idiomaSelecionado: "Idioma del Sistema",
    idiomaAjuda: "Seleccione el idioma predeterminado para menús y formularios.",
    selecioneCor: "Elija un color de acento para los botones y elementos del sistema."
  }
};

export default function TelaConfiguracoes({ membroLogado, onFechar }) {
  const [zonas, setZonas] = useState([]);
  const [atuacoes, setAtuacoes] = useState([]);
  const [cargos, setCargos] = useState([]);
  const [novaZona, setNovaZona] = useState('');
  const [novaAtuacao, setNovaAtuacao] = useState('');
  const [novoCargo, setNovoCargo] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [formasPagamentoDisponiveis, setFormasPagamentoDisponiveis] = useState([]);
  const [novaFormaPagamento, setNovaFormaPagamento] = useState('');

  const [nomeIgreja, setNomeIgreja] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [endereco, setEndereco] = useState('');
  const [numero, setNumero] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('');
  const [estado, setEstado] = useState('');
  const [cep, setCep] = useState('');
  const [telefone, setTelefone] = useState('');
  const [emailContato, setEmailContato] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [carneInstrucoes, setCarneInstrucoes] = useState('');
  const [carneLocalPagamento, setCarneLocalPagamento] = useState('');
  const [salvandoIgreja, setSalvandoIgreja] = useState(false);
  const [pastorResponsavel, setPastorResponsavel] = useState('');

  // Novos estados para aprimoramento profissional
  const [abaAtiva, setAbaAtiva] = useState('institucional');
  const [mobileTelaAberta, setMobileTelaAberta] = useState(false);
  const [filtroZonas, setFiltroZonas] = useState('');
  const [filtroAtuacoes, setFiltroAtuacoes] = useState('');
  const [filtroCargos, setFiltroCargos] = useState('');
  const [filtroFormas, setFiltroFormas] = useState('');

  const [editandoId, setEditandoId] = useState(null);
  const [editandoTexto, setEditandoTexto] = useState('');

  // Aparência e preferências
  const [temaModo, setTemaModo] = useState('claro');
  const [temaAcento, setTemaAcento] = useState('azul');
  const [idioma, setIdioma] = useState('pt');
  const [badgeStatus, setBadgeStatus] = useState(() => getBadgePermissionStatus());
  const [badgeTestMsg, setBadgeTestMsg] = useState('');
  const [tempoExpiracaoMin, setTempoExpiracaoMin] = useState(() => obterTempoExpiracaoMin());
  const [msgExpiracao, setMsgExpiracao] = useState('');
  const [metaBiometria, setMetaBiometria] = useState(() => obterMetaBiometria());

  const emailContaAtual = (() => {
    if (membroLogado?.email) return String(membroLogado.email).trim().toLowerCase();
    try {
      const s = JSON.parse(localStorage.getItem('mibChurchSessao') || '{}');
      return String(s?.email || '').trim().toLowerCase();
    } catch {
      return '';
    }
  })();

  const [metaPin, setMetaPin] = useState(() => obterMetaPin(emailContaAtual));
  const [editandoPin, setEditandoPin] = useState(false);
  const [novoPin, setNovoPin] = useState('');
  const [confirmarPin, setConfirmarPin] = useState('');
  const [erroPin, setErroPin] = useState('');
  const [salvandoPin, setSalvandoPin] = useState(false);

  const handleSalvarPin = async (e) => {
    e.preventDefault();
    setErroPin('');
    const p1 = novoPin.replace(/\D/g, '');
    const p2 = confirmarPin.replace(/\D/g, '');
    if (p1.length !== PIN_TAMANHO) {
      return setErroPin(`Digite um PIN com exatamente ${PIN_TAMANHO} números.`);
    }
    if (p1 !== p2) {
      return setErroPin('Os dois PINs não coincidem.');
    }
    setSalvandoPin(true);
    try {
      const meta = await cadastrarPinBloqueio(emailContaAtual, p1);
      setMetaPin(meta);
      setNovoPin('');
      setConfirmarPin('');
      setEditandoPin(false);
      setMsgExpiracao('PIN de 6 dígitos salvo com sucesso! Use-o para desbloquear rapidamente este dispositivo.');
      setTimeout(() => setMsgExpiracao(''), 5000);
    } catch (err) {
      setErroPin(err?.message || 'Erro ao salvar PIN.');
    } finally {
      setSalvandoPin(false);
    }
  };

  const handleRemoverPin = () => {
    removerPinBloqueio();
    setMetaPin(obterMetaPin(emailContaAtual));
    setEditandoPin(false);
    setMsgExpiracao('PIN de desbloqueio removido deste dispositivo.');
    setTimeout(() => setMsgExpiracao(''), 4000);
  };

  const handleAlterarExpiracao = (minutos) => {
    const salvo = salvarTempoExpiracaoMin(minutos);
    setTempoExpiracaoMin(salvo);
    setMsgExpiracao(
      salvo > 0
        ? `Sessão configurada para expirar após ${formatarLabelExpiracao(salvo)} de inatividade (com aviso de 60s).`
        : 'Expiração automática por inatividade desativada neste dispositivo.'
    );
    setTimeout(() => setMsgExpiracao(''), 4500);
  };

  const handleRemoverBiometriaConfig = async () => {
    await removerBiometria();
    setMetaBiometria(null);
    setMsgExpiracao('Impressão digital removida deste dispositivo.');
    setTimeout(() => setMsgExpiracao(''), 4000);
  };

  const handleTestarBadge = async (numero) => {
    const perm = await requestBadgePermission();
    setBadgeStatus(getBadgePermissionStatus());
    await syncAndroidNotificationBadge(numero, {
      title: 'MIB Church - Alerta de Teste',
      body: `Você possui ${numero} alertas pendentes. O selo foi sincronizado com o ícone.`,
      renotify: true,
      silent: false
    });
    setBadgeTestMsg(`Badge definido para ${numero}! Uma notificação foi enviada e o selo ativado no ícone do aplicativo.`);
    setTimeout(() => setBadgeTestMsg(''), 6000);
  };

  const handleLimparBadge = async () => {
    await clearAppBadge();
    setBadgeTestMsg('Badge removido do ícone.');
    setTimeout(() => setBadgeTestMsg(''), 4000);
  };

  // Estados do Sistema de Logs
  const [logsAuditoria, setLogsAuditoria] = useState([]);
  const [logsSessoes, setLogsSessoes] = useState([]);
  const [carregandoLogs, setCarregandoLogs] = useState(false);
  const [subAbaLogs, setSubAbaLogs] = useState('auditoria');
  const [filtroAcaoAudit, setFiltroAcaoAudit] = useState('');
  const [filtroUsuarioAudit, setFiltroUsuarioAudit] = useState('');
  const [filtroTabelaAudit, setFiltroTabelaAudit] = useState('');
  const [modoVisualizacaoAudit, setModoVisualizacaoAudit] = useState('cards'); // 'cards' | 'tabela'
  const [logDetalhesExpandidoId, setLogDetalhesExpandidoId] = useState(null);

  const eAdminOuPastor = membroLogado?.permissao?.toLowerCase() === 'admin' || membroLogado?.permissao?.toLowerCase() === 'pastor';

  async function carregarDadosConfiguracao() {
    setCarregando(true);
    try {
      const { data: listZonas, error: erroZonas } = await supabase.from('zonas_moradia').select('*').order('nome');
      if (erroZonas) console.warn('Tabela "zonas_moradia" não encontrada. Veja DATABASE_SCHEMA.md');
      if (listZonas) setZonas(listZonas);

      const { data: listAtuacoes, error: erroAtuacoes } = await supabase.from('atuacoes').select('*').order('nome');
      if (erroAtuacoes) console.warn('Tabela "atuacoes" não encontrada. Veja DATABASE_SCHEMA.md');
      if (listAtuacoes) setAtuacoes(listAtuacoes);

      const { data: listCargos, error: erroCargos } = await supabase.from('cargos').select('*').order('nome');
      if (erroCargos) console.warn('Tabela "cargos" não encontrada.');
      if (listCargos) setCargos(listCargos);

      const { data: igr, error: erroIgreja } = await supabase.from('dados_igreja').select('*').eq('id', 1).single();
      if (erroIgreja) console.warn('Tabela "dados_igreja" não encontrada. Veja DATABASE_SCHEMA.md');
      if (igr) {
        setNomeIgreja(igr.nome_igreja || '');
        setCnpj(mascaraCNPJ(igr.cnpj || ''));
        setEndereco(igr.endereco || '');
        setNumero(igr.numero || '');
        setBairro(igr.bairro || '');
        setCidade(igr.cidade || '');
        setEstado(igr.estado || '');
        setCep(igr.cep || '');
        setTelefone(mascaraTelefone(igr.telefone || ''));
        setEmailContato(igr.email_contato || '');
        setLogoUrl(igr.logo_url || '');
        setCarneInstrucoes(igr.carne_instrucoes || '');
        setCarneLocalPagamento(igr.carne_local_pagamento || '');
        setPastorResponsavel(igr.pastor_responsavel || '');
      }
      const { data: listFormasPagamento, error: erroFormasPagamento } = await supabase.from('formas_pagamento_disponiveis').select('*').order('nome');
      if (erroFormasPagamento) console.warn('Tabela "formas_pagamento_disponiveis" não encontrada. Veja DATABASE_SCHEMA.md');
      if (listFormasPagamento) {
        setFormasPagamentoDisponiveis(listFormasPagamento);
      }
    } catch (err) {
      console.error('Erro ao carregar configurações:', err);
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregarDadosConfiguracao();
    const modo = localStorage.getItem('mib-theme-modo') || 'claro';
    const acento = localStorage.getItem('mib-theme-acento') || 'azul';
    const lang = localStorage.getItem('mib-language') || 'pt';
    setTemaModo(modo);
    setTemaAcento(acento);
    setIdioma(lang);

    const handleTemaAlterado = (e) => {
      if (e.detail?.modo) setTemaModo(e.detail.modo);
      if (e.detail?.acento) setTemaAcento(e.detail.acento);
    };
    window.addEventListener('mib-theme-changed', handleTemaAlterado);
    return () => window.removeEventListener('mib-theme-changed', handleTemaAlterado);
  }, []);

  const carregarLogsSistema = async () => {
    if (!eAdminOuPastor) return;
    setCarregandoLogs(true);
    try {
      // 1. Carrega logs de auditoria
      const { data: audit, error: errAudit } = await supabase
        .from('logs_sistema')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(250);
      if (!errAudit && audit) setLogsAuditoria(audit);

      // 2. Carrega logs de sessões
      const { data: sessoes, error: errSess } = await supabase
        .from('sessoes_sistema')
        .select('*')
        .order('ultimo_heartbeat', { ascending: false })
        .limit(250);
      if (!errSess && sessoes) setLogsSessoes(sessoes);
    } catch (err) {
      console.error('Erro ao carregar logs:', err);
    } finally {
      setCarregandoLogs(false);
    }
  };

  useEffect(() => {
    if (abaAtiva === 'logs') {
      carregarLogsSistema();
    }
  }, [abaAtiva]);

  const formatarTempoPermanencia = (segundos) => {
    if (segundos === null || segundos === undefined || segundos < 0) return '---';
    if (segundos < 60) return `${segundos}s`;
    const hrs = Math.floor(segundos / 3600);
    const mins = Math.floor((segundos % 3600) / 60);
    const parts = [];
    if (hrs > 0) parts.push(`${hrs}h`);
    if (mins > 0) parts.push(`${mins}m`);
    return parts.join(' ');
  };

  const formatarDataHora = (dataStr) => {
    if (!dataStr) return '---';
    return new Date(dataStr).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  async function handleSalvarDadosIgreja(e) {
    e.preventDefault();
    setSalvandoIgreja(true);
    try {
      const { error } = await supabase.from('dados_igreja').update({
        nome_igreja: nomeIgreja.trim(),
        cnpj: desmascararCNPJ(cnpj),
        endereco: endereco.trim(),
        numero: numero.trim(),
        bairro: bairro.trim(),
        cidade: cidade.trim(),
        estado: estado.trim(),
        cep: cep.trim(),
        telefone: desmascararTelefone(telefone),
        email_contato: emailContato.trim(),
        logo_url: logoUrl.trim(),
        carne_instrucoes: carneInstrucoes.trim(),
        carne_local_pagamento: carneLocalPagamento.trim(),
        pastor_responsavel: pastorResponsavel.trim(),
      }).eq('id', 1);
      if (error) throw error;
      window.alert('Dados salvos com sucesso.');
    } catch (err) {
      window.alert('Erro ao salvar dados: ' + err.message);
    } finally {
      setSalvandoIgreja(false);
    }
  }

  async function handleAdicionarZona(e) {
    e.preventDefault();
    if (!novaZona.trim()) return;
    setCarregando(true);
    const { error } = await supabase.from('zonas_moradia').insert([{ nome: novaZona.trim() }]);
    if (!error) {
      setNovaZona('');
      await carregarDadosConfiguracao();
    } else {
      window.alert('Erro: ' + error.message);
    }
    setCarregando(false);
  }

  async function handleAdicionarAtuacao(e) {
    e.preventDefault();
    if (!novaAtuacao.trim()) return;
    setCarregando(true);
    const { error } = await supabase.from('atuacoes').insert([{ nome: novaAtuacao.trim() }]);
    if (!error) {
      setNovaAtuacao('');
      await carregarDadosConfiguracao();
    } else {
      window.alert('Erro: ' + error.message);
    }
    setCarregando(false);
  }

  async function handleExcluirZona(id) {
    if (!(await window.confirmModal('Excluir Zona', 'Excluir esta zona?'))) return;
    await supabase.from('zonas_moradia').delete().eq('id', id);
    await carregarDadosConfiguracao();
  }

  async function handleExcluirAtuacao(id) {
    if (!(await window.confirmModal('Excluir Atuação', 'Excluir esta atuação?'))) return;
    await supabase.from('atuacoes').delete().eq('id', id);
    await carregarDadosConfiguracao();
  }

  async function handleAdicionarCargo(e) {
    e.preventDefault();
    if (!novoCargo.trim()) return;
    setCarregando(true);
    const { error } = await supabase.from('cargos').insert([{ nome: novoCargo.trim() }]);
    if (!error) {
      setNovoCargo('');
      await carregarDadosConfiguracao();
    } else {
      window.alert('Erro: ' + error.message);
    }
    setCarregando(false);
  }

  async function handleExcluirCargo(id) {
    if (!(await window.confirmModal('Excluir Cargo', 'Excluir este cargo? Membros vinculados a ele não serão afetados.'))) return;
    await supabase.from('cargos').delete().eq('id', id);
    await carregarDadosConfiguracao();
  }

  async function handleSalvarEdicaoCargo(id) {
    if (!editandoTexto.trim()) return;
    setCarregando(true);
    try {
      const { error } = await supabase.from('cargos').update({ nome: editandoTexto.trim() }).eq('id', id);
      if (error) throw error;
      setEditandoId(null);
      setEditandoTexto('');
      await carregarDadosConfiguracao();
    } catch (err) {
      window.alert('Erro ao atualizar cargo: ' + err.message);
    } finally {
      setCarregando(false);
    }
  }

  async function handleAdicionarFormaPagamento(e) {
    e.preventDefault();
    if (!novaFormaPagamento.trim()) return;
    setCarregando(true);
    const { error } = await supabase.from('formas_pagamento_disponiveis').insert([{ nome: novaFormaPagamento.trim() }]);
    if (!error) {
      setNovaFormaPagamento('');
      await carregarDadosConfiguracao();
    } else {
      window.alert('Erro: ' + error.message);
    }
    setCarregando(false);
  }

  async function handleExcluirFormaPagamento(id) {
    if (!(await window.confirmModal('Excluir Forma de Pagamento', 'Excluir esta forma de pagamento?'))) return;
    await supabase.from('formas_pagamento_disponiveis').delete().eq('id', id);
    await carregarDadosConfiguracao();
  }

  async function handleSalvarEdicaoZona(id) {
    if (!editandoTexto.trim()) return;
    setCarregando(true);
    try {
      const { error } = await supabase.from('zonas_moradia').update({ nome: editandoTexto.trim() }).eq('id', id);
      if (error) throw error;
      setEditandoId(null);
      setEditandoTexto('');
      await carregarDadosConfiguracao();
    } catch (err) {
      window.alert('Erro ao atualizar zona: ' + err.message);
    } finally {
      setCarregando(false);
    }
  }

  async function handleSalvarEdicaoAtuacao(id) {
    if (!editandoTexto.trim()) return;
    setCarregando(true);
    try {
      const { error } = await supabase.from('atuacoes').update({ nome: editandoTexto.trim() }).eq('id', id);
      if (error) throw error;
      setEditandoId(null);
      setEditandoTexto('');
      await carregarDadosConfiguracao();
    } catch (err) {
      window.alert('Erro ao atualizar atuação: ' + err.message);
    } finally {
      setCarregando(false);
    }
  }

  async function handleSalvarEdicaoFormaPagamento(id) {
    if (!editandoTexto.trim()) return;
    setCarregando(true);
    try {
      const { error } = await supabase.from('formas_pagamento_disponiveis').update({ nome: editandoTexto.trim() }).eq('id', id);
      if (error) throw error;
      setEditandoId(null);
      setEditandoTexto('');
      await carregarDadosConfiguracao();
    } catch (err) {
      window.alert('Erro ao atualizar forma de pagamento: ' + err.message);
    } finally {
      setCarregando(false);
    }
  }

  const handleAlterarAparencia = (modo, acento) => {
    setTemaModo(modo);
    setTemaAcento(acento);
    aplicarTema(modo, acento);
  };

  const handleAlterarIdioma = (lang) => {
    setIdioma(lang);
    localStorage.setItem('mib-language', lang);
  };

  const abasConfig = [
    {
      id: 'institucional',
      label: t[idioma].institucional,
      desc: 'Dados da igreja, logo e endereço',
      icon: Building2,
      corIcone: 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-200/70 dark:border-blue-800/60',
      corBordaHover: 'hover:border-blue-300 dark:hover:border-blue-600/70',
      badge: null,
    },
    {
      id: 'localizacao',
      label: t[idioma].localizacao,
      desc: 'Zonas de moradia e regiões',
      icon: MapPin,
      corIcone: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/60',
      corBordaHover: 'hover:border-emerald-300 dark:hover:border-emerald-600/70',
      badge: zonas.length > 0 ? String(zonas.length) : null,
    },
    {
      id: 'atuacoes',
      label: t[idioma].atuacoes,
      desc: 'Ministérios e áreas de serviço',
      icon: Briefcase,
      corIcone: 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200/70 dark:border-amber-800/60',
      corBordaHover: 'hover:border-amber-300 dark:hover:border-amber-600/70',
      badge: atuacoes.length > 0 ? String(atuacoes.length) : null,
    },
    {
      id: 'cargos',
      label: t[idioma].cargos,
      desc: 'Cargos e funções ministeriais',
      icon: Award,
      corIcone: 'bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 border-violet-200/70 dark:border-violet-800/60',
      corBordaHover: 'hover:border-violet-300 dark:hover:border-violet-600/70',
      badge: cargos.length > 0 ? String(cargos.length) : null,
    },
    {
      id: 'financeiro',
      label: t[idioma].financeiro,
      desc: 'Pagamentos e regras de carnê',
      icon: CreditCard,
      corIcone: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 border-cyan-200/70 dark:border-cyan-800/60',
      corBordaHover: 'hover:border-cyan-300 dark:hover:border-cyan-600/70',
      badge: formasPagamentoDisponiveis.length > 0 ? String(formasPagamentoDisponiveis.length) : null,
    },
    {
      id: 'aparencia',
      label: t[idioma].aparencia,
      desc: 'Tema, cor, idioma e alertas',
      icon: Palette,
      corIcone: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200/70 dark:border-rose-800/60',
      corBordaHover: 'hover:border-rose-300 dark:hover:border-rose-600/70',
      badge: null,
    },
    {
      id: 'carteirinha',
      label: 'Carteirinha',
      desc: 'Editor visual de layout e fontes',
      icon: CreditCard,
      corIcone: 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border-sky-200/70 dark:border-sky-800/60',
      corBordaHover: 'hover:border-sky-300 dark:hover:border-sky-600/70',
      badge: null,
    },
    ...(eAdminOuPastor
      ? [
          {
            id: 'whatsapp',
            label: 'WhatsApp Automático',
            desc: 'Servidor próprio, recibos em PDF e avisos',
            icon: Smartphone,
            corIcone: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/60',
            corBordaHover: 'hover:border-emerald-300 dark:hover:border-emerald-600/70',
            badge: null,
          },
          {
            id: 'agente_api',
            label: 'Agente IA / API',
            desc: 'Chave para Muse, WhatsApp e módulos autorizados',
            icon: Bot,
            corIcone: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-indigo-200/70 dark:border-indigo-800/60',
            corBordaHover: 'hover:border-indigo-300 dark:hover:border-indigo-600/70',
            badge: null,
          },
        ]
      : []),
    ...(eAdminOuPastor
      ? [
          {
            id: 'logs',
            label: 'Logs do Sistema',
            desc: 'Auditoria e sessões ativas',
            icon: Activity,
            corIcone: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-indigo-200/70 dark:border-indigo-800/60',
            corBordaHover: 'hover:border-indigo-300 dark:hover:border-indigo-600/70',
            badge: null,
          },
        ]
      : []),
  ];

  const abaAtualObj = abasConfig.find((a) => a.id === abaAtiva) || abasConfig[0];

  return (
    <div className="w-full space-y-4 pb-12">
      <div className={mobileTelaAberta ? 'hidden md:block' : 'block'}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-transparent">
          <div className="flex items-center justify-center sm:justify-start gap-2">
            <h2 className="text-lg sm:text-2xl font-black tracking-tight text-slate-800 dark:text-white">
              {t[idioma].configuracoes}
            </h2>
            <InfoTooltipButton texto={t[idioma].subtitulo} size={16} align="responsive" />
          </div>
          <div className="flex justify-center sm:justify-end shrink-0">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] hover:bg-slate-50 dark:hover:bg-[#1c2b4a] text-slate-700 dark:text-slate-200 text-xs font-semibold shadow-3xs cursor-pointer transition-all active:scale-95"
            >
              {t[idioma].voltar}
            </button>
          </div>
        </div>
      </div>

      {/* ── HUB MOBILE: GRADE DE BOTÕES QUADRADOS ESTÁTICOS (SEM SCROLL HORIZONTAL) ── */}
      {!mobileTelaAberta && (
        <div className="md:hidden grid grid-cols-2 gap-3.5 animate-in fade-in duration-200">
          {abasConfig.map((tab) => {
            const Icone = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAbaAtiva(tab.id);
                  setEditandoId(null);
                  setEditandoTexto('');
                  setMobileTelaAberta(true);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`group relative aspect-square p-4 rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-sm hover:shadow-md transition-all duration-200 active:scale-[0.97] flex flex-col justify-between text-left overflow-hidden cursor-pointer ${tab.corBordaHover}`}
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${tab.corIcone}`}>
                    <Icone size={22} />
                  </div>
                  {tab.badge && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 dark:bg-[#131d31] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-[#2b3954] tabular-nums">
                      {tab.badge}
                    </span>
                  )}
                </div>

                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 leading-tight line-clamp-2">
                    {tab.label}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                    {tab.desc}
                  </p>
                </div>

                <div className="flex items-center justify-end w-full pt-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 opacity-80 group-hover:opacity-100">
                    Abrir
                    <ArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ── BARRA DE RETORNO MOBILE (QUANDO UMA PÁGINA ESTÁ ABERTA) ── */}
      {mobileTelaAberta && abaAtualObj && (
        <div className="md:hidden flex items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-xs animate-in fade-in duration-200">
          <button
            type="button"
            onClick={() => {
              setMobileTelaAberta(false);
              setEditandoId(null);
              setEditandoTexto('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#131d31] hover:bg-slate-200/80 dark:hover:bg-[#1c2b4a] border border-slate-200/80 dark:border-[#2b3954] text-slate-700 dark:text-slate-200 text-xs font-extrabold transition active:scale-95 cursor-pointer shrink-0"
          >
            <ChevronLeft size={16} />
            <span>Configurações</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${abaAtualObj.corIcone}`}>
              <abaAtualObj.icon size={16} />
            </div>
            <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
              {abaAtualObj.label}
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] lg:grid-cols-[260px_1fr] gap-6 items-start">
        {/* PLACEHOLDER DE ESPAÇO PARA O MENU FIXO À ESQUERDA (DESKTOP) */}
        <div className="hidden md:block pointer-events-none" aria-hidden="true" />

        {/* NAVEGAÇÃO POR ABAS - Menu fixo no desktop alinhado ao topo do conteúdo */}
        <div className="hidden md:block fixed left-20 top-[116px] z-30 w-[240px] lg:w-[260px] max-h-[calc(100vh-8rem)] overflow-y-auto scrollbar-none bg-white/95 dark:bg-[#17223b]/95 backdrop-blur-md border border-slate-200/80 dark:border-[#2b3954] rounded-2xl p-2.5 shadow-md space-y-1">
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest px-3.5 py-2">
            {t[idioma].categorias}
          </p>
          <div className="flex flex-col gap-1.5">
            {abasConfig.map((tab) => {
              const Icone = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setAbaAtiva(tab.id);
                    setEditandoId(null);
                    setEditandoTexto('');
                  }}
                  className={`flex items-center justify-between gap-2.5 py-2.5 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer select-none w-full ${
                    abaAtiva === tab.id
                      ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                      : 'text-slate-650 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1c2b4a] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icone size={16} className="shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {tab.badge && (
                    <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums ${
                      abaAtiva === tab.id
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-[#131d31] text-slate-500 dark:text-slate-400'
                    }`}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* PAINEL DE CONTEÚDO (no mobile aparece apenas quando uma categoria é clicada) */}
        <div className={`${mobileTelaAberta ? 'block' : 'hidden md:block'} min-w-0 space-y-4`}>

          {/* ── ABA 1: INSTITUCIONAL ── */}
          {abaAtiva === 'institucional' && (
            <Card className="p-0 border border-slate-100 rounded-2xl shadow-3xs overflow-hidden">
              <CardHeader
                titulo={t[idioma].institucional}
                subtitulo="Informações gerais e identidade visual da igreja para relatórios e recibos."
              />
              <div className="p-5 border-t border-slate-50 bg-slate-50/10">

                {/* PREVIEW DO LOGOTIPO */}
                <div className="mb-6 p-4 sm:p-5 bg-white dark:bg-[#131d31] border border-slate-100 dark:border-[#24334f] rounded-2xl flex flex-col sm:flex-row items-center gap-5 shadow-3xs">
                  <div className="min-w-[104px] min-h-[104px] max-w-full sm:max-w-[260px] p-3 rounded-2xl border border-slate-200/80 dark:border-[#2b3954] bg-slate-50 dark:bg-[#0b1329] flex items-center justify-center shrink-0 shadow-3xs">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt="Logo da Igreja"
                        className="max-h-28 sm:max-h-32 max-w-[220px] sm:max-w-[236px] w-auto h-auto object-contain"
                      />
                    ) : (
                      <Building2 size={32} className="text-slate-400" />
                    )}
                  </div>
                  <div className="text-center sm:text-left space-y-1 flex-1 min-w-0 w-full">
                    <h4 className="font-extrabold text-slate-800 dark:text-slate-100 text-xs">{t[idioma].logo}</h4>
                    <p className="text-[10px] text-slate-400 font-medium">{t[idioma].logoSub}</p>
                    <input
                      type="url"
                      placeholder="https://exemplo.com/logo.png"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      className="w-full mt-1.5 px-3 py-2 border border-slate-200 dark:border-[#2b3954] rounded-xl text-xs bg-white dark:bg-[#0b1329] text-slate-800 dark:text-slate-100 focus:ring-1 focus:ring-slate-900 dark:focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* FORMULÁRIO INSTITUCIONAL */}
                <form onSubmit={handleSalvarDadosIgreja} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].nomeIgreja}</label>
                      <input
                        type="text"
                        required
                        placeholder={t[idioma].nomeIgreja}
                        value={nomeIgreja}
                        onChange={(e) => setNomeIgreja(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].pastorLocal}</label>
                      <input
                        type="text"
                        placeholder={t[idioma].pastorLocal}
                        value={pastorResponsavel}
                        onChange={(e) => setPastorResponsavel(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].cnpj}</label>
                      <input
                        type="text"
                        placeholder="00.000.000/0000-00"
                        value={cnpj}
                        onChange={(e) => setCnpj(mascaraCNPJ(e.target.value))}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].telefone}</label>
                      <input
                        type="text"
                        placeholder="(00) 00000-0000"
                        value={telefone}
                        onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].email}</label>
                    <input
                      type="email"
                      placeholder="contato@igreja.com"
                      value={emailContato}
                      onChange={(e) => setEmailContato(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={salvandoIgreja}
                    className="w-full sm:w-auto px-4 py-2 bg-slate-900 hover:bg-slate-850 text-white rounded-xl text-xs font-bold shadow-sm transition-all ml-auto block cursor-pointer select-none active:scale-98"
                  >
                    {salvandoIgreja ? t[idioma].salvando : t[idioma].salvar}
                  </button>
                </form>
              </div>
            </Card>
          )}

          {/* ── ABA 2: LOCALIZAÇÃO & ZONAS ── */}
          {abaAtiva === 'localizacao' && (
            <div className="space-y-5">
              {/* ENDEREÇO SEDE */}
              <Card className="p-0 border border-slate-100 rounded-2xl shadow-3xs overflow-hidden">
                <CardHeader
                  titulo="Endereço do Templo Local"
                  subtitulo="Localização física principal da igreja."
                />
                <form onSubmit={handleSalvarDadosIgreja} className="p-5 border-t border-slate-50 bg-slate-50/10 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-9 space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].enderecoLogradouro}</label>
                      <input
                        type="text"
                        placeholder="Rua, Avenida, Praça..."
                        value={endereco}
                        onChange={(e) => setEndereco(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].numero}</label>
                      <input
                        type="text"
                        placeholder="Ex: 123"
                        value={numero}
                        onChange={(e) => setNumero(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].bairro}</label>
                      <input
                        type="text"
                        placeholder="Bairro"
                        value={bairro}
                        onChange={(e) => setBairro(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].cidade}</label>
                      <input
                        type="text"
                        placeholder="Cidade"
                        value={cidade}
                        onChange={(e) => setCidade(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].estado}</label>
                      <input
                        type="text"
                        placeholder="SP"
                        maxLength={2}
                        value={estado}
                        onChange={(e) => setEstado(e.target.value.toUpperCase())}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].cep}</label>
                      <input
                        type="text"
                        placeholder="00000-000"
                        value={cep}
                        onChange={(e) => setCep(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={salvandoIgreja}
                    className="w-full sm:w-auto px-4 py-2 bg-slate-900 hover:bg-slate-850 text-white rounded-xl text-xs font-bold shadow-sm transition-all ml-auto block cursor-pointer select-none active:scale-98"
                  >
                    {salvandoIgreja ? t[idioma].salvando : t[idioma].salvar}
                  </button>
                </form>
              </Card>

              {/* ZONAS GEOGRÁFICAS */}
              <Card className="p-0 border border-slate-100 rounded-2xl shadow-3xs overflow-hidden">
                <CardHeader
                  titulo={`Zonas Geográficas (${zonas.length})`}
                  subtitulo="Mapeamento de regiões para organizar membros e células."
                />

                {/* Form Adicionar Zona */}
                <form onSubmit={handleAdicionarZona} className="p-4 border-t border-slate-50 bg-slate-50/20 flex gap-2">
                  <input
                    type="text"
                    placeholder="Ex: Zona Leste, Região Central..."
                    value={novaZona}
                    onChange={(e) => setNovaZona(e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none bg-white"
                    disabled={carregando}
                  />
                  <button
                    type="submit"
                    disabled={carregando || !novaZona.trim()}
                    className="px-4 py-2 bg-slate-900 dark:bg-blue-600 hover:bg-slate-850 dark:hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-sm disabled:bg-slate-300 dark:disabled:bg-[#1c2b4a] dark:disabled:text-slate-500 dark:disabled:border dark:disabled:border-[#2b3954] disabled:cursor-not-allowed transition-all shrink-0 cursor-pointer select-none active:scale-95"
                  >
                    + {t[idioma].adicionar}
                  </button>
                </form>

                {/* Filtro interno */}
                {zonas.length > 0 && (
                  <div className="px-4 py-2 bg-white border-b border-slate-100 flex items-center gap-2">
                    <Search size={14} className="text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Pesquisar zona..."
                      value={filtroZonas}
                      onChange={(e) => setFiltroZonas(e.target.value)}
                      className="w-full text-xs text-slate-700 bg-transparent border-none focus:outline-none focus:ring-0 py-1"
                    />
                    {filtroZonas && (
                      <button
                        type="button"
                        onClick={() => setFiltroZonas('')}
                        className="text-[10px] text-slate-450 hover:text-slate-750 font-bold uppercase shrink-0"
                      >
                        {t[idioma].limpar}
                      </button>
                    )}
                  </div>
                )}

                {/* Lista de zonas */}
                <div className="divide-y divide-slate-100 dark:divide-[#24334f] max-h-60 overflow-y-auto bg-white dark:bg-[#17223b]">
                  {(() => {
                    const filtradas = zonas.filter(z => z.nome.toLowerCase().includes((filtroZonas || '').toLowerCase()));
                    if (filtradas.length === 0) {
                      return <p className="p-4 text-xs text-slate-450 italic text-center">Nenhuma zona encontrada.</p>;
                    }
                    return filtradas.map((z) => (
                      <div key={z.id} className="px-4 py-3 flex justify-between items-center text-xs group hover:bg-slate-50/50 dark:hover:bg-[#1c2b4a]/70 transition-colors">
                        {editandoId === z.id ? (
                          <div className="flex items-center gap-2 flex-1 mr-3">
                            <input
                              type="text"
                              value={editandoTexto}
                              onChange={(e) => setEditandoTexto(e.target.value)}
                              className="flex-1 px-2.5 py-1 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSalvarEdicaoZona(z.id)}
                              className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                              title={t[idioma].salvar}
                            >
                              <Check size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditandoId(null); setEditandoTexto(''); }}
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded-md transition-colors"
                              title="Cancelar"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="font-medium text-slate-700">{z.nome}</span>
                            <div className="flex items-center gap-1 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => { setEditandoId(z.id); setEditandoTexto(z.nome); }}
                                className="px-2.5 py-1 text-slate-555 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#24375c] rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1"
                              >
                                <Edit2 size={12} /> {t[idioma].editar}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExcluirZona(z.id)}
                                className="px-2.5 py-1 text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1"
                              >
                                <Trash2 size={12} /> {t[idioma].excluir}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ));
                  })()}
                </div>
              </Card>
            </div>
          )}

          {/* ── ABA 3: CAMPOS DE ATUAÇÃO ── */}
          {abaAtiva === 'atuacoes' && (
            <Card className="p-0 border border-slate-100 rounded-2xl shadow-3xs overflow-hidden">
              <CardHeader
                titulo={`${t[idioma].atuacoes} (${atuacoes.length})`}
                subtitulo="Gerencie as áreas ministeriais onde os membros da igreja atuarão."
              />

              {/* Form Adicionar Atuação */}
              <form onSubmit={handleAdicionarAtuacao} className="p-4 border-t border-slate-50 bg-slate-50/20 flex gap-2">
                <input
                  type="text"
                  placeholder="Ex: Diaconia, Ministério Infantil, Recepção..."
                  value={novaAtuacao}
                  onChange={(e) => setNovaAtuacao(e.target.value)}
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none bg-white"
                  disabled={carregando}
                />
                <button
                  type="submit"
                  disabled={carregando || !novaAtuacao.trim()}
                  className="px-4 py-2 bg-slate-900 dark:bg-blue-600 hover:bg-slate-850 dark:hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-sm disabled:bg-slate-300 dark:disabled:bg-[#1c2b4a] dark:disabled:text-slate-500 dark:disabled:border dark:disabled:border-[#2b3954] disabled:cursor-not-allowed transition-all shrink-0 cursor-pointer select-none active:scale-95"
                >
                  + {t[idioma].adicionar}
                </button>
              </form>

              {/* Filtro interno */}
              {atuacoes.length > 0 && (
                <div className="px-4 py-2 bg-white border-b border-slate-100 flex items-center gap-2">
                  <Search size={14} className="text-slate-400 shrink-0" />
                  <input
                    type="text"
                    placeholder="Pesquisar atuação..."
                    value={filtroAtuacoes}
                    onChange={(e) => setFiltroAtuacoes(e.target.value)}
                    className="w-full text-xs text-slate-700 bg-transparent border-none focus:outline-none focus:ring-0 py-1"
                  />
                  {filtroAtuacoes && (
                    <button
                      type="button"
                      onClick={() => setFiltroAtuacoes('')}
                      className="text-[10px] text-slate-450 hover:text-slate-750 font-bold uppercase shrink-0"
                    >
                      {t[idioma].limpar}
                    </button>
                  )}
                </div>
              )}

              {/* Lista de atuações */}
              <div className="divide-y divide-slate-100 dark:divide-[#24334f] max-h-96 overflow-y-auto bg-white dark:bg-[#17223b]">
                {(() => {
                  const filtradas = atuacoes.filter(a => a.nome.toLowerCase().includes((filtroAtuacoes || '').toLowerCase()));
                  if (filtradas.length === 0) {
                    return <p className="p-4 text-xs text-slate-450 italic text-center">Nenhuma atuação encontrada.</p>;
                  }
                  return filtradas.map((a) => (
                    <div key={a.id} className="px-4 py-3 flex justify-between items-center text-xs group hover:bg-slate-50/50 dark:hover:bg-[#1c2b4a]/70 transition-colors">
                      {editandoId === a.id ? (
                        <div className="flex items-center gap-2 flex-1 mr-3">
                          <input
                            type="text"
                            value={editandoTexto}
                            onChange={(e) => setEditandoTexto(e.target.value)}
                            className="flex-1 px-2.5 py-1 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSalvarEdicaoAtuacao(a.id)}
                            className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                            title={t[idioma].salvar}
                          >
                            <Check size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => { setEditandoId(null); setEditandoTexto(''); }}
                            className="p-1 text-slate-500 hover:bg-slate-100 rounded-md transition-colors"
                            title="Cancelar"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="font-medium text-slate-700">{a.nome}</span>
                          <div className="flex items-center gap-1 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => { setEditandoId(a.id); setEditandoTexto(a.nome); }}
                              className="px-2.5 py-1 text-slate-555 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#24375c] rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1"
                            >
                              <Edit2 size={12} /> {t[idioma].editar}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExcluirAtuacao(a.id)}
                              className="px-2.5 py-1 text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1"
                            >
                              <Trash2 size={12} /> {t[idioma].excluir}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ));
                })()}
              </div>
            </Card>
          )}

          {/* ── ABA CARGOS ── */}
          {abaAtiva === 'cargos' && (
            <Card className="p-0 border border-slate-100 rounded-2xl shadow-3xs overflow-hidden">
              <CardHeader
                titulo={`${t[idioma].cargos} (${cargos.length})`}
                subtitulo="Gerencie os cargos eclesiásticos e funções disponíveis para os membros."
              />

              {/* Form Adicionar Cargo */}
              <form onSubmit={handleAdicionarCargo} className="p-4 border-t border-slate-50 bg-slate-50/20 flex gap-2">
                <input
                  type="text"
                  placeholder="Ex: Diácono, Presbítero, Missionário..."
                  value={novoCargo}
                  onChange={(e) => setNovoCargo(e.target.value)}
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none bg-white"
                  disabled={carregando}
                />
                <button
                  type="submit"
                  disabled={carregando || !novoCargo.trim()}
                  className="px-4 py-2 bg-slate-900 dark:bg-blue-600 hover:bg-slate-850 dark:hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-sm disabled:bg-slate-300 dark:disabled:bg-[#1c2b4a] dark:disabled:text-slate-500 dark:disabled:border dark:disabled:border-[#2b3954] disabled:cursor-not-allowed transition-all shrink-0 cursor-pointer select-none active:scale-95"
                >
                  + {t[idioma].adicionar}
                </button>
              </form>

              {/* Filtro interno */}
              {cargos.length > 0 && (
                <div className="px-4 py-2 bg-white border-b border-slate-100 flex items-center gap-2">
                  <Search size={14} className="text-slate-400 shrink-0" />
                  <input
                    type="text"
                    placeholder="Pesquisar cargo..."
                    value={filtroCargos}
                    onChange={(e) => setFiltroCargos(e.target.value)}
                    className="w-full text-xs text-slate-700 bg-transparent border-none focus:outline-none focus:ring-0 py-1"
                  />
                  {filtroCargos && (
                    <button
                      type="button"
                      onClick={() => setFiltroCargos('')}
                      className="text-[10px] text-slate-450 hover:text-slate-750 font-bold uppercase shrink-0"
                    >
                      {t[idioma].limpar}
                    </button>
                  )}
                </div>
              )}

              {/* Lista de cargos */}
              <div className="divide-y divide-slate-100 dark:divide-[#24334f] max-h-96 overflow-y-auto bg-white dark:bg-[#17223b]">
                {(() => {
                  const filtrados = cargos.filter(c => c.nome.toLowerCase().includes((filtroCargos || '').toLowerCase()));
                  if (filtrados.length === 0) {
                    return <p className="p-4 text-xs text-slate-450 italic text-center">Nenhum cargo encontrado.</p>;
                  }
                  return filtrados.map((c) => (
                    <div key={c.id} className="px-4 py-3 flex justify-between items-center text-xs group hover:bg-slate-50/50 dark:hover:bg-[#1c2b4a]/70 transition-colors">
                      {editandoId === c.id ? (
                        <div className="flex items-center gap-2 flex-1 mr-3">
                          <input
                            type="text"
                            value={editandoTexto}
                            onChange={(e) => setEditandoTexto(e.target.value)}
                            className="flex-1 px-2.5 py-1 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSalvarEdicaoCargo(c.id)}
                            className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                            title={t[idioma].salvar}
                          >
                            <Check size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => { setEditandoId(null); setEditandoTexto(''); }}
                            className="p-1 text-slate-500 hover:bg-slate-100 rounded-md transition-colors"
                            title="Cancelar"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="font-medium text-slate-700">{c.nome}</span>
                          <div className="flex items-center gap-1 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => { setEditandoId(c.id); setEditandoTexto(c.nome); }}
                              className="px-2.5 py-1 text-slate-555 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#24375c] rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1"
                            >
                              <Edit2 size={12} /> {t[idioma].editar}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExcluirCargo(c.id)}
                              className="px-2.5 py-1 text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1"
                            >
                              <Trash2 size={12} /> {t[idioma].excluir}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ));
                })()}
              </div>
            </Card>
          )}

          {/* ── ABA 4: FINANCEIRO & CARNÊ ── */}
          {abaAtiva === 'financeiro' && (
            <div className="space-y-5">
              {/* CONFIG CARNÊ */}
              <Card className="p-0 border border-slate-100 rounded-2xl shadow-3xs overflow-hidden">
                <CardHeader
                  titulo="Configurações do Carnê"
                  subtitulo="Defina as instruções de pagamento e o local padrão para os boletos/carnês."
                />
                <form onSubmit={handleSalvarDadosIgreja} className="p-5 border-t border-slate-50 bg-slate-50/10 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].instrucoesCarne}</label>
                    <textarea
                      placeholder="Ex: Instruções de multa, regras de depósito ou chaves PIX para pagamento..."
                      value={carneInstrucoes}
                      onChange={(e) => setCarneInstrucoes(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none bg-white resize-none"
                      rows="4"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">{t[idioma].localPagamento}</label>
                    <input
                      type="text"
                      placeholder="Ex: PIX ou Secretaria da Igreja"
                      value={carneLocalPagamento}
                      onChange={(e) => setCarneLocalPagamento(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={salvandoIgreja}
                    className="w-full sm:w-auto px-4 py-2 bg-slate-900 hover:bg-slate-850 text-white rounded-xl text-xs font-bold shadow-sm transition-all ml-auto block cursor-pointer select-none active:scale-98"
                  >
                    {salvandoIgreja ? t[idioma].salvando : t[idioma].salvar}
                  </button>
                </form>
              </Card>

              {/* FORMAS DE PAGAMENTO */}
              <Card className="p-0 border border-slate-100 rounded-2xl shadow-3xs overflow-hidden">
                <CardHeader
                  titulo={`${t[idioma].formasPagamento} (${formasPagamentoDisponiveis.length})`}
                  subtitulo="Opções de liquidação nas inscrições e eventos pagos."
                />

                {/* Form Adicionar Forma */}
                <form onSubmit={handleAdicionarFormaPagamento} className="p-4 border-t border-slate-50 bg-slate-50/20 flex gap-2">
                  <input
                    type="text"
                    placeholder="Ex: PIX, Transferência, Dinheiro..."
                    value={novaFormaPagamento}
                    onChange={(e) => setNovaFormaPagamento(e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-slate-900 focus:outline-none bg-white"
                    disabled={carregando}
                  />
                  <button
                    type="submit"
                    disabled={carregando || !novaFormaPagamento.trim()}
                    className="px-4 py-2 bg-slate-900 dark:bg-blue-600 hover:bg-slate-850 dark:hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-sm disabled:bg-slate-300 dark:disabled:bg-[#1c2b4a] dark:disabled:text-slate-500 dark:disabled:border dark:disabled:border-[#2b3954] disabled:cursor-not-allowed transition-all shrink-0 cursor-pointer select-none active:scale-95"
                  >
                    + {t[idioma].adicionar}
                  </button>
                </form>

                {/* Filtro interno */}
                {formasPagamentoDisponiveis.length > 0 && (
                  <div className="px-4 py-2 bg-white border-b border-slate-100 flex items-center gap-2">
                    <Search size={14} className="text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Pesquisar forma..."
                      value={filtroFormas}
                      onChange={(e) => setFiltroFormas(e.target.value)}
                      className="w-full text-xs text-slate-700 bg-transparent border-none focus:outline-none focus:ring-0 py-1"
                    />
                    {filtroFormas && (
                      <button
                        type="button"
                        onClick={() => setFiltroFormas('')}
                        className="text-[10px] text-slate-450 hover:text-slate-750 font-bold uppercase shrink-0"
                      >
                        {t[idioma].limpar}
                      </button>
                    )}
                  </div>
                )}

                {/* Lista de formas */}
                <div className="divide-y divide-slate-100 dark:divide-[#24334f] max-h-60 overflow-y-auto bg-white dark:bg-[#17223b]">
                  {(() => {
                    const filtradas = formasPagamentoDisponiveis.filter(f => f.nome.toLowerCase().includes((filtroFormas || '').toLowerCase()));
                    if (filtradas.length === 0) {
                      return <p className="p-4 text-xs text-slate-450 italic text-center">Nenhuma forma encontrada.</p>;
                    }
                    return filtradas.map((f) => (
                      <div key={f.id} className="px-4 py-3 flex justify-between items-center text-xs group hover:bg-slate-50/50 dark:hover:bg-[#1c2b4a]/70 transition-colors">
                        {editandoId === f.id ? (
                          <div className="flex items-center gap-2 flex-1 mr-3">
                            <input
                              type="text"
                              value={editandoTexto}
                              onChange={(e) => setEditandoTexto(e.target.value)}
                              className="flex-1 px-2.5 py-1 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSalvarEdicaoFormaPagamento(f.id)}
                              className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                              title={t[idioma].salvar}
                            >
                              <Check size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditandoId(null); setEditandoTexto(''); }}
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded-md transition-colors"
                              title="Cancelar"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="font-medium text-slate-700">{f.nome}</span>
                            <div className="flex items-center gap-1 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => { setEditandoId(f.id); setEditandoTexto(f.nome); }}
                                className="px-2.5 py-1 text-slate-555 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#24375c] rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1"
                              >
                                <Edit2 size={12} /> {t[idioma].editar}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExcluirFormaPagamento(f.id)}
                                className="px-2.5 py-1 text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1"
                              >
                                <Trash2 size={12} /> {t[idioma].excluir}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ));
                  })()}
                </div>
              </Card>
            </div>
          )}

          {/* ── ABA 5: APARÊNCIA ── */}
          {abaAtiva === 'aparencia' && (
            <Card className="p-0 border border-slate-100 rounded-2xl shadow-3xs overflow-hidden">
              <CardHeader
                titulo={t[idioma].aparenciaTitulo}
                subtitulo={t[idioma].aparenciaSub}
              />
              <div className="p-5 border-t border-slate-50 bg-slate-50/10 space-y-6">

                {/* MODO DA INTERFACE (CLARO / ESCURO) */}
                <div className="space-y-3">
                  <h4 className="font-extrabold text-slate-800 text-xs flex items-center gap-1.5 animate-in slide-in-from-top-1 duration-200">
                    {temaModo === 'claro' ? <Sun size={15} className="text-warning" /> : <Moon size={15} className="text-blue-400" />}
                    {t[idioma].modoInterface}
                  </h4>
                  <div className="grid grid-cols-2 gap-3 max-w-sm">
                    <button
                      type="button"
                      onClick={() => handleAlterarAparencia('claro', temaAcento)}
                      className={`py-3 px-4 border rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 ${temaModo === 'claro'
                          ? 'bg-slate-900 border-slate-900 text-white shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      <Sun size={14} />
                      {t[idioma].claro}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAlterarAparencia('escuro', temaAcento)}
                      className={`py-3 px-4 border rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 ${temaModo === 'escuro'
                          ? 'bg-slate-900 border-slate-900 text-white shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      <Moon size={14} />
                      {t[idioma].escuro}
                    </button>
                  </div>
                </div>

                {/* PALETA DE CORES DE ACENTO */}
                <div className="space-y-3 border-t border-slate-100 pt-5">
                  <h4 className="font-extrabold text-slate-800 text-xs flex items-center gap-1.5">
                    <Palette size={15} className="text-indigo-500" />
                    {t[idioma].corDestaque}
                  </h4>
                  <p className="text-[10px] text-slate-400 font-medium">{t[idioma].selecioneCor}</p>
                  <div className="flex flex-wrap gap-4 pt-1.5 animate-in fade-in duration-300">
                    {[
                      { id: 'azul', name: 'Classic Blue', color: 'bg-[#202046]', border: 'border-[#202046]' },
                      { id: 'esmeralda', name: 'Emerald Teal', color: 'bg-[#0f766e]', border: 'border-[#0f766e]' },
                      { id: 'roxo', name: 'Deep Purple', color: 'bg-[#6b21a8]', border: 'border-[#6b21a8]' },
                      { id: 'slate', name: 'Slate Gray', color: 'bg-[#334155]', border: 'border-[#334155]' }
                    ].map((acento) => (
                      <button
                        key={acento.id}
                        type="button"
                        onClick={() => handleAlterarAparencia(temaModo, acento.id)}
                        className={`flex items-center gap-2 py-2 px-3 border rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer bg-white ${temaAcento === acento.id
                            ? `${acento.border} text-slate-900 ring-2 ring-offset-2 ring-slate-400`
                            : 'border-slate-200 text-slate-650 hover:bg-slate-50'
                          }`}
                      >
                        <span className={`w-3.5 h-3.5 rounded-full ${acento.color} inline-block shadow-3xs`} />
                        {acento.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* IDIOMA DO SISTEMA */}
                <div className="space-y-3 border-t border-slate-100 pt-5">
                  <h4 className="font-extrabold text-slate-800 text-xs flex items-center gap-1.5">
                    <Globe size={15} className="text-emerald-500" />
                    {t[idioma].idiomaSelecionado}
                  </h4>
                  <p className="text-[10px] text-slate-400 font-medium">{t[idioma].idiomaAjuda}</p>
                  <div className="max-w-xs">
                    <select
                      value={idioma}
                      onChange={(e) => handleAlterarIdioma(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                    >
                      <option value="pt">🇧🇷 Português (Brasil)</option>
                      <option value="en">🇺🇸 English (United States)</option>
                      <option value="es">🇪🇸 Español (España)</option>
                    </select>
                  </div>
                </div>

                {/* NOTIFICAÇÕES E BADGES NO ÍCONE DO CELULAR (PWA) */}
                <div className="space-y-3 border-t border-slate-100 pt-5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-extrabold text-slate-800 text-xs flex items-center gap-1.5">
                      <Bell size={15} className="text-blue-600" />
                      Badges e Notificações no Ícone do Celular
                    </h4>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      badgeStatus === 'granted' 
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : badgeStatus === 'denied'
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : 'bg-amber-50 border-amber-200 text-amber-700'
                    }`}>
                      {badgeStatus === 'granted' ? '✓ Notificações Permitidas' : badgeStatus === 'denied' ? '✗ Notificações Bloqueadas' : '⚠️ Permissão Pendente'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Exibe a contagem numérica de alertas (escalas pendentes, inscrições, avisos) diretamente sobre o ícone do aplicativo na tela inicial do celular.
                  </p>

                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-150 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleTestarBadge(3)}
                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold rounded-lg text-xs cursor-pointer shadow-xs transition"
                      >
                        🔔 Testar Badge no Ícone (Exibir 3)
                      </button>
                      <button
                        type="button"
                        onClick={handleLimparBadge}
                        className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 active:scale-95 text-slate-700 font-bold rounded-lg text-xs cursor-pointer transition"
                      >
                        ✕ Limpar Badge
                      </button>
                    </div>

                    {badgeTestMsg && (
                      <p className="text-xs font-bold text-blue-700 animate-fade-in pt-1">
                        {badgeTestMsg}
                      </p>
                    )}

                    <div className="text-[10px] text-slate-400 space-y-1 pt-2 border-t border-slate-200/60">
                      <p>• <strong>iPhone (iOS 16.4+):</strong> Requer que o app esteja adicionado à Tela de Início e que as notificações estejam permitidas em <em>Ajustes &gt; MIB Church &gt; Avisos nos Ícones</em>.</p>
                      <p>• <strong>Android:</strong> Depende do inicializador (Launcher). Certifique-se de que "Selos de Notificação" está ativado nas configurações do celular.</p>
                    </div>
                  </div>
                </div>

                {/* Segurança & Expiração de Sessão por Inatividade */}
                <div className="space-y-3 border-t border-slate-100 dark:border-[#2b3954] pt-5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="font-extrabold text-slate-800 dark:text-slate-100 text-xs flex items-center gap-1.5">
                      <ShieldCheck size={15} className="text-emerald-600 dark:text-emerald-400" />
                      Expiração de Autenticação por Inatividade
                    </h4>
                    <span
                      className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border ${
                        tempoExpiracaoMin > 0
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tempoExpiracaoMin > 0 ? `⏱ Ativo: ${formatarLabelExpiracao(tempoExpiracaoMin)}` : 'Desativado'}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Define após quanto tempo sem uso a sessão é encerrada automaticamente neste dispositivo. <strong>60 segundos antes</strong>, exibimos um aviso para você continuar conectado sem perder o que estiver fazendo.
                  </p>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {OPCOES_EXPIRACAO_SESSAO.map((op) => {
                      const ativo = tempoExpiracaoMin === op.valor;
                      return (
                        <button
                          key={op.valor}
                          type="button"
                          onClick={() => handleAlterarExpiracao(op.valor)}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            ativo
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                          }`}
                        >
                          <span className="block text-xs font-black leading-tight">{op.label}</span>
                          <span className={`block text-[10px] mt-0.5 leading-tight ${ativo ? 'text-emerald-100' : 'text-slate-400'}`}>
                            {op.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {msgExpiracao && (
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 animate-in fade-in duration-150">
                      ✓ {msgExpiracao}
                    </p>
                  )}

                  {/* Status da Biometria neste dispositivo */}
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-[#2b3954] flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                        <Fingerprint size={17} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                          Login por Impressão Digital
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {metaBiometria
                            ? `Ativo neste aparelho para ${metaBiometria.nome || metaBiometria.email}`
                            : 'Não configurado neste aparelho (ative na tela de login)'}
                        </p>
                      </div>
                    </div>
                    {metaBiometria && (
                      <button
                        type="button"
                        onClick={handleRemoverBiometriaConfig}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 hover:bg-rose-100 text-[11px] font-bold cursor-pointer transition"
                      >
                        Remover digital
                      </button>
                    )}
                  </div>

                  {/* PIN Rápido de Desbloqueio (6 dígitos — ideal para Desktop) */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-[#2b3954] space-y-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <KeyRound size={17} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                            PIN Rápido de Desbloqueio (6 dígitos)
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {metaPin?.configurado
                              ? 'Ativo neste dispositivo — ideal para desbloquear rápido no computador'
                              : 'Configure 6 números para desbloquear a tela sem digitar a senha completa'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditandoPin((prev) => !prev);
                            setErroPin('');
                            setNovoPin('');
                            setConfirmarPin('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer transition"
                        >
                          {editandoPin ? 'Cancelar' : metaPin?.configurado ? 'Alterar PIN' : 'Configurar PIN'}
                        </button>
                        {metaPin?.configurado && !editandoPin && (
                          <button
                            type="button"
                            onClick={handleRemoverPin}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 hover:bg-rose-100 text-[11px] font-bold cursor-pointer transition"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    </div>

                    {editandoPin && (
                      <form onSubmit={handleSalvarPin} className="pt-2 border-t border-slate-200/70 dark:border-[#2b3954] space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 mb-1">
                              Novo PIN (6 números)
                            </label>
                            <input
                              type="password"
                              inputMode="numeric"
                              maxLength={PIN_TAMANHO}
                              value={novoPin}
                              onChange={(e) => setNovoPin(e.target.value.replace(/\D/g, '').slice(0, PIN_TAMANHO))}
                              placeholder="••••••"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-sm font-black tracking-[0.4em] text-center text-slate-800 dark:text-white outline-none"
                              required
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 mb-1">
                              Confirmar PIN
                            </label>
                            <input
                              type="password"
                              inputMode="numeric"
                              maxLength={PIN_TAMANHO}
                              value={confirmarPin}
                              onChange={(e) => setConfirmarPin(e.target.value.replace(/\D/g, '').slice(0, PIN_TAMANHO))}
                              placeholder="••••••"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-sm font-black tracking-[0.4em] text-center text-slate-800 dark:text-white outline-none"
                              required
                            />
                          </div>
                        </div>

                        {erroPin && (
                          <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{erroPin}</p>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-400">
                            Armazenado com criptografia SHA-256. Limite de 5 tentativas.
                          </span>
                          <button
                            type="submit"
                            disabled={salvandoPin || novoPin.length !== PIN_TAMANHO || confirmarPin.length !== PIN_TAMANHO}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer transition"
                          >
                            {salvandoPin ? 'Salvando...' : 'Salvar PIN'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>

              </div>
            </Card>
          )}

          {/* ── ABA 6: LOGS DO SISTEMA ── */}
          {abaAtiva === 'logs' && eAdminOuPastor && (
            <Card className="p-0 border border-slate-100 dark:border-[#2b3954] rounded-2xl shadow-3xs overflow-hidden bg-white dark:bg-[#17223b]">
              <div className="p-5 border-b border-slate-100 dark:border-[#2b3954] bg-slate-50/50 dark:bg-[#131d31] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-sm">Logs e Auditoria do Sistema</h3>
                  <p className="text-xs text-slate-400">Monitore as ações executadas e as sessões de usuários.</p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSubAbaLogs('auditoria')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      subAbaLogs === 'auditoria'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-[#1c2b4a] text-slate-650 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#24375c]'
                    }`}
                  >
                    Ações de Auditoria
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubAbaLogs('sessoes')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      subAbaLogs === 'sessoes'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-[#1c2b4a] text-slate-650 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#24375c]'
                    }`}
                  >
                    Tempo de Uso & Sessões
                  </button>
                </div>
              </div>

              {/* CONTEÚDO SUB-ABA: AUDITORIA */}
              {subAbaLogs === 'auditoria' && (
                <div className="p-5 space-y-4">
                  {/* Barra de Filtros e Alternância de Visualização */}
                  <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-slate-50/70 dark:bg-[#131d31] p-3 rounded-2xl border border-slate-200/80 dark:border-[#24334f]">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
                      <div className="relative">
                        <User className="absolute left-2.5 top-2.5 text-slate-400" size={13} />
                        <input
                          type="text"
                          placeholder="Buscar usuário/autor..."
                          value={filtroUsuarioAudit}
                          onChange={e => setFiltroUsuarioAudit(e.target.value)}
                          className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 dark:border-[#2b3954] rounded-xl text-xs bg-white dark:bg-[#0b1329] text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-blue-500 font-medium"
                        />
                      </div>
                      <div>
                        <select
                          value={filtroAcaoAudit}
                          onChange={e => setFiltroAcaoAudit(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-[#2b3954] rounded-xl text-xs bg-white dark:bg-[#0b1329] text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-blue-500 font-medium cursor-pointer"
                        >
                          <option value="">Todas as Ações</option>
                          <option value="INSERT">Inclusão (INSERT)</option>
                          <option value="UPDATE">Alteração (UPDATE)</option>
                          <option value="DELETE">Exclusão (DELETE)</option>
                          <option value="LOGIN">Acesso (LOGIN)</option>
                          <option value="LOGOUT">Saída (LOGOUT)</option>
                        </select>
                      </div>
                      <div className="relative">
                        <Database className="absolute left-2.5 top-2.5 text-slate-400" size={13} />
                        <input
                          type="text"
                          placeholder="Tabela (ex: pessoas, escalas)..."
                          value={filtroTabelaAudit}
                          onChange={e => setFiltroTabelaAudit(e.target.value)}
                          className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 dark:border-[#2b3954] rounded-xl text-xs bg-white dark:bg-[#0b1329] text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-blue-500 font-medium"
                        />
                      </div>
                    </div>

                    {/* Alternador Cards / Tabela */}
                    <div className="flex items-center gap-1 bg-white dark:bg-[#0b1329] p-1 rounded-xl border border-slate-200/80 dark:border-[#2b3954] shrink-0 self-end md:self-auto">
                      <button
                        type="button"
                        onClick={() => setModoVisualizacaoAudit('cards')}
                        className={`p-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                          modoVisualizacaoAudit === 'cards'
                            ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                        title="Visualização em Cards Detalhados"
                      >
                        <LayoutGrid size={14} />
                        <span className="hidden sm:inline text-[11px]">Cards</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setModoVisualizacaoAudit('tabela')}
                        className={`p-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                          modoVisualizacaoAudit === 'tabela'
                            ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                        title="Visualização em Tabela"
                      >
                        <List size={14} />
                        <span className="hidden sm:inline text-[11px]">Tabela</span>
                      </button>
                    </div>
                  </div>

                  {/* Listagem de Logs */}
                  {carregandoLogs ? (
                    <div className="py-16 flex flex-col justify-center items-center text-xs text-slate-400 gap-2">
                      <div className="w-6 h-6 border-2 border-slate-300 dark:border-slate-700 border-t-slate-800 dark:border-t-blue-400 rounded-full animate-spin" />
                      <span>Carregando registros de auditoria...</span>
                    </div>
                  ) : (
                    (() => {
                      const filtrados = logsAuditoria.filter(log => {
                        const matchUser = !filtroUsuarioAudit || 
                          log.usuario_nome?.toLowerCase().includes(filtroUsuarioAudit.toLowerCase()) ||
                          log.usuario_email?.toLowerCase().includes(filtroUsuarioAudit.toLowerCase());
                        const matchAcao = !filtroAcaoAudit || log.acao === filtroAcaoAudit;
                        const matchTab = !filtroTabelaAudit || log.tabela?.toLowerCase().includes(filtroTabelaAudit.toLowerCase());
                        return matchUser && matchAcao && matchTab;
                      });

                      if (filtrados.length === 0) {
                        return (
                          <div className="py-16 text-center text-slate-400 italic text-xs bg-slate-50/50 dark:bg-[#131d31] rounded-2xl border border-dashed border-slate-200 dark:border-[#2b3954]">
                            Nenhum registro de auditoria encontrado para os filtros selecionados.
                          </div>
                        );
                      }

                      // MODO 1: CARDS DETALHADOS (PADRÃO RECOMENDADO)
                      if (modoVisualizacaoAudit === 'cards') {
                        return (
                          <div className="space-y-3">
                            {filtrados.map(log => {
                              const isExpandido = logDetalhesExpandidoId === log.id;
                              const diffs = extrairAlteracoesLog(log);
                              const descricaoResumo = gerarDescricaoResumoLog(log);
                              const dataFormatada = formatarDataHoraAuditoria(log.created_at);

                              let badgeAcao = {
                                label: log.acao,
                                bg: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                              };
                              if (log.acao === 'INSERT') badgeAcao = { label: 'Inclusão / Cadastro', bg: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60' };
                              if (log.acao === 'UPDATE') badgeAcao = { label: 'Alteração', bg: 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/60' };
                              if (log.acao === 'DELETE') badgeAcao = { label: 'Exclusão', bg: 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/60' };
                              if (log.acao === 'LOGIN') badgeAcao = { label: 'Acesso / Login', bg: 'bg-purple-50 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-200/80 dark:border-purple-800/60' };
                              if (log.acao === 'LOGOUT') badgeAcao = { label: 'Saída / Logout', bg: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60' };

                              return (
                                <div
                                  key={log.id}
                                  className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200/90 dark:border-[#24334f] hover:border-slate-300 dark:hover:border-blue-500/40 hover:shadow-md transition-all p-4 flex flex-col gap-3 shadow-2xs"
                                >
                                  {/* Cabeçalho do Card: Quem alterou + Data/Hora + Ação */}
                                  <div className="flex items-start justify-between gap-3 flex-wrap">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <div className="w-8 h-8 rounded-xl bg-slate-900 dark:bg-blue-600/25 dark:border dark:border-blue-500/40 text-white dark:text-blue-300 font-black text-xs flex items-center justify-center shrink-0 shadow-2xs">
                                        {(log.usuario_nome || log.usuario_email || 'U').charAt(0).toUpperCase()}
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="font-extrabold text-xs text-slate-900 dark:text-slate-100">
                                            {log.usuario_nome || 'Usuário do Sistema'}
                                          </span>
                                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${badgeAcao.bg}`}>
                                            {badgeAcao.label}
                                          </span>
                                        </div>
                                        <p className="text-[10px] text-slate-400 truncate">
                                          {log.usuario_email || 'E-mail não identificado'}
                                        </p>
                                      </div>
                                    </div>

                                    {/* Data e Hora */}
                                    <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-300 bg-slate-50 dark:bg-[#1c2b4a] px-2.5 py-1 rounded-xl border border-slate-200/70 dark:border-[#2b3954] shrink-0">
                                      <Clock size={12} className="text-slate-400" />
                                      <span>{dataFormatada}</span>
                                    </div>
                                  </div>

                                  {/* O que alterou: Descrição em Linguagem Clara */}
                                  <div className="bg-slate-50/70 dark:bg-[#0b1329] p-3 rounded-xl border border-slate-100 dark:border-[#24334f] flex items-start gap-2">
                                    <FileText size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-snug">
                                      {descricaoResumo}
                                    </p>
                                  </div>

                                  {/* Registro Anterior → Registro Novo (Comparativo Visual) */}
                                  {diffs.length > 0 && (
                                    <div className="space-y-1.5">
                                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1">
                                        <span>🔄</span> Alterações Detectadas (Antes → Depois):
                                      </span>
                                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                        {diffs.map(d => (
                                          <div
                                            key={d.campoRaw}
                                            className="bg-slate-50/90 dark:bg-[#0b1329] border border-slate-200/80 dark:border-[#24334f] rounded-xl p-2.5 flex flex-col gap-1 shadow-2xs"
                                          >
                                            <span className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-tight">
                                              {d.campo}
                                            </span>
                                            <div className="flex items-center gap-1.5 text-[11px] font-bold flex-wrap">
                                              <span className="px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60 line-through opacity-85 truncate max-w-[140px]" title={d.de}>
                                                {d.de}
                                              </span>
                                              <ArrowRight size={11} className="text-slate-400 shrink-0" />
                                              <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200/90 dark:border-emerald-800/60 font-extrabold truncate max-w-[140px]" title={d.para}>
                                                {d.para}
                                              </span>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {/* Rodapé do Card: Tabela e Opção de Inspecionar JSON */}
                                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#24334f] text-[10px] text-slate-500 dark:text-slate-400">
                                    <span className="font-semibold flex items-center gap-1">
                                      <Database size={11} className="text-slate-400" />
                                      Tabela: <strong className="text-slate-700 dark:text-slate-200">{formatarNomeTabela(log.tabela)}</strong>
                                      {log.registro_id && <span className="text-slate-400 text-[9px]">({log.registro_id})</span>}
                                    </span>

                                    <button
                                      type="button"
                                      onClick={() => setLogDetalhesExpandidoId(isExpandido ? null : log.id)}
                                      className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-bold hover:underline cursor-pointer"
                                    >
                                      {isExpandido ? 'Ocultar JSON' : 'Inspecionar Dados Brutos'}
                                    </button>
                                  </div>

                                  {/* Bloco JSON Expandido */}
                                  {isExpandido && log.detalhes && (
                                    <pre className="p-3 bg-slate-900 dark:bg-[#070d1c] border border-slate-800 text-slate-200 text-[10px] rounded-xl overflow-x-auto font-mono leading-relaxed shadow-inner">
                                      {JSON.stringify(log.detalhes, null, 2)}
                                    </pre>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      }

                      // MODO 2: TABELA SINTÉTICA
                      return (
                        <div className="border border-slate-200/80 dark:border-[#24334f] rounded-2xl overflow-hidden shadow-2xs">
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left border-collapse">
                              <thead>
                                <tr className="bg-slate-50 dark:bg-[#131d31] text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200/80 dark:border-[#24334f]">
                                  <th className="p-3">Data/Hora</th>
                                  <th className="p-3">Quem alterou</th>
                                  <th className="p-3">Ação</th>
                                  <th className="p-3">O que alterou</th>
                                  <th className="p-3">Registro Anterior → Novo</th>
                                  <th className="p-3 text-right">Ação</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-[#24334f] bg-white dark:bg-[#17223b]">
                                {filtrados.map(log => {
                                  const isExpandido = logDetalhesExpandidoId === log.id;
                                  const diffs = extrairAlteracoesLog(log);
                                  const dataFormatada = formatarDataHoraAuditoria(log.created_at);
                                  const descricaoResumo = gerarDescricaoResumoLog(log);

                                  let badgeColor = 'bg-slate-100 dark:bg-slate-800 text-slate-750 dark:text-slate-200';
                                  if (log.acao === 'INSERT') badgeColor = 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60';
                                  if (log.acao === 'UPDATE') badgeColor = 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60';
                                  if (log.acao === 'DELETE') badgeColor = 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60';
                                  if (log.acao === 'LOGIN') badgeColor = 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60';
                                  if (log.acao === 'LOGOUT') badgeColor = 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60';

                                  return (
                                    <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-[#1c2b4a]/60 transition-colors">
                                      <td className="p-3 text-slate-600 dark:text-slate-300 whitespace-nowrap font-medium">{dataFormatada}</td>
                                      <td className="p-3">
                                        <div className="font-extrabold text-slate-800 dark:text-slate-100">{log.usuario_nome || 'Sistema'}</div>
                                        <div className="text-[10px] text-slate-400">{log.usuario_email}</div>
                                      </td>
                                      <td className="p-3">
                                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${badgeColor}`}>
                                          {log.acao}
                                        </span>
                                      </td>
                                      <td className="p-3 font-medium text-slate-700 dark:text-slate-200 max-w-xs">{descricaoResumo}</td>
                                      <td className="p-3">
                                        {diffs.length > 0 ? (
                                          <div className="space-y-1 max-w-xs">
                                            {diffs.slice(0, 2).map(d => (
                                              <div key={d.campoRaw} className="text-[10px] flex items-center gap-1 font-semibold">
                                                <span className="text-slate-500 dark:text-slate-400">{d.campo}:</span>
                                                <span className="text-rose-600 dark:text-rose-400 line-through">{d.de}</span>
                                                <span className="text-slate-400">→</span>
                                                <span className="text-emerald-700 dark:text-emerald-400 font-bold">{d.para}</span>
                                              </div>
                                            ))}
                                            {diffs.length > 2 && (
                                              <span className="text-[9px] text-slate-400 font-bold">
                                                +{diffs.length - 2} outras alterações
                                              </span>
                                            )}
                                          </div>
                                        ) : (
                                          <span className="text-slate-400 italic text-[11px]">Sem campos de comparação</span>
                                        )}
                                      </td>
                                      <td className="p-3 text-right">
                                        <button
                                          type="button"
                                          onClick={() => setLogDetalhesExpandidoId(isExpandido ? null : log.id)}
                                          className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-bold hover:underline cursor-pointer"
                                        >
                                          {isExpandido ? 'Fechar' : 'Ver'}
                                        </button>
                                        {isExpandido && log.detalhes && (
                                          <pre className="mt-2 p-3 bg-slate-900 dark:bg-[#070d1c] border border-slate-800 text-slate-200 text-[10px] rounded-xl overflow-x-auto font-mono max-w-lg text-left leading-relaxed shadow-inner">
                                            {JSON.stringify(log.detalhes, null, 2)}
                                          </pre>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* CONTEÚDO SUB-ABA: SESSÕES */}
              {subAbaLogs === 'sessoes' && (
                <div className="p-5 space-y-4">
                  {/* Filtro */}
                  <div className="max-w-xs space-y-1 bg-slate-50/50 dark:bg-[#131d31] p-3 rounded-2xl border border-slate-100 dark:border-[#24334f]">
                    <label className="text-[10px] font-bold text-slate-450 dark:text-slate-400 uppercase">Pesquisar Usuário</label>
                    <input
                      type="text"
                      placeholder="Nome ou e-mail..."
                      value={filtroUsuarioAudit}
                      onChange={e => setFiltroUsuarioAudit(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-[#2b3954] rounded-lg text-xs bg-white dark:bg-[#0b1329] text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-blue-500"
                    />
                  </div>

                  {/* Listagem */}
                  {carregandoLogs ? (
                    <div className="py-12 flex justify-center items-center text-xs text-slate-400 italic">
                      Carregando sessões...
                    </div>
                  ) : (
                    <div className="border border-slate-100 dark:border-[#24334f] rounded-2xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-[#131d31] text-slate-500 dark:text-slate-300 font-bold border-b border-slate-100 dark:border-[#24334f]">
                              <th className="p-3">Usuário</th>
                              <th className="p-3">Login em</th>
                              <th className="p-3">Última Atividade</th>
                              <th className="p-3">Tempo de Permanência</th>
                              <th className="p-3">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-[#24334f] bg-white dark:bg-[#17223b]">
                            {(() => {
                              const filtradas = logsSessoes.filter(sess => {
                                return !filtroUsuarioAudit ||
                                  sess.usuario_nome?.toLowerCase().includes(filtroUsuarioAudit.toLowerCase()) ||
                                  sess.usuario_email?.toLowerCase().includes(filtroUsuarioAudit.toLowerCase());
                              });

                              if (filtradas.length === 0) {
                                return (
                                  <tr>
                                    <td colSpan="5" className="p-6 text-center text-slate-400 italic">
                                      Nenhuma sessão registrada encontrada.
                                    </td>
                                  </tr>
                                );
                              }

                              return filtradas.map(sess => {
                                // Determina se a sessão está ativa (heartbeat feito nos últimos 90 segundos)
                                const heartbeatTime = new Date(sess.ultimo_heartbeat).getTime();
                                const agora = new Date().getTime();
                                const isAtiva = (agora - heartbeatTime) < 90000;

                                return (
                                  <tr key={sess.id} className="hover:bg-slate-50/50 dark:hover:bg-[#1c2b4a]/60 transition-colors">
                                    <td className="p-3">
                                      <div className="font-bold text-slate-800 dark:text-slate-100">{sess.usuario_nome}</div>
                                      <div className="text-[10px] text-slate-400">{sess.usuario_email}</div>
                                    </td>
                                    <td className="p-3 text-slate-500 dark:text-slate-300">{formatarDataHora(sess.login_at)}</td>
                                    <td className="p-3 text-slate-500 dark:text-slate-300">{formatarDataHora(sess.ultimo_heartbeat)}</td>
                                    <td className="p-3 font-semibold text-slate-700 dark:text-slate-200">{formatarTempoPermanencia(sess.duracao_segundos)}</td>
                                    <td className="p-3">
                                      {isAtiva ? (
                                        <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-100 dark:border-emerald-800/60">
                                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-pulse" />
                                          Ativa
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 bg-slate-100 dark:bg-[#1c2b4a] text-slate-550 dark:text-slate-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-slate-200 dark:border-[#2b3954]">
                                          Finalizada
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              });
                            })()}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}

          {/* ── ABA: EDITOR VISUAL DA CARTEIRINHA ── */}
          {abaAtiva === 'carteirinha' && (
            <EditorCarteirinhaConfig
              dadosIgreja={{
                nome_igreja: nomeIgreja,
                cnpj,
                telefone,
                cidade,
                estado,
                pastor_responsavel: pastorResponsavel,
              }}
              membroLogado={membroLogado}
            />
          )}

          {/* ── ABA: WHATSAPP AUTOMÁTICO ── */}
          {abaAtiva === 'whatsapp' && eAdminOuPastor && (
            <PainelWhatsAppConfig />
          )}

          {/* ── ABA: AGENTE IA / API (MUSE / WHATSAPP) ── */}
          {abaAtiva === 'agente_api' && eAdminOuPastor && (
            <PainelAgenteApiConfig membroLogado={membroLogado} />
          )}

        </div>
      </div>
    </div>
  );
}
