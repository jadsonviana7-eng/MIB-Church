import { useState, useMemo, useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  QrCode,
  Copy,
  Check,
  Download,
  Share2,
  X,
  ExternalLink,
  HeartHandshake
} from 'lucide-react';
import {
  gerarPayloadPixSocial,
  formatarMoedaBRL,
  getLinkPublicoVaquinha,
  abrirWhatsAppCompartilhar
} from './socialUtils';

const VALORES_SUGERIDOS = [0, 20, 50, 100, 200];

export default function ModalPixQRCode({
  aberto,
  onFechar,
  titulo = 'Doação Ação Social',
  chavePix = '',
  nomeRecebedor = 'MIB CHURCH',
  cidade = 'GARANHUNS',
  slugVaquinha = '',
  descricaoPix = 'ACAO SOCIAL MIB'
}) {
  const [valorSelecionado, setValorSelecionado] = useState(0);
  const [valorCustom, setValorCustom] = useState('');
  const [copiadoPix, setCopiadoPix] = useState(false);
  const [copiadoLink, setCopiadoLink] = useState(false);
  const qrWrapRef = useRef(null);

  const valorFinal = useMemo(() => {
    if (valorCustom !== '') {
      const n = parseFloat(String(valorCustom).replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    return valorSelecionado;
  }, [valorSelecionado, valorCustom]);

  const payloadPix = useMemo(() => {
    if (!chavePix) return '';
    return gerarPayloadPixSocial({
      chave: chavePix,
      nome: nomeRecebedor || 'MIB CHURCH',
      cidade: cidade || 'GARANHUNS',
      valor: valorFinal,
      descricao: descricaoPix || titulo
    });
  }, [chavePix, nomeRecebedor, cidade, valorFinal, descricaoPix, titulo]);

  if (!aberto) return null;

  const linkPublico = slugVaquinha ? getLinkPublicoVaquinha(slugVaquinha) : '';

  const copiarTexto = async (texto, tipo) => {
    if (!texto) return;
    try {
      await navigator.clipboard.writeText(texto);
      if (tipo === 'pix') {
        setCopiadoPix(true);
        setTimeout(() => setCopiadoPix(false), 2500);
      } else {
        setCopiadoLink(true);
        setTimeout(() => setCopiadoLink(false), 2500);
      }
    } catch {
      // Fallback
    }
  };

  const baixarQRCodePNG = () => {
    const canvas = qrWrapRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `qrcode-pix-${(slugVaquinha || 'acao-social').replace(/[^a-z0-9-]/gi, '')}.png`;
    a.click();
  };

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={`QR Code PIX — ${titulo}`}
    >
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="shrink-0 p-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 backdrop-blur-xs shrink-0">
              <QrCode size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-emerald-100">
                QR Code PIX Oficial
              </p>
              <h3 className="font-bold text-sm truncate">{titulo}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar modal PIX"
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!chavePix ? (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs font-semibold text-center">
              Nenhuma chave PIX cadastrada para esta campanha. Edite a campanha e informe a chave PIX para gerar o QR Code.
            </div>
          ) : (
            <>
              {/* Seletor rápido de valor */}
              <div className="space-y-2">
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Definir valor no QR Code (opcional)
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {VALORES_SUGERIDOS.map((v) => {
                    const ativo = valorCustom === '' && valorSelecionado === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => {
                          setValorCustom('');
                          setValorSelecionado(v);
                        }}
                        className={`py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
                          ativo
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                        }`}
                      >
                        {v === 0 ? 'Livre' : `R$${v}`}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={valorCustom}
                  onChange={(e) => setValorCustom(e.target.value)}
                  placeholder="Ou digite outro valor em R$ (ex: 75,00)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              {/* QR Code Card */}
              <div className="flex flex-col items-center justify-center p-5 rounded-3xl bg-slate-50 dark:bg-[#0d162c] border border-slate-200/80 dark:border-[#2b3954] space-y-3">
                <div
                  ref={qrWrapRef}
                  className="p-3.5 rounded-2xl shadow-md border border-slate-200"
                  style={{ backgroundColor: '#ffffff' }}
                >
                  <QRCodeCanvas
                    value={payloadPix}
                    size={220}
                    level="M"
                    marginSize={4}
                    bgColor="#ffffff"
                    fgColor="#000000"
                  />
                </div>
                <div className="text-center">
                  <p className="text-sm font-black text-emerald-700 dark:text-emerald-400">
                    {valorFinal > 0 ? formatarMoedaBRL(valorFinal) : 'Valor livre no app do banco'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Recebedor: <strong>{nomeRecebedor || 'MIB CHURCH'}</strong>
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                    Chave: {chavePix}
                  </p>
                </div>
              </div>

              {/* Pix Copia e Cola */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  PIX Copia e Cola (BR Code)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={payloadPix}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 text-[11px] font-mono outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => copiarTexto(payloadPix, 'pix')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    {copiadoPix ? <Check size={15} /> : <Copy size={15} />}
                    <span>{copiadoPix ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              {/* Ações extras */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={baixarQRCodePNG}
                  className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Download size={15} />
                  <span>Baixar QR PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    abrirWhatsAppCompartilhar(
                      `❤️ *${titulo}* — MIB Social\n\n` +
                        (valorFinal > 0 ? `Valor sugerido: ${formatarMoedaBRL(valorFinal)}\n` : '') +
                        `Chave PIX: ${chavePix}\n` +
                        (linkPublico ? `\nApoie e acompanhe aqui:\n${linkPublico}` : `\nPIX Copia e Cola:\n${payloadPix}`)
                    )
                  }
                  className="py-2.5 px-3 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Share2 size={15} />
                  <span>WhatsApp</span>
                </button>
              </div>

              {linkPublico && (
                <div className="pt-1 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copiarTexto(linkPublico, 'link')}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-blue-100 dark:hover:bg-blue-950/60 transition cursor-pointer"
                  >
                    {copiadoLink ? <Check size={14} /> : <HeartHandshake size={14} />}
                    <span>{copiadoLink ? 'Link da Vaquinha Copiado!' : 'Copiar Link Público da Vaquinha'}</span>
                  </button>
                  <a
                    href={linkPublico}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Abrir página pública"
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-blue-600 transition"
                  >
                    <ExternalLink size={15} />
                  </a>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
