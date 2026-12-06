import { useState, useEffect, useRef } from 'react';
import { supabase } from './supabaseClient';
import { Fingerprint, Lock, Eye, EyeOff, LogOut, ShieldCheck, Loader2, KeyRound, Hash } from 'lucide-react';
import {
  suportaBiometria,
  obterMetaBiometria,
  autenticarComBiometria,
  traduzirErroBiometria
} from './utils/biometriaAuth';
import {
  PIN_TAMANHO,
  obterMetaPin,
  verificarPinBloqueio,
  resetarBloqueioPin
} from './utils/pinBloqueio';

export default function TelaBloqueio({
  usuarioLogado,
  membroLogado,
  onDesbloquear,
  onSair
}) {
  const emailAtual = String(usuarioLogado?.email || membroLogado?.email || '').trim().toLowerCase();
  const nomeExibicao = membroLogado?.nome || usuarioLogado?.nome || emailAtual || 'Usuário';
  const cargoExibicao = membroLogado?.tipo_membro || usuarioLogado?.perfil?.nome || 'Membro';
  const fotoUrl = membroLogado?.foto_url || '';

  const [biometriaDisponivel, setBiometriaDisponivel] = useState(false);
  const [metaBiometria, setMetaBiometria] = useState(() => obterMetaBiometria());
  const [metaPin, setMetaPin] = useState(() => obterMetaPin(emailAtual));
  const [modoUnlock, setModoUnlock] = useState('senha'); // 'bio' | 'pin' | 'senha'
  const [pinDigitos, setPinDigitos] = useState(() => Array(PIN_TAMANHO).fill(''));
  const pinRefs = useRef([]);

  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [carregandoBio, setCarregandoBio] = useState(false);
  const [carregandoPin, setCarregandoPin] = useState(false);
  const [carregandoSenha, setCarregandoSenha] = useState(false);
  const [erro, setErro] = useState('');

  const biometriaCorrespondeConta = Boolean(
    biometriaDisponivel &&
    metaBiometria?.email &&
    String(metaBiometria.email).trim().toLowerCase() === emailAtual
  );

  const pinDisponivel = Boolean(metaPin?.configurado && !metaPin?.bloqueadoPorErros);

  useEffect(() => {
    let ativo = true;
    const pinAtual = obterMetaPin(emailAtual);
    setMetaPin(pinAtual);

    suportaBiometria().then((ok) => {
      if (!ativo) return;
      setBiometriaDisponivel(ok);
      const meta = obterMetaBiometria();
      setMetaBiometria(meta);
      const temBio = Boolean(
        ok && meta?.email && String(meta.email).trim().toLowerCase() === emailAtual
      );
      const temPin = Boolean(pinAtual?.configurado && !pinAtual?.bloqueadoPorErros);

      if (temBio) {
        setModoUnlock('bio');
      } else if (temPin) {
        setModoUnlock('pin');
      } else {
        setModoUnlock('senha');
      }
    });
    return () => { ativo = false; };
  }, [emailAtual]);

  // Foca automaticamente na primeira caixinha do PIN quando o modo PIN está ativo
  useEffect(() => {
    if (modoUnlock === 'pin') {
      const timer = setTimeout(() => {
        pinRefs.current[0]?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [modoUnlock]);

  const handleDesbloquearBiometria = async () => {
    setCarregandoBio(true);
    setErro('');
    try {
      const cred = await autenticarComBiometria();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || !session.user) {
        const { error: errLogin } = await supabase.auth.signInWithPassword({
          email: cred.email,
          password: cred.password
        });
        if (errLogin) {
          setModoUnlock('senha');
          setErro('Sua senha foi alterada. Digite sua nova senha para desbloquear.');
          return;
        }
      }
      resetarBloqueioPin(emailAtual);
      onDesbloquear?.();
    } catch (err) {
      setErro(traduzirErroBiometria(err));
    } finally {
      setCarregandoBio(false);
    }
  };

  const validarPinCompleto = async (codigo) => {
    setCarregandoPin(true);
    setErro('');
    try {
      const res = await verificarPinBloqueio(emailAtual, codigo);
      const novoMeta = obterMetaPin(emailAtual);
      setMetaPin(novoMeta);

      if (res.ok) {
        setPinDigitos(Array(PIN_TAMANHO).fill(''));
        onDesbloquear?.();
        return;
      }

      setPinDigitos(Array(PIN_TAMANHO).fill(''));
      setErro(res.erro || 'PIN incorreto.');
      if (res.bloqueado) {
        setModoUnlock('senha');
      } else {
        setTimeout(() => pinRefs.current[0]?.focus(), 50);
      }
    } finally {
      setCarregandoPin(false);
    }
  };

  const handlePinChange = (index, rawVal) => {
    if (carregandoPin) return;
    const digits = String(rawVal || '').replace(/\D/g, '');
    setErro('');

    // Colar vários dígitos de uma vez
    if (digits.length > 1) {
      const preenchido = Array(PIN_TAMANHO).fill('');
      for (let i = 0; i < Math.min(digits.length, PIN_TAMANHO); i++) {
        preenchido[i] = digits[i];
      }
      setPinDigitos(preenchido);
      if (digits.length >= PIN_TAMANHO) {
        validarPinCompleto(preenchido.join(''));
      } else {
        pinRefs.current[digits.length]?.focus();
      }
      return;
    }

    const prox = [...pinDigitos];
    prox[index] = digits;
    setPinDigitos(prox);

    if (digits && index < PIN_TAMANHO - 1) {
      pinRefs.current[index + 1]?.focus();
    }

    const completo = prox.join('');
    if (completo.length === PIN_TAMANHO) {
      validarPinCompleto(completo);
    }
  };

  const handlePinKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !pinDigitos[index] && index > 0) {
      const prox = [...pinDigitos];
      prox[index - 1] = '';
      setPinDigitos(prox);
      pinRefs.current[index - 1]?.focus();
    }
  };

  const handleDesbloquearSenha = async (e) => {
    e.preventDefault();
    if (!senha.trim()) {
      setErro('Digite sua senha para desbloquear.');
      return;
    }
    setCarregandoSenha(true);
    setErro('');
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: emailAtual,
        password: senha.trim()
      });
      if (error) {
        setErro('Senha incorreta. Tente novamente.');
        return;
      }
      resetarBloqueioPin(emailAtual);
      setSenha('');
      onDesbloquear?.();
    } catch {
      setErro('Erro ao validar senha. Verifique sua conexão.');
    } finally {
      setCarregandoSenha(false);
    }
  };

  const iniciais = nomeExibicao
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div
      className="fixed inset-0 z-[300] min-h-dvh flex flex-col items-center justify-between bg-gradient-to-br from-[#06112b] via-[#0d2252] to-[#062c2b] text-white px-5 py-8 sm:py-10 overflow-y-auto"
      aria-label="Tela de bloqueio MIB Church"
    >
      {/* Brilhos decorativos sutis */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-blue-500/20 blur-3xl" />
      </div>

      {/* Topo: Logo transparente + selo de sessão protegida */}
      <div className="relative z-10 flex flex-col items-center gap-2.5" style={{ backgroundColor: 'transparent' }}>
        <div className="flex items-center gap-2.5" style={{ backgroundColor: 'transparent' }}>
          <img
            src="/logo-mib-mundau.png"
            alt="Logo MIB Church"
            style={{ backgroundColor: 'transparent' }}
            className="h-10 w-10 object-contain bg-transparent"
          />
          <div className="text-left" style={{ backgroundColor: 'transparent' }}>
            <span className="font-extrabold text-white text-base tracking-tight block leading-tight">
              MIB Church
            </span>
            <span className="text-[9px] font-black text-blue-300/80 uppercase tracking-widest block">
              Sistema de Gestão
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-black uppercase tracking-widest text-emerald-300">
          <Lock size={11} /> Sessão Bloqueada
        </span>
      </div>

      {/* Centro: Perfil do usuário + Desbloqueio Biométrico / PIN 6 dígitos / Senha */}
      <div className="relative z-10 w-full max-w-sm my-6 p-6 rounded-3xl bg-white/[0.06] backdrop-blur-xl border border-white/15 shadow-2xl space-y-5">
        {/* Avatar + Nome */}
        <div className="flex flex-col items-center text-center space-y-2.5" style={{ backgroundColor: 'transparent' }}>
          <div className="relative" style={{ backgroundColor: 'transparent' }}>
            {fotoUrl ? (
              <img
                src={fotoUrl}
                alt={nomeExibicao}
                className="w-20 h-20 rounded-2xl object-cover ring-4 ring-emerald-400/30 shadow-xl"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-600 to-emerald-600 flex items-center justify-center text-2xl font-black text-white ring-4 ring-emerald-400/30 shadow-xl">
                {iniciais || 'M'}
              </div>
            )}
            <div className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-emerald-500 border-2 border-[#0b1b3d] flex items-center justify-center text-white shadow-md">
              <ShieldCheck size={14} />
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-lg font-black text-white leading-tight">{nomeExibicao}</h1>
            <p className="text-xs text-blue-200/75 truncate max-w-[260px]">{emailAtual}</p>
            <span className="inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-blue-500/25 text-blue-200 border border-blue-400/30">
              {cargoExibicao}
            </span>
          </div>
        </div>

        {/* Erro */}
        {erro && (
          <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-100 text-xs font-bold text-center">
            {erro}
          </div>
        )}

        {/* MODO 1: IMPRESSÃO DIGITAL */}
        {modoUnlock === 'bio' && biometriaCorrespondeConta && (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleDesbloquearBiometria}
              disabled={carregandoBio}
              className="w-full py-4 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 active:scale-[0.98] text-white font-black text-sm flex flex-col items-center justify-center gap-1.5 shadow-lg shadow-emerald-950/50 cursor-pointer disabled:opacity-60 transition"
            >
              {carregandoBio ? (
                <Loader2 size={28} className="animate-spin" />
              ) : (
                <Fingerprint size={32} strokeWidth={2} />
              )}
              <span>{carregandoBio ? 'Validando digital...' : 'Desbloquear com Impressão Digital'}</span>
            </button>
          </div>
        )}

        {/* MODO 2: PIN DE 6 DÍGITOS (IDEAL PARA DESKTOP) */}
        {modoUnlock === 'pin' && pinDisponivel && (
          <div className="space-y-3">
            <p className="text-[11px] font-black uppercase tracking-widest text-emerald-300 text-center">
              Digite seu PIN de 6 dígitos
            </p>

            <div className="grid grid-cols-6 gap-2">
              {pinDigitos.map((dig, idx) => (
                <input
                  key={idx}
                  ref={(el) => { pinRefs.current[idx] = el; }}
                  type="password"
                  inputMode="numeric"
                  maxLength={PIN_TAMANHO}
                  value={dig}
                  disabled={carregandoPin}
                  onChange={(e) => handlePinChange(idx, e.target.value)}
                  onKeyDown={(e) => handlePinKeyDown(idx, e)}
                  aria-label={`Dígito ${idx + 1} do PIN`}
                  className="w-full h-12 rounded-xl bg-slate-950/70 border border-white/20 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30 text-center text-lg font-black text-white outline-none transition"
                />
              ))}
            </div>

            {carregandoPin && (
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-300">
                <Loader2 size={14} className="animate-spin" />
                <span>Verificando PIN...</span>
              </div>
            )}
          </div>
        )}

        {/* MODO 3: SENHA COMPLETA */}
        {modoUnlock === 'senha' && (
          <form onSubmit={handleDesbloquearSenha} className="space-y-3">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-blue-200/80 mb-1.5">
                Digite sua senha para desbloquear
              </label>
              <div className="relative flex items-center">
                <input
                  type={mostrarSenha ? 'text' : 'password'}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  autoFocus
                  className="w-full pl-3.5 pr-10 py-3 rounded-xl bg-slate-950/60 border border-white/15 focus:border-emerald-400 text-sm text-white placeholder:text-slate-400 outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha((prev) => !prev)}
                  className="absolute right-3 text-slate-400 hover:text-white cursor-pointer"
                  aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {mostrarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={carregandoSenha}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60 transition"
            >
              {carregandoSenha ? <Loader2 size={16} className="animate-spin" /> : <Lock size={15} />}
              <span>{carregandoSenha ? 'Verificando...' : 'Desbloquear'}</span>
            </button>
          </form>
        )}

        {/* Alternadores rápidos entre métodos disponíveis */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1 border-t border-white/10">
          {biometriaCorrespondeConta && modoUnlock !== 'bio' && (
            <button
              type="button"
              onClick={() => { setErro(''); setModoUnlock('bio'); }}
              className="text-xs font-bold text-emerald-300 hover:text-white flex items-center gap-1 cursor-pointer transition"
            >
              <Fingerprint size={13} /> Usar digital
            </button>
          )}
          {pinDisponivel && modoUnlock !== 'pin' && (
            <button
              type="button"
              onClick={() => {
                setErro('');
                setPinDigitos(Array(PIN_TAMANHO).fill(''));
                setModoUnlock('pin');
              }}
              className="text-xs font-bold text-emerald-300 hover:text-white flex items-center gap-1 cursor-pointer transition"
            >
              <Hash size={13} /> Usar PIN (6 dígitos)
            </button>
          )}
          {modoUnlock !== 'senha' && (
            <button
              type="button"
              onClick={() => { setErro(''); setModoUnlock('senha'); }}
              className="text-xs font-bold text-blue-200/80 hover:text-white flex items-center gap-1 cursor-pointer transition"
            >
              <KeyRound size={13} /> Usar senha
            </button>
          )}
        </div>
      </div>

      {/* Rodapé: Trocar de conta / Sair */}
      <div className="relative z-10 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onSair}
          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold text-blue-100 flex items-center gap-1.5 cursor-pointer transition"
        >
          <LogOut size={14} /> Trocar de conta / Sair
        </button>
        <p className="text-[10px] text-blue-200/50 text-center">
          {!pinDisponivel && !biometriaCorrespondeConta
            ? 'Dica: ative um PIN rápido de 6 dígitos em Configurações → Aparência.'
            : 'Sua tela foi protegida automaticamente por inatividade.'}
        </p>
      </div>
    </div>
  );
}
