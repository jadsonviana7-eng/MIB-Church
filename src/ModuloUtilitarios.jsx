import React, { useEffect } from 'react';
import { PageHeader, InfoTooltipButton } from './ui';
import { MenuIcons } from './icons';
import { prefetchModuloUtilitarios } from './utilitariosCache';
import EscalasMinisterial from './EscalasMinisterial';
import CarneGenerator from './CarneGenerator';
import LeitorQRCode from './LeitorQRCode';
import RelatorioSemanal from './RelatorioSemanal';
import CalculadoraTributos from './CalculadoraTributos';
import QuizPersonalidade from './QuizPersonalidade';
import TestePerfilComportamental from './TestePerfilComportamental';
import PedidoOracao from './PedidoOracao';
import MuralOracao from './MuralOracao';
import FormularioVisitante from './FormularioVisitante';
import PresencaCultosView from './PresencaCultosView';
import HolyricsModulo from './HolyricsModulo';
import RepertorioLouvor from './RepertorioLouvor';
import GeradorDocumentos from './GeradorDocumentos';
import GeradorCertificados from './GeradorCertificados';

// Lista única de utilitários — usada tanto na grade da "Visão Geral"
// quanto no painel lateral fixo (telas grandes).
function getUtilitarios({ membroLogado, temVinculoEscala, ehEquipeRecepcao, ehEquipeMidiaHolyrics }) {
  return [
    {
      id: 'holyrics',
      label: 'Integração Holyrics',
      desc: 'Envie o repertório para a playlist e projete Aniversariantes e Visitantes no telão.',
      icon: MenuIcons['u-holyrics'],
      gradient: 'from-blue-600 via-indigo-600 to-cyan-600',
      show: Boolean(ehEquipeMidiaHolyrics),
    },
    {
      id: 'checkin-culto',
      label: 'Check-in de Cultos',
      desc: 'Registre presença via QR Code da Carteirinha, busca rápida na Introdução e QR do telão.',
      icon: MenuIcons['u-checkin-culto'],
      gradient: 'from-emerald-600 via-teal-600 to-blue-600',
      show: Boolean(ehEquipeRecepcao),
    },
    {
      id: 'repertorio',
      label: 'Repertório de Louvor',
      desc: 'Monte o repertório dos cultos, com biblioteca de músicas e sugestões inteligentes.',
      icon: MenuIcons['u-repertorio'],
      gradient: 'from-amber-500 via-rose-500 to-purple-600',
      show: true,
    },
    {
      id: 'calculadora',
      label: 'Calculadora de Tributos',
      desc: 'Calcule dízimos, ofertas e primícias com base em versículos bíblicos.',
      icon: MenuIcons['u-calculadora'],
      gradient: 'from-indigo-500 to-blue-500',
      show: true,
    },
    {
      id: 'relatorio-semanal',
      label: 'Relatório Semanal',
      desc: 'Gere o gráfico de ofertas semanais para compartilhamento.',
      icon: MenuIcons['u-relatorio-semanal'],
      gradient: 'from-purple-500 to-fuchsia-500',
      show: ['admin', 'pastor', 'secretaria', 'secretario'].includes((membroLogado?.permissao || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')),
    },
    {
      id: 'visitante-recepcao',
      label: 'Ficha de Visitante',
      desc: 'Formulário para a recepção cadastrar novos visitantes dos cultos.',
      icon: MenuIcons['u-visitante-recepcao'],
      gradient: 'from-pink-500 to-rose-500',
      show: true,
    },
    {
      id: 'pedido-oracao',
      label: 'Pedido de Oração',
      desc: 'Abra seu coração. Seus pedidos serão enviados diretamente aos pastores.',
      icon: MenuIcons['u-pedido-oracao'],
      gradient: 'from-violet-500 to-purple-500',
      show: true,
    },
    {
      id: 'mural-oracao',
      label: 'Mural de Orações',
      desc: 'Visualize e interceda pelos pedidos de oração da sua célula ou igreja.',
      icon: MenuIcons['u-mural-oracao'],
      gradient: 'from-rose-500 to-pink-500',
      show: ['admin', 'pastor', 'lider-celula', 'lider', 'supervisor'].includes(membroLogado?.permissao),
    },
    {
      id: 'quiz',
      label: 'Teste de Temperamento',
      desc: 'Identifique seu temperamento e descubra como servir melhor no Reino.',
      icon: MenuIcons['u-quiz'],
      gradient: 'from-emerald-500 to-teal-500',
      show: true,
    },
    {
      id: 'perfil-comportamental',
      label: 'Perfil Comportamental',
      desc: 'Avaliação completa (Águia, Gato, Lobo e Tubarão) com dominância cerebral.',
      icon: MenuIcons['u-perfil-comportamental'],
      gradient: 'from-blue-600 via-indigo-600 to-violet-600',
      show: true,
    },
    {
      id: 'gerador-documentos',
      label: 'Gerador de Documentos',
      desc: 'Gere ofícios timbrados, atas, declarações e termos de casamento religioso em PDF.',
      icon: MenuIcons['u-gerador-documentos'],
      gradient: 'from-slate-700 via-blue-700 to-indigo-700',
      show: ['admin', 'pastor', 'secretaria', 'secretario'].includes((membroLogado?.permissao || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')),
    },
    {
      id: 'certificados',
      label: 'Certificados',
      desc: 'Emita certificados oficiais da EDB (Ouro), Batismo e Apresentação de Crianças.',
      icon: MenuIcons['u-certificados'],
      gradient: 'from-purple-700 via-violet-600 to-amber-500',
      show: ['admin', 'pastor', 'secretaria', 'secretario'].includes((membroLogado?.permissao || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')),
    },
    {
      id: 'carne-generator',
      label: 'Gerador de Carnê',
      desc: 'Crie carnês de pagamento personalizados para eventos ou contribuições.',
      icon: MenuIcons['u-carne-generator'],
      gradient: 'from-orange-500 to-amber-500',
      show: ['admin', 'pastor'].includes(membroLogado?.permissao),
    },
    {
      id: 'leitor-carne',
      label: 'Leitor de Carnê',
      desc: 'Dê baixa automática em pagamentos escaneando o QR Code da parcela.',
      icon: MenuIcons['u-leitor-carne'],
      gradient: 'from-sky-500 to-cyan-500',
      show: ['admin', 'pastor', 'tesouraria', 'financeiro'].includes(membroLogado?.permissao),
    },
  ].filter((u) => u.show);
}

export default function ModuloUtilitarios(props) {
  const { submenu, onNavigate, usuarioLogado, membroLogado, temVinculoEscala, ehEquipeRecepcao, ehEquipeMidiaHolyrics } = props;
  const utilitarios = getUtilitarios({ membroLogado, temVinculoEscala, ehEquipeRecepcao, ehEquipeMidiaHolyrics });

  // Pré-carrega em segundo plano os dados das ferramentas de Utilitários para abertura instantânea
  useEffect(() => {
    prefetchModuloUtilitarios(usuarioLogado?.email);
  }, [usuarioLogado?.email]);

  let conteudo = null;

  if (submenu === 'resumo' || !submenu) {
    conteudo = (
      <div className="space-y-6 animate-in fade-in duration-300 mx-[-3px] sm:mx-0">
        {/* Card de Título no Mobile descendo do topo */}
        <div className="md:hidden w-full bg-white dark:bg-slate-900 px-4 py-3.5 rounded-b-2xl sm:rounded-b-3xl rounded-t-none border border-t-0 border-slate-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-center">
          <h1 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-slate-100 text-center truncate">
            Utilitários
          </h1>
        </div>

        {/* ── BANNER PREMIUM DE INTRODUÇÃO ── */}
        <div className="relative rounded-[24px] p-6 md:p-8 bg-gradient-to-r from-[#1e3a8a] via-[#14296b] to-[#1e3a8a] text-white shadow-lg border border-white/10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-xl text-center md:text-left">
            <span className="text-[10px] font-black uppercase tracking-[0.25em] bg-blue-500/30 text-blue-200 px-3 py-1 rounded-full border border-blue-400/20">
              Central de Operações
            </span>
            <div className="flex items-center justify-center md:justify-start gap-2 flex-wrap">
              <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">Equipados para Toda Boa Obra</h2>
              <InfoTooltipButton
                texto="A Central de Utilitários reúne ferramentas administrativas, financeiras e de intercessão da MIB Church. Utilize esses recursos para simplificar sua rotina e aproximar a igreja."
                size={17}
                align="responsive"
                variant="onDark"
              />
            </div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5 md:p-4 shrink-0 text-center md:text-right w-full md:w-auto md:max-w-[260px]">
            <p className="text-xs italic text-blue-100 font-medium leading-relaxed">
              "Servi uns aos outros, cada um conforme o dom que recebeu, como bons despenseiros da multiforme graça de Deus."
            </p>
            <span className="text-[10px] font-bold text-blue-300 uppercase block mt-2 tracking-widest">— 1 Pedro 4:10</span>
          </div>
        </div>

        {/* Grid de Ferramentas */}
        {/* Grid de Ferramentas */}
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-base font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-wider">Ferramentas Disponíveis</h3>
            <span className="text-xs font-bold text-slate-400 dark:text-slate-500">{utilitarios.length} Ativas</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-2 xl:grid-cols-3 gap-5 px-1">
            {utilitarios.map((u) => (
              <CardBotton key={u.id} {...u} onNavigate={onNavigate} />
            ))}
          </div>
        </div>

        {/* ── DIRETÓRIO DE USO & ENGATAMENTO ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 px-1">
          {/* O Que Fazer - Guia */}
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">💡</div>
              <h3 className="text-base font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-wider">Como aproveitar este módulo?</h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="py-3 flex gap-3 items-start">
                <span className="text-xs font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 w-6 h-6 rounded-lg flex items-center justify-center shrink-0">01</span>
                <div>
                  <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm">Desenvolvimento Pessoal e Ministerial</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Faça o **Teste de Temperamento** para mapear suas aptidões emocionais e comportamentais. Com os resultados, converse com os líderes sobre quais atuações ministeriais você se encaixaria melhor.
                  </p>
                </div>
              </div>
              <div className="py-3 flex gap-3 items-start">
                <span className="text-xs font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 w-6 h-6 rounded-lg flex items-center justify-center shrink-0">02</span>
                <div>
                  <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm">Suporte em Finanças & Transparência</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    A **Calculadora de Tributos** e o **Gerador/Leitor de Carnês** ajudam na organização individual e corporativa dos dízimos, campanhas e eventos.
                  </p>
                </div>
              </div>
              <div className="py-3 flex gap-3 items-start">
                <span className="text-xs font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 w-6 h-6 rounded-lg flex items-center justify-center shrink-0">03</span>
                <div>
                  <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm">Comunhão e Intercessão Direta</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Não carregue fardos sozinhos. Envie um **Pedido de Oração** diretamente aos pastores de forma restrita, ou acesse o **Mural de Orações** para ver petições públicas e interceder em comunidade.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Destaque Interativo / Dica de Ouro */}
          <div className="bg-gradient-to-br from-[#eff6ff] to-[#dbeafe] dark:from-slate-900 dark:to-blue-950/40 rounded-[24px] border border-[#bfdbfe] dark:border-blue-900/50 p-6 flex flex-col justify-between gap-6 shadow-sm">
            <div className="space-y-2">
              <span className="text-[9px] font-black text-blue-700 dark:text-blue-300 bg-blue-200/50 dark:bg-blue-900/50 border border-blue-300/30 dark:border-blue-700/50 px-2 py-0.5 rounded-full uppercase tracking-wider inline-block">
                Destaque Interativo
              </span>
              <h4 className="text-base font-extrabold text-blue-900 dark:text-blue-200">Descubra Seus Dons</h4>
              <p className="text-xs text-blue-700 dark:text-blue-300 leading-relaxed font-medium">
                Você sabia que o temperamento influencia diretamente o seu estilo de liderança e serviço? Faça o teste rápido agora e obtenha um relatório completo do seu perfil!
              </p>
            </div>
            <button
              onClick={() => onNavigate('quiz')}
              className="w-full py-3 bg-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-blue-700 transition active:scale-95 shadow-md shadow-blue-300/30 dark:shadow-blue-950/50 cursor-pointer text-center"
            >
              🚀 Fazer Teste de Temperamento
            </button>
          </div>
        </div>
      </div>
    );
  } else if (submenu === 'repertorio') {
    conteudo = <RepertorioLouvor onVoltar={() => onNavigate('resumo')} {...props} />;
  } else if (submenu === 'escalas') {
    conteudo = <EscalasMinisterial onVoltar={() => onNavigate('resumo')} {...props} />;
  } else if (submenu === 'relatorio-semanal') {
    conteudo = <RelatorioSemanal usuarioLogado={usuarioLogado} />;
  } else if (submenu === 'calculadora') {
    conteudo = <CalculadoraTributos />;
  } else if (submenu === 'carne-generator') {
    conteudo = <CarneGenerator />;
  } else if (submenu === 'leitor-carne') {
    conteudo = <LeitorQRCode onVoltar={() => onNavigate('resumo')} />;
  } else if (submenu === 'quiz') {
    conteudo = <QuizPersonalidade usuarioLogado={usuarioLogado} />;
  } else if (submenu === 'perfil-comportamental') {
    conteudo = (
      <TestePerfilComportamental
        membroLogado={membroLogado}
        pessoas={props.pessoas}
        onDadosAtualizados={props.onDadosAtualizados}
        onVoltar={() => onNavigate('resumo')}
      />
    );
  } else if (submenu === 'pedido-oracao') {
    conteudo = <PedidoOracao usuarioLogado={usuarioLogado} />;
  } else if (submenu === 'mural-oracao') {
    conteudo = <MuralOracao />;
  } else if (submenu === 'gerador-documentos') {
    conteudo = (
      <GeradorDocumentos
        pessoas={props.pessoas}
        membroLogado={membroLogado}
        onVoltar={() => onNavigate('resumo')}
      />
    );
  } else if (submenu === 'certificados') {
    conteudo = (
      <GeradorCertificados
        pessoas={props.pessoas}
        onVoltar={() => onNavigate('resumo')}
      />
    );
  } else if (submenu === 'visitante-recepcao') {
    conteudo = <FormularioVisitante onVoltar={() => onNavigate('resumo')} />;
  } else if (submenu === 'checkin-culto') {
    conteudo = (
      <PresencaCultosView
        pessoas={props.pessoas || []}
        celulas={props.celulas || []}
        membroLogado={membroLogado}
        abaInicial="recepcao"
        onVoltar={() => onNavigate('resumo')}
      />
    );
  } else if (submenu === 'holyrics') {
    conteudo = (
      <HolyricsModulo
        pessoas={props.pessoas || []}
        onVoltar={() => onNavigate('resumo')}
      />
    );
  }

  if (!conteudo) return null;

  const ocultarMenuDireito = ['escalas', 'repertorio', 'gerador-documentos', 'certificados'].includes(submenu);

  return (
    <div className="flex gap-6 items-start w-full">
      <div className="flex-1 min-w-0">{conteudo}</div>

      {/* Placeholder de espaço para o painel lateral fixo à direita */}
      {!ocultarMenuDireito && (
        <div className="hidden xl:block w-64 shrink-0 pointer-events-none" aria-hidden="true" />
      )}

      {/* Painel lateral fixo de atalhos — posição padronizada no topo direito */}
      <aside className={`${ocultarMenuDireito ? 'hidden' : 'hidden xl:block'} fixed right-6 top-20 z-30 w-64`}>
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-md p-4 max-h-[calc(100vh-6.5rem)] overflow-y-auto scrollbar-none">
          <h3 className="text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 px-2 mb-2">
            Utilitários
          </h3>
          <nav className="space-y-1">
            {utilitarios.map((u) => {
              const ativo = submenu === u.id || (!submenu && false);
              return (
                <button
                  key={u.id}
                  onClick={() => onNavigate(u.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all group cursor-pointer ${ativo
                      ? 'bg-blue-600 text-white shadow-md'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                >
                  <span
                    className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-base bg-gradient-to-br ${u.gradient} text-white shadow-sm transition-transform group-hover:scale-105`}
                  >
                    {u.icon}
                  </span>
                  <span className="text-sm font-bold leading-tight truncate">{u.label}</span>
                </button>
              );
            })}
          </nav>

          {submenu && submenu !== 'resumo' && (
            <button
              onClick={() => onNavigate('resumo')}
              className="w-full mt-3 px-3 py-2.5 rounded-2xl text-center text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition cursor-pointer"
            >
              ← Voltar à Visão Geral
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

function CardBotton({ id, label, desc, icon, gradient, onNavigate }) {
  return (
    <button
      onClick={() => onNavigate(id)}
      className="relative p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 text-center group flex flex-col items-center h-full cursor-pointer overflow-hidden"
    >
      {/* Glow decorativo de fundo */}
      <div
        className={`absolute -top-10 -right-10 w-32 h-32 rounded-full bg-gradient-to-br ${gradient} opacity-0 group-hover:opacity-10 blur-2xl transition-opacity duration-500`}
      />

      <div
        className={`relative w-16 h-16 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-3xl sm:text-2xl [&>svg]:w-8 [&>svg]:h-8 sm:[&>svg]:w-7 sm:[&>svg]:h-7 mb-4 shrink-0 bg-gradient-to-br ${gradient} text-white shadow-lg shadow-slate-200 dark:shadow-slate-950/40 group-hover:scale-110 group-hover:rotate-3 transition-transform duration-300`}
      >
        {icon}
      </div>

      <div className="relative flex-1 min-w-0 flex flex-col items-center">
        <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm sm:text-base leading-tight whitespace-normal sm:truncate">{label}</h3>
        <p className="text-slate-500 dark:text-slate-400 text-sm mt-2 leading-relaxed line-clamp-3 hidden sm:block">{desc}</p>
      </div>

      <div className="relative mt-4 text-slate-400 dark:text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-300 text-[10px] font-black uppercase tracking-widest transition-colors">
        Clique para acessar
      </div>
    </button>
  );
}

