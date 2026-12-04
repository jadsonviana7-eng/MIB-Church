import { useState, useEffect, useRef } from 'react';
import { supabase } from './supabaseClient';
import { Eye, EyeOff, Fingerprint, Trash2 } from 'lucide-react';
import {
  suportaBiometria,
  obterMetaBiometria,
  cadastrarBiometria,
  autenticarComBiometria,
  removerBiometria,
  traduzirErroBiometria
} from './utils/biometriaAuth';
import {
  sessaoEstaExpirada,
  obterTempoExpiracaoMin,
  formatarLabelExpiracao
} from './utils/sessaoExpiracao';

/* ── perfis (usados apenas internamente) ── */
const perfisAcesso = [
  { id: 'admin', nome: 'Admin', iniciais: 'AD' },
  { id: 'pastor', nome: 'Pastor', iniciais: 'PR' },
  { id: 'lider-celula', nome: 'Líder de Célula', iniciais: 'LC' },
  { id: 'membro', nome: 'Membro', iniciais: 'MB' },
  { id: 'secretaria', nome: 'Secretaria', iniciais: 'SC' },
  { id: 'tesouraria', nome: 'Tesouraria', iniciais: 'TS' },
];

function normalizarPermissaoLogin(perm) {
  if (!perm) return 'membro';
  const p = String(perm).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (p === 'secretaria' || p === 'secretario') return 'secretaria';
  if (p === 'tesouraria' || p === 'tesoureiro' || p === 'tesoureira' || p === 'financeiro') return 'tesouraria';
  if (p === 'pastor' || p === 'pastora') return 'pastor';
  if (p === 'admin' || p === 'administrador') return 'admin';
  if (p.includes('lider') || p.includes('celula') || p.includes('supervisor')) return 'lider-celula';
  return p;
}

/* ── modos da tela ── */
const MODO = {
  LOGIN: 'login',
  ESQUECEU: 'esqueceu',
  VERIFICAR_CODIGO: 'verificar_codigo',
  NOVA_SENHA: 'nova_senha',
  ALTERAR_SENHA_PADRAO: 'alterar_senha_padrao'
};

function traduzirErroAuth(msg) {
  if (!msg) return 'Ocorreu um erro. Tente novamente.';
  if (msg.includes('For security purposes')) return 'Por segurança, aguarde 60 segundos antes de solicitar um novo código.';
  if (msg.includes('rate limit') || msg.includes('over_email_send_rate_limit')) return 'Limite de envio de e-mails excedido. Aguarde alguns minutos e tente novamente.';
  if (msg.includes('User not found') || msg.includes('email not found') || msg.includes('Unable to validate email address')) return 'Nenhum usuário encontrado com este e-mail no Supabase Auth.';
  if (msg.includes('Invalid token') || msg.includes('Token has expired') || msg.includes('otp_expired')) return 'Código ou link expirado/inválido. Solicite um novo código.';
  if (msg.includes('Invalid login credentials')) return 'E-mail ou senha incorretos.';
  return msg;
}

/* ──────────────────────────────────────────────── */

