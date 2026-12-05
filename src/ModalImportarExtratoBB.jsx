import { useState, useEffect, useMemo } from 'react';
import { supabase } from './supabaseClient';
import { registrarLogFinanceiro } from './financeiroUtils';
import {
  parsearExtratoAutomatico,
  vincularPessoaBB,
  sugerirCategoriaBB,
  detectarDuplicidadeBB,
  normalizarStr
} from './utils/extratoBBUtils';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  UserCheck,
  Search,
  ShieldAlert,
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardPaste,
  Check,
  Filter
} from 'lucide-react';

function formatarBRL(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarDataBR(iso = '') {
  if (!iso || iso.length < 10) return '-';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

function deslocarDiasISO(iso, deltaDias) {
  const dt = new Date(`${iso.slice(0, 10)}T00:00:00`);
  dt.setDate(dt.getDate() + deltaDias);
  return dt.toISOString().slice(0, 10);
}

export default function ModalImportarExtratoBB({
  aberto,
  onFechar,
  contas = [],
  categorias = [],
  usuarioLogado,
  onImportado
}) {
  const [etapa, setEtapa] = useState('upload'); // 'upload' | 'revisao'
  const [abaEntrada, setAbaEntrada] = useState('arquivo'); // 'arquivo' | 'colar'
  const [textoColado, setTextoColado] = useState('');
  const [nomeArquivo, setNomeArquivo] = useState('');
  const [formatoDetectado, setFormatoDetectado] = useState('');

  const [contaId, setContaId] = useState('');
  const [usarDataRealPix, setUsarDataRealPix] = useState(true);
  const [pessoasBase, setPessoasBase] = useState([]);
  const [transacoesBanco, setTransacoesBanco] = useState([]);
  const [itens, setItens] = useState([]);

  const [filtroVisao, setFiltroVisao] = useState('todos'); // 'todos' | 'receita' | 'despesa' | 'duplicadas' | 'nao_identificados'
  const [busca, setBusca] = useState('');
  const [processando, setProcessando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  // Pré-seleciona conta do Banco do Brasil quando disponível
  useEffect(() => {
    if (!aberto) return;
    setEtapa('upload');
    setAbaEntrada('arquivo');
    setTextoColado('');
    setNomeArquivo('');
    setItens([]);
    setErro('');
    setFiltroVisao('todos');
    setBusca('');

    const contaBB = contas.find((c) => {
      const n = normalizarStr(c.nome);
      return n.includes('BANCO DO BRASIL') || n === 'BB' || n.includes(' BB');
    });
    setContaId(contaBB?.id || contas[0]?.id || '');
  }, [aberto, contas]);

  const catDizimoId = useMemo(() => {
    const found = categorias.find((c) => c.tipo === 'receita' && normalizarStr(c.nome).includes('DIZIMO'));
    return found?.id || '';
  }, [categorias]);

  const catOfertaId = useMemo(() => {
    const porOfertaGratidao = categorias.find((c) => {
      const n = normalizarStr(c.nome);
      return c.tipo === 'receita' && n.includes('OFERTA') && n.includes('GRATIDAO');
    });
    if (porOfertaGratidao) return porOfertaGratidao.id;
    const porGratidaoSemDiaria = categorias.find((c) => {
      const n = normalizarStr(c.nome);
      return c.tipo === 'receita' && n.includes('GRATIDAO') && !n.includes('DIARIA');
    });
    if (porGratidaoSemDiaria) return porGratidaoSemDiaria.id;
    const found = categorias.find((c) => c.tipo === 'receita' && normalizarStr(c.nome).includes('OFERTA'));
    return found?.id || '';
  }, [categorias]);

  const prepararConciliacao = async (conteudo, nomeArq = '') => {
    setProcessando(true);
    setErro('');
    try {
      const { formato, itens: parseados } = parsearExtratoAutomatico(conteudo, nomeArq);
      if (!parseados || parseados.length === 0) {
        setErro('Nenhuma movimentação válida encontrada. Verifique se o arquivo é um extrato .OFX ou .CSV do Banco do Brasil.');
        return;
      }

      // Descobre o intervalo de datas do extrato com margem de ±7 dias para checagem anti-duplicidade
      const todasDatas = parseados
        .flatMap((it) => [it.dataPostagem, it.dataRealPix].filter(Boolean))
        .sort();
      const dataMin = deslocarDiasISO(todasDatas[0], -7);
      const dataMax = deslocarDiasISO(todasDatas[todasDatas.length - 1], 7);

      const [resPessoas, resTrans] = await Promise.all([
        supabase.from('pessoas').select('id, nome, cpf').order('nome'),
        supabase
          .from('transacoes_financeiras')
          .select('id, tipo, valor, data, descricao, pessoa_id, conta_id, status, anotacoes, pessoas(nome)')
          .gte('data', dataMin)
          .lte('data', dataMax)
      ]);

      const listaPessoas = resPessoas.data || [];
      const listaTrans = resTrans.data || [];
      setPessoasBase(listaPessoas);
      setTransacoesBanco(listaTrans);

      const fitidsVistosNoArquivo = new Set();

      const enriquecidos = parseados.map((raw) => {
        const matchPessoa = vincularPessoaBB(raw.cpfExtraido, raw.nomeExtraido, listaPessoas);
        const pessoaId = matchPessoa?.pessoa?.id || '';
        const pessoaNome = matchPessoa?.pessoa?.nome || '';

        const catSugerida = sugerirCategoriaBB(raw, matchPessoa?.pessoa || null, categorias);

        // Verifica duplicidade no banco + dentro do próprio arquivo
        let dup = detectarDuplicidadeBB(raw, pessoaId, listaTrans);
        if (!dup.duplicada && raw.fitid && fitidsVistosNoArquivo.has(raw.fitid)) {
          dup = { duplicada: true, nivel: 'certeza', motivo: 'Lançamento repetido dentro do mesmo arquivo', existente: null };
        }
        if (raw.fitid) fitidsVistosNoArquivo.add(raw.fitid);

        // Monta descrição limpa
        let descLimpa = raw.memoOriginal;
        if (raw.tipo === 'receita') {
          const catObj = categorias.find((c) => String(c.id) === String(catSugerida));
          const prefixo = catObj?.nome || 'Oferta';
          const nomeRef = pessoaNome || raw.nomeExtraido || 'PIX Recebido';
          descLimpa = `${prefixo} - ${nomeRef}`;
        }

        // Seleciona automaticamente apenas itens válidos, não duplicados e não internos
        const selecionadoInicial = !dup.duplicada && !raw.ehMovimentacaoInterna;

        return {
          ...raw,
          dataEscolhida: usarDataRealPix && raw.dataRealPix ? raw.dataRealPix : raw.dataPostagem,
          pessoa_id: pessoaId,
          matchMetodo: matchPessoa?.metodo || '',
          matchConfianca: matchPessoa?.confianca || '',
          categoria_id: catSugerida,
          descricao: descLimpa,
          viaPix: Boolean(raw.isPix),
          duplicada: dup.duplicada,
          duplicadaMotivo: dup.motivo,
          duplicadaExistente: dup.existente,
          forcarInclusao: false,
          selecionado: selecionadoInicial
        };
      });

      setFormatoDetectado(formato);
      setNomeArquivo(nomeArq || 'Texto colado');
      setItens(enriquecidos);
      setEtapa('revisao');
    } catch (err) {
      setErro(err?.message || 'Erro ao processar o extrato.');
    } finally {
      setProcessando(false);
    }
  };

  const handleUploadArquivo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErro('');
    try {
      const buffer = await file.arrayBuffer();
      // Tenta UTF-8 primeiro; se houver caracteres corrompidos (), lê como ISO-8859-1 (padrão comum do BB)
      let texto = new TextDecoder('utf-8').decode(buffer);
      if (texto.includes('\uFFFD')) {
        texto = new TextDecoder('iso-8859-1').decode(buffer);
      }
      await prepararConciliacao(texto, file.name);
    } catch {
      setErro('Não foi possível ler o arquivo selecionado.');
    }
    e.target.value = '';
  };

  const alternarModoData = (usarPix) => {
    setUsarDataRealPix(usarPix);
    setItens((prev) =>
      prev.map((it) => ({
        ...it,
        dataEscolhida: usarPix && it.dataRealPix ? it.dataRealPix : it.dataPostagem
      }))
    );
  };

  const atualizarItem = (uid, patch) => {
    setItens((prev) =>
      prev.map((it) => {
        if (it.uid !== uid) return it;
        const atualizado = { ...it, ...patch };

        // Se mudou pessoa_id ou dataEscolhida, reavalia anti-duplicidade em tempo real!
        if ('pessoa_id' in patch || 'dataEscolhida' in patch) {
          const itemParaCheck = { ...atualizado, dataPostagem: atualizado.dataEscolhida };
          const dup = detectarDuplicidadeBB(itemParaCheck, atualizado.pessoa_id, transacoesBanco);
          atualizado.duplicada = dup.duplicada;
          atualizado.duplicadaMotivo = dup.motivo;
          atualizado.duplicadaExistente = dup.existente;
          if (dup.duplicada && !atualizado.forcarInclusao) {
            atualizado.selecionado = false;
          }
        }
        return atualizado;
      })
    );
  };

  const aplicarAtalhoReceita = (it, tipoAtalho) => {
    const novaCatId = tipoAtalho === 'dizimo' ? catDizimoId : tipoAtalho === 'oferta' ? catOfertaId : it.categoria_id;
    const catObj = categorias.find((c) => String(c.id) === String(novaCatId));
    const labelPrefix =
      catObj?.nome ||
      (tipoAtalho === 'dizimo' ? 'Dízimo' : tipoAtalho === 'oferta' ? 'Oferta de Gratidão' : 'Receita');
    const pessoaObj = pessoasBase.find((p) => String(p.id) === String(it.pessoa_id));
    const nomeRef = pessoaObj?.nome || it.nomeExtraido || 'PIX Recebido';
    atualizarItem(it.uid, {
      categoria_id: novaCatId || it.categoria_id,
      descricao: `${labelPrefix} - ${nomeRef}`
    });
  };

  const selecionarLote = (modo) => {
    setItens((prev) =>
      prev.map((it) => {
        if (it.duplicada && !it.forcarInclusao) return { ...it, selecionado: false };
        if (modo === 'todos_validos') return { ...it, selecionado: !it.ehMovimentacaoInterna };
        if (modo === 'nenhum') return { ...it, selecionado: false };
        if (modo === 'so_membros') return { ...it, selecionado: it.tipo === 'receita' && Boolean(it.pessoa_id) };
        if (modo === 'sem_despesas') return { ...it, selecionado: it.tipo === 'despesa' ? false : it.selecionado };
        return it;
      })
    );
  };

  const resumo = useMemo(() => {
    const sel = itens.filter((i) => i.selecionado);
    const entradasSel = sel.filter((i) => i.tipo === 'receita').reduce((a, b) => a + b.valor, 0);
    const despesasSel = sel.filter((i) => i.tipo === 'despesa').reduce((a, b) => a + b.valor, 0);
    const duplicadas = itens.filter((i) => i.duplicada).length;
    const identificados = itens.filter((i) => i.pessoa_id).length;
    const naoIdentificados = itens.filter((i) => i.tipo === 'receita' && !i.pessoa_id && !i.ehMovimentacaoInterna).length;
    return {
      total: itens.length,
      selecionados: sel.length,
      entradasSel,
      despesasSel,
      duplicadas,
      identificados,
      naoIdentificados
    };
  }, [itens]);

  const itensFiltrados = useMemo(() => {
    const q = normalizarStr(busca);
    return itens.filter((it) => {
      if (filtroVisao === 'receita' && it.tipo !== 'receita') return false;
      if (filtroVisao === 'despesa' && it.tipo !== 'despesa') return false;
      if (filtroVisao === 'duplicadas' && !it.duplicada) return false;
      if (filtroVisao === 'nao_identificados' && !(it.tipo === 'receita' && !it.pessoa_id)) return false;
      if (!q) return true;
      const pessoaObj = pessoasBase.find((p) => String(p.id) === String(it.pessoa_id));
      const textoBusca = normalizarStr(`${it.descricao} ${it.memoOriginal} ${pessoaObj?.nome || ''} ${it.cpfExtraido || ''}`);
      return textoBusca.includes(q);
    });
  }, [itens, filtroVisao, busca, pessoasBase]);

  if (!aberto) return null;

  const handleImportarSelecionados = async () => {
    const paraImportar = itens.filter((i) => i.selecionado);
    if (paraImportar.length === 0) {
      return setErro('Selecione pelo menos 1 lançamento válido para importar.');
    }
    if (!contaId) {
      return setErro('Selecione a conta bancária de destino.');
    }

    setSalvando(true);
    setErro('');
    try {
      const payloads = paraImportar.map((it) => {
        const dataFinal = it.dataEscolhida || it.dataPostagem;
        const linhasObs = [
          `🏦 Extrato Banco do Brasil (${formatoDetectado})`,
          `Histórico BB: ${it.memoOriginal}`
        ];
        if (it.dataRealPix && it.dataRealPix !== it.dataPostagem) {
          linhasObs.push(`PIX em ${formatarDataBR(it.dataRealPix)} ${it.horaPix || ''} · Postado BB em ${formatarDataBR(it.dataPostagem)}`);
        }
        if (it.fitid) linhasObs.push(`[OFX:${it.fitid}]`);
        if (it.viaPix) linhasObs.push('[Via Pix]');

        return {
          tipo: it.tipo,
          descricao: it.descricao.trim() || it.memoOriginal,
          valor: it.valor,
          status: 'pago',
          pessoa_id: it.pessoa_id || null,
          categoria_id: it.categoria_id || null,
          conta_id: contaId,
          data: dataFinal,
          competencia: dataFinal.slice(0, 7),
          via_pix: Boolean(it.viaPix),
          forma_pagamento: it.viaPix ? 'PIX' : (it.formaPagamento || null),
          anotacoes: linhasObs.join('\n')
        };
      });

      let { error } = await supabase.from('transacoes_financeiras').insert(payloads);

      if (error && error.message?.includes('does not exist')) {
        const fallbackPayloads = payloads.map(({ via_pix: _vp, forma_pagamento: _fp, ...rest }) => rest);
        const resFb = await supabase.from('transacoes_financeiras').insert(fallbackPayloads);
        error = resFb.error;
      }

      if (error) throw error;

      const qtdRec = paraImportar.filter((i) => i.tipo === 'receita').length;
      const qtdDesp = paraImportar.filter((i) => i.tipo === 'despesa').length;
      await registrarLogFinanceiro(
        usuarioLogado,
        'IMPORTAÇÃO DE EXTRATO BANCÁRIO',
        `Importou ${paraImportar.length} lançamentos do extrato (${nomeArquivo}): ${qtdRec} entrada(s) (${formatarBRL(resumo.entradasSel)}) e ${qtdDesp} despesa(s) (${formatarBRL(resumo.despesasSel)}).`
      );

      onImportado?.(paraImportar.length);
      onFechar();
    } catch (err) {
      setErro(err?.message || 'Erro ao importar lançamentos no banco de dados.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 pb-4 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Cabeçalho */}
        <div className="shrink-0 p-4 bg-gradient-to-r from-[#0d1e52] via-[#14296b] to-emerald-800 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <FileSpreadsheet size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                Conciliação Bancária • Banco do Brasil
              </p>
              <h3 className="font-black text-sm sm:text-base truncate">
                {etapa === 'upload'
                  ? 'Importar Extrato Bancário (OFX / CSV)'
                  : `Revisar & Filtrar Lançamentos (${nomeArquivo})`}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {erro && (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          {etapa === 'upload' ? (
            <div className="space-y-4">
              {/* Seleção da conta bancária */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Conta Bancária de Destino *
                  </label>
                  <select
                    value={contaId}
                    onChange={(e) => setContaId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none"
                  >
                    <option value="">Selecione a conta...</option>
                    {contas.map((c) => (
                      <option key={c.id} value={c.id}>{c.nome}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end">
                  <div className="w-full flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setAbaEntrada('arquivo')}
                      className={`flex-1 py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        abaEntrada === 'arquivo'
                          ? 'bg-white dark:bg-[#17223b] text-blue-700 dark:text-blue-400 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Upload size={14} /> Arquivo OFX / CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => setAbaEntrada('colar')}
                      className={`flex-1 py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        abaEntrada === 'colar'
                          ? 'bg-white dark:bg-[#17223b] text-blue-700 dark:text-blue-400 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <ClipboardPaste size={14} /> Colar Extrato BB
                    </button>
                  </div>
                </div>
              </div>

              {abaEntrada === 'arquivo' ? (
                <label className="block p-8 sm:p-10 rounded-3xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 bg-slate-50/70 dark:bg-slate-900/50 text-center cursor-pointer transition space-y-3">
                  <input
                    type="file"
                    accept=".ofx,.OFX,.csv,.CSV,.txt"
                    onChange={handleUploadArquivo}
                    disabled={processando}
                    className="hidden"
                  />
                  {processando ? (
                    <Loader2 size={36} className="mx-auto text-emerald-500 animate-spin" />
                  ) : (
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <Upload size={26} />
                    </div>
                  )}
                  <div className="space-y-1">
                    <p className="text-sm font-black text-slate-800 dark:text-white">
                      {processando ? 'Analisando extrato e cruzando com membros...' : 'Clique para selecionar o extrato .OFX ou .CSV'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      O sistema extrai automaticamente o <strong>CPF e nome do PIX</strong> do Banco do Brasil, vincula aos membros cadastrados e bloqueia lançamentos já feitos pelo tesoureiro.
                    </p>
                  </div>
                </label>
              ) : (
                <div className="space-y-2.5">
                  <textarea
                    rows={7}
                    value={textoColado}
                    onChange={(e) => setTextoColado(e.target.value)}
                    placeholder={`Cole aqui as linhas do extrato do Banco do Brasil, por exemplo:\n03/11/2026\nPix-Recebido QR Code - 01/11 17:59 00010230875459 EDVANIO ALV\nR$ 5,00, entrada\nR$ 304,85`}
                    className="w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none resize-y"
                  />
                  <button
                    type="button"
                    disabled={processando || !textoColado.trim()}
                    onClick={() => prepararConciliacao(textoColado, 'Extrato Colado BB')}
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {processando ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                    <span>{processando ? 'Analisando...' : 'Analisar e Conciliar Extrato'}</span>
                  </button>
                </div>
              )}

              <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                <p className="font-black flex items-center gap-1.5">
                  <ShieldAlert size={14} /> Proteção Anti-Duplicidade Ativa
                </p>
                <p className="text-[11px] opacity-90 leading-relaxed">
                  Antes de importar, comparamos cada linha com o banco de dados por <strong>ID único do extrato (OFX)</strong> e por <strong>mesma data + mesmo colaborador + mesmo valor</strong> (incluindo PIX de domingo postado na segunda). Lançamentos já registrados vêm automaticamente bloqueados.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* KPIs de conciliação */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50">
                  <p className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-400">Entradas Sel.</p>
                  <p className="text-base font-black text-emerald-700 dark:text-emerald-300">{formatarBRL(resumo.entradasSel)}</p>
                </div>
                <div className="p-3 rounded-2xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50">
                  <p className="text-[10px] font-black uppercase text-rose-700 dark:text-rose-400">Despesas Sel.</p>
                  <p className="text-base font-black text-rose-700 dark:text-rose-300">{formatarBRL(resumo.despesasSel)}</p>
                </div>
                <div className="p-3 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50">
                  <p className="text-[10px] font-black uppercase text-blue-700 dark:text-blue-400">Membros Identif.</p>
                  <p className="text-base font-black text-blue-700 dark:text-blue-300">{resumo.identificados} de {resumo.total}</p>
                </div>
                <div className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50">
                  <p className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">Duplicadas Bloq.</p>
                  <p className="text-base font-black text-amber-700 dark:text-amber-300">{resumo.duplicadas}</p>
                </div>
              </div>

              {/* Barra de controles: Conta, Data Real PIX, Filtros e Ações em lote */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-[#2b3954] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'todos', label: `Todos (${resumo.total})` },
                      { id: 'receita', label: 'Entradas' },
                      { id: 'despesa', label: 'Despesas' },
                      { id: 'duplicadas', label: `⚠️ Duplicadas (${resumo.duplicadas})` },
                      { id: 'nao_identificados', label: `Sem membro (${resumo.naoIdentificados})` }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFiltroVisao(tab.id)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer transition ${
                          filtroVisao === tab.id
                            ? 'bg-slate-900 dark:bg-blue-600 text-white'
                            : 'bg-white dark:bg-[#17223b] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={usarDataRealPix}
                      onChange={(e) => alternarModoData(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    <span>Usar data real do PIX (ex: Domingo)</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar por nome, CPF ou histórico..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-xs outline-none"
                    />
                  </div>
                  <select
                    value={contaId}
                    onChange={(e) => setContaId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17223b] text-xs font-bold outline-none"
                  >
                    <option value="">Conta destino...</option>
                    {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                  <div className="flex flex-wrap items-center gap-1">
                    <button type="button" onClick={() => selecionarLote('so_membros')} className="px-2.5 py-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-black cursor-pointer">
                      Só membros
                    </button>
                    <button type="button" onClick={() => selecionarLote('sem_despesas')} className="px-2.5 py-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-black cursor-pointer">
                      Tirar despesas
                    </button>
                    <button type="button" onClick={() => selecionarLote('todos_validos')} className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-black cursor-pointer">
                      Válidos
                    </button>
                    <button type="button" onClick={() => selecionarLote('nenhum')} className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-bold cursor-pointer">
                      Limpar
                    </button>
                  </div>
                </div>
              </div>

              {/* Lista de lançamentos para conciliação */}
              {itensFiltrados.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                  Nenhum lançamento neste filtro.
                </div>
              ) : (
                <div className="space-y-2">
                  {itensFiltrados.map((it) => {
                    const catsDoTipo = categorias.filter((c) => c.tipo === it.tipo);
                    const bloqueadoDup = it.duplicada && !it.forcarInclusao;
                    return (
                      <div
                        key={it.uid}
                        className={`p-3 rounded-2xl border transition space-y-2 ${
                          bloqueadoDup
                            ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800/70 opacity-85'
                            : it.selecionado
                              ? 'bg-white dark:bg-[#17223b] border-emerald-400 dark:border-emerald-700 shadow-xs'
                              : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-70'
                        }`}
                      >
                        {/* Linha superior: Checkbox, Badges, Valor e Data */}
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              disabled={bloqueadoDup}
                              onClick={() => atualizarItem(it.uid, { selecionado: !it.selecionado })}
                              className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition ${
                                bloqueadoDup
                                  ? 'border-amber-400 bg-amber-100 dark:bg-amber-950/60 cursor-not-allowed'
                                  : it.selecionado
                                    ? 'bg-emerald-600 border-emerald-600 text-white cursor-pointer'
                                    : 'border-slate-300 dark:border-slate-600 cursor-pointer'
                              }`}
                            >
                              {it.selecionado && !bloqueadoDup && <Check size={12} strokeWidth={3} />}
                            </button>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                    it.tipo === 'receita'
                                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {it.tipo === 'receita' ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
                                  {it.tipo === 'receita' ? 'Entrada' : 'Despesa'}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => atualizarItem(it.uid, { viaPix: !it.viaPix })}
                                  title="Ativar ou desativar marcação Via PIX"
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black cursor-pointer transition border ${
                                    it.viaPix
                                      ? 'bg-teal-600 border-teal-600 text-white'
                                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 hover:border-teal-400'
                                  }`}
                                >
                                  {it.viaPix ? '✓ Via PIX' : 'Via PIX'}
                                </button>

                                {it.pessoa_id && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                                    <UserCheck size={11} />
                                    {it.matchMetodo === 'cpf' ? 'Membro (CPF)' : it.matchMetodo === 'nome' ? 'Membro (Nome)' : 'Vinculado'}
                                  </span>
                                )}

                                {it.ehMovimentacaoInterna && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    Mov. Interna
                                  </span>
                                )}

                                {it.duplicada && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-200 dark:bg-amber-900/70 text-amber-900 dark:text-amber-200">
                                    <AlertTriangle size={11} /> Já lançado
                                  </span>
                                )}
                              </div>

                              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate" title={it.memoOriginal}>
                                {it.memoOriginal}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p className={`text-sm font-black tabular-nums ${it.tipo === 'receita' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {it.tipo === 'receita' ? '+' : '-'}{formatarBRL(it.valor)}
                            </p>
                            <p className="text-[10px] font-bold text-slate-400">
                              {formatarDataBR(it.dataEscolhida)}
                              {it.dataRealPix && it.dataRealPix !== it.dataPostagem && (
                                <span className="ml-1 text-blue-500">(BB: {formatarDataBR(it.dataPostagem)})</span>
                              )}
                            </p>
                          </div>
                        </div>

                        {/* Aviso detalhado de duplicidade */}
                        {it.duplicada && (
                          <div className="px-3 py-2 rounded-xl bg-amber-100/80 dark:bg-amber-950/50 border border-amber-300/70 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-amber-900 dark:text-amber-200">
                              ⚠️ {it.duplicadaMotivo}
                              {it.duplicadaExistente && (
                                <> — <em>{it.duplicadaExistente.descricao} ({formatarDataBR(it.duplicadaExistente.data)})</em></>
                              )}
                            </span>
                            {!it.forcarInclusao ? (
                              <button
                                type="button"
                                onClick={() => atualizarItem(it.uid, { forcarInclusao: true, selecionado: true })}
                                className="text-[10px] font-black underline text-amber-800 dark:text-amber-300 cursor-pointer"
                              >
                                Não é duplicado, permitir
                              </button>
                            ) : (
                              <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-400">
                                ✓ Liberado manualmente
                              </span>
                            )}
                          </div>
                        )}

                        {/* Campos de classificação inline */}
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                          <div className="sm:col-span-4">
                            <input
                              value={it.descricao}
                              onChange={(e) => atualizarItem(it.uid, { descricao: e.target.value })}
                              placeholder="Descrição do lançamento"
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <select
                              value={it.pessoa_id}
                              onChange={(e) => {
                                const novaId = e.target.value;
                                const pObj = pessoasBase.find((p) => String(p.id) === String(novaId));
                                const patch = { pessoa_id: novaId, matchMetodo: novaId ? 'manual' : '' };
                                if (pObj && it.tipo === 'receita') {
                                  const catObj = categorias.find((c) => String(c.id) === String(it.categoria_id));
                                  patch.descricao = `${catObj?.nome || 'Oferta'} - ${pObj.nome}`;
                                }
                                atualizarItem(it.uid, patch);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none"
                            >
                              <option value="">Sem colaborador vinculado</option>
                              {pessoasBase.map((p) => (
                                <option key={p.id} value={p.id}>{p.nome}</option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-3 flex items-center gap-1">
                            <select
                              value={it.categoria_id}
                              onChange={(e) => atualizarItem(it.uid, { categoria_id: e.target.value })}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none"
                            >
                              <option value="">Categoria...</option>
                              {catsDoTipo.map((c) => (
                                <option key={c.id} value={c.id}>{c.nome}</option>
                              ))}
                            </select>
                            {it.tipo === 'receita' && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                {catDizimoId && (
                                  <button
                                    type="button"
                                    onClick={() => aplicarAtalhoReceita(it, 'dizimo')}
                                    title="Marcar como Dízimo"
                                    className={`px-1.5 py-1.5 rounded-lg text-[10px] font-black cursor-pointer transition ${
                                      String(it.categoria_id) === String(catDizimoId)
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                                    }`}
                                  >
                                    Díz
                                  </button>
                                )}
                                {catOfertaId && (
                                  <button
                                    type="button"
                                    onClick={() => aplicarAtalhoReceita(it, 'oferta')}
                                    title="Marcar como Oferta de Gratidão"
                                    className={`px-1.5 py-1.5 rounded-lg text-[10px] font-black cursor-pointer transition ${
                                      String(it.categoria_id) === String(catOfertaId)
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-100'
                                    }`}
                                  >
                                    Ofe
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="sm:col-span-2">
                            <input
                              type="date"
                              value={it.dataEscolhida}
                              onChange={(e) => atualizarItem(it.uid, { dataEscolhida: e.target.value })}
                              className="w-full px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-100 outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Rodapé fixo */}
        <div className="shrink-0 p-3.5 sm:p-4 border-t border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] flex flex-wrap items-center justify-between gap-2">
          {etapa === 'revisao' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setEtapa('upload');
                  setErro('');
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                ← Trocar Arquivo
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onFechar}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={salvando || resumo.selecionados === 0}
                  onClick={handleImportarSelecionados}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-sm transition"
                >
                  {salvando ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                  <span>
                    {salvando
                      ? 'Importando...'
                      : `Importar ${resumo.selecionados} ${resumo.selecionados === 1 ? 'Lançamento' : 'Lançamentos'}`}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={onFechar}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
