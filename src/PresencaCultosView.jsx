import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { supabase } from './supabaseClient';
import { Avatar, Card, CardHeader, PageHeader } from './ui';
import FormularioVisitante from './FormularioVisitante';
import {
  ModalAbrirSessaoCulto,
  ModalQrCodeTelao,
  ModalRegistrarCuidado
} from './PresencaCultosModais';
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  HeartHandshake,
  History,
  Lock,
  MessageCircle,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import {
  buscarFamiliaresVinculados,
  calcularTermometroCuidado,
  carregarDadosPresencaCultos,
  dataHojeBrasilia,
  extrairUuidCredencialQr,
  formatarDataCultoBR,
  gerarCodigoCheckin,
  invalidarCachePresencaCultos
} from './utils/presencaCultosUtils';

const MOTIVO_LABELS = {
  ausencia_cultos: 'Ausência nos cultos',
  doenca: 'Doença / Saúde',
  desanimo: 'Desânimo / Esfriamento',
  viagem: 'Viagem',
  trabalho: 'Trabalho',
  outro: 'Outro'
};

const STATUS_CUIDADO_LABELS = {
  em_acompanhamento: 'Em acompanhamento',
  contatado: 'Contatado',
  visitado: 'Visitado',
  resolvido: 'Resolvido'
};

const ORIGEM_LABELS = {
  qr_carteirinha: 'QR Carteirinha',
  auto_checkin: 'Auto Check-in',
  recepcao: 'Recepção',
  familia: 'Família'
};

