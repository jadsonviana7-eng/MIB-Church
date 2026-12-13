import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from './supabaseClient';
import { 
  Music, Heart, Sparkles, Shield, Home, Flame, BookOpen, Users, 
  Compass, Clapperboard, Award, Mic, MessageSquare, Calendar, 
  HelpingHand, Scroll, Smile, Globe, Video, Tv, Wrench, Hammer, Settings,
  Info, X, ChevronLeft
} from 'lucide-react';
import { 
  PieChart, 
  Pie, 
  Cell, 
  Tooltip, 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Line, 
  ComposedChart,
  Sector
} from 'recharts';

export const chartColors = [
  '#3b82f6', // Azul Royal
  '#10b981', // Esmeralda
  '#f59e0b', // Âmbar
  '#8b5cf6', // Violeta
  '#06b6d4', // Ciano
  '#f43f5e', // Coral / Rosa
  '#6366f1', // Índigo
  '#14b8a6', // Teal
];

const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'rgba(15, 23, 42, 0.95)',
  borderColor: 'rgba(51, 65, 85, 0.85)',
  borderRadius: '0.75rem',
  color: '#f8fafc',
  fontSize: '12px',
  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.35)',
};
const CHART_TOOLTIP_ITEM_STYLE = { color: '#f8fafc', fontWeight: 700 };
const CHART_TOOLTIP_LABEL_STYLE = { color: '#93c5fd', fontWeight: 800, marginBottom: '2px' };

