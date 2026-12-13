import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { PageHeader, Card, CardHeader } from '../ui';
import ModalLancarReuniao from '../ModalLancarReuniao';
import ModalLeitorEstudo from './ModalLeitorEstudo';
import EditorEstudoRico from './EditorEstudoRico';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Lock,
  Plus,
  ScrollText,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
  AlertTriangle,
  Archive
} from 'lucide-react';
import {
  LIMITE_ESTUDOS_VISIVEIS,
  carregarEstudosELiberacoes,
  classificarEstudosParaLider,
  enviarArquivoEstudoCelula,
  formatarDataBR,
  formatarNumeroEstudo,
  htmlParaTextoPuro,
  htmlParaTextoWhatsApp,
  invalidarCacheEstudos,
  obterCacheEstudos,
  sanitizarHtmlEstudo,
  textoParaHtmlEstudo
} from '../utils/estudosCelulaUtils';

export default function EstudosCelulaView({
  celulas = [],
  pessoas = [],
  membroLogado = null,
  obterDados = null,
  onVoltar = () => {}
}) {
  const permissao = String(membroLogado?.permissao || '').toLowerCase().trim();
  const podeGerenciar = ['admin', 'pastor', 'secretaria', 'secretario'].includes(permissao);

  const celulasDoUsuario = useMemo(() => {
    if (!membroLogado?.id) return [];
    return celulas.filter(
      (c) =>
        String(c.lider_id || '') === String(membroLogado.id) ||
        String(c.co_lider_id || '') === String(membroLogado.id) ||
        String(c.id) === String(membroLogado.celula_id || '')
    );
  }, [celulas, membroLogado]);

  const celulasBaseLider = useMemo(() => {
    if (celulasDoUsuario.length > 0) return celulasDoUsuario;
    return celulas;
  }, [celulasDoUsuario, celulas]);

  const idsFiltro = useMemo(
    () => (podeGerenciar ? null : celulasBaseLider.map((c) => String(c.id)).sort()),
    [podeGerenciar, celulasBaseLider]
  );
  const idsFiltroKey = useMemo(
    () => (idsFiltro === null ? 'all' : idsFiltro.join(',')),
    [idsFiltro]
  );

  const cacheInicial = obterCacheEstudos(idsFiltro);

  const [carregando, setCarregando] = useState(!cacheInicial);
  const [tabelaDisponivel, setTabelaDisponivel] = useState(cacheInicial ? cacheInicial.tabelaDisponivel : true);
  const [estudos, setEstudos] = useState(() => cacheInicial?.estudos || []);
  const [liberacoes, setLiberacoes] = useState(() => cacheInicial?.liberacoes || []);

  // Alterna visualização para o Pastor testar a visão do líder
  const [simularVisaoLider, setSimularVisaoLider] = useState(false);

  const [celulaSelecionadaId, setCelulaSelecionadaId] = useState('');

  useEffect(() => {
    if (!celulaSelecionadaId && celulasBaseLider.length > 0) {
      setCelulaSelecionadaId(String(celulasBaseLider[0].id));
    }
  }, [celulaSelecionadaId, celulasBaseLider]);

  // Modais
  const [modalFormAberto, setModalFormAberto] = useState(false);
  const [estudoEditando, setEstudoEditando] = useState(null);
  const [estudoLendo, setEstudoLendo] = useState(null);
  const [estudoLiberacoesModal, setEstudoLiberacoesModal] = useState(null);
  const [modalReuniaoAberto, setModalReuniaoAberto] = useState(false);
  const [copiadoId, setCopiadoId] = useState(null);

  // Form state (Pastor)
  const [numeroSeq, setNumeroSeq] = useState(1);
  const [dataPostagem, setDataPostagem] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [titulo, setTitulo] = useState('');
  const [referenciaBiblica, setReferenciaBiblica] = useState('');
  const [resumo, setResumo] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [arquivoUrl, setArquivoUrl] = useState('');
  const [arquivoNome, setArquivoNome] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [subindoArquivo, setSubindoArquivo] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const carregarTudo = useCallback(async ({ forcar = false, silencioso = false } = {}) => {
    const idsAlvo = idsFiltroKey === 'all' ? null : idsFiltroKey.split(',').filter(Boolean);
    const cacheAtual = !forcar ? obterCacheEstudos(idsAlvo) : null;

    if (cacheAtual) {
      setEstudos(cacheAtual.estudos || []);
      setLiberacoes(cacheAtual.liberacoes || []);
      setTabelaDisponivel(cacheAtual.tabelaDisponivel);
      setCarregando(false);
    } else if (!silencioso) {
      setCarregando(true);
    }

    const res = await carregarEstudosELiberacoes(idsAlvo, { forcar });
    setEstudos(res.estudos || []);
    setLiberacoes(res.liberacoes || []);
    setTabelaDisponivel(res.tabelaDisponivel);
    setCarregando(false);
  }, [idsFiltroKey]);

  useEffect(() => {
    carregarTudo();
  }, [carregarTudo]);

  const proximoSequencial = useMemo(() => {
    if (!estudos.length) return 1;
    const max = Math.max(...estudos.map((e) => Number(e.numero_sequencial) || 0));
    return max + 1;
  }, [estudos]);

  const abrirModalNovoEstudo = () => {
    setEstudoEditando(null);
    setNumeroSeq(proximoSequencial);
    setDataPostagem(new Date().toLocaleDateString('en-CA'));
    setTitulo('');
    setReferenciaBiblica('');
    setResumo('');
    setConteudo('');
    setArquivoUrl('');
    setArquivoNome('');
    setAtivo(true);
    setModalFormAberto(true);
  };

  const abrirModalEditarEstudo = (estudo) => {
    setEstudoEditando(estudo);
    setNumeroSeq(Number(estudo.numero_sequencial) || 1);
    setDataPostagem(estudo.data_postagem ? String(estudo.data_postagem).split('T')[0] : new Date().toLocaleDateString('en-CA'));
    setTitulo(estudo.titulo || '');
    setReferenciaBiblica(estudo.referencia_biblica || '');
    setResumo(estudo.resumo || '');
    setConteudo(textoParaHtmlEstudo(estudo.conteudo || ''));
    setArquivoUrl(estudo.arquivo_url || '');
    setArquivoNome(estudo.arquivo_nome || '');
    setAtivo(estudo.ativo !== false);
    setModalFormAberto(true);
  };

  const handleUploadArquivo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSubindoArquivo(true);
    try {
      const uploaded = await enviarArquivoEstudoCelula(file);
      if (uploaded) {
        setArquivoUrl(uploaded.url);
        setArquivoNome(uploaded.nome);
      }
    } catch (err) {
      window.alert('Erro ao enviar arquivo: ' + (err?.message || err));
    } finally {
      setSubindoArquivo(false);
    }
  };

  const handleSalvarEstudo = async (e) => {
    e.preventDefault();
    if (!titulo.trim()) {
      window.alert('Informe o título do estudo.');
      return;
    }
    const conteudoTextoPuro = htmlParaTextoPuro(conteudo);
    if (!conteudoTextoPuro && !arquivoUrl) {
      window.alert('Escreva o conteúdo do estudo ou anexe um arquivo PDF/imagem.');
      return;
    }

    setSalvando(true);
    try {
      const conteudoFinal = conteudoTextoPuro ? sanitizarHtmlEstudo(conteudo) : null;
      const payload = {
        numero_sequencial: Math.max(1, Number(numeroSeq) || proximoSequencial),
        titulo: titulo.trim(),
        referencia_biblica: referenciaBiblica.trim() || null,
        resumo: resumo.trim() || null,
        conteudo: conteudoFinal,
        arquivo_url: arquivoUrl || null,
        arquivo_nome: arquivoNome || null,
        data_postagem: dataPostagem || new Date().toLocaleDateString('en-CA'),
        autor_id: membroLogado?.id ? String(membroLogado.id) : null,
        autor_nome: membroLogado?.nome || 'Pastor Local',
        ativo,
        updated_at: new Date().toISOString()
      };

      if (estudoEditando) {
        const { error } = await supabase
          .from('estudos_celula')
          .update(payload)
          .eq('id', estudoEditando.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('estudos_celula').insert([payload]);
        if (error) throw error;
      }

      setModalFormAberto(false);
      invalidarCacheEstudos();
      await carregarTudo({ forcar: true, silencioso: true });
    } catch (err) {
      window.alert('Erro ao salvar estudo: ' + (err?.message || err));
    } finally {
      setSalvando(false);
    }
  };

  const handleExcluirEstudo = async (estudo) => {
    const ok = window.confirmModal
      ? await window.confirmModal(
          'Excluir Estudo',
          `Tem certeza que deseja excluir o Estudo ${formatarNumeroEstudo(estudo.numero_sequencial)} — "${estudo.titulo}"?`
        )
      : window.confirm(`Excluir o estudo "${estudo.titulo}"?`);
    if (!ok) return;

    try {
      const { error } = await supabase.from('estudos_celula').delete().eq('id', estudo.id);
      if (error) throw error;
      invalidarCacheEstudos();
      await carregarTudo({ forcar: true, silencioso: true });
    } catch (err) {
      window.alert('Erro ao excluir estudo: ' + (err?.message || err));
    }
  };

  const copiarEstudo = (estudo) => {
    const num = formatarNumeroEstudo(estudo.numero_sequencial);
    const data = formatarDataBR(estudo.data_postagem);
    const textoLimpo = htmlParaTextoWhatsApp(estudo.conteudo || '');
    const resumoLimpo = htmlParaTextoWhatsApp(estudo.resumo || '');
    const partes = [
      `*ESTUDO DE CÉLULA ${num} — ${estudo.titulo}*`,
      estudo.referencia_biblica ? `Base Bíblica: ${estudo.referencia_biblica}` : '',
      `Postado em: ${data}`,
      resumoLimpo ? `\n${resumoLimpo}` : '',
      textoLimpo ? `\n${textoLimpo}` : '',
      estudo.arquivo_url ? `\nAnexo: ${estudo.arquivo_url}` : ''
    ].filter(Boolean);

    navigator.clipboard?.writeText(partes.join('\n')).then(() => {
      setCopiadoId(estudo.id);
      setTimeout(() => setCopiadoId(null), 2500);
    }).catch(() => {});
  };

  // Visão do Líder (aplicada quando não é pastor/admin OU quando pastor ativa simulação)
  const emModoLider = !podeGerenciar || simularVisaoLider;

  const visaoLider = useMemo(() => {
    const celulaAlvo = celulaSelecionadaId ? [celulaSelecionadaId] : [];
    return classificarEstudosParaLider(estudos, liberacoes, celulaAlvo);
  }, [estudos, liberacoes, celulaSelecionadaId]);

  const estudosAtivosOrdenados = useMemo(
    () =>
      estudos
        .filter((e) => e.ativo !== false)
        .sort((a, b) => (Number(b.numero_sequencial) || 0) - (Number(a.numero_sequencial) || 0)),
    [estudos]
  );

  const idsTop3Ativos = useMemo(
    () => new Set(estudosAtivosOrdenados.slice(0, LIMITE_ESTUDOS_VISIVEIS).map((e) => String(e.id))),
    [estudosAtivosOrdenados]
  );

  const celulaAtivaObj = useMemo(
    () => celulas.find((c) => String(c.id) === String(celulaSelecionadaId)) || celulasBaseLider[0] || null,
    [celulas, celulaSelecionadaId, celulasBaseLider]
  );

  return (
    <div className="space-y-5">
      {/* Cabeçalho Desktop */}
      <div className="hidden md:block">
        <PageHeader
          titulo="Estudos de Célula"
          breadcrumb={['Células', 'Estudos']}
          onNavigate={onVoltar}
          subtitulo={
            podeGerenciar
              ? 'Publique o estudo semanal e acompanhe a liberação automática mediante entrega dos relatórios.'
              : 'Os últimos 3 estudos liberados ao enviar o relatório semanal da sua célula.'
          }
        >
          <div className="flex items-center gap-2">
            {podeGerenciar && (
              <>
                <button
                  type="button"
                  onClick={() => setSimularVisaoLider((v) => !v)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    simularVisaoLider
                      ? 'bg-amber-500 text-white border-amber-400 shadow-sm'
                      : 'bg-white dark:bg-[#17223b] border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c2b4a]'
                  }`}
                >
                  <Eye size={14} />
                  <span>{simularVisaoLider ? 'Voltar p/ Visão do Pastor' : 'Simular Visão do Líder'}</span>
                </button>
                <button
                  type="button"
                  onClick={abrirModalNovoEstudo}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  <Plus size={15} strokeWidth={2.5} />
                  <span>Novo Estudo da Semana</span>
                </button>
              </>
            )}
            {emModoLider && celulasBaseLider.length > 0 && (
              <button
                type="button"
                onClick={() => setModalReuniaoAberto(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-blue-600/20 cursor-pointer"
              >
                <Plus size={15} strokeWidth={2.5} />
                <span>Lançar Relatório</span>
              </button>
            )}
          </div>
        </PageHeader>
      </div>

      {/* Barra de Ações Mobile */}
      <div className="flex md:hidden flex-wrap items-center justify-between gap-2 px-1">
        {podeGerenciar && (
          <>
            <button
              type="button"
              onClick={abrirModalNovoEstudo}
              className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
            >
              <Plus size={15} />
              <span>Novo Estudo #{String(proximoSequencial).padStart(2, '0')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSimularVisaoLider((v) => !v)}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                simularVisaoLider
                  ? 'bg-amber-500 text-white border-amber-400'
                  : 'bg-white dark:bg-[#17223b] border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200'
              }`}
            >
              <Eye size={14} />
              <span>{simularVisaoLider ? 'Visão Pastor' : 'Visão Líder'}</span>
            </button>
          </>
        )}
      </div>

      {/* Aviso caso SQL ainda não tenha sido rodado */}
      {!tabelaDisponivel && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <strong className="block font-extrabold">Tabela de estudos ainda não configurada no banco</strong>
            <span className="opacity-90">
              Execute o arquivo <code>supabase_estudos_celula.sql</code> no SQL Editor do Supabase para ativar o cadastro e a liberação de estudos.
            </span>
          </div>
        </div>
      )}

      {/* Seletor de célula (quando há mais de uma célula no modo líder) */}
      {emModoLider && celulasBaseLider.length > 1 && (
        <div className="p-3 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            Visualizando estudos da célula:
          </span>
          <select
            value={celulaSelecionadaId}
            onChange={(e) => setCelulaSelecionadaId(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#0d162a] text-xs font-extrabold text-slate-800 dark:text-slate-100"
          >
            {celulasBaseLider.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
      )}

      {carregando ? (
        <div className="p-10 text-center text-xs text-slate-400 animate-pulse">
          Carregando estudos de célula...
        </div>
      ) : emModoLider ? (
        /* ═══════════════════════════════════════════════════════════════
           VISÃO DO LÍDER DE CÉLULA (BLOQUEIO SEMANAL + ÚLTIMOS 3 LIBERADOS)
           ═══════════════════════════════════════════════════════════════ */
        <div className="space-y-5">
          {/* Card do Novo Estudo da Semana BLOQUEADO */}
          {visaoLider.maisRecenteBloqueado && (
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#1e3a8a] text-white p-5 sm:p-6 shadow-xl border border-amber-400/30">
              <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-amber-400/15 blur-2xl pointer-events-none" />
              <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-amber-400/15 border border-amber-300/30 flex items-center justify-center shrink-0 text-amber-300 shadow-inner">
                    <Lock size={26} />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                        Estudo {formatarNumeroEstudo(visaoLider.maisRecenteBloqueado.numero_sequencial)} · Bloqueado
                      </span>
                      <span className="text-[11px] font-semibold text-blue-200 flex items-center gap-1">
                        <Calendar size={12} />
                        Postado em {formatarDataBR(visaoLider.maisRecenteBloqueado.data_postagem)}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black tracking-tight">
                      Novo Estudo da Semana Disponível para Liberação
                    </h3>
                    <p className="text-xs text-blue-100/85 leading-relaxed max-w-xl">
                      Para acessar o conteúdo completo do estudo semanal da célula{' '}
                      <strong>{celulaAtivaObj?.nome || ''}</strong>, salve o relatório da reunião desta semana. Assim que o relatório for salvo, o estudo será liberado automaticamente!
                    </p>
                  </div>
                </div>

                {celulasBaseLider.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setModalReuniaoAberto(true)}
                    className="px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 text-xs font-black uppercase tracking-wider shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 shrink-0 cursor-pointer active:scale-95 transition"
                  >
                    <Unlock size={15} strokeWidth={2.5} />
                    <span>Lançar Relatório p/ Liberar</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Lista dos Últimos 3 Estudos Liberados */}
          <Card className="p-0 overflow-hidden bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
            <CardHeader
              titulo={`Estudos Disponíveis (${visaoLider.estudosDisponiveis.length}/${LIMITE_ESTUDOS_VISIVEIS})`}
              subtitulo="Apenas os últimos 3 estudos liberados permanecem disponíveis para consulta."
            />

            {visaoLider.estudosDisponiveis.length === 0 ? (
              <div className="p-8 sm:p-10 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-[#1c2b4a] text-slate-400 flex items-center justify-center">
                  <BookOpen size={24} />
                </div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {visaoLider.totalAtivos === 0
                    ? 'Nenhum estudo cadastrado pelo Pastor ainda.'
                    : 'Você ainda não liberou nenhum estudo para esta célula.'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {visaoLider.totalAtivos === 0
                    ? 'Assim que o Pastor local publicar o estudo semanal, ele aparecerá aqui.'
                    : 'Lance e salve o relatório da reunião da sua célula para desbloquear o estudo desta semana.'}
                </p>
              </div>
            ) : (
              <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                {visaoLider.estudosDisponiveis.map((estudo, idx) => (
                  <div
                    key={estudo.id}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                      idx === 0
                        ? 'bg-gradient-to-br from-emerald-50/70 to-teal-50/40 dark:from-emerald-950/25 dark:to-[#131d31] border-emerald-200 dark:border-emerald-700/50 shadow-sm'
                        : 'bg-slate-50/70 dark:bg-[#131d31] border-slate-200/80 dark:border-[#24334f]'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white text-[11px] font-black tracking-wider">
                          {formatarNumeroEstudo(estudo.numero_sequencial)}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <Calendar size={12} />
                          {formatarDataBR(estudo.data_postagem)}
                        </span>
                      </div>

                      {idx === 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          <Sparkles size={11} /> Mais Recente Liberado
                        </span>
                      )}

                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                        {estudo.titulo}
                      </h4>

                      {estudo.referencia_biblica && (
                        <p className="text-[11px] font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1">
                          <ScrollText size={12} className="shrink-0" />
                          <span className="truncate">{estudo.referencia_biblica}</span>
                        </p>
                      )}

                      {estudo.resumo && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3 leading-relaxed">
                          {estudo.resumo}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-[#24334f]">
                      <button
                        type="button"
                        onClick={() => setEstudoLendo(estudo)}
                        className="flex-1 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <BookOpen size={13} />
                        <span>Ler Estudo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => copiarEstudo(estudo)}
                        className="p-2 rounded-xl bg-white dark:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                        title="Copiar estudo para WhatsApp"
                      >
                        {copiadoId === estudo.id ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                      </button>

                      {estudo.arquivo_url && (
                        <a
                          href={estudo.arquivo_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-xl bg-white dark:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] text-blue-600 dark:text-blue-300 hover:bg-slate-100"
                          title="Baixar anexo"
                        >
                          <Download size={14} />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {visaoLider.estudosExpiradosCount > 0 && (
              <div className="px-5 py-3 bg-slate-50 dark:bg-[#131d31] border-t border-slate-100 dark:border-[#24334f] text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <Archive size={13} />
                <span>
                  {visaoLider.estudosExpiradosCount} {visaoLider.estudosExpiradosCount === 1 ? 'estudo mais antigo foi arquivado' : 'estudos mais antigos foram arquivados'} automaticamente (regra dos últimos {LIMITE_ESTUDOS_VISIVEIS} estudos).
                </span>
              </div>
            )}
          </Card>
        </div>
      ) : (
        /* ═══════════════════════════════════════════════════════════════
           VISÃO DO PASTOR / ADMIN (GERENCIAMENTO COMPLETO + STATUS POR CÉLULA)
           ═══════════════════════════════════════════════════════════════ */
        <div className="space-y-5">
          {/* Resumo Rápido */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <Card className="p-4 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                Total de Estudos
              </span>
              <strong className="text-2xl font-black text-slate-800 dark:text-white mt-1 block">
                {estudos.length}
              </strong>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Próximo número: {formatarNumeroEstudo(proximoSequencial)}
              </span>
            </Card>

            <Card className="p-4 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
                Último Estudo da Semana
              </span>
              <strong className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-white mt-1 block truncate">
                {estudosAtivosOrdenados[0]
                  ? `${formatarNumeroEstudo(estudosAtivosOrdenados[0].numero_sequencial)} · ${estudosAtivosOrdenados[0].titulo}`
                  : 'Nenhum ativo'}
              </strong>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {estudosAtivosOrdenados[0] ? `Postado em ${formatarDataBR(estudosAtivosOrdenados[0].data_postagem)}` : 'Cadastre o 1º estudo'}
              </span>
            </Card>

            <Card className="col-span-2 lg:col-span-1 p-4 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
              <span className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 block">
                Células que Liberaram o Atual
              </span>
              {(() => {
                const atual = estudosAtivosOrdenados[0];
                const qtdLib = atual
                  ? new Set(liberacoes.filter((l) => String(l.estudo_id) === String(atual.id)).map((l) => String(l.celula_id))).size
                  : 0;
                return (
                  <>
                    <strong className="text-2xl font-black text-blue-700 dark:text-blue-300 mt-1 block">
                      {qtdLib} / {celulas.length}
                    </strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Liberam ao salvar o relatório semanal
                    </span>
                  </>
                );
              })()}
            </Card>
          </div>

          {/* Lista de Estudos Cadastrados */}
          <Card className="p-0 overflow-hidden bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
            <CardHeader
              titulo={`Estudos Publicados (${estudos.length})`}
              subtitulo="Os líderes têm acesso apenas aos últimos 3 estudos liberados através dos relatórios."
            />

            {estudos.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <BookOpen size={24} />
                </div>
                <p className="text-sm font-bold text-slate-800 dark:text-white">
                  Nenhum estudo publicado ainda
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Clique em <strong>Novo Estudo da Semana</strong> para publicar o Estudo #01. Ele ficará bloqueado até cada líder salvar o relatório semanal da sua célula.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#24334f]">
                {estudos.map((estudo) => {
                  const emExibicao = estudo.ativo !== false && idsTop3Ativos.has(String(estudo.id));
                  const libsDeste = liberacoes.filter((l) => String(l.estudo_id) === String(estudo.id));
                  const celulasLiberadasCount = new Set(libsDeste.map((l) => String(l.celula_id))).size;

                  return (
                    <div
                      key={estudo.id}
                      className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-[#1c2b4a]/40 transition"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-[#1e3a8a] text-white text-xs font-black tracking-wider">
                            {formatarNumeroEstudo(estudo.numero_sequencial)}
                          </span>
                          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Calendar size={12} />
                            {formatarDataBR(estudo.data_postagem)}
                          </span>
                          {estudo.ativo === false ? (
                            <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-black uppercase">
                              Oculto
                            </span>
                          ) : emExibicao ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase">
                              Em Exibição (Últimos 3)
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase">
                              Arquivado p/ Líderes (&gt;3)
                            </span>
                          )}
                        </div>

                        <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                          {estudo.titulo}
                        </h4>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          {estudo.referencia_biblica && (
                            <span className="font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-1">
                              <ScrollText size={12} />
                              {estudo.referencia_biblica}
                            </span>
                          )}
                          {estudo.arquivo_url && (
                            <span className="flex items-center gap-1 text-indigo-600 dark:text-indigo-300 font-semibold">
                              <FileText size={12} />
                              {estudo.arquivo_nome || 'Anexo'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEstudoLiberacoesModal(estudo)}
                          className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/40 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Users size={13} />
                          <span>Células: {celulasLiberadasCount}/{celulas.length}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEstudoLendo(estudo)}
                          className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#131d31] hover:bg-slate-100 dark:hover:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                        >
                          <BookOpen size={13} />
                          <span>Ler</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => abrirModalEditarEstudo(estudo)}
                          className="p-2 rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                          title="Editar estudo"
                        >
                          <Edit3 size={15} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleExcluirEstudo(estudo)}
                          className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="Excluir estudo"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── MODAL CADASTRAR / EDITAR ESTUDO (PASTOR) ── */}
      {modalFormAberto && (
        <div className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-[#111a30] border border-slate-200 dark:border-[#2b3954] w-full max-w-2xl max-h-[94dvh] sm:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden text-slate-800 dark:text-slate-100">
            <div className="px-5 py-4 bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-emerald-800 text-white flex items-center justify-between shrink-0">
              <div>
                <span className="block text-[9px] font-black uppercase tracking-widest text-emerald-200">
                  Estudo Semanal de Célula
                </span>
                <h3 className="text-base font-extrabold">
                  {estudoEditando ? `Editar Estudo ${formatarNumeroEstudo(estudoEditando.numero_sequencial)}` : 'Publicar Novo Estudo'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalFormAberto(false)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSalvarEstudo} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Nº Sequencial
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={numeroSeq}
                      onChange={(e) => setNumeroSeq(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-extrabold text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Data de Postagem
                    </label>
                    <input
                      type="date"
                      required
                      value={dataPostagem}
                      onChange={(e) => setDataPostagem(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 dark:[color-scheme:dark]"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex items-end">
                    <label className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] flex items-center justify-between cursor-pointer">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Estudo Ativo</span>
                      <input
                        type="checkbox"
                        checked={ativo}
                        onChange={(e) => setAtivo(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Título do Estudo
                  </label>
                  <input
                    type="text"
                    required
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    placeholder="Ex: Permanecendo na Videira Verdadeira"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Referência Bíblica (opcional)
                  </label>
                  <input
                    type="text"
                    value={referenciaBiblica}
                    onChange={(e) => setReferenciaBiblica(e.target.value)}
                    placeholder="Ex: João 15.1-8"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Resumo / Quebra-gelo (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={resumo}
                    onChange={(e) => setResumo(e.target.value)}
                    placeholder="Breve introdução ou objetivo da ministração..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs text-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Conteúdo Completo do Estudo (Negrito, Itálico e Alinhamento de Parágrafo)
                  </label>
                  <EditorEstudoRico
                    value={conteudo}
                    onChange={setConteudo}
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#17223b] border border-dashed border-slate-300 dark:border-[#2b3954] flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs min-w-0">
                    <span className="font-bold text-slate-700 dark:text-slate-200 block">
                      Anexo em PDF ou Imagem (opcional)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate block">
                      {arquivoNome ? `Anexado: ${arquivoNome}` : 'Nenhum arquivo anexado'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {arquivoUrl && (
                      <button
                        type="button"
                        onClick={() => { setArquivoUrl(''); setArquivoNome(''); }}
                        className="px-2.5 py-1.5 rounded-lg text-rose-500 text-xs font-bold hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                    <label className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer">
                      <Upload size={13} />
                      <span>{subindoArquivo ? 'Enviando...' : 'Escolher Arquivo'}</span>
                      <input
                        type="file"
                        accept=".pdf,image/*"
                        onChange={handleUploadArquivo}
                        disabled={subindoArquivo}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0d162a] border-t border-slate-200 dark:border-[#24334f] flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalFormAberto(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando || subindoArquivo}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black uppercase tracking-wider shadow-md cursor-pointer disabled:opacity-50"
                >
                  {salvando ? 'Publicando...' : estudoEditando ? 'Salvar Alterações' : 'Publicar Estudo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL LEITOR COMPLETO DO ESTUDO (TELA CHEIA NO MOBILE + ZOOM REFLOW + ALINHAMENTO) ── */}
      {estudoLendo && (
        <ModalLeitorEstudo
          estudo={estudoLendo}
          onFechar={() => setEstudoLendo(null)}
        />
      )}

      {/* ── MODAL STATUS DE LIBERAÇÕES POR CÉLULA (PASTOR) ── */}
      {estudoLiberacoesModal && (
        <div className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-[#111a30] border border-slate-200 dark:border-[#2b3954] w-full max-w-lg max-h-[85dvh] sm:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden text-slate-800 dark:text-slate-100">
            <div className="px-5 py-4 bg-gradient-to-r from-[#172554] to-[#1e3a8a] text-white flex items-center justify-between shrink-0">
              <div>
                <span className="text-[9px] font-black uppercase tracking-widest text-blue-200 block">
                  Acompanhamento de Relatórios
                </span>
                <h3 className="text-sm font-extrabold">
                  Estudo {formatarNumeroEstudo(estudoLiberacoesModal.numero_sequencial)} · {estudoLiberacoesModal.titulo}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEstudoLiberacoesModal(null)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {celulas.map((cel) => {
                const registro = liberacoes.find(
                  (l) => String(l.estudo_id) === String(estudoLiberacoesModal.id) && String(l.celula_id) === String(cel.id)
                );
                return (
                  <div
                    key={cel.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      registro
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/50'
                        : 'bg-slate-50 dark:bg-[#17223b] border-slate-200 dark:border-[#2b3954]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-extrabold text-slate-800 dark:text-white truncate">
                        {cel.nome}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {registro
                          ? `Liberado em ${new Date(registro.liberado_em).toLocaleDateString('pt-BR')}`
                          : 'Aguardando relatório semanal'}
                      </span>
                    </div>
                    {registro ? (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-black uppercase flex items-center gap-1 shrink-0">
                        <CheckCircle2 size={12} /> Liberado
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase flex items-center gap-1 shrink-0">
                        <Lock size={12} /> Pendente
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-[#0d162a] border-t border-slate-200 dark:border-[#24334f] flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setEstudoLiberacoesModal(null)}
                className="px-4 py-2 rounded-xl bg-[#1e3a8a] text-white text-xs font-extrabold cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL LANÇAR RELATÓRIO PARA DESBLOQUEAR ── */}
      {modalReuniaoAberto && (
        <ModalLancarReuniao
          celulas={celulasBaseLider}
          pessoas={pessoas}
          celulaInicial={celulaSelecionadaId || celulasBaseLider[0]?.id || ''}
          membroLogado={membroLogado}
          onFechar={() => setModalReuniaoAberto(false)}
          onSalvo={async () => {
            invalidarCacheEstudos();
            if (obterDados) await obterDados();
            await carregarTudo({ forcar: true, silencioso: true });
            setModalReuniaoAberto(false);
          }}
        />
      )}
    </div>
  );
}