export default function PresencaCultosView({
  pessoas = [],
  celulas = [],
  membroLogado = null,
  abaInicial = 'recepcao',
  onVoltar = () => {},
  onVerMembro = null
}) {
  const permissao = String(membroLogado?.permissao || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const ehPastorOuAdmin = ['admin', 'administrador', 'pastor', 'pastores'].includes(permissao);
  const ehLiderCelula = ['lider', 'lider-celula', 'supervisor'].includes(permissao);
  const podeVerCuidadoPastoral = ehPastorOuAdmin || ehLiderCelula;

  const [abaAtiva, setAbaAtiva] = useState(
    abaInicial === 'cuidado' && podeVerCuidadoPastoral ? 'cuidado' : 'recepcao'
  );

  const [carregando, setCarregando] = useState(true);
  const [tabelaDisponivel, setTabelaDisponivel] = useState(true);
  const [sessoes, setSessoes] = useState([]);
  const [presencas, setPresencas] = useState([]);
  const [registrosCuidado, setRegistrosCuidado] = useState([]);
  const [relatoriosCelula, setRelatoriosCelula] = useState([]);

  const [sessaoSelecionadaId, setSessaoSelecionadaId] = useState('');
  const [buscaRecepcao, setBuscaRecepcao] = useState('');
  const [pessoasRpcBusca, setPessoasRpcBusca] = useState([]);
  const [feedbackCheckin, setFeedbackCheckin] = useState(null);
  const [familiaSugerida, setFamiliaSugerida] = useState(null); // { titular, familiares }

  // Scanner de QR Code da Carteirinha Digital
  const [cameraAberta, setCameraAberta] = useState(false);
  const [erroCamera, setErroCamera] = useState('');
  const html5QrRef = useRef(null);
  const scanLockRef = useRef(false);

  // Modais
  const [modalAbrirCulto, setModalAbrirCulto] = useState(false);
  const [modalTelao, setModalTelao] = useState(false);
  const [modalVisitante, setModalVisitante] = useState(false);
  const [alvoCuidadoModal, setAlvoCuidadoModal] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [sqlCopiado, setSqlCopiado] = useState(false);

  // Filtros do Termômetro Pastoral
  const [filtroNivelCuidado, setFiltroNivelCuidado] = useState('alertas'); // 'alertas' | 'vermelho' | 'todos'
  const [buscaCuidado, setBuscaCuidado] = useState('');

  const jaCarregouRef = useRef(false);

  const carregarTudo = useCallback(async ({ forcar = false } = {}) => {
    if (!jaCarregouRef.current) setCarregando(true);
    const res = await carregarDadosPresencaCultos({
      dias: 60,
      incluirCuidado: podeVerCuidadoPastoral,
      incluirCelulas: podeVerCuidadoPastoral,
      forcar
    });
    setTabelaDisponivel(res.tabelaDisponivel);
    setSessoes(res.sessoes || []);
    setPresencas(res.presencas || []);
    setRegistrosCuidado(res.registrosCuidado || []);
    setRelatoriosCelula(res.presencasCelula || []);

    if (res.sessoes?.length > 0) {
      setSessaoSelecionadaId((atual) => {
        if (atual && res.sessoes.some((s) => String(s.id) === String(atual))) return atual;
        const hoje = dataHojeBrasilia();
        const deHoje = res.sessoes.find((s) => s.data_culto === hoje);
        return String((deHoje || res.sessoes[0]).id);
      });
    }
    jaCarregouRef.current = true;
    setCarregando(false);
  }, [podeVerCuidadoPastoral]);

  useEffect(() => {
    carregarTudo();
  }, [carregarTudo]);

  // Fallback RPC quando o voluntário da Introdução não tem toda a lista de `pessoas` carregada em memória
  useEffect(() => {
    const termo = buscaRecepcao.trim();
    if (termo.length < 2 || pessoas.length > 5) {
      setPessoasRpcBusca([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const { data } = await supabase.rpc('buscar_pessoa_checkin_culto', {
          p_termo: termo,
          p_pessoa_id: null
        });
        setPessoasRpcBusca(data || []);
      } catch {
        setPessoasRpcBusca([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [buscaRecepcao, pessoas.length]);

  const sessaoAtual = useMemo(
    () => sessoes.find((s) => String(s.id) === String(sessaoSelecionadaId)) || sessoes[0] || null,
    [sessoes, sessaoSelecionadaId]
  );

  const presencasDaSessao = useMemo(() => {
    if (!sessaoAtual) return [];
    return presencas
      .filter((p) => String(p.culto_sessao_id) === String(sessaoAtual.id))
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }, [presencas, sessaoAtual]);

  const idsPresentesSessao = useMemo(
    () => new Set(presencasDaSessao.map((p) => String(p.pessoa_id))),
    [presencasDaSessao]
  );

  const pessoasPorId = useMemo(() => {
    const map = new Map();
    for (const p of pessoas) map.set(String(p.id), p);
    for (const p of pessoasRpcBusca) if (!map.has(String(p.id))) map.set(String(p.id), p);
    return map;
  }, [pessoas, pessoasRpcBusca]);

  const resultadosBuscaRecepcao = useMemo(() => {
    const termo = buscaRecepcao.trim().toLowerCase();
    if (termo.length < 2) return [];

    const fonte = pessoas.length > 5 ? pessoas : pessoasRpcBusca;
    return fonte
      .filter((p) => {
        const st = String(p.status || 'ativo').toLowerCase();
        if (st === 'excluido') return false;
        const nome = String(p.nome || '').toLowerCase();
        const tel = String(p.telefone || '').replace(/\D/g, '');
        const termoDig = termo.replace(/\D/g, '');
        return nome.includes(termo) || (termoDig.length >= 3 && tel.includes(termoDig));
      })
      .slice(0, 12);
  }, [buscaRecepcao, pessoas, pessoasRpcBusca]);

  const statsSessaoAtual = useMemo(() => {
    const total = presencasDaSessao.length;
    const qr = presencasDaSessao.filter((p) => p.origem === 'qr_carteirinha').length;
    const auto = presencasDaSessao.filter((p) => p.origem === 'auto_checkin').length;
    const recepcao = presencasDaSessao.filter((p) => p.origem === 'recepcao' || p.origem === 'familia').length;
    return { total, qr, auto, recepcao };
  }, [presencasDaSessao]);

  const registrarPresencaPessoa = useCallback(
    async (pessoa, origem = 'recepcao', { buscarFamilia = true } = {}) => {
      if (!sessaoAtual) {
        setFeedbackCheckin({ tipo: 'erro', msg: 'Abra ou selecione um culto antes de registrar presença.' });
        return;
      }
      if (!pessoa?.id) return;

      try {
        const payload = {
          culto_sessao_id: sessaoAtual.id,
          pessoa_id: pessoa.id,
          origem,
          registrado_por_id: membroLogado?.id || null,
          registrado_por_nome: membroLogado?.nome || 'Recepção'
        };

        const { data, error } = await supabase
          .from('cultos_presencas')
          .upsert([payload], { onConflict: 'culto_sessao_id,pessoa_id', ignoreDuplicates: true })
          .select('id, culto_sessao_id, pessoa_id, origem, registrado_por_nome, created_at');

        if (error) throw error;

        if (data && data.length > 0) {
          setPresencas((prev) => {
            const semDup = prev.filter(
              (item) => !(String(item.culto_sessao_id) === String(sessaoAtual.id) && String(item.pessoa_id) === String(pessoa.id))
            );
            return [data[0], ...semDup];
          });
        } else {
          invalidarCachePresencaCultos();
          await carregarTudo({ forcar: true });
        }

        setFeedbackCheckin({
          tipo: 'sucesso',
          msg: `Presença confirmada: ${pessoa.nome} (${ORIGEM_LABELS[origem] || origem})`
        });

        if (buscarFamilia) {
          const fams = await buscarFamiliaresVinculados(pessoa.id);
          const pendentes = fams.filter((f) => !idsPresentesSessao.has(String(f.id)));
          if (pendentes.length > 0) {
            setFamiliaSugerida({ titular: pessoa, familiares: pendentes });
          } else {
            setFamiliaSugerida(null);
          }
        }
      } catch (err) {
        setFeedbackCheckin({ tipo: 'erro', msg: 'Erro ao registrar presença: ' + (err?.message || err) });
      }
    },
    [sessaoAtual, membroLogado, idsPresentesSessao, carregarTudo]
  );

  const registrarPresencaPorQr = useCallback(
    async (decodedText) => {
      if (scanLockRef.current) return;
      const uuid = extrairUuidCredencialQr(decodedText);
      if (!uuid) {
        setFeedbackCheckin({ tipo: 'erro', msg: 'QR Code não pertence à Carteirinha Digital de membro.' });
        return;
      }

      scanLockRef.current = true;
      setTimeout(() => { scanLockRef.current = false; }, 1800);

      let pessoaAlvo = pessoasPorId.get(uuid);
      if (!pessoaAlvo) {
        const { data } = await supabase.rpc('buscar_pessoa_checkin_culto', {
          p_termo: null,
          p_pessoa_id: uuid
        });
        pessoaAlvo = data?.[0] || null;
      }

      if (!pessoaAlvo) {
        setFeedbackCheckin({ tipo: 'erro', msg: 'Membro não encontrado para este QR Code.' });
        return;
      }

      await registrarPresencaPessoa(pessoaAlvo, 'qr_carteirinha', { buscarFamilia: true });
    },
    [pessoasPorId, registrarPresencaPessoa]
  );

  // Controle da câmera do leitor de QR Code
  const pararCamera = useCallback(async () => {
    const inst = html5QrRef.current;
    if (inst) {
      try {
        const st = inst.getState ? inst.getState() : null;
        if (st === 2) await inst.stop();
        await inst.clear();
      } catch {
        // ignore
      }
      html5QrRef.current = null;
    }
    setCameraAberta(false);
  }, []);

  const iniciarCamera = async () => {
    setErroCamera('');
    if (!sessaoAtual) {
      setFeedbackCheckin({ tipo: 'erro', msg: 'Abra um culto primeiro para ler a carteirinha.' });
      return;
    }
    setCameraAberta(true);
    setTimeout(async () => {
      try {
        const scanner = new Html5Qrcode('reader-culto-carteirinha');
        html5QrRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            registrarPresencaPorQr(decodedText);
          },
          () => {}
        );
      } catch {
        setErroCamera('Não foi possível acessar a câmera. Verifique as permissões do navegador e HTTPS.');
        setCameraAberta(false);
      }
    }, 100);
  };

  useEffect(() => () => { pararCamera(); }, [pararCamera]);

  const handleAbrirNovaSessao = async ({ titulo, data_culto, horario, checkin_aberto }) => {
    setSalvando(true);
    try {
      const payload = {
        titulo,
        data_culto,
        horario,
        checkin_aberto,
        codigo_checkin: gerarCodigoCheckin(),
        criado_por_id: membroLogado?.id || null
      };
      const { data, error } = await supabase
        .from('cultos_sessoes')
        .insert([payload])
        .select('*')
        .single();
      if (error) throw error;

      setModalAbrirCulto(false);
      invalidarCachePresencaCultos();
      await carregarTudo({ forcar: true });
      if (data?.id) setSessaoSelecionadaId(String(data.id));
    } catch (err) {
      window.alert('Erro ao abrir sessão de culto: ' + (err?.message || err));
    } finally {
      setSalvando(false);
    }
  };

  const handleAlternarCheckinAberto = async () => {
    if (!sessaoAtual) return;
    try {
      const novoEstado = !sessaoAtual.checkin_aberto;
      const { error } = await supabase
        .from('cultos_sessoes')
        .update({ checkin_aberto: novoEstado })
        .eq('id', sessaoAtual.id);
      if (error) throw error;

      setSessoes((prev) =>
        prev.map((s) => (String(s.id) === String(sessaoAtual.id) ? { ...s, checkin_aberto: novoEstado } : s))
      );
      invalidarCachePresencaCultos();
    } catch (err) {
      window.alert('Erro ao atualizar status do auto check-in: ' + (err?.message || err));
    }
  };

  const handleRemoverPresenca = async (presencaId) => {
    try {
      const { error } = await supabase.from('cultos_presencas').delete().eq('id', presencaId);
      if (error) throw error;
      setPresencas((prev) => prev.filter((p) => String(p.id) !== String(presencaId)));
      invalidarCachePresencaCultos();
    } catch (err) {
      window.alert('Erro ao remover registro: ' + (err?.message || err));
    }
  };

  const handleSalvarCuidadoPastoral = async ({ pessoa_id, motivo_suspeito, status, observacao }) => {
    setSalvando(true);
    try {
      const { error } = await supabase.from('cuidado_pastoral_registros').insert([{
        pessoa_id,
        motivo_suspeito,
        status,
        observacao,
        responsavel_id: membroLogado?.id || null,
        responsavel_nome: membroLogado?.nome || 'Liderança',
        data_contato: dataHojeBrasilia()
      }]);
      if (error) throw error;
      setAlvoCuidadoModal(null);
      invalidarCachePresencaCultos();
      await carregarTudo({ forcar: true });
    } catch (err) {
      window.alert('Erro ao registrar acompanhamento: ' + (err?.message || err));
    } finally {
      setSalvando(false);
    }
  };

  // Termômetro Pastoral (somente Pastor/Admin/Líder)
  const termometro = useMemo(() => {
    if (!podeVerCuidadoPastoral) return [];
    return calcularTermometroCuidado({
      pessoas,
      sessoes,
      presencas,
      relatoriosCelula,
      registrosCuidado
    });
  }, [podeVerCuidadoPastoral, pessoas, sessoes, presencas, relatoriosCelula, registrosCuidado]);

  const termometroFiltrado = useMemo(() => {
    const termo = buscaCuidado.trim().toLowerCase();
    return termometro.filter((item) => {
      if (filtroNivelCuidado === 'vermelho' && item.nivel !== 'vermelho') return false;
      if (filtroNivelCuidado === 'alertas' && item.nivel !== 'vermelho' && item.nivel !== 'amarelo') return false;
      if (termo && !String(item.pessoa.nome || '').toLowerCase().includes(termo)) return false;
      return true;
    });
  }, [termometro, filtroNivelCuidado, buscaCuidado]);

  const resumoTermometro = useMemo(() => {
    const vermelhos = termometro.filter((i) => i.nivel === 'vermelho').length;
    const amarelos = termometro.filter((i) => i.nivel === 'amarelo').length;
    const celulaAtiva = termometro.filter((i) => i.nivel === 'celula_ativa').length;
    return { vermelhos, amarelos, celulaAtiva, sessoes60d: sessoes.length };
  }, [termometro, sessoes.length]);

  const celulaNomePorId = useMemo(
    () => new Map((celulas || []).map((c) => [String(c.id), c.nome])),
    [celulas]
  );

  return (
    <div className="space-y-5">
      <div className="hidden md:block">
        <PageHeader
          titulo="Presença nos Cultos & Cuidado"
          breadcrumb={['Pessoas', 'Presença nos Cultos']}
          onNavigate={onVoltar}
          subtitulo="Check-in híbrido (Introdução/QR Carteirinha + Auto Check-in no telão) com termômetro de acompanhamento pastoral."
        >
          <div className="flex items-center gap-2">
            {sessaoAtual && (
              <button
                type="button"
                onClick={() => setModalTelao(true)}
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-[#17223b] hover:bg-slate-800 border border-slate-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode size={14} className="text-emerald-400" />
                <span>QR Code Telão</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setModalAbrirCulto(true)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>Abrir Culto</span>
            </button>
          </div>
        </PageHeader>
      </div>

      {/* Card de Título Mobile descendo do topo */}
      <div className="md:hidden -mt-1 w-full bg-white dark:bg-[#17223b] px-4 py-3 rounded-b-2xl rounded-t-none border border-t-0 border-slate-200/90 dark:border-[#2b3954] shadow-2xs flex items-center justify-center">
        <h1 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-slate-100 text-center truncate">
          Presença nos Cultos &amp; Cuidado
        </h1>
      </div>

      {/* Botões Quadrados de Ação Rápida — Mobile (< md) */}
      <div className={`md:hidden grid gap-2 ${sessaoAtual ? (podeVerCuidadoPastoral || sessaoAtual ? 'grid-cols-3' : 'grid-cols-2') : 'grid-cols-1'}`}>
        <button
          type="button"
          onClick={() => setModalAbrirCulto(true)}
          className="rounded-2xl border border-emerald-500 bg-gradient-to-tr from-emerald-600 to-teal-600 text-white py-2.5 px-1.5 flex flex-col items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
            <Plus size={16} strokeWidth={2.5} />
          </div>
          <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">Abrir Culto</span>
        </button>

        {sessaoAtual && (
          <button
            type="button"
            onClick={() => setModalTelao(true)}
            className="rounded-2xl border border-slate-700 bg-slate-900 text-white py-2.5 px-1.5 flex flex-col items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
          >
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <QrCode size={16} />
            </div>
            <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">QR Telão</span>
          </button>
        )}

        {sessaoAtual && (
          <button
            type="button"
            onClick={() => setModalVisitante(true)}
            className="rounded-2xl border border-pink-200 dark:border-pink-800/60 bg-white dark:bg-[#17223b] text-pink-700 dark:text-pink-300 py-2.5 px-1.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs active:scale-95 transition cursor-pointer"
          >
            <div className="w-8 h-8 rounded-xl bg-pink-50 dark:bg-pink-950/60 text-pink-600 dark:text-pink-400 flex items-center justify-center">
              <UserPlus size={16} />
            </div>
            <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">Visitante</span>
          </button>
        )}
      </div>

      {/* Aviso caso SQL ainda não tenha sido executado */}
      {!tabelaDisponivel && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <strong className="block font-extrabold">Tabelas de Presença nos Cultos ainda não ativadas no Supabase</strong>
              <span className="opacity-90">
                Execute o arquivo <code>supabase/add-presencas-cultos-cuidado.sql</code> no SQL Editor do Supabase para habilitar check-in, RLS e cuidado pastoral.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText('Execute o arquivo supabase/add-presencas-cultos-cuidado.sql no SQL Editor do Supabase').then(() => {
                setSqlCopiado(true);
                setTimeout(() => setSqlCopiado(false), 2000);
              }).catch(() => {});
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-[11px] font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {sqlCopiado ? <Check size={13} /> : <Copy size={13} />}
            <span>{sqlCopiado ? 'Caminho copiado' : 'Ver arquivo SQL'}</span>
          </button>
        </div>
      )}

      {/* Abas — Mobile (Botões quadrados, ícone em cima + legenda embaixo) */}
      <div
        className="md:hidden grid gap-2 bg-white dark:bg-[#17223b] p-1.5 rounded-2xl border border-slate-200/90 dark:border-[#2b3954] shadow-2xs"
        style={{ gridTemplateColumns: `repeat(${podeVerCuidadoPastoral ? 3 : 2}, minmax(0, 1fr))` }}
      >
        <button
          type="button"
          onClick={() => setAbaAtiva('recepcao')}
          className={`rounded-xl py-2 px-1 flex flex-col items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
            abaAtiva === 'recepcao'
              ? 'bg-gradient-to-tr from-blue-700 via-indigo-700 to-blue-800 text-white shadow-md shadow-blue-700/25'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${abaAtiva === 'recepcao' ? 'bg-white/20 text-white' : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'}`}>
            <UserCheck size={16} />
          </div>
          <span className="text-[10px] font-extrabold uppercase tracking-tight leading-tight truncate w-full text-center">Recepção</span>
        </button>

        {podeVerCuidadoPastoral && (
          <button
            type="button"
            onClick={() => setAbaAtiva('cuidado')}
            className={`relative rounded-xl py-2 px-1 flex flex-col items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
              abaAtiva === 'cuidado'
                ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-md shadow-rose-600/25'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {(resumoTermometro.vermelhos + resumoTermometro.amarelos) > 0 && (
              <span className={`absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center ${abaAtiva === 'cuidado' ? 'bg-white/25 text-white' : 'bg-rose-100 dark:bg-rose-950 text-rose-600'}`}>
                {resumoTermometro.vermelhos + resumoTermometro.amarelos}
              </span>
            )}
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${abaAtiva === 'cuidado' ? 'bg-white/20 text-white' : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'}`}>
              <HeartHandshake size={16} />
            </div>
            <span className="text-[10px] font-extrabold uppercase tracking-tight leading-tight truncate w-full text-center">Cuidado</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setAbaAtiva('historico')}
          className={`relative rounded-xl py-2 px-1 flex flex-col items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
            abaAtiva === 'historico'
              ? 'bg-gradient-to-tr from-blue-700 via-indigo-700 to-blue-800 text-white shadow-md shadow-blue-700/25'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${abaAtiva === 'historico' ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-[#131d31] text-slate-600 dark:text-slate-300'}`}>
            <History size={16} />
          </div>
          <span className="text-[10px] font-extrabold uppercase tracking-tight leading-tight truncate w-full text-center">Histórico ({sessoes.length})</span>
        </button>
      </div>

      {/* Abas — Desktop */}
      <div className="hidden md:flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setAbaAtiva('recepcao')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
            abaAtiva === 'recepcao'
              ? 'bg-[#1e3a8a] text-white shadow-sm'
              : 'bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200'
          }`}
        >
          <UserCheck size={14} />
          <span>Recepção & Check-in</span>
        </button>

        {podeVerCuidadoPastoral && (
          <button
            type="button"
            onClick={() => setAbaAtiva('cuidado')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
              abaAtiva === 'cuidado'
                ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-sm'
                : 'bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200'
            }`}
          >
            <HeartHandshake size={14} />
            <span>Cuidado Pastoral</span>
            {(resumoTermometro.vermelhos + resumoTermometro.amarelos) > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-[10px] font-black">
                {resumoTermometro.vermelhos + resumoTermometro.amarelos}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setAbaAtiva('historico')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
            abaAtiva === 'historico'
              ? 'bg-[#1e3a8a] text-white shadow-sm'
              : 'bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200'
          }`}
        >
          <History size={14} />
          <span>Histórico ({sessoes.length})</span>
        </button>
      </div>

      {carregando ? (
        <div className="p-10 text-center text-xs text-slate-400 animate-pulse">
          Carregando registros de presença...
        </div>
      ) : abaAtiva === 'recepcao' ? (
        <div className="space-y-5">
          {/* Culto Ativo + Controles */}
          <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                  Culto Selecionado para Check-in
                </label>
                {sessoes.length === 0 ? (
                  <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                    Nenhuma sessão aberta nos últimos 60 dias. Clique em "Abrir Culto" para começar.
                  </p>
                ) : (
                  <select
                    value={sessaoSelecionadaId}
                    onChange={(e) => setSessaoSelecionadaId(e.target.value)}
                    className="w-full sm:max-w-md px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs sm:text-sm font-extrabold text-slate-800 dark:text-white"
                  >
                    {sessoes.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {formatarDataCultoBR(s.data_culto)} · {s.titulo} {s.checkin_aberto ? '(Aberto)' : '(Encerrado)'}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {sessaoAtual && (
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAlternarCheckinAberto}
                    className={`rounded-2xl sm:rounded-xl py-2.5 px-2 sm:px-3 sm:py-2 text-[10.5px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 border cursor-pointer transition active:scale-95 ${
                      sessaoAtual.checkin_aberto
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {sessaoAtual.checkin_aberto ? <Unlock size={15} className="sm:w-3.5 sm:h-3.5" /> : <Lock size={15} className="sm:w-3.5 sm:h-3.5" />}
                    <span className="text-center leading-tight">
                      <span className="sm:hidden">{sessaoAtual.checkin_aberto ? 'Check-in Aberto' : 'Check-in Fechado'}</span>
                      <span className="hidden sm:inline">{sessaoAtual.checkin_aberto ? 'Auto Check-in Aberto' : 'Auto Check-in Fechado'}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalVisitante(true)}
                    className="rounded-2xl sm:rounded-xl py-2.5 px-2 sm:px-3.5 sm:py-2 bg-pink-50 dark:bg-pink-950/40 hover:bg-pink-100 border border-pink-200 dark:border-pink-800/60 text-pink-700 dark:text-pink-300 text-[10.5px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 transition"
                  >
                    <UserPlus size={15} className="sm:w-3.5 sm:h-3.5" />
                    <span>Visitante Novo</span>
                  </button>
                </div>
              )}
            </div>

            {/* Contadores em tempo real */}
            {sessaoAtual && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#131d31] border border-slate-100 dark:border-[#24334f]">
                  <span className="text-[10px] font-black uppercase text-slate-400 block">Presentes</span>
                  <strong className="text-xl font-black text-slate-800 dark:text-white">{statsSessaoAtual.total}</strong>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50">
                  <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 block">Auto Check-in</span>
                  <strong className="text-xl font-black text-emerald-700 dark:text-emerald-300">{statsSessaoAtual.auto}</strong>
                </div>
                <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50">
                  <span className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400 block">QR Carteirinha</span>
                  <strong className="text-xl font-black text-blue-700 dark:text-blue-300">{statsSessaoAtual.qr}</strong>
                </div>
                <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50">
                  <span className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400 block">Recepção</span>
                  <strong className="text-xl font-black text-indigo-700 dark:text-indigo-300">{statsSessaoAtual.recepcao}</strong>
                </div>
              </div>
            )}
          </Card>

          {/* Feedback / Sugestão de Família em 1 toque */}
          {feedbackCheckin && (
            <div
              className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs font-bold ${
                feedbackCheckin.tipo === 'sucesso'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedbackCheckin.tipo === 'sucesso' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                <span>{feedbackCheckin.msg}</span>
              </div>
              <button type="button" onClick={() => setFeedbackCheckin(null)} className="cursor-pointer">
                <X size={14} />
              </button>
            </div>
          )}

          {familiaSugerida && familiaSugerida.familiares.length > 0 && (
            <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <Users size={15} />
                  Familiares de {familiaSugerida.titular.nome} — marcar presença com 1 toque:
                </span>
                <button
                  type="button"
                  onClick={() => setFamiliaSugerida(null)}
                  className="text-blue-600 dark:text-blue-300 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {familiaSugerida.familiares.map((fam) => {
                  const jaMarcado = idsPresentesSessao.has(String(fam.id));
                  return (
                    <button
                      key={fam.id}
                      type="button"
                      disabled={jaMarcado}
                      onClick={() => registrarPresencaPessoa(fam, 'familia', { buscarFamilia: false })}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition ${
                        jaMarcado
                          ? 'bg-emerald-600 text-white opacity-80'
                          : 'bg-white dark:bg-[#17223b] border border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200 hover:bg-blue-100'
                      }`}
                    >
                      {jaMarcado ? <CheckCircle2 size={13} /> : <Plus size={13} />}
                      <span>{fam.nome}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Scanner QR Carteirinha + Busca Rápida */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Bloco 1: Scanner da Carteirinha */}
            <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                    <QrCode size={16} className="text-blue-600 dark:text-blue-400" />
                    <span>Ler QR Code da Carteirinha</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Para quem tem a Carteirinha Digital no celular. Registro instantâneo!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={cameraAberta ? pararCamera : iniciarCamera}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    cameraAberta
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#1e3a8a] hover:bg-blue-800 text-white'
                  }`}
                >
                  <Camera size={14} />
                  <span>{cameraAberta ? 'Parar Câmera' : 'Abrir Câmera'}</span>
                </button>
              </div>

              {erroCamera && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-bold">{erroCamera}</p>
              )}

              <div
                id="reader-culto-carteirinha"
                className={`rounded-2xl overflow-hidden bg-slate-950 ${cameraAberta ? 'min-h-[240px]' : 'hidden'}`}
              />

              {!cameraAberta && (
                <div className="p-6 rounded-2xl border border-dashed border-slate-200 dark:border-[#2b3954] bg-slate-50/70 dark:bg-[#131d31]/60 text-center space-y-2">
                  <QrCode size={28} className="mx-auto text-slate-400" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Toque em <strong>Abrir Câmera</strong> para escanear as carteirinhas digitais na entrada.
                  </p>
                </div>
              )}
            </Card>

            {/* Bloco 2: Busca Rápida (1 toque) */}
            <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                  <Search size={16} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Marcação Rápida por Nome / Família</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ideal para idosos, crianças ou quem esqueceu o celular.
                </p>
              </div>

              <div className="relative">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={buscaRecepcao}
                  onChange={(e) => setBuscaRecepcao(e.target.value)}
                  placeholder="Digite pelo menos 2 letras do nome ou telefone..."
                  className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-bold text-slate-800 dark:text-white"
                />
                {buscaRecepcao && (
                  <button
                    type="button"
                    onClick={() => setBuscaRecepcao('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                {buscaRecepcao.trim().length < 2 ? (
                  <p className="text-xs text-slate-400 text-center py-6">
                    Comece a digitar para localizar o membro rapidamente.
                  </p>
                ) : resultadosBuscaRecepcao.length === 0 ? (
                  <div className="text-center py-5 space-y-2">
                    <p className="text-xs text-slate-500">Nenhuma pessoa encontrada com esse nome.</p>
                    <button
                      type="button"
                      onClick={() => setModalVisitante(true)}
                      className="px-3 py-1.5 rounded-xl bg-pink-600 text-white text-xs font-bold cursor-pointer"
                    >
                      + Cadastrar como Visitante
                    </button>
                  </div>
                ) : (
                  resultadosBuscaRecepcao.map((p) => {
                    const presente = idsPresentesSessao.has(String(p.id));
                    return (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-xl border border-slate-100 dark:border-[#24334f] bg-slate-50/70 dark:bg-[#131d31] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar pessoa={p} tamanho="w-8 h-8" />
                          <div className="min-w-0">
                            <span className="block text-xs font-extrabold text-slate-800 dark:text-white truncate">
                              {p.nome}
                            </span>
                            {p.celula_id && celulaNomePorId.has(String(p.celula_id)) && (
                              <span className="text-[10px] text-slate-400 block truncate">
                                Célula: {celulaNomePorId.get(String(p.celula_id))}
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={presente || !sessaoAtual}
                          onClick={() => registrarPresencaPessoa(p, 'recepcao', { buscarFamilia: true })}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider shrink-0 cursor-pointer transition ${
                            presente
                              ? 'bg-emerald-600 text-white opacity-85'
                              : 'bg-[#1e3a8a] hover:bg-blue-800 text-white'
                          }`}
                        >
                          {presente ? 'Presente ✓' : 'Marcar'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>
          </div>

          {/* Lista de Presentes do Culto */}
          {sessaoAtual && (
            <Card className="p-0 overflow-hidden bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
              <CardHeader
                titulo={`Presentes Confirmados (${presencasDaSessao.length})`}
                subtitulo={`${sessaoAtual.titulo} · ${formatarDataCultoBR(sessaoAtual.data_culto)}`}
              />
              {presencasDaSessao.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Nenhuma presença registrada neste culto ainda.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#24334f] max-h-[380px] overflow-y-auto">
                  {presencasDaSessao.map((pr) => {
                    const p = pessoasPorId.get(String(pr.pessoa_id));
                    return (
                      <div key={pr.id} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar pessoa={p || { nome: 'Membro' }} tamanho="w-8 h-8" />
                          <div className="min-w-0">
                            <span className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-white truncate">
                              {p?.nome || 'Membro registrado'}
                            </span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {ORIGEM_LABELS[pr.origem] || pr.origem} ·{' '}
                              {pr.created_at
                                ? new Date(pr.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                                : ''}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoverPresenca(pr.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="Desfazer presença"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}
        </div>
      ) : abaAtiva === 'cuidado' && podeVerCuidadoPastoral ? (
        <div className="space-y-5">
          {/* Cards de Resumo do Termômetro */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="p-4 bg-white dark:bg-[#17223b] border border-rose-200 dark:border-rose-900/60">
              <span className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400 block">
                Prioridade Alta (3+ faltas)
              </span>
              <strong className="text-2xl font-black text-rose-700 dark:text-rose-300 mt-1 block">
                {resumoTermometro.vermelhos}
              </strong>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Ausente nos cultos e na célula</span>
            </Card>

            <Card className="p-4 bg-white dark:bg-[#17223b] border border-amber-200 dark:border-amber-900/60">
              <span className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400 block">
                Atenção (2 faltas seguidas)
              </span>
              <strong className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1 block">
                {resumoTermometro.amarelos}
              </strong>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Acompanhar preventivamente</span>
            </Card>

            <Card className="p-4 bg-white dark:bg-[#17223b] border border-emerald-200 dark:border-emerald-900/60">
              <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 block">
                Ativos na Célula
              </span>
              <strong className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1 block">
                {resumoTermometro.celulaAtiva}
              </strong>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Faltaram ao culto, mas foram à célula</span>
            </Card>

            <Card className="p-4 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
              <span className="text-[10px] font-black uppercase text-slate-400 block">
                Cultos Analisados (60d)
              </span>
              <strong className="text-2xl font-black text-slate-800 dark:text-white mt-1 block">
                {resumoTermometro.sessoes60d}
              </strong>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <ShieldCheck size={12} className="text-emerald-500" />
                Dados restritos à liderança
              </span>
            </Card>
          </div>

          {sessoes.length < 2 && (
            <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200">
              <strong>Termômetro em calibração:</strong> os alertas de ausência automática (2 ou 3 faltas seguidas) passam a disparar assim que houver pelo menos <strong>2 sessões de culto</strong> registradas no sistema.
            </div>
          )}

          {/* Lista de Acompanhamento */}
          <Card className="p-0 overflow-hidden bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#24334f] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['alertas', `Em Alerta (${resumoTermometro.vermelhos + resumoTermometro.amarelos})`],
                  ['vermelho', `Prioridade Alta (${resumoTermometro.vermelhos})`],
                  ['todos', `Todos (${termometro.length})`]
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFiltroNivelCuidado(id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                      filtroNivelCuidado === id
                        ? 'bg-[#1e3a8a] text-white'
                        : 'bg-slate-100 dark:bg-[#131d31] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative sm:w-64">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={buscaCuidado}
                  onChange={(e) => setBuscaCuidado(e.target.value)}
                  placeholder="Filtrar membro..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-bold"
                />
              </div>
            </div>

            {termometroFiltrado.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Nenhum membro encontrado neste filtro.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#24334f]">
                {termometroFiltrado.map((item) => {
                  const p = item.pessoa;
                  const celulaNome = p.celula_id ? celulaNomePorId.get(String(p.celula_id)) : '';
                  const telDigitos = String(p.telefone || '').replace(/\D/g, '');
                  const zapLink = telDigitos
                    ? `https://wa.me/${telDigitos.startsWith('55') ? telDigitos : `55${telDigitos}`}?text=${encodeURIComponent(
                        `Shalom, ${p.nome?.split(' ')[0] || ''}! Sentimos sua falta nos últimos cultos e queremos saber como você está. Estamos orando por você!`
                      )}`
                    : '';

                  return (
                    <div
                      key={p.id}
                      className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#1c2b4a]/40"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <Avatar pessoa={p} tamanho="w-10 h-10" />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onVerMembro && onVerMembro(p.id)}
                              className="text-sm font-extrabold text-slate-900 dark:text-white hover:underline cursor-pointer text-left"
                            >
                              {p.nome}
                            </button>
                            {item.nivel === 'vermelho' && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-black uppercase">
                                {item.faltasSeguidas} cultos ausente
                              </span>
                            )}
                            {item.nivel === 'amarelo' && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase">
                                2 cultos ausente
                              </span>
                            )}
                            {item.nivel === 'celula_ativa' && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase">
                                Ativo na Célula
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {celulaNome && <span>Célula: <strong>{celulaNome}</strong></span>}
                            <span>
                              Último culto: <strong>{item.ultimaDataCulto ? formatarDataCultoBR(item.ultimaDataCulto) : 'Sem registro (60d)'}</strong>
                            </span>
                            {item.ultimaDataCelula && (
                              <span>
                                Última célula: <strong>{formatarDataCultoBR(item.ultimaDataCelula)}</strong>
                              </span>
                            )}
                          </div>

                          {item.ultimoCuidado && (
                            <div className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#131d31] text-slate-700 dark:text-slate-200 inline-flex flex-wrap items-center gap-1.5">
                              <strong>{STATUS_CUIDADO_LABELS[item.ultimoCuidado.status] || item.ultimoCuidado.status}</strong>
                              <span>· {MOTIVO_LABELS[item.ultimoCuidado.motivo_suspeito] || item.ultimoCuidado.motivo_suspeito}</span>
                              {item.ultimoCuidado.observacao && <span>— "{item.ultimoCuidado.observacao}"</span>}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {zapLink && (
                          <a
                            href={zapLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5"
                          >
                            <MessageCircle size={13} />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setAlvoCuidadoModal(item)}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                        >
                          <HeartHandshake size={13} />
                          <span>Registrar Cuidado</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      ) : (
        /* Aba 3: Histórico de Cultos */
        <Card className="p-0 overflow-hidden bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
          <CardHeader
            titulo={`Histórico de Cultos (Últimos 60 dias · ${sessoes.length})`}
            subtitulo="Clique em um culto para abrir ou conferir a lista de presença."
          />
          {sessoes.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">Nenhum culto registrado nos últimos 60 dias.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#24334f]">
              {sessoes.map((s) => {
                const lista = presencas.filter((p) => String(p.culto_sessao_id) === String(s.id));
                const auto = lista.filter((p) => p.origem === 'auto_checkin').length;
                const qr = lista.filter((p) => p.origem === 'qr_carteirinha').length;
                const rec = lista.filter((p) => p.origem === 'recepcao' || p.origem === 'familia').length;
                return (
                  <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="text-sm font-extrabold text-slate-900 dark:text-white">{s.titulo}</strong>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${s.checkin_aberto ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                          {s.checkin_aberto ? 'Aberto' : 'Encerrado'}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-1">
                        <Calendar size={12} /> {formatarDataCultoBR(s.data_culto)}
                        {s.horario && <><Clock size={12} /> {s.horario}</>}
                        <span>· Código: <strong className="font-mono">{s.codigo_checkin}</strong></span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#131d31] text-xs font-extrabold text-slate-800 dark:text-white">
                        {lista.length} presentes (Auto: {auto} · QR: {qr} · Rec: {rec})
                      </span>
                      <button
                        type="button"
                        onClick={() => { setSessaoSelecionadaId(String(s.id)); setAbaAtiva('recepcao'); }}
                        className="px-3 py-1.5 rounded-xl bg-[#1e3a8a] text-white text-xs font-bold cursor-pointer"
                      >
                        Abrir Check-in
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Modais */}
      <ModalAbrirSessaoCulto
        aberto={modalAbrirCulto}
        salvando={salvando}
        onFechar={() => setModalAbrirCulto(false)}
        onSalvar={handleAbrirNovaSessao}
      />

      <ModalQrCodeTelao
        sessao={modalTelao ? sessaoAtual : null}
        onFechar={() => setModalTelao(false)}
      />

      <ModalRegistrarCuidado
        alvo={alvoCuidadoModal}
        salvando={salvando}
        onFechar={() => setAlvoCuidadoModal(null)}
        onSalvar={handleSalvarCuidadoPastoral}
      />

      {modalVisitante && (
        <div className="fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-[#111a30] w-full max-w-2xl max-h-[92dvh] sm:rounded-2xl rounded-t-2xl overflow-y-auto p-4 relative shadow-2xl">
            <button
              type="button"
              onClick={() => setModalVisitante(false)}
              className="absolute right-4 top-4 z-10 w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
            <FormularioVisitante onVoltar={() => setModalVisitante(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
