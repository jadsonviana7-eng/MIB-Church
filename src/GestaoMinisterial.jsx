import React, { useState, useMemo, useEffect } from 'react';
import DashboardMinisterialV2 from './ministerial/DashboardMinisterialV2';
import EscalasMinisteriais from './ministerial/EscalasMinisteriais';
import MinisteriosManager from './ministerial/MinisteriosManager';
import HistoricoMinisterial from './ministerial/HistoricoMinisterial';
import RelatoriosMinisterial from './ministerial/RelatoriosMinisterial';
import { prefetchModuloMinisterial } from './ministerial/ministerialCache';
import {
  LayoutDashboard,
  Calendar,
  Clock,
  BarChart3,
  Settings,
  ChevronRight,
  ChevronLeft,
  ShieldAlert,
  Menu,
  X,
  Music,
  Plus
} from 'lucide-react';
import RepertorioLouvor from './RepertorioLouvor';
import { isLouvorMinistry } from './ministerial/services/ministeriosService';
import { InfoTooltipButton } from './ui';

export default function GestaoMinisterial(props) {
  const { submenu, onNavigate, membroLogado } = props;
  const aba = submenu || 'dashboard';

  // Pré-carrega em segundo plano os dados das demais abas do módulo ministerial para troca instantânea
  useEffect(() => {
    prefetchModuloMinisterial(membroLogado?.id);
  }, [membroLogado?.id]);

  const [filtroMinisterioId, setFiltroMinisterioId] = useState(null);
  const [ministerioAtivo, setMinisterioAtivo] = useState(null);
  const [filtroStatusEscala, setFiltroStatusEscala] = useState(null);
  const [filtroMesEscala, setFiltroMesEscala] = useState(null);
  const [filtroAnoEscala, setFiltroAnoEscala] = useState(null);
  const [podeEscalarDesktop, setPodeEscalarDesktop] = useState(false);

  // Controle de recolhimento da coluna direita
  const [colunaRecolhida, setColunaRecolhida] = useState(() => {
    try {
      return localStorage.getItem('mib_ministerial_coluna_recolhida') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleColunaRecolhida = (novoValor) => {
    setColunaRecolhida(novoValor);
    try {
      localStorage.setItem('mib_ministerial_coluna_recolhida', String(novoValor));
      window.dispatchEvent(new CustomEvent('mib-coluna-direita-toggle', { detail: { colunaRecolhida: novoValor } }));
    } catch (e) {
      // ignore
    }
  };

  // Detecta se está dentro do ambiente específico do Ministério de Louvor
  const isLouvorAmbiente = useMemo(() => {
    // 1. Diretamente na visualização de repertório
    if (aba === 'repertorio') return true;
    // 2. Na aba de Ministérios ('config') e dentro do ambiente do Ministério de Louvor
    if (aba === 'config' && ministerioAtivo && isLouvorMinistry(ministerioAtivo.nome)) {
      return true;
    }
    return false;
  }, [aba, ministerioAtivo]);

  const handleNavegarTab = (novaAba, filtros = {}) => {
    if (filtros.ministerioId !== undefined) {
      setFiltroMinisterioId(filtros.ministerioId);
    } else if (novaAba === 'repertorio' && ministerioAtivo?.id) {
      // Preserva o ID do ministério de louvor ativo
      setFiltroMinisterioId(ministerioAtivo.id);
    } else if (novaAba !== 'repertorio' && novaAba !== 'config') {
      // Saindo do escopo de ministérios/repertório para dashboard, relatórios, etc.
      setFiltroMinisterioId(null);
      setMinisterioAtivo(null);
    }
    if (filtros.status !== undefined) setFiltroStatusEscala(filtros.status);
    if (filtros.mes !== undefined) setFiltroMesEscala(filtros.mes);
    if (filtros.ano !== undefined) setFiltroAnoEscala(filtros.ano);

    onNavigate(novaAba);
  };

  const abas = useMemo(() => {
    const lista = [
      {
        id: 'dashboard',
        label: 'Dashboard',
        titulo: 'Painel de Indicadores',
        desc: 'Métricas consolidadas de participação, voluntários e engajamento ministerial. Clique nos cartões para ver os detalhes.',
        menuDesc: 'Indicadores e visão geral',
        icon: LayoutDashboard
      },
      {
        id: 'config',
        label: 'Ministérios',
        titulo: 'Ministérios',
        menuDesc: 'Equipes, líderes e funções',
        icon: Settings
      },
      {
        id: 'escalas',
        label: 'Escalas',
        titulo: 'Escalas Ministeriais',
        menuDesc: 'Cultos, eventos e voluntários',
        icon: Calendar
      },
    ];

    // O botão Repertório é exibido SOMENTE no ambiente específico do Ministério de Louvor
    if (isLouvorAmbiente) {
      lista.push({
        id: 'repertorio',
        label: 'Repertório',
        titulo: 'Repertório de Louvor',
        desc: 'Planejamento musical dos cultos com biblioteca de músicas e sugestões inteligentes.',
        menuDesc: 'Músicas e setlists do culto',
        icon: Music
      });
    }

    lista.push(
      {
        id: 'relatorios',
        label: 'Relatórios',
        titulo: 'Indicadores e Relatórios',
        menuDesc: 'Estatísticas e dados',
        icon: BarChart3
      },
      {
        id: 'historico',
        label: 'Histórico',
        titulo: 'Histórico Ministerial',
        menuDesc: 'Registro de movimentações',
        icon: Clock
      }
    );

    return lista;
  }, [isLouvorAmbiente]);

  const abaAtual = abas.find((a) => a.id === aba) || abas[0];
  const IconeAbaAtual = abaAtual.icon;

  return (
    <div className="w-full space-y-6 modulo-gestao-ministerial">
      {/* ── CABEÇALHO DO MÓDULO (OCULTO NA ABA DASHBOARD) ── */}
      {aba !== 'dashboard' && (
        <>
          <div className="hidden md:flex items-center gap-2 animate-in fade-in duration-300">
            <h1 className="text-2xl font-black text-slate-800 dark:text-white tracking-tight">
              {abaAtual.titulo || abaAtual.label}
            </h1>
            {abaAtual.desc && <InfoTooltipButton texto={abaAtual.desc} size={16} />}
          </div>

          {/* ── CARD DE TÍTULO NO MOBILE DESCENDO DO TOPO ── */}
          <div className="md:hidden w-full mb-4 bg-white dark:bg-slate-900 px-4 py-3.5 rounded-b-2xl sm:rounded-b-3xl rounded-t-none border border-t-0 border-slate-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-center gap-1.5">
            <h1 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-slate-100 text-center truncate">
              {abaAtual.titulo || abaAtual.label}
            </h1>
            {abaAtual.desc && <InfoTooltipButton texto={abaAtual.desc} size={14} align="center" />}
          </div>
        </>
      )}

      {/* ── MENU DE ABAS NO TOPO NO MOBILE (BOTÕES QUADRADOS COM ÍCONES ACIMA E NOME ABAIXO) ── */}
      <div className="lg:hidden w-full">
        <div
          className="grid gap-1 sm:gap-1.5 w-full bg-white dark:bg-[#17223b] p-1 rounded-2xl border border-slate-200/90 dark:border-[#2b3954] shadow-2xs"
          style={{ gridTemplateColumns: `repeat(${abas.length}, minmax(0, 1fr))` }}
        >
          {abas.map((a) => {
            const Icon = a.icon;
            const ativo = aba === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => handleNavegarTab(a.id)}
                className={`flex flex-col items-center justify-center py-2 px-0.5 rounded-xl transition-all duration-200 cursor-pointer active:scale-95 text-center min-w-0 ${ativo
                  ? 'bg-gradient-to-tr from-blue-700 via-indigo-700 to-blue-800 text-white shadow-md shadow-blue-700/25'
                  : a.id === 'repertorio'
                    ? 'text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-100 bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200/60 dark:border-purple-800/40'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-[#1c2b4a]'
                  }`}
                title={a.label}
              >
                <Icon size={18} strokeWidth={ativo ? 2.5 : 2} className="shrink-0 mb-1" />
                <span className={`text-[8.5px] uppercase tracking-tighter leading-tight truncate w-full text-center px-0.5 ${ativo ? 'font-black text-white' : 'font-bold text-slate-700 dark:text-slate-300'}`}>
                  {a.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative flex flex-col lg:flex-row gap-6 items-start w-full">
        {/* ── CONTEÚDO PRINCIPAL (OCUPA A ESQUERDA) ── */}
        <div className="flex-1 min-w-0 w-full animate-in fade-in duration-300">
          {aba === 'dashboard' && (
            <DashboardMinisterialV2
              {...props}
              onNavegarTab={handleNavegarTab}
              hideHeader={true}
            />
          )}
          {aba === 'escalas' && (
            <EscalasMinisteriais
              {...props}
              initialFiltroMinisterioId={filtroMinisterioId}
              initialStatus={filtroStatusEscala}
              initialFiltroMes={filtroMesEscala}
              initialFiltroAno={filtroAnoEscala}
              colunaRecolhida={colunaRecolhida}
              onPodeEscalarChange={setPodeEscalarDesktop}
            />
          )}
          {aba === 'historico' && (
            <HistoricoMinisterial
              {...props}
              initialStatus={filtroStatusEscala}
              hideHeader={true}
            />
          )}
          {aba === 'relatorios' && (
            <RelatoriosMinisterial
              {...props}
              onNavegarTab={handleNavegarTab}
              hideHeader={true}
            />
          )}
          {aba === 'config' && (
            <MinisteriosManager
              {...props}
              onNavegarTab={handleNavegarTab}
              initialSelectedMinistryId={filtroMinisterioId}
              onMinisterioAtivoChange={(min) => {
                setMinisterioAtivo(min);
                if (!min) setFiltroMinisterioId(null);
              }}
              hideHeader={true}
            />
          )}
          {aba === 'repertorio' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-1">
                <button
                  type="button"
                  onClick={() => handleNavegarTab('config')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#17223b] hover:bg-slate-50 dark:hover:bg-[#1c2b4a] text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white border border-slate-200/90 dark:border-[#2b3954] shadow-xs text-xs font-bold transition active:scale-95 cursor-pointer group"
                  title="Voltar para os detalhes do Ministério de Louvor"
                >
                  <ChevronLeft size={16} strokeWidth={2.5} className="text-slate-400 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white transition" />
                  <span>Voltar para Ministério de Louvor</span>
                </button>
                <div className="text-[11px] font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/50 border border-purple-200/60 dark:border-purple-800/50 px-3 py-1.5 rounded-xl flex items-center gap-1.5 shadow-xs">
                  <Music size={13} className="text-purple-600 dark:text-purple-400" />
                </div>
              </div>

              <RepertorioLouvor
                {...props}
                hideHeader={true}
                hideSidebar={true}
                onVoltar={() => handleNavegarTab('config')}
              />
            </div>
          )}
        </div>



        {/* ── PLACEHOLDER DE ESPAÇO PARA O MENU FIXO À DIREITA (DESKTOP) ── */}
        <div
          className={`hidden lg:block shrink-0 transition-all duration-300 pointer-events-none ${colunaRecolhida ? 'lg:w-20' : 'lg:w-64 xl:w-72'
            }`}
          aria-hidden="true"
        />

        {/* ── MENU DE NAVEGAÇÃO FIXO À DIREITA SEM ROLAGEM (DESKTOP) ── */}
        <aside
          className={`hidden lg:block transition-all duration-300 fixed right-6 top-20 z-30 ${colunaRecolhida ? 'lg:w-20' : 'lg:w-64 xl:w-72'
            }`}
        >
          <div className="bg-white/95 dark:bg-[#17223b]/95 backdrop-blur-md rounded-3xl border border-slate-200/80 dark:border-[#2b3954] shadow-md p-3.5 space-y-3 max-h-[calc(100vh-6.5rem)] overflow-y-auto scrollbar-none">
            {/* Header da Coluna Lateral */}
            {colunaRecolhida ? (
              <div className="flex flex-col items-center pb-2 border-b border-slate-100 dark:border-[#2b3954] gap-2">
                <div
                  className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 flex items-center justify-center font-bold text-sm shadow-xs border border-blue-100/60 dark:border-blue-900/40"
                  title="Gestor Ministerial"
                >
                  <ShieldAlert size={20} className="text-blue-700 dark:text-blue-400" />
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleColunaRecolhida(false)}
                  title="Expandir menu"
                  className="p-1 rounded-lg text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#2b3954] px-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 flex items-center justify-center font-bold text-sm shadow-xs border border-blue-100/60 dark:border-blue-900/40 shrink-0">
                    <ShieldAlert size={18} className="text-blue-700 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white truncate">
                      Gestor Ministerial
                    </h3>
                    <p className="text-[10px] text-slate-400 dark:text-slate-400 font-bold truncate">Menu de Navegação</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleColunaRecolhida(true)}
                  title="Recolher menu para ícones"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c2b4a] transition cursor-pointer shrink-0"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            {/* Navegação de Abas */}
            {colunaRecolhida ? (
              <nav className="space-y-2">
                {abas.map((a) => {
                  const Icon = a.icon;
                  const ativo = aba === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => handleNavegarTab(a.id)}
                      title={`${a.label} — ${a.desc}`}
                      className={`w-full flex items-center justify-center p-3 rounded-2xl transition-all duration-200 group cursor-pointer active:scale-95 relative ${ativo
                        ? 'bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 text-white shadow-lg shadow-blue-700/25 border border-blue-400/30'
                        : a.id === 'repertorio'
                          ? 'text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-100 bg-purple-50/70 dark:bg-purple-950/40 hover:bg-purple-100/80 dark:hover:bg-purple-900/50 border border-purple-200/80 dark:border-purple-800/40'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#1c2b4a] border border-transparent'
                        }`}
                    >
                      <Icon size={20} strokeWidth={ativo ? 2.5 : 2} />
                      {ativo && (
                        <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-1.5 h-5 rounded-r bg-blue-500 shadow-sm" />
                      )}
                    </button>
                  );
                })}
              </nav>
            ) : (
              <nav className="space-y-1.5">
                {abas.map((a) => {
                  const Icon = a.icon;
                  const ativo = aba === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => handleNavegarTab(a.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all duration-200 group cursor-pointer active:scale-95 ${ativo
                        ? 'bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 text-white shadow-lg shadow-blue-700/25 border border-blue-400/30'
                        : a.id === 'repertorio'
                          ? 'text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-100 bg-purple-50/60 dark:bg-purple-950/40 hover:bg-purple-100/70 dark:hover:bg-purple-900/50 border border-purple-200/70 dark:border-purple-800/40'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#1c2b4a] border border-transparent'
                        }`}
                    >
                      <span
                        className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center transition-all duration-200 ${ativo
                          ? 'bg-white/20 text-white shadow-inner'
                          : a.id === 'repertorio'
                            ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 group-hover:bg-purple-200 dark:group-hover:bg-purple-800/50'
                            : 'bg-slate-100 dark:bg-[#1c2b4a] text-slate-500 dark:text-slate-400 group-hover:bg-blue-50 dark:group-hover:bg-blue-950/50 group-hover:text-blue-700 dark:group-hover:text-blue-300'
                          }`}
                      >
                        <Icon size={18} strokeWidth={ativo ? 2.5 : 2} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs font-black uppercase tracking-wider leading-tight truncate ${ativo ? 'text-white' : a.id === 'repertorio' ? 'text-purple-900 dark:text-purple-200 font-bold' : 'text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white'
                          }`}>
                          {a.label}
                        </p>
                        <p className={`text-[10px] leading-tight truncate mt-0.5 font-medium ${ativo ? 'text-blue-100' : a.id === 'repertorio' ? 'text-purple-600/80 dark:text-purple-300/80 font-bold' : 'text-slate-400'
                          }`}>
                          {a.menuDesc || a.desc}
                        </p>
                      </div>
                      {ativo && (
                        <span className="w-1.5 h-6 rounded-full bg-white ml-auto shrink-0 shadow-xs" />
                      )}
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Rodapé sutil com identificação */}
            {!colunaRecolhida && (
              <div className="pt-2 px-1 border-t border-slate-100 dark:border-[#2b3954] flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                <span>MIB Church</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500" title="Módulo Ativo" />
              </div>
            )}
          </div>

          {/* Botão Oficial Azul "Escalar" fixado abaixo do menu lateral direito (Desktop) */}
          {aba === 'escalas' && podeEscalarDesktop && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('mib-abrir-modal-escala'))}
              title="Escalar Voluntários no Culto"
              className={`mt-3 w-full group flex items-center justify-center ${colunaRecolhida ? 'p-3.5' : 'gap-2.5 px-5 py-3.5'} bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:via-indigo-500 hover:to-blue-600 text-white rounded-2xl shadow-lg shadow-blue-600/35 hover:shadow-blue-600/55 border border-blue-400/40 ring-2 ring-blue-500/20 active:scale-95 transition-all duration-200 cursor-pointer font-black text-xs uppercase tracking-wider animate-in fade-in slide-in-from-top-2`}
            >
              <div className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center shrink-0 group-hover:rotate-90 transition-transform duration-300">
                <Plus size={16} strokeWidth={3} className="text-white" />
              </div>
              {!colunaRecolhida && (
                <span className="drop-shadow-xs truncate">Escalar</span>
              )}
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}