import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ScrollText,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import {
  enriquecerParaLeituraEstudo,
  formatarDataBR,
  formatarNumeroEstudo,
  htmlParaTextoWhatsApp
} from '../utils/estudosCelulaUtils';

const STORAGE_ZOOM_KEY = 'mib_estudo_leitor_zoom_v1';
const MIN_ZOOM = 85;
const MAX_ZOOM = 210;

function lerZoomInicial() {
  try {
    const val = Number(localStorage.getItem(STORAGE_ZOOM_KEY));
    return Number.isFinite(val) && val >= MIN_ZOOM && val <= MAX_ZOOM ? val : 100;
  } catch {
    return 100;
  }
}

function distanciaToques(touches) {
  if (!touches || touches.length < 2) return 0;
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

export default function ModalLeitorEstudo({ estudo, onFechar }) {
  const [zoom, setZoom] = useState(lerZoomInicial);
  const [copiado, setCopiado] = useState(false);
  const [progressoLeitura, setProgressoLeitura] = useState(0);

  const areaLeituraRef = useRef(null);
  const zoomAtualRef = useRef(zoom);
  const pinchRef = useRef({ ativo: false, distInicial: 0, zoomInicial: 100 });

  useEffect(() => {
    zoomAtualRef.current = zoom;
  }, [zoom]);

  const atualizarZoom = (novoZoom) => {
    const limitado = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(novoZoom)));
    setZoom(limitado);
    try {
      localStorage.setItem(STORAGE_ZOOM_KEY, String(limitado));
    } catch {
      // ignora erro de storage
    }
  };

  // Gesto padrão de pinça (2 dedos) no celular com listener não-passivo para refazer a quebra de linha do texto
  useEffect(() => {
    const el = areaLeituraRef.current;
    if (!el) return;

    const onTouchStart = (e) => {
      if (e.touches && e.touches.length === 2) {
        pinchRef.current = {
          ativo: true,
          distInicial: distanciaToques(e.touches),
          zoomInicial: zoomAtualRef.current
        };
      }
    };

    const onTouchMove = (e) => {
      if (pinchRef.current.ativo && e.touches && e.touches.length === 2 && pinchRef.current.distInicial > 0) {
        e.preventDefault();
        const distAtual = distanciaToques(e.touches);
        const fator = distAtual / pinchRef.current.distInicial;
        atualizarZoom(pinchRef.current.zoomInicial * fator);
      }
    };

    const onTouchEnd = (e) => {
      if (!e.touches || e.touches.length < 2) {
        pinchRef.current.ativo = false;
      }
    };

    const onScroll = () => {
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll <= 0) {
        setProgressoLeitura(0);
      } else {
        setProgressoLeitura(Math.min(100, Math.round((el.scrollTop / maxScroll) * 100)));
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('scroll', onScroll);
    };
  }, [estudo?.id]);

  const htmlConteudoEstruturado = useMemo(() => {
    if (!estudo?.conteudo) return '';
    return enriquecerParaLeituraEstudo(estudo.conteudo);
  }, [estudo?.conteudo]);

  const htmlResumoEstruturado = useMemo(() => {
    if (!estudo?.resumo) return '';
    return enriquecerParaLeituraEstudo(estudo.resumo);
  }, [estudo?.resumo]);

  if (!estudo) return null;

  const copiarEstudo = () => {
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
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    }).catch(() => {});
  };

  const fontSizeConteudoPx = Math.round(((15 * zoom) / 100) * 10) / 10;
  const fontSizeResumoPx = Math.round(((14 * zoom) / 100) * 10) / 10;
  const lineHeightTexto = zoom >= 145 ? 1.58 : 1.75;

  return (
    <div
      className="fixed inset-0 z-[140] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4"
      lang="pt-BR"
    >
      <div className="bg-white dark:bg-[#0e172a] border-0 sm:border border-slate-200 dark:border-[#2b3954] w-full h-dvh sm:h-auto sm:max-h-[92dvh] sm:max-w-3xl rounded-none sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-800 dark:text-slate-100">
        <style>{`
          .estudo-leitura-html,
          .estudo-leitura-html * {
            hyphens: none !important;
            -webkit-hyphens: none !important;
            -ms-hyphens: none !important;
            overflow-wrap: break-word;
            word-break: normal;
          }

          /* ── TÓPICOS PRINCIPAIS (H1 / H2) BEM DESTACADOS ── */
          .estudo-leitura-html h1,
          .estudo-leitura-html h2 {
            font-size: 1.24em;
            font-weight: 900;
            line-height: 1.3;
            letter-spacing: -0.015em;
            color: #0f296b;
            background: linear-gradient(90deg, rgba(16, 185, 129, 0.14) 0%, rgba(16, 185, 129, 0.03) 100%);
            border-left: 4px solid #10b981;
            padding: 0.55em 0.85em;
            border-radius: 0 12px 12px 0;
            margin: 1.55em 0 0.75em 0;
          }
          .estudo-leitura-html h1:first-child,
          .estudo-leitura-html h2:first-child {
            margin-top: 0.25em;
          }
          html.dark .estudo-leitura-html h1,
          html.dark .estudo-leitura-html h2 {
            color: #6ee7b7;
            background: linear-gradient(90deg, rgba(16, 185, 129, 0.22) 0%, rgba(16, 185, 129, 0.04) 100%);
            border-left-color: #34d399;
          }

          /* ── SUBTÍTULOS (H3 / H4) ── */
          .estudo-leitura-html h3,
          .estudo-leitura-html h4 {
            font-size: 1.12em;
            font-weight: 800;
            line-height: 1.35;
            color: #1e40af;
            border-bottom: 1.5px solid rgba(59, 130, 246, 0.25);
            padding-bottom: 0.35em;
            margin: 1.35em 0 0.65em 0;
          }
          html.dark .estudo-leitura-html h3,
          html.dark .estudo-leitura-html h4 {
            color: #93c5fd;
            border-bottom-color: rgba(96, 165, 250, 0.28);
          }

          /* ── DESTAQUE PARA PERGUNTAS DE MINISTRAÇÃO / DISCUSSÃO ── */
          .estudo-leitura-html .estudo-pergunta,
          .estudo-leitura-html .estudo-pergunta-titulo {
            font-size: 1.08em;
            font-weight: 800;
            line-height: 1.4;
            color: #78350f;
            background: rgba(245, 158, 11, 0.12);
            border: 1px solid rgba(245, 158, 11, 0.32);
            border-left: 4px solid #f59e0b;
            padding: 0.6em 0.9em;
            border-radius: 0 12px 12px 0;
            margin: 1.25em 0 0.7em 0;
          }
          html.dark .estudo-leitura-html .estudo-pergunta,
          html.dark .estudo-leitura-html .estudo-pergunta-titulo {
            color: #fde68a;
            background: rgba(245, 158, 11, 0.14);
            border-color: rgba(251, 191, 36, 0.28);
            border-left-color: #fbbf24;
          }

          /* ── CITAÇÕES / TEXTOS BÍBLICOS EM DESTAQUE ── */
          .estudo-leitura-html blockquote {
            border-left: 4px solid #3b82f6;
            background: rgba(59, 130, 246, 0.08);
            padding: 0.75em 1em;
            border-radius: 0 12px 12px 0;
            margin: 1em 0;
            font-style: italic;
            color: #1e293b;
          }
          html.dark .estudo-leitura-html blockquote {
            background: rgba(59, 130, 246, 0.14);
            color: #e2e8f0;
          }

          /* ── REFERÊNCIAS BÍBLICAS INLINE ── */
          .estudo-leitura-html .estudo-ref-biblica {
            font-weight: 800;
            color: #047857;
            background: rgba(16, 185, 129, 0.12);
            padding: 0.05em 0.38em;
            border-radius: 6px;
            white-space: nowrap;
          }
          html.dark .estudo-leitura-html .estudo-ref-biblica {
            color: #5eead4;
            background: rgba(20, 184, 166, 0.18);
          }

          /* ── PARÁGRAFOS E LISTAS ── */
          .estudo-leitura-html p {
            margin: 0 0 0.95em 0;
          }
          .estudo-leitura-html p:last-child {
            margin-bottom: 0;
          }
          .estudo-leitura-html ul {
            list-style-type: disc;
            padding-left: 1.45em;
            margin: 0.55em 0 1em;
          }
          .estudo-leitura-html ol {
            list-style-type: decimal;
            padding-left: 1.45em;
            margin: 0.55em 0 1em;
          }
          .estudo-leitura-html li {
            margin-bottom: 0.45em;
          }
          .estudo-leitura-html strong,
          .estudo-leitura-html b {
            font-weight: 800;
            color: #0f172a;
          }
          html.dark .estudo-leitura-html strong,
          html.dark .estudo-leitura-html b {
            color: #ffffff;
          }
        `}</style>

        {/* Cabeçalho */}
        <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-teal-800 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-wider text-emerald-200">
              <span className="px-2 py-0.5 rounded-md bg-white/15 text-white">
                Estudo {formatarNumeroEstudo(estudo.numero_sequencial)}
              </span>
              <span>·</span>
              <span>Postado em {formatarDataBR(estudo.data_postagem)}</span>
            </div>
            <h3 className="text-lg sm:text-xl font-black tracking-tight leading-snug">{estudo.titulo}</h3>
            {estudo.referencia_biblica && (
              <p className="text-xs sm:text-sm font-semibold text-amber-200 flex items-center gap-1.5 pt-0.5">
                <ScrollText size={14} className="shrink-0" />
                <span>{estudo.referencia_biblica}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition"
            aria-label="Fechar leitor"
          >
            <X size={18} />
          </button>
        </div>

        {/* Barra de Zoom Compacta */}
        <div className="px-4 sm:px-6 py-2 bg-slate-50 dark:bg-[#0b1326] border-b border-slate-200 dark:border-[#24334f] flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
            Pinça com os dedos ou botões para dar zoom
          </span>

          <div className="flex items-center gap-1 bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] rounded-xl p-1 shrink-0">
            <button
              type="button"
              onClick={() => atualizarZoom(zoom - 10)}
              disabled={zoom <= MIN_ZOOM}
              className="px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1c2b4a] text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-35 transition"
              title="Diminuir tamanho da letra"
            >
              <ZoomOut size={14} />
              <span>A-</span>
            </button>

            <button
              type="button"
              onClick={() => atualizarZoom(100)}
              className="px-2 py-1 rounded-lg text-[11px] font-black text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer min-w-[46px] text-center"
              title="Toque para redefinir o zoom para 100%"
            >
              {zoom}%
            </button>

            <button
              type="button"
              onClick={() => atualizarZoom(zoom + 10)}
              disabled={zoom >= MAX_ZOOM}
              className="px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1c2b4a] text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-35 transition"
              title="Aumentar tamanho da letra"
            >
              <ZoomIn size={14} />
              <span>A+</span>
            </button>
          </div>
        </div>

        {/* Barra sutil de progresso da leitura */}
        <div className="h-[3px] w-full bg-slate-200/70 dark:bg-[#17223b] shrink-0">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 transition-all duration-150"
            style={{ width: `${progressoLeitura}%` }}
          />
        </div>

        {/* Área de Leitura Estruturada com Autoformatação + Zoom por Pinça + Sem Hifenização */}
        <div
          ref={areaLeituraRef}
          style={{ touchAction: 'pan-y' }}
          className="px-4 sm:px-7 py-5 overflow-y-auto overflow-x-hidden space-y-6 flex-1 select-text"
        >
          {htmlResumoEstruturado && (
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-blue-50/90 to-indigo-50/50 dark:from-[#162447] dark:to-[#131d36] border border-blue-200/80 dark:border-blue-500/30 shadow-xs">
              <strong className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-blue-700 dark:text-cyan-300 mb-2">
                Introdução / Objetivo
              </strong>
              <div
                style={{
                  fontSize: `${fontSizeResumoPx}px`,
                  lineHeight: lineHeightTexto
                }}
                className="estudo-leitura-html text-blue-950 dark:text-blue-50"
                dangerouslySetInnerHTML={{ __html: htmlResumoEstruturado }}
              />
            </div>
          )}

          {htmlConteudoEstruturado && (
            <div
              style={{
                fontSize: `${fontSizeConteudoPx}px`,
                lineHeight: lineHeightTexto
              }}
              className="estudo-leitura-html text-slate-800 dark:text-slate-100"
              dangerouslySetInnerHTML={{ __html: htmlConteudoEstruturado }}
            />
          )}

          {estudo.arquivo_url && (
            <div className="pt-2">
              <a
                href={estudo.arquivo_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold shadow-sm"
              >
                <Download size={14} />
                <span>Abrir / Baixar {estudo.arquivo_nome || 'Material Anexo'}</span>
              </a>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 dark:bg-[#0b1326] border-t border-slate-200 dark:border-[#24334f] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={copiarEstudo}
            className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1c2b4a]"
          >
            {copiado ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
            <span>{copiado ? 'Copiado!' : 'Copiar p/ WhatsApp'}</span>
          </button>

          <button
            type="button"
            onClick={onFechar}
            className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold cursor-pointer shadow-sm"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
