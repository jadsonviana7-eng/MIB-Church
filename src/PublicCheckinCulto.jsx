import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabaseClient';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  LogIn,
  QrCode,
  Sparkles,
  Users,
  AlertTriangle
} from 'lucide-react';
import {
  buscarFamiliaresVinculados,
  formatarDataCultoBR,
  invalidarCachePresencaCultos
} from './utils/presencaCultosUtils';

export default function PublicCheckinCulto() {
  const codigoCheckin = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('codigo') || '').trim().toUpperCase();
  }, []);

  const [carregando, setCarregando] = useState(true);
  const [sessaoAuth, setSessaoAuth] = useState(null);
  const [pessoaAtual, setPessoaAtual] = useState(null);
  const [familiares, setFamiliares] = useState([]);
  const [familiaresSelecionados, setFamiliaresSelecionados] = useState([]);
  const [sessaoCulto, setSessaoCulto] = useState(null);
  const [codigoManual, setCodigoManual] = useState(codigoCheckin);

  // Login inline seguro caso o membro ainda não esteja logado no navegador
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [autenticando, setAutenticando] = useState(false);

  const [enviando, setEnviando] = useState(false);
  const [confirmado, setConfirmado] = useState(null);
  const [erro, setErro] = useState('');

  const carregarDadosAutenticado = async (user, codigoAlvo) => {
    setErro('');
    try {
      const emailUser = String(user?.email || '').trim().toLowerCase();
      let pRow = null;
      const { data: porAuth } = await supabase
        .from('pessoas')
        .select('id, nome, foto_url')
        .eq('auth_user_id', user.id)
        .neq('status', 'excluido')
        .limit(1)
        .maybeSingle();

      if (porAuth) {
        pRow = porAuth;
      } else if (emailUser) {
        const { data: porEmail } = await supabase
          .from('pessoas')
          .select('id, nome, foto_url')
          .ilike('email', emailUser)
          .neq('status', 'excluido')
          .limit(1)
          .maybeSingle();
        pRow = porEmail || null;
      }

      setPessoaAtual(pRow || null);

      if (pRow?.id) {
        const fams = await buscarFamiliaresVinculados(pRow.id);
        setFamiliares(fams);
      }

      if (codigoAlvo) {
        const { data: culto } = await supabase
          .from('cultos_sessoes')
          .select('id, titulo, data_culto, horario, codigo_checkin, checkin_aberto')
          .eq('codigo_checkin', codigoAlvo)
          .maybeSingle();
        setSessaoCulto(culto || null);
      }
    } catch (e) {
      setErro('Não foi possível carregar os dados do check-in: ' + (e?.message || e));
    }
  };

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!ativo) return;
        setSessaoAuth(session || null);
        if (session?.user) {
          await carregarDadosAutenticado(session.user, codigoCheckin);
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => { ativo = false; };
  }, [codigoCheckin]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setErro('');
    setAutenticando(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: senha
      });
      if (error) throw error;
      setSessaoAuth(data.session);
      if (data.session?.user) {
        await carregarDadosAutenticado(data.session.user, codigoManual.trim().toUpperCase());
      }
    } catch (err) {
      setErro('Email ou senha inválidos: ' + (err?.message || err));
    } finally {
      setAutenticando(false);
    }
  };

  const handleConfirmarCheckin = async () => {
    const cod = (codigoManual || codigoCheckin).trim().toUpperCase();
    if (!cod) {
      setErro('Informe o código do culto exibido no telão ou recepção.');
      return;
    }

    setEnviando(true);
    setErro('');
    try {
      const { data, error } = await supabase.rpc('registrar_auto_checkin_culto', {
        p_codigo_checkin: cod,
        p_familia_ids: familiaresSelecionados.length > 0 ? familiaresSelecionados : null
      });
      if (error) throw error;
      if (!data?.ok) {
        throw new Error(data?.error || 'Não foi possível confirmar a presença.');
      }
      invalidarCachePresencaCultos();
      setConfirmado(data);
    } catch (err) {
      setErro(err?.message || 'Erro ao registrar auto check-in.');
    } finally {
      setEnviando(false);
    }
  };

  const alternarFamiliar = (id) => {
    const idStr = String(id);
    setFamiliaresSelecionados((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0f172a] via-[#172554] to-[#1e3a8a] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#111a30] text-slate-800 dark:text-slate-100 shadow-2xl border border-white/15 overflow-hidden">
        <div className="px-6 py-5 bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-emerald-800 text-white">
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-emerald-200 mb-1">
            <QrCode size={13} />
            <span>Auto Check-in · MIB Church</span>
          </div>
          <h1 className="text-xl font-black tracking-tight">Presença no Culto</h1>
          {sessaoCulto && (
            <p className="text-xs text-blue-100 mt-1 flex items-center gap-2">
              <Calendar size={12} /> {sessaoCulto.titulo} · {formatarDataCultoBR(sessaoCulto.data_culto)}
              {sessaoCulto.horario && <><Clock size={12} /> {sessaoCulto.horario}</>}
            </p>
          )}
        </div>

        <div className="p-6 space-y-4">
          {carregando ? (
            <div className="py-10 text-center text-xs text-slate-400 animate-pulse">
              Verificando acesso...
            </div>
          ) : confirmado ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <CheckCircle2 size={36} />
              </div>
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  Presença Confirmada!
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {confirmado.titulo} ({formatarDataCultoBR(confirmado.data_culto)})
                </p>
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 mt-2">
                  Que Deus abençoe sua vida e sua família neste culto!
                </p>
              </div>
              <a
                href="/app"
                className="inline-flex items-center justify-center w-full py-3 rounded-xl bg-[#1e3a8a] hover:bg-blue-800 text-white text-xs font-black uppercase tracking-wider"
              >
                Abrir App MIB Church
              </a>
            </div>
          ) : !sessaoAuth ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2.5">
                <Lock size={16} className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                <span>
                  Por segurança, entre com seu login de membro da MIB Church para confirmar sua presença no culto.
                </span>
              </div>

              {erro && (
                <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle size={14} />
                  <span>{erro}</span>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">E-mail de acesso</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Senha</label>
                <input
                  type="password"
                  required
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs font-bold"
                />
              </div>
              <button
                type="submit"
                disabled={autenticando}
                className="w-full py-3 rounded-xl bg-[#1e3a8a] hover:bg-blue-800 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn size={15} />
                <span>{autenticando ? 'Entrando...' : 'Entrar e Continuar'}</span>
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {pessoaAtual && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-black flex items-center justify-center shrink-0">
                    {pessoaAtual.nome?.charAt(0) || 'M'}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">Membro conectado</span>
                    <strong className="text-sm font-extrabold truncate block">{pessoaAtual.nome}</strong>
                  </div>
                </div>
              )}

              {!codigoCheckin && (
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Código do Culto (Telão / Recepção)
                  </label>
                  <input
                    type="text"
                    value={codigoManual}
                    onChange={(e) => setCodigoManual(e.target.value.toUpperCase())}
                    placeholder="Ex: MIB4K9P2"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] font-mono text-sm font-black tracking-widest uppercase"
                  />
                </div>
              )}

              {familiares.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 space-y-2">
                  <span className="text-xs font-extrabold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <Users size={14} />
                    Marcar familiares que estão com você hoje:
                  </span>
                  <div className="space-y-1.5">
                    {familiares.map((fam) => (
                      <label key={fam.id} className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={familiaresSelecionados.includes(String(fam.id))}
                          onChange={() => alternarFamiliar(fam.id)}
                          className="w-4 h-4 text-emerald-600 rounded"
                        />
                        <span>{fam.nome}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {erro && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle size={14} />
                  <span>{erro}</span>
                </div>
              )}

              <button
                type="button"
                disabled={enviando || !pessoaAtual}
                onClick={handleConfirmarCheckin}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Sparkles size={15} />
                <span>{enviando ? 'Confirmando...' : 'Confirmar Presença no Culto'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
