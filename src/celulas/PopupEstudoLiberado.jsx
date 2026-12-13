import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Sparkles,
  Unlock,
  X,
  ArrowRight,
  ScrollText
} from 'lucide-react';
import { formatarDataBR, formatarNumeroEstudo } from '../utils/estudosCelulaUtils';
import ModalLeitorEstudo from './ModalLeitorEstudo';

export default function PopupEstudoLiberado({
  estudo,
  celulaNome = '',
  onFechar,
  onIrParaEstudos = null
}) {
  const [leitorAberto, setLeitorAberto] = useState(false);

  if (!estudo) return null;

  const numeroFmt = formatarNumeroEstudo(estudo.numero_sequencial);
  const dataFmt = formatarDataBR(estudo.data_postagem);

  if (leitorAberto) {
    return (
      <ModalLeitorEstudo
        estudo={estudo}
        onFechar={() => setLeitorAberto(false)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-300">
      <div className="relative bg-white dark:bg-[#131d31] border border-emerald-200/80 dark:border-emerald-500/30 w-full max-w-xl max-h-[92dvh] rounded-[28px] shadow-[0_24px_70px_-12px_rgba(16,185,129,0.45)] flex flex-col overflow-hidden animate-in zoom-in-95 duration-300 text-slate-800 dark:text-slate-100">
        {/* Topo Celebrativo com Brilho */}
        <div className="relative overflow-hidden px-5 pt-6 pb-5 bg-gradient-to-br from-[#064e3b] via-emerald-700 to-teal-700 dark:from-[#0f2454] dark:via-emerald-800 dark:to-teal-800 text-white shrink-0">
          <div className="absolute -right-8 -top-10 w-40 h-40 rounded-full bg-amber-300/20 blur-2xl pointer-events-none" />
          <div className="absolute -left-10 -bottom-10 w-36 h-36 rounded-full bg-emerald-300/20 blur-2xl pointer-events-none" />

          <button
            type="button"
            onClick={onFechar}
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition cursor-pointer z-10"
            aria-label="Fechar"
          >
            <X size={16} />
          </button>

          <div className="relative z-10 flex flex-col items-center text-center space-y-2.5">
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur-md border border-white/30 flex items-center justify-center shadow-lg">
                <Unlock size={30} className="text-amber-300" strokeWidth={2.2} />
              </div>
              <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-md">
                <Sparkles size={13} strokeWidth={2.5} />
              </span>
            </div>

            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/95 text-slate-950 text-[10px] font-black uppercase tracking-widest shadow-xs">
                <Check size={11} strokeWidth={3} />
                Relatório Salvo com Sucesso
              </span>
              <h3 className="text-lg sm:text-xl font-black tracking-tight text-white">
                Parabéns! Novo Estudo Liberado
              </h3>
              <p className="text-xs text-emerald-100/90 max-w-md mx-auto leading-relaxed">
                {celulaNome ? (
                  <>A célula <strong>{celulaNome}</strong> desbloqueou o estudo semanal ao registrar o relatório da reunião.</>
                ) : (
                  <>Sua célula desbloqueou o estudo semanal ao registrar o relatório da reunião.</>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Conteúdo do Estudo Desbloqueado */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/80 to-teal-50/50 dark:from-[#172542] dark:to-[#132238] border border-emerald-200/80 dark:border-emerald-500/25 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-black tracking-wider shadow-xs">
                <BookOpen size={12} />
                ESTUDO {numeroFmt}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-300">
                <Calendar size={12} className="text-emerald-600 dark:text-emerald-400" />
                Postado em {dataFmt}
              </span>
            </div>

            <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
              {estudo.titulo}
            </h4>

            {estudo.referencia_biblica && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#0d162a] border border-emerald-200/70 dark:border-[#2b3954] text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <ScrollText size={13} />
                <span>{estudo.referencia_biblica}</span>
              </div>
            )}

            {estudo.resumo && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {estudo.resumo}
              </p>
            )}
          </div>

          <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
            Lembrete: apenas os <strong>últimos 3 estudos</strong> liberados permanecem disponíveis para consulta na sua célula.
          </p>
        </div>

        {/* Rodapé de Ações */}
        <div className="px-5 py-4 bg-slate-50 dark:bg-[#0d162a] border-t border-slate-200/80 dark:border-[#24334f] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLeitorAberto(true)}
            className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#17223b] hover:bg-slate-100 dark:hover:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <BookOpen size={14} className="text-emerald-600 dark:text-emerald-400" />
            <span>Ler Estudo Agora</span>
          </button>

          <div className="flex items-center gap-2">
            {onIrParaEstudos && (
              <button
                type="button"
                onClick={onIrParaEstudos}
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition shadow-sm"
              >
                <span>Ver Estudos</span>
                <ArrowRight size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={onFechar}
              className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-600/25 cursor-pointer transition active:scale-95"
            >
              Concluir
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
