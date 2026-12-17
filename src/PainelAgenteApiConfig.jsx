import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabaseClient';
import { Card } from './ui';
import { mascaraTelefone } from './mascaras';
import { carregarConfigWhatsAppRemota, consultarStatusWhatsApp } from './services/whatsappServerService';
import {
  Bot,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Plus,
  Trash2,
  Save,
  Activity,
  Phone,
  Link2,
  AlertTriangle,
  Power,
  UserCheck
} from 'lucide-react';

const MODULOS_CONFIG_LISTA = [
  {
    id: 'pessoas',
    nome: 'Pessoas',
    desc: 'Consulta de membros, aniversariantes e cadastro de visitantes (CPF/RG omitidos).',
    padrao: 'leitura'
  },
  {
    id: 'celulas',
    nome: 'Células',
    desc: 'Lista de células, reuniões, estudos da semana e lançamento de relatórios.',
    padrao: 'leitura_escrita'
  },
  {
    id: 'ministerial',
    nome: 'Gestão Ministerial',
    desc: 'Ministérios, escalas de voluntários e repertórios de louvor.',
    padrao: 'leitura'
  },
  {
    id: 'escolas',
    nome: 'Escolas',
    desc: 'Cursos, turmas, alunos, aulas e avaliações.',
    padrao: 'leitura'
  },
  {
    id: 'agenda',
    nome: 'Agenda',
    desc: 'Eventos, mural de avisos e criação de novos comunicados.',
    padrao: 'leitura_escrita'
  },
  {
    id: 'utilitarios',
    nome: 'Utilitários',
    desc: 'Pedidos de oração e registro de visitantes do culto.',
    padrao: 'leitura_escrita'
  },
  {
    id: 'social',
    nome: 'Social',
    desc: 'Vaquinhas, listas de alimentos e beneficiários cadastrados.',
    padrao: 'leitura'
  },
  {
    id: 'whatsapp',
    nome: 'WhatsApp da Igreja (Envios)',
    desc: 'Permite ao agente disparar mensagens aos membros pelo WhatsApp oficial conectado da igreja (100% gratuito, sem usar seu número pessoal).',
    padrao: 'leitura_escrita'
  }
];

const PERMISSOES_PADRAO = MODULOS_CONFIG_LISTA.reduce((acc, m) => {
  acc[m.id] = m.padrao;
  return acc;
}, {});