export default function TelaLogin({ onEntrar }) {
  const [modo, setModo] = useState(MODO.LOGIN);
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [senha, setSenha] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [lembrar, setLembrar] = useState(true);
  const [dadosUsuarioTemp, setDadosUsuarioTemp] = useState(null);
  const [erro, setErro] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mostrarNovaSenha, setMostrarNovaSenha] = useState(false);
  const [mostrarConfirmarSenha, setMostrarConfirmarSenha] = useState(false);
  const [perfilIdentificado, setPerfilIdentificado] = useState(null);
  const [biometriaSuportada, setBiometriaSuportada] = useState(false);
  const [metaBiometria, setMetaBiometria] = useState(() => obterMetaBiometria());
  const [ativarBiometriaNoLogin, setAtivarBiometriaNoLogin] = useState(false);
  const [loadingBiometria, setLoadingBiometria] = useState(false);
  const canvasRef = useRef(null);

  useEffect(() => {
    let ativo = true;
    suportaBiometria().then((ok) => {
      if (ativo) setBiometriaSuportada(ok);
    });
    try {
      const msgExp = sessionStorage.getItem('mibSessaoExpiradaMsg');
      if (msgExp) {
        setInfo(msgExp);
        sessionStorage.removeItem('mibSessaoExpiradaMsg');
      }
    } catch {
      // ignore
    }
    return () => { ativo = false; };
  }, []);

  /* verificar sessão existente e escutar eventos de recuperação */
  useEffect(() => {
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    const isRecoveryUrl = hash.includes('type=recovery') || hash.includes('access_token') || search.includes('reset=1') || search.includes('code=');

    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session && session.user) {
          const sessaoSalva = localStorage.getItem('mibChurchSessao');
          
          if (isRecoveryUrl || modo === MODO.VERIFICAR_CODIGO || modo === MODO.NOVA_SENHA) {
            setModo(MODO.NOVA_SENHA);
            setInfo('Sessão de redefinição validada. Digite sua nova senha abaixo.');
            if (window.history && window.history.replaceState) {
              window.history.replaceState({}, document.title, window.location.pathname);
            }
            return;
          }

          if (!sessaoSalva || sessaoEstaExpirada()) {
            // Sessão incompleta ou expirada por inatividade (ex: app fechado no celular por mais de 15 min)
            const expirou = Boolean(sessaoSalva && sessaoEstaExpirada());
            localStorage.removeItem('mibChurchSessao');
            await supabase.auth.signOut();
            if (expirou) {
              setInfo(
                `Sua sessão foi encerrada após ${formatarLabelExpiracao(obterTempoExpiracaoMin())} de inatividade. Entre novamente ou use sua impressão digital.`
              );
            }
            return;
          }
          // Busca o perfil real no banco para a sessão ativa
          const { data: pData } = await supabase.from('pessoas')
            .select('nome, permissao, permissoes_json')
            .eq('email', session.user.email)
            .maybeSingle();
          const pId = normalizarPermissaoLogin(pData?.permissao);
          const perfil = perfisAcesso.find(p => p.id === pId) || perfisAcesso.find(p => p.id === 'membro');
          onEntrar({
            id: session.user.id,
            email: session.user.email,
            nome: pData?.nome,
            perfil,
            permissoes_json: pData?.permissoes_json || {},
            lembrarAcesso: true
          });
        }
      } catch {
        // Mantem a tela de login disponível quando a sessão não puder ser verificada.
      }
    })();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        setModo(MODO.NOVA_SENHA);
        setInfo('Link/Código verificado com sucesso! Digite sua nova senha abaixo.');
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, [onEntrar]);

  /* canvas partículas */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf;
    const resize = () => { canvas.width = canvas.offsetWidth; canvas.height = canvas.offsetHeight; };
    resize();
    window.addEventListener('resize', resize);

    const N = 38;
    const pts = Array.from({ length: N }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1 + Math.random() * 1.6,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      a: 0.15 + Math.random() * 0.45,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pts.forEach(p => {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0) p.x = canvas.width;
        if (p.x > canvas.width) p.x = 0;
        if (p.y < 0) p.y = canvas.height;
        if (p.y > canvas.height) p.y = 0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(147,197,253,${p.a})`;
        ctx.fill();
      });
      /* linhas */
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 110) {
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.strokeStyle = `rgba(147,197,253,${0.08 * (1 - dist / 110)})`;
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);

  /* ── buscar perfil real no banco ── */
  async function buscarPerfilNoBanco(emailDigitado) {
    const e = emailDigitado.trim().toLowerCase();
    // Regex simples para validar se o e-mail parece concluído
    const regexEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!regexEmail.test(e)) {
      setPerfilIdentificado(null);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('pessoas')
        .select('permissao')
        .eq('email', e)
        .maybeSingle();

      if (data && data.permissao) {
        const pId = normalizarPermissaoLogin(data.permissao);
        const perfil = perfisAcesso.find(x => x.id === pId) || perfisAcesso.find(x => x.id === 'membro');
        setPerfilIdentificado(perfil);
      } else {
        setPerfilIdentificado(null);
      }
    } catch {
      setPerfilIdentificado(null);
    }
  }

  /* ── helper de timeout para evitar travamento infinito em rede 4G/mobile ── */
  function comTimeout(promise, ms, msgErro) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error(msgErro)), ms))
    ]);
  }

  /* ── handlers ── */
  async function handleLogin(e) {
    e.preventDefault();
    if (!email.trim() || !senha.trim()) { setErro('Informe e-mail e senha.'); return; }
    setLoading(true); setErro(''); setInfo('');
    try {
      const { data, error } = await comTimeout(
        supabase.auth.signInWithPassword({ email: email.trim(), password: senha.trim() }),
        20000,
        'Tempo esgotado ao conectar com o servidor. Verifique sua internet e tente novamente.'
      );
      if (error) { setErro(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : traduzirErroAuth(error.message)); return; }
      if (data?.user) {
        // Ao logar, busca a permissão oficial da tabela pessoas (com timeout seguro de 8s)
        let pData = null;
        try {
          const resP = await comTimeout(
            supabase.from('pessoas')
              .select('nome, permissao, permissoes_json')
              .eq('email', data.user.email)
              .maybeSingle(),
            8000,
            'timeout_perfil'
          );
          pData = resP?.data || null;
        } catch {
          pData = null;
        }
        const pId = normalizarPermissaoLogin(pData?.permissao);
        const perfil = perfisAcesso.find(p => p.id === pId) || perfisAcesso.find(p => p.id === 'membro');
        const sessaoUsuario = {
          id: data.user.id,
          email: data.user.email,
          nome: pData?.nome,
          perfil,
          permissoes_json: pData?.permissoes_json || {},
          lembrarAcesso: lembrar
        };

        // Se o usuário logou usando uma senha padrão, redireciona para cadastrar definitiva
        const senhasPadrao = ['mib123', 'mib@123', 'mudar123', 'senha123', '123456', '12345678', 'mib2026', 'igreja123', 'mib2026@', 'mibchurch'];
        if (senhasPadrao.includes(senha.trim().toLowerCase())) {
          setDadosUsuarioTemp(sessaoUsuario);
          setNovaSenha('');
          setConfirmarSenha('');
          setModo(MODO.ALTERAR_SENHA_PADRAO);
        } else {
          if (ativarBiometriaNoLogin && biometriaSuportada) {
            try {
              const meta = await comTimeout(
                cadastrarBiometria({
                  email: data.user.email,
                  password: senha.trim(),
                  nome: pData?.nome || data.user.email
                }),
                15000,
                'Tempo esgotado na biometria.'
              );
              setMetaBiometria(meta);
            } catch {
              // Se o leitor digital expirar ou for cancelado, o login normal continua imediatamente
            }
          }
          onEntrar(sessaoUsuario);
        }
      }
    } catch (err) {
      setErro(err?.message || 'Erro ao conectar. Tente novamente.');
    }
    finally { setLoading(false); }
  }

  async function handleLoginBiometria() {
    setLoadingBiometria(true);
    setErro('');
    setInfo('');
    try {
      const cred = await autenticarComBiometria();
      const { data, error } = await comTimeout(
        supabase.auth.signInWithPassword({
          email: cred.email,
          password: cred.password
        }),
        20000,
        'Tempo esgotado ao conectar com o servidor. Verifique sua internet e tente novamente.'
      );
      if (error) {
        if (error.message === 'Invalid login credentials') {
          setEmail(cred.email);
          setAtivarBiometriaNoLogin(true);
          setErro('Sua senha foi alterada. Entre com a nova senha abaixo para atualizar sua impressão digital.');
          return;
        }
        setErro(traduzirErroAuth(error.message));
        return;
      }
      if (data?.user) {
        let pData = null;
        try {
          const resP = await comTimeout(
            supabase.from('pessoas')
              .select('nome, permissao, permissoes_json')
              .eq('email', data.user.email)
              .maybeSingle(),
            8000,
            'timeout_perfil'
          );
          pData = resP?.data || null;
        } catch {
          pData = null;
        }
        const pId = normalizarPermissaoLogin(pData?.permissao);
        const perfil = perfisAcesso.find(p => p.id === pId) || perfisAcesso.find(p => p.id === 'membro');
        onEntrar({
          id: data.user.id,
          email: data.user.email,
          nome: pData?.nome,
          perfil,
          permissoes_json: pData?.permissoes_json || {},
          lembrarAcesso: true
        });
      }
    } catch (err) {
      setErro(traduzirErroBiometria(err));
    } finally {
      setLoadingBiometria(false);
    }
  }

  async function handleRemoverBiometria() {
    await removerBiometria();
    setMetaBiometria(null);
    setInfo('Impressão digital removida deste dispositivo.');
  }

  async function handleAlterarSenhaPadraoSubmit(e) {
    e.preventDefault();
    if (novaSenha.length < 6) { setErro('A senha deve ter ao menos 6 caracteres.'); return; }
    if (novaSenha !== confirmarSenha) { setErro('As senhas não coincidem.'); return; }
    setLoading(true); setErro(''); setInfo('');
    try {
      const { error } = await supabase.auth.updateUser({ password: novaSenha });
      if (error) { setErro(error.message); return; }

      setInfo('Senha definitiva cadastrada com sucesso! Redirecionando...');
      setTimeout(() => {
        if (dadosUsuarioTemp) {
          onEntrar(dadosUsuarioTemp);
        }
      }, 1000);
    } catch {
      setErro('Erro ao atualizar senha. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }

  async function handleEsqueceu(e) {
    e.preventDefault();
    if (!email.trim()) { setErro('Informe seu e-mail.'); return; }
    setLoading(true); setErro(''); setInfo('');
    try {
      const eClean = email.trim().toLowerCase();
      const { error } = await supabase.auth.resetPasswordForEmail(eClean, {
        redirectTo: window.location.origin + '/?reset=1',
      });
      if (error) { setErro(traduzirErroAuth(error.message)); return; }
      
      setModo(MODO.VERIFICAR_CODIGO);
      setInfo('Código e link de redefinição enviados com sucesso! Verifique sua caixa de entrada e a pasta de SPAM.');
    } catch { setErro('Erro ao enviar e-mail de redefinição. Tente novamente.'); }
    finally { setLoading(false); }
  }

  async function handleVerificarCodigo(e) {
    e.preventDefault();
    if (!codigo.trim()) { setErro('Informe o código de recuperação enviado por e-mail.'); return; }
    if (codigo.trim().length < 6) { setErro('Informe o código completo enviado por e-mail.'); return; }
    setLoading(true); setErro(''); setInfo('');
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: codigo.trim(),
        type: 'recovery',
      });
      if (error) { setErro(traduzirErroAuth(error.message)); return; }
      setModo(MODO.NOVA_SENHA);
      setInfo('Código validado com sucesso! Digite sua nova senha.');
    } catch { setErro('Erro ao verificar código. Tente novamente.'); }
    finally { setLoading(false); }
  }

  async function handleNovaSenha(e) {
    e.preventDefault();
    if (novaSenha.length < 6) { setErro('A senha deve ter ao menos 6 caracteres.'); return; }
    if (novaSenha !== confirmarSenha) { setErro('As senhas não coincidem.'); return; }
    setLoading(true); setErro(''); setInfo('');
    try {
      const { error } = await supabase.auth.updateUser({ password: novaSenha });
      if (error) { setErro(traduzirErroAuth(error.message)); return; }
      
      await supabase.auth.signOut();
      setInfo('Senha redefinida com sucesso! Faça login com sua nova senha.');
      setSenha('');
      setNovaSenha('');
      setConfirmarSenha('');
      setCodigo('');
      setModo(MODO.LOGIN);
    } catch { setErro('Erro ao atualizar senha. Tente novamente.'); }
    finally { setLoading(false); }
  }

  const mudarModo = (m) => { setModo(m); setErro(''); setInfo(''); setCodigo(''); };

  /* ── render ── */
  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@700;900&family=Nunito:wght@400;600;700;800;900&family=Roboto:wght@400;500;700;900&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        .tl-root {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #050d1a;
          font-family: 'Nunito', sans-serif;
          padding: 1rem;
        }
 
        /* ── card principal ── */
        .tl-card {
          width: 100%;
          max-width: 960px;
          display: grid;
          grid-template-columns: 1fr 420px;
          border-radius: 24px;
          overflow: hidden;
          box-shadow: 0 32px 80px rgba(0,0,0,.7), 0 0 0 1px rgba(255,255,255,.06);
          position: relative;
        }
 
        /* ── painel esquerdo ── */
        .tl-left {
          position: relative;
          background: linear-gradient(140deg, #03152e 0%, #061e40 50%, #0a2a5e 100%);
          padding: 2rem 2.5rem; /* Ajuste o primeiro valor (3rem) para aumentar/diminuir o respiro vertical */
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          overflow: hidden;
          min-height: 400px; /* Altere este valor para definir a altura total do card */
        }
 
        .tl-canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
        }
 
        /* ilustração central */
        .tl-illustration {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: none;
        }
        .tl-illustration svg {
          width: 68%;
          opacity: 0.10;
        }
 
        /* linha de luz horizontal */
        .tl-glow-line {
          position: absolute;
          left: 0; right: 0;
          top: 55%;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(96,165,250,.5), transparent);
        }
 
        .tl-badge {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: .5rem;
          background: rgba(255,255,255,.06);
          border: 1px solid rgba(255,255,255,.12);
          border-radius: 999px;
          padding: .35rem .9rem;
          font-size: .65rem;
          font-weight: 800;
          letter-spacing: .18em;
          text-transform: uppercase;
          color: #93c5fd;
        }
        .tl-badge-dot {
          width: 6px; height: 6px;
          border-radius: 50%;
          background: #60a5fa;
          box-shadow: 0 0 6px #60a5fa;
          animation: pulse 2s infinite;
        }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.4} }
 
        .tl-headline {
          position: relative;
          margin-top: auto;
        }
        .tl-headline h1 {
          font-family: 'Cinzel', serif;
          font-size: clamp(1.5rem, 3vw, 2.1rem);
          font-weight: 900;
          color: #fff;
          line-height: 1.2;
          letter-spacing: .03em;
        }
        .tl-headline h1 span { color: #60a5fa; }
        .tl-headline p {
          margin-top: .85rem;
          font-size: .82rem;
          color: #94a3b8;
          line-height: 1.7;
          max-width: 340px;
        }
 
        /* versículo */
        .tl-verse {
          position: relative;
          margin-top: 2rem;
          padding: 1rem 1.25rem;
          border-left: 3px solid #2563eb;
          background: rgba(37,99,235,.1);
          border-radius: 0 12px 12px 0;
        }
        .tl-verse q {
          font-size: .78rem;
          font-style: italic;
          color: #bfdbfe;
          line-height: 1.65;
          quotes: none;
        }
        .tl-verse cite {
          display: block;
          margin-top: .5rem;
          font-size: .68rem;
          font-weight: 800;
          letter-spacing: .1em;
          text-transform: uppercase;
          color: #60a5fa;
        }

        /* logo no topo */
        .tl-logo-wrap {
          position: relative;
          display: flex;
          align-items: center;
          gap: 1rem;
        }
        .tl-logo-img {
          height: 100px;
          object-fit: contain;
          filter: drop-shadow(0 2px 8px rgba(0,0,0,.5));
          position: relative;
          top: -25px;  /* Ajuste para cima: use valores negativos para subir */
          left: 90px; /* Ajuste lateral: negativo para esquerda, positivo para direita */
        }

        /* ── painel direito ── */
        .tl-right {
          background: #ffffff;
          padding: 2.8rem 2.5rem; /* Ajuste o primeiro valor (2.8rem) para alinhar com o lado esquerdo */
          display: flex;
          flex-direction: column;
          justify-content: center;
          font-family: 'Roboto', sans-serif;
        }

        .tl-right-title {
          font-family: 'Roboto', sans-serif;
          font-size: 1.35rem;
          font-weight: 700;
          color: #334155;
          margin-bottom: .3rem;
        }
        .tl-right-sub {
          font-size: .8rem;
          color: #64748b;
          margin-bottom: 1.8rem;
          line-height: 1.5;
        }

        /* campos */
        .tl-field { margin-bottom: 1rem; }
        .tl-label {
          display: block;
          font-size: .68rem;
          font-weight: 800;
          letter-spacing: .12em;
          text-transform: uppercase;
          color: #475569;
          margin-bottom: .4rem;
        }
        .tl-input {
          width: 100%;
          padding: .78rem 1rem;
          border: 1.5px solid #e2e8f0;
          border-radius: 12px;
          font-size: .875rem;
          font-family: 'Roboto', sans-serif;
          color: #334155;
          background: #f8fafc;
          transition: border-color .2s, box-shadow .2s, background .2s;
          outline: none;
        }
        .tl-input:focus {
          border-color: #3b82f6;
          background: #fff;
          box-shadow: 0 0 0 3px rgba(59,130,246,.15);
        }
        .tl-input-wrap {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
        }
        .tl-input-wrap .tl-input {
          padding-right: 2.75rem;
        }
        .tl-toggle-pwd {
          position: absolute;
          right: 0.75rem;
          background: transparent;
          border: none;
          color: #94a3b8;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 0.35rem;
          border-radius: 8px;
          transition: color .15s, background-color .15s;
        }
        .tl-toggle-pwd:hover {
          color: #1e293b;
          background-color: #f1f5f9;
        }

        /* chip perfil */
        .tl-perfil-chip {
          display: flex;
          align-items: center;
          gap: .6rem;
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          border-radius: 10px;
          padding: .6rem .9rem;
          margin-bottom: 1rem;
        }
        .tl-perfil-icon {
          width: 28px; height: 28px;
          border-radius: 8px;
          background: #2563eb;
          color: #fff;
          font-size: .62rem;
          font-weight: 900;
          display: flex; align-items: center; justify-content: center;
          letter-spacing: .04em;
          flex-shrink: 0;
        }
        .tl-perfil-info p:first-child {
          font-size: .65rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: .1em;
          color: #3b82f6;
        }
        .tl-perfil-info p:last-child {
          font-size: .8rem;
          font-weight: 700;
          color: #1e3a5f;
        }

        /* checkbox */
        .tl-check-row {
          display: flex; align-items: center; gap: .5rem;
          margin-bottom: 1.2rem;
          font-size: .78rem;
          font-weight: 600;
          color: #64748b;
          cursor: pointer;
          user-select: none;
        }
        .tl-check-row input { accent-color: #2563eb; width: 15px; height: 15px; cursor: pointer; }

        /* botão principal */
        .tl-btn {
          width: 100%;
          padding: .85rem;
          border-radius: 12px;
          border: none;
          cursor: pointer;
          font-family: 'Roboto', sans-serif;
          font-size: .875rem;
          font-weight: 900;
          letter-spacing: .04em;
          transition: all .2s;
        }
        .tl-btn-primary {
          background: linear-gradient(135deg, #1d4ed8, #2563eb);
          color: #fff;
          box-shadow: 0 4px 16px rgba(37,99,235,.35);
        }
        .tl-btn-primary:hover:not(:disabled) {
          background: linear-gradient(135deg, #1e40af, #1d4ed8);
          box-shadow: 0 6px 20px rgba(37,99,235,.45);
          transform: translateY(-1px);
        }
        .tl-btn-primary:disabled { opacity: .6; cursor: not-allowed; transform: none; }

        /* link */
        .tl-link {
          background: none; border: none; padding: 0;
          font-family: 'Roboto', sans-serif;
          font-size: .78rem;
          font-weight: 700;
          color: #2563eb;
          cursor: pointer;
          text-decoration: underline;
          text-underline-offset: 2px;
        }
        .tl-link:hover { color: #1d4ed8; }

        .tl-actions-row {
          display: flex; align-items: center; justify-content: space-between;
          margin-bottom: 1.2rem;
        }

        /* alertas */
        .tl-alert {
          padding: .75rem 1rem;
          border-radius: 10px;
          font-size: .78rem;
          font-weight: 700;
          margin-bottom: 1rem;
        }
        .tl-alert-err  { background: #fff1f2; border: 1px solid #fecdd3; color: #be123c; }
        .tl-alert-info { background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; }

        /* divider */
        .tl-divider {
          text-align: center;
          font-size: .7rem;
          font-weight: 700;
          letter-spacing: .12em;
          text-transform: uppercase;
          color: #94a3b8;
          margin: 1.4rem 0;
          position: relative;
        }
        .tl-divider::before, .tl-divider::after {
          content: '';
          position: absolute;
          top: 50%;
          width: 38%;
          height: 1px;
          background: #e2e8f0;
        }
        .tl-divider::before { left: 0; }
        .tl-divider::after  { right: 0; }

        /* voltar link */
        .tl-back {
          display: flex; align-items: center; gap: .35rem;
          font-size: .75rem; font-weight: 700; color: #64748b;
          background: none; border: none; cursor: pointer;
          font-family: 'Roboto', sans-serif;
          margin-bottom: 1.4rem;
          padding: 0;
        }
        .tl-back:hover { color: #2563eb; }

        /* responsive */
        @media (max-width: 700px) {
          .tl-root { padding: 0; align-items: stretch; justify-content: stretch; }
          .tl-card { 
            grid-template-columns: 1fr; 
            max-width: none; 
            border-radius: 0; 
            min-height: 100vh; 
            min-height: 100dvh; 
            box-shadow: none; 
            display: flex; 
            flex-direction: column;
            border: none;
          }
          .tl-left { 
            height: 38vh;
            min-height: 220px; 
            padding: 1.5rem; 
            display: flex;
            align-items: center; 
            justify-content: center; 
            flex-direction: column;
            flex-shrink: 0;
          }
          .tl-illustration { display: none; }
          .tl-glow-line { display: none; }
          
          /* Exibir lema em tamanho compacto e centralizado no mobile */
          .tl-headline { 
            display: block; 
            text-align: center; 
            margin-top: 0.75rem;
          }
          .tl-headline h1 { 
            font-size: 1.45rem; 
            text-align: center; 
            line-height: 1.35; 
            font-family: 'Cinzel', serif; 
            font-weight: 900;
            color: #fff;
          }
          .tl-headline h1 span { color: #60a5fa; }
          .tl-headline p { display: none; }
          .tl-badge { display: none; }
          .tl-verse { display: none; }
          
          .tl-logo-wrap { justify-content: center; width: 100%; display: flex; }
          .tl-logo-img { position: relative; top: 0; left: 0; height: 90px; margin: 0 auto; display: block; }
          
          .tl-right { 
            flex: 1; 
            padding: 2.25rem 1.75rem; 
            display: flex;
            flex-direction: column;
            justify-content: center;
          }
          .tl-right-title { font-size: 1.35rem; text-align: center; margin-bottom: 0.25rem; }
          .tl-right-sub { font-size: 0.82rem; text-align: center; margin-bottom: 1.75rem; }
          
          .tl-field { margin-bottom: 1.15rem; }
          .tl-label { margin-bottom: 0.45rem; font-size: 0.72rem; }
          .tl-input { padding: 0.78rem 1rem; font-size: 0.875rem; border-radius: 12px; }
          
          .tl-perfil-chip { padding: 0.6rem 0.9rem; margin-bottom: 1.15rem; border-radius: 10px; }
          .tl-alert { padding: 0.75rem 1rem; font-size: 0.78rem; margin-bottom: 1.15rem; border-radius: 10px; }
          
          .tl-actions-row { 
            flex-direction: row; 
            justify-content: space-between; 
            align-items: center; 
            margin-bottom: 1.3rem; 
            gap: 0;
          }
          .tl-check-row { font-size: 0.8rem; margin: 0; }
          .tl-link { font-size: 0.8rem; }
          
          .tl-btn { padding: 0.85rem; font-size: 0.875rem; border-radius: 12px; }
          .tl-divider { margin: 1.2rem 0; }
          .tl-back { margin-bottom: 1.3rem; }
        }

        /* ── biometria (impressão digital) ── */
        .tl-bio-wrap {
          margin-bottom: 1.2rem;
        }
        .tl-bio-btn {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 0.85rem;
          padding: 0.85rem 1rem;
          border-radius: 14px;
          border: 1.5px solid #bfdbfe;
          background: linear-gradient(135deg, #eff6ff 0%, #ecfdf5 100%);
          color: #0f172a;
          cursor: pointer;
          text-align: left;
          transition: transform .15s, box-shadow .2s, border-color .2s;
        }
        .tl-bio-btn:hover:not(:disabled) {
          border-color: #3b82f6;
          box-shadow: 0 6px 18px -6px rgba(37, 99, 235, 0.25);
          transform: translateY(-1px);
        }
        .tl-bio-btn:active:not(:disabled) {
          transform: scale(0.99);
        }
        .tl-bio-btn:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }
        .tl-bio-icon {
          width: 44px;
          height: 44px;
          border-radius: 12px;
          background: linear-gradient(135deg, #1d4ed8, #059669);
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 4px 12px rgba(29, 78, 216, 0.25);
        }
        .tl-bio-text {
          flex: 1;
          min-width: 0;
        }
        .tl-bio-title {
          font-size: 0.86rem;
          font-weight: 800;
          color: #0f172a;
          line-height: 1.25;
        }
        .tl-bio-sub {
          font-size: 0.72rem;
          font-weight: 500;
          color: #475569;
          margin-top: 2px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tl-bio-remove {
          margin-top: 0.45rem;
          display: inline-flex;
          align-items: center;
          gap: 0.3rem;
          background: transparent;
          border: none;
          font-size: 0.7rem;
          font-weight: 600;
          color: #94a3b8;
          cursor: pointer;
          padding: 2px 4px;
          transition: color .15s;
        }
        .tl-bio-remove:hover { color: #ef4444; }
        .tl-bio-sep {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          margin: 1rem 0 1.1rem;
          font-size: 0.68rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: #94a3b8;
        }
        .tl-bio-sep::before,
        .tl-bio-sep::after {
          content: '';
          flex: 1;
          height: 1px;
          background: #e2e8f0;
        }
        .tl-bio-opt {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          margin: 0.75rem 0 1rem;
          padding: 0.6rem 0.75rem;
          border-radius: 10px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          font-size: 0.76rem;
          font-weight: 600;
          color: #334155;
          cursor: pointer;
          user-select: none;
        }
        .tl-bio-opt input {
          accent-color: #1d4ed8;
          width: 15px;
          height: 15px;
          cursor: pointer;
        }
      `}</style>

      <div className="tl-root">
        <div className="tl-card">

          {/* ── ESQUERDA ── */}
          <div className="tl-left">
            <canvas ref={canvasRef} className="tl-canvas" />

            {/* ilustração SVG comunidade */}
            <div className="tl-illustration">
              <svg viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg">
                {/* pessoas em círculo */}
                {[0, 60, 120, 180, 240, 300].map((deg, i) => {
                  const rad = (deg * Math.PI) / 180;
                  const cx = 100 + 62 * Math.cos(rad);
                  const cy = 100 + 62 * Math.sin(rad);
                  return (
                    <g key={i}>
                      <circle cx={cx} cy={cy - 6} r="9" fill="white" />
                      <ellipse cx={cx} cy={cy + 9} rx="11" ry="7" fill="white" />
                    </g>
                  );
                })}
                {/* conexões */}
                {[0, 60, 120, 180, 240, 300].map((deg, i) => {
                  const rad = (deg * Math.PI) / 180;
                  const cx = 100 + 62 * Math.cos(rad);
                  const cy = 100 + 62 * Math.sin(rad);
                  return <line key={i} x1={cx} y1={cy} x2="100" y2="100" stroke="white" strokeWidth="1.5" />;
                })}
                {/* chama central */}
                <circle cx="100" cy="100" r="16" fill="white" />
                <path d="M100 88 C96 92 93 96 94 101 C95 106 100 109 100 109 C100 109 105 106 106 101 C107 96 104 92 100 88Z" fill="#1d4ed8" />
                <path d="M100 95 C98 97 97 100 98 102 C99 104 100 105 100 105 C100 105 101 104 102 102 C103 100 102 97 100 95Z" fill="#60a5fa" />
              </svg>
            </div>

            <div className="tl-glow-line" />

            {/* logo */}
            <div className="tl-logo-wrap">
              <img
                src="/logo-betesda-mundau.png"
                alt="MIB Church"
                className="tl-logo-img"
                onError={e => { e.target.style.display = 'none'; }}
              />
            </div>

            {/* texto */}
            <div className="tl-headline">
              <div className="tl-badge">
                <span className="tl-badge-dot" />
                Sistema de Gestão
              </div>
              <h1 style={{ marginTop: '.8rem' }}>
                Vivemos como<br />
                <span>família</span>, crescendo<br />
                na Palavra.
              </h1>
              <p>Plataforma integrada de gestão de membros, células e vida ministerial.</p>
            </div>

            <div className="tl-verse">
              <q>E perseveravam na doutrina dos apóstolos, e na comunhão, e no partir do pão, e nas orações.</q>
              <cite>Atos 2:42</cite>
            </div>
          </div>

          {/* ── DIREITA ── */}
          <div className="tl-right">

            {/* ──── MODO: LOGIN ──── */}
            {modo === MODO.LOGIN && (
              <form onSubmit={handleLogin} noValidate>
                <p className="tl-right-title">Bem vindo ao MIB Church</p>
                <p className="tl-right-sub">Acesse o painel com seu e-mail e senha ministerial.</p>

                {/* Acesso rápido por Impressão Digital (quando ativado neste dispositivo) */}
                {biometriaSuportada && metaBiometria && (
                  <div className="tl-bio-wrap">
                    <button
                      type="button"
                      className="tl-bio-btn"
                      onClick={handleLoginBiometria}
                      disabled={loadingBiometria || loading}
                    >
                      <div className="tl-bio-icon">
                        <Fingerprint size={24} />
                      </div>
                      <div className="tl-bio-text">
                        <div className="tl-bio-title">
                          {loadingBiometria ? 'Aguardando impressão digital…' : 'Entrar com Impressão Digital'}
                        </div>
                        <div className="tl-bio-sub">
                          {metaBiometria.nome || metaBiometria.email}
                        </div>
                      </div>
                    </button>
                    <div style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="tl-bio-remove"
                        onClick={handleRemoverBiometria}
                      >
                        <Trash2 size={12} /> Remover biometria deste dispositivo
                      </button>
                    </div>
                    <div className="tl-bio-sep">ou entre com e-mail e senha</div>
                  </div>
                )}

                <div className="tl-field">
                  <label className="tl-label" htmlFor="email">E-mail</label>
                  <input
                    id="email"
                    type="email"
                    className="tl-input"
                    placeholder="nome@betesda.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    onBlur={() => buscarPerfilNoBanco(email)}
                    autoComplete="email"
                  />
                </div>

                {/* chip de perfil identificado */}
                {perfilIdentificado && (
                  <div className="tl-perfil-chip">
                    <div className="tl-perfil-icon">{perfilIdentificado.iniciais}</div>
                    <div className="tl-perfil-info">
                      <p>Perfil identificado</p>
                      <p>{perfilIdentificado.nome}</p>
                    </div>
                  </div>
                )}

                <div className="tl-field">
                  <label className="tl-label" htmlFor="senha">Senha</label>
                  <div className="tl-input-wrap">
                    <input
                      id="senha"
                      type={mostrarSenha ? "text" : "password"}
                      className="tl-input"
                      placeholder="••••••••"
                      value={senha}
                      onChange={e => setSenha(e.target.value)}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="tl-toggle-pwd"
                      onClick={() => setMostrarSenha(!mostrarSenha)}
                      title={mostrarSenha ? "Ocultar senha" : "Visualizar senha"}
                      aria-label={mostrarSenha ? "Ocultar senha" : "Visualizar senha"}
                    >
                      {mostrarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div className="tl-actions-row">
                  <label className="tl-check-row" style={{ margin: 0 }}>
                    <input type="checkbox" checked={lembrar} onChange={e => setLembrar(e.target.checked)} />
                    Manter acesso
                  </label>
                  <button type="button" className="tl-link" onClick={() => mudarModo(MODO.ESQUECEU)}>
                    Esqueceu a senha?
                  </button>
                </div>

                {biometriaSuportada && (
                  <label className="tl-bio-opt">
                    <input
                      type="checkbox"
                      checked={ativarBiometriaNoLogin}
                      onChange={e => setAtivarBiometriaNoLogin(e.target.checked)}
                    />
                    <Fingerprint size={16} style={{ color: '#1d4ed8', flexShrink: 0 }} />
                    <span>
                      {metaBiometria
                        ? 'Atualizar login por impressão digital neste dispositivo'
                        : 'Ativar login por impressão digital neste dispositivo'}
                    </span>
                  </label>
                )}

                {erro && <div className="tl-alert tl-alert-err">{erro}</div>}
                {info && <div className="tl-alert tl-alert-info">{info}</div>}

                <button type="submit" className="tl-btn tl-btn-primary" disabled={loading || loadingBiometria}>
                  {loading ? 'Autenticando…' : 'Entrar no Sistema'}
                </button>
              </form>
            )}

            {/* ──── MODO: ESQUECEU ──── */}
            {modo === MODO.ESQUECEU && (
              <form onSubmit={handleEsqueceu} noValidate>
                <button type="button" className="tl-back" onClick={() => mudarModo(MODO.LOGIN)}>
                  ← Voltar ao login
                </button>

                <p className="tl-right-title">Redefinir senha</p>
                <p className="tl-right-sub">
                  Informe o e-mail cadastrado para enviarmos o código e o link de redefinição.
                </p>

                <div className="tl-field">
                  <label className="tl-label" htmlFor="email-reset">E-mail</label>
                  <input
                    id="email-reset"
                    type="email"
                    className="tl-input"
                    placeholder="nome@betesda.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>

                {erro && <div className="tl-alert tl-alert-err">{erro}</div>}
                {info && <div className="tl-alert tl-alert-info">{info}</div>}

                <button type="submit" className="tl-btn tl-btn-primary" disabled={loading}>
                  {loading ? 'Enviando código…' : 'Enviar código de redefinição →'}
                </button>

                <div style={{ marginTop: '1rem', textAlign: 'center' }}>
                  <button type="button" className="tl-link" onClick={() => mudarModo(MODO.VERIFICAR_CODIGO)}>
                    Já possui o código de recuperação? Digitar código
                  </button>
                </div>
              </form>
            )}

            {/* ──── MODO: VERIFICAR CÓDIGO (OTP) ──── */}
            {modo === MODO.VERIFICAR_CODIGO && (
              <form onSubmit={handleVerificarCodigo} noValidate>
                <button type="button" className="tl-back" onClick={() => mudarModo(MODO.ESQUECEU)}>
                  ← Alterar e-mail
                </button>

                <p className="tl-right-title">Verificar código</p>
                <p className="tl-right-sub">
                  Digite o código enviado para <strong>{email}</strong> ou clique no link recebido por e-mail.
                </p>

                <div className="tl-field">
                  <label className="tl-label" htmlFor="codigo-otp">Código de verificação</label>
                  <input
                    id="codigo-otp"
                    type="text"
                    className="tl-input"
                    placeholder="Ex: 12345678"
                    maxLength={8}
                    value={codigo}
                    onChange={e => setCodigo(e.target.value.replace(/\D/g, ''))}
                    style={{ letterSpacing: '0.25em', fontSize: '1.1rem', textAlign: 'center', fontWeight: '700' }}
                  />
                </div>

                {erro && <div className="tl-alert tl-alert-err">{erro}</div>}
                {info && <div className="tl-alert tl-alert-info">{info}</div>}

                <button type="submit" className="tl-btn tl-btn-primary" disabled={loading || codigo.trim().length < 6}>
                  {loading ? 'Verificando…' : 'Validar Código →'}
                </button>

                <div style={{ marginTop: '1.2rem', textAlign: 'center', fontSize: '0.78rem', color: '#64748b' }}>
                  Não recebeu o e-mail? Verifique sua pasta de <strong>SPAM</strong> ou{' '}
                  <button type="button" className="tl-link" onClick={handleEsqueceu} disabled={loading}>
                    reenviar código
                  </button>.
                </div>
              </form>
            )}

            {/* ──── MODO: NOVA SENHA ──── */}
            {modo === MODO.NOVA_SENHA && (
              <form onSubmit={handleNovaSenha} noValidate>
                <button type="button" className="tl-back" onClick={() => mudarModo(MODO.LOGIN)}>
                  ← Voltar ao login
                </button>

                <p className="tl-right-title">Criar nova senha</p>
                <p className="tl-right-sub">Escolha uma nova senha para acessar o MIB Church.</p>

                <div className="tl-field">
                  <label className="tl-label" htmlFor="nova">Nova senha</label>
                  <div className="tl-input-wrap">
                    <input
                      id="nova"
                      type={mostrarNovaSenha ? "text" : "password"}
                      className="tl-input"
                      placeholder="Mínimo 6 caracteres"
                      value={novaSenha}
                      onChange={e => setNovaSenha(e.target.value)}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="tl-toggle-pwd"
                      onClick={() => setMostrarNovaSenha(!mostrarNovaSenha)}
                      title={mostrarNovaSenha ? "Ocultar senha" : "Visualizar senha"}
                      aria-label={mostrarNovaSenha ? "Ocultar senha" : "Visualizar senha"}
                    >
                      {mostrarNovaSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div className="tl-field">
                  <label className="tl-label" htmlFor="confirmar">Confirmar nova senha</label>
                  <div className="tl-input-wrap">
                    <input
                      id="confirmar"
                      type={mostrarConfirmarSenha ? "text" : "password"}
                      className="tl-input"
                      placeholder="Repita a senha"
                      value={confirmarSenha}
                      onChange={e => setConfirmarSenha(e.target.value)}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="tl-toggle-pwd"
                      onClick={() => setMostrarConfirmarSenha(!mostrarConfirmarSenha)}
                      title={mostrarConfirmarSenha ? "Ocultar senha" : "Visualizar senha"}
                      aria-label={mostrarConfirmarSenha ? "Ocultar senha" : "Visualizar senha"}
                    >
                      {mostrarConfirmarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                {erro && <div className="tl-alert tl-alert-err">{erro}</div>}
                {info && <div className="tl-alert tl-alert-info">{info}</div>}

                <button type="submit" className="tl-btn tl-btn-primary" disabled={loading}>
                  {loading ? 'Salvando…' : 'Salvar nova senha →'}
                </button>
              </form>
            )}

            {/* ──── MODO: ALTERAR SENHA PADRÃO ──── */}
            {modo === MODO.ALTERAR_SENHA_PADRAO && (
              <form onSubmit={handleAlterarSenhaPadraoSubmit} noValidate>
                <p className="tl-right-title">Definir senha definitiva</p>
                <p className="tl-right-sub">Este é o seu primeiro acesso com uma senha temporária. Por segurança, cadastre uma nova senha definitiva.</p>

                <div className="tl-field">
                  <label className="tl-label" htmlFor="nova_definitiva">Nova senha definitiva</label>
                  <div className="tl-input-wrap">
                    <input
                      id="nova_definitiva"
                      type={mostrarNovaSenha ? "text" : "password"}
                      className="tl-input"
                      placeholder="Mínimo 6 caracteres"
                      value={novaSenha}
                      onChange={e => setNovaSenha(e.target.value)}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="tl-toggle-pwd"
                      onClick={() => setMostrarNovaSenha(!mostrarNovaSenha)}
                      title={mostrarNovaSenha ? "Ocultar senha" : "Visualizar senha"}
                      aria-label={mostrarNovaSenha ? "Ocultar senha" : "Visualizar senha"}
                    >
                      {mostrarNovaSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div className="tl-field">
                  <label className="tl-label" htmlFor="confirmar_definitiva">Confirmar nova senha</label>
                  <div className="tl-input-wrap">
                    <input
                      id="confirmar_definitiva"
                      type={mostrarConfirmarSenha ? "text" : "password"}
                      className="tl-input"
                      placeholder="Repita a senha"
                      value={confirmarSenha}
                      onChange={e => setConfirmarSenha(e.target.value)}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="tl-toggle-pwd"
                      onClick={() => setMostrarConfirmarSenha(!mostrarConfirmarSenha)}
                      title={mostrarConfirmarSenha ? "Ocultar senha" : "Visualizar senha"}
                      aria-label={mostrarConfirmarSenha ? "Ocultar senha" : "Visualizar senha"}
                    >
                      {mostrarConfirmarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                {erro && <div className="tl-alert tl-alert-err">{erro}</div>}
                {info && <div className="tl-alert tl-alert-info">{info}</div>}

                <button type="submit" className="tl-btn tl-btn-primary" disabled={loading}>
                  {loading ? 'Salvando e acessando…' : 'Salvar e Acessar o Sistema →'}
                </button>
              </form>
            )}

          </div>{/* /tl-right */}
        </div>
      </div>
    </>
  );
}
