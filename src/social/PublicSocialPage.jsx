import { useState, useEffect, useMemo } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { supabase } from '../supabaseClient';
import ModalKitMidiasSociais from './ModalKitMidiasSociais';
import {
  gerarPayloadPixSocial,
  gerarTxIdSocial,
  formatarMoedaBRL,
  calcularProgresso,
  calcularDiasRestantes,
  getLinkPublicoVaquinha,
  getLinkCompartilhamentoOG,
  getLinkComprovanteDoacao,
  abrirWhatsAppCompartilhar,
  abrirFacebookCompartilhar,
  URGENCIA_CONFIG
} from './socialUtils';
import {
  HeartHandshake,
  ShieldCheck,
  QrCode,
  Copy,
  Check,
  Share2,
  CheckCircle2,
  Clock,
  Loader2,
  Package,
  Gift,
  ArrowRight,
  Heart,
  FileCheck2,
  AlertCircle
} from 'lucide-react';

const PRESETS_PIX = [20, 50, 100, 200];

export default function PublicSocialPage({ mode = 'vaquinha' }) {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const slug = params.get('slug') || '';
  const entregaToken = params.get('entrega') || '';
  const doacaoToken = params.get('doacao') || '';

  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  // Dados para modo 'vaquinha'
  const [vaquinha, setVaquinha] = useState(null);
  const [doacoesPublicas, setDoacoesPublicas] = useState([]);
  const [valorApoio, setValorApoio] = useState(50);
  const [valorCustom, setValorCustom] = useState('');
  const [doadorNome, setDoadorNome] = useState('');
  const [doadorTel, setDoadorTel] = useState('');
  const [anonimo, setAnonimo] = useState(false);
  const [mensagem, setMensagem] = useState('');
  const [enviandoApoio, setEnviandoApoio] = useState(false);
  const [comprovanteGerado, setComprovanteGerado] = useState(null);
  const [copiadoPix, setCopiadoPix] = useState(false);
  const [copiadoLink, setCopiadoLink] = useState(false);
  const [kitMidiasAberto, setKitMidiasAberto] = useState(false);

  // Dados para modo 'doar-social'
  const [vaquinhasAtivas, setVaquinhasAtivas] = useState([]);
  const [tiposAcao, setTiposAcao] = useState([]);
  const [itemTipoId, setItemTipoId] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemQtd, setItemQtd] = useState('1');

  // Dados para modo 'confirmar-social'
  const [entrega, setEntrega] = useState(null);
  const [doacaoRecibo, setDoacaoRecibo] = useState(null);
  const [nomeConfirmacao, setNomeConfirmacao] = useState('');
  const [obsConfirmacao, setObsConfirmacao] = useState('');
  const [confirmandoEntrega, setConfirmandoEntrega] = useState(false);

  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      setCarregando(true);
      setErro('');
      try {
        if (mode === 'vaquinha') {
          if (!slug) throw new Error('Link de vaquinha inválido ou incompleto.');
          const { data: vaq, error: errVaq } = await supabase
            .from('social_vaquinhas')
            .select('*')
            .eq('slug', slug)
            .eq('visibilidade_publica', true)
            .maybeSingle();
          if (errVaq) throw errVaq;
          if (!vaq) throw new Error('Vaquinha não encontrada ou não está mais pública.');

          const { data: doas } = await supabase
            .from('social_doacoes')
            .select('id, doador_nome, anonimo, valor, mensagem_apoio, status, criado_em')
            .eq('vaquinha_id', vaq.id)
            .in('status', ['confirmada', 'pendente'])
            .order('criado_em', { ascending: false })
            .limit(30);

          if (ativo) {
            setVaquinha(vaq);
            setDoacoesPublicas(doas || []);
          }
        } else if (mode === 'doar-social') {
          const [resVaq, resTip] = await Promise.all([
            supabase.from('social_vaquinhas').select('*').eq('visibilidade_publica', true).eq('status', 'ativa').order('destaque', { ascending: false }).order('criado_em', { ascending: false }),
            supabase.from('social_tipos_acao').select('*').eq('ativo', true).order('nome', { ascending: true })
          ]);
          if (ativo) {
            setVaquinhasAtivas(resVaq.data || []);
            setTiposAcao(resTip.data || []);
          }
        } else if (mode === 'confirmar-social') {
          if (entregaToken) {
            const { data, error: errEnt } = await supabase
              .from('social_acoes_entregas')
              .select('*')
              .eq('token_confirmacao', entregaToken)
              .maybeSingle();
            if (errEnt) throw errEnt;
            if (!data) throw new Error('Link de confirmação de entrega não encontrado.');
            if (ativo) setEntrega(data);
          } else if (doacaoToken) {
            const { data, error: errDoa } = await supabase
              .from('social_doacoes')
              .select('*')
              .eq('token_comprovante', doacaoToken)
              .maybeSingle();
            if (errDoa) throw errDoa;
            if (!data) throw new Error('Comprovante de doação não encontrado.');
            if (ativo) setDoacaoRecibo(data);
          } else {
            throw new Error('Código de confirmação não informado no link.');
          }
        }
      } catch (err) {
        if (ativo) setErro(err?.message || 'Não foi possível carregar as informações.');
      } finally {
        if (ativo) setCarregando(false);
      }
    };
    carregar();
    return () => { ativo = false; };
  }, [mode, slug, entregaToken, doacaoToken]);

  const valorPixFinal = useMemo(() => {
    if (valorCustom !== '') {
      const n = parseFloat(String(valorCustom).replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    return valorApoio;
  }, [valorApoio, valorCustom]);

  const payloadPix = useMemo(() => {
    if (!vaquinha?.chave_pix) return '';
    return gerarPayloadPixSocial({
      chave: vaquinha.chave_pix,
      nome: vaquinha.nome_recebedor_pix || 'MIB CHURCH',
      cidade: vaquinha.cidade_pix || 'GARANHUNS',
      valor: valorPixFinal,
      descricao: vaquinha.titulo
    });
  }, [vaquinha, valorPixFinal]);

  const copiar = async (txt, tipo) => {
    try {
      await navigator.clipboard.writeText(txt);
      if (tipo === 'pix') {
        setCopiadoPix(true);
        setTimeout(() => setCopiadoPix(false), 2500);
      } else {
        setCopiadoLink(true);
        setTimeout(() => setCopiadoLink(false), 2500);
      }
    } catch {
      // ignore
    }
  };

  const registrarApoioPublico = async (e) => {
    e.preventDefault();
    if (!vaquinha) return;
    if (valorPixFinal <= 0) return setErro('Informe o valor doado via PIX.');
    setEnviandoApoio(true);
    setErro('');
    try {
      const txid = gerarTxIdSocial('MIBVAQ');
      const { data, error } = await supabase
        .from('social_doacoes')
        .insert([{
          vaquinha_id: vaquinha.id,
          doador_nome: anonimo ? 'Anônimo' : (doadorNome.trim() || 'Apoiador MIB'),
          doador_telefone: doadorTel.trim(),
          anonimo,
          tipo_doacao: 'dinheiro',
          valor: Math.round(valorPixFinal * 100) / 100,
          forma_pagamento: 'pix',
          status: 'pendente',
          mensagem_apoio: mensagem.trim(),
          codigo_pix_txid: txid
        }])
        .select('*')
        .single();
      if (error) throw error;
      setComprovanteGerado(data);
      setDoacoesPublicas((prev) => [data, ...prev]);
      setMensagem('');
    } catch (err) {
      setErro(err?.message || 'Erro ao registrar apoio.');
    } finally {
      setEnviandoApoio(false);
    }
  };

  const registrarDoacaoItemPublica = async (e) => {
    e.preventDefault();
    if (!itemDesc.trim()) return setErro('Descreva o item que deseja doar.');
    setEnviandoApoio(true);
    setErro('');
    try {
      const { data, error } = await supabase
        .from('social_doacoes')
        .insert([{
          tipo_acao_id: itemTipoId || null,
          doador_nome: doadorNome.trim() || 'Apoiador',
          doador_telefone: doadorTel.trim(),
          anonimo: false,
          tipo_doacao: 'item',
          valor: 0,
          descricao_item: itemDesc.trim(),
          quantidade_item: parseFloat(String(itemQtd).replace(',', '.')) || 1,
          forma_pagamento: 'entrega_fisica',
          status: 'pendente',
          mensagem_apoio: mensagem.trim()
        }])
        .select('*')
        .single();
      if (error) throw error;
      setComprovanteGerado(data);
      setItemDesc('');
      setMensagem('');
    } catch (err) {
      setErro(err?.message || 'Erro ao registrar doação de item.');
    } finally {
      setEnviandoApoio(false);
    }
  };

  const confirmarRecebimentoEntrega = async (e) => {
    e.preventDefault();
    if (!entrega) return;
    if (!nomeConfirmacao.trim()) return setErro('Informe seu nome para confirmar o recebimento.');
    setConfirmandoEntrega(true);
    setErro('');
    try {
      const agora = new Date().toISOString();
      const { data, error } = await supabase
        .from('social_acoes_entregas')
        .update({
          status: 'entregue',
          data_entrega: agora,
          confirmado_por: nomeConfirmacao.trim(),
          observacao_confirmacao: obsConfirmacao.trim(),
          confirmado_em: agora
        })
        .eq('token_confirmacao', entrega.token_confirmacao)
        .select('*')
        .single();
      if (error) throw error;
      setEntrega(data);
    } catch (err) {
      setErro(err?.message || 'Não foi possível confirmar o recebimento.');
    } finally {
      setConfirmandoEntrega(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b1329] text-slate-800 dark:text-slate-100">
      {/* Topbar Pública */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#111b33]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-[#233252]">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20">
              <HeartHandshake size={20} />
            </div>
            <div>
              <p className="text-xs font-black tracking-tight text-slate-900 dark:text-white leading-none">
                MIB Social
              </p>
              <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-0.5">
                <ShieldCheck size={11} /> Ação Social Verificada • MIB Church
              </p>
            </div>
          </div>

          <a
            href="/doar-social"
            className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold hover:bg-emerald-100 transition"
          >
            Ver Campanhas
          </a>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 sm:py-8">
        {carregando ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 size={28} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Carregando campanha solidária...</p>
          </div>
        ) : erro && !vaquinha && !entrega && !doacaoRecibo && mode !== 'doar-social' ? (
          <div className="max-w-md mx-auto p-6 rounded-3xl bg-white dark:bg-[#17223b] border border-rose-200 dark:border-rose-800 text-center space-y-3">
            <AlertCircle size={32} className="mx-auto text-rose-500" />
            <h2 className="font-black text-base">{erro}</h2>
            <a href="/doar-social" className="inline-block px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
              Ir para o Portal de Doações
            </a>
          </div>
        ) : null}

        {/* ================================================================ */}
        {/* MODO 1: PÁGINA PÚBLICA DA VAQUINHA (Vakinha / GoFundMe Style)    */}
        {/* ================================================================ */}
        {!carregando && mode === 'vaquinha' && vaquinha && (() => {
          const pct = calcularProgresso(vaquinha.valor_arrecadado, vaquinha.meta_valor);
          const dias = calcularDiasRestantes(vaquinha.data_limite);
          const urg = URGENCIA_CONFIG[vaquinha.urgencia] || URGENCIA_CONFIG.normal;
          const linkAtual = getLinkPublicoVaquinha(vaquinha.slug);
          const atualizacoes = Array.isArray(vaquinha.atualizacoes_json) ? vaquinha.atualizacoes_json : [];

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Coluna Esquerda: História, Progresso, Transparência e Mural */}
              <div className="lg:col-span-7 space-y-5">
                <div className="rounded-3xl overflow-hidden bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-sm">
                  <div className={`min-h-[180px] p-6 relative flex flex-col justify-end bg-gradient-to-br ${vaquinha.urgencia === 'emergencia' ? 'from-rose-600 via-rose-500 to-orange-500' : 'from-emerald-600 via-teal-600 to-cyan-700'}`}>
                    {vaquinha.imagem_capa && (
                      <img src={vaquinha.imagem_capa} alt={vaquinha.titulo} className="absolute inset-0 w-full h-full object-cover opacity-35" />
                    )}
                    <div className="relative space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-xs text-white text-[10px] font-black uppercase tracking-wider">
                          {urg.label}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-white/20 text-white text-[10px] font-bold">
                          {vaquinha.categoria}
                        </span>
                      </div>
                      <h1 className="text-2xl sm:text-3xl font-black text-white leading-tight drop-shadow-xs">
                        {vaquinha.titulo}
                      </h1>
                    </div>
                  </div>

                  <div className="p-5 sm:p-6 space-y-4">
                    {/* Barra de Progresso */}
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                            {formatarMoedaBRL(vaquinha.valor_arrecadado)}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            arrecadados da meta de <strong>{formatarMoedaBRL(vaquinha.meta_valor)}</strong>
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-black text-slate-800 dark:text-white">{pct}%</p>
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            {doacoesPublicas.length} apoio(s){dias !== null && dias >= 0 ? ` • ${dias}d restantes` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="w-full h-3.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className={`h-full rounded-full bg-gradient-to-r ${urg.bar} transition-all duration-700`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    {/* Botões Compartilhar */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          abrirWhatsAppCompartilhar(
                            `❤️ *${vaquinha.titulo}* — MIB Social\n${vaquinha.resumo ? vaquinha.resumo + '\n\n' : ''}Já alcançamos ${pct}% da meta! Você também pode abençoar via PIX:\n${getLinkCompartilhamentoOG(vaquinha.slug)}`
                          )
                        }
                        className="flex-1 min-w-[140px] py-2.5 px-3.5 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Share2 size={15} /> WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => abrirFacebookCompartilhar(getLinkCompartilhamentoOG(vaquinha.slug), vaquinha.titulo)}
                        className="py-2.5 px-3.5 rounded-xl bg-[#1877F2] hover:bg-[#1465d1] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        Facebook
                      </button>
                      <button
                        type="button"
                        onClick={() => setKitMidiasAberto(true)}
                        className="py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 hover:opacity-95 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        Arte Instagram
                      </button>
                      <button
                        type="button"
                        onClick={() => copiar(getLinkCompartilhamentoOG(vaquinha.slug), 'link')}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {copiadoLink ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                        <span>{copiadoLink ? 'Copiado!' : 'Link'}</span>
                      </button>
                    </div>

                    {/* História */}
                    <div className="pt-3 border-t border-slate-100 dark:border-[#2b3954] space-y-2">
                      <h2 className="text-sm font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Sobre esta causa
                      </h2>
                      {vaquinha.resumo && (
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{vaquinha.resumo}</p>
                      )}
                      <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                        {vaquinha.historia || 'Campanha solidária oficial da Ação Social MIB Church. Todo valor arrecadado é destinado integralmente ao atendimento desta necessidade.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Atualizações / Prestação de Contas */}
                {atualizacoes.length > 0 && (
                  <div className="p-5 rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] space-y-3">
                    <h2 className="text-sm font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Prestação de Contas & Atualizações
                    </h2>
                    <div className="space-y-3">
                      {atualizacoes.map((at) => (
                        <div key={at.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-[#2b3954] space-y-1">
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            {at.autor} • {new Date(at.data).toLocaleDateString('pt-BR')}
                          </p>
                          <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line">{at.texto}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Mural de Apoio */}
                <div className="p-5 rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] space-y-3">
                  <h2 className="text-sm font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Heart size={14} className="text-rose-500" /> Mural de Apoiadores ({doacoesPublicas.length})
                  </h2>
                  {doacoesPublicas.length === 0 ? (
                    <p className="text-xs text-slate-500">Seja o primeiro a apoiar esta causa!</p>
                  ) : (
                    <div className="space-y-2.5">
                      {doacoesPublicas.map((d) => (
                        <div key={d.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 flex items-start justify-between gap-3">
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-extrabold text-slate-800 dark:text-white">
                              {d.anonimo ? 'Apoiador Anônimo' : d.doador_nome}
                            </p>
                            {d.mensagem_apoio && (
                              <p className="text-xs text-slate-600 dark:text-slate-300">“{d.mensagem_apoio}”</p>
                            )}
                            <p className="text-[10px] text-slate-400">{new Date(d.criado_em).toLocaleDateString('pt-BR')}</p>
                          </div>
                          <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                            {formatarMoedaBRL(d.valor)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Coluna Direita: Painel PIX Interativo + Registro de Apoio */}
              <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
                <div className="p-5 rounded-3xl bg-white dark:bg-[#17223b] border border-emerald-200 dark:border-emerald-800/60 shadow-lg space-y-4">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                      <QrCode size={18} />
                    </div>
                    <div>
                      <h2 className="font-black text-sm text-slate-900 dark:text-white">Apoiar Agora via PIX</h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Escolha o valor e escaneie ou copie o código</p>
                    </div>
                  </div>

                  {/* Presets de valor */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {PRESETS_PIX.map((v) => {
                      const ativo = valorCustom === '' && valorApoio === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            setValorCustom('');
                            setValorApoio(v);
                          }}
                          className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                            ativo
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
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
                    value={valorCustom}
                    onChange={(e) => setValorCustom(e.target.value)}
                    placeholder="Ou digite outro valor em R$..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold outline-none"
                  />

                  {/* QR Code */}
                  {payloadPix && (
                    <div className="flex flex-col items-center p-4 rounded-2xl bg-slate-50 dark:bg-[#0d162c] border border-slate-200/80 dark:border-[#2b3954] space-y-2.5">
                      <div className="p-3 bg-white rounded-2xl shadow-sm">
                        <QRCodeCanvas value={payloadPix} size={185} level="M" />
                      </div>
                      <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                        {valorPixFinal > 0 ? formatarMoedaBRL(valorPixFinal) : 'Valor livre'}
                      </p>
                      <button
                        type="button"
                        onClick={() => copiar(payloadPix, 'pix')}
                        className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {copiadoPix ? <Check size={15} /> : <Copy size={15} />}
                        <span>{copiadoPix ? 'PIX Copia e Cola Copiado!' : 'Copiar PIX Copia e Cola'}</span>
                      </button>
                      <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 text-center break-all">
                        Chave: {vaquinha.chave_pix} • {vaquinha.nome_recebedor_pix || 'MIB CHURCH'}
                      </p>
                    </div>
                  )}

                  {/* Formulário "Já fiz o PIX" */}
                  {comprovanteGerado ? (
                    <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2 text-center">
                      <CheckCircle2 size={28} className="mx-auto text-emerald-600 dark:text-emerald-400" />
                      <h3 className="font-black text-sm text-emerald-800 dark:text-emerald-200">
                        Muito obrigado pelo seu apoio!
                      </h3>
                      <p className="text-xs text-emerald-700 dark:text-emerald-300">
                        Sua doação de <strong>{formatarMoedaBRL(comprovanteGerado.valor)}</strong> foi registrada e entrará no saldo oficial assim que a equipe confirmar o PIX.
                      </p>
                      <a
                        href={getLinkComprovanteDoacao(comprovanteGerado.token_comprovante)}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 underline"
                      >
                        Abrir meu comprovante →
                      </a>
                    </div>
                  ) : (
                    <form onSubmit={registrarApoioPublico} className="pt-3 border-t border-slate-100 dark:border-[#2b3954] space-y-2.5">
                      <p className="text-xs font-black text-slate-700 dark:text-slate-200">
                        Já fez o PIX? Registre seu apoio e deixe uma mensagem:
                      </p>
                      {erro && <p className="text-xs font-bold text-rose-600">{erro}</p>}
                      <input
                        value={doadorNome}
                        onChange={(e) => setDoadorNome(e.target.value)}
                        disabled={anonimo}
                        placeholder="Seu nome (opcional)"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none disabled:opacity-50"
                      />
                      <input
                        value={doadorTel}
                        onChange={(e) => setDoadorTel(e.target.value)}
                        placeholder="Seu WhatsApp (opcional, para recibo)"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                      />
                      <textarea
                        rows={2}
                        value={mensagem}
                        onChange={(e) => setMensagem(e.target.value)}
                        placeholder="Deixe uma palavra de fé ou carinho..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none resize-none"
                      />
                      <label className="flex items-center gap-2 text-[11px] font-bold text-slate-500 cursor-pointer">
                        <input type="checkbox" checked={anonimo} onChange={(e) => setAnonimo(e.target.checked)} className="accent-emerald-600" />
                        <span>Doar de forma anônima</span>
                      </label>
                      <button
                        type="submit"
                        disabled={enviandoApoio}
                        className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:opacity-95 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {enviandoApoio ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                        <span>Confirmar que fiz o PIX</span>
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ================================================================ */}
        {/* MODO 2: PORTAL PÚBLICO DE DOAÇÕES (/doar-social)                 */}
        {/* ================================================================ */}
        {!carregando && mode === 'doar-social' && (
          <div className="space-y-8">
            <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 text-white shadow-xl space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-[11px] font-black uppercase tracking-wider">
                <HeartHandshake size={14} /> MIB Church • Ação Social
              </span>
              <h1 className="text-2xl sm:text-3xl font-black leading-tight">
                Juntos podemos transformar vidas na nossa cidade
              </h1>
              <p className="text-xs sm:text-sm text-emerald-50/90 max-w-2xl">
                Escolha uma vaquinha emergencial para apoiar via PIX com transparência total, ou ofereça alimentos, roupas e medicamentos para as famílias assistidas.
              </p>
            </div>

            {/* Vaquinhas Ativas */}
            <section className="space-y-4">
              <h2 className="text-base font-black text-slate-800 dark:text-white">
                Vaquinhas & Campanhas Ativas ({vaquinhasAtivas.length})
              </h2>
              {vaquinhasAtivas.length === 0 ? (
                <div className="p-6 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-xs text-slate-500">
                  Nenhuma vaquinha pública ativa no momento. Você ainda pode registrar uma doação de itens abaixo!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {vaquinhasAtivas.map((v) => {
                    const pct = calcularProgresso(v.valor_arrecadado, v.meta_valor);
                    const urg = URGENCIA_CONFIG[v.urgencia] || URGENCIA_CONFIG.normal;
                    return (
                      <div key={v.id} className="p-5 rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-xs space-y-3 flex flex-col">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${urg.badge}`}>
                            {urg.label}
                          </span>
                          <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">{pct}%</span>
                        </div>
                        <h3 className="font-black text-base text-slate-800 dark:text-white">{v.titulo}</h3>
                        {v.resumo && <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{v.resumo}</p>}
                        <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className={`h-full rounded-full bg-gradient-to-r ${urg.bar}`} style={{ width: `${pct}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-black text-slate-800 dark:text-white">{formatarMoedaBRL(v.valor_arrecadado)}</span>
                          <span className="text-slate-500">Meta: {formatarMoedaBRL(v.meta_valor)}</span>
                        </div>
                        <a
                          href={getLinkPublicoVaquinha(v.slug)}
                          className="mt-auto w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition"
                        >
                          <span>Apoiar via PIX</span> <ArrowRight size={14} />
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Doação de Itens Físicos */}
            <section className="p-6 rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-xs space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400">
                  <Package size={20} />
                </div>
                <div>
                  <h2 className="font-black text-base text-slate-800 dark:text-white">Quero Doar Alimentos, Roupas ou Itens</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Informe o que deseja doar e nossa equipe combinará a entrega ou retirada.</p>
                </div>
              </div>

              {comprovanteGerado ? (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2">
                  <CheckCircle2 size={28} className="mx-auto text-emerald-600" />
                  <p className="font-black text-sm text-emerald-800 dark:text-emerald-200">Doação registrada com sucesso! Muito obrigado!</p>
                  <a href={getLinkComprovanteDoacao(comprovanteGerado.token_comprovante)} className="text-xs font-bold underline text-emerald-700 dark:text-emerald-300">
                    Ver comprovante →
                  </a>
                </div>
              ) : (
                <form onSubmit={registrarDoacaoItemPublica} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input value={doadorNome} onChange={(e) => setDoadorNome(e.target.value)} placeholder="Seu nome *" required className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none" />
                  <input value={doadorTel} onChange={(e) => setDoadorTel(e.target.value)} placeholder="Seu WhatsApp *" required className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none" />
                  <select value={itemTipoId} onChange={(e) => setItemTipoId(e.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none">
                    <option value="">Categoria da doação (opcional)</option>
                    {tiposAcao.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                  </select>
                  <div className="flex gap-2">
                    <input value={itemDesc} onChange={(e) => setItemDesc(e.target.value)} placeholder="O que você vai doar? (Ex: Cesta básica)" required className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none" />
                    <input type="number" min="1" value={itemQtd} onChange={(e) => setItemQtd(e.target.value)} className="w-20 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs outline-none" />
                  </div>
                  <button type="submit" disabled={enviandoApoio} className="sm:col-span-2 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
                    {enviandoApoio ? <Loader2 size={15} className="animate-spin" /> : <Gift size={15} />}
                    <span>Registrar Minha Doação de Itens</span>
                  </button>
                </form>
              )}
            </section>
          </div>
        )}

        {/* ================================================================ */}
        {/* MODO 3: CONFIRMAÇÃO DE ENTREGA / COMPROVANTE DE DOAÇÃO           */}
        {/* ================================================================ */}
        {!carregando && mode === 'confirmar-social' && entrega && (
          <div className="max-w-lg mx-auto p-6 rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-lg space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <FileCheck2 size={24} />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                  Confirmação de Ação Social
                </p>
                <h1 className="font-black text-lg text-slate-900 dark:text-white">{entrega.titulo}</h1>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 text-xs space-y-1.5">
              <p><strong>Quantidade:</strong> {entrega.quantidade} {entrega.unidade}</p>
              <p><strong>Data Prevista:</strong> {entrega.data_prevista ? new Date(`${entrega.data_prevista}T00:00:00`).toLocaleDateString('pt-BR') : '-'}</p>
              {entrega.responsavel && <p><strong>Responsável:</strong> {entrega.responsavel}</p>}
              {entrega.descricao && <p><strong>Detalhes:</strong> {entrega.descricao}</p>}
            </div>

            {entrega.status === 'entregue' ? (
              <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2">
                <CheckCircle2 size={34} className="mx-auto text-emerald-600 dark:text-emerald-400" />
                <h2 className="font-black text-base text-emerald-800 dark:text-emerald-200">Recebimento Confirmado!</h2>
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  Confirmado por <strong>{entrega.confirmado_por || 'Beneficiário'}</strong> em{' '}
                  {entrega.confirmado_em ? new Date(entrega.confirmado_em).toLocaleString('pt-BR') : 'hoje'}.
                </p>
                {entrega.observacao_confirmacao && (
                  <p className="text-xs italic text-emerald-700/80 dark:text-emerald-300/80">“{entrega.observacao_confirmacao}”</p>
                )}
              </div>
            ) : (
              <form onSubmit={confirmarRecebimentoEntrega} className="space-y-3">
                {erro && <p className="text-xs font-bold text-rose-600">{erro}</p>}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Seu Nome Completo *</label>
                  <input value={nomeConfirmacao} onChange={(e) => setNomeConfirmacao(e.target.value)} placeholder="Nome de quem recebeu" required className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Observação (opcional)</label>
                  <textarea rows={2} value={obsConfirmacao} onChange={(e) => setObsConfirmacao(e.target.value)} placeholder="Tudo certo, Deus abençoe!" className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none resize-none" />
                </div>
                <button type="submit" disabled={confirmandoEntrega} className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
                  {confirmandoEntrega ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  <span>Confirmar Recebimento Agora</span>
                </button>
              </form>
            )}
          </div>
        )}

        {!carregando && mode === 'confirmar-social' && doacaoRecibo && (
          <div className="max-w-lg mx-auto p-6 rounded-3xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] shadow-lg space-y-5 text-center">
            {doacaoRecibo.status === 'confirmada' ? (
              <CheckCircle2 size={42} className="mx-auto text-emerald-500" />
            ) : (
              <Clock size={42} className="mx-auto text-amber-500" />
            )}
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">
                Comprovante de Doação • MIB Social
              </p>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {doacaoRecibo.tipo_doacao === 'dinheiro'
                  ? formatarMoedaBRL(doacaoRecibo.valor)
                  : `${doacaoRecibo.quantidade_item}x ${doacaoRecibo.descricao_item}`}
              </h1>
              <span className={`inline-block mt-2 text-xs font-black uppercase px-3 py-1 rounded-full ${doacaoRecibo.status === 'confirmada' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'}`}>
                {doacaoRecibo.status === 'confirmada' ? '✓ Doação Confirmada' : '⏳ Aguardando Confirmação'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 text-xs text-left space-y-1.5">
              <p><strong>Doador:</strong> {doacaoRecibo.anonimo ? 'Anônimo' : doacaoRecibo.doador_nome}</p>
              <p><strong>Forma:</strong> {String(doacaoRecibo.forma_pagamento || 'PIX').toUpperCase()}</p>
              <p><strong>Data:</strong> {new Date(doacaoRecibo.criado_em).toLocaleString('pt-BR')}</p>
              {doacaoRecibo.codigo_pix_txid && <p><strong>Código:</strong> <span className="font-mono">{doacaoRecibo.codigo_pix_txid}</span></p>}
              {doacaoRecibo.mensagem_apoio && <p><strong>Mensagem:</strong> “{doacaoRecibo.mensagem_apoio}”</p>}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              “Quem se compadece do pobre empresta ao Senhor, e este lhe retribuirá o benefício.” (Pv 19:17)
            </p>
          </div>
        )}
      </main>

      <ModalKitMidiasSociais
        aberto={kitMidiasAberto}
        onFechar={() => setKitMidiasAberto(false)}
        vaquinha={vaquinha}
      />
    </div>
  );
}