async function gerarHashSha256Hex(texto) {
  const data = new TextEncoder().encode(texto);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function gerarNovaChaveBruta() {
  const bytes = new Uint8Array(20);
  window.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `mib_ai_${hex}`;
}

export default function PainelAgenteApiConfig({ membroLogado = null }) {
  const [carregando, setCarregando] = useState(true);
  const [tabelaAusente, setTabelaAusente] = useState(false);
  const [chaveAtual, setChaveAtual] = useState(null);
  const [chaveRecemGerada, setChaveRecemGerada] = useState('');
  const [logs, setLogs] = useState([]);

  // Estado editável da integração
  const [nomeIntegracao, setNomeIntegracao] = useState('Agente WhatsApp (Muse)');
  const [ativo, setAtivo] = useState(true);
  const [exigirTelefone, setExigirTelefone] = useState(true);
  const [telefonesAutorizados, setTelefonesAutorizados] = useState([]);
  const [modulosPermissoes, setModulosPermissoes] = useState({ ...PERMISSOES_PADRAO });

  // Novo telefone na whitelist
  const [novoNomeTel, setNovoNomeTel] = useState('');
  const [novoTelefone, setNovoTelefone] = useState('');
  const [novoPerfilTel, setNovoPerfilTel] = useState('pastor');

  const [salvando, setSalvando] = useState(false);
  const [gerandoChave, setGerandoChave] = useState(false);
  const [copiadoItem, setCopiadoItem] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [whatsappBridgeInfo, setWhatsappBridgeInfo] = useState({ conectado: false, usuario: '' });

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const endpointApi = `${originUrl}/api/agente`;
  const endpointOpenApi = `${originUrl}/api/agente?acao=openapi`;

  const carregarDados = useCallback(async () => {
    setCarregando(true);
    try {
      const [{ data: chaves, error: errChave }, { data: listaLogs, error: errLogs }, statusWa] = await Promise.all([
        supabase
          .from('agente_api_chaves')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(1),
        supabase
          .from('agente_api_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(20),
        carregarConfigWhatsAppRemota()
          .then(() => consultarStatusWhatsApp())
          .catch(() => ({ connected: false }))
      ]);

      setWhatsappBridgeInfo({
        conectado: Boolean(statusWa?.connected),
        usuario: statusWa?.user?.name || statusWa?.user?.id || ''
      });

      if (errChave) {
        const msg = String(errChave.message || errChave.code || '');
        if (errChave.code === '42P01' || errChave.code === 'PGRST205' || msg.includes('does not exist')) {
          setTabelaAusente(true);
          setCarregando(false);
          return;
        }
        throw errChave;
      }

      setTabelaAusente(false);
      const registro = chaves?.[0] || null;
      setChaveAtual(registro);

      if (registro) {
        setNomeIntegracao(registro.nome || 'Agente WhatsApp (Muse)');
        setAtivo(registro.ativo !== false);
        setExigirTelefone(registro.exigir_telefone_autorizado !== false);
        setTelefonesAutorizados(Array.isArray(registro.telefones_autorizados) ? registro.telefones_autorizados : []);
        const permsDb = registro.modulos_permissoes || {};
        const permsReais = MODULOS_CONFIG_LISTA.reduce((acc, mod) => {
          acc[mod.id] = permsDb[mod.id] || 'desativado';
          return acc;
        }, {});
        setModulosPermissoes(permsReais);
      }

      if (!errLogs) {
        setLogs(listaLogs || []);
      }
    } catch (err) {
      setFeedback({ type: 'error', msg: `Erro ao carregar configurações da API: ${err?.message || err}` });
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  const copiarTexto = (texto, id) => {
    if (!texto) return;
    navigator.clipboard?.writeText(texto).then(() => {
      setCopiadoItem(id);
      setTimeout(() => setCopiadoItem(''), 2200);
    }).catch(() => {});
  };

  async function handleGerarOuRenovarChave() {
    if (chaveAtual) {
      const ok = window.confirmModal
        ? await window.confirmModal(
            'Gerar Nova Chave API',
            'A chave anterior deixará de funcionar imediatamente e você precisará atualizar a nova chave no Muse. Deseja continuar?'
          )
        : window.confirm('A chave anterior será substituída imediatamente. Deseja gerar uma nova chave API?');
      if (!ok) return;
    }

    setGerandoChave(true);
    setFeedback(null);
    try {
      const chavePlana = gerarNovaChaveBruta();
      const chaveHash = await gerarHashSha256Hex(chavePlana);
      const chavePrefixo = `${chavePlana.slice(0, 12)}••••••••${chavePlana.slice(-4)}`;

      if (chaveAtual?.id) {
        const { data, error } = await supabase
          .from('agente_api_chaves')
          .update({
            nome: nomeIntegracao.trim() || 'Agente WhatsApp (Muse)',
            chave_prefixo: chavePrefixo,
            chave_hash: chaveHash,
            ativo,
            exigir_telefone_autorizado: exigirTelefone,
            telefones_autorizados: telefonesAutorizados,
            modulos_permissoes: modulosPermissoes,
            updated_at: new Date().toISOString()
          })
          .eq('id', chaveAtual.id)
          .select()
          .single();
        if (error) throw error;
        setChaveAtual(data);
      } else {
        const { data, error } = await supabase
          .from('agente_api_chaves')
          .insert([{
            nome: nomeIntegracao.trim() || 'Agente WhatsApp (Muse)',
            chave_prefixo: chavePrefixo,
            chave_hash: chaveHash,
            ativo,
            exigir_telefone_autorizado: exigirTelefone,
            telefones_autorizados: telefonesAutorizados,
            modulos_permissoes: modulosPermissoes,
            criado_por: membroLogado?.nome || 'Admin'
          }])
          .select()
          .single();
        if (error) throw error;
        setChaveAtual(data);
      }

      setChaveRecemGerada(chavePlana);
      setFeedback({
        type: 'success',
        msg: 'Chave API gerada! Copie-a agora e cole no Muse (por segurança, ela não será exibida novamente após sair desta tela).'
      });
    } catch (err) {
      setFeedback({ type: 'error', msg: `Erro ao gerar chave API: ${err?.message || err}` });
    } finally {
      setGerandoChave(false);
    }
  }

  async function handleSalvarConfiguracoes(e) {
    if (e) e.preventDefault();
    if (!chaveAtual?.id) {
      setFeedback({ type: 'error', msg: 'Gere a Chave API primeiro antes de salvar as permissões.' });
      return;
    }

    setSalvando(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase
        .from('agente_api_chaves')
        .update({
          nome: nomeIntegracao.trim() || 'Agente WhatsApp (Muse)',
          ativo,
          exigir_telefone_autorizado: exigirTelefone,
          telefones_autorizados: telefonesAutorizados,
          modulos_permissoes: modulosPermissoes,
          updated_at: new Date().toISOString()
        })
        .eq('id', chaveAtual.id)
        .select()
        .single();

      if (error) throw error;
      setChaveAtual(data);
      setFeedback({ type: 'success', msg: 'Permissões dos módulos e números autorizados salvos com sucesso!' });
    } catch (err) {
      setFeedback({ type: 'error', msg: `Erro ao salvar: ${err?.message || err}` });
    } finally {
      setSalvando(false);
    }
  }

  function adicionarTelefoneWhitelist() {
    const digitos = novoTelefone.replace(/\D/g, '');
    if (digitos.length < 10) {
      setFeedback({ type: 'error', msg: 'Informe um número de WhatsApp válido com DDD.' });
      return;
    }
    const jaExiste = telefonesAutorizados.some((t) => String(t.telefone).replace(/\D/g, '') === digitos);
    if (jaExiste) return;

    setTelefonesAutorizados((prev) => [
      ...prev,
      {
        telefone: mascaraTelefone(digitos),
        nome: novoNomeTel.trim() || (novoPerfilTel === 'pastor' ? 'Pastor' : 'Admin'),
        perfil: novoPerfilTel
      }
    ]);
    setNovoNomeTel('');
    setNovoTelefone('');
    setFeedback(null);
  }

  async function importarGestoresDosMembros() {
    setFeedback(null);
    try {
      const { data, error } = await supabase
        .from('pessoas')
        .select('nome, telefone, permissao, status')
        .in('permissao', ['admin', 'pastor', 'Admin', 'Pastor']);
      if (error) throw error;

      const validos = (data || []).filter((p) => p.status !== 'inativo' && String(p.telefone || '').replace(/\D/g, '').length >= 10);
      if (validos.length === 0) {
        setFeedback({ type: 'error', msg: 'Nenhum Pastor ou Admin com telefone válido encontrado nos cadastros.' });
        return;
      }

      setTelefonesAutorizados((prev) => {
        const mapa = new Map(prev.map((item) => [String(item.telefone).replace(/\D/g, ''), item]));
        validos.forEach((p) => {
          const d = String(p.telefone).replace(/\D/g, '');
          if (!mapa.has(d)) {
            mapa.set(d, {
              telefone: mascaraTelefone(d),
              nome: p.nome,
              perfil: String(p.permissao || 'admin').toLowerCase()
            });
          }
        });
        return Array.from(mapa.values());
      });
      setFeedback({ type: 'success', msg: `${validos.length} telefone(s) de Pastor/Admin importado(s). Clique em "Salvar Autorizações" para confirmar.` });
    } catch (err) {
      setFeedback({ type: 'error', msg: `Erro ao buscar gestores: ${err?.message || err}` });
    }
  }

  function aplicarPresetModulos(tipo) {
    const proximo = {};
    MODULOS_CONFIG_LISTA.forEach((m) => {
      if (tipo === 'padrao') proximo[m.id] = m.padrao;
      else if (tipo === 'leitura') proximo[m.id] = 'leitura';
      else if (tipo === 'desativado') proximo[m.id] = 'desativado';
    });
    setModulosPermissoes(proximo);
  }

  if (carregando) {
    return (
      <Card className="p-8 text-center text-xs text-slate-400 animate-pulse">
        Carregando configurações da API do Agente...
      </Card>
    );
  }

  if (tabelaAusente) {
    return (
      <Card className="p-6 space-y-4 border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-black text-amber-900 dark:text-amber-200">
              Tabela da API do Agente ainda não criada no Supabase
            </h3>
            <p className="text-xs text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
              Execute o arquivo <code>supabase_agente_api.sql</code> no SQL Editor do Supabase e adicione a variável{' '}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> nas configurações da Vercel (e <code>.env.local</code> para testes locais).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={carregarDados}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Verificar Novamente</span>
        </button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho Explicativo */}
      <Card className="p-5 sm:p-6 bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-[#2b3954] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-800/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-800 dark:text-white">
                Conexão API — Agente de IA no WhatsApp (Muse)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Acesso autenticado exclusivo para Pastor/Admin com autorização manual por módulo e bloqueio rígido do Financeiro.
              </p>
            </div>
          </div>

          {chaveAtual && (
            <button
              type="button"
              onClick={() => setAtivo((v) => !v)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer shrink-0 ${
                ativo
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{ativo ? 'API Ativa' : 'API Pausada'}</span>
            </button>
          )}
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl text-xs font-bold border ${
              feedback.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {feedback.msg}
          </div>
        )}

        {/* Bloco Chave API & Endpoints para colar no Muse */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#121c33] border border-slate-200/70 dark:border-[#24334f] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
                Chave API (Bearer Token)
              </span>
              {chaveAtual && (
                <span className="text-[10px] font-bold text-slate-400">
                  {chaveAtual.total_requisicoes || 0} chamadas
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Nome da Integração
              </label>
              <input
                type="text"
                value={nomeIntegracao}
                onChange={(e) => setNomeIntegracao(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#0b1329] text-xs font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>

            {chaveRecemGerada ? (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 space-y-2">
                <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Nova Chave Gerada — Copie agora e cole no Muse:
                </span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs font-mono font-bold text-slate-900 dark:text-white bg-white dark:bg-[#0b1329] px-2.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 break-all">
                    {chaveRecemGerada}
                  </code>
                  <button
                    type="button"
                    onClick={() => copiarTexto(chaveRecemGerada, 'chave')}
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiadoItem === 'chave' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiadoItem === 'chave' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            ) : chaveAtual ? (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#0b1329] border border-slate-200 dark:border-[#2b3954]">
                <code className="text-xs font-mono text-slate-600 dark:text-slate-300">{chaveAtual.chave_prefixo}</code>
                <span className="text-[10px] font-bold text-slate-400">Armazenada em hash SHA-256</span>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhuma chave gerada ainda. Clique abaixo para criar sua primeira chave API.
              </p>
            )}

            <button
              type="button"
              onClick={handleGerarOuRenovarChave}
              disabled={gerandoChave}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>{gerandoChave ? 'Gerando...' : chaveAtual ? 'Renovar / Gerar Nova Chave API' : 'Gerar Chave API'}</span>
            </button>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#121c33] border border-slate-200/70 dark:border-[#24334f] space-y-3">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-blue-500" />
              Endereços para configurar no Muse
            </span>

            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">Endpoint Base da API</span>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-[11px] font-mono bg-white dark:bg-[#0b1329] px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200 truncate">
                  {endpointApi}
                </code>
                <button
                  type="button"
                  onClick={() => copiarTexto(endpointApi, 'endpoint')}
                  className="p-2 rounded-xl bg-white dark:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] text-slate-600 dark:text-slate-200 cursor-pointer"
                  title="Copiar URL base"
                >
                  {copiadoItem === 'endpoint' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">Especificação OpenAPI (Schema)</span>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-[11px] font-mono bg-white dark:bg-[#0b1329] px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200 truncate">
                  {endpointOpenApi}
                </code>
                <button
                  type="button"
                  onClick={() => copiarTexto(endpointOpenApi, 'openapi')}
                  className="p-2 rounded-xl bg-white dark:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] text-slate-600 dark:text-slate-200 cursor-pointer"
                  title="Copiar URL OpenAPI"
                >
                  {copiadoItem === 'openapi' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Header obrigatório: <code>Authorization: Bearer {'<CHAVE>'}</code> e{' '}
              <code>x-whatsapp-sender: {'<TELEFONE_DO_PASTOR>'}</code>.
            </p>
          </div>
        </div>
      </Card>

      {/* Whitelist de Números do Pastor / Admin */}
      <Card className="p-5 sm:p-6 bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-[#2b3954] pb-3.5">
          <div>
            <h4 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
              <Phone className="w-4 h-4 text-emerald-500" />
              <span>Números de WhatsApp Autorizados (Somente Pastor / Admin)</span>
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Qualquer outro número que enviar mensagem no WhatsApp será bloqueado automaticamente pela API.
            </p>
          </div>
          <button
            type="button"
            onClick={importarGestoresDosMembros}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1c2b4a] hover:bg-slate-200 dark:hover:bg-[#24375d] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <UserCheck className="w-3.5 h-3.5 text-blue-500" />
            <span>Importar Pastor/Admin</span>
          </button>
        </div>

        <label className="flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={exigirTelefone}
            onChange={(e) => setExigirTelefone(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-600"
          />
          <span>Exigir validação do telefone remetente do WhatsApp em todas as chamadas (Recomendado)</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            placeholder="Nome (ex: Pastor Jadson)"
            value={novoNomeTel}
            onChange={(e) => setNovoNomeTel(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#0b1329] text-xs text-slate-800 dark:text-slate-100"
          />
          <input
            type="tel"
            placeholder="(00) 9 0000-0000"
            value={novoTelefone}
            onChange={(e) => setNovoTelefone(mascaraTelefone(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#0b1329] text-xs text-slate-800 dark:text-slate-100"
          />
          <select
            value={novoPerfilTel}
            onChange={(e) => setNovoPerfilTel(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#0b1329] text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            <option value="pastor">Pastor</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="button"
            onClick={adicionarTelefoneWhitelist}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Número</span>
          </button>
        </div>

        {telefonesAutorizados.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 italic">
            Nenhum número fixado na lista acima. Enquanto a lista estiver vazia, a API aceitará automaticamente os telefones cadastrados em Pessoas com perfil Pastor ou Admin.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {telefonesAutorizados.map((item, idx) => (
              <div
                key={`${item.telefone}-${idx}`}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#121c33] border border-slate-200 dark:border-[#2b3954] text-xs"
              >
                <span className="font-bold text-slate-800 dark:text-slate-100">{item.nome}</span>
                <span className="text-slate-500 dark:text-slate-400 font-mono">{item.telefone}</span>
                <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-black uppercase">
                  {item.perfil}
                </span>
                <button
                  type="button"
                  onClick={() => setTelefonesAutorizados((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                  title="Remover número"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Autorização Manual de Módulos */}
      <Card className="p-5 sm:p-6 bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-[#2b3954] pb-3.5">
          <div>
            <h4 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-500" />
              <span>Autorização Manual de Módulos</span>
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Escolha manualmente o nível de acesso de cada módulo. Exclusões (DELETE) são sempre bloqueadas.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => aplicarPresetModulos('padrao')}
              className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-[11px] font-bold cursor-pointer"
            >
              Liberar Todos (exceto Financeiro)
            </button>
            <button
              type="button"
              onClick={() => aplicarPresetModulos('leitura')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1c2b4a] text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
            >
              Só Leitura
            </button>
            <button
              type="button"
              onClick={() => aplicarPresetModulos('desativado')}
              className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
            >
              Bloquear Todos
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {MODULOS_CONFIG_LISTA.map((mod) => {
            const nivel = modulosPermissoes[mod.id] || 'desativado';
            return (
              <div
                key={mod.id}
                className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-3 ${
                  nivel === 'desativado'
                    ? 'bg-slate-50/70 dark:bg-[#121c33]/70 border-slate-200/70 dark:border-[#24334f] opacity-80'
                    : 'bg-white dark:bg-[#121c33] border-slate-200 dark:border-[#2b3954]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-slate-800 dark:text-white">{mod.nome}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        nivel === 'leitura_escrita'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : nivel === 'leitura'
                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {nivel === 'leitura_escrita'
                        ? (mod.id === 'whatsapp' ? 'Envios Liberados' : 'Leitura + Criação')
                        : nivel === 'leitura'
                          ? (mod.id === 'whatsapp' ? 'Somente Status' : 'Somente Leitura')
                          : 'Desativado'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{mod.desc}</p>
                  {mod.id === 'whatsapp' && (
                    <>
                      <p className={`text-[10px] font-bold mt-1.5 ${whatsappBridgeInfo.conectado ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {whatsappBridgeInfo.conectado
                          ? `Servidor WhatsApp conectado (${whatsappBridgeInfo.usuario || 'ativo'})`
                          : 'Servidor WhatsApp offline — conecte em Configurações → WhatsApp Automático'}
                      </p>
                      {chaveAtual && !(chaveAtual.modulos_permissoes || {})[mod.id] && (
                        <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400 mt-1">
                          Ainda não ativado nesta chave: selecione "Envios Liberados" e clique em "Salvar Autorizações".
                        </p>
                      )}
                    </>
                  )}
                </div>

                <select
                  value={nivel}
                  onChange={(e) => setModulosPermissoes((prev) => ({ ...prev, [mod.id]: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#0b1329] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value="desativado">Desativado (Bloqueado)</option>
                  <option value="leitura">{mod.id === 'whatsapp' ? 'Somente Status da Conexão' : 'Somente Leitura (Consultar)'}</option>
                  <option value="leitura_escrita">{mod.id === 'whatsapp' ? 'Envios Liberados (Membros via Igreja)' : 'Leitura + Criação Segura'}</option>
                </select>
              </div>
            );
          })}

          {/* Card Fixo do Financeiro Bloqueado */}
          <div className="p-3.5 rounded-2xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Financeiro
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-black uppercase">
                  Bloqueio Permanente
                </span>
              </div>
              <p className="text-[11px] text-rose-800/80 dark:text-rose-300/80 mt-1 leading-relaxed">
                Transações, contas, categorias e dízimos permanecem bloqueados diretamente no código do servidor por segurança.
              </p>
            </div>
            <div className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-white/60 dark:bg-[#0b1329] text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Indisponível para Agente Externo</span>
            </div>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={handleSalvarConfiguracoes}
            disabled={salvando || !chaveAtual}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{salvando ? 'Salvando...' : 'Salvar Autorizações'}</span>
          </button>
        </div>
      </Card>

      {/* Logs recentes da API */}
      <Card className="p-5 sm:p-6 bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-[#2b3954] pb-3">
          <h4 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-500" />
            <span>Últimos Acessos do Agente ({logs.length})</span>
          </h4>
          <button
            type="button"
            onClick={carregarDados}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1c2b4a]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Atualizar</span>
          </button>
        </div>

        {logs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center italic">
            Nenhuma chamada registrada pela API do agente até o momento.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-[#24334f]">
                  <th className="py-2 pr-3">Data/Hora</th>
                  <th className="py-2 pr-3">WhatsApp</th>
                  <th className="py-2 pr-3">Módulo</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Resumo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#24334f]">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                      {log.created_at ? new Date(log.created_at).toLocaleString('pt-BR') : '—'}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-700 dark:text-slate-200">
                      {log.telefone_remetente || '—'}
                    </td>
                    <td className="py-2 pr-3 font-bold text-slate-800 dark:text-slate-100">
                      {log.modulo || '—'}{log.acao ? ` · ${log.acao}` : ''}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          log.sucesso
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {log.status_http || (log.sucesso ? 200 : 403)}
                      </span>
                    </td>
                    <td className="py-2 text-slate-600 dark:text-slate-300">{log.resumo || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