/** Mesmo bucket e padrão de nome das fotos de membros (raiz do bucket, sem subpasta). */
export async function uploadImagemCelula(arquivo, prefix = 'nova') {
  if (!arquivo) return null;
  const ext = (arquivo.name?.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const nomeArquivo = `${Date.now()}_${prefix}.${ext}`;
  const { error } = await supabase.storage
    .from('fotos-membros')
    .upload(nomeArquivo, arquivo, {
      contentType: arquivo.type || 'image/jpeg',
      cacheControl: '3600',
      upsert: true,
    });

  if (error) {
    const detalhe = new Error(
      error.message?.includes('row-level security')
        ? `${error.message} — confira o arquivo supabase/politicas-imagem-celula.sql no projeto e execute no SQL Editor do Supabase.`
        : error.message
    );
    detalhe.cause = error;
    throw detalhe;
  }

  const { data } = supabase.storage.from('fotos-membros').getPublicUrl(nomeArquivo);
  return data.publicUrl;
}

export function Card({ children, className = '', style = {}, ...props }) {
  return (
    <section 
      className={`card border-b-2 border-[#60a5fa]/20 bg-white dark:bg-slate-800 dark:border-slate-700 dark:border-b-blue-500/30 dark:text-slate-100 ${className}`.trim()} 
      style={{ fontFamily: "var(--font-body)", ...style }}
      {...props}
    >
      {children}
    </section>
  );
}

export function InfoTooltipButton({ texto, size = 15, align = 'left', variant = 'default', className = '' }) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);

  const atualizarPosicao = useCallback(() => {
    if (!buttonRef.current || typeof window === 'undefined') return;
    const rect = buttonRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const boxWidth = Math.min(320, vw - margin * 2);

    let left = rect.left;
    if (align === 'right') {
      left = rect.right - boxWidth;
    } else if (align === 'center' || (align === 'responsive' && vw < 768)) {
      left = rect.left + rect.width / 2 - boxWidth / 2;
    }

    // Garante que o balão nunca saia pelas laterais da tela (especialmente no mobile)
    left = Math.max(margin, Math.min(left, vw - boxWidth - margin));

    const espacoAbaixo = vh - rect.bottom;
    const abrirAcima = espacoAbaixo < 150 && rect.top > 150;

    setPos({
      width: boxWidth,
      left,
      top: abrirAcima ? undefined : Math.min(rect.bottom + 8, vh - 80),
      bottom: abrirAcima ? Math.max(margin, vh - rect.top + 8) : undefined
    });
  }, [align]);

  useEffect(() => {
    if (!aberto) return;
    atualizarPosicao();

    const handleOutside = (e) => {
      if (
        buttonRef.current && !buttonRef.current.contains(e.target) &&
        popoverRef.current && !popoverRef.current.contains(e.target)
      ) {
        setAberto(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setAberto(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', atualizarPosicao);
    window.addEventListener('scroll', atualizarPosicao, true);

    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', atualizarPosicao);
      window.removeEventListener('scroll', atualizarPosicao, true);
    };
  }, [aberto, atualizarPosicao]);

  if (!texto) return null;

  const btnStyle =
    variant === 'onDark'
      ? aberto
        ? 'text-white bg-white/25 ring-2 ring-white/30'
        : 'text-white/75 hover:text-white hover:bg-white/15'
      : aberto
        ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/70 ring-2 ring-blue-500/25'
        : 'text-slate-400 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50/80 dark:hover:bg-blue-950/50';

  return (
    <span className={`relative inline-flex items-center align-middle ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setAberto((prev) => !prev);
        }}
        title="Ver descrição"
        aria-label="Ver descrição"
        aria-expanded={aberto}
        className={`inline-flex items-center justify-center w-6 h-6 rounded-full transition-all cursor-pointer shrink-0 active:scale-95 ${btnStyle}`}
      >
        <Info size={size} strokeWidth={2.3} />
      </button>

      {aberto && pos && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          role="dialog"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            zIndex: 9999,
            width: `${pos.width}px`,
            left: `${pos.left}px`,
            ...(pos.top !== undefined ? { top: `${pos.top}px` } : { bottom: `${pos.bottom}px` })
          }}
          className="bg-white dark:bg-[#17223b] border border-slate-200/90 dark:border-[#2b3954] rounded-2xl shadow-xl shadow-slate-900/15 dark:shadow-black/60 p-3.5 text-left animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <Info size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-200 font-medium normal-case tracking-normal">
                {texto}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-0.5 rounded-lg transition cursor-pointer shrink-0"
              aria-label="Fechar descrição"
            >
              <X size={14} />
            </button>
          </div>
        </div>,
        document.body
      )}
    </span>
  );
}

export function CardHeader({ titulo, subtitulo, children, className = '' }) {
  return (
    <div
      className={`card-header flex flex-wrap items-center justify-between gap-3 border-b border-[#0095ff]/15 bg-slate-50/50 dark:bg-slate-800/80 dark:border-slate-700 ${className}`.trim()}
      style={{ fontFamily: "var(--font-body)" }}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {titulo && (
          <h3 
            className="text-base font-bold text-[var(--text-heading)] dark:text-white tracking-tight" 
            style={{ fontFamily: "var(--font-heading)" }}
          >
            {titulo}
          </h3>
        )}
        {subtitulo && <InfoTooltipButton texto={subtitulo} size={14} />}
      </div>
      {children}
    </div>
  );
}

export function DoughnutCard({ titulo, dados, startAngle = 0, endAngle = 360, hideLegend = false, hideHeaderOnMobile = false, className = '', onSliceClick = null }) {
  const [activeIndex, setActiveIndex] = useState(-1);
  const entradas = Object.entries(dados).sort((a, b) => b[1] - a[1]);
  const total = entradas.reduce((sum, [, valor]) => sum + valor, 0); // Corrigido para somar corretamente
  const chartData = entradas.map(([name, value]) => ({ name, value }));
  const isHalfCircle = Math.abs(endAngle - startAngle) <= 180;

  const renderActiveShape = (props) => {
    const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill } = props;
    return (
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius}
        outerRadius={outerRadius + 3} // Subtle expansion
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
      />
    );
  };

  return (
    <Card className={`p-0 ${className}`.trim()}>
      <CardHeader 
        titulo={titulo} 
        hideOnMobile={hideHeaderOnMobile}
        children={onSliceClick ? (
          <span 
            className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/60 px-2 py-0.5 rounded-lg flex items-center gap-1 shrink-0"
            title="Clique nas fatias ou na tabela para filtrar membros"
          >
            <span>🔍</span><span className="hidden sm:inline">Filtrar pessoas</span>
          </span>
        ) : null}
      />
      <div className={`p-6 flex flex-col items-center gap-6 ${isHalfCircle ? (hideLegend ? 'min-h-[260px]' : 'min-h-[360px]') : 'min-h-[420px]'}`}>
        <div className={`relative w-full max-w-md min-w-0 ${isHalfCircle ? 'h-56' : 'h-72'}`}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
            <PieChart margin={isHalfCircle ? { top: 0, right: 10, bottom: 0, left: 10 } : { top: 20, right: 20, bottom: 20, left: 20 }} style={{ outline: 'none' }}>
              <Pie
                activeIndex={activeIndex}
                activeShape={renderActiveShape}
                data={chartData}
                innerRadius={isHalfCircle ? "60%" : "52%"}
                outerRadius={isHalfCircle ? "120%" : "100%"}
                cy={isHalfCircle ? "85%" : "50%"}
                cx="50%"
                paddingAngle={2}
                cornerRadius={4}
                stroke="none"
                dataKey="value"
                startAngle={startAngle}
                endAngle={endAngle}
                onMouseEnter={(_, index) => setActiveIndex(index)}
                onMouseLeave={() => setActiveIndex(-1)}
                onClick={(entry) => onSliceClick && onSliceClick(entry)}
                style={{ cursor: onSliceClick ? 'pointer' : 'default' }}
              >
                {chartData.map((entry, index) => (
                  <Cell 
                    key={`cell-${index}`} 
                    fill={chartColors[index % chartColors.length]} 
                    onClick={() => onSliceClick && onSliceClick(entry)}
                    style={{ cursor: onSliceClick ? 'pointer' : 'default' }}
                  />
                ))}
              </Pie>
              <Tooltip 
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                formatter={(val, name) => [
                  `${val} (${total > 0 ? ((val / total) * 100).toFixed(0) : 0}%)${onSliceClick ? ' • Clique para filtrar' : ''}`, 
                  name
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div 
            className="absolute inset-x-0 flex flex-col items-center pointer-events-none"
            style={isHalfCircle ? { top: '78%', transform: 'translateY(-50%)' } : { top: '50%', transform: 'translateY(-50%)' }}
          >
            <span className={`${hideLegend ? 'text-5xl' : 'text-4xl'} font-black text-[var(--text-heading)] dark:text-white`}>{total}</span>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total</span>
          </div>
        </div>
        {!hideLegend && (
          <div className="w-full max-w-md mt-4 border-t border-slate-100 dark:border-slate-700/60 pt-4">
            {entradas.length === 0 ? (
              <p className="text-center text-xs text-slate-400 italic">Sem dados para exibir.</p>
            ) : (
              <table className="w-full text-[11px]">
                <tbody>
                  {entradas.map(([label, valor], index) => {
                    const isHover = activeIndex === index;
                    const pct = total > 0 ? ((valor / total) * 100).toFixed(0) : 0;
                    return (
                      <tr 
                        key={label} 
                        className={`transition-all border-b border-slate-50 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-700/40 cursor-pointer ${isHover ? 'bg-slate-50 dark:bg-slate-750/50' : ''}`}
                        onMouseEnter={() => setActiveIndex(index)}
                        onMouseLeave={() => setActiveIndex(-1)}
                        onClick={() => onSliceClick && onSliceClick({ name: label, value: valor })}
                        title={onSliceClick ? `Clique para filtrar por ${label}` : undefined}
                      >
                        <td className="py-2 pl-2">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: chartColors[index % chartColors.length] }} />
                            <span className="font-bold text-slate-600 dark:text-slate-200">{label}</span>
                          </div>
                        </td>
                        <td className="py-2 text-right font-black text-slate-700 dark:text-slate-100">{valor}</td>
                        <td className="py-2 text-right pr-2 text-slate-400 font-bold w-12">{pct}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export function CombinationCard({ titulo, dados, periodo, setPeriodo, hideHeaderOnMobile = false, onBarClick = null }) {
  const entradas = Object.entries(dados);
  const chartData = entradas.map(([name, value]) => ({ name, value }));

  return (
    <Card className="p-0">
      <CardHeader
        titulo={titulo}
        hideOnMobile={hideHeaderOnMobile}
        children={(
          <div className="flex items-center gap-2">
            {onBarClick && (
              <span 
                className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/60 px-2 py-0.5 rounded-lg flex items-center gap-1 shrink-0"
                title="Clique nas barras para filtrar pessoas"
              >
                <span>🔍</span><span className="hidden sm:inline">Filtrar</span>
              </span>
            )}
            <select value={periodo} onChange={(e) => setPeriodo(e.target.value)} className="rounded-xl border border-[var(--border)] dark:border-slate-700 px-3 py-2 text-xs font-medium text-[var(--text-primary)] dark:text-slate-200 bg-white dark:bg-slate-900 cursor-pointer">
              <option value="semana">Semana</option>
              <option value="mes">Meses</option>
              <option value="ano">Ano</option>
            </select>
          </div>
        )}
      />
      <div className="p-6 h-80 min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
          <ComposedChart data={chartData} style={{ outline: 'none' }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.22)" />
            <XAxis dataKey="name" tick={{fontSize: 11, fill: 'var(--text-muted)'}} axisLine={false} tickLine={false} />
            <YAxis tick={{fontSize: 11, fill: 'var(--text-muted)'}} axisLine={false} tickLine={false} />
            <Tooltip 
              cursor={{fill: 'rgba(148, 163, 184, 0.12)'}}
              contentStyle={CHART_TOOLTIP_STYLE}
              itemStyle={CHART_TOOLTIP_ITEM_STYLE}
              labelStyle={CHART_TOOLTIP_LABEL_STYLE}
              formatter={(val, name) => [
                `${val}${onBarClick ? ' • Clique para filtrar' : ''}`, 
                name || 'Total'
              ]}
            />
            <Bar 
              dataKey="value" 
              fill={chartColors[0]} 
              radius={[8, 8, 0, 0]} 
              barSize={40} 
              activeBar={{ fillOpacity: 0.85, stroke: chartColors[0], strokeWidth: 2 }}
              animationDuration={500}
              style={{ cursor: onBarClick ? 'pointer' : 'default' }}
              onClick={(entry) => onBarClick && onBarClick(entry)}
            />
            <Line type="monotone" dataKey="value" stroke={chartColors[2]} strokeWidth={3} dot={{ r: 4, fill: chartColors[2], strokeWidth: 0 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export function ColumnChart({ titulo, dados, hideHeaderOnMobile = false, hideLegend = false, className = '', onBarClick = null }) {
  const chartData = Object.entries(dados).map(([name, value]) => ({ name, value }));

  return (
    <Card className={`p-0 ${className}`.trim()}>
      <CardHeader 
        titulo={titulo} 
        hideOnMobile={hideHeaderOnMobile}
        children={onBarClick ? (
          <span 
            className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/60 px-2 py-0.5 rounded-lg flex items-center gap-1 shrink-0"
            title="Clique nas colunas para filtrar pessoas"
          >
            <span>🔍</span><span className="hidden sm:inline">Filtrar pessoas</span>
          </span>
        ) : null}
      />
      <div className="p-6 flex flex-col items-center gap-6 min-h-[420px]">
        <div className="w-full h-80 min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
          <BarChart data={chartData} style={{ outline: 'none' }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.22)" />
            <XAxis dataKey="name" tick={{fontSize: 10, fill: 'var(--text-muted)'}} axisLine={false} tickLine={false} />
            <YAxis tick={{fontSize: 11, fill: 'var(--text-muted)'}} axisLine={false} tickLine={false} />
            <Tooltip 
              cursor={{fill: 'rgba(148, 163, 184, 0.12)'}}
              contentStyle={CHART_TOOLTIP_STYLE}
              itemStyle={CHART_TOOLTIP_ITEM_STYLE}
              labelStyle={CHART_TOOLTIP_LABEL_STYLE}
              formatter={(val, name) => [
                `${val}${onBarClick ? ' • Clique para filtrar' : ''}`, 
                name || 'Total'
              ]}
            />
            <Bar 
              dataKey="value" 
              radius={[8, 8, 0, 0]}
              activeBar={{ fillOpacity: 0.85 }}
              style={{ cursor: onBarClick ? 'pointer' : 'default' }}
              onClick={(entry) => onBarClick && onBarClick(entry)}
            >
              {chartData.map((entry, index) => (
                <Cell 
                  key={`cell-${index}`} 
                  fill={chartColors[index % chartColors.length]} 
                  onClick={() => onBarClick && onBarClick(entry)}
                  style={{ cursor: onBarClick ? 'pointer' : 'default' }}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        </div>
        {!hideLegend && (
          <div className="w-full max-w-md mt-4 border-t border-slate-100 dark:border-slate-700/60 pt-4">
            {chartData.length === 0 ? (
              <p className="text-center text-xs text-slate-400 italic">Sem dados para exibir.</p>
            ) : (
              <table className="w-full text-[11px]">
                <tbody>
                  {chartData.map((item, index) => (
                    <tr 
                      key={item.name} 
                      className={`border-b border-slate-50 dark:border-slate-800 last:border-0 ${onBarClick ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors' : ''}`}
                      onClick={() => onBarClick && onBarClick(item)}
                      title={onBarClick ? `Clique para filtrar por ${item.name}` : undefined}
                    >
                      <td className="py-2 pl-2">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: chartColors[index % chartColors.length] }} />
                          <span className="font-bold text-slate-600 dark:text-slate-200">{item.name}</span>
                        </div>
                      </td>
                      <td className="py-2 text-right pr-2 font-black text-slate-700 dark:text-slate-100">{item.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export function Recentes({ titulo, itens, render }) {
  return (
    <Card className="p-0">
      <CardHeader titulo={titulo} />
      {itens.length === 0 ? (
        <p className="py-6 px-5 text-sm text-[var(--text-muted)]">Nenhum registro encontrado.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table-mib">
            <tbody>
              {itens.map((item, index) => (
                <tr key={item.id || index}>
                  <td className="flex items-center gap-3 flex-wrap">{render(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function PageHeader({ titulo, subtitulo, breadcrumb = [], onNavigate, onVoltar, children }) {
  return (
    <div className="mb-6 xl:mb-2 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between pt-0 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 w-full md:w-auto">
        {/* Mobile: Card de título descendo do topo da página */}
        <div className="md:hidden w-full bg-white dark:bg-slate-900 px-4 py-3.5 rounded-b-2xl sm:rounded-b-3xl rounded-t-none border border-t-0 border-slate-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-center gap-1.5">
          <h2 className="mt-0 text-sm font-black uppercase tracking-wider text-slate-800 dark:text-slate-100 text-center truncate">{titulo}</h2>
          {subtitulo && <InfoTooltipButton texto={subtitulo} size={14} align="center" />}
        </div>

        {/* Desktop: Título limpo e transparente */}
        <div className="hidden md:flex flex-col w-auto text-left items-start">
          <div className="inline-flex items-center justify-start gap-2 max-w-full">
            {onVoltar && (
              <button
                type="button"
                onClick={onVoltar}
                title="Voltar"
                aria-label="Voltar"
                className="flex w-8 h-8 rounded-xl !bg-transparent hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
              >
                <ChevronLeft size={18} strokeWidth={2.5} />
              </button>
            )}
            <h2 className="mt-0 text-3xl xl:text-[18px] font-black normal-case tracking-tight text-slate-800 dark:text-white text-left">{titulo}</h2>
            {subtitulo && <InfoTooltipButton texto={subtitulo} size={15} align="left" />}
          </div>
        </div>
        {breadcrumb.length > 0 && (
          <nav className="hidden md:flex items-center gap-2 text-[11px] font-bold tracking-tight text-slate-400" aria-label="Breadcrumb">
            {breadcrumb.map((item, index) => {
              const isLast = index === breadcrumb.length - 1;
              const label = item.toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
              return (
                <div key={index} className="flex items-center gap-2">
                  <span className="text-slate-300">/</span>
                  <button
                    type="button"
                    disabled={isLast}
                    onClick={() => onNavigate && onNavigate(item)}
                    className={`transition-colors cursor-pointer ${isLast ? 'text-[#2563eb]' : 'hover:text-slate-600'}`}
                  >
                    {label}
                  </button>
                </div>
              );
            })}
          </nav>
        )}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}



export function Avatar({ pessoa, tamanho = 'w-10 h-10' }) {
  if (!pessoa) return null;
  return pessoa.foto_url ? (
    <img src={pessoa.foto_url} alt={pessoa.nome} loading="lazy" decoding="async" className={`${tamanho} rounded-xl object-cover border border-slate-200 dark:border-[#2b3954] bg-slate-100 dark:bg-[#1c2b4a] shrink-0`} />
  ) : (
    <div className={`${tamanho} rounded-xl bg-slate-200 dark:bg-[#1c2b4a] flex items-center justify-center text-xs font-bold text-slate-500 dark:text-slate-200 border border-slate-300 dark:border-[#2b3954] shrink-0`}>
      {pessoa.nome ? pessoa.nome.charAt(0).toUpperCase() : '?'}
    </div>
  );
}

export function AvatarCelula({ celula, tamanho = 'w-12 h-12' }) {
  if (celula?.imagem_url) {
    return (
      <img
        src={celula.imagem_url}
        alt={celula.nome || 'Célula'}
        className={`${tamanho} rounded-xl object-cover border border-[var(--border)] bg-[var(--surface-muted)] shrink-0`}
      />
    );
  }
  return (
    <img
      src="https://guznbiqposfhqalqjggw.supabase.co/storage/v1/object/public/fotos-membros/avatar%20celulas.png"
      alt={celula?.nome || 'Célula'}
      className={`${tamanho} rounded-xl object-cover border border-[var(--border)] bg-[var(--surface-muted)] shrink-0`}
    />
  );
}

export function SelectFiltro({ label, valor, onChange, opcoes }) {
  return (
    <div>
      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">{label}</label>
      <select value={valor} onChange={(e) => onChange(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm font-normal text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 cursor-pointer h-[42px]">
        <option value="">Todos</option>
        {opcoes.map((o) => {
          const itemValor = typeof o === 'object' ? o.valor : o;
          const itemLabel = typeof o === 'object' ? o.label : o;
          return <option key={itemValor} value={itemValor}>{itemLabel}</option>;
        })}
      </select>
    </div>
  );
}

export function CampoLinha({ label, valor }) {
  return (
    <div className="rounded-xl bg-[var(--surface-muted)] dark:bg-slate-800/60 border border-[var(--border)] dark:border-slate-700 px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)] dark:text-slate-400">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-[var(--text-heading)] dark:text-slate-100">{valor || '—'}</p>
    </div>
  );
}

export function CampoInput({ label, value, onChange, disabled, mask, type = 'text' }) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[var(--text-muted)] dark:text-slate-400 mb-0.5">{label}</label>
      <input
        type={type}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(mask ? mask(e.target.value) : e.target.value)}
        className="w-full px-3 py-1.5 text-xs font-medium border border-[var(--border)] dark:border-slate-700 rounded-xl disabled:bg-[var(--surface-muted)] dark:disabled:bg-slate-800/40 text-[var(--text-heading)] dark:text-slate-100 bg-white dark:bg-slate-900"
      />
    </div>
  );
}

export function StatCard({ label, valor, detalhe, icone, className = "", onClick = null, alinharDireita = false }) {
  const isHorizontal = className.includes('horizontal');
  const clickClasses = onClick ? 'cursor-pointer hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-md hover:scale-[1.01] active:scale-[0.99] transition-all' : '';

  if (alinharDireita) {
    return (
      <Card onClick={onClick} className={`p-3.5 sm:p-5 flex items-center justify-between gap-3 sm:gap-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-xs hover:shadow-md transition-all duration-200 h-full ${clickClasses} ${className}`.trim()}>
        {icone && <div className="shrink-0 flex items-center justify-center">{icone}</div>}
        <div className="flex-1 min-w-0 flex flex-col items-end justify-center text-right">
          <span className={`font-black text-slate-800 dark:text-slate-100 tracking-tight leading-none shrink-0 ${
            typeof valor === 'string' && valor.length > 8
              ? 'text-lg sm:text-xl xl:text-2xl'
              : 'text-2xl sm:text-3xl xl:text-4xl'
          }`}>
            {valor}
          </span>
          <div className="flex flex-col items-end min-w-0 mt-2">
            <p className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words">
              {label}
            </p>
            {detalhe && (
              <span className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 font-semibold mt-0.5 leading-tight break-words">
                {detalhe}
              </span>
            )}
          </div>
        </div>
      </Card>
    );
  }

  if (isHorizontal) {
    return (
      <Card onClick={onClick} className={`p-4 flex items-center justify-between gap-4 ${clickClasses} ${className}`.trim()}>
        <div className="flex items-center gap-3.5 min-w-0">
          {icone && <div className="shrink-0">{icone}</div>}
          <div className="min-w-0 flex flex-col">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400 truncate leading-snug">{label}</p>
            {detalhe && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5 truncate leading-none">
                {detalhe}
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <span className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-slate-100 tracking-tight leading-none">
            {valor}
          </span>
        </div>
      </Card>
    );
  }

  return (
    <Card onClick={onClick} className={`p-3.5 sm:p-4 flex flex-col justify-between rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-xs hover:shadow-md transition-all duration-200 ${clickClasses} ${className}`.trim()}>
      {/* 1. Topo: Ícone à esquerda e Número indicador ao lado à direita */}
      <div className="flex items-center justify-between w-full gap-2">
        {icone && <div className="shrink-0">{icone}</div>}
        <span className={`font-black text-slate-800 dark:text-slate-100 tracking-tight leading-none text-right shrink-0 ${
          typeof valor === 'string' && valor.length > 8
            ? 'text-lg sm:text-xl xl:text-2xl'
            : 'text-2xl sm:text-3xl xl:text-4xl'
        }`}>
          {valor}
        </span>
      </div>

      {/* 2. Legendas abaixo do ícone e número — ajustadas ao conteúdo */}
      <div className="flex flex-col min-w-0 mt-2.5">
        <p className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-snug break-words">
          {label}
        </p>
        {detalhe && (
          <span className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 font-semibold mt-0.5 leading-tight break-words">
            {detalhe}
          </span>
        )}
      </div>
    </Card>
  );
}

export function ModalWrapper({ titulo, children, onFechar }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-md">
      <div className="bg-white dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[95vh] sm:max-h-[90vh] self-end sm:self-center text-slate-800 dark:text-slate-100">
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-850 shrink-0">
          <h3 className="font-black text-slate-800 dark:text-white text-lg uppercase tracking-tight">{titulo}</h3>
          <button onClick={onFechar} className="w-8 h-8 flex items-center justify-center rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-300 hover:text-rose-500 dark:hover:text-rose-400 transition cursor-pointer">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-900">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ConfirmModal({ titulo, mensagem, onConfirm, onCancel }) {
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 text-slate-800 dark:text-slate-100">
        <div className="p-6 border-b border-rose-50 dark:border-rose-950/50 bg-rose-50/30 dark:bg-rose-950/20 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 flex items-center justify-center text-lg shrink-0 border border-rose-200 dark:border-rose-800/40">
            ⚠️
          </div>
          <div className="flex-1">
            <h3 className="font-black text-slate-800 dark:text-white text-base">{titulo || 'Confirmar Ação'}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{mensagem || 'Deseja realmente prosseguir?'}</p>
          </div>
        </div>
        <div className="p-6 bg-slate-50/50 dark:bg-slate-850/50 flex gap-3 border-t border-transparent dark:border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-900/30 transition active:scale-95 cursor-pointer"
          >
            🗑️ Confirmar
          </button>
        </div>
      </div>
    </div>
  );
}

const ICON_MAP = {
  Music,
  Heart,
  Sparkles,
  Shield,
  Home,
  Flame,
  BookOpen,
  Users,
  Compass,
  Clapperboard,
  Award,
  Mic,
  MessageSquare,
  Calendar,
  HelpingHand,
  Scroll,
  Smile,
  Globe,
  Video,
  Tv,
  Wrench,
  Hammer,
  Settings
};

const EMOJI_TO_ICON_MAP = {
  '🙏': HelpingHand,
  '🤲': HelpingHand,
  '🎵': Music,
  '🎶': Music,
  '🎤': Mic,
  '❤️': Heart,
  '💖': Heart,
  '👶': Sparkles,
  '👧': Sparkles,
  '🧒': Sparkles,
  '🔥': Flame,
  '📖': BookOpen,
  '👥': Users,
  '👤': Users,
  '🧭': Compass,
  '🌍': Globe,
  '🌎': Globe,
  '🌏': Globe,
  '🎬': Clapperboard,
  '🎥': Video,
  '📹': Video,
  '📺': Tv,
  '🖥️': Tv,
  '🛠️': Wrench,
  '🔧': Wrench,
  '🔨': Hammer,
  '🛡️': Shield,
  '📜': Scroll,
  '🗓️': Calendar,
  '📅': Calendar,
  '💡': Sparkles,
  '✨': Sparkles,
  '⭐': Sparkles,
  '☕': Heart,
  '🏠': Home,
  '⛪': BookOpen,
  '🏆': Award
};

const NAME_TO_ICON_MAP = {
  'louvor': Music,
  'musica': Music,
  'música': Music,
  'cultos': Scroll,
  'culto': Scroll,
  'jovens': Flame,
  'jovens go': Flame,
  'infantil': Sparkles,
  'kids': Sparkles,
  'intercessao': HelpingHand,
  'intercessão': HelpingHand,
  'oracao': HelpingHand,
  'oração': HelpingHand,
  'introducao': Heart,
  'introdução': Heart,
  'recepcao': Heart,
  'recepção': Heart,
  'boas vindas': Heart,
  'acolhimento': Heart,
  'projecao': Tv,
  'projeção': Tv,
  'midia': Clapperboard,
  'mídia': Clapperboard,
  'comunicacao': Clapperboard,
  'comunicação': Clapperboard,
  'transmissao': Video,
  'transmissão': Video,
  'manutencao': Wrench,
  'manutenção': Wrench,
  'obras': Hammer,
  'diaconato': HelpingHand,
  'social': HelpingHand,
  'missoes': Globe,
  'missões': Globe,
  'evangelismo': Compass,
  'ensino': BookOpen,
  'ebd': BookOpen,
  'seguranca': Shield,
  'segurança': Shield
};

export function MinistryIcon({ icone, nome, className = '', size = 20, style = {} }) {
  let IconComponent = null;

  // 1. Direct match in ICON_MAP (e.g. 'Music', 'Sparkles')
  if (icone && ICON_MAP[icone]) {
    IconComponent = ICON_MAP[icone];
  }

  // 2. Direct match in EMOJI_TO_ICON_MAP (e.g. '🙏' -> HelpingHand)
  if (!IconComponent && icone && EMOJI_TO_ICON_MAP[icone]) {
    // If it's the generic default emoji '🙏' and we have a specific ministry name, prefer name-based icon (e.g. Infantil -> Sparkles)
    if (icone === '🙏' && nome) {
      const lowerNome = String(nome).toLowerCase().trim();
      if (NAME_TO_ICON_MAP[lowerNome]) {
        IconComponent = NAME_TO_ICON_MAP[lowerNome];
      }
    }
    if (!IconComponent) {
      IconComponent = EMOJI_TO_ICON_MAP[icone];
    }
  }

  // 3. Case-insensitive lookup in ICON_MAP
  if (!IconComponent && icone && typeof icone === 'string') {
    const lower = icone.toLowerCase().trim();
    const foundKey = Object.keys(ICON_MAP).find(k => k.toLowerCase() === lower);
    if (foundKey) {
      IconComponent = ICON_MAP[foundKey];
    }
  }

  // 4. Try matching by ministry name if no icon found or icon is null/empty
  if (!IconComponent && nome && typeof nome === 'string') {
    const lowerNome = nome.toLowerCase().trim();
    if (NAME_TO_ICON_MAP[lowerNome]) {
      IconComponent = NAME_TO_ICON_MAP[lowerNome];
    } else {
      const matchKey = Object.keys(NAME_TO_ICON_MAP).find(k => lowerNome.includes(k));
      if (matchKey) {
        IconComponent = NAME_TO_ICON_MAP[matchKey];
      }
    }
  }

  // 5. Fallback: ALWAYS an SVG Lucide icon, never an emoji!
  if (!IconComponent) {
    IconComponent = HelpingHand;
  }

  return <IconComponent className={className} size={size} style={style} />;
}

export { default as ModalDuplicidadeCadastro } from './ModalDuplicidadeCadastro';
export { default as ModalLinkCopiado } from './ModalLinkCopiado';