import { useState, useEffect, useMemo } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { supabase } from '../supabaseClient';
import {
  mascaraTelefone,
  validarTelefoneCelular,
  TELEFONE_PLACEHOLDER,
  TELEFONE_PATTERN,
  MENSAGEM_TELEFONE_INVALIDO
} from '../mascaras';
import {
  getLinkCompartilhamentoListaAlimentos,
  getLinkComprovanteDoacao,
  gerarPayloadPixSocial,
  gerarTxIdSocial,
  formatarMoedaBRL,
  abrirWhatsAppCompartilhar
} from './socialUtils';
import {
  ShoppingBasket,
  ShieldCheck,
  Check,
  Plus,
  Minus,
  Calendar,
  MapPin,
  Phone,
  User,
  CheckCircle2,
  Loader2,
  Share2,
  AlertCircle,
  Banknote,
  QrCode,
  Copy,
  X
} from 'lucide-react';

function obterProximoDomingoISO() {
  const hoje = new Date();
  const dia = hoje.getDay(); // 0 = Domingo
  const diff = dia === 0 ? 0 : 7 - dia;
  const prox = new Date(hoje);
  prox.setDate(hoje.getDate() + diff);
  return prox.toISOString().split('T')[0];
}

export default function PublicListaAlimentos() {
  const [itens, setItens] = useState([]);
  const [compromissos, setCompromissos] = useState([]);
  const [configLista, setConfigLista] = useState({
    titulo: 'Lista Solidária de Alimentos',
    descricao_data: 'Domingo, Culto de Santa Ceia',
    data_evento: '',
    local_padrao: 'Templo MIB Church',
    observacao_publica: '',
    chave_pix: '',
    nome_recebedor_pix: 'MIB CHURCH',
    cidade_pix: 'GARANHUNS'
  });
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  // Modal Doação em Dinheiro (PIX)
  const [modalPixAberto, setModalPixAberto] = useState(false);
  const [pixNome, setPixNome] = useState('');
  const [pixTelefone, setPixTelefone] = useState('');
  const [pixValor, setPixValor] = useState('');
  const [pixCopiado, setPixCopiado] = useState(false);
  const [enviandoPix, setEnviandoPix] = useState(false);
  const [erroPix, setErroPix] = useState('');
  const [comprovantePix, setComprovantePix] = useState(null);

  // Seleção do doador: { [itemId]: quantidade }
  const [selecionados, setSelecionados] = useState({});

  // Formulário do doador
  const [doadorNome, setDoadorNome] = useState('');
  const [doadorTelefone, setDoadorTelefone] = useState('');
  const [dataEntrega, setDataEntrega] = useState(obterProximoDomingoISO);
  const [modoLocal, setModoLocal] = useState('templo'); // 'templo' | 'outro'
  const [localPersonalizado, setLocalPersonalizado] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [confirmacao, setConfirmacao] = useState(null);
  const [copiadoLink, setCopiadoLink] = useState(false);

  const carregarLista = async () => {
    setCarregando(true);
    setErro('');
    try {
      const [resItens, resComp, resCfg] = await Promise.all([
        supabase
          .from('social_lista_alimentos_itens')
          .select('*')
          .eq('ativo', true)
          .order('ordem', { ascending: true })
          .order('nome', { ascending: true }),
        supabase
          .from('social_lista_alimentos_compromissos')
          .select('item_id, quantidade, status')
          .in('status', ['comprometido', 'entregue']),
        supabase
          .from('social_lista_alimentos_config')
          .select('*')
          .eq('id', 'padrao')
          .maybeSingle()
      ]);
      if (resItens.error) throw resItens.error;
      setItens(resItens.data || []);
      setCompromissos(resComp.data || []);
      if (!resCfg.error && resCfg.data) {
        setConfigLista({
          titulo: resCfg.data.titulo || 'Lista Solidária de Alimentos',
          descricao_data: resCfg.data.descricao_data || '',
          data_evento: resCfg.data.data_evento || '',
          local_padrao: resCfg.data.local_padrao || 'Templo MIB Church',
          observacao_publica: resCfg.data.observacao_publica || '',
          chave_pix: resCfg.data.chave_pix || '',
          nome_recebedor_pix: resCfg.data.nome_recebedor_pix || 'MIB CHURCH',
          cidade_pix: resCfg.data.cidade_pix || 'GARANHUNS'
        });
        if (resCfg.data.data_evento) {
          setDataEntrega(resCfg.data.data_evento);
        }
      }
    } catch (err) {
      setErro(err?.message || 'Não foi possível carregar a lista de alimentos.');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarLista();
  }, []);

  // Soma comprometida por item
  const comprometidoPorItem = useMemo(() => {
    const mapa = {};
    for (const c of compromissos) {
      if (!c.item_id) continue;
      mapa[c.item_id] = (mapa[c.item_id] || 0) + (Number(c.quantidade) || 0);
    }
    return mapa;
  }, [compromissos]);

  const resumoGeral = useMemo(() => {
    const metaTotal = itens.reduce((acc, i) => acc + (Number(i.quantidade_meta) || 0), 0);
    const garantidoTotal = itens.reduce((acc, i) => {
      const comp = comprometidoPorItem[i.id] || 0;
      return acc + Math.min(comp, Number(i.quantidade_meta) || comp);
    }, 0);
    const pct = metaTotal > 0 ? Math.min(100, Math.round((garantidoTotal / metaTotal) * 100)) : 0;
    return { metaTotal, garantidoTotal, pct };
  }, [itens, comprometidoPorItem]);

  const itensMarcadosLista = useMemo(() => {
    return Object.entries(selecionados)
      .filter(([, qtd]) => qtd > 0)
      .map(([itemId, qtd]) => {
        const item = itens.find((i) => i.id === itemId);
        return item ? { ...item, qtdEscolhida: qtd } : null;
      })
      .filter(Boolean);
  }, [selecionados, itens]);

  const alternarItem = (itemId) => {
    setSelecionados((prev) => {
      if (prev[itemId] > 0) {
        const copia = { ...prev };
        delete copia[itemId];
        return copia;
      }
      return { ...prev, [itemId]: 1 };
    });
  };

  const ajustarQuantidade = (itemId, delta) => {
    setSelecionados((prev) => {
      const atual = prev[itemId] || 0;
      const prox = atual + delta;
      if (prox <= 0) {
        const copia = { ...prev };
        delete copia[itemId];
        return copia;
      }
      return { ...prev, [itemId]: prox };
    });
  };

  const pixValorNum = useMemo(() => {
    const n = parseFloat(String(pixValor || '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }, [pixValor]);

  const payloadPixDinheiro = useMemo(() => {
    if (!configLista.chave_pix || pixValorNum <= 0) return '';
    return gerarPayloadPixSocial({
      chave: configLista.chave_pix,
      nome: configLista.nome_recebedor_pix || 'MIB CHURCH',
      cidade: configLista.cidade_pix || 'GARANHUNS',
      valor: pixValorNum,
      descricao: 'DOACAO ALIMENTOS MIB'
    });
  }, [configLista.chave_pix, configLista.nome_recebedor_pix, configLista.cidade_pix, pixValorNum]);

  const copiarCodigoPix = async () => {
    if (!payloadPixDinheiro) return;
    try {
      await navigator.clipboard.writeText(payloadPixDinheiro);
      setPixCopiado(true);
      setTimeout(() => setPixCopiado(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleConfirmarDoacaoPix = async (e) => {
    e.preventDefault();
    setErroPix('');
    if (!pixNome.trim()) return setErroPix('Informe seu nome completo.');
    if (!pixTelefone.trim() || !validarTelefoneCelular(pixTelefone)) return setErroPix(MENSAGEM_TELEFONE_INVALIDO);
    if (pixValorNum <= 0) return setErroPix('Informe o valor da doação em R$.');

    setEnviandoPix(true);
    try {
      const txid = gerarTxIdSocial('MIBALI');
      const { data, error } = await supabase
        .from('social_doacoes')
        .insert([{
          doador_nome: pixNome.trim(),
          doador_telefone: pixTelefone.trim(),
          anonimo: false,
          tipo_doacao: 'dinheiro',
          valor: pixValorNum,
          forma_pagamento: 'pix',
          status: 'pendente',
          mensagem_apoio: `Doação em dinheiro — ${configLista.titulo || 'Lista Solidária de Alimentos'}`,
          codigo_pix_txid: txid
        }])
        .select('*')
        .single();
      if (error) throw error;
      setComprovantePix(data);
    } catch (err) {
      setErroPix(err?.message || 'Não foi possível registrar sua doação.');
    } finally {
      setEnviandoPix(false);
    }
  };

  const abrirModalDoacaoDinheiro = () => {
    setErroPix('');
    setComprovantePix(null);
    if (!pixNome && doadorNome) setPixNome(doadorNome);
    if (!pixTelefone && doadorTelefone) setPixTelefone(doadorTelefone);
    setModalPixAberto(true);
  };

  const handleConfirmarCompromisso = async (e) => {
    e.preventDefault();
    setErro('');
    if (itensMarcadosLista.length === 0) {
      return setErro('Marque pelo menos 1 alimento na lista antes de confirmar.');
    }
    if (!doadorNome.trim()) return setErro('Informe seu nome completo.');
    if (!doadorTelefone.trim() || !validarTelefoneCelular(doadorTelefone)) return setErro(MENSAGEM_TELEFONE_INVALIDO);
    if (!dataEntrega) return setErro('Informe a data prevista de entrega.');

    const localFinal = modoLocal === 'templo'
      ? (configLista.local_padrao || 'Templo MIB Church')
      : (localPersonalizado.trim() || configLista.local_padrao || 'Templo MIB Church');

    setEnviando(true);
    try {
      const payloads = itensMarcadosLista.map((it) => ({
        item_id: it.id,
        item_nome: it.nome,
        unidade: it.unidade || 'UN',
        quantidade: it.qtdEscolhida,
        doador_nome: doadorNome.trim(),
        doador_telefone: doadorTelefone.trim(),
        data_entrega: dataEntrega,
        local_entrega: localFinal,
        observacoes: observacoes.trim(),
        status: 'comprometido'
      }));

      const { error } = await supabase
        .from('social_lista_alimentos_compromissos')
        .insert(payloads);

      if (error) throw error;

      setConfirmacao({
        doador: doadorNome.trim(),
        dataEntrega,
        localEntrega: localFinal,
        itens: itensMarcadosLista
      });
      setSelecionados({});
      setObservacoes('');
      await carregarLista();
    } catch (err) {
      setErro(err?.message || 'Não foi possível registrar sua doação. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b1329] text-slate-800 dark:text-slate-100 pb-12">
      {/* Header Público */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#111b33]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-[#233252]">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20">
              <ShoppingBasket size={20} />
            </div>
            <div>
              <p className="text-xs font-black text-slate-900 dark:text-white leading-none">
                Lista Solidária de Alimentos
              </p>
              <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-0.5">
                <ShieldCheck size={11} /> Ação Social • MIB Church
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={abrirModalDoacaoDinheiro}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 cursor-pointer transition"
          >
            <Banknote size={15} /> Doar em Dinheiro (PIX)
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {/* Hero Banner com Capa Editorial + Progresso Geral */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-700 via-teal-700 to-slate-900 text-white shadow-xl">
          <img
            src="/capa-lista-alimentos.jpg"
            alt="Capa Lista Solidária de Alimentos MIB Church"
            className="absolute inset-0 w-full h-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-emerald-950/55 to-emerald-900/35" />
          <div className="relative p-5 sm:p-8 space-y-4">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-[10px] font-black uppercase tracking-widest">
                🥫 {configLista.titulo} • MIB Social
              </span>
              <h1 className="text-2xl sm:text-3xl font-black leading-tight drop-shadow-xs">
                Marque os alimentos que você deseja doar
              </h1>
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs font-extrabold">
                {(configLista.descricao_data || configLista.data_evento) && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/35 backdrop-blur-sm border border-white/15 text-emerald-200">
                    <Calendar size={14} />
                    {configLista.descricao_data}
                    {configLista.data_evento
                      ? `${configLista.descricao_data ? ' • ' : ''}${new Date(`${configLista.data_evento}T00:00:00`).toLocaleDateString('pt-BR')}`
                      : ''}
                  </span>
                )}
                {configLista.local_padrao && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/35 backdrop-blur-sm border border-white/15 text-white">
                    <MapPin size={14} /> {configLista.local_padrao}
                  </span>
                )}
              </div>
              {configLista.observacao_publica && (
                <p className="text-xs sm:text-sm text-emerald-50/95 max-w-2xl">
                  {configLista.observacao_publica}
                </p>
              )}
            </div>

            {itens.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-black/35 backdrop-blur-sm border border-white/10 space-y-2">
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span>Progresso da Lista</span>
                  <span>{resumoGeral.garantidoTotal} de {resumoGeral.metaTotal} itens garantidos ({resumoGeral.pct}%)</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-700"
                    style={{ width: `${resumoGeral.pct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  abrirWhatsAppCompartilhar(
                    `🥫 *${configLista.titulo} — MIB Church*\n\nMarque os alimentos que você deseja doar ou contribua via PIX para abençoar famílias:\n${getLinkCompartilhamentoListaAlimentos()}`
                  )
                }
                className="px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-black flex items-center gap-1.5 shadow-md cursor-pointer transition"
              >
                <Share2 size={15} /> Compartilhar com Amigos
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(getLinkCompartilhamentoListaAlimentos());
                    setCopiadoLink(true);
                    setTimeout(() => setCopiadoLink(false), 2500);
                  } catch {
                    // ignore
                  }
                }}
                className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-xs border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              >
                {copiadoLink ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}
                <span>{copiadoLink ? 'Link Copiado!' : 'Copiar Link'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Tela de Confirmação após Enviar */}
        {confirmacao && (
          <section className="p-6 rounded-3xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-4 text-center animate-in fade-in duration-200">
            <CheckCircle2 size={42} className="mx-auto text-emerald-600 dark:text-emerald-400" />
            <div>
              <h2 className="text-lg font-black text-emerald-900 dark:text-emerald-100">
                Muito obrigado, {confirmacao.doador}!
              </h2>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
                Seu compromisso foi registrado na lista oficial da Ação Social MIB Church.
              </p>
            </div>

            <div className="max-w-md mx-auto p-4 rounded-2xl bg-white dark:bg-[#17223b] border border-emerald-200/70 dark:border-emerald-800/50 text-left text-xs space-y-1.5">
              <p className="font-black text-slate-700 dark:text-slate-200">Itens assumidos:</p>
              <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                {confirmacao.itens.map((it) => (
                  <li key={it.id}>• <strong>{it.qtdEscolhida} {it.unidade}</strong> — {it.nome}</li>
                ))}
              </ul>
              <p className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <strong>Data prevista:</strong> {new Date(`${confirmacao.dataEntrega}T00:00:00`).toLocaleDateString('pt-BR')}
              </p>
              <p><strong>Local de entrega:</strong> {confirmacao.localEntrega}</p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  abrirWhatsAppCompartilhar(
                    `🥫 Acabei de participar da *Lista Solidária de Alimentos* da MIB Church!\n\nVocê também pode escolher um alimento para doar aqui:\n${getLinkCompartilhamentoListaAlimentos()}`
                  )
                }
                className="px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 size={15} /> Convidar Amigos no WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setConfirmacao(null)}
                className="px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold cursor-pointer"
              >
                Marcar mais itens
              </button>
            </div>
          </section>
        )}

        {carregando ? (
          <div className="py-16 flex flex-col items-center gap-2 text-slate-500">
            <Loader2 size={28} className="animate-spin text-emerald-600" />
            <span className="text-xs font-bold">Carregando lista de alimentos...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Coluna Esquerda: Checklist de Alimentos */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  1. Escolha os alimentos ({itens.length} itens)
                </h2>
                {itensMarcadosLista.length > 0 && (
                  <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                    {itensMarcadosLista.length} selecionado(s)
                  </span>
                )}
              </div>

              {itens.length === 0 ? (
                <div className="p-8 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-center text-xs text-slate-500">
                  Nenhum item ativo na lista no momento.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {itens.map((item) => {
                    const qtdComp = comprometidoPorItem[item.id] || 0;
                    const meta = Number(item.quantidade_meta) || 1;
                    const faltam = Math.max(0, meta - qtdComp);
                    const pct = Math.min(100, Math.round((qtdComp / meta) * 100));
                    const qtdSel = selecionados[item.id] || 0;
                    const marcado = qtdSel > 0;

                    return (
                      <div
                        key={item.id}
                        className={`p-4 rounded-2xl border transition-all ${marcado
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500 shadow-sm'
                            : 'bg-white dark:bg-[#17223b] border-slate-200 dark:border-[#2b3954] hover:border-emerald-300 dark:hover:border-emerald-700'
                          }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => alternarItem(item.id)}
                            className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                          >
                            <div
                              className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${marcado
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                                }`}
                            >
                              {marcado && <Check size={14} strokeWidth={3} />}
                            </div>
                            <div className="min-w-0">
                              <p className="font-extrabold text-sm text-slate-800 dark:text-white truncate">
                                {item.nome}
                              </p>
                              <div className="flex items-center gap-2 text-[11px] mt-0.5 flex-wrap">
                                <span className="text-slate-500 dark:text-slate-400">
                                  {qtdComp}/{meta} {item.unidade}
                                </span>
                                {faltam === 0 ? (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                                    Meta atingida ✓
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                                    Faltam {faltam}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>

                          {/* Controle de Quantidade */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {marcado ? (
                              <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-xl p-1">
                                <button
                                  type="button"
                                  onClick={() => ajustarQuantidade(item.id, -1)}
                                  aria-label="Diminuir quantidade"
                                  className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950/60 flex items-center justify-center cursor-pointer"
                                >
                                  <Minus size={14} />
                                </button>
                                <span className="w-7 text-center text-xs font-black text-emerald-700 dark:text-emerald-300">
                                  {qtdSel}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => ajustarQuantidade(item.id, 1)}
                                  aria-label="Aumentar quantidade"
                                  className="w-7 h-7 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 flex items-center justify-center cursor-pointer"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => alternarItem(item.id)}
                                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-xs font-bold transition cursor-pointer"
                              >
                                + Doar
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Mini barra de progresso do item */}
                        <div className="mt-2.5 w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${faltam === 0 ? 'bg-emerald-500' : 'bg-teal-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Coluna Direita: Formulário do Doador */}
            <div className="lg:col-span-5 lg:sticky lg:top-20">
              <form
                onSubmit={handleConfirmarCompromisso}
                className="p-5 rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-lg space-y-4"
              >
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    2. Confirme seus dados de entrega
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Usaremos seu WhatsApp apenas para lembrar da entrega com carinho.
                  </p>
                </div>

                {erro && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-start gap-2">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{erro}</span>
                  </div>
                )}

                {/* Resumo dos itens marcados */}
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-[#2b3954]">
                  <p className="text-[11px] font-black uppercase text-slate-500 dark:text-slate-400 mb-1.5">
                    Itens Selecionados ({itensMarcadosLista.length})
                  </p>
                  {itensMarcadosLista.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      Clique em "+ Doar" nos alimentos ao lado para montar sua doação.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                      {itensMarcadosLista.map((it) => (
                        <li key={it.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{it.nome}</span>
                          <span className="text-emerald-600 dark:text-emerald-400 shrink-0">
                            {it.qtdEscolhida} {it.unidade}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      <User size={13} /> Seu Nome Completo *
                    </label>
                    <input
                      value={doadorNome}
                      onChange={(e) => setDoadorNome(e.target.value)}
                      placeholder="Ex: Maria da Silva"
                      required
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      <Phone size={13} /> WhatsApp / Telefone *
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      maxLength={16}
                      pattern={TELEFONE_PATTERN}
                      title={MENSAGEM_TELEFONE_INVALIDO}
                      value={doadorTelefone}
                      onChange={(e) => setDoadorTelefone(mascaraTelefone(e.target.value))}
                      placeholder={TELEFONE_PLACEHOLDER}
                      required
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      <Calendar size={13} /> Data Prevista de Entrega *
                    </label>
                    <input
                      type="date"
                      value={dataEntrega}
                      onChange={(e) => setDataEntrega(e.target.value)}
                      required
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  {/* Local de Entrega */}
                  <div className="space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                      <MapPin size={13} /> Local de Entrega
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setModoLocal('templo')}
                        className={`py-2 px-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${modoLocal === 'templo'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                      >
                        ⛪ {configLista.local_padrao || 'Templo (Padrão)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setModoLocal('outro')}
                        className={`py-2 px-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${modoLocal === 'outro'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                      >
                        📍 Outro Local
                      </button>
                    </div>
                    {modoLocal === 'outro' && (
                      <input
                        value={localPersonalizado}
                        onChange={(e) => setLocalPersonalizado(e.target.value)}
                        placeholder="Informe o endereço ou ponto de retirada..."
                        required
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Observação (opcional)
                    </label>
                    <textarea
                      rows={2}
                      value={observacoes}
                      onChange={(e) => setObservacoes(e.target.value)}
                      placeholder="Ex: Vou entregar no culto da noite..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none resize-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={enviando || itensMarcadosLista.length === 0}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  {enviando ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  <span>Confirmar Minha Doação ({itensMarcadosLista.length})</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* MODAL DOAÇÃO EM DINHEIRO (PIX COM QR CODE DINÂMICO POR QUANTIA) */}
      {modalPixAberto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-2 pb-4 sm:p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="Doação em Dinheiro via PIX"
        >
          <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[88dvh]">
            <div className="shrink-0 p-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-white/15">
                  <QrCode size={19} />
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-emerald-100">
                    Doação em Dinheiro • PIX
                  </p>
                  <h3 className="font-bold text-sm">Contribuir para Compra de Alimentos</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalPixAberto(false)}
                aria-label="Fechar"
                className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {comprovantePix ? (
                <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-3">
                  <CheckCircle2 size={40} className="mx-auto text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <h4 className="font-black text-base text-emerald-900 dark:text-emerald-100">
                      Muito obrigado, {comprovantePix.doador_nome}!
                    </h4>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
                      Sua contribuição de <strong>{formatarMoedaBRL(comprovantePix.valor)}</strong> foi registrada para a compra de alimentos das cestas básicas.
                    </p>
                  </div>
                  {comprovantePix.token_comprovante && (
                    <a
                      href={getLinkComprovanteDoacao(comprovantePix.token_comprovante)}
                      className="inline-block px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold"
                    >
                      Ver meu comprovante
                    </a>
                  )}
                </div>
              ) : (
                <form id="form-doacao-pix-alimentos" onSubmit={handleConfirmarDoacaoPix} className="space-y-3.5">
                  {erroPix && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold">
                      {erroPix}
                    </div>
                  )}

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      <User size={13} /> Seu Nome Completo *
                    </label>
                    <input
                      value={pixNome}
                      onChange={(e) => setPixNome(e.target.value)}
                      placeholder="Ex: João da Silva"
                      required
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      <Phone size={13} /> WhatsApp / Telefone *
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      maxLength={16}
                      pattern={TELEFONE_PATTERN}
                      title={MENSAGEM_TELEFONE_INVALIDO}
                      value={pixTelefone}
                      onChange={(e) => setPixTelefone(mascaraTelefone(e.target.value))}
                      placeholder={TELEFONE_PLACEHOLDER}
                      required
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  {/* Quantia + Presets */}
                  <div className="space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                      <Banknote size={13} /> Quantia a Doar (R$) *
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[20, 50, 100, 150].map((v) => {
                        const ativo = pixValorNum === v;
                        return (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setPixValor(String(v))}
                            className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${ativo
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                              }`}
                          >
                            R$ {v}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      value={pixValor}
                      onChange={(e) => setPixValor(e.target.value)}
                      placeholder="Digite o valor em R$ (ex: 35,00)"
                      required
                      className="w-full px-3 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-base font-black text-emerald-700 dark:text-emerald-300 outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  {/* QR Code gerado instantaneamente ao preencher a quantia */}
                  {!configLista.chave_pix ? (
                    <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs font-semibold text-center">
                      Chave PIX ainda não configurada. A equipe social pode cadastrá-la em <strong>Configurar Lista</strong>.
                    </div>
                  ) : pixValorNum <= 0 ? (
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-1">
                      <QrCode size={28} className="mx-auto text-slate-400" />
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        Informe a quantia acima para gerar o QR Code PIX já com o valor preenchido
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center p-4 rounded-2xl bg-slate-50 dark:bg-[#0d162c] border border-emerald-200/80 dark:border-emerald-800/60 space-y-2.5 animate-in fade-in duration-200">
                      <div className="p-3 rounded-2xl shadow-sm" style={{ backgroundColor: '#ffffff' }}>
                        <QRCodeCanvas
                          value={payloadPixDinheiro}
                          size={220}
                          level="M"
                          marginSize={4}
                          bgColor="#ffffff"
                          fgColor="#000000"
                        />
                      </div>
                      <div className="text-center">
                        <p className="text-base font-black text-emerald-600 dark:text-emerald-400">
                          {formatarMoedaBRL(pixValorNum)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={copiarCodigoPix}
                        className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {pixCopiado ? <Check size={15} /> : <Copy size={15} />}
                        <span>{pixCopiado ? 'PIX Copia e Cola Copiado!' : 'Copiar PIX Copia e Cola'}</span>
                      </button>
                      <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 text-center break-all">
                        Chave: {configLista.chave_pix} • {configLista.nome_recebedor_pix || 'MIB CHURCH'}
                      </p>
                    </div>
                  )}
                </form>
              )}
            </div>

            {!comprovantePix && (
              <div className="shrink-0 p-4 border-t border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b]">
                <button
                  type="submit"
                  form="form-doacao-pix-alimentos"
                  disabled={enviandoPix || pixValorNum <= 0}
                  className="w-full py-3 rounded-xl bg-slate-900 dark:bg-blue-600 hover:opacity-95 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  {enviandoPix ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                  <span>Confirmar que fiz o PIX</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
