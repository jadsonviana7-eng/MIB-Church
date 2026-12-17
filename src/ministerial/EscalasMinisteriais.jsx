import { useEffect, useState, useMemo, useRef } from 'react';
import { Calendar, Plus, X, Search, Check, AlertCircle, Share2, Printer, CheckCircle, XCircle, Trash2, ChevronLeft, ChevronRight, Pencil, Sparkles, Zap, UserCheck, RefreshCw, MessageCircle } from 'lucide-react';
import { escalasService, limparTextoJustificativa } from './services/escalasService';
import { autoEscalaService } from './services/autoEscalaService';
import { clarearCorParaModoEscuro } from './services/ministeriosService';
import { ministerialCache } from './ministerialCache';
import { useIsDarkMode } from './hooks/useIsDarkMode';
import { supabase } from '../supabaseClient';
import { toPng } from 'html-to-image';
import { MinistryIcon, InfoTooltipButton } from '../ui';

export default function EscalasMinisteriais({
  membroLogado,
  isLiderMinisterio,
  initialFiltroMinisterioId = null,
  initialStatus = null,
  initialFiltroMes = null,
  initialFiltroAno = null,
  colunaRecolhida = false,
  onPodeEscalarChange = null
}) {
  const isDark = useIsDarkMode();
  const [eventos, setEventos] = useState(() => ministerialCache.eventos || []);
  const [eventoSelecionado, setEventoSelecionado] = useState(() => {
    const lista = ministerialCache.eventos || [];
    return lista.length > 0 ? lista[0] : null;
  });
  const [escalas, setEscalas] = useState(() => {
    const lista = ministerialCache.eventos || [];
    const firstId = lista[0]?.id;
    return firstId ? (ministerialCache.escalasPorEvento[firstId] || []) : [];
  });
  const [minhasEscalas, setMinhasEscalas] = useState(() => (
    membroLogado?.id ? (ministerialCache.minhasEscalasPorMembro[membroLogado.id] || []) : []
  ));

  // Estado sincronizado de recolhimento da coluna direita
  const [colunaDireitaRetraida, setColunaDireitaRetraida] = useState(() => {
    if (colunaRecolhida !== undefined && colunaRecolhida !== null) return Boolean(colunaRecolhida);
    try {
      return localStorage.getItem('mib_ministerial_coluna_recolhida') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (colunaRecolhida !== undefined && colunaRecolhida !== null) {
      setColunaDireitaRetraida(Boolean(colunaRecolhida));
    }
  }, [colunaRecolhida]);

  useEffect(() => {
    const onToggle = (e) => {
      if (e.detail?.colunaRecolhida !== undefined) {
        setColunaDireitaRetraida(Boolean(e.detail.colunaRecolhida));
      }
    };
    window.addEventListener('mib-coluna-direita-toggle', onToggle);
    return () => window.removeEventListener('mib-coluna-direita-toggle', onToggle);
  }, []);

  // Modais e Estados de Criação
  const [modalEvento, setModalEvento] = useState(false);
  const [novoEvento, setNovoEvento] = useState({
    titulo: '',
    descricao: '',
    local: '',
    pregador: '',
    data_evento: '',
    data_fim: ''
  });
  const [salvando, setSalvando] = useState(false);

  const [modalEscala, setModalEscala] = useState(false);
  const [novaEscala, setNovaEscala] = useState({
    ministerio_id: '',
    funcao_id: '',
    pessoa_id: ''
  });

  const [listaMinisterios, setListaMinisterios] = useState(() => ministerialCache.ministerios || []);
  const [listaFuncoes, setListaFuncoes] = useState([]);
  const [listaPessoas, setListaPessoas] = useState([]); // Membros do ministério selecionado
  const [todasPessoasSistema, setTodasPessoasSistema] = useState(() => ministerialCache.todasPessoas || []); // Todas as pessoas cadastradas
  const [pregadorModal, setPregadorModal] = useState(''); // Pregador digitado ou selecionado no modal
  const [salvandoPregador, setSalvandoPregador] = useState(false);
  const [buscaVoluntario, setBuscaVoluntario] = useState('');
  const [voluntarioSelecionado, setVoluntarioSelecionado] = useState(null);
  const [atribuicoesModal, setAtribuicoesModal] = useState({}); // { [funcao_id]: pessoa_id }
  const [mapaOutrasEscalas, setMapaOutrasEscalas] = useState({}); // { [pessoa_id]: Array<EscalaItem> }
  const [salvandoEscalasMultiplas, setSalvandoEscalasMultiplas] = useState(false);

  const [notificacao, setNotificacao] = useState('');
  const [modalConflito, setModalConflito] = useState(null); // { pessoaNome, ministerioNome, eventoTitulo }
  const [modalAvisoMinisterio, setModalAvisoMinisterio] = useState(false);

  // Estado do Modal de Apontamento de Frequência / Justificativa
  const [modalApontamento, setModalApontamento] = useState(null); // { escala, evento, grupo }
  const [statusApontamento, setStatusApontamento] = useState('confirmado');
  const [justificativaApontamento, setJustificativaApontamento] = useState('');
  const [salvandoApontamento, setSalvandoApontamento] = useState(false);

  // Estado do Modal de Substituição de Voluntário
  const [modalSubstituicao, setModalSubstituicao] = useState(null); // { escala, grupo, evento }
  const [candidatosSubstitutos, setCandidatosSubstitutos] = useState([]);
  const [carregandoCandidatos, setCarregandoCandidatos] = useState(false);
  const [buscaSubstituto, setBuscaSubstituto] = useState('');
  const [substitutoSelecionado, setSubstitutoSelecionado] = useState(null);
  const [statusInicialSubstituto, setStatusInicialSubstituto] = useState('pendente'); // 'pendente' | 'confirmado'
  const [motivoSubstituicao, setMotivoSubstituicao] = useState('');
  const [notificarWhatsAppSubstituto, setNotificarWhatsAppSubstituto] = useState(true);
  const [salvandoSubstituicao, setSalvandoSubstituicao] = useState(false);

  // Suporte ao botão voltar do celular para fechar o modal de apontamento
  useEffect(() => {
    if (modalApontamento) {
      try {
        window.history.pushState({ modalApontamento: true }, '');
      } catch (e) { }

      const handlePop = () => {
        setModalApontamento(null);
      };

      window.addEventListener('popstate', handlePop, { once: true });
      return () => {
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [modalApontamento]);

  // Suporte ao botão voltar do celular para fechar o modal de substituição
  useEffect(() => {
    if (modalSubstituicao) {
      try {
        window.history.pushState({ modalSubstituicao: true }, '');
      } catch (e) { }

      const handlePop = () => {
        setModalSubstituicao(null);
      };

      window.addEventListener('popstate', handlePop, { once: true });
      return () => {
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [modalSubstituicao]);

  // Suporte ao botão voltar do celular para fechar o modal de conflito
  useEffect(() => {
    if (modalConflito) {
      try {
        window.history.pushState({ modalConflito: true }, '');
      } catch (e) { }

      const handlePop = () => {
        setModalConflito(null);
      };

      window.addEventListener('popstate', handlePop, { once: true });
      return () => {
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [modalConflito]);

  // Listener para navegação direta vinda de notificações (seleciona evento e abre substituição se aplicável)
  useEffect(() => {
    const handleSelecionarEscala = async (e) => {
      const { eventoId, escalaId } = e.detail || {};
      if (eventoId && eventos.length > 0) {
        const evAlvo = eventos.find(ev => String(ev.id) === String(eventoId));
        if (evAlvo) {
          await selecionarEvento(evAlvo);
          if (escalaId) {
            setTimeout(async () => {
              const listaAtual = await escalasService.listarEscalas(evAlvo.id);
              const escAlvo = listaAtual.find(item => String(item.id) === String(escalaId));
              if (escAlvo) {
                abrirModalSubstituicao(escAlvo, escAlvo.ministerios);
              }
            }, 300);
          }
        }
      }
    };

    window.addEventListener('mib-selecionar-escala', handleSelecionarEscala);
    return () => window.removeEventListener('mib-selecionar-escala', handleSelecionarEscala);
  }, [eventos]);

  // Filtro de Período
  const [filtroMes, setFiltroMes] = useState(() => (initialFiltroMes !== null && initialFiltroMes !== undefined) ? initialFiltroMes : new Date().getMonth());
  const [filtroAno, setFiltroAno] = useState(() => (initialFiltroAno !== null && initialFiltroAno !== undefined) ? initialFiltroAno : new Date().getFullYear());
  const [filtroMinisterioId, setFiltroMinisterioId] = useState(initialFiltroMinisterioId);
  const [filtroStatus, setFiltroStatus] = useState(initialStatus);

  useEffect(() => {
    if (initialFiltroMes !== null && initialFiltroMes !== undefined) setFiltroMes(initialFiltroMes);
    if (initialFiltroAno !== null && initialFiltroAno !== undefined) setFiltroAno(initialFiltroAno);
    if (initialFiltroMinisterioId !== undefined) setFiltroMinisterioId(initialFiltroMinisterioId);
    if (initialStatus !== undefined) setFiltroStatus(initialStatus);
  }, [initialFiltroMes, initialFiltroAno, initialFiltroMinisterioId, initialStatus]);

  // Estado de Edição de Evento
  const [modalEditar, setModalEditar] = useState(false);
  const [eventoEditando, setEventoEditando] = useState({
    id: '',
    titulo: '',
    descricao: '',
    local: '',
    pregador: '',
    data_evento: '',
    data_fim: ''
  });

  // Estados do Gerador Mensal
  const [modalGerador, setModalGerador] = useState(false);
  const [abaGerador, setAbaGerador] = useState('config'); // 'config' | 'previa'
  const [mesGeracao, setMesGeracao] = useState(() => {
    const hoje = new Date();
    const prox = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);
    return prox.getMonth();
  });
  const [anoGeracao, setAnoGeracao] = useState(() => {
    const hoje = new Date();
    const prox = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);
    return prox.getFullYear();
  });
  const [localPadrao, setLocalPadrao] = useState('Templo Sede');
  const [cultosPadrao, setCultosPadrao] = useState([
    { id: 1, dayOfWeek: 0, time: '18:00', timeEnd: '20:00', titulo: 'Culto de Celebração' },
    { id: 2, dayOfWeek: 3, time: '19:30', timeEnd: '21:30', titulo: 'Culto de Doutrina' },
    { id: 3, dayOfWeek: 6, time: '19:30', timeEnd: '21:30', titulo: 'Culto dos Jovens' }
  ]);
  const [eventosCustomizados, setEventosCustomizados] = useState([]);
  const [novoCultoPadrao, setNovoCultoPadrao] = useState({
    dayOfWeek: 0,
    time: '18:00',
    timeEnd: '20:00',
    titulo: ''
  });
  const [novoEventoCustom, setNovoEventoCustom] = useState({
    date: '',
    time: '19:30',
    timeEnd: '21:30',
    titulo: '',
    local: '',
    pregador: '',
    descricao: ''
  });
  const [previaEventos, setPreviaEventos] = useState([]);

  const [modalExportarMensal, setModalExportarMensal] = useState(false);
  const [minExportarId, setMinExportarId] = useState('');
  const [dadosMensaisExportar, setDadosMensaisExportar] = useState([]);
  const [funcoesExportar, setFuncoesExportar] = useState([]);
  const [carregandoExportar, setCarregandoExportar] = useState(false);

  const permissaoLower = membroLogado?.permissao?.toLowerCase() || '';
  const isPerfilRestrito = ['membro', 'lider-celula', 'lider', 'supervisor'].includes(permissaoLower);
  const isMembroNormal = isPerfilRestrito && !isLiderMinisterio;

  const abrirModalEscalaRef = useRef(null);
  abrirModalEscalaRef.current = abrirModalEscala;

  useEffect(() => {
    const handleAbrirExterno = () => {
      abrirModalEscalaRef.current?.();
    };
    window.addEventListener('mib-abrir-modal-escala', handleAbrirExterno);
    return () => window.removeEventListener('mib-abrir-modal-escala', handleAbrirExterno);
  }, []);

  const podeExibirBotaoEscalar = !isMembroNormal && !modalEscala && !modalEvento && !modalGerador && !modalApontamento && !modalSubstituicao;

  useEffect(() => {
    if (typeof onPodeEscalarChange === 'function') {
      onPodeEscalarChange(podeExibirBotaoEscalar);
    }
    return () => {
      if (typeof onPodeEscalarChange === 'function') {
        onPodeEscalarChange(false);
      }
    };
  }, [podeExibirBotaoEscalar, onPodeEscalarChange]);

  const [modalGradeMobile, setModalGradeMobile] = useState(false);

  // Auxiliares para extração de horário e formatação (UTC-3 / Brasília)
  function parseDatabaseDate(str) {
    if (!str) return null;
    if (!str.includes('Z') && !str.match(/[+-]\d{2}(:?\d{2})?$/)) {
      const clean = str.trim().replace(' ', 'T');
      return new Date(clean + 'Z');
    }
    return new Date(str);
  }

  function obterInfoDataBrasilia(isoString) {
    if (!isoString) return { diaNum: '01', diaSemanaIndex: 0, mesIndex: 0, ano: 2026 };
    try {
      const date = parseDatabaseDate(isoString);
      const bDate = new Date(date.getTime() - 3 * 3600 * 1000);
      return {
        diaNum: String(bDate.getUTCDate()).padStart(2, '0'),
        diaSemanaIndex: bDate.getUTCDay(),
        mesIndex: bDate.getUTCMonth(),
        ano: bDate.getUTCFullYear()
      };
    } catch (e) {
      return { diaNum: '01', diaSemanaIndex: 0, mesIndex: 0, ano: 2026 };
    }
  }

  // Encontra o evento mais próximo a partir de hoje (não os que já passaram)
  function encontrarEventoMaisProximo(listaEventos) {
    if (!listaEventos || listaEventos.length === 0) return null;

    // Início do dia de hoje no horário de Brasília (com margem de segurança)
    const agora = new Date();
    const hojeInicio = new Date(Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate(), 3, 0, 0));

    // 1. Procura primeiro evento futuro ou de hoje
    const futuros = listaEventos.filter(ev => {
      const d = parseDatabaseDate(ev.data_evento);
      return d && d >= hojeInicio;
    });

    if (futuros.length > 0) {
      return futuros[0]; // O primeiro mais próximo a partir de hoje
    }

    // 2. Se todos os eventos já passaram, seleciona o mais recente (último)
    return listaEventos[listaEventos.length - 1];
  }

  useEffect(() => {
    carregarEventos();
    carregarMinhasEscalas();
  }, [membroLogado]);

  // Selecionar o evento mais próximo do mês ao alterar o filtro
  useEffect(() => {
    const filtrados = eventos.filter(ev => {
      const dataInfo = obterInfoDataBrasilia(ev.data_evento);
      return dataInfo.mesIndex === filtroMes && dataInfo.ano === filtroAno;
    });
    if (filtrados.length > 0) {
      const jaSelecionado = filtrados.find(e => e.id === eventoSelecionado?.id);
      if (!jaSelecionado) {
        const evMaisProximo = encontrarEventoMaisProximo(filtrados) || filtrados[0];
        selecionarEvento(evMaisProximo);
      }
    } else {
      setEventoSelecionado(null);
      setEscalas([]);
    }
  }, [filtroMes, filtroAno, eventos]);

  function retrocederMes() {
    if (filtroMes === 0) {
      setFiltroMes(11);
      setFiltroAno(prev => prev - 1);
    } else {
      setFiltroMes(prev => prev - 1);
    }
  }

  function avancarMes() {
    if (filtroMes === 11) {
      setFiltroMes(0);
      setFiltroAno(prev => prev + 1);
    } else {
      setFiltroMes(prev => prev + 1);
    }
  }

  async function carregarEventos() {
    try {
      const [dados, mins, pessoasRes] = await Promise.all([
        escalasService.listarEventos(),
        escalasService.listarMinisterios(),
        supabase.from('pessoas').select('id, nome, telefone').order('nome')
      ]);

      ministerialCache.eventos = dados || [];
      ministerialCache.ministerios = mins || [];
      ministerialCache.todasPessoas = pessoasRes?.data || [];

      setEventos(dados || []);
      setListaMinisterios(mins || []);
      setTodasPessoasSistema(pessoasRes?.data || []);

      if (dados && dados.length > 0) {
        const evMaisProximo = encontrarEventoMaisProximo(dados);
        if (evMaisProximo) {
          const dataInfo = obterInfoDataBrasilia(evMaisProximo.data_evento);
          if (initialFiltroMes === null || initialFiltroMes === undefined) {
            setFiltroMes(dataInfo.mesIndex);
            setFiltroAno(dataInfo.ano);
          }
          if (!eventoSelecionado) {
            selecionarEvento(evMaisProximo);
          }
        }
      }
    } catch (error) {
      console.error('Erro ao carregar eventos:', error);
    }
  }

  async function carregarMinhasEscalas() {
    if (!membroLogado?.id) return;
    try {
      const dados = await escalasService.listarEscalasMembro(membroLogado.id);
      ministerialCache.minhasEscalasPorMembro[membroLogado.id] = dados || [];
      // Filtrar apenas escalas pendentes para decisão do voluntário
      setMinhasEscalas(dados || []);
    } catch (error) {
      console.error('Erro ao carregar minhas escalas:', error);
    }
  }

  async function selecionarEvento(evento, fromUserClick = false) {
    setEventoSelecionado(evento);
    if (evento?.id && ministerialCache.escalasPorEvento[evento.id]) {
      setEscalas(ministerialCache.escalasPorEvento[evento.id]);
    }
    try {
      const lista = await escalasService.listarEscalas(evento.id);
      ministerialCache.escalasPorEvento[evento.id] = lista || [];
      setEscalas(lista || []);
      if (fromUserClick && window.innerWidth < 1024) {
        setModalGradeMobile(true);
      }
    } catch (error) {
      console.error('Erro ao carregar escalas:', error);
    }
  }

  // Auxiliares para extração de horário de término e formatação (UTC-3 / Brasília)
  function parseDatabaseDate(str) {
    if (!str) return null;
    if (!str.includes('Z') && !str.match(/[+-]\d{2}(:?\d{2})?$/)) {
      const clean = str.trim().replace(' ', 'T');
      return new Date(clean + 'Z');
    }
    return new Date(str);
  }

  function obterInfoDataBrasilia(isoString) {
    if (!isoString) return { diaNum: '01', diaSemanaIndex: 0, mesIndex: 0, ano: 2026 };
    try {
      const date = parseDatabaseDate(isoString);
      const bDate = new Date(date.getTime() - 3 * 3600 * 1000);
      return {
        diaNum: String(bDate.getUTCDate()).padStart(2, '0'),
        diaSemanaIndex: bDate.getUTCDay(),
        mesIndex: bDate.getUTCMonth(),
        ano: bDate.getUTCFullYear()
      };
    } catch (e) {
      return { diaNum: '01', diaSemanaIndex: 0, mesIndex: 0, ano: 2026 };
    }
  }

  function extrairHoraFim(evento) {
    if (!evento) return null;
    if (evento.data_fim) {
      return parseDatabaseDate(evento.data_fim);
    }
    if (evento.descricao) {
      const match = evento.descricao.match(/\[FIM:(.+?)\]/);
      if (match) {
        try {
          return parseDatabaseDate(match[1]);
        } catch (e) {
          return null;
        }
      }
    }
    return null;
  }

  function extrairPregador(evento) {
    if (!evento) return '';
    if (evento.pregador && typeof evento.pregador === 'string' && evento.pregador.trim()) {
      return evento.pregador.trim();
    }
    if (evento.fardamentos && evento.fardamentos._pregador) {
      return evento.fardamentos._pregador.trim();
    }
    if (evento.descricao) {
      const match = evento.descricao.match(/\[PREGADOR:(.+?)\]/);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
    return '';
  }

  function obterDescricaoSemFim(descricao) {
    if (!descricao) return '';
    return descricao
      .replace(/\[FIM:(.+?)\]/g, '')
      .replace(/\[PREGADOR:(.+?)\]/g, '')
      .trim();
  }

  function obterDescricaoSemMetadados(descricao) {
    return obterDescricaoSemFim(descricao);
  }

  function isMinisterioCultos(minObjOrNome) {
    if (!minObjOrNome) return false;
    const nome = typeof minObjOrNome === 'string' ? minObjOrNome : (minObjOrNome.nome || '');
    const norm = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    return norm === 'cultos' || norm === 'culto' || norm.includes('culto');
  }

  async function salvarPregadorEvento(eventoId, nomePregador) {
    if (!eventoId) return null;
    const pregadorLimpo = (nomePregador || '').trim();

    // Obter dados do evento atual para manter fardamentos e horário de término intactos
    const evBase = eventos.find(e => e.id === eventoId) || eventoSelecionado || {};
    const fardamentosAtuais = evBase.fardamentos || {};
    const novosFardamentos = { ...fardamentosAtuais, _pregador: pregadorLimpo };
    const descLimpa = obterDescricaoSemMetadados(evBase.descricao);
    const dataFimObj = extrairHoraFim(evBase);
    let novaDesc = descLimpa;
    if (dataFimObj) novaDesc = `${novaDesc} [FIM:${dataFimObj.toISOString()}]`.trim();
    if (pregadorLimpo) novaDesc = `${novaDesc} [PREGADOR:${pregadorLimpo}]`.trim();

    // 1. Tentar salvar diretamente na coluna pregador + fallback de metadados
    try {
      const { data, error } = await supabase
        .from('eventos_ministeriais')
        .update({
          pregador: pregadorLimpo || null,
          fardamentos: novosFardamentos,
          descricao: novaDesc
        })
        .eq('id', eventoId)
        .select()
        .single();

      if (!error && data) {
        setEventoSelecionado(data);
        setEventos(prev => prev.map(e => e.id === data.id ? data : e));
        return data;
      }
      throw error || new Error('Erro na atualização');
    } catch (err) {
      // 2. Fallback resiliente: caso a coluna 'pregador' ainda não exista no Supabase
      try {
        const { data: data2, error: err2 } = await supabase
          .from('eventos_ministeriais')
          .update({
            fardamentos: novosFardamentos,
            descricao: novaDesc
          })
          .eq('id', eventoId)
          .select()
          .single();

        if (err2) throw err2;
        if (data2) {
          setEventoSelecionado(data2);
          setEventos(prev => prev.map(e => e.id === data2.id ? data2 : e));
          return data2;
        }
      } catch (fallbackErr) {
        console.error('Erro ao salvar pregador:', fallbackErr);
        throw fallbackErr;
      }
    }
  }

  function obterHoraExibicao(ev, apenasInicio = true) {
    if (!ev || !ev.data_evento) return '';
    const dataInicio = parseDatabaseDate(ev.data_evento);
    const dataFim = apenasInicio ? null : extrairHoraFim(ev);

    const formatarHora = (d) => {
      const bDate = new Date(d.getTime() - 3 * 3600 * 1000);
      const hh = String(bDate.getUTCHours()).padStart(2, '0');
      const mm = String(bDate.getUTCMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    };

    const horaInicioStr = formatarHora(dataInicio);
    if (dataFim) {
      const horaFimStr = formatarHora(dataFim);
      return `${horaInicioStr} - ${horaFimStr}`;
    }
    return horaInicioStr;
  }

  function formatarParaInputDateTime(dateInput) {
    if (!dateInput) return '';
    try {
      const date = parseDatabaseDate(dateInput);
      const bDate = new Date(date.getTime() - 3 * 3600 * 1000);

      const YYYY = bDate.getUTCFullYear();
      const MM = String(bDate.getUTCMonth() + 1).padStart(2, '0');
      const DD = String(bDate.getUTCDate()).padStart(2, '0');
      const hh = String(bDate.getUTCHours()).padStart(2, '0');
      const mm = String(bDate.getUTCMinutes()).padStart(2, '0');
      return `${YYYY}-${MM}-${DD}T${hh}:${mm}`;
    } catch (e) {
      return '';
    }
  }

  function parseInputDateTime(str) {
    if (!str) return null;
    if (str.includes('Z') || str.match(/[+-]\d{2}(:?\d{2})?$/)) {
      return new Date(str);
    }
    try {
      const cleanStr = str.replace(' ', 'T');
      const date = new Date(cleanStr + 'Z'); // parse as UTC
      if (isNaN(date.getTime())) return new Date(str);
      const utcTime = date.getTime() + 3 * 3600 * 1000;
      return new Date(utcTime);
    } catch (e) {
      return new Date(str);
    }
  }

  function obterCorDiaSemana(diaSemanaIndex) {
    switch (diaSemanaIndex) {
      case 0:
        return {
          bgHeader: 'bg-rose-600',
          textHeader: 'text-white',
          border: 'border-rose-200 dark:border-rose-900/60 shadow-rose-50/50',
          bgBody: 'bg-rose-50/20'
        };
      case 3:
        return {
          bgHeader: 'bg-emerald-600',
          textHeader: 'text-white',
          border: 'border-emerald-200 dark:border-emerald-900/60 shadow-emerald-50/50',
          bgBody: 'bg-emerald-50/20'
        };
      case 4:
        return {
          bgHeader: 'bg-amber-600',
          textHeader: 'text-white',
          border: 'border-amber-200 dark:border-amber-900/60 shadow-amber-50/50',
          bgBody: 'bg-amber-50/20'
        };
      case 6:
        return {
          bgHeader: 'bg-indigo-600',
          textHeader: 'text-white',
          border: 'border-indigo-200 dark:border-indigo-900/60 shadow-indigo-50/50',
          bgBody: 'bg-indigo-50/20'
        };
      default:
        return {
          bgHeader: 'bg-slate-500',
          textHeader: 'text-white',
          border: 'border-slate-200 dark:border-slate-800 shadow-slate-50/50',
          bgBody: 'bg-slate-50/20'
        };
    }
  }

  async function executarCriarEvento(payload) {
    try {
      return await escalasService.criarEvento(payload);
    } catch (error) {
      const erroColuna = error.code === 'PGRST204' || (error.message && (error.message.includes('data_fim') || error.message.includes('pregador')));
      if (erroColuna) {
        const { data_fim, pregador, fardamentos, ...rest } = payload;
        let descComMeta = rest.descricao || '';
        if (data_fim) descComMeta = `${descComMeta} [FIM:${data_fim}]`.trim();
        if (pregador) descComMeta = `${descComMeta} [PREGADOR:${pregador}]`.trim();
        const novosFardamentos = { ...(fardamentos || {}), ...(pregador ? { _pregador: pregador } : {}) };

        return await escalasService.criarEvento({
          ...rest,
          fardamentos: novosFardamentos,
          descricao: descComMeta
        });
      }
      throw error;
    }
  }

  async function executarCriarEventosEmLote(payloads) {
    try {
      return await escalasService.criarEventosEmLote(payloads);
    } catch (error) {
      const erroColuna = error.code === 'PGRST204' || (error.message && (error.message.includes('data_fim') || error.message.includes('pregador')));
      if (erroColuna) {
        const novosPayloads = payloads.map(p => {
          const { data_fim, pregador, fardamentos, ...rest } = p;
          let descComMeta = rest.descricao || '';
          if (data_fim) descComMeta = `${descComMeta} [FIM:${data_fim}]`.trim();
          if (pregador) descComMeta = `${descComMeta} [PREGADOR:${pregador}]`.trim();
          const novosFardamentos = { ...(fardamentos || {}), ...(pregador ? { _pregador: pregador } : {}) };

          return {
            ...rest,
            fardamentos: novosFardamentos,
            descricao: descComMeta
          };
        });
        return await escalasService.criarEventosEmLote(novosPayloads);
      }
      throw error;
    }
  }

  async function executarAtualizarEvento(id, payload) {
    try {
      return await escalasService.atualizarEvento(id, payload);
    } catch (error) {
      const erroColuna = error.code === 'PGRST204' || (error.message && (error.message.includes('data_fim') || error.message.includes('pregador')));
      if (erroColuna) {
        const { data_fim, pregador, fardamentos, ...rest } = payload;
        let descComMeta = rest.descricao || '';
        if (data_fim) descComMeta = `${descComMeta} [FIM:${data_fim}]`.trim();
        if (pregador) descComMeta = `${descComMeta} [PREGADOR:${pregador}]`.trim();
        const novosFardamentos = { ...(fardamentos || {}), ...(pregador ? { _pregador: pregador } : {}) };

        return await escalasService.atualizarEvento(id, {
          ...rest,
          fardamentos: novosFardamentos,
          descricao: descComMeta
        });
      }
      throw error;
    }
  }

  async function salvarEvento() {
    if (!novoEvento.titulo || !novoEvento.data_evento) {
      alert("Preencha o título e a data.");
      return;
    }
    setSalvando(true);
    try {
      const parsedInicio = parseInputDateTime(novoEvento.data_evento);
      const parsedFim = novoEvento.data_fim ? parseInputDateTime(novoEvento.data_fim) : null;
      const payload = {
        titulo: novoEvento.titulo,
        local: novoEvento.local,
        descricao: novoEvento.descricao,
        pregador: novoEvento.pregador ? novoEvento.pregador.trim() : null,
        data_evento: parsedInicio.toISOString(),
        data_fim: parsedFim ? parsedFim.toISOString() : null
      };
      await executarCriarEvento(payload);
      setModalEvento(false);
      setNovoEvento({ titulo: '', descricao: '', local: '', pregador: '', data_evento: '', data_fim: '' });
      carregarEventos();
    } catch (error) {
      alert("Erro ao salvar evento: " + error.message);
    } finally {
      setSalvando(false);
    }
  }

  // Lógica do Gerador Mensal em Lote
  function calcularPreviaEventos() {
    const totalDays = new Date(anoGeracao, Number(mesGeracao) + 1, 0).getDate();
    const lista = [];

    // 1. Gerar os cultos semanais padrão
    for (let day = 1; day <= totalDays; day++) {
      const dataObj = new Date(anoGeracao, Number(mesGeracao), day);
      const dayOfWeek = dataObj.getDay();

      const configs = cultosPadrao.filter(c => Number(c.dayOfWeek) === dayOfWeek);
      configs.forEach(config => {
        const [hours, minutes] = config.time.split(':').map(Number);

        // Criar data no fuso Brasília (UTC-3)
        const dataEvento = new Date(Date.UTC(anoGeracao, Number(mesGeracao), day, hours + 3, minutes));

        let dataFim = null;
        if (config.timeEnd) {
          const [endHours, endMinutes] = config.timeEnd.split(':').map(Number);
          const dataFimObj = new Date(Date.UTC(anoGeracao, Number(mesGeracao), day, endHours + 3, endMinutes));
          if (dataFimObj < dataEvento) {
            dataFimObj.setUTCDate(dataFimObj.getUTCDate() + 1);
          }
          dataFim = dataFimObj.toISOString();
        }

        lista.push({
          id_temp: `padrao-${day}-${config.id}`,
          titulo: config.titulo,
          data_evento: dataEvento.toISOString(),
          data_fim: dataFim,
          local: localPadrao || 'Templo Sede',
          descricao: 'Culto semanal regular.',
          incluir: true,
          isCustom: false
        });
      });
    }

    // 2. Adicionar os eventos customizados do mês
    eventosCustomizados.forEach((evt, idx) => {
      if (evt.date && evt.titulo) {
        const [y, m, d] = evt.date.split('-').map(Number);
        const [hours, minutes] = evt.time.split(':').map(Number);

        const dataEvento = new Date(Date.UTC(y, m - 1, d, hours + 3, minutes));

        let dataFim = null;
        if (evt.timeEnd) {
          const [endHours, endMinutes] = evt.timeEnd.split(':').map(Number);
          const dataFimObj = new Date(Date.UTC(y, m - 1, d, endHours + 3, endMinutes));
          if (dataFimObj < dataEvento) {
            dataFimObj.setUTCDate(dataFimObj.getUTCDate() + 1);
          }
          dataFim = dataFimObj.toISOString();
        }

        lista.push({
          id_temp: `custom-${evt.id || idx}`,
          titulo: evt.titulo,
          data_evento: dataEvento.toISOString(),
          data_fim: dataFim,
          local: evt.local || localPadrao || 'Templo Sede',
          pregador: evt.pregador ? evt.pregador.trim() : null,
          descricao: evt.descricao || 'Programação especial.',
          incluir: true,
          isCustom: true
        });
      }
    });

    lista.sort((a, b) => new Date(a.data_evento) - new Date(b.data_evento));
    setPreviaEventos(lista);
    setAbaGerador('previa');
  }

  function adicionarCultoPadrao() {
    if (!novoCultoPadrao.titulo.trim()) {
      alert('Digite o título do culto padrão.');
      return;
    }
    setCultosPadrao(prev => [
      ...prev,
      {
        id: Date.now(),
        dayOfWeek: Number(novoCultoPadrao.dayOfWeek),
        time: novoCultoPadrao.time,
        timeEnd: novoCultoPadrao.timeEnd || '20:00',
        titulo: novoCultoPadrao.titulo.trim()
      }
    ]);
    setNovoCultoPadrao(prev => ({ ...prev, titulo: '', time: '18:00', timeEnd: '20:00' }));
  }

  function removerCultoPadrao(id) {
    setCultosPadrao(prev => prev.filter(c => c.id !== id));
  }

  function adicionarEventoCustomizado() {
    if (!novoEventoCustom.titulo.trim() || !novoEventoCustom.date) {
      alert('Preencha a data e o título do evento especial.');
      return;
    }
    setEventosCustomizados(prev => [
      ...prev,
      {
        ...novoEventoCustom,
        id: Date.now()
      }
    ]);
    setNovoEventoCustom({
      date: '',
      time: '19:30',
      timeEnd: '21:30',
      titulo: '',
      local: '',
      pregador: '',
      descricao: ''
    });
  }

  function removerEventoCustomizado(id) {
    setEventosCustomizados(prev => prev.filter(e => e.id !== id));
  }

  function toggleInclusaoPrevia(idTemp) {
    setPreviaEventos(prev =>
      prev.map(item =>
        item.id_temp === idTemp ? { ...item, incluir: !item.incluir } : item
      )
    );
  }

  function formatarDataHoraLocal(isoString, dataFimIso = null) {
    const dataInfo = obterInfoDataBrasilia(isoString);
    const nomesDias = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
    const diaSemana = nomesDias[dataInfo.diaSemanaIndex];

    const formatarHora = (dStr) => {
      const d = parseDatabaseDate(dStr);
      const bDate = new Date(d.getTime() - 3 * 3600 * 1000);
      const hh = String(bDate.getUTCHours()).padStart(2, '0');
      const mm = String(bDate.getUTCMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    };

    const dataStr = `${diaSemana}, ${dataInfo.diaNum}/${String(dataInfo.mesIndex + 1).padStart(2, '0')} às ${formatarHora(isoString)}`;
    if (dataFimIso) {
      return `${dataStr} - ${formatarHora(dataFimIso)}`;
    }
    return dataStr;
  }

  async function salvarEventosLote() {
    const payloads = previaEventos
      .filter(item => item.incluir)
      .map(item => ({
        titulo: item.titulo,
        data_evento: item.data_evento,
        data_fim: item.data_fim || null,
        local: item.local,
        pregador: item.pregador ? item.pregador.trim() : null,
        descricao: item.descricao
      }));

    if (payloads.length === 0) {
      alert('Selecione pelo menos um evento para salvar.');
      return;
    }

    setSalvando(true);
    try {
      await executarCriarEventosEmLote(payloads);
      setModalGerador(false);
      setEventosCustomizados([]);
      setPreviaEventos([]);
      mostrarToast(`✓ Sucesso! ${payloads.length} eventos foram gerados para o mês.`);
      carregarEventos();
    } catch (error) {
      alert('Erro ao gerar eventos em lote: ' + error.message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluirEventoAtual() {
    if (!eventoSelecionado) return;
    const confirmou = await window.confirmModal(
      'Excluir Evento',
      `Deseja realmente excluir o evento "${eventoSelecionado.titulo}"? Esta ação removerá permanentemente todas as escalas vinculadas a ele.`
    );
    if (!confirmou) return;

    try {
      await escalasService.excluirEvento(eventoSelecionado.id);
      mostrarToast('✓ Evento excluído com sucesso!');

      const novosEventos = await escalasService.listarEventos();
      setEventos(novosEventos || []);

      const filtrados = (novosEventos || []).filter(ev => {
        const data = new Date(ev.data_evento);
        return data.getMonth() === filtroMes && data.getFullYear() === filtroAno;
      });
      if (filtrados.length > 0) {
        setEventoSelecionado(filtrados[0]);
        const lista = await escalasService.listarEscalas(filtrados[0].id);
        setEscalas(lista || []);
      } else {
        setEventoSelecionado(null);
        setEscalas([]);
      }
    } catch (error) {
      alert('Erro ao excluir evento: ' + error.message);
    }
  }

  function abrirModalEditar(evento) {
    const dataFimObj = extrairHoraFim(evento);
    setEventoEditando({
      id: evento.id,
      titulo: evento.titulo,
      descricao: obterDescricaoSemMetadados(evento.descricao),
      local: evento.local || '',
      pregador: extrairPregador(evento),
      data_evento: formatarParaInputDateTime(evento.data_evento),
      data_fim: dataFimObj ? formatarParaInputDateTime(dataFimObj.toISOString()) : ''
    });
    setModalEditar(true);
  }

  async function salvarEdicaoEvento() {
    if (!eventoEditando.titulo || !eventoEditando.data_evento) {
      alert("Preencha o título e a data.");
      return;
    }
    setSalvando(true);
    try {
      const parsedInicio = parseInputDateTime(eventoEditando.data_evento);
      const parsedFim = eventoEditando.data_fim ? parseInputDateTime(eventoEditando.data_fim) : null;
      const payload = {
        titulo: eventoEditando.titulo,
        local: eventoEditando.local,
        descricao: eventoEditando.descricao,
        pregador: eventoEditando.pregador ? eventoEditando.pregador.trim() : null,
        data_evento: parsedInicio.toISOString(),
        data_fim: parsedFim ? parsedFim.toISOString() : null
      };

      const eventoAtualizado = await executarAtualizarEvento(eventoEditando.id, payload);
      setModalEditar(false);
      mostrarToast('✓ Evento atualizado com sucesso!');

      const novosEventos = await escalasService.listarEventos();
      setEventos(novosEventos || []);

      const atualizadoNaLista = novosEventos.find(e => e.id === eventoEditando.id);
      if (atualizadoNaLista) {
        setEventoSelecionado(atualizadoNaLista);
      } else {
        selecionarEvento(eventoAtualizado);
      }
    } catch (error) {
      alert("Erro ao atualizar evento: " + error.message);
    } finally {
      setSalvando(false);
    }
  }

  // Carregar todas as escalas do mês para mapear outras escalas e conflitos por pessoa
  async function carregarEscalasDoMesParaMapa(listaEventosMes, evAtual) {
    try {
      const evs = (listaEventosMes && listaEventosMes.length > 0) ? listaEventosMes : (eventos || []);
      const evIds = evs.map(e => e.id).filter(Boolean);
      if (evIds.length === 0) {
        setMapaOutrasEscalas({});
        return;
      }

      const { data: rawEscalas, error } = await supabase
        .from('escalas')
        .select(`
          id,
          evento_id,
          ministerio_id,
          funcao_id,
          pessoa_id,
          status,
          justificativa
        `)
        .in('evento_id', evIds);

      if (error) throw error;
      if (!rawEscalas || rawEscalas.length === 0) {
        setMapaOutrasEscalas({});
        return;
      }

      const mapaEventos = new Map(evs.map(ev => [ev.id, ev]));
      const minIds = [...new Set(rawEscalas.map(e => e.ministerio_id).filter(Boolean))];
      const funcIds = [...new Set(rawEscalas.map(e => e.funcao_id).filter(Boolean))];

      const [resMin, resFunc] = await Promise.all([
        minIds.length > 0 ? supabase.from('ministerios').select('id, nome').in('id', minIds) : { data: [] },
        funcIds.length > 0 ? supabase.from('ministerio_funcoes').select('id, nome').in('id', funcIds) : { data: [] }
      ]);

      const mapMin = new Map((resMin.data || []).map(m => [m.id, m.nome]));
      const mapFunc = new Map((resFunc.data || []).map(f => [f.id, f.nome]));
      const nomesDias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

      const mapaPorPessoa = {};

      rawEscalas.forEach(esc => {
        const pId = String(esc.pessoa_id || '');
        if (!pId) return;

        const st = (esc.status || '').toLowerCase();
        if (st === 'recusado' || st === 'cancelado') return;

        const ev = mapaEventos.get(esc.evento_id) || {};
        const dataInfo = obterInfoDataBrasilia(ev.data_evento);
        const diaSemanaStr = nomesDias[dataInfo.diaSemanaIndex] || '';

        const formatarHora = (dStr) => {
          if (!dStr) return '';
          try {
            const d = parseDatabaseDate(dStr);
            if (!d) return '';
            const bDate = new Date(d.getTime() - 3 * 3600 * 1000);
            const hh = String(bDate.getUTCHours()).padStart(2, '0');
            const mm = String(bDate.getUTCMinutes()).padStart(2, '0');
            return `${hh}:${mm}`;
          } catch (e) {
            return '';
          }
        };

        const horaStr = formatarHora(ev.data_evento);
        const dataFormatada = ev.data_evento
          ? `${diaSemanaStr}, ${dataInfo.diaNum}/${String(dataInfo.mesIndex + 1).padStart(2, '0')}${horaStr ? ` às ${horaStr}` : ''}`
          : 'Data a definir';

        const itemInfo = {
          id: esc.id,
          evento_id: esc.evento_id,
          evento_titulo: ev.titulo || 'Culto',
          data_evento: ev.data_evento,
          data_formatada: dataFormatada,
          dia_mes: `${dataInfo.diaNum}/${String(dataInfo.mesIndex + 1).padStart(2, '0')}`,
          dia_semana: diaSemanaStr,
          hora: horaStr,
          ministerio_id: esc.ministerio_id,
          ministerio_nome: mapMin.get(esc.ministerio_id) || 'Ministério',
          funcao_id: esc.funcao_id,
          funcao_nome: mapFunc.get(esc.funcao_id) || 'Função',
          is_mesmo_evento: Boolean(evAtual && String(esc.evento_id) === String(evAtual.id)),
          status: esc.status
        };

        if (!mapaPorPessoa[pId]) {
          mapaPorPessoa[pId] = [];
        }
        mapaPorPessoa[pId].push(itemInfo);
      });

      // Ordenar cronologicamente as escalas de cada pessoa
      Object.keys(mapaPorPessoa).forEach(pId => {
        mapaPorPessoa[pId].sort((a, b) => {
          const tA = a.data_evento ? new Date(a.data_evento).getTime() : 0;
          const tB = b.data_evento ? new Date(b.data_evento).getTime() : 0;
          return tA - tB;
        });
      });

      setMapaOutrasEscalas(mapaPorPessoa);
    } catch (err) {
      console.warn('Erro ao carregar mapa de outras escalas:', err);
    }
  }

  // Carregar dados auxiliares ao abrir modal de escalar
  async function abrirModalEscala(param = null) {
    let ev = eventoSelecionado;
    if (!ev) {
      if (eventosFiltrados && eventosFiltrados.length > 0) {
        ev = eventosFiltrados[0];
        await selecionarEvento(ev);
      } else if (eventos && eventos.length > 0) {
        ev = eventos[0];
        await selecionarEvento(ev);
      } else {
        alert('Selecione ou crie um evento na grade antes de escalar voluntários.');
        return;
      }
    }
    const ministerioId = (typeof param === 'string' || typeof param === 'number') ? String(param) : null;
    try {
      const mins = await escalasService.listarMinisterios();
      setListaMinisterios(mins || []);
      setPregadorModal(extrairPregador(ev));
      setModalEscala(true);

      // Carregar mapa de escalas do mês para verificação de outras escalas
      const listaEvsMes = (eventosFiltrados && eventosFiltrados.length > 0) ? eventosFiltrados : eventos;
      carregarEscalasDoMesParaMapa(listaEvsMes, ev);

      if (ministerioId) {
        handleSelecionarMinisterio(ministerioId);
      } else {
        setNovaEscala({ ministerio_id: '', funcao_id: '', pessoa_id: '' });
        setListaFuncoes([]);
        setListaPessoas([]);
        setAtribuicoesModal({});
      }
    } catch (error) {
      console.error('Erro ao carregar ministérios:', error);
    }
  }

  async function handleSelecionarMinisterio(ministerioId) {
    setNovaEscala(prev => ({ ...prev, ministerio_id: ministerioId, funcao_id: '', pessoa_id: '' }));
    setVoluntarioSelecionado(null);
    setBuscaVoluntario('');
    setAtribuicoesModal({});

    if (!ministerioId) {
      setListaFuncoes([]);
      setListaPessoas([]);
      return;
    }

    // Atualiza o mapa de outras escalas
    const listaEvsMes = (eventosFiltrados && eventosFiltrados.length > 0) ? eventosFiltrados : eventos;
    carregarEscalasDoMesParaMapa(listaEvsMes, eventoSelecionado);
    try {
      const funcs = await escalasService.listarFuncoes(ministerioId);
      const funcsOrdenadas = (funcs || []).slice().sort((a, b) => {
        const ordA = a.ordem !== undefined && a.ordem !== null ? Number(a.ordem) : 999999;
        const ordB = b.ordem !== undefined && b.ordem !== null ? Number(b.ordem) : 999999;
        if (ordA !== ordB) return ordA - ordB;
        return (a.nome || '').localeCompare(b.nome || '');
      });
      setListaFuncoes(funcsOrdenadas);

      let pms = await escalasService.listarPessoasMinisterio(ministerioId);
      if (!pms || pms.length === 0) {
        const { data: todasp } = await supabase
          .from('pessoas')
          .select('id, nome, status, foto_url')
          .neq('status', 'inativo')
          .order('nome');
        pms = (todasp || []).map(p => ({ pessoa_id: p.id, pessoas: p, ativo: true }));
      }

      // Pré-carregar atribuições já existentes no evento para este ministério
      const jaEscalados = escalas.filter(e => String(e.ministerio_id) === String(ministerioId));
      const mapaInicial = {};
      const jaEscaladosIds = new Set();
      jaEscalados.forEach(e => {
        if (e.funcao_id && e.pessoa_id) {
          mapaInicial[e.funcao_id] = String(e.pessoa_id);
          jaEscaladosIds.add(String(e.pessoa_id));
        }
      });
      setAtribuicoesModal(mapaInicial);

      // FILTRAR INDISPONIBILIDADE: Ocultar pessoas indisponíveis por qualquer razão
      let pmsDisponiveis = pms || [];
      if (eventoSelecionado?.data_evento && pmsDisponiveis.length > 0) {
        const pessoaIds = pmsDisponiveis.map(m => m.pessoas?.id || m.pessoa_id || m.id).filter(Boolean);

        // 1. Obter dia da semana do evento no fuso de Brasília
        const dataInfo = obterInfoDataBrasilia(eventoSelecionado.data_evento);
        const diasSemanaColunas = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
        const diaColuna = diasSemanaColunas[dataInfo.diaSemanaIndex];

        // 2. Consultar disponibilidade semanal declarada (disponibilidade_ministerial)
        const indisponiveisSemana = new Set();
        try {
          const { data: disponibilidades, error: errDisp } = await supabase
            .from('disponibilidade_ministerial')
            .select('*')
            .in('pessoa_id', pessoaIds);

          if (!errDisp && disponibilidades) {
            disponibilidades.forEach(d => {
              if (d[diaColuna] === false) {
                indisponiveisSemana.add(String(d.pessoa_id));
              }
            });
          }
        } catch (eDisp) {
          console.warn('Erro ao consultar disponibilidade_ministerial:', eDisp);
        }

        // 3. Consultar períodos de bloqueio/férias (bloqueios_escala)
        const bloqueadosData = new Set();
        try {
          const { data: bloqueios, error: errBlq } = await supabase
            .from('bloqueios_escala')
            .select('*')
            .in('pessoa_id', pessoaIds);

          if (!errBlq && bloqueios && bloqueios.length > 0) {
            const dataEventoObj = parseDatabaseDate(eventoSelecionado.data_evento) || new Date(eventoSelecionado.data_evento);
            bloqueios.forEach(b => {
              const inicio = parseDatabaseDate(b.data_inicio) || new Date(b.data_inicio);
              const fim = parseDatabaseDate(b.data_fim) || new Date(b.data_fim);
              if (dataEventoObj >= inicio && dataEventoObj <= fim) {
                bloqueadosData.add(String(b.pessoa_id));
              }
            });
          }
        } catch (eBlq) {
          console.warn('Erro ao consultar bloqueios_escala:', eBlq);
        }

        // 4. Consultar recusas ou ausências prévias registradas para este evento
        const recusadosNoEvento = new Set();
        (escalas || []).forEach(e => {
          const st = (e.status || '').toLowerCase();
          if (st === 'recusado' || st === 'ausente' || st === 'falta' || st === 'falta_justificada' || st === 'falta_injustificada' || st === 'indisponivel') {
            if (e.pessoa_id) recusadosNoEvento.add(String(e.pessoa_id));
          }
        });

        // 5. Filtrar voluntários: remover qualquer um que esteja indisponível
        pmsDisponiveis = pmsDisponiveis.filter(p => {
          const pId = String(p.pessoas?.id || p.pessoa_id || p.id || '');
          if (!pId) return false;

          // Se a pessoa já estiver escalada neste evento para este ministério, mantém para visualização da escala
          if (jaEscaladosIds.has(pId)) return true;

          // Ocultar se o cadastro da pessoa estiver inativo
          if (p.ativo === false) return false;
          if (p.pessoas?.status && p.pessoas.status.toLowerCase() !== 'ativo') return false;

          // Ocultar se declarou indisponibilidade para o dia da semana do evento
          if (indisponiveisSemana.has(pId)) return false;

          // Ocultar se estiver em período de bloqueio/férias
          if (bloqueadosData.has(pId)) return false;

          // Ocultar se recusou este evento
          if (recusadosNoEvento.has(pId)) return false;

          return true;
        });
      }

      // Ordenar alfabeticamente
      pmsDisponiveis.sort((a, b) => {
        const nomeA = (a.pessoas?.nome || a.nome || '').toLowerCase();
        const nomeB = (b.pessoas?.nome || b.nome || '').toLowerCase();
        return nomeA.localeCompare(nomeB);
      });

      setListaPessoas(pmsDisponiveis);
    } catch (error) {
      console.error('Erro ao carregar dados do ministério:', error);
    }
  }

  async function salvarApenasPregador() {
    if (!eventoSelecionado) return;
    setSalvandoPregador(true);
    try {
      const evAtualizado = await salvarPregadorEvento(eventoSelecionado.id, pregadorModal);
      if (evAtualizado) {
        setEventoSelecionado(evAtualizado);
        setEventos(prev => prev.map(e => e.id === evAtualizado.id ? evAtualizado : e));
      }
      mostrarToast('✓ Pregador do culto salvo com sucesso!');
    } catch (error) {
      console.error('Erro ao salvar pregador:', error);
      alert('Erro ao salvar pregador: ' + error.message);
    } finally {
      setSalvandoPregador(false);
    }
  }

  async function salvarEscalasMultiplas() {
    if (!eventoSelecionado) return;
    setSalvandoEscalasMultiplas(true);

    try {
      let evAtualizado = eventoSelecionado;
      // 1. Sincroniza o pregador do evento se tiver sido modificado
      const pregadorAtual = extrairPregador(eventoSelecionado);
      if (pregadorModal.trim() !== pregadorAtual.trim()) {
        evAtualizado = (await salvarPregadorEvento(eventoSelecionado.id, pregadorModal)) || eventoSelecionado;
      }

      // 2. Se um ministério estiver selecionado, salva as atribuições das funções
      const minId = novaEscala.ministerio_id;
      if (minId) {
        const jaEscalados = escalas.filter(e => String(e.ministerio_id) === String(minId));
        const jaEscaladosPorFuncao = {};
        jaEscalados.forEach(e => {
          if (e.funcao_id) {
            jaEscaladosPorFuncao[e.funcao_id] = e;
          }
        });

        for (const funcao of listaFuncoes) {
          const novaPessoaId = atribuicoesModal[funcao.id];
          const itemExistente = jaEscaladosPorFuncao[funcao.id];

          if (novaPessoaId && novaPessoaId !== '') {
            if (!itemExistente) {
              await escalasService.adicionarEscala({
                evento_id: eventoSelecionado.id,
                ministerio_id: minId,
                funcao_id: funcao.id,
                pessoa_id: novaPessoaId,
                status: 'pendente'
              });
            } else if (String(itemExistente.pessoa_id) !== String(novaPessoaId)) {
              const conflito = await escalasService.verificarConflitoEscala({
                eventoId: eventoSelecionado.id,
                pessoaId: novaPessoaId,
                ministerioId: minId,
                escalaIdIgnorar: itemExistente.id
              });
              if (conflito && conflito.temConflito) {
                const err = new Error(`ESTA_PESSOA_JA_ESCALADA::${conflito.pessoaNome}::${conflito.ministerioNome}::${conflito.eventoTitulo}`);
                err.conflito = conflito;
                throw err;
              }
              await supabase
                .from('escalas')
                .update({ pessoa_id: novaPessoaId })
                .eq('id', itemExistente.id);
            }
          } else if (itemExistente) {
            await escalasService.excluirEscala(itemExistente.id);
          }
        }
      }

      fecharModalEscala();
      await selecionarEvento(evAtualizado);
      mostrarToast(minId ? '✓ Escala e dados do evento salvos!' : '✓ Dados do evento atualizados!');
    } catch (error) {
      console.error('Erro ao salvar escalas do ministério:', error);
      if (error.conflito || error.message?.includes('ESTA_PESSOA_JA_ESCALADA')) {
        let conflitoObj = error.conflito;
        if (!conflitoObj && error.message) {
          const parts = error.message.split('::');
          conflitoObj = {
            pessoaNome: parts[1] || 'Esta pessoa',
            ministerioNome: parts[2] || 'outro ministério',
            eventoTitulo: parts[3] || eventoSelecionado?.titulo || 'este evento'
          };
        }
        setModalConflito(conflitoObj);
      } else {
        alert('Erro ao salvar: ' + error.message);
      }
    } finally {
      setSalvandoEscalasMultiplas(false);
    }
  }

  async function adicionarEscala() {
    if (!novaEscala.ministerio_id || !novaEscala.funcao_id || !voluntarioSelecionado) {
      alert('Preencha todos os campos.');
      return;
    }

    try {
      await escalasService.adicionarEscala({
        evento_id: eventoSelecionado.id,
        ministerio_id: novaEscala.ministerio_id,
        funcao_id: novaEscala.funcao_id,
        pessoa_id: voluntarioSelecionado.pessoa_id,
        status: 'pendente'
      });
      fecharModalEscala();
      selecionarEvento(eventoSelecionado);
      mostrarToast('✓ Voluntário escalado com sucesso!');
    } catch (error) {
      if (error.conflito || error.message?.includes('ESTA_PESSOA_JA_ESCALADA')) {
        let conflitoObj = error.conflito;
        if (!conflitoObj && error.message) {
          const parts = error.message.split('::');
          conflitoObj = {
            pessoaNome: parts[1] || voluntarioSelecionado?.pessoas?.nome || 'Esta pessoa',
            ministerioNome: parts[2] || 'outro ministério',
            eventoTitulo: parts[3] || eventoSelecionado?.titulo || 'este evento'
          };
        }
        setModalConflito(conflitoObj);
        return;
      }
      console.error('Erro ao escalar voluntário:', error);
      alert('Erro ao escalar: ' + error.message);
    }
  }

  async function excluirEscala(id) {
    if (!(await window.confirmModal('Remover Voluntário', 'Remover voluntário da escala?'))) return;
    try {
      await escalasService.excluirEscala(id);
      selecionarEvento(eventoSelecionado);
      mostrarToast('Voluntário removido da escala.');
    } catch (error) {
      console.error('Erro ao remover escala:', error);
    }
  }

  async function handleMudarFardamentoDia(ministerioId, fardamentoNome) {
    if (!eventoSelecionado) return;

    try {
      const fardamentosAtuais = eventoSelecionado.fardamentos || {};
      const novosFardamentos = { ...fardamentosAtuais, [ministerioId]: fardamentoNome };

      const { data, error } = await supabase
        .from('eventos_ministeriais')
        .update({ fardamentos: novosFardamentos })
        .eq('id', eventoSelecionado.id)
        .select()
        .single();

      if (error) throw error;

      setEventoSelecionado(data);
      setEventos(prev => prev.map(e => e.id === data.id ? data : e));
      mostrarToast('✓ Fardamento do dia atualizado!');
    } catch (error) {
      console.error('Erro ao atualizar fardamento do dia:', error);
      alert('Erro ao salvar fardamento: ' + error.message);
    }
  }

  async function preencherAutoEscalaModal(minIdParam) {
    const minId = minIdParam || novaEscala.ministerio_id;
    if (!minId) {
      setModalAvisoMinisterio(true);
      return;
    }
    if (!eventoSelecionado) return;

    setSalvandoEscalasMultiplas(true);
    try {
      mostrarToast('⚡ Gerando sugestões inteligentes...');
      const sugestoes = await autoEscalaService.obterSugestoes({
        eventoId: eventoSelecionado.id,
        ministerioId: minId
      });

      if (!sugestoes || sugestoes.length === 0) {
        mostrarToast('AutoEscala: nenhum voluntário adicional elegível encontrado.');
        return;
      }

      const novoMapa = { ...atribuicoesModal };
      let cont = 0;
      sugestoes.forEach(s => {
        if (s.funcao_id && s.pessoa_id) {
          novoMapa[s.funcao_id] = String(s.pessoa_id);
          cont++;
        }
      });

      setAtribuicoesModal(novoMapa);
      mostrarToast(`⚡ AutoEscala sugeriu ${cont} voluntário(s)! Revise e clique em Salvar.`);
    } catch (error) {
      console.error('Erro ao preencher AutoEscala no modal:', error);
      mostrarToast('⚠️ Erro na AutoEscala: ' + error.message);
    } finally {
      setSalvandoEscalasMultiplas(false);
    }
  }

  async function rodarAutoEscala(ministerioId) {
    if (!ministerioId) {
      setModalAvisoMinisterio(true);
      return;
    }
    if (!eventoSelecionado) return;
    await abrirModalEscala(ministerioId);
    preencherAutoEscalaModal(ministerioId);
  }

  async function responderEscala(escalaId, status) {
    try {
      await escalasService.atualizarStatusEscala(escalaId, status);
      carregarMinhasEscalas();
      if (eventoSelecionado) {
        selecionarEvento(eventoSelecionado);
      }
      mostrarToast(status === 'confirmado' ? '✓ Presença confirmada!' : 'Escala recusada.');
    } catch (error) {
      console.error('Erro ao responder escala:', error);
    }
  }

  function fecharModalEscala() {
    setModalEscala(false);
    setNovaEscala({ ministerio_id: '', funcao_id: '', pessoa_id: '' });
    setListaFuncoes([]);
    setListaPessoas([]);
    setBuscaVoluntario('');
    setVoluntarioSelecionado(null);
    setPregadorModal('');
  }

  function mostrarToast(msg) {
    setNotificacao(msg);
    setTimeout(() => setNotificacao(''), 4000);
  }

  function abrirModalApontamento(item, grupo) {
    setModalApontamento({
      escala: item,
      evento: eventoSelecionado,
      grupo: grupo
    });
    setStatusApontamento(item.status || 'confirmado');
    setJustificativaApontamento(item.justificativa || '');
  }

  function fecharModalApontamento() {
    setModalApontamento(null);
    setStatusApontamento('confirmado');
    setJustificativaApontamento('');
  }

  async function salvarApontamentoFrequencia(abrirSubstituicaoApos = false, enviarWhatsappFaltaApos = false) {
    if (!modalApontamento?.escala?.id) return;
    const escalaSalva = modalApontamento.escala;
    const grupoSalvo = modalApontamento.grupo;
    const justificativaSalva = justificativaApontamento.trim() || null;
    setSalvandoApontamento(true);
    try {
      await escalasService.atualizarStatusEscala(
        escalaSalva.id,
        statusApontamento,
        justificativaSalva,
        {
          pedido_substituicao: statusApontamento === 'recusado' || statusApontamento === 'falta_justificada' || statusApontamento === 'falta'
        }
      );

      mostrarToast(
        statusApontamento === 'confirmado' || statusApontamento === 'presente'
          ? '✓ Presença confirmada no evento!'
          : statusApontamento === 'falta_justificada'
            ? '✓ Falta justificada registrada!'
            : statusApontamento === 'falta'
              ? '⚠️ Falta injustificada / negativação registrada!'
              : statusApontamento === 'recusado'
                ? 'Escala marcada como recusada.'
                : 'Status atualizado para pendente.'
      );

      fecharModalApontamento();
      if (eventoSelecionado) {
        await selecionarEvento(eventoSelecionado);
      }
      carregarMinhasEscalas();

      if (enviarWhatsappFaltaApos) {
        enviarWhatsAppApontamentoFalta({
          ...escalaSalva,
          status: statusApontamento,
          justificativa: justificativaSalva || escalaSalva.justificativa
        }, grupoSalvo);
      }

      if (abrirSubstituicaoApos) {
        setTimeout(() => {
          abrirModalSubstituicao({
            ...escalaSalva,
            status: statusApontamento,
            justificativa: justificativaSalva || escalaSalva.justificativa
          }, grupoSalvo);
        }, 150);
      }
    } catch (error) {
      console.error('Erro ao salvar apontamento de frequência:', error);
      mostrarToast('⚠️ Erro ao salvar apontamento: ' + error.message);
    } finally {
      setSalvandoApontamento(false);
    }
  }

  async function abrirModalSubstituicao(item, grupo) {
    if (!item) return;
    setModalSubstituicao({
      escala: item,
      evento: eventoSelecionado,
      grupo: grupo
    });
    setSubstitutoSelecionado(null);
    setStatusInicialSubstituto('pendente');
    setMotivoSubstituicao(item.justificativa || '');
    setBuscaSubstituto('');
    setCarregandoCandidatos(true);

    try {
      const minId = item.ministerio_id || grupo?.id;
      let membrosMin = [];
      if (minId) {
        membrosMin = await escalasService.listarPessoasMinisterio(minId);
      }

      const mapaEscaladosNesteEvento = new Set(
        (escalas || [])
          .filter(e => String(e.id) !== String(item.id))
          .map(e => String(e.pessoa_id))
      );

      const listaFormatada = (membrosMin || [])
        .filter(m => m.pessoas && String(m.pessoa_id) !== String(item.pessoa_id))
        .map(m => {
          const jaEscaladoNesteEvento = mapaEscaladosNesteEvento.has(String(m.pessoa_id));
          return {
            ...m,
            jaEscaladoNesteEvento
          };
        });

      setCandidatosSubstitutos(listaFormatada);
    } catch (err) {
      console.error('Erro ao carregar candidatos a substituto:', err);
      mostrarToast('⚠️ Erro ao carregar voluntários: ' + err.message);
    } finally {
      setCarregandoCandidatos(false);
    }
  }

  function fecharModalSubstituicao() {
    setModalSubstituicao(null);
    setSubstitutoSelecionado(null);
    setBuscaSubstituto('');
    setMotivoSubstituicao('');
  }

  async function confirmarSubstituicao() {
    if (!modalSubstituicao?.escala?.id || !substitutoSelecionado) {
      mostrarToast('⚠️ Selecione um voluntário substituto.');
      return;
    }

    setSalvandoSubstituicao(true);
    try {
      const resSubstituicao = await escalasService.substituirVoluntarioEscala({
        escalaOriginalId: modalSubstituicao.escala.id,
        novoPessoaId: substitutoSelecionado.pessoa_id,
        statusInicial: statusInicialSubstituto,
        motivo: motivoSubstituicao.trim() || modalSubstituicao.escala.justificativa || null
      });

      mostrarToast(`✓ ${substitutoSelecionado.pessoas?.nome || 'Voluntário'} foi escalado(a) como substituto(a)! Registro original preservado.`);

      if (notificarWhatsAppSubstituto) {
        const ev = modalSubstituicao.evento;
        const min = modalSubstituicao.grupo || modalSubstituicao.escala.ministerios;
        const func = modalSubstituicao.escala.ministerio_funcoes;
        const dataInfo = obterInfoDataBrasilia(ev?.data_evento);
        const hora = obterHoraExibicao(ev);
        const nomeSubstituto = substitutoSelecionado.pessoas?.nome || 'Voluntário';
        const nomeOriginal = modalSubstituicao.escala.pessoas?.nome || 'nosso voluntário';

        const novaEscalaId = resSubstituicao?.novaEscala?.id;
        const linkParams = new URLSearchParams();
        if (novaEscalaId) linkParams.set('id', String(novaEscalaId));
        if (substitutoSelecionado?.pessoa_id) linkParams.set('pessoa', String(substitutoSelecionado.pessoa_id));
        if (Number.isFinite(dataInfo?.mesIndex)) linkParams.set('mes', String(dataInfo.mesIndex));
        if (dataInfo?.ano) linkParams.set('ano', String(dataInfo.ano));
        const linkConfirmacao = `${window.location.origin}/confirmar-escala?${linkParams.toString()}`;

        const dataFmt = `${String(dataInfo.dia).padStart(2, '0')}/${String(dataInfo.mesIndex + 1).padStart(2, '0')}/${dataInfo.ano}`;
        const texto =
          `Shalom, *${nomeSubstituto}*!\n\n` +
          `Você foi escalado(a) no ministério *${min?.nome || 'Ministério'}* na *MIB Church* para substituir *${nomeOriginal}*:\n\n` +
          `*Evento:* ${ev?.titulo || 'Culto'}\n` +
          `*Data:* ${dataFmt} às ${hora}\n` +
          `*Local:* ${ev?.local || 'Templo Local'}\n` +
          `*Função:* ${func?.nome || 'Voluntário'}\n\n` +
          `*Por favor, confirme sua escala no link oficial abaixo:*\n` +
          `${linkConfirmacao}\n\n` +
          `_Que Deus abençoe seu ministério!_`;

        const pessoaMatch = (todasPessoasSistema || []).find(p =>
          substitutoSelecionado?.pessoa_id && String(p.id) === String(substitutoSelecionado.pessoa_id)
        );
        const telBruto = substitutoSelecionado.pessoas?.telefone || pessoaMatch?.telefone || '';
        const telLimpo = String(telBruto).replace(/\D/g, '').replace(/^55/, '');

        if (telLimpo.length >= 10) {
          try {
            navigator.clipboard?.writeText?.(texto).catch(() => { });
          } catch (_) { }
          window.open(`https://wa.me/55${telLimpo}?text=${encodeURIComponent(texto)}`, '_blank');
          mostrarToast(`✓ WhatsApp aberto para avisar ${nomeSubstituto} com link de confirmação!`);
        } else {
          copiarEAbrirWhatsApp(texto, `✓ Mensagem copiada e WhatsApp aberto para avisar ${nomeSubstituto}!`);
        }
      }

      fecharModalSubstituicao();
      if (eventoSelecionado) {
        await selecionarEvento(eventoSelecionado);
      }
      carregarMinhasEscalas();
    } catch (err) {
      console.error('Erro ao efetivar substituição:', err);
      if (err.conflito) {
        setModalConflito(err.conflito);
      } else {
        mostrarToast('⚠️ Erro ao salvar substituição: ' + err.message);
      }
    } finally {
      setSalvandoSubstituicao(false);
    }
  }

  async function handleCancelarSubstituicao(item) {
    if (!item?.id) return;
    const confirma = window.confirm(`Deseja realmente cancelar a substituição de ${item.pessoas?.nome}? A vaga voltará a constar como pendente de substituto.`);
    if (!confirma) return;

    try {
      await escalasService.cancelarSubstituicao(item.id);
      mostrarToast('✓ Substituição desfeita. A escala retornou para a lista de substituições pendentes.');
      if (eventoSelecionado) {
        await selecionarEvento(eventoSelecionado);
      }
    } catch (err) {
      console.error('Erro ao cancelar substituição:', err);
      mostrarToast('⚠️ Erro ao cancelar substituição: ' + err.message);
    }
  }

  function renderStatusBadge(item, jaFoiSubstituidoFlag = null, eSubstitutoFlag = null) {
    const st = (item.status || '').toLowerCase();
    const badges = [];

    const isSubstituido = jaFoiSubstituidoFlag !== null
      ? jaFoiSubstituidoFlag
      : Boolean(item.substituido_por_pessoa_id || item.substituto);

    const isAtuandoComoSubstituto = eSubstitutoFlag !== null
      ? eSubstitutoFlag
      : Boolean(item.substituindo_pessoa_id || item.substituindo);

    if (isSubstituido) {
      badges.push(
        <span key="subst-por" className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 border border-purple-300 flex items-center gap-1 shadow-2xs" title={`Substituído por: ${item.substituto?.nome || 'Substituto'}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-purple-600 inline-block" />
          Substituído
        </span>
      );
    }

    if (isAtuandoComoSubstituto) {
      badges.push(
        <span key="subst-de" className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 border border-blue-300 flex items-center gap-1 shadow-2xs" title={`Substituindo: ${item.substituindo?.nome || 'Voluntário'}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 inline-block" />
          Substituto
        </span>
      );
    }

    if (st === 'confirmado' || st === 'presente') {
      badges.push(
        <span key="st-conf" className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
          Confirmado
        </span>
      );
    } else if (st === 'falta_justificada' || st === 'ausente_justificado') {
      badges.push(
        <span key="st-fj" className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1" title={item.justificativa ? `Justificativa: ${item.justificativa}` : 'Falta Justificada'}>
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
          Falta Justificada
        </span>
      );
    } else if (st === 'falta' || st === 'falta_injustificada' || st === 'ausente') {
      badges.push(
        <span key="st-f" className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1" title="Falta Injustificada / Negativação">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-600 inline-block" />
          Falta / Negativação
        </span>
      );
    } else if (st === 'recusado') {
      badges.push(
        <span key="st-rec" className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200 flex items-center gap-1" title={item.justificativa ? `Motivo da Recusa: ${item.justificativa}` : 'Recusado pelo voluntário'}>
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
          Recusado
        </span>
      );
    } else {
      badges.push(
        <span key="st-pend" className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block" />
          Pendente
        </span>
      );
    }

    return <div className="flex items-center gap-1 flex-wrap">{badges}</div>;
  }

  function obterIconeMinisterio(nome, iconeDefinido) {
    if (iconeDefinido && typeof iconeDefinido === 'string' && iconeDefinido.trim()) return iconeDefinido.trim();
    const n = (nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (n.includes('manuten') || n.includes('obras') || n.includes('patrimon')) return 'Wrench';
    if (n.includes('louvor') || n.includes('musica') || n.includes('coral') || n.includes('banda') || n.includes('vocal')) return 'Music';
    if (n.includes('midia') || n.includes('som') || n.includes('audio') || n.includes('transmiss') || n.includes('foto') || n.includes('projec')) return 'Clapperboard';
    if (n.includes('diacon') || n.includes('recep') || n.includes('portaria') || n.includes('acolh') || n.includes('usher')) return 'HelpingHand';
    if (n.includes('infantil') || n.includes('kid') || n.includes('crianca') || n.includes('junior') || n.includes('maternal') || n.includes('bercar')) return 'Smile';
    if (n.includes('danca') || n.includes('coreograf') || n.includes('teatro') || n.includes('arte')) return 'Sparkles';
    if (n.includes('intercess') || n.includes('oracao') || n.includes('sentinela') || n.includes('clamor')) return 'Shield';
    if (n.includes('ensino') || n.includes('escola') || n.includes('ebd') || n.includes('discipul')) return 'BookOpen';
    if (n.includes('jovem') || n.includes('juvent') || n.includes('adolesc') || n.includes('teen') || n.includes('conect')) return 'Flame';
    if (n.includes('mulher') || n.includes('elas') || n.includes('rute') || n.includes('ester') || n.includes('perola')) return 'Heart';
    if (n.includes('homem') || n.includes('varao') || n.includes('hombrid')) return 'Compass';
    if (n.includes('casal') || n.includes('familia') || n.includes('matrimon')) return 'Heart';
    if (n.includes('social') || n.includes('missao') || n.includes('missoes') || n.includes('evangel')) return 'Globe';
    if (n.includes('culto') || n.includes('preg') || n.includes('pastoral') || n.includes('palavra')) return 'Scroll';
    return 'Sparkles';
  }

  function obterCorMinisterio(nome, corDefinida) {
    if (corDefinida && typeof corDefinida === 'string' && corDefinida.trim() && corDefinida.toLowerCase() !== '#ffffff' && corDefinida.toLowerCase() !== '#fff') {
      return corDefinida.trim();
    }
    const n = (nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (n.includes('manuten') || n.includes('obras') || n.includes('patrimon')) return '#0f766e'; // Teal / Esmeralda Escuro
    if (n.includes('louvor') || n.includes('musica') || n.includes('coral')) return '#8b5cf6'; // Roxo Vibrante
    if (n.includes('midia') || n.includes('som') || n.includes('audio') || n.includes('transmiss')) return '#0284c7'; // Azul Oceano
    if (n.includes('diacon') || n.includes('recep') || n.includes('acolh')) return '#059669'; // Esmeralda
    if (n.includes('infantil') || n.includes('kid') || n.includes('crianca')) return '#f59e0b'; // Âmbar / Laranja
    if (n.includes('danca') || n.includes('arte') || n.includes('teatro')) return '#ec4899'; // Rosa
    if (n.includes('intercess') || n.includes('oracao')) return '#6366f1'; // Índigo
    if (n.includes('ensino') || n.includes('escola') || n.includes('ebd')) return '#0d9488'; // Teal
    if (n.includes('jovem') || n.includes('juvent') || n.includes('adolesc')) return '#ea580c'; // Laranja Quente
    if (n.includes('mulher') || n.includes('elas')) return '#c026d3'; // Fúcsia
    if (n.includes('homem') || n.includes('varao')) return '#1e40af'; // Azul Real
    if (n.includes('culto') || n.includes('preg') || n.includes('pastoral')) return '#1e3a8a'; // Azul Marinho
    return '#4f46e5';
  }

  // Agrupar escalas do evento atual por ministério com cores e ícones dinâmicos
  const escalasAgrupadas = useMemo(() => {
    const mapaMinisteriosObj = new Map(listaMinisterios.map(m => [m.id, m]));
    const mapaMinisteriosNome = new Map(listaMinisterios.map(m => [(m.nome || '').toLowerCase().trim(), m]));

    const acc = escalas.reduce((map, item) => {
      const minNome = item.ministerios?.nome || 'Sem Ministério';
      const minObj = (item.ministerio_id && mapaMinisteriosObj.get(item.ministerio_id)) ||
        (mapaMinisteriosNome.get(minNome.toLowerCase().trim())) ||
        item.ministerios || {};

      const minCor = obterCorMinisterio(minNome, minObj?.cor_principal || item.ministerios?.cor_principal);
      const minIcone = obterIconeMinisterio(minNome, minObj?.icone || item.ministerios?.icone);

      if (!map[minNome]) {
        map[minNome] = {
          id: item.ministerio_id || minObj?.id,
          nome: minNome,
          cor_principal: minCor,
          icone: minIcone,
          fardamentos: minObj?.fardamentos || item.ministerios?.fardamentos || [],
          itens: []
        };
      }
      map[minNome].itens.push(item);
      return map;
    }, {});

    // Se houver pregador definido no evento, incluir na função de Pregação do ministério Cultos
    const pregadorEv = extrairPregador(eventoSelecionado);
    if (pregadorEv && eventoSelecionado) {
      // Procura ministério Cultos nos grupos existentes ou na lista de ministérios
      let minCultosEntry = Object.values(acc).find(g => isMinisterioCultos(g.nome));
      if (!minCultosEntry) {
        const minCultosObj = listaMinisterios.find(m => isMinisterioCultos(m.nome));
        const nomeMin = minCultosObj?.nome || 'Cultos';
        const corMin = obterCorMinisterio(nomeMin, minCultosObj?.cor_principal || '#1e3a8a');
        const iconeMin = obterIconeMinisterio(nomeMin, minCultosObj?.icone || '⛪');

        acc[nomeMin] = {
          id: minCultosObj?.id,
          nome: nomeMin,
          cor_principal: corMin,
          icone: iconeMin,
          fardamentos: minCultosObj?.fardamentos || [],
          itens: []
        };
        minCultosEntry = acc[nomeMin];
      }

      if (minCultosEntry) {
        const jaTemFuncPregacao = minCultosEntry.itens.some(i =>
          (i.ministerio_funcoes?.nome || '').toLowerCase().includes('prega') ||
          (i.ministerio_funcoes?.nome || '').toLowerCase().includes('palavra')
        );
        if (!jaTemFuncPregacao) {
          const pessoaCadastrada = (todasPessoasSistema || []).find(p =>
            p.nome && p.nome.trim().toLowerCase() === pregadorEv.trim().toLowerCase()
          );
          minCultosEntry.itens.unshift({
            id: `pregador-manual-${eventoSelecionado.id}`,
            isPregadorManual: true,
            evento_id: eventoSelecionado.id,
            ministerio_id: minCultosEntry.id,
            pessoa_id: pessoaCadastrada?.id || null,
            pessoas: {
              id: pessoaCadastrada?.id || null,
              nome: pregadorEv,
              telefone: pessoaCadastrada?.telefone || null
            },
            ministerio_funcoes: { nome: 'Pregação' },
            status: eventoSelecionado?.fardamentos?._pregador_status || 'confirmado',
            justificativa: eventoSelecionado?.fardamentos?._pregador_justificativa || null
          });
        } else {
          // Se já tem item de pregação mas o nome estava vazio, preenche com o pregador do evento
          minCultosEntry.itens = minCultosEntry.itens.map(i => {
            const ehPrega = (i.ministerio_funcoes?.nome || '').toLowerCase().includes('prega') || (i.ministerio_funcoes?.nome || '').toLowerCase().includes('palavra');
            if (ehPrega && !i.pessoas?.nome) {
              return { ...i, pessoas: { nome: pregadorEv } };
            }
            return i;
          });
        }
      }
    }

    // Ordena os voluntários dentro de cada ministério pela ordem cadastrada das funções
    Object.values(acc).forEach(grupo => {
      grupo.itens.sort((a, b) => {
        if (a.isPregadorManual) return -1;
        if (b.isPregadorManual) return 1;
        const ordA = a.ministerio_funcoes?.ordem !== undefined && a.ministerio_funcoes?.ordem !== null ? Number(a.ministerio_funcoes.ordem) : 999999;
        const ordB = b.ministerio_funcoes?.ordem !== undefined && b.ministerio_funcoes?.ordem !== null ? Number(b.ministerio_funcoes.ordem) : 999999;
        if (ordA !== ordB) return ordA - ordB;
        return (a.ministerio_funcoes?.nome || '').localeCompare(b.ministerio_funcoes?.nome || '');
      });
    });

    return acc;
  }, [escalas, eventoSelecionado, listaMinisterios, todasPessoasSistema]);

  // Filtrar voluntários no modal de escalação
  const voluntáriosFiltrados = useMemo(() => {
    return listaPessoas
      .filter(p => p.pessoas?.nome.toLowerCase().includes(buscaVoluntario.toLowerCase()))
      .slice(0, 5);
  }, [listaPessoas, buscaVoluntario]);

  // Filtrar eventos por período
  const eventosFiltrados = useMemo(() => {
    return eventos.filter(ev => {
      const dataInfo = obterInfoDataBrasilia(ev.data_evento);
      return dataInfo.mesIndex === filtroMes && dataInfo.ano === filtroAno;
    });
  }, [eventos, filtroMes, filtroAno]);

  // Lista de meses que possuem eventos cadastrados para navegação inteligente
  const listaMesesComEventos = useMemo(() => {
    const mapa = new Map();
    (eventos || []).forEach(ev => {
      const dataInfo = obterInfoDataBrasilia(ev.data_evento);
      const chave = `${dataInfo.ano}-${String(dataInfo.mesIndex).padStart(2, '0')}`;
      if (!mapa.has(chave)) {
        mapa.set(chave, {
          mesIndex: dataInfo.mesIndex,
          ano: dataInfo.ano,
          total: 1
        });
      } else {
        mapa.get(chave).total += 1;
      }
    });
    return Array.from(mapa.values()).sort((a, b) => a.ano === b.ano ? a.mesIndex - b.mesIndex : a.ano - b.ano);
  }, [eventos]);

  // Auxiliar para copiar texto e abrir WhatsApp
  async function copiarEAbrirWhatsApp(texto, toastMsg) {
    let copiou = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(texto);
        copiou = true;
      }
    } catch (err) {
      console.warn('Clipboard write failed:', err);
    }

    if (!copiou) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = texto;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        copiou = true;
      } catch (_) { }
    }

    try {
      const urlWa = `https://api.whatsapp.com/send?text=${encodeURIComponent(texto)}`;
      window.open(urlWa, '_blank');
    } catch (_) { }

    mostrarToast(toastMsg);
  }

  // Copiar escala formatada para WhatsApp
  function copiarWhatsApp() {
    if (!eventoSelecionado || escalas.length === 0) {
      mostrarToast('⚠️ Nenhum voluntário escalado para este evento.');
      return;
    }

    const dataInfo = obterInfoDataBrasilia(eventoSelecionado.data_evento);
    const nomesDiasLongos = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    const nomesMeses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

    const diaSemanaLong = nomesDiasLongos[dataInfo.diaSemanaIndex];
    const mesNome = nomesMeses[dataInfo.mesIndex];

    const dataFormatada = `${diaSemanaLong}, ${Number(dataInfo.diaNum)} de ${mesNome}`;
    const horaFormatada = obterHoraExibicao(eventoSelecionado);
    const pregador = extrairPregador(eventoSelecionado);

    let texto = `*MIB CHURCH — ESCALA DE VOLUNTÁRIOS*\n`;
    texto += `*EVENTO:* ${eventoSelecionado.titulo.toUpperCase()}\n`;
    texto += `*DATA:* ${dataFormatada} às ${horaFormatada}\n`;
    texto += `*LOCAL:* ${eventoSelecionado.local || 'Templo Sede'}\n`;
    if (pregador) {
      texto += `*PREGADOR:* ${pregador}\n`;
    }
    texto += `\n`;

    Object.entries(escalasAgrupadas).forEach(([minNome, grupo]) => {
      const fardaSel = eventoSelecionado?.fardamentos?.[grupo.id];
      texto += `*${minNome.toUpperCase()}*${fardaSel ? ` _(Farda: ${fardaSel})_` : ''}\n`;
      grupo.itens.forEach(item => {
        const statusTexto = item.status === 'confirmado' ? '(Confirmado)' : item.status === 'recusado' ? '(Recusado)' : '(Pendente)';
        texto += ` • _${item.ministerio_funcoes?.nome || 'Função'}:_ *${item.pessoas?.nome}* ${statusTexto}\n`;
      });
      texto += `\n`;
    });

    copiarEAbrirWhatsApp(texto, '✓ Escala copiada e WhatsApp aberto!');
  }

  // Copiar escala de um ministério específico para WhatsApp
  function copiarWhatsAppMinisterio(grupo) {
    if (!eventoSelecionado || !grupo || grupo.itens.length === 0) {
      mostrarToast('⚠️ Nenhum voluntário escalado para este ministério.');
      return;
    }

    const dataInfo = obterInfoDataBrasilia(eventoSelecionado.data_evento);
    const nomesDiasLongos = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    const nomesMeses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

    const diaSemanaLong = nomesDiasLongos[dataInfo.diaSemanaIndex];
    const mesNome = nomesMeses[dataInfo.mesIndex];

    const dataFormatada = `${diaSemanaLong}, ${Number(dataInfo.diaNum)} de ${mesNome}`;
    const horaFormatada = obterHoraExibicao(eventoSelecionado);
    const pregador = extrairPregador(eventoSelecionado);

    let texto = `*MIB CHURCH — ESCALA DE VOLUNTÁRIOS*\n`;
    texto += `*EVENTO:* ${eventoSelecionado.titulo.toUpperCase()}\n`;
    texto += `*DATA:* ${dataFormatada} às ${horaFormatada}\n`;
    texto += `*LOCAL:* ${eventoSelecionado.local || 'Templo Sede'}\n`;
    if (pregador) {
      texto += `*PREGADOR:* ${pregador}\n`;
    }
    texto += `\n`;

    const fardaSel = eventoSelecionado?.fardamentos?.[grupo.id];
    texto += `*${grupo.nome.toUpperCase()}*${fardaSel ? ` _(Farda: ${fardaSel})_` : ''}\n`;
    grupo.itens.forEach(item => {
      const statusTexto = item.status === 'confirmado' ? '(Confirmado)' : item.status === 'recusado' ? '(Recusado)' : '(Pendente)';
      texto += ` • _${item.ministerio_funcoes?.nome || 'Função'}:_ *${item.pessoas?.nome}* ${statusTexto}\n`;
    });

    copiarEAbrirWhatsApp(texto, `✓ Escala do ${grupo.nome} copiada e WhatsApp aberto!`);
  }

  // Copiar link de confirmação com todas as escalas do voluntário no mês e abrir WhatsApp
  async function copiarWhatsAppVoluntario(item, grupo) {
    if (!item) return;

    const nomesDiasLongos = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    const nomesMeses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const nomePessoa = item.pessoas?.nome || 'irmão(ã)';
    const pessoaMatch = (todasPessoasSistema || []).find(p =>
      p.nome && p.nome.trim().toLowerCase() === nomePessoa.trim().toLowerCase()
    );
    const resolvedPessoaId = item.pessoa_id || pessoaMatch?.id || null;
    const resolvedTelefone = item.pessoas?.telefone || pessoaMatch?.telefone || '';

    try {
      // 1. Obter todos os eventos do mês filtrado
      const evsMes = eventosFiltrados && eventosFiltrados.length > 0
        ? eventosFiltrados
        : (eventoSelecionado ? [eventoSelecionado] : []);
      const eventIds = evsMes.map(e => e.id).filter(Boolean);

      // 2. Buscar todas as escalas da pessoa no mês
      let escalasPessoaMes = [];
      if (resolvedPessoaId && eventIds.length > 0) {
        const { data: escData } = await supabase
          .from('escalas')
          .select(`
            id,
            evento_id,
            ministerio_id,
            funcao_id,
            status,
            ministerios (id, nome),
            ministerio_funcoes (id, nome),
            eventos_ministeriais (id, titulo, data_evento, data_fim, local, pregador, fardamentos)
          `)
          .eq('pessoa_id', resolvedPessoaId)
          .in('evento_id', eventIds);

        if (escData && escData.length > 0) {
          escalasPessoaMes = escData;
        }
      }

      // Incluir eventos do mês em que a pessoa está como pregador manual
      if (nomePessoa && nomePessoa !== 'irmão(ã)') {
        const minCultosObj = listaMinisterios.find(m => isMinisterioCultos(m.nome)) || grupo || item.ministerios || { nome: 'Cultos' };
        evsMes.forEach(ev => {
          const pregEv = extrairPregador(ev);
          if (pregEv && pregEv.trim().toLowerCase() === nomePessoa.trim().toLowerCase()) {
            const jaTemPregaNoEvento = escalasPessoaMes.some(esc =>
              String(esc.evento_id) === String(ev.id) &&
              ((esc.ministerio_funcoes?.nome || '').toLowerCase().includes('prega') ||
                (esc.ministerio_funcoes?.nome || '').toLowerCase().includes('palavra'))
            );
            if (!jaTemPregaNoEvento) {
              escalasPessoaMes.push({
                id: `pregador-manual-${ev.id}`,
                isPregadorManual: true,
                evento_id: ev.id,
                ministerio_id: minCultosObj?.id || grupo?.id || item.ministerio_id,
                status: ev?.fardamentos?._pregador_status || 'confirmado',
                ministerios: minCultosObj,
                ministerio_funcoes: { nome: 'Pregação' },
                eventos_ministeriais: ev
              });
            }
          }
        });
      }

      // Se não encontrou outras escalas ou não retornou dados, usa a escala atual
      if (escalasPessoaMes.length === 0) {
        escalasPessoaMes = [{
          ...item,
          ministerios: grupo || item.ministerios,
          eventos_ministeriais: eventoSelecionado
        }];
      }

      // Ordenar cronologicamente
      escalasPessoaMes.sort((a, b) => {
        const tA = a.eventos_ministeriais?.data_evento ? new Date(a.eventos_ministeriais.data_evento).getTime() : 0;
        const tB = b.eventos_ministeriais?.data_evento ? new Date(b.eventos_ministeriais.data_evento).getTime() : 0;
        return tA - tB;
      });

      const mesNomeCapitalizado = nomesMeses[filtroMes]
        ? (nomesMeses[filtroMes].charAt(0).toUpperCase() + nomesMeses[filtroMes].slice(1))
        : 'Mês';

      const pregadorQuery = item.isPregadorManual ? `&pregador=${encodeURIComponent(nomePessoa)}` : '';
      const linkConfirmacao = `${window.location.origin}/confirmar-escala?id=${encodeURIComponent(item.id)}&pessoa=${resolvedPessoaId || ''}&mes=${filtroMes}&ano=${filtroAno}${pregadorQuery}`;

      let texto = `Shalom, *${nomePessoa}*!\n\n`;
      if (escalasPessoaMes.length > 1) {
        texto += `Você foi escalado(a) para servir na *MIB Church* no mês de *${mesNomeCapitalizado}/${filtroAno}* (${escalasPessoaMes.length} escalas):\n\n`;
      } else {
        texto += `Você foi escalado(a) para servir na *MIB Church* em *${mesNomeCapitalizado}/${filtroAno}*:\n\n`;
      }

      escalasPessoaMes.forEach((esc, idx) => {
        const ev = esc.eventos_ministeriais || eventoSelecionado;
        const dataInfo = obterInfoDataBrasilia(ev?.data_evento);
        const diaSemanaLong = nomesDiasLongos[dataInfo.diaSemanaIndex];
        const mesNome = nomesMeses[dataInfo.mesIndex];
        const horaStr = obterHoraExibicao(ev);
        const minNome = esc.ministerios?.nome || grupo?.nome || '';
        const funcNome = esc.ministerio_funcoes?.nome || 'Voluntário';
        const fardaSel = ev?.fardamentos?.[esc.ministerio_id || grupo?.id];

        const statusTexto = esc.status === 'confirmado' ? '(Confirmado)' : esc.status === 'recusado' ? '(Recusado)' : '(Pendente)';

        texto += `*${idx + 1}. ${diaSemanaLong ? diaSemanaLong.toUpperCase() : ''}, ${Number(dataInfo.diaNum)} de ${mesNome} às ${horaStr}* ${statusTexto}\n`;
        texto += ` • Evento: ${ev?.titulo || 'Culto'}\n`;
        if (minNome) texto += ` • Ministério: ${minNome}\n`;
        texto += ` • Função: ${funcNome}\n`;
        if (fardaSel) texto += ` • Farda: ${fardaSel}\n`;
        if (ev?.local) texto += ` • Local: ${ev.local}\n`;
        texto += `\n`;
      });

      texto += `*Por favor, confirme todas as suas escalas clicando no link abaixo:*\n`;
      texto += `${linkConfirmacao}\n`;

      const telLimpo = resolvedTelefone ? String(resolvedTelefone).replace(/\D/g, '') : '';
      if (telLimpo && telLimpo.length >= 10) {
        const urlWa = `https://wa.me/55${telLimpo}?text=${encodeURIComponent(texto)}`;
        try {
          navigator.clipboard?.writeText?.(texto).catch(() => { });
        } catch (_) { }
        window.open(urlWa, '_blank');
        mostrarToast(`✓ Mensagem com ${escalasPessoaMes.length} escala(s) de ${nomePessoa} aberta no WhatsApp!`);
      } else {
        copiarEAbrirWhatsApp(texto, `✓ Link com ${escalasPessoaMes.length} escala(s) de ${nomePessoa} copiado para WhatsApp!`);
      }
    } catch (err) {
      console.error('Erro ao gerar mensagem de escalas do mês:', err);
      // Fallback para link simples
      const pregadorQuery = item.isPregadorManual ? `&pregador=${encodeURIComponent(nomePessoa)}` : '';
      const linkSimples = `${window.location.origin}/confirmar-escala?id=${encodeURIComponent(item.id)}${pregadorQuery}`;
      copiarEAbrirWhatsApp(`Olá, *${nomePessoa}*! Por favor, confirme sua escala na MIB Church no link: ${linkSimples}`, `✓ Link copiado!`);
    }
  }

  // Enviar apontamento de falta injustificada / negativação para o WhatsApp do voluntário com versículo bíblico
  function enviarWhatsAppApontamentoFalta(item, grupo) {
    if (!item) return;

    const nomesDiasLongos = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    const nomesMeses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

    const nomePessoa = item.pessoas?.nome || 'irmão(ã)';
    const primeiroNome = String(nomePessoa).trim().split(/\s+/)[0] || 'irmão(ã)';
    const pessoaMatch = (todasPessoasSistema || []).find(p =>
      (item.pessoa_id && String(p.id) === String(item.pessoa_id)) ||
      (p.nome && p.nome.trim().toLowerCase() === nomePessoa.trim().toLowerCase())
    );
    const resolvedTelefone = item.pessoas?.telefone || pessoaMatch?.telefone || '';

    const ev = eventoSelecionado || item.eventos_ministeriais;
    const tituloEvento = ev?.titulo || 'Culto / Evento';
    let dataFormatada = '';
    if (ev?.data_evento) {
      const dataInfo = obterInfoDataBrasilia(ev.data_evento);
      const diaSemanaLong = nomesDiasLongos[dataInfo.diaSemanaIndex];
      const mesNome = nomesMeses[dataInfo.mesIndex];
      const horaStr = obterHoraExibicao(ev);
      dataFormatada = `${diaSemanaLong ? diaSemanaLong.charAt(0).toUpperCase() + diaSemanaLong.slice(1) : ''}, ${Number(dataInfo.diaNum)} de ${mesNome} às ${horaStr}`;
    }

    const minNome = grupo?.nome || item.ministerios?.nome || '';
    const funcNome = item.ministerio_funcoes?.nome || 'Voluntário';
    const observacao = limparTextoJustificativa(item.justificativa);

    let texto = `Graça e Paz, *${primeiroNome}*!\n\n`;
    texto += `Passando com carinho para comunicar o registro de *apontamento de falta sem justificativa* na sua escala ministerial:\n\n`;
    texto += `*Evento:* ${tituloEvento}\n`;
    if (dataFormatada) texto += `*Data:* ${dataFormatada}\n`;
    if (minNome) texto += `*Ministério:* ${minNome}\n`;
    texto += `*Função:* ${funcNome}\n`;
    if (observacao) texto += `*Observação:* ${observacao}\n`;
    texto += `\nSentimos a sua falta servindo conosco! Quando houver qualquer imprevisto, por favor, avise a liderança com antecedência para que possamos organizar uma substituição e zelar juntos pela excelência na casa de Deus.\n\n`;
    texto += `_"Tudo o que fizerem, façam de todo o coração, como para o Senhor, e não para os homens."_ *(Colossenses 3:23)*\n\n`;
    texto += `Contamos com você na obra do Senhor!`;

    const rawTel = String(resolvedTelefone || '').replace(/\D/g, '');
    const telLimpo = (rawTel.length === 10 || rawTel.length === 11) ? `55${rawTel}` : rawTel;

    if (telLimpo && telLimpo.length >= 12) {
      const urlWa = `https://api.whatsapp.com/send?phone=${telLimpo}&text=${encodeURIComponent(texto)}`;
      try {
        navigator.clipboard?.writeText?.(texto).catch(() => { });
      } catch (_) { }
      window.open(urlWa, '_blank', 'noopener,noreferrer');
      mostrarToast(`✓ Mensagem de apontamento aberta no WhatsApp de ${primeiroNome}!`);
    } else {
      copiarEAbrirWhatsApp(texto, `✓ Mensagem de apontamento copiada (sem telefone cadastrado para ${primeiroNome}).`);
    }
  }

  // Sincroniza dados para a exportação da escala mensal
  useEffect(() => {
    if (!modalExportarMensal || !minExportarId) {
      setDadosMensaisExportar([]);
      setFuncoesExportar([]);
      return;
    }

    async function buscarDadosMensais() {
      setCarregandoExportar(true);
      try {
        const eventIds = eventosFiltrados.map(e => e.id);
        if (eventIds.length === 0) {
          setDadosMensaisExportar([]);
          setFuncoesExportar([]);
          return;
        }
        const [dados, funcs] = await Promise.all([
          escalasService.listarEscalasMes(eventIds, minExportarId),
          escalasService.listarFuncoes(minExportarId)
        ]);

        setDadosMensaisExportar(dados || []);

        let funcsOrdenadas = (funcs || []).slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

        // Se houver funções encontradas nas próprias escalas que não estejam na lista de funções, adicioná-las
        (dados || []).forEach(d => {
          if (d.funcao_id && !funcsOrdenadas.some(f => String(f.id) === String(d.funcao_id))) {
            funcsOrdenadas.push({
              id: d.funcao_id,
              nome: d.ministerio_funcoes?.nome || 'Função'
            });
          }
        });

        // Se for ministério Cultos e não tiver função de Pregação, inclui na lista para exibição
        const minSel = listaMinisterios.find(m => String(m.id) === String(minExportarId));
        if (minSel && isMinisterioCultos(minSel.nome)) {
          const temPregacao = funcsOrdenadas.some(f => f.nome?.toLowerCase().includes('prega') || f.nome?.toLowerCase().includes('palavra'));
          if (!temPregacao) {
            funcsOrdenadas = [{ id: '_pregacao_cultos', nome: 'Pregação' }, ...funcsOrdenadas];
          }
        }
        setFuncoesExportar(funcsOrdenadas);
      } catch (error) {
        console.error('Erro ao carregar dados da escala mensal para exportação:', error);
      } finally {
        setCarregandoExportar(false);
      }
    }

    buscarDadosMensais();
  }, [modalExportarMensal, minExportarId, filtroMes, filtroAno, eventosFiltrados]);

  // Exportar PNG da escala mensal
  async function handleExportarMensalPNG(isDownloadOnly = false) {
    if (!minExportarId) return;
    const ministerio = listaMinisterios.find(m => String(m.id) === String(minExportarId));
    if (!ministerio) return;

    setCarregandoExportar(true);
    const container = document.createElement('div');
    try {
      container.style.cssText = 'position:fixed;left:-9999px;top:0;width:1080px;';
      document.body.appendChild(container);

      const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
      const nomesDias = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];

      // Obter dados frescos e confiáveis diretamente do serviço
      const eventIds = eventosFiltrados.map(e => e.id);
      let dados = dadosMensaisExportar;
      let funcs = funcoesExportar;

      try {
        const [dadosFresh, funcsFresh] = await Promise.all([
          escalasService.listarEscalasMes(eventIds, minExportarId),
          escalasService.listarFuncoes(minExportarId)
        ]);
        if (dadosFresh) dados = dadosFresh;
        if (funcsFresh && funcsFresh.length > 0) {
          funcs = funcsFresh.slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
        }
      } catch (errFresh) {
        console.warn('Usando fallback do estado local para exportação:', errFresh);
      }

      // Garantir que todas as funções usadas nas escalas estejam presentes
      let funcoesLista = (funcs || []).slice();
      (dados || []).forEach(d => {
        if (d.funcao_id && !funcoesLista.some(f => String(f.id) === String(d.funcao_id))) {
          funcoesLista.push({
            id: d.funcao_id,
            nome: d.ministerio_funcoes?.nome || 'Função'
          });
        }
      });

      if (isMinisterioCultos(ministerio.nome)) {
        const temPregacao = funcoesLista.some(f => f.nome?.toLowerCase().includes('prega') || f.nome?.toLowerCase().includes('palavra'));
        if (!temPregacao) {
          funcoesLista = [{ id: '_pregacao_cultos', nome: 'Pregação' }, ...funcoesLista];
        }
      }

      const minCor = obterCorMinisterio(ministerio.nome, ministerio.cor_principal) || '#3b82f6';

      const cardsHTML = eventosFiltrados.map((ev) => {
        const dataInfo = obterInfoDataBrasilia(ev.data_evento);
        const diaSemanaStr = nomesDias[dataInfo.diaSemanaIndex];

        // Filtra voluntários deste evento e ministério usando String() para comparação segura
        const atribuicoes = (dados || []).filter(item => String(item.evento_id) === String(ev.id));
        const pregadorEv = extrairPregador(ev);
        const hasVolunteers = atribuicoes.length > 0 || (pregadorEv && isMinisterioCultos(ministerio.nome));

        let assignmentsHTML = '';

        if (hasVolunteers) {
          if (funcoesLista.length > 0) {
            // Mapeia pelas funções registradas
            const renderedFuncaoIds = new Set();
            const listItems = funcoesLista.map((func) => {
              renderedFuncaoIds.add(String(func.id));
              const item = atribuicoes.find(att => String(att.funcao_id) === String(func.id));
              const isFuncPregacao = func.nome?.toLowerCase().includes('prega') || func.nome?.toLowerCase().includes('palavra') || func.id === '_pregacao_cultos';
              const nomePessoa = item?.pessoas?.nome || (isFuncPregacao && pregadorEv ? pregadorEv : '— —');
              const statusIcon = item
                ? (item.status === 'confirmado' ? '🟢' : item.status === 'recusado' ? '🔴' : '🟡')
                : (isFuncPregacao && pregadorEv ? '🟢' : '');

              return `
                <div style="display:flex; flex-direction:column; gap:2px; text-align:left;">
                  <div style="font-size:12px; font-weight:900; text-transform:uppercase; letter-spacing:0.1em; color:${minCor}; opacity:0.9;">
                    ${func.nome}
                  </div>
                  <div style="display:flex; align-items:center; gap:8px;">
                    <span style="font-size:24px; font-weight:800; color:${nomePessoa !== '— —' ? '#0f172a' : '#94a3b8'}; font-style:${nomePessoa !== '— —' ? 'normal' : 'italic'};">${nomePessoa}</span>
                    ${statusIcon ? `<span style="font-size:12px;">${statusIcon}</span>` : ''}
                  </div>
                </div>
              `;
            });

            // Se houver atribuições que não casaram com nenhuma função acima
            atribuicoes.forEach(att => {
              if (!att.funcao_id || !renderedFuncaoIds.has(String(att.funcao_id))) {
                const nomeFunc = att.ministerio_funcoes?.nome || 'Voluntário';
                const nomePessoa = att.pessoas?.nome || 'Voluntário';
                const statusIcon = att.status === 'confirmado' ? '🟢' : att.status === 'recusado' ? '🔴' : '🟡';
                listItems.push(`
                  <div style="display:flex; flex-direction:column; gap:2px; text-align:left;">
                    <div style="font-size:12px; font-weight:900; text-transform:uppercase; letter-spacing:0.1em; color:${minCor}; opacity:0.9;">
                      ${nomeFunc}
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                      <span style="font-size:24px; font-weight:800; color:#0f172a;">${nomePessoa}</span>
                      <span style="font-size:12px;">${statusIcon}</span>
                    </div>
                  </div>
                `);
              }
            });

            assignmentsHTML = listItems.join('');
          } else {
            // Se não houver funções cadastradas, lista direto as atribuições existentes
            assignmentsHTML = atribuicoes.map(att => {
              const nomePessoa = att.pessoas?.nome || 'Voluntário';
              const nomeFunc = att.ministerio_funcoes?.nome || 'Voluntário';
              const statusIcon = att.status === 'confirmado' ? '🟢' : att.status === 'recusado' ? '🔴' : '🟡';
              return `
                <div style="display:flex; flex-direction:column; gap:2px; text-align:left;">
                  <div style="font-size:12px; font-weight:900; text-transform:uppercase; letter-spacing:0.1em; color:${minCor}; opacity:0.9;">
                    ${nomeFunc}
                  </div>
                  <div style="display:flex; align-items:center; gap:8px;">
                    <span style="font-size:24px; font-weight:800; color:#0f172a;">${nomePessoa}</span>
                    <span style="font-size:12px;">${statusIcon}</span>
                  </div>
                </div>
              `;
            }).join('');
          }
        } else {
          assignmentsHTML = '<div style="font-size:20px; color:#94a3b8; font-style:italic; grid-column:span 2;">Sem voluntários escalados</div>';
        }

        const fardaSel = ev.fardamentos?.[minExportarId];
        const nomeMinNorm = ministerio.nome ? ministerio.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : '';
        const eIntercessaoOuIntroducao = nomeMinNorm.includes('intercessao') || nomeMinNorm.includes('introducao');

        const uniformHTML = fardaSel
          ? `<div style="display:flex; align-items:center; gap:10px; margin-top:6px; padding:10px 18px; background:${eIntercessaoOuIntroducao ? 'rgba(30, 41, 59, 0.06)' : 'rgba(15, 23, 42, 0.03)'}; border-radius:14px; border:${eIntercessaoOuIntroducao ? '2px solid rgba(30, 41, 59, 0.18)' : '1px dashed rgba(15, 23, 42, 0.12)'}; font-size:${eIntercessaoOuIntroducao ? '22px' : '18px'}; font-weight:900; color:${eIntercessaoOuIntroducao ? '#0f172a' : '#334155'}; grid-column: span 2; text-transform: uppercase; letter-spacing: 0.03em;">
              <span style="font-size:${eIntercessaoOuIntroducao ? '26px' : '22px'};">👕</span>
              <span>FARDA: <span style="color:${minCor};">${fardaSel}</span></span>
             </div>`
          : '';

        return `
          <div style="display:flex; align-items:center; gap:28px; background:rgba(255,255,255,0.96); border-radius:32px; padding:24px 32px; box-shadow:0 12px 35px rgba(0,0,0,0.15); border:1px solid rgba(255,255,255,0.6); width:100%; text-align:left; box-sizing:border-box;">
            <div style="width:110px; height:110px; border-radius:20px; display:flex; flex-direction:column; align-items:center; justify-content:center; color:#fff; box-shadow:0 8px 20px rgba(0,0,0,0.18); flex-shrink:0; background:linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%);">
              <span style="font-size:14px; font-weight:900; text-transform:uppercase; letter-spacing:0.1em; opacity:0.8; margin-bottom:2px;">${diaSemanaStr}</span>
              <span style="font-size:50px; font-weight:900; line-height:1;">${dataInfo.diaNum}</span>
            </div>
            <div style="flex-grow:1; display:flex; flex-direction:column; gap:12px; text-align:left;">
              <div style="font-size:20px; font-weight:900; text-transform:uppercase; tracking-wide:1px; color:#0f172a; border-bottom:1px solid rgba(15,23,42,0.08); padding-bottom:4px; display:flex; justify-content:space-between; align-items:center;">
                <span>${ev.titulo}</span>
                <span style="font-size:11px; opacity:0.6; font-weight:700;">⏰ ${obterHoraExibicao(ev)}</span>
              </div>
              <div style="display:grid; gap:14px; grid-template-columns: repeat(2, 1fr); text-align:left;">
                ${assignmentsHTML || '<div style="font-size:20px; color:#94a3b8; font-style:italic; grid-column:span 2;">Sem voluntários escalados</div>'}
                ${uniformHTML}
              </div>
            </div>
          </div>
        `;
      }).join('');

      container.innerHTML = `
        <div style="box-sizing:border-box; width:1080px; min-height:1920px; height:auto; padding:56px 48px; font-family:'Montserrat',Arial,sans-serif; display:flex; flex-direction:column; gap:32px; position:relative; overflow:hidden; background:linear-gradient(150deg,#0f172a 0%,#1e1b4b 55%,#311042 100%);">
          <div style="border-radius:40px; padding:48px; display:flex; flex-direction:column; align-items:flex-start; gap:24px; border:1px solid rgba(255,255,255,0.12); box-shadow:0 20px 50px rgba(0,0,0,0.25); background:linear-gradient(135deg,rgba(255,255,255,0.08) 0%,rgba(255,255,255,0.03) 100%); z-index:2; width:100%; box-sizing:border-box;">
            <div style="font-size:16px; font-weight:900; text-transform:uppercase; letter-spacing:0.2em; padding:10px 24px; border-radius:999px; display:inline-flex; align-items:center; gap:8px; background:${minCor}; color:#fff; box-shadow:0 4px 12px rgba(0,0,0,0.15);">${ministerio.nome}</div>
            <div style="font-size:96px; font-weight:900; line-height:0.85; letter-spacing:-2px; text-transform:uppercase; margin-top:6px; color:#ffffff; text-shadow:0 4px 16px rgba(0,0,0,0.2);">${MESES[filtroMes].toUpperCase()} ${filtroAno}</div>
          </div>
          <div style="flex:1; border-radius:40px; padding:36px 24px; display:flex; flex-direction:column; gap:24px; border:1px solid rgba(255, 255, 255, 0.12); box-shadow:0 20px 50px rgba(0, 0, 0, 0.2); z-index:2; background:linear-gradient(135deg,rgba(255,255,255,0.06) 0%,rgba(255,255,255,0.02) 100%); width:100%; box-sizing:border-box;">
            <div style="font-size:18px; font-weight:900; text-transform:uppercase; letter-spacing:0.25em; opacity:0.55; padding:0 12px 12px; border-bottom:2px solid rgba(255, 255, 255, 0.1); margin-bottom:12px; text-align:center; color:rgba(255, 255, 255, 0.7);">Escala Mensal de Voluntários</div>
            ${cardsHTML}
          </div>
          <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:24px 0 12px; flex-shrink:0; gap:10px; z-index:2; width:100%; box-sizing:border-box;">
            <img src="https://guznbiqposfhqalqjggw.supabase.co/storage/v1/object/public/fotos-membros/logo_betesda_branca.png" style="height:90px; object-fit:contain; filter:drop-shadow(0 8px 16px rgba(0,0,0,0.15));" crossorigin="anonymous" />
            <div style="font-size:16px; font-weight:900; letter-spacing:0.25em; text-transform:uppercase; opacity:0.6; color:#fff; margin-top:4px;">MIB CHURCH · DEPARTAMENTO DE COMUNICAÇÃO</div>
          </div>
        </div>
      `;

      // Delay para garantir que todas as fontes e imagens estejam renderizadas
      await new Promise(resolve => setTimeout(resolve, 350));

      const computedHeight = container.firstElementChild.scrollHeight;
      const imgData = await toPng(container.firstElementChild, {
        width: 1080,
        height: computedHeight,
        cacheBust: true,
        pixelRatio: 2
      });

      const link = document.createElement('a');
      link.download = `Escala_Mensal_${ministerio.nome}_${MESES[filtroMes]}_${filtroAno}.png`;
      link.href = imgData;

      if (navigator.share && !isDownloadOnly) {
        const blob = await (await fetch(imgData)).blob();
        const file = new File([blob], link.download, { type: 'image/png' });
        await navigator.share({ files: [file], title: `Escala Mensal - ${ministerio.nome}` }).catch(() => link.click());
      } else {
        link.click();
      }
    } catch (e) {
      console.error('Erro ao gerar PNG da escala mensal:', e);
      alert('Erro ao gerar imagem: ' + e.message);
    } finally {
      document.body.removeChild(container);
      setCarregandoExportar(false);
    }
  }

  return (
    <div className="space-y-6 relative">
      {/* Banner de Filtro Ativo do Dashboard V3 */}
      {(filtroMinisterioId || filtroStatus) && (
        <div className="bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-blue-500/5 border border-blue-200/80 rounded-2xl p-4 flex items-center justify-between shadow-xs backdrop-blur-xs">
          <div className="flex items-center gap-2.5 text-xs text-blue-950 font-bold">
            <span className="bg-gradient-to-br from-blue-600 to-indigo-600 text-white p-2 rounded-xl text-xs shadow-md shadow-blue-500/20">📌</span>
            <span>
              Filtro ativo do Dashboard: {filtroMinisterioId && `Ministério #${filtroMinisterioId}`} {filtroStatus && `• Status: ${filtroStatus}`}
            </span>
          </div>
          <button
            onClick={() => {
              setFiltroMinisterioId(null);
              setFiltroStatus(null);
            }}
            className="text-xs font-black text-rose-600 hover:text-rose-700 bg-white hover:bg-rose-50 px-3.5 py-1.5 rounded-xl border border-rose-200/80 hover:border-rose-300 transition-all active:scale-95 shadow-2xs flex items-center gap-1.5 cursor-pointer"
          >
            <X size={13} strokeWidth={2.5} />
            <span>Limpar Filtros</span>
          </button>
        </div>
      )}

      {/* Notificação flutuante */}
      {notificacao && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/95 backdrop-blur-md text-white px-4.5 py-3 rounded-2xl shadow-2xl border border-slate-800 flex items-center gap-2.5 animate-in slide-in-from-bottom-2 duration-300">
          <Sparkles size={16} className="text-blue-400" />
          <span className="text-xs sm:text-sm font-bold">{notificacao}</span>
        </div>
      )}

      {/* Seção Minhas Escalas (Exclusiva do Voluntário Logado) */}
      {membroLogado?.id && minhasEscalas.length > 0 && (
        <div className="bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-200/70 rounded-2xl p-5 shadow-xs">
          <h3 className="text-sm font-black text-blue-950 uppercase tracking-wider mb-3.5 flex items-center gap-2">
            <span className="p-1 rounded-lg bg-blue-600 text-white shadow-xs">🔔</span> Minhas Escalas Pendentes
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            {minhasEscalas.map(esc => {
              if (esc.status !== 'pendente') return null;
              const dataInfo = obterInfoDataBrasilia(esc.eventos_ministeriais?.data_evento);
              const dataStr = `${dataInfo.diaNum}/${String(dataInfo.mesIndex + 1).padStart(2, '0')} · ${obterHoraExibicao(esc.eventos_ministeriais)}`;
              return (
                <div key={esc.id} className="card-voluntario-item bg-white dark:bg-[#17223b] rounded-2xl border border-blue-100 dark:border-blue-900/50 p-4.5 flex flex-col justify-between shadow-xs transition-all">
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">
                      {esc.eventos_ministeriais?.titulo}
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      {esc.ministerios?.nome} · <strong className="text-blue-600 font-bold">{esc.ministerio_funcoes?.nome}</strong>
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      📅 {dataStr} · 📍 {esc.eventos_ministeriais?.local || 'Templo Sede'}
                    </p>
                  </div>
                  <div className="flex gap-2.5 mt-4 pt-3 border-t border-slate-100">
                    <button
                      onClick={() => responderEscala(esc.id, 'confirmado')}
                      className="flex-1 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20 border border-emerald-400/30"
                    >
                      <Check size={14} strokeWidth={3} />
                      <span>Confirmar</span>
                    </button>
                    <button
                      onClick={() => responderEscala(esc.id, 'recusado')}
                      className="flex-1 py-2 bg-white hover:bg-rose-50 text-rose-600 hover:text-rose-700 border border-rose-200/80 hover:border-rose-300 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
                    >
                      <X size={14} strokeWidth={2.5} />
                      <span>Recusar</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Grid Principal / Ações Superiores */}
      <div className="flex justify-between items-center">
        <div className="grid grid-cols-3 gap-2 w-full sm:flex sm:items-center sm:gap-3 sm:w-auto">
          {!isMembroNormal && (
            <>
              <button
                onClick={() => {
                  setMesGeracao(filtroMes);
                  setAnoGeracao(filtroAno);
                  setAbaGerador('config');
                  setModalGerador(true);
                }}
                className="group relative overflow-hidden flex flex-col sm:flex-row items-center justify-center py-2.5 px-2 sm:px-4 bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-700 hover:from-indigo-500 hover:via-indigo-600 hover:to-purple-600 text-white rounded-2xl sm:rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-lg shadow-indigo-600/25 hover:shadow-indigo-600/40 border border-indigo-400/30 transition-all duration-200 active:scale-95 cursor-pointer text-center sm:text-left gap-1 sm:gap-2"
              >
                <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                <div className="w-6 h-6 sm:w-5 sm:h-5 rounded-lg bg-white/15 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-110 transition-transform">
                  <Calendar className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />
                </div>
                <span className="relative z-10 font-black">Gerador Mensal</span>
              </button>

              <button
                onClick={() => setModalEvento(true)}
                className="group relative overflow-hidden flex flex-col sm:flex-row items-center justify-center py-2.5 px-2 sm:px-4 bg-gradient-to-r from-blue-600 via-blue-700 to-cyan-600 hover:from-blue-500 hover:via-blue-600 hover:to-cyan-500 text-white rounded-2xl sm:rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-600/25 hover:shadow-blue-600/40 border border-blue-400/30 transition-all duration-200 active:scale-95 cursor-pointer text-center sm:text-left gap-1 sm:gap-2"
              >
                <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                <div className="w-6 h-6 sm:w-5 sm:h-5 rounded-lg bg-white/15 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-110 transition-transform">
                  <Plus className="w-3.5 h-3.5 text-white" strokeWidth={3} />
                </div>
                <span className="relative z-10 font-black">Novo Evento</span>
              </button>

              <button
                onClick={() => setModalExportarMensal(true)}
                className="group relative overflow-hidden flex flex-col sm:flex-row items-center justify-center py-2.5 px-2 sm:px-4 bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-700 hover:from-emerald-500 hover:via-emerald-600 hover:to-teal-600 text-white rounded-2xl sm:rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-600/25 hover:shadow-emerald-600/40 border border-emerald-400/30 transition-all duration-200 active:scale-95 cursor-pointer text-center sm:text-left gap-1 sm:gap-2"
              >
                <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                <div className="w-6 h-6 sm:w-5 sm:h-5 rounded-lg bg-white/15 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-110 transition-transform">
                  <Share2 className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />
                </div>
                <span className="relative z-10 font-black">Exportar Mensal</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6 items-start">
        {/* Painel Esquerdo - Eventos */}
        <div className="col-span-12 lg:col-span-4 bg-white dark:bg-[#131d31] rounded-2xl border border-slate-100/80 dark:border-[#24334f] p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between text-slate-800 dark:text-slate-100 pb-3 border-b border-slate-100 dark:border-[#24334f]">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-100 dark:border-blue-800/40 shadow-2xs">
                <Calendar size={15} strokeWidth={2.5} />
              </div>
              <h3 className="font-black text-sm uppercase tracking-wider">Eventos</h3>
            </div>
          </div>

          {/* Filtro de Período */}
          <div className="flex items-center justify-between bg-slate-50/90 dark:bg-[#0b1329] border border-slate-200/80 dark:border-[#24334f] rounded-2xl p-1.5 shadow-2xs backdrop-blur-xs">
            <button
              onClick={retrocederMes}
              className="p-1.5 bg-white dark:bg-[#17223b] hover:bg-blue-50 dark:hover:bg-[#1c2b4a] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200/80 dark:border-[#2b3954] hover:border-blue-300 dark:hover:border-blue-500/50 rounded-xl transition-all active:scale-90 shadow-2xs cursor-pointer"
              title="Mês anterior"
            >
              <ChevronLeft size={16} strokeWidth={2.5} />
            </button>
            <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 uppercase tracking-widest px-2">
              {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][filtroMes]} {filtroAno}
            </span>
            <button
              onClick={avancarMes}
              className="p-1.5 bg-white dark:bg-[#17223b] hover:bg-blue-50 dark:hover:bg-[#1c2b4a] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200/80 dark:border-[#2b3954] hover:border-blue-300 dark:hover:border-blue-500/50 rounded-xl transition-all active:scale-90 shadow-2xs cursor-pointer"
              title="Próximo mês"
            >
              <ChevronRight size={16} strokeWidth={2.5} />
            </button>
          </div>

          <div className="space-y-2">
            {eventosFiltrados.map((ev) => {
              const dataInfo = obterInfoDataBrasilia(ev.data_evento);
              const diaNum = dataInfo.diaNum;
              const diaSemanaIndex = dataInfo.diaSemanaIndex;
              const diaSemanaStr = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'][diaSemanaIndex];
              const cores = obterCorDiaSemana(diaSemanaIndex);

              return (
                <button
                  key={ev.id}
                  onClick={() => selecionarEvento(ev, true)}
                  className={`w-full text-left p-2.5 rounded-2xl border transition-all duration-200 flex items-center justify-between cursor-pointer group relative overflow-hidden card-evento-btn ${eventoSelecionado?.id === ev.id
                    ? 'card-evento-selected text-white ring-2 ring-blue-400/40'
                    : 'card-evento-unselected text-slate-700 dark:text-slate-200'
                    }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Calendar Badge */}
                    <div className={`w-11 h-12 rounded-xl border flex flex-col overflow-hidden shrink-0 shadow-xs transition-all ${eventoSelecionado?.id === ev.id
                      ? 'border-white/30 bg-white/15 shadow-md backdrop-blur-xs'
                      : `bg-white dark:bg-[#0b1329] ${cores.border} dark:border-[#2b3954] group-hover:border-blue-400 dark:group-hover:border-blue-400 group-hover:shadow-xs group-hover:scale-105`
                      }`}>
                      <div className={`text-[8px] font-black py-0.5 text-center tracking-wider uppercase transition-colors ${eventoSelecionado?.id === ev.id
                        ? 'bg-white/20 text-white'
                        : `${cores.bgHeader} ${cores.textHeader}`
                        }`}>
                        {diaSemanaStr}
                      </div>
                      <div className={`flex-1 flex items-center justify-center font-black text-base leading-none transition-colors ${eventoSelecionado?.id === ev.id
                        ? 'text-white font-bold'
                        : 'text-slate-800 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-300'
                        }`}>
                        {diaNum}
                      </div>
                    </div>

                    <div className="min-w-0 pr-1">
                      <h4 className={`font-bold text-xs truncate leading-snug transition-colors ${eventoSelecionado?.id === ev.id
                        ? 'text-white'
                        : 'text-slate-800 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-300'
                        }`}>
                        {ev.titulo}
                      </h4>
                      <p className={`text-[10px] mt-0.5 truncate flex items-center gap-1 transition-colors ${eventoSelecionado?.id === ev.id
                        ? 'text-blue-100'
                        : 'text-slate-400 dark:text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                        }`}>
                        📍 {ev.local || 'Templo Sede'}
                      </p>
                      {extrairPregador(ev) && (
                        <p className={`text-[9px] font-black mt-0.5 truncate flex items-center gap-1 transition-colors ${eventoSelecionado?.id === ev.id
                          ? 'text-cyan-200'
                          : 'text-blue-700 dark:text-blue-400 group-hover:text-blue-800 dark:group-hover:text-blue-300'
                          }`}>
                          <span>🎙️</span> {extrairPregador(ev)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className={`text-[10px] font-black block transition-colors card-evento-time ${eventoSelecionado?.id === ev.id
                      ? 'text-white/95'
                      : 'text-slate-700 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-300'
                      }`}>
                      {obterHoraExibicao(ev)}
                    </span>
                  </div>
                </button>
              );
            })}

            {eventosFiltrados.length === 0 && (
              <div className="py-6 px-3 bg-slate-50/80 dark:bg-[#131d31] rounded-2xl border border-slate-100 dark:border-[#24334f] text-center space-y-3 animate-in fade-in">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Nenhum evento em <strong>{['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][filtroMes]} de {filtroAno}</strong>.
                </p>

                {listaMesesComEventos.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">
                      Meses com eventos cadastrados:
                    </span>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {listaMesesComEventos.map(m => (
                        <button
                          key={`${m.ano}-${m.mesIndex}`}
                          type="button"
                          onClick={() => {
                            setFiltroMes(m.mesIndex);
                            setFiltroAno(m.ano);
                          }}
                          className="text-[10px] font-bold bg-white dark:bg-[#17223b] hover:bg-blue-50 dark:hover:bg-[#1e2f52] text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-200 border border-blue-200 dark:border-blue-800/60 px-2.5 py-1 rounded-xl transition shadow-2xs cursor-pointer flex items-center gap-1 active:scale-95"
                        >
                          <span>📅</span>
                          {['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'][m.mesIndex]} {m.ano}
                          <span className="bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 text-[9px] px-1.5 rounded-full font-black">
                            {m.total}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!isMembroNormal && (
                  <div className="pt-2 border-t border-slate-200/60 dark:border-[#24334f]">
                    <button
                      type="button"
                      onClick={() => {
                        setMesGeracao(filtroMes);
                        setAnoGeracao(filtroAno);
                        setAbaGerador('config');
                        setModalGerador(true);
                      }}
                      className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 shadow-md shadow-indigo-500/20 active:scale-95 cursor-pointer flex items-center justify-center gap-2 border border-indigo-400/30"
                    >
                      <Calendar size={14} strokeWidth={2.5} />
                      <span>Gerar Grade de {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][filtroMes]}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Painel Direito - Grade da Escala */}
        <div className={`col-span-12 lg:col-span-8 ${modalGradeMobile ? 'fixed inset-0 z-50 bg-white dark:bg-[#0b1329] flex flex-col p-0 lg:static lg:bg-transparent lg:p-0 lg:flex-none lg:block' : 'hidden lg:block'}`}>
          <div className={`bg-white dark:bg-[#131d31] w-full ${modalGradeMobile ? 'h-full min-h-screen rounded-none p-4 sm:p-6 overflow-y-auto relative flex flex-col flex-1' : 'rounded-2xl border border-slate-100/80 dark:border-[#24334f] p-6 shadow-sm h-full'}`}>
            {modalGradeMobile && (
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100 dark:border-[#24334f] lg:hidden sticky top-0 bg-white/95 dark:bg-[#131d31]/95 backdrop-blur-xs z-30 -mt-1 pt-1">
                <span className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <span>📋</span> Detalhes do Evento
                </span>
                <button
                  type="button"
                  onClick={() => setModalGradeMobile(false)}
                  className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer bg-slate-100 dark:bg-[#1c2b4a] hover:bg-slate-200 dark:hover:bg-[#25375e] px-3.5 py-1.5 rounded-full transition flex items-center gap-1.5 text-xs font-bold active:scale-95"
                >
                  <X size={15} /> Fechar
                </button>
              </div>
            )}
            {eventoSelecionado ? (
              <>
                {/* Header do Evento */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 pb-5 border-b border-slate-100 dark:border-[#24334f]">
                  <div>
                    <h3 className="text-xl font-black text-slate-800 dark:text-white tracking-tight">
                      {eventoSelecionado.titulo}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-600 dark:text-slate-300">📅 {(() => { const info = obterInfoDataBrasilia(eventoSelecionado.data_evento); return `${info.diaNum}/${String(info.mesIndex + 1).padStart(2, '0')}/${info.ano}`; })()}</span>
                      <span>· ⏰ {obterHoraExibicao(eventoSelecionado)}</span>
                      <span>· 📍 {eventoSelecionado.local || 'Templo Sede'}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end shrink-0 w-full sm:w-auto">
                    {!isMembroNormal && (
                      <>
                        {/* Botão Quadrado: EDITAR */}
                        <button
                          type="button"
                          onClick={() => abrirModalEditar(eventoSelecionado)}
                          className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl text-blue-900 dark:text-blue-300 hover:text-blue-950 dark:hover:text-white bg-white dark:bg-[#17223b] hover:bg-blue-50/90 dark:hover:bg-[#1e2f52] border border-blue-200/90 dark:border-blue-900/60 hover:border-blue-300 dark:hover:border-blue-500/50 shadow-2xs hover:shadow-xs transition-all duration-200 cursor-pointer w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0 active:scale-95"
                          title="Editar este Evento"
                        >
                          <Pencil size={16} strokeWidth={2.4} className="text-blue-600 dark:text-blue-400 group-hover:scale-115 transition-transform shrink-0" />
                          <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none text-center whitespace-nowrap w-full px-0.5">
                            Editar
                          </span>
                        </button>

                        {/* Botão Quadrado: EXCLUIR */}
                        <button
                          type="button"
                          onClick={excluirEventoAtual}
                          className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl text-rose-900 dark:text-rose-300 hover:text-rose-950 dark:hover:text-white bg-white dark:bg-[#17223b] hover:bg-rose-50/90 dark:hover:bg-rose-950/40 border border-rose-200/90 dark:border-rose-900/60 hover:border-rose-300 dark:hover:border-rose-500/50 shadow-2xs hover:shadow-xs transition-all duration-200 cursor-pointer w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0 active:scale-95"
                          title="Excluir este Evento"
                        >
                          <Trash2 size={16} strokeWidth={2.4} className="text-rose-600 dark:text-rose-400 group-hover:scale-115 transition-transform shrink-0" />
                          <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none text-center whitespace-nowrap w-full px-0.5">
                            Excluir
                          </span>
                        </button>
                      </>
                    )}

                    {/* Botão Quadrado: WHATSAPP (Evento) */}
                    <button
                      type="button"
                      onClick={copiarWhatsApp}
                      className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl text-white bg-gradient-to-b from-emerald-500 via-teal-600 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 border border-emerald-400/30 shadow-xs shadow-emerald-700/20 hover:shadow-md hover:shadow-emerald-700/30 transition-all duration-200 cursor-pointer w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0 active:scale-95"
                      title="Copiar texto formatado para WhatsApp"
                    >
                      <Share2 size={16} strokeWidth={2.4} className="shrink-0 transition-transform duration-200 group-hover:scale-115" />
                      <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none whitespace-nowrap w-full text-center px-0.5">
                        WhatsApp
                      </span>
                    </button>

                    {/* Botão Quadrado: ESCALAR (Evento) */}
                    {!isMembroNormal && (
                      <button
                        type="button"
                        onClick={() => abrirModalEscala()}
                        className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl text-white bg-gradient-to-b from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 shadow-xs shadow-blue-500/25 hover:shadow-md hover:shadow-blue-500/40 border border-blue-400/30 transition-all duration-200 active:scale-95 cursor-pointer w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0"
                        title="Escalar Voluntários no Culto"
                      >
                        <Plus size={17} strokeWidth={2.8} className="shrink-0 transition-transform duration-200 group-hover:scale-115" />
                        <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none whitespace-nowrap w-full text-center px-0.5">
                          Escalar
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Alerta de Substituições Pendentes no Evento */}
                {(() => {
                  const pedidosPendentes = (escalas || []).filter((e) => {
                    if (e.substituindo_escala_id) return false;
                    const isAusente = e.status === 'recusado' || e.status === 'falta' || e.status === 'falta_justificada' || e.status === 'ausente';
                    const jaSubstituido = Boolean(
                      e.substituido_por_pessoa_id ||
                      e.substituto ||
                      (escalas || []).some(outro =>
                        String(outro.id) !== String(e.id) && (
                          (outro.substituindo_escala_id && String(outro.substituindo_escala_id) === String(e.id)) ||
                          (outro.substituindo_pessoa_id && String(outro.substituindo_pessoa_id) === String(e.pessoa_id) && String(outro.funcao_id) === String(e.funcao_id)) ||
                          (isAusente && String(outro.funcao_id) === String(e.funcao_id) && String(outro.ministerio_id) === String(e.ministerio_id) && (outro.status === 'confirmado' || outro.status === 'pendente' || outro.status === 'presente'))
                        )
                      )
                    );
                    if (jaSubstituido) return false;
                    return e.pedido_substituicao || e.status === 'recusado' || e.status === 'falta' || e.status === 'falta_justificada';
                  });
                  if (pedidosPendentes.length === 0) return null;
                  return (
                    <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-rose-500/10 border border-amber-300/70 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold text-base shadow-sm shrink-0">
                          ⚠️
                        </div>
                        <div>
                          <h4 className="text-xs sm:text-sm font-black text-amber-950 uppercase tracking-wide">
                            {pedidosPendentes.length === 1 ? '1 Substituição Pendente Neste Evento' : `${pedidosPendentes.length} Substituições Pendentes Neste Evento`}
                          </h4>
                          <p className="text-[11px] text-amber-800 font-medium mt-0.5">
                            Voluntários que recusaram ou apontaram ausência necessitam de substituto. O histórico original será preservado nos relatórios e rankings.
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-200/60 text-amber-900 border border-amber-300 shrink-0">
                        Ação Necessária
                      </span>
                    </div>
                  );
                })()}

                {/* Escalas Agrupadas */}
                <div className="space-y-6">
                  {Object.values(escalasAgrupadas).map((grupo) => {
                    const corMinOriginal = grupo.cor_principal || '#3b82f6';
                    const corMin = isDark ? clarearCorParaModoEscuro(corMinOriginal) : corMinOriginal;
                    const iconeMin = grupo.icone || '🎵';
                    const totalItens = grupo.itens.length;
                    const confirmados = grupo.itens.filter(i => i.status === 'confirmado' || i.status === 'presente').length;

                    return (
                      <div
                        key={grupo.nome}
                        className="rounded-2xl border bg-white dark:bg-[#17223b] overflow-hidden shadow-xs hover:shadow-md transition-all duration-300"
                        style={{
                          borderColor: isDark ? `${corMin}50` : `${corMin}30`
                        }}
                      >
                        {/* Faixa Superior de Destaque / Header com Cor do Ministério */}
                        <div
                          className="px-3 py-2 sm:px-4 sm:py-2.5 border-b flex flex-col md:flex-row md:items-center justify-between gap-2 sm:gap-2.5"
                          style={{
                            background: isDark
                              ? `linear-gradient(135deg, ${corMin}25 0%, ${corMin}0a 100%)`
                              : `linear-gradient(135deg, ${corMin}14 0%, ${corMin}05 100%)`,
                            borderBottomColor: isDark ? `${corMin}45` : `${corMin}25`
                          }}
                        >
                          {/* Lado Esquerdo: Ícone + Nome do Ministério + Badge de Voluntários */}
                          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 w-full md:w-auto">
                            {/* Badge Ícone compacto */}
                            <div
                              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 shadow-2xs border transition-transform duration-200 hover:scale-105"
                              style={{
                                backgroundColor: isDark ? `${corMin}30` : `${corMin}20`,
                                borderColor: isDark ? `${corMin}65` : `${corMin}45`,
                                color: corMin
                              }}
                            >
                              <MinistryIcon icone={iconeMin} nome={grupo.nome} size={16} className="shrink-0" style={{ color: corMin }} />
                            </div>

                            {/* Nome do Ministério */}
                            <h4
                              className="font-black text-xs sm:text-sm uppercase tracking-wider truncate flex-1 md:flex-initial min-w-0 nome-ministerio-contraste"
                              style={{ color: corMin }}
                              title={grupo.nome}
                            >
                              {grupo.nome}
                            </h4>

                            {/* Badge Contadora de Voluntários */}
                            <span
                              className="text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 sm:px-2 rounded-full border shadow-2xs flex items-center gap-1 shrink-0"
                              style={{
                                backgroundColor: isDark ? `${corMin}26` : `${corMin}18`,
                                color: corMin,
                                borderColor: isDark ? `${corMin}55` : `${corMin}35`
                              }}
                            >
                              <span>👥</span>
                              <span>{totalItens}</span>
                              {confirmados > 0 && (
                                <span className="font-extrabold opacity-90 hidden xs:inline">
                                  ({confirmados})
                                </span>
                              )}
                            </span>
                          </div>

                          {/* Lado Direito: Ações de Gestão (Escalar, WhatsApp, AutoEscala) - Botões Quadrados Padronizados */}
                          <div className="flex items-center gap-1.5 sm:gap-2 justify-end shrink-0 w-full md:w-auto">
                            {/* Botão Quadrado: ESCALAR */}
                            <button
                              type="button"
                              onClick={() => abrirModalEscala(grupo.id)}
                              className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl shadow-xs hover:shadow-md hover:brightness-110 active:scale-95 transition-all duration-200 cursor-pointer border w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0"
                              style={{
                                backgroundColor: isDark ? corMin : corMinOriginal,
                                color: isDark ? '#090d16' : '#ffffff',
                                borderColor: isDark ? `${corMin}80` : 'rgba(255,255,255,0.25)'
                              }}
                              title="Escalar voluntário neste ministério"
                            >
                              <Plus size={17} strokeWidth={2.8} className="shrink-0 transition-transform duration-200 group-hover:scale-115" />
                              <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none whitespace-nowrap w-full text-center px-0.5">
                                Escalar
                              </span>
                            </button>

                            {/* Botão Quadrado: WHATSAPP */}
                            <button
                              type="button"
                              onClick={() => copiarWhatsAppMinisterio(grupo)}
                              className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl text-white bg-gradient-to-b from-emerald-500 via-teal-600 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 border border-emerald-400/30 shadow-xs shadow-emerald-700/20 hover:shadow-md hover:shadow-emerald-700/30 active:scale-95 transition-all duration-200 cursor-pointer w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0"
                              title="Copiar escala deste ministério para WhatsApp"
                            >
                              <Share2 size={16} strokeWidth={2.4} className="shrink-0 transition-transform duration-200 group-hover:scale-115" />
                              <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none whitespace-nowrap w-full text-center px-0.5">
                                WhatsApp
                              </span>
                            </button>

                            {/* Botão Quadrado: AUTOESCALA */}
                            <button
                              type="button"
                              onClick={() => rodarAutoEscala(grupo.id)}
                              className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl text-white bg-gradient-to-b from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:via-orange-400 hover:to-amber-500 border border-amber-300/40 shadow-xs shadow-amber-500/20 hover:shadow-md hover:shadow-amber-500/30 active:scale-95 transition-all duration-200 cursor-pointer relative overflow-hidden w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0"
                              title="Montar escala automaticamente com base no histórico e disponibilidade."
                            >
                              <Sparkles size={16} strokeWidth={2.2} className="text-amber-100 group-hover:rotate-12 group-hover:scale-115 transition-transform duration-200 shrink-0" />
                              <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none whitespace-nowrap w-full text-center px-0.5">
                                AutoEscala
                              </span>
                            </button>
                          </div>
                        </div>

                        {/* Sub-faixa de Fardamento (Linha de Baixo) */}
                        {(() => {
                          const nomeMinNorm = grupo.nome ? grupo.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : '';
                          const eIntercessaoOuIntroducao = nomeMinNorm.includes('intercessao') || nomeMinNorm.includes('introducao');
                          const temFardamentos = grupo.fardamentos && grupo.fardamentos.length > 0;
                          if (!temFardamentos && !eIntercessaoOuIntroducao) return null;

                          const opcoesFardamento = temFardamentos
                            ? grupo.fardamentos
                            : ["Farda Oficial", "Camisa Preta", "Camisa Branca", "Camisa Azul", "Social"];

                          return (
                            <div
                              className="px-3 py-1.5 sm:px-4 border-b flex items-center justify-between gap-2 text-xs transition-colors min-w-0"
                              style={{
                                backgroundColor: isDark ? `${corMin}16` : `${corMin}08`,
                                borderBottomColor: isDark ? `${corMin}30` : `${corMin}18`
                              }}
                            >
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-xs">👕</span>
                                <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider" style={{ color: corMin }}>
                                  Fardamento:
                                </span>
                              </div>
                              <div className="flex items-center gap-1 bg-white/95 dark:bg-[#111a30] py-0.5 px-2 sm:px-2.5 rounded-lg border border-slate-200/80 dark:border-[#2b3954] shadow-2xs min-w-0 flex-1 md:flex-initial max-w-[200px] sm:max-w-xs">
                                <select
                                  value={eventoSelecionado?.fardamentos?.[grupo.id] || ''}
                                  onChange={e => handleMudarFardamentoDia(grupo.id, e.target.value)}
                                  className="bg-transparent text-[10px] sm:text-[11px] font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer border-none p-0 focus:ring-0 w-full min-w-0 truncate"
                                >
                                  <option value="">Farda: Nenhuma</option>
                                  {opcoesFardamento.map(f => (
                                    <option key={f} value={f}>{f}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Grade de Voluntários */}
                        <div className="p-3.5 sm:p-4 bg-slate-50/20 dark:bg-transparent">

                          <div className={`grid gap-3 transition-all duration-300 ${colunaDireitaRetraida ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                            {grupo.itens.map((item) => {
                              const isAusente = item.status === 'recusado' || item.status === 'falta' || item.status === 'falta_justificada' || item.status === 'ausente';

                              // Localiza se há outra escala deste evento que está atuando como substituta deste voluntário
                              const substitutoEscala = (escalas || []).find(e =>
                                String(e.id) !== String(item.id) && (
                                  (e.substituindo_escala_id && String(e.substituindo_escala_id) === String(item.id)) ||
                                  (item.substituido_por_pessoa_id && String(e.pessoa_id) === String(item.substituido_por_pessoa_id)) ||
                                  (e.substituindo_pessoa_id && String(e.substituindo_pessoa_id) === String(item.pessoa_id) && String(e.funcao_id) === String(item.funcao_id)) ||
                                  (isAusente && String(e.funcao_id) === String(item.funcao_id) && String(e.ministerio_id) === String(item.ministerio_id) && (e.status === 'confirmado' || e.status === 'pendente' || e.status === 'presente'))
                                )
                              );

                              // Localiza se esta escala está atuando como substituta de alguém ausente
                              const escalaOriginalSubstituida = (escalas || []).find(e =>
                                String(e.id) !== String(item.id) && (
                                  (item.substituindo_escala_id && String(item.substituindo_escala_id) === String(e.id)) ||
                                  (item.substituindo_pessoa_id && String(item.substituindo_pessoa_id) === String(e.pessoa_id)) ||
                                  (e.substituido_por_pessoa_id && String(e.substituido_por_pessoa_id) === String(item.pessoa_id)) ||
                                  (!isAusente && String(e.funcao_id) === String(item.funcao_id) && String(e.ministerio_id) === String(item.ministerio_id) && (e.status === 'recusado' || e.status === 'falta' || e.status === 'falta_justificada' || e.status === 'ausente'))
                                )
                              );

                              const jaFoiSubstituido = Boolean(
                                item.substituido_por_pessoa_id ||
                                item.substituto ||
                                (isAusente && substitutoEscala)
                              );

                              const eSubstituto = Boolean(
                                item.substituindo_pessoa_id ||
                                item.substituindo ||
                                (!isAusente && escalaOriginalSubstituida)
                              );

                              const nomeSubstituto = item.substituto?.nome ||
                                substitutoEscala?.pessoas?.nome ||
                                'Voluntário Substituto';

                              const nomeSubstituindo = item.substituindo?.nome ||
                                escalaOriginalSubstituida?.pessoas?.nome ||
                                'Voluntário Ausente';

                              const precisaSubstituto = !jaFoiSubstituido && !eSubstituto && Boolean(
                                item.status === 'recusado' ||
                                item.pedido_substituicao ||
                                item.status === 'falta' ||
                                item.status === 'falta_justificada'
                              );

                              return (
                                <div
                                  key={item.id}
                                  className="card-voluntario-item bg-white dark:bg-[#17223b] rounded-2xl border border-slate-200/70 dark:border-[#24334f] overflow-hidden flex flex-col justify-between group relative shadow-2xs"
                                >
                                  {/* Corpo do Card: Destaque do Voluntário e Status */}
                                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                                    <div className="flex justify-between items-start gap-2">
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <p className="text-sm font-black text-slate-900 tracking-tight truncate" title={item.pessoas?.nome}>
                                            {item.pessoas?.nome}
                                          </p>
                                          {eSubstituto && (
                                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200" title={`Substituindo ${nomeSubstituindo}`}>
                                              Substituto
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[10px] sm:text-[11px] text-slate-500 font-semibold mt-0.5">
                                          {item.ministerio_funcoes?.nome || 'Geral'}
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => !isMembroNormal && abrirModalApontamento(item, grupo)}
                                          className="cursor-pointer hover:opacity-85 transition active:scale-95 text-left"
                                          title="Clique para apontar frequência"
                                        >
                                          {renderStatusBadge(item, jaFoiSubstituido, eSubstituto)}
                                        </button>
                                        {!isMembroNormal && !item.isPregadorManual && (
                                          <button
                                            type="button"
                                            onClick={() => excluirEscala(item.id)}
                                            className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all active:scale-90 cursor-pointer"
                                            title="Remover da escala"
                                          >
                                            <X size={14} strokeWidth={2.5} />
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {/* Detalhe de Justificativa / Recusa / Negativação */}
                                    {item.status === 'recusado' && (
                                      <div className="text-[10px] text-rose-900 bg-rose-50 border border-rose-200/70 px-2.5 py-1.5 rounded-xl flex items-start gap-1.5 animate-in fade-in">
                                        <span className="shrink-0 text-rose-600">🚫</span>
                                        <span className="leading-snug">
                                          <strong>Motivo da Recusa:</strong> {limparTextoJustificativa(item.justificativa) || 'Voluntário informou que não poderá comparecer.'}
                                        </span>
                                      </div>
                                    )}

                                    {((item.status === 'falta_justificada' || item.status === 'ausente_justificado') && item.justificativa) && (
                                      <div className="text-[10px] text-amber-900 bg-amber-50/90 border border-amber-200/70 px-2.5 py-1.5 rounded-xl flex items-start gap-1.5 animate-in fade-in">
                                        <span className="shrink-0 text-amber-600">💬</span>
                                        <span className="italic leading-snug">
                                          <strong>Justificativa:</strong> {limparTextoJustificativa(item.justificativa)}
                                        </span>
                                      </div>
                                    )}

                                    {(item.status === 'falta' || item.status === 'falta_injustificada' || item.status === 'ausente') && (
                                      <div className="text-[10px] text-rose-900 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200/70 dark:border-rose-500/40 px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 animate-in fade-in">
                                        <span className="flex items-start gap-1.5 min-w-0">
                                          <span className="shrink-0 text-rose-600 dark:text-rose-400">⚠️</span>
                                          <span className="leading-snug">
                                            <strong>Negativação:</strong> {limparTextoJustificativa(item.justificativa) || 'Não compareceu ao evento para cumprir a escala.'}
                                          </span>
                                        </span>
                                        {!isMembroNormal && (
                                          <button
                                            type="button"
                                            onClick={() => enviarWhatsAppApontamentoFalta(item, grupo)}
                                            className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded-md transition shadow-2xs active:scale-95 cursor-pointer shrink-0"
                                            title="Enviar aviso do apontamento de falta sem justificativa no WhatsApp"
                                          >
                                            <MessageCircle size={11} />
                                            <span>Notificar</span>
                                          </button>
                                        )}
                                      </div>
                                    )}

                                    {/* Info de Substituição: Já Substituído */}
                                    {jaFoiSubstituido && (
                                      <div className="text-[10px] text-indigo-950 dark:text-indigo-200 bg-indigo-50/90 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-500/35 px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-1.5 animate-in fade-in">
                                        <span className="flex items-center gap-1.5 min-w-0">
                                          <span className="text-xs shrink-0">🔄</span>
                                          <span className="truncate">
                                            <strong>Substituído(a) por:</strong> {nomeSubstituto}
                                          </span>
                                        </span>
                                        {!isMembroNormal && (
                                          <button
                                            type="button"
                                            onClick={() => handleCancelarSubstituicao(item)}
                                            className="text-[9px] font-bold text-indigo-600 dark:text-indigo-300 hover:text-rose-600 dark:hover:text-rose-300 underline cursor-pointer shrink-0"
                                            title="Desfazer substituição"
                                          >
                                            Desfazer
                                          </button>
                                        )}
                                      </div>
                                    )}

                                    {/* Info de Substituição: Atuando como Substituto */}
                                    {eSubstituto && (
                                      <div className="text-[10px] text-emerald-950 dark:text-emerald-200 bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-500/35 px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 animate-in fade-in">
                                        <span className="text-xs shrink-0">🤝</span>
                                        <span className="truncate">
                                          <strong>Substituindo:</strong> {nomeSubstituindo}
                                        </span>
                                      </div>
                                    )}

                                    {/* Alerta de Necessidade de Substituto: Exibido APENAS enquanto NÃO houver substituição */}
                                    {precisaSubstituto && (
                                      <div className="text-[10px] text-amber-950 dark:text-amber-200 bg-amber-50/90 dark:bg-amber-950/50 border border-amber-300/80 dark:border-amber-500/40 px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-1.5 animate-in fade-in">
                                        <span className="flex items-center gap-1.5 font-bold">
                                          <span className="text-amber-600 dark:text-amber-400">⚠️</span>
                                          <span>Necessita de substituto</span>
                                        </span>
                                        {!isMembroNormal && (
                                          <button
                                            type="button"
                                            onClick={() => abrirModalSubstituicao(item, grupo)}
                                            className="text-[9px] font-black uppercase tracking-wider bg-amber-600 hover:bg-amber-700 text-white px-2 py-0.5 rounded-md transition shadow-2xs active:scale-95 cursor-pointer"
                                          >
                                            Substituir
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {/* Rodapé Gradiente com Botões de Ações Quadrados (Ícone Acima, Legenda Abaixo) */}
                                  {!isMembroNormal && (
                                    <div
                                      className="px-3 py-2 border-t flex items-center justify-end gap-1.5 sm:gap-2 transition-colors"
                                      style={{
                                        background: isDark
                                          ? `linear-gradient(135deg, ${corMin}22 0%, ${corMin}08 100%)`
                                          : `linear-gradient(135deg, ${corMin}16 0%, ${corMin}06 100%)`,
                                        borderTopColor: isDark ? `${corMin}35` : `${corMin}25`
                                      }}
                                    >
                                      {/* 1. Botão Quadrado APONTAR */}
                                      {!item.isPregadorManual && (
                                        <button
                                          type="button"
                                          onClick={() => abrirModalApontamento(item, grupo)}
                                          className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl text-indigo-900 hover:text-indigo-950 bg-white hover:bg-indigo-50/90 border border-indigo-200/90 hover:border-indigo-300 shadow-2xs hover:shadow-xs transition-all duration-200 cursor-pointer w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0 active:scale-95"
                                          title="Apontar presença, falta justificada ou negativação"
                                        >
                                          <CheckCircle size={16} strokeWidth={2.4} className="text-indigo-600 group-hover:scale-115 transition-transform shrink-0" />
                                          <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none text-center whitespace-nowrap w-full px-0.5">
                                            Apontar
                                          </span>
                                        </button>
                                      )}

                                      {/* 2. Botão Quadrado AVISAR (WhatsApp) */}
                                      <button
                                        type="button"
                                        onClick={() => copiarWhatsAppVoluntario(item, grupo)}
                                        className="group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl text-emerald-900 hover:text-emerald-950 bg-white hover:bg-emerald-50/90 border border-emerald-200/90 hover:border-emerald-300 shadow-2xs hover:shadow-xs transition-all duration-200 cursor-pointer w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0 active:scale-95"
                                        title="Enviar mensagem de aviso individual via WhatsApp"
                                      >
                                        <Share2 size={16} strokeWidth={2.4} className="text-emerald-600 group-hover:scale-115 transition-transform shrink-0" />
                                        <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none text-center whitespace-nowrap w-full px-0.5">
                                          Avisar
                                        </span>
                                      </button>

                                      {/* 3. Botão Quadrado SUBSTITUIR: Removido após a substituição ser feita */}
                                      {!item.isPregadorManual && !jaFoiSubstituido && !eSubstituto && (
                                        <button
                                          type="button"
                                          onClick={() => abrirModalSubstituicao(item, grupo)}
                                          className={`group flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 rounded-xl transition-all duration-200 cursor-pointer w-[72px] sm:w-[78px] h-[54px] sm:h-[58px] shrink-0 active:scale-95 ${precisaSubstituto
                                            ? 'bg-gradient-to-b from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-black border border-amber-400 shadow-xs shadow-amber-500/25 animate-pulse'
                                            : 'bg-white hover:bg-amber-50/90 text-amber-900 hover:text-amber-950 border border-amber-200/90 hover:border-amber-300 shadow-2xs hover:shadow-xs'
                                            }`}
                                          title="Substituir este voluntário preservando o histórico"
                                        >
                                          <UserCheck
                                            size={16}
                                            strokeWidth={2.4}
                                            className={`shrink-0 transition-transform group-hover:scale-115 ${precisaSubstituto ? 'text-white' : 'text-amber-600'
                                              }`}
                                          />
                                          <span className={`text-[9.5px] sm:text-[10px] font-black uppercase tracking-tight leading-none text-center whitespace-nowrap w-full px-0.5 ${precisaSubstituto ? 'text-white' : 'text-amber-900'
                                            }`}>
                                            Substituir
                                          </span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {escalas.length === 0 && (
                    <div className="py-20 text-center text-slate-400 italic text-sm border-2 border-dashed border-slate-100 rounded-2xl">
                      Nenhum voluntário escalado para este evento. Clique em "Escalar" ou utilize o botão de "AutoEscala" nos ministérios para iniciar.
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="py-24 text-center text-slate-400 italic">
                Selecione um evento na barra lateral para carregar sua escala de voluntários.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal - Novo Evento */}
      {modalEvento && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-none sm:rounded-2xl shadow-xl w-full h-full sm:h-auto sm:max-w-md sm:max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center p-4 sm:p-6 border-b border-slate-100 bg-slate-50/50 shrink-0">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                Novo Evento Ministerial
              </h3>
              <button type="button" onClick={() => setModalEvento(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 flex-1 overflow-y-auto">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Título do Evento</label>
                <input
                  type="text"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30"
                  value={novoEvento.titulo}
                  onChange={e => setNovoEvento({ ...novoEvento, titulo: e.target.value })}
                  placeholder="Ex: Culto de Domingo, Vigília, Ensaio..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Data e Hora Início</label>
                  <input
                    type="datetime-local"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30 cursor-pointer"
                    value={novoEvento.data_evento}
                    onChange={e => setNovoEvento({ ...novoEvento, data_evento: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Data e Hora Término</label>
                  <input
                    type="datetime-local"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30 cursor-pointer"
                    value={novoEvento.data_fim || ''}
                    onChange={e => setNovoEvento({ ...novoEvento, data_fim: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Local</label>
                <input
                  type="text"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30"
                  value={novoEvento.local}
                  onChange={e => setNovoEvento({ ...novoEvento, local: e.target.value })}
                  placeholder="Ex: Templo Sede, Salão Social..."
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5 flex items-center gap-1.5">
                  <span>🎙️</span> Pregador do Culto (Opcional)
                </label>
                <input
                  type="text"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30"
                  value={novoEvento.pregador}
                  onChange={e => setNovoEvento({ ...novoEvento, pregador: e.target.value })}
                  placeholder="Ex: Pr. João Silva ou Pr. Convidado de Fora..."
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Descrição</label>
                <textarea
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition resize-none bg-slate-50/30"
                  value={novoEvento.descricao}
                  onChange={e => setNovoEvento({ ...novoEvento, descricao: e.target.value })}
                  placeholder="Anotações ou orientações para a equipe..."
                  rows="3"
                />
              </div>
            </div>

            <div className="p-4 sm:p-6 border-t border-slate-100 bg-white/95 backdrop-blur-xs shrink-0 flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 shadow-[0_-4px_16px_rgba(0,0,0,0.05)] z-10">
              <button type="button" onClick={() => setModalEvento(false)} className="w-full sm:flex-1 py-2.5 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all active:scale-95 cursor-pointer text-center">
                Cancelar
              </button>
              <button type="button" onClick={salvarEvento} disabled={salvando} className="w-full sm:flex-1 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 border border-blue-400/30 transition-all duration-200 active:scale-95 cursor-pointer text-center disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Salvar Evento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal - Adicionar Escalado */}
      {modalEscala && (
        <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#131d31] border border-slate-200/80 dark:border-[#2b3954] rounded-none sm:rounded-2xl shadow-2xl w-full h-full sm:h-auto sm:max-w-md sm:max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 text-slate-800 dark:text-slate-100">
            <div className="flex justify-between items-center p-4 sm:p-5 border-b border-slate-100 dark:border-[#2b3954] bg-slate-50/90 dark:bg-[#17223b] shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-800 dark:text-white uppercase tracking-wider">
                  Escalar Voluntários & Pregador
                </h3>
                {eventoSelecionado && (
                  <p className="text-xs text-slate-500 dark:text-slate-300 font-bold truncate max-w-[280px] sm:max-w-xs mt-0.5">
                    {eventoSelecionado.titulo} · {obterHoraExibicao(eventoSelecionado)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={fecharModalEscala}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/80 transition cursor-pointer"
                title="Fechar"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 flex-1 overflow-y-auto">
              {/* 1. Selecionar Ministério no TOPO do modal */}
              <div>
                <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest mb-1.5">
                  Ministério
                </label>
                <select
                  value={novaEscala.ministerio_id}
                  onChange={(e) => handleSelecionarMinisterio(e.target.value)}
                  className="w-full border border-slate-200 dark:border-[#2b3954] rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-[#0b1329] outline-none focus:border-blue-500 dark:focus:border-blue-400 transition cursor-pointer font-bold text-slate-800 dark:text-slate-100 shadow-2xs"
                >
                  <option value="">Selecione um ministério para escalar voluntários...</option>
                  {listaMinisterios.map(m => (
                    <option key={m.id} value={m.id}>{m.nome}</option>
                  ))}
                </select>
              </div>

              {/* 2. Seção de Pregador: EXIBIDA SOMENTE SE O MINISTÉRIO FOR CULTOS */}
              {(() => {
                const minSelObj = listaMinisterios.find(m => String(m.id) === String(novaEscala.ministerio_id));
                if (!minSelObj || !isMinisterioCultos(minSelObj.nome)) return null;

                return (
                  <div className="bg-gradient-to-br from-blue-50/80 via-indigo-50/40 to-slate-50 dark:from-[#17223b] dark:via-[#1a2948] dark:to-[#131d31] border border-blue-200/90 dark:border-blue-500/40 rounded-2xl p-4 space-y-3 shadow-xs animate-in fade-in duration-200">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-blue-900 dark:text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
                        <span className="text-base">🎙️</span> Pregador do Culto
                      </label>
                      {pregadorModal && (
                        <button
                          type="button"
                          onClick={() => setPregadorModal('')}
                          className="text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 transition cursor-pointer px-2 py-0.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Limpar pregador"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={pregadorModal}
                        onChange={(e) => setPregadorModal(e.target.value)}
                        placeholder="Digite o nome do pregador (ex: Pr. Marcos - Convidado)..."
                        className="w-full border border-blue-200 dark:border-[#2b3954] rounded-xl px-3 py-2.5 text-xs bg-white dark:bg-[#0b1329] outline-none focus:border-blue-500 dark:focus:border-blue-400 transition font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400 shadow-xs"
                      />

                      {/* Seleção Rápida de Membro Cadastrado */}
                      {todasPessoasSistema.length > 0 && (
                        <div className="flex items-center gap-2 pt-0.5">
                          <span className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider shrink-0">
                            Ou selecione:
                          </span>
                          <select
                            value=""
                            onChange={(e) => {
                              if (e.target.value) {
                                setPregadorModal(e.target.value);
                              }
                            }}
                            className="w-full border border-slate-200 dark:border-[#2b3954] rounded-lg px-2.5 py-1.5 text-xs bg-white dark:bg-[#0b1329] outline-none focus:border-blue-500 dark:focus:border-blue-400 transition cursor-pointer text-slate-700 dark:text-slate-200 font-medium"
                          >
                            <option value="">— Membro cadastrado —</option>
                            {todasPessoasSistema.map(p => (
                              <option key={p.id} value={p.nome}>{p.nome}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-blue-800 dark:text-blue-300 font-medium pt-0.5">
                      <span>💡 Insira pregadores visitantes ou membros cadastrados.</span>
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-[#2b3954]">
                {/* Seletor de Fardamento no Modal */}
                {novaEscala.ministerio_id && (() => {
                  let minSelObj = listaMinisterios.find(m => String(m.id) === String(novaEscala.ministerio_id));
                  if (!minSelObj) {
                    const itemEscala = escalas.find(e => String(e.ministerio_id) === String(novaEscala.ministerio_id));
                    if (itemEscala?.ministerios) {
                      minSelObj = itemEscala.ministerios;
                    }
                  }

                  const nomeMinNorm = minSelObj?.nome ? minSelObj.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : '';
                  const eIntercessaoOuIntroducao = nomeMinNorm.includes('intercessao') || nomeMinNorm.includes('introducao');
                  const temFardamentos = minSelObj?.fardamentos && Array.isArray(minSelObj.fardamentos) && minSelObj.fardamentos.length > 0;

                  if (!temFardamentos && !eIntercessaoOuIntroducao) return null;

                  const opcoesFardamento = temFardamentos
                    ? minSelObj.fardamentos
                    : ["Farda Oficial", "Camisa Preta", "Camisa Branca", "Camisa Azul", "Social"];

                  return (
                    <div className="bg-slate-50 dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] rounded-xl p-3.5 space-y-1.5">
                      <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest flex items-center gap-1.5">
                        <span>👕</span> Fardamento do Dia
                      </label>
                      <select
                        value={eventoSelecionado?.fardamentos?.[novaEscala.ministerio_id] || ''}
                        onChange={(e) => handleMudarFardamentoDia(novaEscala.ministerio_id, e.target.value)}
                        className="w-full border border-slate-200 dark:border-[#2b3954] rounded-xl px-3 py-2 text-sm bg-white dark:bg-[#0b1329] outline-none focus:border-blue-500 dark:focus:border-blue-400 transition cursor-pointer font-bold text-slate-800 dark:text-slate-100"
                      >
                        <option value="">Nenhum / Não especificado</option>
                        {opcoesFardamento.map(f => (
                          <option key={f} value={f}>{f}</option>
                        ))}
                      </select>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Define a farda/vestimenta oficial para este ministério no dia do evento.
                      </p>
                    </div>
                  );
                })()}

                {/* Lista de Funções para Escala Multifunção */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                      Funções da Equipe {novaEscala.ministerio_id ? `(${listaFuncoes.length})` : ''}
                    </label>
                    <button
                      type="button"
                      onClick={() => preencherAutoEscalaModal()}
                      disabled={salvandoEscalasMultiplas}
                      className="text-[10px] font-black uppercase tracking-wider text-white bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:via-orange-400 hover:to-amber-500 border border-amber-300/40 shadow-sm shadow-amber-500/20 px-3 py-1.5 rounded-xl transition-all duration-200 cursor-pointer flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                      title="Preencher automaticamente as funções usando histórico e disponibilidade"
                    >
                      <Sparkles size={13} className="text-amber-100" />
                      <span>Sugerir com AutoEscala</span>
                    </button>
                  </div>

                  {novaEscala.ministerio_id ? (
                    <div className="space-y-3">
                      {listaFuncoes.map(funcao => {
                        const pIdSelecionado = String(atribuicoesModal[funcao.id] || '');
                        const todasEscalasVoluntario = pIdSelecionado ? (mapaOutrasEscalas[pIdSelecionado] || []) : [];

                        // 1. Escalas no MESMO evento (em outro ministério ou outra função deste mesmo culto)
                        const noMesmoCulto = todasEscalasVoluntario.filter(e =>
                          e.is_mesmo_evento &&
                          (String(e.funcao_id) !== String(funcao.id) || String(e.ministerio_id) !== String(novaEscala.ministerio_id))
                        );

                        // 2. Escalas em OUTROS eventos / cultos do mês
                        const emOutrosEventos = todasEscalasVoluntario.filter(e => !e.is_mesmo_evento);

                        return (
                          <div key={funcao.id} className="bg-slate-50 dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] rounded-xl p-3.5 space-y-2.5 hover:border-blue-300 dark:hover:border-blue-500/50 transition shadow-2xs">
                            <div className="flex justify-between items-center">
                              <span className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5 uppercase tracking-wider">
                                <span className="text-blue-600 dark:text-blue-400">📌</span> {funcao.nome}
                              </span>
                              {atribuicoesModal[funcao.id] ? (
                                <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-1">
                                  <span>✓</span> Selecionado
                                </span>
                              ) : (
                                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 bg-slate-200/60 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                                  Vago
                                </span>
                              )}
                            </div>

                            <select
                              value={atribuicoesModal[funcao.id] || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAtribuicoesModal(prev => ({ ...prev, [funcao.id]: val }));
                              }}
                              className={`w-full border rounded-xl px-3 py-2.5 text-xs bg-white dark:bg-[#0b1329] outline-none transition cursor-pointer font-bold text-slate-800 dark:text-slate-100 ${noMesmoCulto.length > 0
                                ? 'border-amber-400 dark:border-amber-500 focus:border-amber-500 bg-amber-50/20 dark:bg-amber-950/30 ring-1 ring-amber-400/30'
                                : 'border-slate-200 dark:border-[#2b3954] focus:border-blue-500 dark:focus:border-blue-400'
                                }`}
                            >
                              <option value="">— Selecionar Voluntário —</option>
                              {listaPessoas.map(p => {
                                const pId = String(p.pessoas?.id || p.pessoa_id || p.id || '');
                                const pNome = p.pessoas?.nome || p.nome;
                                return (
                                  <option key={pId} value={pId}>
                                    {pNome} {p.funcao ? `(${p.funcao})` : ''}
                                  </option>
                                );
                              })}
                            </select>

                            {/* Detalhamento Visual das Outras Escalas do Voluntário Selecionado */}
                            {pIdSelecionado && (
                              <div className="pt-1 space-y-2 animate-in fade-in duration-200">
                                {/* Alerta de conflito / mesmo culto */}
                                {noMesmoCulto.map(c => (
                                  <div
                                    key={c.id}
                                    className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-950 dark:text-amber-200 flex items-start gap-2 shadow-2xs"
                                  >
                                    <span className="text-base shrink-0 leading-none mt-0.5">⚠️</span>
                                    <div className="min-w-0 flex-1 text-[11px] leading-snug">
                                      <p className="font-black text-amber-900 dark:text-amber-300">
                                        Já escalado neste mesmo culto!
                                      </p>
                                      <p className="text-[10px] text-amber-800 dark:text-amber-300/90 mt-0.5 font-medium">
                                        Função: <strong className="font-black text-amber-950 dark:text-amber-100">{c.funcao_nome}</strong> no ministério <strong className="font-black text-amber-950 dark:text-amber-100">{c.ministerio_nome}</strong>
                                      </p>
                                    </div>
                                  </div>
                                ))}

                                {/* Lista de escalas em outros eventos do mês com Dia, Horário e Função */}
                                {emOutrosEventos.length > 0 ? (
                                  <div className="p-2.5 rounded-xl bg-gradient-to-br from-indigo-50/80 via-blue-50/40 to-slate-50 dark:from-[#1a253c] dark:via-[#192237] dark:to-[#121929] border border-indigo-200/70 dark:border-indigo-800/50 text-slate-800 dark:text-slate-100 space-y-2 shadow-2xs">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-black uppercase tracking-wider text-indigo-900 dark:text-indigo-300 flex items-center gap-1">
                                        <span>📅</span> Outras escalas no mês ({emOutrosEventos.length})
                                      </span>
                                    </div>

                                    <div className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5 custom-scrollbar">
                                      {emOutrosEventos.map(esc => (
                                        <div
                                          key={esc.id}
                                          className="bg-white dark:bg-[#0b1329] border border-indigo-100 dark:border-indigo-900/60 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shadow-2xs"
                                        >
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            <span className="text-[11px] font-black text-slate-800 dark:text-slate-100 truncate">
                                              {esc.data_formatada}
                                            </span>
                                            {esc.evento_titulo && (
                                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium hidden sm:inline truncate max-w-[120px]">
                                                · {esc.evento_titulo}
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <span className="text-[9px] font-black px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                                              {esc.funcao_nome}
                                            </span>
                                            <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400">
                                              ({esc.ministerio_nome})
                                            </span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ) : noMesmoCulto.length === 0 ? (
                                  <div className="px-2.5 py-2 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 text-[10px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 shadow-2xs">
                                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">✨</span>
                                    <span className="font-semibold">Voluntário disponível · Sem outras escalas registradas no mês</span>
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {listaFuncoes.length === 0 && (
                        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 italic bg-slate-50 dark:bg-[#17223b] rounded-xl border border-dashed border-slate-200 dark:border-[#2b3954]">
                          Nenhuma função cadastrada para este ministério.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 italic bg-slate-50 dark:bg-[#17223b] rounded-xl border border-dashed border-slate-200 dark:border-[#2b3954]">
                      Selecione um ministério no menu suspenso acima para carregar os voluntários da equipe.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-[#2b3954] bg-white/95 dark:bg-[#17223b] backdrop-blur-xs shrink-0 flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 shadow-[0_-4px_16px_rgba(0,0,0,0.05)] dark:shadow-[0_-4px_16px_rgba(0,0,0,0.3)] z-10">
              <button
                type="button"
                onClick={fecharModalEscala}
                className="w-full sm:flex-1 py-2.5 border border-slate-200 dark:border-[#2b3954] hover:border-slate-300 dark:hover:border-slate-600 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c2b4a] transition-all active:scale-95 cursor-pointer text-center"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={salvarEscalasMultiplas}
                disabled={salvandoEscalasMultiplas || (!novaEscala.ministerio_id && pregadorModal.trim() === extrairPregador(eventoSelecionado).trim())}
                className="w-full sm:flex-1 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 border border-blue-400/30 transition-all duration-200 active:scale-95 cursor-pointer text-center disabled:opacity-50"
              >
                {salvandoEscalasMultiplas
                  ? 'Salvando...'
                  : novaEscala.ministerio_id
                    ? 'Salvar Escala'
                    : 'Salvar Pregador'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal - Gerador Mensal de Eventos */}
      {modalGerador && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-2 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[92vh] sm:max-h-[85vh] overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col text-slate-800">
            {/* Cabeçalho */}
            <div className="flex justify-between items-center p-4 sm:p-6 border-b border-slate-100 bg-slate-50/50">
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-2">
                    🗓️ Gerador Mensal de Eventos
                  </h3>
                  <InfoTooltipButton texto="Planeje e gere em lote toda a programação de cultos do mês." size={14} />
                </div>
              </div>
              <button type="button" onClick={() => setModalGerador(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            {/* Abas e Barra de Controle Principal */}
            <div className="border-b border-slate-100 bg-white p-3.5 sm:px-6 sm:py-4 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3 sm:gap-4">
              {/* Filtro do Período e Local */}
              <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3 w-full md:w-auto">
                <div>
                  <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Mês</label>
                  <select
                    value={mesGeracao}
                    onChange={(e) => setMesGeracao(Number(e.target.value))}
                    className="w-full sm:w-auto border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-slate-50/30 outline-none focus:border-blue-500 transition cursor-pointer text-slate-700"
                  >
                    {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'].map((mNome, idx) => (
                      <option key={idx} value={idx}>{mNome}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Ano</label>
                  <select
                    value={anoGeracao}
                    onChange={(e) => setAnoGeracao(Number(e.target.value))}
                    className="w-full sm:w-auto border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-slate-50/30 outline-none focus:border-blue-500 transition cursor-pointer text-slate-700"
                  >
                    {[new Date().getFullYear(), new Date().getFullYear() + 1].map(ano => (
                      <option key={ano} value={ano}>{ano}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Local Padrão</label>
                  <input
                    type="text"
                    value={localPadrao}
                    onChange={(e) => setLocalPadrao(e.target.value)}
                    className="w-full sm:w-36 border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-slate-50/30 outline-none focus:border-blue-500 transition text-slate-700"
                    placeholder="Ex: Templo Sede"
                  />
                </div>
              </div>

              {/* Botões de Abas */}
              <div className="grid grid-cols-2 gap-1 sm:flex bg-slate-100 p-1 rounded-2xl border border-slate-200/60 w-full md:w-auto">
                <button
                  type="button"
                  onClick={() => setAbaGerador('config')}
                  className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all duration-200 text-center cursor-pointer ${abaGerador === 'config'
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  ⚙️ Regras
                </button>
                <button
                  type="button"
                  onClick={calcularPreviaEventos}
                  className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all duration-200 text-center cursor-pointer ${abaGerador === 'previa'
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  📋 Prévia
                </button>
              </div>
            </div>

            {/* Conteúdo Central */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 bg-slate-50/30">
              {abaGerador === 'config' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Bloco Esquerdo: Cultos Semanais Padrão */}
                  <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-xs flex flex-col space-y-4">
                    <div className="border-b border-slate-50 pb-2">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                          🔄 Cultos Padrão Semanais
                        </h4>
                        <InfoTooltipButton
                          texto="Define os cultos recorrentes da semana (serão replicados para todo o mês selecionado)."
                          size={13}
                        />
                      </div>
                    </div>

                    {/* Lista de Cultos Padrão */}
                    <div className="flex-1 space-y-2 overflow-y-auto max-h-[220px] pr-1 custom-scrollbar">
                      {cultosPadrao.map((c) => {
                        const nomesDias = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
                        return (
                          <div key={c.id} className="flex justify-between items-center bg-slate-50 border border-slate-100 rounded-xl p-3 hover:border-slate-200 transition">
                            <div>
                              <p className="text-xs font-bold text-slate-800">{c.titulo}</p>
                              <p className="text-[10px] text-slate-550 mt-0.5">
                                📅 {nomesDias[c.dayOfWeek]} · ⏰ {c.time}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => removerCultoPadrao(c.id)}
                              className="p-1.5 text-slate-350 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all active:scale-90 cursor-pointer"
                              title="Remover Culto Padrão"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        );
                      })}
                      {cultosPadrao.length === 0 && (
                        <p className="text-xs text-slate-400 italic py-6 text-center">Nenhum culto semanal configurado.</p>
                      )}
                    </div>

                    {/* Formulário para Adicionar Culto Padrão */}
                    <div className="bg-slate-50/50 border border-slate-100 rounded-xl p-3 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Dia da Semana</label>
                          <select
                            value={novoCultoPadrao.dayOfWeek}
                            onChange={(e) => setNovoCultoPadrao(prev => ({ ...prev, dayOfWeek: Number(e.target.value) }))}
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition cursor-pointer text-slate-700"
                          >
                            {['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'].map((dia, idx) => (
                              <option key={idx} value={idx}>{dia}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Hora Início</label>
                          <input
                            type="time"
                            value={novoCultoPadrao.time}
                            onChange={(e) => setNovoCultoPadrao(prev => ({ ...prev, time: e.target.value }))}
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition cursor-pointer text-slate-750"
                          />
                        </div>
                        <div>
                          <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Hora Término</label>
                          <input
                            type="time"
                            value={novoCultoPadrao.timeEnd || ''}
                            onChange={(e) => setNovoCultoPadrao(prev => ({ ...prev, timeEnd: e.target.value }))}
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition cursor-pointer text-slate-750"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Título do Culto</label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={novoCultoPadrao.titulo}
                            onChange={(e) => setNovoCultoPadrao(prev => ({ ...prev, titulo: e.target.value }))}
                            className="w-full sm:flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition text-slate-750"
                            placeholder="Ex: Culto da Vitória, Doutrina"
                          />
                          <button
                            type="button"
                            onClick={adicionarCultoPadrao}
                            className="w-full sm:w-auto bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider shadow-sm transition-all active:scale-95 cursor-pointer shrink-0 text-center"
                          >
                            Adicionar
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bloco Direito: Eventos Customizados */}
                  <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-xs flex flex-col space-y-4">
                    <div className="border-b border-slate-50 pb-2">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                          ⭐ Programações e Eventos Especiais
                        </h4>
                        <InfoTooltipButton
                          texto="Acrescente congressos, seminários, rede de homens/mulheres ou outras datas pontuais."
                          size={13}
                        />
                      </div>
                    </div>

                    {/* Lista de Eventos Customizados */}
                    <div className="flex-1 space-y-2 overflow-y-auto max-h-[220px] pr-1 custom-scrollbar">
                      {eventosCustomizados.map((e) => {
                        const dataExibicao = e.date ? new Date(`${e.date}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
                        return (
                          <div key={e.id} className="flex justify-between items-center bg-slate-50 border border-slate-100 rounded-xl p-3 hover:border-slate-200 transition">
                            <div>
                              <p className="text-xs font-bold text-slate-800">{e.titulo}</p>
                              <p className="text-[10px] text-slate-550 mt-0.5">
                                📅 {dataExibicao} · ⏰ {e.time} {e.local && `· 📍 ${e.local}`}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => removerEventoCustomizado(e.id)}
                              className="p-1.5 text-slate-350 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all active:scale-90 cursor-pointer"
                              title="Remover Evento Especial"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        );
                      })}
                      {eventosCustomizados.length === 0 && (
                        <p className="text-xs text-slate-400 italic py-6 text-center">Nenhuma programação especial adicionada.</p>
                      )}
                    </div>

                    {/* Formulário para Adicionar Evento Customizado */}
                    <div className="bg-slate-50/50 border border-slate-100 rounded-xl p-3 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Data</label>
                          <input
                            type="date"
                            value={novoEventoCustom.date}
                            onChange={(e) => setNovoEventoCustom(prev => ({ ...prev, date: e.target.value }))}
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1 text-xs bg-white outline-none focus:border-blue-500 transition cursor-pointer text-slate-750"
                          />
                        </div>
                        <div>
                          <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Hora Início</label>
                          <input
                            type="time"
                            value={novoEventoCustom.time}
                            onChange={(e) => setNovoEventoCustom(prev => ({ ...prev, time: e.target.value }))}
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition cursor-pointer text-slate-750"
                          />
                        </div>
                        <div>
                          <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Hora Término</label>
                          <input
                            type="time"
                            value={novoEventoCustom.timeEnd || ''}
                            onChange={(e) => setNovoEventoCustom(prev => ({ ...prev, timeEnd: e.target.value }))}
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition cursor-pointer text-slate-750"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Título</label>
                          <input
                            type="text"
                            value={novoEventoCustom.titulo}
                            onChange={(e) => setNovoEventoCustom(prev => ({ ...prev, titulo: e.target.value }))}
                            className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition text-slate-750"
                            placeholder="Ex: Rede de Homens"
                          />
                        </div>
                        <div>
                          <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Pregador (opcional)</label>
                          <input
                            type="text"
                            value={novoEventoCustom.pregador}
                            onChange={(e) => setNovoEventoCustom(prev => ({ ...prev, pregador: e.target.value }))}
                            className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition text-slate-750"
                            placeholder="Ex: Pr. Convidado ou Membro"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[8px] font-black text-slate-400 uppercase tracking-wider mb-1">Local (opcional)</label>
                        <input
                          type="text"
                          value={novoEventoCustom.local}
                          onChange={(e) => setNovoEventoCustom(prev => ({ ...prev, local: e.target.value }))}
                          className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-blue-500 transition text-slate-750"
                          placeholder="Deixar em branco para padrão"
                        />
                      </div>
                      <div className="flex justify-stretch sm:justify-end pt-1">
                        <button
                          type="button"
                          onClick={adicionarEventoCustomizado}
                          className="w-full sm:w-auto bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider shadow-sm transition-all active:scale-95 cursor-pointer text-center"
                        >
                          Adicionar Evento Especial
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Aba: Prévia & Inserção */
                <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-xs flex flex-col space-y-4 h-full">
                  <div className="border-b border-slate-50 pb-2 flex justify-between items-center">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                          📋 Prévia dos Eventos a serem Criados
                        </h4>
                        <InfoTooltipButton
                          texto="Marque ou desmarque os eventos abaixo para refinar o lote antes de salvar de fato no sistema."
                          size={13}
                        />
                      </div>
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 bg-blue-50 text-blue-600 rounded-lg">
                      Total Selecionado: {previaEventos.filter(p => p.incluir).length}
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3 overflow-y-auto max-h-[360px] pr-1 custom-scrollbar flex-1">
                    {previaEventos.map((item) => {
                      const dataFormatada = formatarDataHoraLocal(item.data_evento, item.data_fim);
                      return (
                        <label
                          key={item.id_temp}
                          className={`flex items-start gap-3 p-3.5 border rounded-xl transition cursor-pointer select-none ${item.incluir
                            ? 'bg-blue-50/40 border-blue-200 hover:bg-blue-50'
                            : 'bg-slate-50 border-slate-100 text-slate-450 hover:bg-slate-100'
                            }`}
                        >
                          <input
                            type="checkbox"
                            checked={item.incluir}
                            onChange={() => toggleInclusaoPrevia(item.id_temp)}
                            className="w-4 h-4 text-blue-600 border-slate-350 rounded focus:ring-blue-500 mt-0.5 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <span className={`inline-block text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md mb-1.5 ${item.isCustom
                              ? 'bg-amber-100 text-amber-800 border border-amber-200/50'
                              : 'bg-slate-200 text-slate-650'
                              }`}>
                              {item.isCustom ? 'Especial' : 'Recorrente'}
                            </span>
                            <h5 className={`text-xs font-bold truncate ${item.incluir ? 'text-slate-800' : 'text-slate-400 line-through'}`}>
                              {item.titulo}
                            </h5>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              ⏰ {dataFormatada}
                            </p>
                            <p className="text-[9px] text-slate-400 mt-0.5 truncate">
                              📍 {item.local}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                    {previaEventos.length === 0 && (
                      <div className="col-span-full py-16 text-center text-slate-400 italic text-xs">
                        Nenhum evento gerado. Volte para a aba anterior e configure alguma regra.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé do Modal */}
            <div className="p-3.5 sm:p-6 border-t border-slate-100 bg-slate-50/50 flex flex-col-reverse sm:flex-row justify-between items-stretch sm:items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setModalGerador(false)}
                className="w-full sm:w-auto px-5 py-2.5 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-600 bg-white hover:bg-slate-50 transition-all active:scale-95 cursor-pointer text-center"
              >
                Cancelar
              </button>

              <div className="flex flex-col-reverse sm:flex-row gap-2 w-full sm:w-auto">
                {abaGerador === 'config' ? (
                  <button
                    type="button"
                    onClick={calcularPreviaEventos}
                    className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-slate-800 to-slate-950 hover:from-slate-700 hover:to-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md transition-all active:scale-95 cursor-pointer text-center"
                  >
                    Gerar e Ver Prévia
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setAbaGerador('config')}
                      className="w-full sm:w-auto px-5 py-2.5 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-600 bg-white hover:bg-slate-50 transition-all active:scale-95 cursor-pointer text-center"
                    >
                      Voltar e Ajustar
                    </button>
                    <button
                      type="button"
                      onClick={salvarEventosLote}
                      disabled={salvando}
                      className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 border border-blue-400/30 transition-all active:scale-95 cursor-pointer text-center"
                    >
                      {salvando ? 'Salvando...' : 'Salvar Eventos'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal - Editar Evento */}
      {modalEditar && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-none sm:rounded-2xl shadow-xl w-full h-full sm:h-auto sm:max-w-md sm:max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center p-6 border-b border-slate-100 bg-slate-50/50 shrink-0">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                Editar Evento Ministerial
              </h3>
              <button type="button" onClick={() => setModalEditar(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-4 flex-1 overflow-y-auto">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Título do Evento</label>
                <input
                  type="text"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30"
                  value={eventoEditando.titulo}
                  onChange={e => setEventoEditando({ ...eventoEditando, titulo: e.target.value })}
                  placeholder="Ex: Culto de Domingo, Vigília, Ensaio..."
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Data e Hora Início</label>
                  <input
                    type="datetime-local"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30 cursor-pointer"
                    value={eventoEditando.data_evento}
                    onChange={e => setEventoEditando({ ...eventoEditando, data_evento: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Data e Hora Término</label>
                  <input
                    type="datetime-local"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30 cursor-pointer"
                    value={eventoEditando.data_fim || ''}
                    onChange={e => setEventoEditando({ ...eventoEditando, data_fim: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Local</label>
                <input
                  type="text"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30"
                  value={eventoEditando.local}
                  onChange={e => setEventoEditando({ ...eventoEditando, local: e.target.value })}
                  placeholder="Ex: Templo Sede, Salão Social..."
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5 flex items-center gap-1.5">
                  <span>🎙️</span> Pregador do Culto (Opcional)
                </label>
                <input
                  type="text"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition bg-slate-50/30"
                  value={eventoEditando.pregador}
                  onChange={e => setEventoEditando({ ...eventoEditando, pregador: e.target.value })}
                  placeholder="Ex: Pr. João Silva ou Pr. Convidado de Fora..."
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase mb-1.5">Descrição</label>
                <textarea
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition resize-none bg-slate-50/30"
                  value={eventoEditando.descricao}
                  onChange={e => setEventoEditando({ ...eventoEditando, descricao: e.target.value })}
                  placeholder="Anotações ou orientações para a equipe..."
                  rows="3"
                />
              </div>
            </div>

            <div className="p-6 border-t border-slate-100 bg-white/95 backdrop-blur-xs shrink-0 flex gap-3 shadow-[0_-4px_16px_rgba(0,0,0,0.05)] z-10">
              <button type="button" onClick={() => setModalEditar(false)} className="flex-1 py-2.5 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all active:scale-95 cursor-pointer">
                Cancelar
              </button>
              <button type="button" onClick={salvarEdicaoEvento} disabled={salvando} className="flex-1 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 border border-blue-400/30 transition-all duration-200 active:scale-95 cursor-pointer">
                {salvando ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal - Exportar Escala Mensal */}
      {modalExportarMensal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-2 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[92vh] sm:max-h-[85vh] overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col text-slate-800">
            {/* Cabeçalho */}
            <div className="flex justify-between items-center p-4 sm:p-6 border-b border-slate-100 bg-slate-50/50">
              <div>
                <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  📲 Exportar Escala Mensal (PNG)
                </h3>
                <p className="text-[10px] text-slate-400 mt-0.5 font-bold uppercase">
                  Período: {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][filtroMes]} de {filtroAno}
                </p>
              </div>
              <button type="button" onClick={() => setModalExportarMensal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            {/* Corpo */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-6">
              {/* Seleção do Ministério */}
              <div>
                <label className="block text-xs font-black text-slate-400 uppercase tracking-wider mb-1.5">Ministério</label>
                <select
                  value={minExportarId}
                  onChange={(e) => setMinExportarId(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-slate-50 outline-none focus:border-blue-500 transition cursor-pointer text-slate-700 font-bold"
                >
                  <option value="">— Selecione o Ministério para Exportação —</option>
                  {listaMinisterios.map(m => (
                    <option key={m.id} value={m.id}>{m.nome}</option>
                  ))}
                </select>
              </div>

              {/* Prévia */}
              <div className="border border-slate-100 rounded-2xl p-3 sm:p-4 bg-slate-50/30 flex flex-col items-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Prévia do Layout Mobile</p>

                {carregandoExportar ? (
                  <div className="py-20 text-center text-slate-500 font-bold text-sm animate-pulse">Carregando dados da escala...</div>
                ) : !minExportarId ? (
                  <div className="py-20 text-center text-slate-400 italic text-xs">Selecione um ministério acima para ver a prévia.</div>
                ) : eventosFiltrados.length === 0 ? (
                  <div className="py-20 text-center text-slate-400 italic text-xs">Nenhum evento cadastrado neste mês.</div>
                ) : (
                  <div className="w-full max-w-2xl overflow-y-auto h-[320px] sm:h-[450px] border border-slate-200 rounded-[28px] bg-slate-950 p-2 sm:p-4 relative flex justify-center shadow-inner custom-scrollbar">
                    <div className="origin-top scale-[0.38] sm:scale-[0.55] md:scale-[0.65]" style={{ width: '1080px', height: 'auto', transformOrigin: 'top center' }}>
                      <style>{`
                        .mensal-export-page { width: 1080px; height: auto; min-height: 1920px; padding: 56px 48px; font-family: 'Montserrat', sans-serif; display: flex; flex-direction: column; gap: 32px; position: relative; overflow: hidden; background: linear-gradient(150deg, #0f172a 0%, #1e1b4b 55%, #311042 100%); }
                        .mensal-export-header { border-radius: 40px; padding: 48px; display: flex; flex-direction: column; align-items: flex-start; gap: 24px; border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25); background: linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.03) 100%); z-index: 2; width: 100%; }
                        .mensal-export-header-badge { font-size: 16px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.2em; padding: 10px 24px; border-radius: 999px; display: inline-flex; align-items: center; gap: 8px; background: #3b82f6; color: #fff; box-shadow: 0 4px 12px rgba(0,0,0,0.15); }
                        .mensal-export-title { font-size: 96px; font-weight: 900; line-height: 0.85; letter-spacing: -2px; text-transform: uppercase; margin-top: 6px; color: #ffffff; text-shadow: 0 4px 16px rgba(0, 0, 0, 0.2); }
                        .mensal-export-list { flex: 1; border-radius: 40px; padding: 36px 24px; display: flex; flex-direction: column; gap: 24px; border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.2); z-index: 2; background: linear-gradient(135deg, rgba(255, 255, 255, 0.06) 0%, rgba(255, 255, 255, 0.02) 100%); width: 100%; }
                        .mensal-export-list-title { font-size: 18px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.25em; opacity: 0.55; padding: 0 12px 12px; border-bottom: 2px solid rgba(255, 255, 255, 0.1); margin-bottom: 12px; text-align: center; color: rgba(255, 255, 255, 0.7); }
                        .mensal-export-card { display: flex; align-items: center; gap: 28px; background: rgba(255, 255, 255, 0.96); border-radius: 32px; padding: 24px 32px; box-shadow: 0 12px 35px rgba(0, 0, 0, 0.15); border: 1px solid rgba(255, 255, 255, 0.6); width: 100%; text-align: left; }
                        .mensal-export-date-badge { width: 110px; height: 110px; border-radius: 20px; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; box-shadow: 0 8px 20px rgba(0,0,0,0.18); flex-shrink: 0; background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%); }
                        .mensal-export-date-badge-day { font-size: 14px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.1em; opacity: 0.8; margin-bottom: 2px; }
                        .mensal-export-date-badge-num { font-size: 50px; font-weight: 900; line-height: 1; }
                        .mensal-export-content { flex-grow: 1; display: flex; flex-direction: column; gap: 12px; text-align: left; }
                        .mensal-export-event-title { font-size: 20px; font-weight: 900; text-transform: uppercase; tracking-wide: 1px; color: #0f172a; border-bottom: 1px solid rgba(15, 23, 42, 0.08); padding-bottom: 4px; display: flex; justify-content: space-between; align-items: center; }
                        .mensal-export-assignments-grid { display: grid; gap: 14px; grid-template-columns: repeat(2, 1fr); text-align: left; }
                        .mensal-export-assignment-cell { display: flex; flex-direction: column; gap: 2px; text-align: left; }
                        .mensal-export-assignment-role { font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.1em; color: #2563eb; opacity: 0.85; }
                        .mensal-export-assignment-name-row { display: flex; align-items: center; gap: 8px; }
                        .mensal-export-assignment-name { font-size: 24px; font-weight: 800; color: #0f172a; }
                        .mensal-export-assignment-name-empty { font-size: 24px; font-weight: 500; color: #94a3b8; font-style: italic; }
                        .mensal-export-uniform-badge { display: flex; align-items: center; gap: 10px; margin-top: 6px; padding: 10px 18px; background: rgba(30, 41, 59, 0.06); border-radius: 14px; border: 2px solid rgba(30, 41, 59, 0.18); font-size: 22px; font-weight: 900; color: #0f172a; grid-column: span 2; text-transform: uppercase; letter-spacing: 0.03em; }
                        .mensal-export-footer { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px 0 12px; flex-shrink: 0; gap: 10px; z-index: 2; width: 100%; }
                        .mensal-export-footer-logo { height: 90px; object-fit: contain; filter: drop-shadow(0 8px 16px rgba(0,0,0,0.15)); }
                        .mensal-export-footer-tagline { font-size: 16px; font-weight: 900; letter-spacing: 0.25em; text-transform: uppercase; opacity: 0.6; color: #fff; margin-top: 4px; }
                      `}</style>

                      {(() => {
                        const minObjSel = listaMinisterios.find(m => String(m.id) === String(minExportarId));
                        const minCorSel = minObjSel ? (obterCorMinisterio(minObjSel.nome, minObjSel.cor_principal) || '#2563eb') : '#2563eb';

                        return (
                          <div className="mensal-export-page">
                            <div className="mensal-export-header">
                              <div className="mensal-export-header-badge" style={{ background: minCorSel }}>
                                {minObjSel?.nome || ''}
                              </div>
                              <div className="mensal-export-title">
                                {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][filtroMes].toUpperCase()} {filtroAno}
                              </div>
                            </div>

                            <div className="mensal-export-list">
                              <div className="mensal-export-list-title">Escala Mensal de Voluntários</div>

                              {eventosFiltrados.map((ev) => {
                                const dataInfo = obterInfoDataBrasilia(ev.data_evento);
                                const diaSemanaStr = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'][dataInfo.diaSemanaIndex];

                                const atribuicoes = (dadosMensaisExportar || []).filter(item => String(item.evento_id) === String(ev.id));
                                const pregadorEv = extrairPregador(ev);
                                const fardaSel = ev.fardamentos?.[minExportarId];
                                const hasVolunteers = atribuicoes.length > 0 || (pregadorEv && isMinisterioCultos(minObjSel?.nome));

                                let previewItems = [];
                                if (hasVolunteers) {
                                  if (funcoesExportar.length > 0) {
                                    const renderedIds = new Set();
                                    funcoesExportar.forEach((func) => {
                                      renderedIds.add(String(func.id));
                                      const item = atribuicoes.find(att => String(att.funcao_id) === String(func.id));
                                      const isFuncPregacao = func.nome?.toLowerCase().includes('prega') || func.nome?.toLowerCase().includes('palavra') || func.id === '_pregacao_cultos';
                                      const nomePessoa = item?.pessoas?.nome || (isFuncPregacao && pregadorEv ? pregadorEv : '— —');
                                      const statusIcon = item
                                        ? (item.status === 'confirmado' ? '🟢' : item.status === 'recusado' ? '🔴' : '🟡')
                                        : (isFuncPregacao && pregadorEv ? '🟢' : '');

                                      previewItems.push(
                                        <div key={func.id} className="mensal-export-assignment-cell">
                                          <div className="mensal-export-assignment-role" style={{ color: minCorSel }}>{func.nome}</div>
                                          <div className="mensal-export-assignment-name-row">
                                            <span className={nomePessoa !== '— —' ? "mensal-export-assignment-name" : "mensal-export-assignment-name-empty"}>
                                              {nomePessoa}
                                            </span>
                                            {statusIcon && <span style={{ fontSize: '12px' }}>{statusIcon}</span>}
                                          </div>
                                        </div>
                                      );
                                    });

                                    atriibuicoes: atribuicoes.forEach(att => {
                                      if (!att.funcao_id || !renderedIds.has(String(att.funcao_id))) {
                                        const nomePessoa = att.pessoas?.nome || 'Voluntário';
                                        const nomeFunc = att.ministerio_funcoes?.nome || 'Voluntário';
                                        const statusIcon = att.status === 'confirmado' ? '🟢' : att.status === 'recusado' ? '🔴' : '🟡';
                                        previewItems.push(
                                          <div key={att.id} className="mensal-export-assignment-cell">
                                            <div className="mensal-export-assignment-role" style={{ color: minCorSel }}>{nomeFunc}</div>
                                            <div className="mensal-export-assignment-name-row">
                                              <span className="mensal-export-assignment-name">{nomePessoa}</span>
                                              <span style={{ fontSize: '12px' }}>{statusIcon}</span>
                                            </div>
                                          </div>
                                        );
                                      }
                                    });
                                  } else {
                                    atribuicoes.forEach(att => {
                                      const nomePessoa = att.pessoas?.nome || 'Voluntário';
                                      const nomeFunc = att.ministerio_funcoes?.nome || 'Voluntário';
                                      const statusIcon = att.status === 'confirmado' ? '🟢' : att.status === 'recusado' ? '🔴' : '🟡';
                                      previewItems.push(
                                        <div key={att.id} className="mensal-export-assignment-cell">
                                          <div className="mensal-export-assignment-role" style={{ color: minCorSel }}>{nomeFunc}</div>
                                          <div className="mensal-export-assignment-name-row">
                                            <span className="mensal-export-assignment-name">{nomePessoa}</span>
                                            <span style={{ fontSize: '12px' }}>{statusIcon}</span>
                                          </div>
                                        </div>
                                      );
                                    });
                                  }
                                }

                                return (
                                  <div key={ev.id} className="mensal-export-card">
                                    <div className="mensal-export-date-badge">
                                      <span className="mensal-export-date-badge-day">{diaSemanaStr}</span>
                                      <span className="mensal-export-date-badge-num">{dataInfo.diaNum}</span>
                                    </div>
                                    <div className="mensal-export-content">
                                      <div className="mensal-export-event-title">
                                        <span>{ev.titulo}</span>
                                        <span style={{ fontSize: '11px', opacity: 0.6 }}>⏰ {obterHoraExibicao(ev)}</span>
                                      </div>
                                      <div className="mensal-export-assignments-grid">
                                        {hasVolunteers && previewItems.length > 0 ? (
                                          previewItems
                                        ) : (
                                          <div className="mensal-export-assignment-name-empty" style={{ gridColumn: 'span 2' }}>
                                            Sem voluntários escalados
                                          </div>
                                        )}
                                        {fardaSel && (
                                          <div className="mensal-export-uniform-badge">
                                            <span style={{ fontSize: '24px' }}>👕</span>
                                            <span>FARDA: <span style={{ color: minCorSel }}>{fardaSel}</span></span>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="mensal-export-footer">
                              <img src="https://guznbiqposfhqalqjggw.supabase.co/storage/v1/object/public/fotos-membros/logo_betesda_branca.png" className="mensal-export-footer-logo" />
                              <div className="mensal-export-footer-tagline">MIB CHURCH · DEPARTAMENTO DE COMUNICAÇÃO</div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Rodapé */}
            <div className="p-3.5 sm:p-6 border-t border-slate-100 bg-slate-50/50 flex flex-col-reverse sm:flex-row justify-between items-stretch sm:items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setModalExportarMensal(false)}
                className="w-full sm:w-auto px-5 py-2.5 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-600 bg-white hover:bg-slate-50 transition-all active:scale-95 cursor-pointer text-center"
              >
                Fechar
              </button>

              <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleExportarMensalPNG(false)}
                  disabled={carregandoExportar || !minExportarId || eventosFiltrados.length === 0}
                  className="w-full sm:w-auto px-3.5 sm:px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-500/20 border border-emerald-400/30 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer text-center"
                >
                  <Share2 size={13} strokeWidth={2.5} />
                  <span>Compartilhar</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportarMensalPNG(true)}
                  disabled={carregandoExportar || !minExportarId || eventosFiltrados.length === 0}
                  className="w-full sm:w-auto px-3.5 sm:px-5 py-2.5 bg-gradient-to-r from-slate-800 to-slate-950 hover:from-slate-700 hover:to-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md border border-slate-700 transition-all active:scale-95 disabled:opacity-50 cursor-pointer text-center"
                >
                  Baixar PNG
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pequeno de Notificação de Conflito de Escala */}
      {modalConflito && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl w-full max-w-md p-6 overflow-hidden text-center space-y-4 animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto shrink-0 shadow-inner">
              <AlertCircle size={26} />
            </div>

            <div>
              <h3 className="text-base font-black text-slate-800 tracking-tight">
                Conflito de Escala Detectado
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed mt-2.5 font-medium">
                <strong className="text-slate-900 font-bold">{modalConflito.pessoaNome}</strong> não poderá ser escalado(a) pois já está escalado(a) no ministério <strong className="text-blue-700 font-bold">{modalConflito.ministerioNome}</strong> para o evento <strong className="text-slate-900 font-bold">{modalConflito.eventoTitulo}</strong>.
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setModalConflito(null)}
                className="w-full py-2.5 bg-gradient-to-r from-slate-800 to-slate-950 hover:from-slate-700 hover:to-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 shadow-sm active:scale-95 cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pequeno de Aviso para Selecionar Ministério */}
      {modalAvisoMinisterio && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl w-full max-w-sm p-6 overflow-hidden text-center space-y-4 animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto shrink-0 shadow-inner">
              <AlertCircle size={26} />
            </div>

            <div>
              <h3 className="text-base font-black text-slate-800 tracking-tight">
                Selecione um Ministério
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed mt-2 font-medium">
                Por favor, selecione um ministério no menu suspenso antes de acionar a <strong>AutoEscala</strong>.
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setModalAvisoMinisterio(false)}
                className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 shadow-md shadow-blue-500/25 border border-blue-400/30 active:scale-95 cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal - Apontamento de Frequência / Justificativa / Negativação */}
      {modalApontamento && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="bg-slate-900 p-5 text-white flex justify-between items-start shrink-0">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-indigo-400 bg-indigo-950/60 px-2.5 py-0.5 rounded-full border border-indigo-800/60 inline-block mb-1.5">
                  Gestão Ministerial · Frequência
                </span>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-base sm:text-lg font-black tracking-tight flex items-center gap-2 text-white">
                    <span>📋</span> Apontamento de Presença
                  </h3>
                  <InfoTooltipButton
                    texto="Registre o comparecimento, falta justificada ou negativação do voluntário."
                    size={14}
                    variant="onDark"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={fecharModalApontamento}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Informações da Escala */}
            <div className="bg-slate-50/90 border-b border-slate-100 p-4 space-y-2 shrink-0">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Voluntário(a)</p>
                  <h4 className="text-sm font-black text-slate-800 truncate">
                    {modalApontamento.escala?.pessoas?.nome}
                  </h4>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Ministério / Função</p>
                  <p className="text-xs font-bold text-blue-600">
                    {modalApontamento.grupo?.nome || modalApontamento.escala?.ministerios?.nome} · {modalApontamento.escala?.ministerio_funcoes?.nome || 'Geral'}
                  </p>
                </div>
              </div>

              {modalApontamento.evento && (
                <div className="text-[11px] text-slate-500 bg-white p-2 rounded-xl border border-slate-200/70 flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 truncate">
                    📍 {modalApontamento.evento.titulo}
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-400 font-bold">
                    📅 {new Date(modalApontamento.evento.data_evento).toLocaleDateString('pt-BR')} · {obterHoraExibicao(modalApontamento.evento)}
                  </span>
                </div>
              )}
            </div>

            {/* Corpo com Opções de Status */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                  Selecione o Apontamento:
                </label>

                <div className="space-y-2">
                  {/* Opção 1: Compareceu / Confirmado */}
                  <label
                    onClick={() => setStatusApontamento('confirmado')}
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 transition cursor-pointer select-none ${statusApontamento === 'confirmado' || statusApontamento === 'presente'
                      ? 'border-emerald-500 bg-emerald-50/50 shadow-xs'
                      : 'border-slate-100 hover:border-slate-200 bg-white'
                      }`}
                  >
                    <input
                      type="radio"
                      name="statusApontamento"
                      checked={statusApontamento === 'confirmado' || statusApontamento === 'presente'}
                      onChange={() => setStatusApontamento('confirmado')}
                      className="mt-1 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">🟢</span>
                        <strong className="text-xs font-black text-slate-800">Presente / Compareceu</strong>
                        <span className="text-[9px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md uppercase">
                          +1 Presença
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        O voluntário cumpriu a escala com êxito. Pontua positivamente nos rankings de voluntários e engajamento.
                      </p>
                    </div>
                  </label>

                  {/* Opção 2: Falta Justificada */}
                  <label
                    onClick={() => setStatusApontamento('falta_justificada')}
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 transition cursor-pointer select-none ${statusApontamento === 'falta_justificada' || statusApontamento === 'ausente_justificado'
                      ? 'border-amber-500 bg-amber-50/50 shadow-xs'
                      : 'border-slate-100 hover:border-slate-200 bg-white'
                      }`}
                  >
                    <input
                      type="radio"
                      name="statusApontamento"
                      checked={statusApontamento === 'falta_justificada' || statusApontamento === 'ausente_justificado'}
                      onChange={() => setStatusApontamento('falta_justificada')}
                      className="mt-1 text-amber-600 focus:ring-amber-500 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">🟡</span>
                        <strong className="text-xs font-black text-slate-800">Falta Justificada</strong>
                        <span className="text-[9px] font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md uppercase">
                          Justificado
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        O voluntário comunicou previamente ou apresentou atestado/motivo aceito. Não pontua presença, mas fica registrado como justificado.
                      </p>
                    </div>
                  </label>

                  {/* Opção 3: Falta Injustificada / Negativação */}
                  <label
                    onClick={() => setStatusApontamento('falta')}
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 transition cursor-pointer select-none ${statusApontamento === 'falta' || statusApontamento === 'falta_injustificada' || statusApontamento === 'ausente'
                      ? 'border-rose-500 bg-rose-50/50 shadow-xs'
                      : 'border-slate-100 hover:border-slate-200 bg-white'
                      }`}
                  >
                    <input
                      type="radio"
                      name="statusApontamento"
                      checked={statusApontamento === 'falta' || statusApontamento === 'falta_injustificada' || statusApontamento === 'ausente'}
                      onChange={() => setStatusApontamento('falta')}
                      className="mt-1 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">⚠️</span>
                        <strong className="text-xs font-black text-slate-800">Falta Injustificada / Negativação</strong>
                        <span className="text-[9px] font-black text-rose-800 bg-rose-100 px-2 py-0.5 rounded-md uppercase">
                          Negativação
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        Confirmou ou estava escalado e <strong>NÃO compareceu sem justificativa</strong>. Não pontua presença e é contabilizado na auditoria de assiduidade.
                      </p>
                    </div>
                  </label>

                  {/* Opção 4: Pendente */}
                  <label
                    onClick={() => setStatusApontamento('pendente')}
                    className={`flex items-start gap-3 p-3 rounded-2xl border transition cursor-pointer select-none ${statusApontamento === 'pendente'
                      ? 'border-blue-400 bg-blue-50/30'
                      : 'border-slate-100 hover:border-slate-200 bg-white'
                      }`}
                  >
                    <input
                      type="radio"
                      name="statusApontamento"
                      checked={statusApontamento === 'pendente'}
                      onChange={() => setStatusApontamento('pendente')}
                      className="mt-0.5 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <strong className="text-xs font-bold text-slate-700">⚪ Pendente / Aguardando Resposta</strong>
                    </div>
                  </label>
                </div>
              </div>

              {/* Campo de Justificativa / Observação */}
              {(statusApontamento === 'falta_justificada' || statusApontamento === 'falta' || statusApontamento === 'ausente_justificado' || statusApontamento === 'falta_injustificada') && (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-2.5 animate-in fade-in">
                  <div className="flex justify-between items-center">
                    <label className="block text-[10px] font-black text-slate-700 uppercase tracking-wider">
                      {statusApontamento === 'falta_justificada' || statusApontamento === 'ausente_justificado'
                        ? '📝 Motivo / Justificativa da Falta'
                        : '⚠️ Observações da Negativação (Opcional)'}
                    </label>
                    {justificativaApontamento && (
                      <button
                        type="button"
                        onClick={() => setJustificativaApontamento('')}
                        className="text-[9px] font-bold text-slate-400 hover:text-slate-600 transition cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={justificativaApontamento}
                    onChange={(e) => setJustificativaApontamento(e.target.value)}
                    placeholder={
                      statusApontamento === 'falta_justificada' || statusApontamento === 'ausente_justificado'
                        ? 'Ex: Atestado médico, trabalho de plantão, viagem de família...'
                        : 'Ex: Faltou sem aviso prévio, não atendeu contato da liderança...'
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white outline-none focus:border-blue-500 font-medium text-slate-800 shadow-2xs"
                  />

                  {/* Sugestões rápidas de preenchimento para falta justificada */}
                  {(statusApontamento === 'falta_justificada' || statusApontamento === 'ausente_justificado') && (
                    <div className="space-y-1.5 pt-1">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">
                        Sugestões Rápidas:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          '🏥 Atestado / Saúde',
                          '💼 Trabalho / Plantão',
                          '✈️ Viagem',
                          '👨‍👩‍👧 Assuntos Familiares',
                          '🚗 Problema de Transporte',
                          '⚠️ Imprevisto Pessoal'
                        ].map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => setJustificativaApontamento(sug)}
                            className="text-[10px] font-bold bg-white hover:bg-slate-100 text-slate-600 px-2 py-1 rounded-lg border border-slate-200 transition cursor-pointer shadow-2xs active:scale-95"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Rodapé do Modal */}
            <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50/70 flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={fecharModalApontamento}
                className="w-full sm:flex-1 py-2.5 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-600 bg-white hover:bg-slate-50 transition-all active:scale-95 cursor-pointer text-center"
              >
                Cancelar
              </button>
              {(statusApontamento === 'falta_justificada' || statusApontamento === 'falta' || statusApontamento === 'recusado' || statusApontamento === 'ausente_justificado') && !modalApontamento?.escala?.substituido_por_pessoa_id && (
                <button
                  type="button"
                  onClick={() => salvarApontamentoFrequencia(true)}
                  disabled={salvandoApontamento}
                  className="w-full sm:flex-1 py-2.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-amber-500/25 border border-amber-400/30 transition-all duration-200 active:scale-95 disabled:opacity-50 cursor-pointer text-center flex items-center justify-center gap-1.5"
                  title="Salvar a falta/recusa e abrir imediatamente a seleção de substituto"
                >
                  <UserCheck size={14} />
                  <span>{salvandoApontamento ? 'Salvando...' : 'Salvar e Substituir'}</span>
                </button>
              )}
              {statusApontamento === 'falta' && (
                <button
                  type="button"
                  onClick={() => salvarApontamentoFrequencia(false, true)}
                  disabled={salvandoApontamento}
                  className="w-full sm:flex-1 py-2.5 bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-500/25 border border-emerald-400/30 transition-all duration-200 active:scale-95 disabled:opacity-50 cursor-pointer text-center flex items-center justify-center gap-1.5"
                  title="Salvar a negativação e enviar aviso pastoral no WhatsApp da pessoa"
                >
                  <MessageCircle size={14} />
                  <span>{salvandoApontamento ? 'Salvando...' : 'Salvar e WhatsApp'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => salvarApontamentoFrequencia(false)}
                disabled={salvandoApontamento}
                className="w-full sm:flex-1 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 border border-blue-400/30 transition-all duration-200 active:scale-95 disabled:opacity-50 cursor-pointer text-center"
              >
                {salvandoApontamento ? 'Salvando...' : 'Salvar Apontamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal - Substituição de Voluntário na Escala */}
      {modalSubstituicao && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="bg-slate-900 p-5 text-white flex justify-between items-start shrink-0">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 bg-amber-950/60 px-2.5 py-0.5 rounded-full border border-amber-800/60 inline-block mb-1.5">
                  Gestão Ministerial · Substituição
                </span>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-base sm:text-lg font-black tracking-tight flex items-center gap-2 text-white">
                    <span>🔄</span> Substituir Voluntário
                  </h3>
                  <InfoTooltipButton
                    texto="Escala um substituto preservando o registro original para relatórios e rankings."
                    size={14}
                    variant="onDark"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={fecharModalSubstituicao}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Informações da Escala Sendo Substituída */}
            <div className="bg-slate-50/90 border-b border-slate-100 p-4 space-y-2 shrink-0">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-rose-600 uppercase tracking-wider">Voluntário Ausente</p>
                  <h4 className="text-sm font-black text-slate-800 truncate">
                    {modalSubstituicao.escala?.pessoas?.nome}
                  </h4>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Ministério / Função</p>
                  <p className="text-xs font-bold text-blue-600">
                    {modalSubstituicao.grupo?.nome || modalSubstituicao.escala?.ministerios?.nome} · {modalSubstituicao.escala?.ministerio_funcoes?.nome || 'Geral'}
                  </p>
                </div>
              </div>

              {modalSubstituicao.evento && (
                <div className="text-[11px] text-slate-500 bg-white p-2 rounded-xl border border-slate-200/70 flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 truncate">
                    📍 {modalSubstituicao.evento.titulo}
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-400 font-bold">
                    📅 {new Date(modalSubstituicao.evento.data_evento).toLocaleDateString('pt-BR')} · {obterHoraExibicao(modalSubstituicao.evento)}
                  </span>
                </div>
              )}

              {modalSubstituicao.escala?.justificativa && (
                <div className="text-[10px] text-amber-900 bg-amber-50 p-2 rounded-lg border border-amber-200/70 flex items-start gap-1.5">
                  <span className="shrink-0 text-amber-600">💬</span>
                  <span className="leading-snug">
                    <strong>Motivo informado:</strong> {modalSubstituicao.escala.justificativa}
                  </span>
                </div>
              )}
            </div>

            {/* Corpo: Seleção do Substituto */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
              {/* Busca de Substituto */}
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                  Selecione o Voluntário Substituto:
                </label>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={buscaSubstituto}
                    onChange={(e) => setBuscaSubstituto(e.target.value)}
                    placeholder="Buscar voluntário por nome..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50/60 focus:bg-white focus:border-blue-500 outline-none transition font-medium"
                  />
                  {buscaSubstituto && (
                    <button
                      type="button"
                      onClick={() => setBuscaSubstituto('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {/* Lista de Candidatos */}
              <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-100 rounded-2xl p-1.5 bg-slate-50/40">
                {carregandoCandidatos ? (
                  <div className="py-6 text-center text-xs text-slate-400 font-medium italic">
                    Carregando membros do ministério...
                  </div>
                ) : candidatosSubstitutos.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400 font-medium italic">
                    Nenhum outro voluntário encontrado neste ministério.
                  </div>
                ) : (
                  (() => {
                    const filtrados = candidatosSubstitutos.filter((c) => {
                      if (!buscaSubstituto) return true;
                      const termo = buscaSubstituto.toLowerCase();
                      const nome = (c.pessoas?.nome || '').toLowerCase();
                      return nome.includes(termo);
                    });

                    if (filtrados.length === 0) {
                      return (
                        <div className="py-6 text-center text-xs text-slate-400 font-medium italic">
                          Nenhum voluntário encontrado para "{buscaSubstituto}".
                        </div>
                      );
                    }

                    return filtrados.map((cand) => {
                      const isSel = substitutoSelecionado?.pessoa_id === cand.pessoa_id;
                      return (
                        <button
                          key={cand.pessoa_id}
                          type="button"
                          onClick={() => setSubstitutoSelecionado(cand)}
                          className={`w-full text-left p-2.5 rounded-xl border transition-all duration-200 flex items-center justify-between cursor-pointer ${isSel
                            ? 'bg-blue-50/80 border-blue-400 text-blue-900 shadow-2xs ring-1 ring-blue-300'
                            : 'bg-white border-slate-200/70 hover:border-slate-300 hover:bg-slate-50/60 text-slate-700'
                            }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-bold truncate">
                                {cand.pessoas?.nome}
                              </p>
                              {cand.lider && (
                                <span className="text-[8px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                  Líder
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-400 truncate">
                              {cand.pessoas?.telefone || cand.pessoas?.email || 'Membro do Ministério'}
                            </p>
                          </div>

                          <div className="shrink-0 flex items-center gap-1.5 ml-2">
                            {cand.jaEscaladoNesteEvento ? (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200" title="Já escalado em outra função neste evento">
                                ⚠️ Já escalado
                              </span>
                            ) : null}
                            <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${isSel ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'
                              }`}>
                              {isSel && <Check size={10} strokeWidth={3} />}
                            </div>
                          </div>
                        </button>
                      );
                    });
                  })()
                )}
              </div>

              {/* Status Inicial do Substituto */}
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                  Status Inicial da Nova Escala:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label
                    onClick={() => setStatusInicialSubstituto('pendente')}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition select-none ${statusInicialSubstituto === 'pendente'
                      ? 'border-blue-500 bg-blue-50 text-blue-900 font-bold'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                  >
                    <input
                      type="radio"
                      name="statusInicialSubstituto"
                      checked={statusInicialSubstituto === 'pendente'}
                      onChange={() => setStatusInicialSubstituto('pendente')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <span>⚪ Aguardando Confirmação</span>
                  </label>

                  <label
                    onClick={() => setStatusInicialSubstituto('confirmado')}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition select-none ${statusInicialSubstituto === 'confirmado'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900 font-bold'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                  >
                    <input
                      type="radio"
                      name="statusInicialSubstituto"
                      checked={statusInicialSubstituto === 'confirmado'}
                      onChange={() => setStatusInicialSubstituto('confirmado')}
                      className="text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>🟢 Já Confirmado</span>
                  </label>
                </div>
              </div>

              {/* Checkbox Notificar WhatsApp */}
              <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={notificarWhatsAppSubstituto}
                    onChange={(e) => setNotificarWhatsAppSubstituto(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                      <span>📲</span>
                      <span>Notificar Substituto via WhatsApp</span>
                    </p>
                    <p className="text-[10px] text-emerald-800">
                      Abre o WhatsApp com mensagem formatada convidando o voluntário para a substituição.
                    </p>
                  </div>
                </label>
              </div>

              {/* Observação / Motivo */}
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                  Motivo / Observações da Substituição (Opcional):
                </label>
                <input
                  type="text"
                  value={motivoSubstituicao}
                  onChange={(e) => setMotivoSubstituicao(e.target.value)}
                  placeholder="Ex: Voluntário titular em viagem / atestado médico..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white focus:border-blue-500 outline-none transition font-medium"
                />
              </div>
            </div>

            {/* Rodapé */}
            <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50/70 flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={fecharModalSubstituicao}
                className="w-full sm:flex-1 py-2.5 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-600 bg-white hover:bg-slate-50 transition-all active:scale-95 cursor-pointer text-center"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarSubstituicao}
                disabled={salvandoSubstituicao || !substitutoSelecionado}
                className="w-full sm:flex-1 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 border border-blue-400/30 transition-all duration-200 active:scale-95 disabled:opacity-50 cursor-pointer text-center flex items-center justify-center gap-1.5"
              >
                <UserCheck size={14} />
                <span>{salvandoSubstituicao ? 'Substituindo...' : 'Confirmar Substituição'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Botão Oficial Azul "Escalar" Fixo Flutuante (apenas Mobile/Tablet; no Desktop fica abaixo do menu lateral direito) */}
      {podeExibirBotaoEscalar && (
        <button
          type="button"
          onClick={() => abrirModalEscala()}
          className="lg:hidden fixed bottom-20 md:bottom-8 right-5 md:right-8 z-40 group flex items-center gap-2.5 px-5 py-3.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 text-white rounded-full shadow-2xl shadow-blue-600/40 hover:shadow-blue-600/60 border border-blue-400/40 ring-4 ring-blue-500/20 active:scale-95 hover:scale-105 transition-all duration-300 cursor-pointer font-black text-xs uppercase tracking-wider animate-in fade-in slide-in-from-bottom-4"
          title="Escalar Voluntários no Culto"
        >
          <div className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center group-hover:rotate-90 transition-transform duration-300">
            <Plus size={16} strokeWidth={3} className="text-white" />
          </div>
          <span className="pr-1 drop-shadow-xs">Escalar</span>
        </button>
      )}
    </div>
  );
}