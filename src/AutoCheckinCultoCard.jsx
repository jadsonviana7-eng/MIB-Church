import React, { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { CheckCircle2, QrCode, Sparkles, UserCheck } from 'lucide-react';
import {
  buscarCultoAbertoHojeParaMembro,
  buscarFamiliaresVinculados,
  formatarDataCultoBR,
  invalidarCachePresencaCultos
} from './utils/presencaCultosUtils';

export default function AutoCheckinCultoCard({
  membroLogado,
  ehEquipeRecepcao = false,
  onAbrirRecepcao = null
}) {
  const [infoCulto, setInfoCulto] = useState({ sessao: null, jaPresente: false, tabelaDisponivel: true });
  const [familiares, setFamiliares] = useState([]);
  const [famSelecionados, setFamSelecionados] = useState([]);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    if (!membroLogado?.id) return undefined;

    buscarCultoAbertoHojeParaMembro(membroLogado.id).then((res) => {
      if (!ativo) return;
      setInfoCulto(res);
      if (res.sessao && !res.jaPresente) {
        buscarFamiliaresVinculados(membroLogado.id).then((fams) => {
          if (ativo) setFamiliares(fams || []);
        });
      }
    });

    return () => { ativo = false; };
  }, [membroLogado?.id]);

  if (!infoCulto.tabelaDisponivel) return null;
  if (!infoCulto.sessao && !ehEquipeRecepcao) return null;

  const handleConfirmar = async () => {
    if (!infoCulto.sessao?.codigo_checkin) return;
    setConfirmando(true);
    setErro('');
    try {
      const { data, error } = await supabase.rpc('registrar_auto_checkin_culto', {
        p_codigo_checkin: infoCulto.sessao.codigo_checkin,
        p_familia_ids: famSelecionados.length > 0 ? famSelecionados : null
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Não foi possível confirmar presença.');

      invalidarCachePresencaCultos();
      setInfoCulto((prev) => ({ ...prev, jaPresente: true }));
    } catch (e) {
      setErro(e?.message || 'Erro ao confirmar presença.');
    } finally {
      setConfirmando(false);
    }
  };

  const toggleFam = (id) => {
    const str = String(id);
    setFamSelecionados((prev) => (prev.includes(str) ? prev.filter((x) => x !== str) : [...prev, str]));
  };

  return (
    <div className="space-y-3">
      {infoCulto.sessao && (
        <div
          className={`rounded-3xl p-4 sm:p-5 border shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            infoCulto.jaPresente
              ? 'bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/35 dark:to-[#131d31] border-emerald-200 dark:border-emerald-800/60 text-slate-800 dark:text-slate-100'
              : 'bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-indigo-800 text-white border-blue-400/30'
          }`}
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                infoCulto.jaPresente
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white/15 text-emerald-300 border border-white/20'
              }`}
            >
              {infoCulto.jaPresente ? <CheckCircle2 size={22} /> : <QrCode size={22} />}
            </div>
            <div className="min-w-0 space-y-1">
              <span
                className={`text-[10px] font-black uppercase tracking-widest block ${
                  infoCulto.jaPresente ? 'text-emerald-700 dark:text-emerald-300' : 'text-emerald-200'
                }`}
              >
                {infoCulto.jaPresente ? 'Presença Confirmada no Culto' : 'Auto Check-in Aberto Hoje'}
              </span>
              <h4 className="text-sm sm:text-base font-black truncate">
                {infoCulto.sessao.titulo} · {formatarDataCultoBR(infoCulto.sessao.data_culto)}
                {infoCulto.sessao.horario ? ` às ${infoCulto.sessao.horario}` : ''}
              </h4>
              {!infoCulto.jaPresente && familiares.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                  <span className="text-[11px] text-blue-100 font-bold">Incluir família:</span>
                  {familiares.map((f) => (
                    <label key={f.id} className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={famSelecionados.includes(String(f.id))}
                        onChange={() => toggleFam(f.id)}
                        className="w-3.5 h-3.5 rounded text-emerald-500"
                      />
                      <span>{f.nome.split(' ')[0]}</span>
                    </label>
                  ))}
                </div>
              )}
              {erro && <p className="text-xs text-rose-200 font-bold">{erro}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!infoCulto.jaPresente && (
              <button
                type="button"
                disabled={confirmando}
                onClick={handleConfirmar}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Sparkles size={14} />
                <span>{confirmando ? 'Confirmando...' : 'Estou no Culto'}</span>
              </button>
            )}
            {ehEquipeRecepcao && onAbrirRecepcao && (
              <button
                type="button"
                onClick={onAbrirRecepcao}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ${
                  infoCulto.jaPresente
                    ? 'bg-[#1e3a8a] text-white'
                    : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
                }`}
              >
                <UserCheck size={14} />
                <span>Check-in Recepção</span>
              </button>
            )}
          </div>
        </div>
      )}

      {!infoCulto.sessao && ehEquipeRecepcao && onAbrirRecepcao && (
        <div className="rounded-2xl p-3.5 bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-blue-900 dark:text-blue-200">
            <UserCheck size={17} className="text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              <strong>Equipe de Recepção / Introdução:</strong> acesse o painel para abrir o culto e registrar presenças.
            </span>
          </div>
          <button
            type="button"
            onClick={onAbrirRecepcao}
            className="px-3.5 py-2 rounded-xl bg-[#1e3a8a] text-white text-xs font-extrabold shrink-0 cursor-pointer"
          >
            Abrir Recepção
          </button>
        </div>
      )}
    </div>
  );
}
