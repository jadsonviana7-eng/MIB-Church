import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Calendar,
  Copy,
  Check,
  HeartHandshake,
  Printer,
  QrCode,
  Sparkles,
  X
} from 'lucide-react';
import {
  dataHojeBrasilia,
  formatarDataCultoBR,
  sugerirTituloCultoHoje
} from './utils/presencaCultosUtils';

export function ModalAbrirSessaoCulto({ aberto, salvando, onFechar, onSalvar }) {
  const [titulo, setTitulo] = useState('');
  const [dataCulto, setDataCulto] = useState('');
  const [horario, setHorario] = useState('19:00');
  const [checkinAberto, setCheckinAberto] = useState(true);

  useEffect(() => {
    if (!aberto) return;
    setTitulo(sugerirTituloCultoHoje());
    setDataCulto(dataHojeBrasilia());
    const dia = new Date().getDay();
    setHorario(dia === 0 ? '18:00' : '19:00');
    setCheckinAberto(true);
  }, [aberto]);

  if (!aberto) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!titulo.trim()) return;
    onSalvar({
      titulo: titulo.trim(),
      data_culto: dataCulto || dataHojeBrasilia(),
      horario: horario.trim() || null,
      checkin_aberto: checkinAberto
    });
  };

  return (
    <div className="fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-[#111a30] border border-slate-200 dark:border-[#2b3954] w-full max-w-md sm:rounded-2xl rounded-t-2xl shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100">
        <div className="px-5 py-4 bg-gradient-to-r from-[#172554] to-[#1e3a8a] text-white flex items-center justify-between">
          <div>
            <span className="text-[9px] font-black uppercase tracking-widest text-blue-200 block">
              Registro de Presença
            </span>
            <h3 className="text-sm sm:text-base font-extrabold">Abrir Sessão de Culto</h3>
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
              Nome do Culto
            </label>
            <input
              type="text"
              required
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ex: Culto da Família, Culto de Ensino..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Data
              </label>
              <input
                type="date"
                required
                value={dataCulto}
                onChange={(e) => setDataCulto(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold dark:[color-scheme:dark]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Horário
              </label>
              <input
                type="time"
                value={horario}
                onChange={(e) => setHorario(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <label className="p-3 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={checkinAberto}
              onChange={(e) => setCheckinAberto(e.target.checked)}
              className="mt-0.5 w-4 h-4 text-emerald-600 rounded"
            />
            <div className="text-xs">
              <strong className="block text-slate-800 dark:text-white">Auto Check-in Liberado no App e QR do Telão</strong>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Permite que os próprios membros confirmem presença pelo celular dentro da janela da data do culto.
              </span>
            </div>
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || !titulo.trim()}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-black uppercase tracking-wider shadow-md cursor-pointer disabled:opacity-50"
            >
              {salvando ? 'Abrindo...' : 'Abrir Culto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ModalQrCodeTelao({ sessao, onFechar }) {
  const [copiado, setCopiado] = useState(false);

  if (!sessao) return null;

  const urlCheckin =
    typeof window !== 'undefined'
      ? `${window.location.origin}/checkin-culto?codigo=${encodeURIComponent(sessao.codigo_checkin)}`
      : `/checkin-culto?codigo=${sessao.codigo_checkin}`;

  const copiarLink = () => {
    navigator.clipboard?.writeText(urlCheckin).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-[140] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl overflow-hidden bg-gradient-to-br from-[#0f172a] via-[#172554] to-[#1e3a8a] text-white border border-white/15 shadow-2xl">
        <div className="px-6 py-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <QrCode size={18} className="text-emerald-300" />
            <span className="text-xs font-black uppercase tracking-widest text-blue-200">
              Auto Check-in · Projeção no Telão / Entrada
            </span>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={14} />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              onClick={onFechar}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-10 text-center space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 text-emerald-200 text-[11px] font-black uppercase tracking-wider mb-2">
              <Sparkles size={13} />
              Bem-vindo à MIB Church
            </span>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">{sessao.titulo}</h2>
            <p className="text-sm text-blue-200 mt-1 flex items-center justify-center gap-1.5">
              <Calendar size={14} />
              <span>{formatarDataCultoBR(sessao.data_culto)}{sessao.horario ? ` às ${sessao.horario}` : ''}</span>
            </p>
          </div>

          <div
            data-keep-light="true"
            className="inline-block p-5 rounded-3xl bg-white keep-white qr-box shadow-2xl"
            style={{ backgroundColor: '#ffffff' }}
          >
            <QRCodeSVG
              value={urlCheckin}
              size={240}
              bgColor="#ffffff"
              fgColor="#0f172a"
              level="M"
              marginSize={2}
            />
          </div>

          <div className="space-y-2 max-w-md mx-auto">
            <p className="text-sm sm:text-base font-bold text-white">
              Aponte a câmera do celular para confirmar sua presença (e da sua família)!
            </p>
            <p className="text-xs text-blue-200/85">
              Ou acesse o App MIB Church com sua conta e toque em <strong>Confirmar Presença</strong>.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2 print:hidden">
              <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 font-mono text-xs font-black tracking-widest">
                {sessao.codigo_checkin}
              </span>
              <button
                type="button"
                onClick={copiarLink}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                {copiado ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiado ? 'Link Copiado!' : 'Copiar Link'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ModalRegistrarCuidado({ alvo, salvando, onFechar, onSalvar }) {
  const [motivo, setMotivo] = useState('ausencia_cultos');
  const [status, setStatus] = useState('contatado');
  const [observacao, setObservacao] = useState('');

  useEffect(() => {
    if (!alvo) return;
    setMotivo(alvo.ultimoCuidado?.motivo_suspeito || 'ausencia_cultos');
    setStatus(alvo.ultimoCuidado?.status === 'em_acompanhamento' ? 'contatado' : (alvo.ultimoCuidado?.status || 'contatado'));
    setObservacao('');
  }, [alvo]);

  if (!alvo) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSalvar({
      pessoa_id: alvo.pessoa.id,
      motivo_suspeito: motivo,
      status,
      observacao: observacao.trim() || null
    });
  };

  return (
    <div className="fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-[#111a30] border border-slate-200 dark:border-[#2b3954] w-full max-w-md sm:rounded-2xl rounded-t-2xl shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100">
        <div className="px-5 py-4 bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-rose-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <HeartHandshake size={16} />
            </div>
            <div className="min-w-0">
              <span className="text-[9px] font-black uppercase tracking-widest text-rose-200 block">
                Cuidado Pastoral Privado
              </span>
              <h3 className="text-sm font-extrabold truncate">{alvo.pessoa.nome}</h3>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Situação / Motivo
              </label>
              <select
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold"
              >
                <option value="ausencia_cultos">Ausência nos cultos</option>
                <option value="doenca">Doença / Saúde</option>
                <option value="desanimo">Desânimo / Esfriamento</option>
                <option value="viagem">Viagem</option>
                <option value="trabalho">Escala de Trabalho</option>
                <option value="outro">Outro motivo</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Andamento do Cuidado
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold"
              >
                <option value="em_acompanhamento">Em acompanhamento</option>
                <option value="contatado">Ligação / Mensagem enviada</option>
                <option value="visitado">Visita realizada</option>
                <option value="resolvido">Acompanhamento concluído</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Observação Pastoral (visível apenas p/ liderança autorizada)
            </label>
            <textarea
              rows={3}
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex: Conversamos por telefone, está se recuperando de uma gripe e pediu oração..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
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
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 text-white text-xs font-black uppercase tracking-wider shadow-md cursor-pointer disabled:opacity-50"
            >
              {salvando ? 'Salvando...' : 'Registrar Acompanhamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
