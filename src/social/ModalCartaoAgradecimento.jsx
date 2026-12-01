import { useState, useEffect, useCallback } from 'react';
import { X, Download, Share2, Copy, Check, HeartHandshake, Sparkles, Loader2 } from 'lucide-react';
import { abrirWhatsAppCompartilhar } from './socialUtils';

function desenharRetanguloArredondado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function quebrarLinhas(ctx, texto, maxWidth, maxLines = 4) {
  const palavras = String(texto || '').trim().split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(teste).width > maxWidth && atual) {
      linhas.push(atual);
      atual = p;
      if (linhas.length >= maxLines - 1) break;
    } else {
      atual = teste;
    }
  }
  if (atual) {
    if (linhas.length === maxLines - 1) {
      let trunc = atual;
      while (ctx.measureText(`${trunc}...`).width > maxWidth && trunc.length > 3) {
        trunc = trunc.slice(0, -1);
      }
      linhas.push(trunc !== atual ? `${trunc}...` : atual);
    } else {
      linhas.push(atual);
    }
  }
  return linhas;
}

function desenharCoracao(ctx, cx, cy, size) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  const topCurveHeight = size * 0.3;
  ctx.moveTo(0, topCurveHeight);
  ctx.bezierCurveTo(0, 0, -size / 2, 0, -size / 2, topCurveHeight);
  ctx.bezierCurveTo(-size / 2, (size + topCurveHeight) / 2, 0, (size + topCurveHeight) / 1.15, 0, size);
  ctx.bezierCurveTo(0, (size + topCurveHeight) / 1.15, size / 2, (size + topCurveHeight) / 2, size / 2, topCurveHeight);
  ctx.bezierCurveTo(size / 2, 0, 0, 0, 0, topCurveHeight);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Gera um cartão moderno 1080x1350 em PNG agradecendo a doação recebida.
 */
