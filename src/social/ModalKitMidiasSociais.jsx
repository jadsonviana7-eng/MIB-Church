import { useState, useEffect, useMemo, useRef } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Download,
  Copy,
  Check,
  Share2,
  MessageCircle,
  Sparkles,
  Smartphone
} from 'lucide-react';

function IconInstagram({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function IconFacebook({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}
import {
  gerarPayloadPixSocial,
  formatarMoedaBRL,
  calcularProgresso,
  getLinkPublicoVaquinha,
  getLinkCompartilhamentoOG,
  abrirWhatsAppCompartilhar,
  abrirFacebookCompartilhar,
  URGENCIA_CONFIG
} from './socialUtils';

function wrapLines(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export default function ModalKitMidiasSociais({ aberto, onFechar, vaquinha }) {
  const [formato, setFormato] = useState('stories'); // 'stories' (1080x1920) | 'feed' (1080x1080)
  const [previewUrl, setPreviewUrl] = useState('');
  const [gerando, setGerando] = useState(false);
  const [copiadoLegenda, setCopiadoLegenda] = useState(false);
  const [copiadoLink, setCopiadoLink] = useState(false);
  const [legendaEditada, setLegendaEditada] = useState('');
  const blobRef = useRef(null);

  const linkPublico = vaquinha?.slug ? getLinkPublicoVaquinha(vaquinha.slug) : '';
  const linkOG = vaquinha?.slug ? getLinkCompartilhamentoOG(vaquinha.slug) : '';
  const pct = vaquinha ? calcularProgresso(vaquinha.valor_arrecadado, vaquinha.meta_valor) : 0;

  const legendaPadrao = useMemo(() => {
    if (!vaquinha) return '';
    const emoji = vaquinha.urgencia === 'emergencia' ? '🚨❤️' : '💚🙏';
    return (
      `${emoji} *${vaquinha.titulo}* — Ação Social MIB Church\n\n` +
      (vaquinha.resumo ? `${vaquinha.resumo}\n\n` : '') +
      `🎯 Meta: ${formatarMoedaBRL(vaquinha.meta_valor)} (${pct}% alcançado)\n` +
      (vaquinha.chave_pix ? `🔑 Chave PIX: ${vaquinha.chave_pix}\n` : '') +
      `🔗 Apoie ou acompanhe aqui: ${linkOG || linkPublico}\n\n` +
      `Qualquer valor faz diferença — e compartilhar este post já ajuda muito! 🙌\n` +
      `#MIBChurch #AcaoSocial #Solidariedade #VaquinhaSolidaria`
    );
  }, [vaquinha, pct, linkOG, linkPublico]);

  useEffect(() => {
    if (aberto && vaquinha) {
      setLegendaEditada(legendaPadrao);
    }
  }, [aberto, vaquinha, legendaPadrao]);

  useEffect(() => {
    if (!aberto || !vaquinha) return;
    let cancelado = false;

    const renderArt = async () => {
      setGerando(true);
      try {
        const isStories = formato === 'stories';
        const W = 1080;
        const H = isStories ? 1920 : 1080;
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');

        // Fundo gradiente vibrante
        const grad = ctx.createLinearGradient(0, 0, W, H);
        if (vaquinha.urgencia === 'emergencia') {
          grad.addColorStop(0, '#9f1239');
          grad.addColorStop(0.5, '#be123c');
          grad.addColorStop(1, '#0f172a');
        } else if (vaquinha.urgencia === 'alta') {
          grad.addColorStop(0, '#047857');
          grad.addColorStop(0.55, '#0f766e');
          grad.addColorStop(1, '#0f172a');
        } else {
          grad.addColorStop(0, '#065f46');
          grad.addColorStop(0.5, '#0d9488');
          grad.addColorStop(1, '#0f172a');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Brilhos decorativos sutis
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(W * 0.88, H * 0.1, 260, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(W * 0.12, H * 0.88, 220, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const pad = 76;
        let y = isStories ? 115 : 68;

        // Selo MIB Social + Urgência
        const urg = URGENCIA_CONFIG[vaquinha.urgencia] || URGENCIA_CONFIG.normal;
        ctx.font = '800 28px system-ui, -apple-system, sans-serif';
        const pillTxt = `${vaquinha.urgencia === 'emergencia' ? '🚨 ' : '💚 '}MIB SOCIAL • ${urg.short}`;
        const pillW = ctx.measureText(pillTxt).width + 56;
        drawRoundedRect(ctx, pad, y, pillW, 58, 29);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(pillTxt, pad + 28, y + 39);

        y += isStories ? 118 : 94;

        // Título da Vaquinha
        ctx.font = `900 ${isStories ? 64 : 52}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = '#ffffff';
        const titleLines = wrapLines(ctx, vaquinha.titulo, W - pad * 2, isStories ? 3 : 2);
        for (const line of titleLines) {
          ctx.fillText(line, pad, y);
          y += isStories ? 78 : 62;
        }

        // Resumo
        if (vaquinha.resumo) {
          y += 10;
          ctx.font = `500 ${isStories ? 32 : 26}px system-ui, -apple-system, sans-serif`;
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          const subLines = wrapLines(ctx, vaquinha.resumo, W - pad * 2, 2);
          for (const line of subLines) {
            ctx.fillText(line, pad, y);
            y += isStories ? 44 : 36;
          }
        }

        // Card de Progresso
        y += isStories ? 36 : 22;
        const progH = isStories ? 180 : 145;
        drawRoundedRect(ctx, pad, y, W - pad * 2, progH, 32);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#6ee7b7';
        ctx.font = `900 ${isStories ? 48 : 40}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(formatarMoedaBRL(vaquinha.valor_arrecadado), pad + 36, y + (isStories ? 68 : 54));

        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        ctx.font = `700 ${isStories ? 26 : 22}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(`de ${formatarMoedaBRL(vaquinha.meta_valor)}`, pad + 36, y + (isStories ? 106 : 86));

        // % à direita
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${isStories ? 46 : 38}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(`${pct}%`, W - pad - 36, y + (isStories ? 76 : 62));
        ctx.textAlign = 'left';

        // Barra
        const barX = pad + 36;
        const barY = y + progH - 42;
        const barW = W - pad * 2 - 72;
        drawRoundedRect(ctx, barX, barY, barW, 20, 10);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fill();
        const fillW = Math.max(24, Math.round((barW * Math.max(pct, 4)) / 100));
        drawRoundedRect(ctx, barX, barY, fillW, 20, 10);
        ctx.fillStyle = '#34d399';
        ctx.fill();

        // Card Branco com QR Code PIX
        y += progH + (isStories ? 56 : 30);
        const qrCardH = isStories ? 720 : 395;
        drawRoundedRect(ctx, pad, y, W - pad * 2, qrCardH, 40);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        const payloadPix = gerarPayloadPixSocial({
          chave: vaquinha.chave_pix,
          nome: vaquinha.nome_recebedor_pix || 'MIB CHURCH',
          cidade: vaquinha.cidade_pix || 'GARANHUNS',
          valor: 0,
          descricao: vaquinha.titulo
        });

        const qrSize = isStories ? 430 : 290;
        if (payloadPix) {
          const qrDataUrl = await QRCode.toDataURL(payloadPix, {
            width: qrSize,
            margin: 1,
            color: { dark: '#0f172a', light: '#ffffff' }
          });
          const qrImg = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = qrDataUrl;
          });

          if (isStories) {
            ctx.drawImage(qrImg, (W - qrSize) / 2, y + 52, qrSize, qrSize);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#0f172a';
            ctx.font = '900 34px system-ui, -apple-system, sans-serif';
            ctx.fillText('APONTE A CÂMERA E DOE VIA PIX', W / 2, y + 545);

            ctx.fillStyle = '#059669';
            ctx.font = '800 30px ui-monospace, monospace';
            ctx.fillText(`Chave: ${vaquinha.chave_pix}`, W / 2, y + 602);

            ctx.fillStyle = '#475569';
            ctx.font = '600 25px system-ui, -apple-system, sans-serif';
            ctx.fillText(`Recebedor: ${vaquinha.nome_recebedor_pix || 'MIB CHURCH'}`, W / 2, y + 654);
            ctx.textAlign = 'left';
          } else {
            // Feed 1:1 — QR à esquerda, texto à direita
            ctx.drawImage(qrImg, pad + 44, y + (qrCardH - qrSize) / 2, qrSize, qrSize);
            const tx = pad + 44 + qrSize + 44;
            const maxTW = W - pad - tx - 36;
            ctx.fillStyle = '#059669';
            ctx.font = '900 24px system-ui, -apple-system, sans-serif';
            ctx.fillText('DOAÇÃO DIRETA • 0% TAXA', tx, y + 108);

            ctx.fillStyle = '#0f172a';
            ctx.font = '900 36px system-ui, -apple-system, sans-serif';
            ctx.fillText('Escaneie o QR PIX', tx, y + 158);

            ctx.fillStyle = '#334155';
            ctx.font = '700 24px ui-monospace, monospace';
            const chaveLines = wrapLines(ctx, vaquinha.chave_pix, maxTW, 2);
            let cy = y + 215;
            for (const l of chaveLines) {
              ctx.fillText(l, tx, cy);
              cy += 34;
            }

            ctx.fillStyle = '#64748b';
            ctx.font = '600 22px system-ui, -apple-system, sans-serif';
            ctx.fillText(vaquinha.nome_recebedor_pix || 'MIB CHURCH', tx, y + 318);
          }
        }

        // Rodapé institucional
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.font = `700 ${isStories ? 28 : 22}px system-ui, -apple-system, sans-serif`;
        ctx.fillText('MIB Church • Ação Social Verificada • Compartilhe essa causa', W / 2, H - (isStories ? 76 : 34));
        ctx.textAlign = 'left';

        const dataUrl = canvas.toDataURL('image/png');
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!cancelado) {
          blobRef.current = blob;
          setPreviewUrl(dataUrl);
        }
      } catch (err) {
        console.error('Erro ao gerar arte:', err);
      } finally {
        if (!cancelado) setGerando(false);
      }
    };

    renderArt();
    return () => { cancelado = true; };
  }, [aberto, vaquinha, formato, pct]);

  if (!aberto || !vaquinha) return null;

  const baixarArte = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = `mib-social-${formato}-${vaquinha.slug || 'vaquinha'}.png`;
    a.click();
  };

  const compartilharNativoCelular = async () => {
    try {
      if (navigator.share && blobRef.current) {
        const file = new File([blobRef.current], `mib-social-${formato}.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: vaquinha.titulo,
            text: legendaEditada,
            files: [file]
          });
          return;
        }
      }
      if (navigator.share) {
        await navigator.share({
          title: vaquinha.titulo,
          text: legendaEditada,
          url: linkOG || linkPublico
        });
        return;
      }
      baixarArte();
    } catch {
      // Usuário cancelou
    }
  };

  const copiarTexto = async (txt, tipo) => {
    try {
      await navigator.clipboard.writeText(txt);
      if (tipo === 'legenda') {
        setCopiadoLegenda(true);
        setTimeout(() => setCopiadoLegenda(false), 2500);
      } else {
        setCopiadoLink(true);
        setTimeout(() => setCopiadoLink(false), 2500);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-[145] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-2 pb-4 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Kit Mídias Sociais"
    >
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Header */}
        <div className="shrink-0 p-4 bg-gradient-to-r from-pink-600 via-rose-600 to-amber-500 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <Sparkles size={19} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-pink-100">
                Kit Mídias Sociais • 100% Gratuito
              </p>
              <h3 className="font-bold text-sm truncate">{vaquinha.titulo}</h3>
            </div>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Esquerda: Preview da Arte */}
          <div className="md:col-span-5 space-y-3 flex flex-col items-center">
            <div className="grid grid-cols-2 gap-1.5 w-full p-1 rounded-2xl bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setFormato('stories')}
                className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${formato === 'stories' ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
              >
                📱 Stories / Status
              </button>
              <button
                type="button"
                onClick={() => setFormato('feed')}
                className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${formato === 'feed' ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
              >
                🖼️ Feed (1:1)
              </button>
            </div>

            <div className="w-full flex items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-900/70 p-3 border border-slate-200 dark:border-[#2b3954] min-h-[260px]">
              {gerando || !previewUrl ? (
                <span className="text-xs font-bold text-slate-400">Gerando arte em alta resolução...</span>
              ) : (
                <img
                  src={previewUrl}
                  alt="Arte pronta para redes sociais"
                  className={`rounded-xl shadow-lg object-contain ${formato === 'stories' ? 'max-h-[340px]' : 'max-h-[280px]'}`}
                />
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 w-full">
              <button
                type="button"
                onClick={baixarArte}
                disabled={!previewUrl}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-900 dark:bg-blue-600 hover:opacity-95 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download size={15} /> Baixar Arte PNG (Alta Resolução)
              </button>
              <button
                type="button"
                onClick={compartilharNativoCelular}
                disabled={!previewUrl}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 hover:opacity-95 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <IconInstagram size={15} /> Enviar Arte para Instagram / Apps
              </button>
            </div>
          </div>

          {/* Direita: Compartilhamento Direto + Legenda Pronta */}
          <div className="md:col-span-7 space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Divulgar em 1 Clique (com Preview Rico)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => abrirWhatsAppCompartilhar(legendaEditada)}
                  className="py-2.5 px-3.5 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MessageCircle size={16} /> Compartilhar no WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => abrirFacebookCompartilhar(linkOG || linkPublico, legendaEditada)}
                  className="py-2.5 px-3.5 rounded-xl bg-[#1877F2] hover:bg-[#1465d1] text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                >
                  <IconFacebook size={16} /> Compartilhar no Facebook
                </button>
              </div>
              <button
                type="button"
                onClick={() => copiarTexto(linkOG || linkPublico, 'link')}
                className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {copiadoLink ? <Check size={14} className="text-emerald-500" /> : <Share2 size={14} />}
                <span>{copiadoLink ? 'Link com Preview Rico Copiado!' : 'Copiar Link com Preview Rico (Facebook / WhatsApp)'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Legenda Pronta para Copiar
                </label>
                <button
                  type="button"
                  onClick={() => copiarTexto(legendaEditada, 'legenda')}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  {copiadoLegenda ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiadoLegenda ? 'Copiada!' : 'Copiar Legenda'}</span>
                </button>
              </div>
              <textarea
                rows={7}
                value={legendaEditada}
                onChange={(e) => setLegendaEditada(e.target.value)}
                className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 leading-relaxed outline-none resize-y"
              />
            </div>

            <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 text-[11px] text-blue-800 dark:text-blue-200 flex items-start gap-2">
              <Smartphone size={15} className="shrink-0 mt-0.5" />
              <span>
                <strong>Dica para Instagram Stories:</strong> clique em <em>Enviar Arte</em> (ou baixe o PNG), publique nos Stories e adicione a figurinha <strong>Link</strong> colando o link copiado acima.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
