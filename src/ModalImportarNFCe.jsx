import { useState, useEffect, useRef, useMemo } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { consultarNFCe, parseNFeXML, lerCupomPorFotoIA, formatarCNPJ, sugerirCategoriaItem } from './nfceUtils';
import { InfoTooltipButton } from './ui';
import {
  QrCode,
  Link as LinkIcon,
  FileText,
  Camera,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Plus,
  Trash2,
  Layers,
  ListChecks,
  Sparkles,
  Image as ImageIcon
} from 'lucide-react';

function comprimirImagemParaBase64(file, maxDim = 1600, quality = 0.86) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido ou corrompido.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({
          base64: dataUrl.split(',')[1] || '',
          mimeType: 'image/jpeg',
          previewUrl: dataUrl
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function encontrarCategoriaId(categorias, palavraChave) {
  if (!palavraChave || !Array.isArray(categorias) || categorias.length === 0) return '';
  const alvo = String(palavraChave)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const encontrada = categorias.find((c) =>
    String(c.nome || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .includes(alvo)
  );
  return encontrada ? String(encontrada.id) : '';
}

function calcularLiquido(qtd, unit, desc) {
  const q = parseFloat(String(qtd).replace(',', '.')) || 0;
  const u = parseFloat(String(unit).replace(',', '.')) || 0;
  const d = parseFloat(String(desc).replace(',', '.')) || 0;
  return Math.max(0, Math.round((q * u - d) * 100) / 100);
}

export default function ModalImportarNFCe({
  onFechar,
  onImportar,
  onImportarLote,
  categorias = [],
  contas = []
}) {
  const [abaAtiva, setAbaAtiva] = useState('link'); // 'link', 'camera', 'foto', 'xml'
  const [urlLink, setUrlLink] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [importandoLote, setImportandoLote] = useState(false);
  const [erro, setErro] = useState('');
  const [notaProcessada, setNotaProcessada] = useState(null);
  const [cameraIniciada, setCameraIniciada] = useState(false);
  const [fotoPreview, setFotoPreview] = useState('');

  // Modo de importação: 'itens' (1 despesa por produto) ou 'consolidado' (1 única despesa)
  const [modoImportacao, setModoImportacao] = useState('itens');
  const [itensRevisao, setItensRevisao] = useState([]);
  const [dataLote, setDataLote] = useState(() => new Date().toISOString().split('T')[0]);
  const [contaIdLote, setContaIdLote] = useState('');
  const [categoriaPadraoLote, setCategoriaPadraoLote] = useState('');
  const [statusLote, setStatusLote] = useState('pago');

  const html5QrCodeRef = useRef(null);
  const isStartingRef = useRef(false);
  const isStoppingRef = useRef(false);

  const categoriasDespesa = useMemo(() => {
    return (categorias || []).filter((c) => !c.tipo || c.tipo === 'despesa' || c.tipo === 'ambos');
  }, [categorias]);

  // Inicializa revisão de itens quando uma nota é processada
  useEffect(() => {
    if (!notaProcessada) {
      setItensRevisao([]);
      return;
    }

    if (notaProcessada.data) setDataLote(notaProcessada.data);
    if (!contaIdLote && contas?.length > 0) {
      setContaIdLote(String(contas[0].id));
    }

    const catGeralId = encontrarCategoriaId(categoriasDespesa, notaProcessada.categoriaSugerida);
    setCategoriaPadraoLote(catGeralId);

    if (notaProcessada.itens?.length > 0) {
      setModoImportacao(onImportarLote ? 'itens' : 'consolidado');
      setItensRevisao(
        notaProcessada.itens.map((item, idx) => {
          const catItemId = encontrarCategoriaId(
            categoriasDespesa,
            item.categoriaSugerida || sugerirCategoriaItem(item.descricao)
          );
          return {
            uid: `${Date.now()}-${idx}`,
            selecionado: true,
            descricao: item.descricao || `Item ${idx + 1}`,
            quantidade: String(item.quantidade ?? 1),
            unidade: item.unidade || 'UN',
            valorUnitario: String(item.valorUnitario ?? 0),
            desconto: String(item.desconto ?? 0),
            valorTotal: item.valorTotal != null
              ? Number(item.valorTotal)
              : calcularLiquido(item.quantidade ?? 1, item.valorUnitario ?? 0, item.desconto ?? 0),
            categoria_id: catItemId || catGeralId || ''
          };
        })
      );
    } else {
      setModoImportacao('consolidado');
      setItensRevisao([]);
    }
  }, [notaProcessada]);

  // Parar scanner de forma segura
  const pararScanner = async () => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;
    try {
      if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
        await html5QrCodeRef.current.stop();
      }
    } catch {
      // Ignora erro de transição concorrente
    } finally {
      isStoppingRef.current = false;
      setCameraIniciada(false);
    }
  };

  // Iniciar scanner de forma segura
  const iniciarScanner = async () => {
    if (isStartingRef.current || isStoppingRef.current) return;
    isStartingRef.current = true;
    setErro('');
    try {
      if (!html5QrCodeRef.current) {
        html5QrCodeRef.current = new Html5Qrcode('qr-reader-container');
      }

      const qrCodeSuccessCallback = async (decodedText) => {
        await pararScanner();
        await processarConsulta(decodedText);
      };

      const config = { fps: 10, qrbox: { width: 250, height: 250 } };
      await html5QrCodeRef.current.start(
        { facingMode: 'environment' },
        config,
        qrCodeSuccessCallback
      );
      setCameraIniciada(true);
    } catch (err) {
      console.warn('Erro ao iniciar câmera:', err);
      if (!String(err).includes('transition')) {
        setErro('Não foi possível acessar a câmera do dispositivo. Verifique as permissões ou utilize a aba "Colar Link / Chave".');
      }
    } finally {
      isStartingRef.current = false;
    }
  };

  useEffect(() => {
    if (abaAtiva === 'camera' && !notaProcessada) {
      const timer = setTimeout(() => {
        iniciarScanner();
      }, 200);
      return () => {
        clearTimeout(timer);
        pararScanner();
      };
    } else {
      pararScanner();
    }
  }, [abaAtiva, notaProcessada]);

  async function processarConsulta(urlOuChave) {
    if (!urlOuChave || !urlOuChave.trim()) {
      setErro('Informe o link ou a chave de acesso de 44 dígitos da nota.');
      return;
    }

    setCarregando(true);
    setErro('');
    try {
      const dados = await consultarNFCe(urlOuChave);
      setNotaProcessada(dados);
    } catch (err) {
      const msg = err?.message || 'Erro ao consultar nota fiscal na SEFAZ.';
      if (!msg.includes('transition')) {
        setErro(msg);
      }
    } finally {
      setCarregando(false);
    }
  }

  function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setCarregando(true);
    setErro('');

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const xmlText = event.target.result;
        const dados = parseNFeXML(xmlText);
        setNotaProcessada(dados);
      } catch (err) {
        setErro(err.message || 'Erro ao processar arquivo XML.');
      } finally {
        setCarregando(false);
      }
    };
    reader.onerror = () => {
      setErro('Erro ao ler o arquivo.');
      setCarregando(false);
    };
    reader.readAsText(file);
  }

  async function handleFotoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setCarregando(true);
    setErro('');

    try {
      const { base64, mimeType, previewUrl } = await comprimirImagemParaBase64(file);
      setFotoPreview(previewUrl);
      const dados = await lerCupomPorFotoIA(base64, mimeType);
      setNotaProcessada(dados);
    } catch (err) {
      setErro(err?.message || 'Erro ao analisar a foto do cupom com IA.');
    } finally {
      setCarregando(false);
    }
  }

  const atualizarItem = (uid, campo, valor) => {
    setItensRevisao((prev) =>
      prev.map((it) => {
        if (it.uid !== uid) return it;
        const atualizado = { ...it, [campo]: valor };
        if (campo === 'quantidade' || campo === 'valorUnitario' || campo === 'desconto') {
          atualizado.valorTotal = calcularLiquido(
            atualizado.quantidade,
            atualizado.valorUnitario,
            atualizado.desconto
          );
        }
        return atualizado;
      })
    );
  };

  const adicionarItemManual = () => {
    setModoImportacao('itens');
    setItensRevisao((prev) => [
      ...prev,
      {
        uid: `${Date.now()}-${Math.random()}`,
        selecionado: true,
        descricao: '',
        quantidade: '1',
        unidade: 'UN',
        valorUnitario: '0',
        desconto: '0',
        valorTotal: 0,
        categoria_id: categoriaPadraoLote || ''
      }
    ]);
  };

  const removerItem = (uid) => {
    setItensRevisao((prev) => prev.filter((it) => it.uid !== uid));
  };

  const aplicarCategoriaPadraoATodos = (novaCatId) => {
    setCategoriaPadraoLote(novaCatId);
    if (!novaCatId) return;
    setItensRevisao((prev) => prev.map((it) => ({ ...it, categoria_id: novaCatId })));
  };

  const itensSelecionados = useMemo(
    () => itensRevisao.filter((it) => it.selecionado && String(it.descricao || '').trim()),
    [itensRevisao]
  );

  const totalSelecionado = useMemo(
    () => Math.round(itensSelecionados.reduce((acc, it) => acc + (Number(it.valorTotal) || 0), 0) * 100) / 100,
    [itensSelecionados]
  );

  async function handleConfirmarImportacao() {
    if (!notaProcessada) return;

    if (modoImportacao === 'itens' && onImportarLote) {
      if (itensSelecionados.length === 0) {
        setErro('Adicione ou selecione pelo menos 1 item com descrição preenchida para importar.');
        return;
      }

      setImportandoLote(true);
      setErro('');
      try {
        await onImportarLote(
          {
            data: dataLote || notaProcessada.data,
            conta_id: contaIdLote || null,
            status: statusLote,
            fornecedor: notaProcessada.fornecedor,
            numeroNota: notaProcessada.numeroNota,
            serie: notaProcessada.serie,
            chaveAcesso: notaProcessada.chaveAcesso,
            itens: itensSelecionados.map((it) => ({
              descricao: String(it.descricao).trim(),
              quantidade: parseFloat(String(it.quantidade).replace(',', '.')) || 1,
              unidade: it.unidade || 'UN',
              valorUnitario: parseFloat(String(it.valorUnitario).replace(',', '.')) || 0,
              desconto: parseFloat(String(it.desconto).replace(',', '.')) || 0,
              valorTotal: Math.round((Number(it.valorTotal) || 0) * 100) / 100,
              categoria_id: it.categoria_id || categoriaPadraoLote || null
            }))
          }
        );
        onFechar();
      } catch (err) {
        setErro(err?.message || 'Erro ao importar despesas em lote.');
      } finally {
        setImportandoLote(false);
      }
      return;
    }

    onImportar(notaProcessada);
    onFechar();
  }

  const mudarAba = async (novaAba) => {
    setErro('');
    if (abaAtiva === 'camera' && novaAba !== 'camera') {
      await pararScanner();
    }
    setAbaAtiva(novaAba);
  };

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-2 pb-4 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[85dvh] sm:max-h-[90vh]">
        {/* Header */}
        <div className="shrink-0 p-3.5 sm:p-4 bg-slate-900 dark:bg-[#1c2b4a] text-white flex items-center justify-between border-b border-transparent dark:border-[#2b3954]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-600/30 text-blue-400 rounded-xl border border-blue-500/30">
              <QrCode size={20} />
            </div>
            <div className="flex items-center gap-1.5">
              <h3 className="font-bold text-sm sm:text-base leading-tight">Importar Nota Fiscal (NFC-e / NF-e)</h3>
              <InfoTooltipButton
                texto="Leia o QR Code, cole o link/chave de 44 dígitos ou envie o XML para importar os itens da nota separados por linha ou consolidados."
                size={14}
                variant="onDark"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await pararScanner();
              onFechar();
            }}
            className="text-slate-400 hover:text-white p-2 text-xl font-bold transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Abas */}
        {!notaProcessada && (
          <div className="shrink-0 flex border-b border-slate-100 dark:border-[#2b3954] bg-slate-50/70 dark:bg-slate-900/60 px-4 pt-3 gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => mudarAba('link')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition border-b-2 whitespace-nowrap cursor-pointer ${
                abaAtiva === 'link'
                  ? 'bg-white dark:bg-[#17223b] border-blue-600 text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <LinkIcon size={16} /> Colar Link / Chave
            </button>
            <button
              type="button"
              onClick={() => mudarAba('camera')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition border-b-2 whitespace-nowrap cursor-pointer ${
                abaAtiva === 'camera'
                  ? 'bg-white dark:bg-[#17223b] border-blue-600 text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Camera size={16} /> Escanear QR Code
            </button>
            <button
              type="button"
              onClick={() => mudarAba('foto')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition border-b-2 whitespace-nowrap cursor-pointer ${
                abaAtiva === 'foto'
                  ? 'bg-white dark:bg-[#17223b] border-blue-600 text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles size={16} /> Foto do Cupom (IA)
            </button>
            <button
              type="button"
              onClick={() => mudarAba('xml')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition border-b-2 whitespace-nowrap cursor-pointer ${
                abaAtiva === 'xml'
                  ? 'bg-white dark:bg-[#17223b] border-blue-600 text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <FileText size={16} /> Arquivo XML
            </button>
          </div>
        )}

        {/* Conteúdo Principal */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {erro && (
            <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          {/* PREVIEW E REVISÃO DA NOTA PROCESSADA */}
          {notaProcessada ? (
            <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-200">
              {/* Resumo da Nota */}
              <div className="p-4 bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-extrabold text-sm">
                    <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    {notaProcessada.modoParcial
                      ? (notaProcessada.emContingencia ? 'Nota em Contingência Identificada!' : 'Chave de Acesso Identificada!')
                      : (notaProcessada.viaFotoIA ? 'Cupom Lido com Sucesso via IA!' : 'Nota Fiscal Identificada com Sucesso!')}
                  </div>
                  <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-100/90 dark:bg-emerald-900/60 px-2.5 py-1 rounded-full">
                    {itensRevisao.length > 0 ? `${itensRevisao.length} itens` : 'Chave 44 Dígitos'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
                  <div>
                    <span className="text-slate-400 block font-bold text-[10px] uppercase">Documento / Fornecedor</span>
                    <strong className="text-slate-900 dark:text-slate-100 text-sm block">{notaProcessada.descricaoSugerida}</strong>
                    {notaProcessada.fornecedor?.cnpj && (
                      <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                        CNPJ: {formatarCNPJ(notaProcessada.fornecedor.cnpj)}
                      </span>
                    )}
                  </div>
                  <div className="sm:text-right">
                    <span className="text-slate-400 block font-bold text-[10px] uppercase">Valor da Nota</span>
                    {notaProcessada.valorTotal > 0 ? (
                      <strong className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                        {notaProcessada.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </strong>
                    ) : (
                      <span className="text-xs text-amber-700 dark:text-amber-300 font-bold bg-amber-100/80 dark:bg-amber-950/60 px-2 py-0.5 rounded">
                        Informar valores abaixo
                      </span>
                    )}
                    {notaProcessada.descontoTotal > 0 && (
                      <span className="text-amber-600 dark:text-amber-400 block text-[11px] font-bold">
                        Desconto abatido nos itens: -{notaProcessada.descontoTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Seletor de Modo de Importação */}
              {onImportarLote && (
                <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-[#0b1329] border border-slate-200 dark:border-[#2b3954]">
                  <button
                    type="button"
                    onClick={() => setModoImportacao('itens')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      modoImportacao === 'itens'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-[#17223b]'
                    }`}
                  >
                    <ListChecks size={15} />
                    <span>Item por item ({itensSelecionados.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoImportacao('consolidado')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      modoImportacao === 'consolidado'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-[#17223b]'
                    }`}
                  >
                    <Layers size={15} />
                    <span>Despesa única consolidada</span>
                  </button>
                </div>
              )}

              {/* MODO ITEM POR ITEM: CONFIGURAÇÕES DO LOTE + LISTA EDITÁVEL */}
              {modoImportacao === 'itens' && onImportarLote ? (
                <div className="space-y-3">
                  {/* Campos compartilhados pelo lote */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-[#0b1329] border border-slate-200/80 dark:border-[#2b3954]">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 mb-1">Data</label>
                      <input
                        type="date"
                        value={dataLote}
                        onChange={(e) => setDataLote(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 mb-1">Conta / Caixa</label>
                      <select
                        value={contaIdLote}
                        onChange={(e) => setContaIdLote(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none"
                      >
                        <option value="">Selecione...</option>
                        {(contas || []).map((c) => (
                          <option key={c.id} value={c.id}>{c.nome}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 mb-1">Categoria Padrão</label>
                      <select
                        value={categoriaPadraoLote}
                        onChange={(e) => aplicarCategoriaPadraoATodos(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none"
                      >
                        <option value="">Por item / Sem cat.</option>
                        {categoriasDespesa.map((c) => (
                          <option key={c.id} value={c.id}>{c.nome}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 mb-1">Status</label>
                      <select
                        value={statusLote}
                        onChange={(e) => setStatusLote(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none"
                      >
                        <option value="pago">✓ Pago</option>
                        <option value="pendente">⏳ Pendente</option>
                      </select>
                    </div>
                  </div>

                  {/* Aviso se nota em contingência não retornou itens da SEFAZ */}
                  {notaProcessada.modoParcial && itensRevisao.length === 0 && (
                    <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                      <p className="font-bold">
                        {notaProcessada.motivoParcial || 'A SEFAZ não disponibilizou a lista de produtos automaticamente (nota em contingência ou protegida).'}
                      </p>
                      <p className="text-[11px] opacity-90">
                        Você pode ler todos os itens automaticamente pela <strong>Foto do Cupom (IA)</strong>, clicar em <strong>+ Adicionar Item</strong> abaixo, ou importar o arquivo <strong>.XML</strong>.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setNotaProcessada(null);
                          mudarAba('foto');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition shadow-xs cursor-pointer"
                      >
                        <Sparkles size={13} />
                        <span>Ler itens pela Foto do Cupom (IA)</span>
                      </button>
                    </div>
                  )}

                  {/* Cabeçalho da lista de itens */}
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Itens a Importar ({itensSelecionados.length}/{itensRevisao.length})
                    </h4>
                    <button
                      type="button"
                      onClick={adicionarItemManual}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-[11px] font-black hover:bg-blue-100 dark:hover:bg-blue-900/60 transition cursor-pointer"
                    >
                      <Plus size={14} /> Adicionar Item
                    </button>
                  </div>

                  {/* Lista editável de itens */}
                  {itensRevisao.length > 0 && (
                    <div className="max-h-64 overflow-y-auto space-y-2 pr-0.5">
                      {itensRevisao.map((item) => (
                        <div
                          key={item.uid}
                          className={`p-3 rounded-2xl border transition space-y-2 ${
                            item.selecionado
                              ? 'bg-white dark:bg-[#0b1329] border-slate-200 dark:border-[#2b3954]'
                              : 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-200/50 dark:border-slate-800 opacity-60'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={item.selecionado}
                              onChange={(e) => atualizarItem(item.uid, 'selecionado', e.target.checked)}
                              className="w-4 h-4 rounded accent-blue-600 cursor-pointer shrink-0"
                            />
                            <input
                              type="text"
                              value={item.descricao}
                              onChange={(e) => atualizarItem(item.uid, 'descricao', e.target.value)}
                              placeholder="Descrição do produto..."
                              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-slate-50/50 dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                            />
                            <button
                              type="button"
                              onClick={() => removerItem(item.uid)}
                              className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg transition cursor-pointer shrink-0"
                              title="Remover item"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pl-6">
                            <div>
                              <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Qtd ({item.unidade})</label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={item.quantidade}
                                onChange={(e) => atualizarItem(item.uid, 'quantidade', e.target.value)}
                                className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Unit. (R$)</label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={item.valorUnitario}
                                onChange={(e) => atualizarItem(item.uid, 'valorUnitario', e.target.value)}
                                className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Desc. (R$)</label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={item.desconto}
                                onChange={(e) => atualizarItem(item.uid, 'desconto', e.target.value)}
                                className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-amber-600 dark:text-amber-400 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Categoria</label>
                              <select
                                value={item.categoria_id}
                                onChange={(e) => atualizarItem(item.uid, 'categoria_id', e.target.value)}
                                className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-[11px] font-bold text-slate-700 dark:text-slate-200 outline-none"
                              >
                                <option value="">Sem categoria</option>
                                {categoriasDespesa.map((c) => (
                                  <option key={c.id} value={c.id}>{c.nome}</option>
                                ))}
                              </select>
                            </div>
                            <div className="col-span-2 sm:col-span-1 flex flex-col justify-center sm:items-end">
                              <span className="text-[9px] font-bold uppercase text-slate-400">Total Líq.</span>
                              <strong className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400">
                                {(Number(item.valorTotal) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                              </strong>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Resumo do total líquido selecionado */}
                  {itensSelecionados.length > 0 && (
                    <div className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-800/50 text-xs">
                      <span className="font-bold text-blue-900 dark:text-blue-200">
                        Total líquido ({itensSelecionados.length} {itensSelecionados.length === 1 ? 'despesa' : 'despesas'})
                      </span>
                      <strong className="text-base font-black text-blue-700 dark:text-blue-300">
                        {totalSelecionado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </strong>
                    </div>
                  )}
                </div>
              ) : (
                /* MODO CONSOLIDADO: PREVIEW SIMPLES */
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-[#2b3954] rounded-xl text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <p className="font-bold text-slate-700 dark:text-slate-200">Lançamento consolidado único:</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Os dados da nota e a lista de itens serão preenchidos nas anotações de uma única despesa.
                  </p>
                  {notaProcessada.chaveAcesso && (
                    <p className="font-mono text-[10px] break-all text-slate-400 pt-1">
                      Chave: {notaProcessada.chaveAcesso}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* ABA: LINK / CHAVE */}
              {abaAtiva === 'link' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                      Link da SEFAZ ou Chave de Acesso (44 dígitos, com ou sem espaços)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Ex: http://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=2626... ou 2626 1175 3153 3302..."
                      value={urlLink}
                      onChange={(e) => setUrlLink(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500/20 outline-none resize-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={carregando || !urlLink.trim()}
                    onClick={() => processarConsulta(urlLink)}
                    className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 cursor-pointer"
                  >
                    {carregando ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Consultando SEFAZ...</span>
                      </>
                    ) : (
                      <>
                        <span>Consultar e Importar Nota</span>
                        <ArrowRight size={16} />
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* ABA: CÂMERA (QR CODE) */}
              {abaAtiva === 'camera' && (
                <div className="space-y-3 text-center">
                  <div className="relative mx-auto w-full max-w-sm rounded-2xl overflow-hidden border-2 border-dashed border-blue-300 dark:border-blue-700 bg-slate-900 p-2 min-h-[260px] flex items-center justify-center">
                    <div id="qr-reader-container" className="w-full h-full" />
                    {!cameraIniciada && !carregando && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 gap-2 pointer-events-none">
                        <Camera size={32} className="opacity-60" />
                        <span className="text-xs font-bold">Iniciando câmera...</span>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Aponte a câmera para o <strong>QR Code</strong> impresso no cupom fiscal (NFC-e).
                  </p>
                </div>
              )}

              {/* ABA: FOTO DO CUPOM (IA) */}
              {abaAtiva === 'foto' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/50 text-xs text-blue-800 dark:text-blue-200 flex items-start gap-2.5">
                    <Sparkles size={16} className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                    <div>
                      <p className="font-bold">Ideal para notas em contingência ou cupons sem QR Code</p>
                      <p className="text-[11px] opacity-90 mt-0.5">
                        Tire uma foto nítida de frente para o cupom fiscal. A IA identifica cada produto, quantidade, valor unitário e descontos automaticamente.
                      </p>
                    </div>
                  </div>

                  {carregando ? (
                    <div className="flex flex-col items-center justify-center py-8 px-4 rounded-2xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-slate-900/50 gap-3 text-center">
                      {fotoPreview && (
                        <img
                          src={fotoPreview}
                          alt="Cupom sendo analisado"
                          className="h-32 w-auto rounded-xl object-contain border border-slate-200 dark:border-slate-700 opacity-80"
                        />
                      )}
                      <Loader2 size={26} className="animate-spin text-blue-600 dark:text-blue-400" />
                      <div>
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          Analisando cupom fiscal com IA...
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Extraindo itens, quantidades, valores unitários e descontos
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-blue-300 dark:border-blue-700/70 rounded-2xl cursor-pointer bg-blue-50/50 dark:bg-blue-950/20 hover:bg-blue-100/60 dark:hover:bg-blue-950/40 transition text-center gap-2">
                        <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-600/25">
                          <Camera size={24} />
                        </div>
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                          Tirar Foto do Cupom
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Abre a câmera traseira no celular
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleFotoUpload}
                          className="hidden"
                        />
                      </label>

                      <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl cursor-pointer bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition text-center gap-2">
                        <div className="w-12 h-12 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center">
                          <ImageIcon size={24} />
                        </div>
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                          Escolher Foto da Galeria
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          JPG, PNG ou WEBP do cupom
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleFotoUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* ABA: ARQUIVO XML */}
              {abaAtiva === 'xml' && (
                <div className="space-y-3">
                  <label className="flex flex-col items-center justify-center w-full h-44 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl cursor-pointer bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition">
                    <div className="flex flex-col items-center justify-center pt-5 pb-6 text-center px-4">
                      <FileText size={36} className="text-blue-500 mb-2" />
                      <p className="mb-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                        Clique para selecionar o arquivo .XML da NF-e / NFC-e
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Extrai automaticamente todos os produtos, quantidades, valores unitários e descontos
                      </p>
                    </div>
                    <input
                      type="file"
                      accept=".xml,text/xml,application/xml"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              )}
            </>
          )}
        </div>

        {/* Rodapé de Ações fixo fora da área de rolagem */}
        {notaProcessada && (
          <div className="shrink-0 p-3.5 sm:p-4 border-t border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] flex items-center gap-2">
            <button
              type="button"
              disabled={importandoLote}
              onClick={() => setNotaProcessada(null)}
              className="flex-1 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              ← Ler Outra Nota
            </button>
            <button
              type="button"
              disabled={importandoLote || (modoImportacao === 'itens' && onImportarLote && itensSelecionados.length === 0)}
              onClick={handleConfirmarImportacao}
              className="flex-[2] py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-black uppercase tracking-wider transition shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 cursor-pointer"
            >
              {importandoLote ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Importando...</span>
                </>
              ) : modoImportacao === 'itens' && onImportarLote ? (
                <>
                  <span>Importar {itensSelecionados.length} {itensSelecionados.length === 1 ? 'Despesa' : 'Despesas'}</span>
                  <ArrowRight size={16} />
                </>
              ) : (
                <>
                  <span>Preencher no Lançamento</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