async function gerarCartaoPNG({ nomeDoador, resumoDoacao, categoria, dataTexto }) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Fundo em degradê esmeralda profundo + azul-noite sofisticado
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#042f2e');
  bgGrad.addColorStop(0.42, '#0b3b3c');
  bgGrad.addColorStop(1, '#0b1329');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Halos luminosos (bokeh dourado e esmeralda)
  const glow1 = ctx.createRadialGradient(W * 0.84, H * 0.14, 10, W * 0.84, H * 0.14, 420);
  glow1.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
  glow1.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.16, H * 0.82, 10, W * 0.16, H * 0.82, 460);
  glow2.addColorStop(0, 'rgba(16, 185, 129, 0.25)');
  glow2.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // 3. Moldura elegante dupla
  desenharRetanguloArredondado(ctx, 44, 44, W - 88, H - 88, 44);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  desenharRetanguloArredondado(ctx, 62, 62, W - 124, H - 124, 34);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 4. Selo superior MIB CHURCH • AÇÃO SOCIAL
  const pillW = 430;
  const pillH = 54;
  desenharRetanguloArredondado(ctx, (W - pillW) / 2, 110, pillW, pillH, 27);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#a7f3d0';
  ctx.font = '800 22px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('MIB CHURCH  •  AÇÃO SOCIAL', W / 2, 145);

  // 5. Emblema central com coração dourado-esmeralda
  const emblemY = 250;
  const circleGrad = ctx.createLinearGradient(W / 2 - 58, emblemY - 58, W / 2 + 58, emblemY + 58);
  circleGrad.addColorStop(0, '#10b981');
  circleGrad.addColorStop(1, '#f59e0b');
  ctx.beginPath();
  ctx.arc(W / 2, emblemY, 56, 0, Math.PI * 2);
  ctx.fillStyle = circleGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(W / 2, emblemY, 68, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  desenharCoracao(ctx, W / 2, emblemY - 26, 54);

  // 6. Eyebrow dourado
  ctx.fillStyle = '#fbbf24';
  ctx.font = '800 24px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('CARTÃO DE AGRADECIMENTO', W / 2, 376);

  // 7. "Muito obrigado," + Nome do Doador
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = '700 44px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('Muito obrigado,', W / 2, 444);

  const nomeExibicao = String(nomeDoador || 'Querido(a) Apoiador(a)').trim();
  const nomeFontSize = nomeExibicao.length > 26 ? 48 : nomeExibicao.length > 18 ? 58 : 66;
  const nameGrad = ctx.createLinearGradient(200, 470, W - 200, 540);
  nameGrad.addColorStop(0, '#ffffff');
  nameGrad.addColorStop(0.5, '#fef3c7');
  nameGrad.addColorStop(1, '#a7f3d0');
  ctx.fillStyle = nameGrad;
  ctx.font = `900 ${nomeFontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  const linhasNome = quebrarLinhas(ctx, nomeExibicao, W - 180, 2);
  let cursorY = 520;
  for (const ln of linhasNome) {
    ctx.fillText(ln, W / 2, cursorY);
    cursorY += nomeFontSize + 10;
  }

  // 8. Mensagem de carinho
  cursorY += 12;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.90)';
  ctx.font = '500 29px system-ui, -apple-system, Segoe UI, sans-serif';
  const msgLinhas = quebrarLinhas(
    ctx,
    'Sua doação foi recebida com muito carinho e já está abençoando famílias na nossa cidade!',
    W - 220,
    3
  );
  for (const ln of msgLinhas) {
    ctx.fillText(ln, W / 2, cursorY);
    cursorY += 42;
  }

  // 9. Cartão interno translúcido com o resumo da doação
  const cardX = 110;
  const cardW = W - 220;
  const cardY = Math.max(cursorY + 28, 700);
  const cardH = 310;

  desenharRetanguloArredondado(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Badge da categoria dentro do card
  const catLabel = String(categoria || 'AÇÃO SOCIAL MIB').toUpperCase();
  ctx.font = '800 20px system-ui, -apple-system, Segoe UI, sans-serif';
  const catW = Math.min(cardW - 80, ctx.measureText(catLabel).width + 54);
  desenharRetanguloArredondado(ctx, (W - catW) / 2, cardY + 28, catW, 42, 21);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
  ctx.fill();
  ctx.fillStyle = '#6ee7b7';
  ctx.fillText(catLabel, W / 2, cardY + 56);

  // Itens / Valor doado
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px system-ui, -apple-system, Segoe UI, sans-serif';
  const resumoLimpo = String(resumoDoacao || 'Doação Solidária Confirmada').trim();
  const linhasResumo = quebrarLinhas(ctx, resumoLimpo, cardW - 96, 3);
  let resY = cardY + 124;
  for (const ln of linhasResumo) {
    ctx.fillText(ln, W / 2, resY);
    resY += 42;
  }

  // Data de confirmação
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 22px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(`✓ Entrega confirmada em ${dataTexto}`, W / 2, cardY + cardH - 32);

  // 10. Versículo bíblico em destaque dourado
  const verseY = cardY + cardH + 74;
  ctx.fillStyle = '#fde68a';
  ctx.font = 'italic 600 26px Georgia, serif';
  ctx.fillText('“Quem é generoso será abençoado,', W / 2, verseY);
  ctx.fillText('pois reparte o seu pão com o pobre.”', W / 2, verseY + 38);

  ctx.fillStyle = '#6ee7b7';
  ctx.font = '800 21px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('PROVÉRBIOS 22:9', W / 2, verseY + 80);

  // 11. Rodapé
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = '700 20px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('MIB Social  •  Juntos podemos transformar vidas', W / 2, H - 86);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return { dataUrl, blob };
}

export default function ModalCartaoAgradecimento({ aberto, onFechar, dados }) {
  const [gerando, setGerando] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [blobImagem, setBlobImagem] = useState(null);
  const [copiadoImg, setCopiadoImg] = useState(false);
  const [avisoEnvio, setAvisoEnvio] = useState('');

  const dataHoje = new Date().toLocaleDateString('pt-BR');

  useEffect(() => {
    if (!aberto || !dados) return;
    let ativo = true;
    setGerando(true);
    setAvisoEnvio('');
    setCopiadoImg(false);

    gerarCartaoPNG({
      nomeDoador: dados.nomeDoador,
      resumoDoacao: dados.resumoDoacao,
      categoria: dados.categoria,
      dataTexto: dados.dataTexto || dataHoje
    })
      .then(({ dataUrl, blob }) => {
        if (!ativo) return;
        setPreviewUrl(dataUrl);
        setBlobImagem(blob);
      })
      .finally(() => {
        if (ativo) setGerando(false);
      });

    return () => {
      ativo = false;
    };
  }, [aberto, dados, dataHoje]);

  const copiarImagemParaClipboard = useCallback(async () => {
    if (!blobImagem) return false;
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([
          new window.ClipboardItem({ 'image/png': blobImagem })
        ]);
        setCopiadoImg(true);
        setTimeout(() => setCopiadoImg(false), 3000);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }, [blobImagem]);

  if (!aberto || !dados) return null;

  const nomeLimpoArquivo = String(dados.nomeDoador || 'doador')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

  const mensagemWhatsApp = [
    `💚 *Muito obrigado, ${dados.nomeDoador || 'querido(a) apoiador(a)'}!*`,
    '',
    `Confirmamos o recebimento da sua doação no *MIB Social* (${dados.categoria || 'Ação Social'}):`,
    `📦 *${dados.resumoDoacao || 'Doação Solidária'}*`,
    '',
    'Sua generosidade já está abençoando famílias na nossa cidade! 🙌',
    '_"Quem é generoso será abençoado, pois reparte o seu pão com o pobre." — Provérbios 22:9_',
    dados.linkComprovante ? `\n📄 Comprovante: ${dados.linkComprovante}` : ''
  ]
    .filter((l) => l !== '')
    .join('\n');

  const handleBaixarPNG = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = `agradecimento-mib-${nomeLimpoArquivo || 'doador'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleEnviarWhatsApp = async () => {
    // 1. Em dispositivos móveis com Web Share API de arquivos, oferece envio direto da imagem PNG
    if (blobImagem && navigator.share && navigator.canShare) {
      try {
        const arquivo = new File([blobImagem], `agradecimento-mib-${nomeLimpoArquivo || 'doador'}.png`, {
          type: 'image/png'
        });
        if (navigator.canShare({ files: [arquivo] }) && !dados.telefone) {
          await navigator.share({
            files: [arquivo],
            title: 'Cartão de Agradecimento — MIB Social',
            text: mensagemWhatsApp
          });
          return;
        }
      } catch {
        // Fallback para WhatsApp direto abaixo
      }
    }

    // 2. Copia a imagem automaticamente para a área de transferência e abre a conversa no WhatsApp
    const copiou = await copiarImagemParaClipboard();
    if (copiou) {
      setAvisoEnvio('Cartão copiado! Na conversa do WhatsApp, basta colar (Ctrl+V) para enviar a imagem junto com a mensagem.');
    } else {
      handleBaixarPNG();
      setAvisoEnvio('Cartão baixado! Anexe a imagem na conversa do WhatsApp que foi aberta.');
    }
    abrirWhatsAppCompartilhar(mensagemWhatsApp, dados.telefone || '');
  };

  const handleCompartilharNativo = async () => {
    if (!blobImagem || !navigator.share) return handleBaixarPNG();
    try {
      const arquivo = new File([blobImagem], `agradecimento-mib-${nomeLimpoArquivo || 'doador'}.png`, {
        type: 'image/png'
      });
      if (navigator.canShare?.({ files: [arquivo] })) {
        await navigator.share({
          files: [arquivo],
          title: 'Cartão de Agradecimento — MIB Social',
          text: mensagemWhatsApp
        });
        return;
      }
    } catch {
      // Usuário cancelou ou não suportado
    }
    handleBaixarPNG();
  };

  const suportaShareArquivo = typeof navigator !== 'undefined' && Boolean(navigator.share && navigator.canShare);

  return (
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-2 pb-4 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92dvh]">
        <div className="shrink-0 p-4 bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-400/20 text-amber-300 shrink-0">
              <Sparkles size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                Entrega Confirmada!
              </p>
              <h3 className="font-black text-sm sm:text-base truncate">
                Cartão de Agradecimento — {dados.nomeDoador}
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

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {avisoEnvio && (
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Check size={15} className="shrink-0 text-emerald-600" />
              <span>{avisoEnvio}</span>
            </div>
          )}

          {/* Preview do Cartão PNG gerado automaticamente */}
          <div className="rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-[#2b3954] shadow-lg flex items-center justify-center min-h-[320px]">
            {gerando || !previewUrl ? (
              <div className="py-16 text-center space-y-2 text-slate-400">
                <Loader2 size={28} className="animate-spin mx-auto text-emerald-500" />
                <p className="text-xs font-bold">Gerando cartão de agradecimento...</p>
              </div>
            ) : (
              <img
                src={previewUrl}
                alt={`Cartão de agradecimento para ${dados.nomeDoador}`}
                className="w-full max-h-[430px] object-contain"
              />
            )}
          </div>

          {!dados.telefone && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400 font-bold text-center">
              Este doador não tem WhatsApp cadastrado — ao clicar em Enviar, você poderá escolher o contato no WhatsApp.
            </p>
          )}
        </div>

        <div className="shrink-0 p-4 border-t border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] space-y-2">
          <button
            type="button"
            disabled={gerando || !previewUrl}
            onClick={handleEnviarWhatsApp}
            className="w-full py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50 transition"
          >
            <Share2 size={15} />
            <span>Enviar Cartão no WhatsApp</span>
          </button>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              disabled={gerando || !blobImagem}
              onClick={copiarImagemParaClipboard}
              className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {copiadoImg ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
              <span>{copiadoImg ? 'Copiado!' : 'Copiar Imagem'}</span>
            </button>

            <button
              type="button"
              disabled={gerando || !previewUrl}
              onClick={handleBaixarPNG}
              className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download size={14} />
              <span>Baixar PNG</span>
            </button>

            {suportaShareArquivo ? (
              <button
                type="button"
                disabled={gerando || !blobImagem}
                onClick={handleCompartilharNativo}
                className="col-span-2 sm:col-span-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <HeartHandshake size={14} />
                <span>Compartilhar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onFechar}
                className="col-span-2 sm:col-span-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Fechar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
