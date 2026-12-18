import React, { useState, useEffect, useMemo } from 'react';
import { Folder, FolderInput, FolderPlus, X, Check, Archive } from 'lucide-react';
import {
  formatarNumeroEstudo,
  listarPastasComIndentacao,
  obterIdsSubarvorePasta
} from '../utils/estudosCelulaUtils';

export const CORES_PASTA = [
  { id: 'blue', nome: 'Azul', classeTexto: 'text-blue-600 dark:text-blue-400', classeBg: 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/60', dot: 'bg-blue-500' },
  { id: 'emerald', nome: 'Verde', classeTexto: 'text-emerald-600 dark:text-emerald-400', classeBg: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60', dot: 'bg-emerald-500' },
  { id: 'amber', nome: 'Âmbar', classeTexto: 'text-amber-600 dark:text-amber-400', classeBg: 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/60', dot: 'bg-amber-500' },
  { id: 'indigo', nome: 'Índigo', classeTexto: 'text-indigo-600 dark:text-indigo-400', classeBg: 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800/60', dot: 'bg-indigo-500' },
  { id: 'rose', nome: 'Rosa', classeTexto: 'text-rose-600 dark:text-rose-400', classeBg: 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60', dot: 'bg-rose-500' },
  { id: 'slate', nome: 'Cinza', classeTexto: 'text-slate-600 dark:text-slate-300', classeBg: 'bg-slate-100 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700', dot: 'bg-slate-500' }
];

export function obterEstiloCorPasta(corId) {
  return CORES_PASTA.find((c) => c.id === corId) || CORES_PASTA[0];
}

export function ModalFormPasta({
  aberto,
  pastaEditando = null,
  pastaPaiInicial = '',
  pastas = [],
  salvando = false,
  onFechar,
  onSalvar
}) {
  const [nome, setNome] = useState('');
  const [pastaPaiId, setPastaPaiId] = useState('');
  const [cor, setCor] = useState('blue');

  useEffect(() => {
    if (!aberto) return;
    if (pastaEditando) {
      setNome(pastaEditando.nome || '');
      setPastaPaiId(pastaEditando.pasta_pai_id ? String(pastaEditando.pasta_pai_id) : '');
      setCor(pastaEditando.cor || 'blue');
    } else {
      setNome('');
      setPastaPaiId(pastaPaiInicial ? String(pastaPaiInicial) : '');
      setCor('blue');
    }
  }, [aberto, pastaEditando, pastaPaiInicial]);

  const opcoesPastaPai = useMemo(() => {
    const ignorar = pastaEditando ? obterIdsSubarvorePasta(pastaEditando.id, pastas) : null;
    return listarPastasComIndentacao(pastas, ignorar);
  }, [pastas, pastaEditando]);

  if (!aberto) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!nome.trim()) return;
    onSalvar({
      nome: nome.trim(),
      pasta_pai_id: pastaPaiId || null,
      cor
    });
  };

  return (
    <div className="fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-[#111a30] border border-slate-200 dark:border-[#2b3954] w-full max-w-md sm:rounded-2xl rounded-t-2xl shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100">
        <div className="px-5 py-4 bg-gradient-to-r from-[#172554] to-[#1e3a8a] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center">
              <FolderPlus size={16} />
            </div>
            <div>
              <span className="block text-[9px] font-black uppercase tracking-widest text-blue-200">
                Organização de Estudos
              </span>
              <h3 className="text-sm font-extrabold">
                {pastaEditando ? 'Editar Pasta' : pastaPaiInicial ? 'Nova Subpasta' : 'Nova Pasta'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Nome da Pasta
            </label>
            <input
              type="text"
              required
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Ano 2026, 1º Semestre, Série Família..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Localização (Pasta Pai)
            </label>
            <select
              value={pastaPaiId}
              onChange={(e) => setPastaPaiId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100"
            >
              <option value="">Raiz (Pasta Principal)</option>
              {opcoesPastaPai.map(({ pasta, nivel }) => (
                <option key={pasta.id} value={String(pasta.id)}>
                  {'\u00A0\u00A0'.repeat(nivel * 2)}
                  {nivel > 0 ? '↳ ' : ''}
                  {pasta.nome}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Cor de Identificação
            </label>
            <div className="flex flex-wrap gap-2">
              {CORES_PASTA.map((c) => {
                const selecionada = cor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCor(c.id)}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition ${
                      selecionada
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-200 ring-2 ring-blue-500/20'
                        : 'border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${c.dot}`} />
                    <span>{c.nome}</span>
                    {selecionada && <Check size={12} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || !nome.trim()}
              className="px-5 py-2 rounded-xl bg-[#1e3a8a] hover:bg-blue-800 text-white text-xs font-black uppercase tracking-wider shadow-md cursor-pointer disabled:opacity-50"
            >
              {salvando ? 'Salvando...' : pastaEditando ? 'Salvar Pasta' : 'Criar Pasta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ModalMoverEstudoPasta({
  estudo = null,
  pastas = [],
  salvando = false,
  onFechar,
  onConfirmar
}) {
  const [destinoPastaId, setDestinoPastaId] = useState('');
  const [ocultarEstudo, setOcultarEstudo] = useState(false);

  useEffect(() => {
    if (!estudo) return;
    setDestinoPastaId(estudo.pasta_id ? String(estudo.pasta_id) : '');
    setOcultarEstudo(estudo.ativo === false);
  }, [estudo]);

  const opcoesPastas = useMemo(() => listarPastasComIndentacao(pastas), [pastas]);

  if (!estudo) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirmar({
      estudo,
      pastaId: destinoPastaId || null,
      ativo: !ocultarEstudo
    });
  };

  return (
    <div className="fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-[#111a30] border border-slate-200 dark:border-[#2b3954] w-full max-w-md sm:rounded-2xl rounded-t-2xl shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100">
        <div className="px-5 py-4 bg-gradient-to-r from-[#172554] to-[#1e3a8a] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <FolderInput size={16} />
            </div>
            <div className="min-w-0">
              <span className="block text-[9px] font-black uppercase tracking-widest text-blue-200">
                Mover Estudo {formatarNumeroEstudo(estudo.numero_sequencial)}
              </span>
              <h3 className="text-sm font-extrabold truncate">{estudo.titulo}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Pasta de Destino
            </label>
            <select
              value={destinoPastaId}
              onChange={(e) => setDestinoPastaId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100"
            >
              <option value="">Raiz (Sem pasta)</option>
              {opcoesPastas.map(({ pasta, nivel }) => (
                <option key={pasta.id} value={String(pasta.id)}>
                  {'\u00A0\u00A0'.repeat(nivel * 2)}
                  {nivel > 0 ? '↳ ' : ''}
                  {pasta.nome}
                </option>
              ))}
            </select>
          </div>

          <label className="p-3 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={ocultarEstudo}
              onChange={(e) => setOcultarEstudo(e.target.checked)}
              className="mt-0.5 w-4 h-4 text-amber-600 rounded"
            />
            <div className="text-xs leading-relaxed">
              <span className="font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">
                <Archive size={13} className="text-amber-500" />
                Arquivar como Oculto (apenas acervo do Pastor)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                Quando oculto, não entra na fila de liberação das células. Você poderá republicá-lo como novo estudo quando quiser.
              </span>
            </div>
          </label>

          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="px-5 py-2 rounded-xl bg-[#1e3a8a] hover:bg-blue-800 text-white text-xs font-black uppercase tracking-wider shadow-md cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <Folder size={13} />
              <span>{salvando ? 'Movendo...' : 'Salvar Local'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
