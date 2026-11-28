import React, { useState, useMemo, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import { supabase } from './supabaseClient';
import { mascaraCPF, mascaraTelefone, mascaraCEP } from './mascaras';
import { extrairValorInscricao, extrairParcelasInscricao } from './eventoInscricaoUtils';
import './CarneGenerator.css';
import { baixarCartaoPNG, baixarCartaoPDF, baixarCartoesPDF, compartilharCartaoPDF, compartilharCartoesPDF } from './cartaoDigital';
import { PageHeader } from './ui';
import {
  User, Calendar, DollarSign, Building, Save, Printer,
  Trash2, ChevronDown, ChevronUp, Link, AlertCircle,
  Plus, Share2, Download, QrCode, X, FileText, ArrowLeft
} from 'lucide-react';

// ============================================================
// Pix BR Code Standard Generator
// ============================================================
function getCRC16(payload) {
  payload += "6304";
  let crc = 0xFFFF;
  for (let i = 0; i < payload.length; i++) {
    let charCode = payload.charCodeAt(i);
    crc ^= (charCode << 8);
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc <<= 1;
      }
    }
  }
  crc &= 0xFFFF;
  let hex = crc.toString(16).toUpperCase();
  return hex.padStart(4, '0');
}

function uuidToBase64(uuid) {
  if (!uuid) return '';
  const hex = uuid.replace(/-/g, '');
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.slice(i, i + 2), 16));
  }
  const binString = String.fromCharCode(...bytes);
  return btoa(binString)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function limparChavePix(chave) {
  if (!chave) return '';
  const limpa = chave.trim();
  const apenasNumeros = limpa.replace(/\D/g, '');
  
  if (limpa.includes('@')) {
    return limpa;
  }
  if (limpa.length === 36 && limpa.includes('-')) {
    return limpa;
  }
  if (apenasNumeros.length === 11 || apenasNumeros.length === 14) {
    return apenasNumeros;
  }
  if (apenasNumeros.length === 10 || apenasNumeros.length === 11) {
    return `+55${apenasNumeros}`;
  }
  if (limpa.startsWith('+55') && (apenasNumeros.length === 12 || apenasNumeros.length === 13)) {
    return `+${apenasNumeros}`;
  }
  return limpa;
}

function gerarPayloadPix({ chave, nome, cidade, valor, identificador, descricao }) {
  const formatField = (id, value) => {
    const valStr = String(value);
    const len = valStr.length.toString().padStart(2, '0');
    return `${id}${len}${valStr}`;
  };

  const cleanText = (txt) => {
    if (!txt) return '';
    return txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9\s]/g, '').slice(0, 25);
  };

  const cleanCity = (txt) => {
    if (!txt) return 'SAO PAULO';
    return txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9\s]/g, '').slice(0, 15);
  };

  // Se a descrição for do formato EVENTO|uuid|parcela, reduz o UUID para Base64 para não estourar o limite de 99 caracteres da tag 26
  let descValor = descricao || '';
  if (descValor.startsWith('EVENTO|')) {
    const partes = descValor.split('|');
    if (partes.length === 3 && partes[1].length === 36) {
      const b64Uuid = uuidToBase64(partes[1]);
      descValor = `MIB - ${b64Uuid} - P${partes[2]}`;
    }
  }

  const gui = formatField('00', 'br.gov.bcb.pix');
  const key = formatField('01', limparChavePix(chave));
  const desc = descValor ? formatField('02', descValor.slice(0, 72)) : '';
  const merchantAccountInfo = formatField('26', `${gui}${key}${desc}`);

  const mcc = formatField('52', '0000');
  const currency = formatField('53', '986');
  const amount = valor ? formatField('54', Number(valor).toFixed(2)) : '';
  const country = formatField('58', 'BR');
  const merchantName = formatField('59', cleanText(nome || 'MIB CHURCH'));
  const merchantCity = formatField('60', cleanCity(cidade || 'SAO PAULO'));
  
  // Garante que o txid nunca fique vazio ou sem asteriscos se for o padrão
  const txidTexto = (identificador === '***' || !identificador) ? '***' : cleanText(identificador);
  const txid = formatField('05', txidTexto || '***');
  const additionalData = formatField('62', txid);

  const payload = `000201${merchantAccountInfo}${mcc}${currency}${amount}${country}${merchantName}${merchantCity}${additionalData}`;
  const crc = getCRC16(payload);
  return `${payload}6304${crc}`;
}

// ============================================================
// Util: formatação de data e moeda
// ============================================================
function formatDate(date) {
  if (!date) return '';
  const d = new Date(date);
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

function formatCurrency(value) {
  const n = Number(value) || 0;
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Soma N meses a uma data (equivalente ao DateAdd("M", 1, data) do VBA)
function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  // corrige overflow de dia (ex: 31/jan + 1 mês -> 28/fev em vez de 03/mar)
  if (d.getUTCDate() !== day) {
    d.setUTCDate(0);
  }
  return d;
}

// ============================================================
// Lógica central: gera o array de parcelas
// Replica a sub "JogaInformaçõesNoCarne" da macro VBA original:
// para cada parcela, calcula vencimento (mês a mês) e o texto
// "DivStatus/Div" (ex: "1/4", "2/4", ...).
// ============================================================
function gerarParcelas({ vencimentoInicial, quantidadeParcelas, valorParcela, descontos, acrescimos }) {
  const parcelas = [];
  let vencimento = vencimentoInicial ? new Date(vencimentoInicial + 'T00:00:00Z') : null;

  for (let i = 1; i <= quantidadeParcelas; i++) {
    const desconto = Number(descontos) || 0;
    const acrescimo = Number(acrescimos) || 0;
    const valorDocumento = Number(valorParcela) || 0;
    const valorPago = valorDocumento - desconto + acrescimo;

    parcelas.push({
      numero: i,
      total: quantidadeParcelas,
      vencimento: vencimento ? new Date(vencimento) : null,
      valorDocumento,
      descontos: desconto,
      acrescimos: acrescimo,
      valorPago,
      parcelaLabel: `${i}/${quantidadeParcelas}`,
    });

    if (vencimento) {
      vencimento = addMonths(vencimento, 1);
    }
  }

  return parcelas;
}

// ============================================================
// Componente: um único cupom do carnê (lado a lado, igual ao
// boleto original com duas colunas idênticas B.. e AB..)
// ============================================================
function CupomCarne({ dadosCedente, dadosCliente, dadosVenda, parcela }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-0 border border-gray-800 text-[11px] sm:text-[10px] leading-tight font-mono bg-white text-black print:grid-cols-2 print:text-[8px] print:leading-[1.15]">
      {[0, 1].map((lado) => (
        <div
          key={lado}
          className={`p-2 print:p-1.5 flex flex-col gap-1 print:gap-0.5 ${lado === 0 ? 'sm:border-r border-dashed border-gray-400 border-b sm:border-b-0 print:border-b-0' : ''}`}
        >
          {/* Cabeçalho */}
          {lado === 0 && (
            <div className="text-center mb-1 print:mb-0.5">
              <p className="font-bold text-xs uppercase">{dadosCedente.nome}</p>
              <p className="text-[9px]">
                {dadosCedente.endereco} {dadosCedente.bairro} {dadosCedente.cidade} {dadosCedente.estado}{' '}
                {dadosCedente.cep} {dadosCedente.numeroRua} {dadosCedente.complemento}
              </p>
              <p className="text-[9px]">
                {dadosCedente.telefoneFixo && `Tel: ${dadosCedente.telefoneFixo} `}
                {dadosCedente.telefoneCelular && `Cel: ${dadosCedente.telefoneCelular} `}
                {dadosCedente.email && `E-mail: ${dadosCedente.email}`}
              </p>
            </div>
          )}

          {/* Vencimento e local de pagamento */}
          <div className="grid grid-cols-2 gap-2 print:gap-1 border-t border-gray-300 print:border-gray-400 pt-1 print:pt-0.5">
            <div>
              <p className="font-semibold">Vencimento</p>
              <p>{formatDate(parcela.vencimento)}</p>
            </div>
            {lado === 0 && (
              <div>
                <p className="font-semibold">Local de Pagamento</p>
                <p>{dadosCedente.localPagamento}</p>
              </div>
            )}
          </div>

          {/* Valor do documento */}
          <div className="grid grid-cols-2 gap-2 print:gap-1">
            <div>
              <p className="font-semibold">(=) Valor do Documento</p>
              <p>R$ {formatCurrency(parcela.valorDocumento)}</p>
            </div>
            {lado === 0 && (
              <div>
                <p className="font-semibold">Nome do Cedente</p>
                <p>{dadosCedente.nome}</p>
              </div>
            )}
          </div>

          {/* Nº Parcela */}
          <div className="grid grid-cols-2 gap-2 print:gap-1">
            <div>
              <p className="font-semibold">Nº Parcela/Total Parc.</p>
              <p>{parcela.parcelaLabel}</p>
            </div>
            {lado === 0 && (
              <div>
                <p className="font-semibold">Endereço do Cedente</p>
                <p>
                  {dadosCedente.endereco} {dadosCedente.bairro} {dadosCedente.cidade} {dadosCedente.estado}{' '}
                  {dadosCedente.cep} {dadosCedente.numeroRua}
                </p>
              </div>
            )}
          </div>

          {/* Descontos */}
          <div className="grid grid-cols-2 gap-2 print:gap-1">
            <div>
              <p className="font-semibold">(-) Descontos</p>
              <p>{parcela.descontos ? `R$ ${formatCurrency(parcela.descontos)}` : ''}</p>
            </div>
          </div>

          {/* Acréscimos / Instruções */}
          <div className="grid grid-cols-2 gap-2 print:gap-1">
            <div>
              <p className="font-semibold">(+) Acréscimos</p>
              <p>{parcela.acrescimos ? `R$ ${formatCurrency(parcela.acrescimos)}` : ''}</p>
            </div>
            {lado === 0 && (
              <div>
                <p className="font-semibold">Instruções</p>
                <p>{dadosVenda.instrucoes}</p>
              </div>
            )}
          </div>

          {/* Valor pago */}
          <div className="grid grid-cols-2 gap-2 print:gap-1 border-t border-gray-300 print:border-gray-400 pt-1 print:pt-0.5">
            <div>
              <p className="font-semibold">(=) Valor Pago</p>
              <p>R$ {formatCurrency(parcela.valorPago)}</p>
            </div>
          </div>

          {/* Visto / data de pagamento / QR Code */}
          <div className="grid grid-cols-2 gap-2 print:gap-1 mt-2 print:mt-0.5 items-center">
            <div>
              <p className="font-semibold">Visto do Operador</p>
              <div className="h-6 print:h-3 border-b border-gray-400 mt-1 print:mt-0.5" />
              <p className="font-semibold mt-1 print:mt-0.5">Pago em</p>
              <p>_____ / _____ / __________</p>
            </div>
            {parcela.qrCodeDataUrl && (
              <div className="flex flex-col items-center justify-self-end text-center">
                <img
                  src={parcela.qrCodeDataUrl}
                  alt={`QR Code parcela ${parcela.parcelaLabel}`}
                  className="w-16 h-16 sm:w-14 sm:h-14 print:w-10 print:h-10"
                />
                <p className="text-[8px] print:text-[6px] text-gray-500 mt-0.5">Escaneie para dar baixa</p>
              </div>
            )}
          </div>

          {/* Título / Pedido / Sacado */}
          <div className="border-t border-gray-300 print:border-gray-400 pt-1 print:pt-0.5 mt-1 print:mt-0.5 space-y-0.5 print:space-y-0">
            <p>
              <span className="font-semibold">Título:</span> {dadosVenda.titulo}
              <span className="font-semibold ml-3">Pedido:</span> {dadosVenda.numeroVenda}
              <span className="font-semibold ml-3">Sacado:</span> {dadosCliente.nome}
              <span className="font-semibold ml-3">CPF:</span> {dadosCliente.cpfCnpj}
              {lado === 0 && (
                <>
                  <span className="font-semibold ml-3">Dt emissão:</span> {formatDate(dadosVenda.dataEmissao)}
                </>
              )}
            </p>
            <p>
              <span className="font-semibold">Endereço:</span> {dadosCliente.endereco} {dadosCliente.bairro}{' '}
              {dadosCliente.cidade} {dadosCliente.estado} {dadosCliente.cep}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ============================================================
// Componente principal
// ============================================================
export default function CarneGenerator({ pessoaIdInicial = null, inscricaoIdInicial = null, onVoltar = null }) {
  const [dadosCliente, setDadosCliente] = useState({
    nome: '',
    cpfCnpj: '',
    telefone: '',
    endereco: '',
    bairro: '',
    cidade: '',
    estado: '',
    cep: '',
    numeroRua: '',
    complemento: '',
  });

  // ── Perfis de Cedente (multi-perfil, independente da Igreja) ──
  const CEDENTE_VAZIO = {
    nome: '', endereco: '', bairro: '', cidade: '', estado: '',
    cep: '', numeroRua: '', complemento: '', telefoneFixo: '',
    telefoneCelular: '', email: '', localPagamento: '',
    chavePix: '',
  };

  const [perfisCedente, setPerfisCedente] = useState(() => {
    try {
      const salvo = localStorage.getItem('carne_perfis_cedente');
      if (salvo) return JSON.parse(salvo);
    } catch (_) {}
    return []; // vazio até carregar da Igreja no useEffect
  });

  const [perfilSelecionadoId, setPerfilSelecionadoId] = useState(() => {
    return localStorage.getItem('carne_perfil_ativo') || null;
  });

  const [dadosCedente, setDadosCedente] = useState(CEDENTE_VAZIO);
  const [dadosIgrejaGlobal, setDadosIgrejaGlobal] = useState(null);
  const [showCedenteEditor, setShowCedenteEditor] = useState(false);
  const [nomeNovoPerfil, setNomeNovoPerfil] = useState('');
  const [modoNovoPerfil, setModoNovoPerfil] = useState(false); // true = criando novo

  // Persiste perfis e seleção no localStorage
  function salvarPerfis(perfis, ativoId) {
    localStorage.setItem('carne_perfis_cedente', JSON.stringify(perfis));
    if (ativoId !== undefined) localStorage.setItem('carne_perfil_ativo', ativoId || '');
  }

  // Aplica o perfil selecionado nos dadosCedente
  function aplicarPerfil(id, perfis) {
    const lista = perfis || perfisCedente;
    const perfil = lista.find(p => p.id === id);
    if (perfil) {
      setDadosCedente({ ...CEDENTE_VAZIO, ...perfil.dados });
      setPerfilSelecionadoId(id);
      localStorage.setItem('carne_perfil_ativo', id);
    }
  }

  function handleSelecionarPerfil(id) {
    if (id === '__novo__') {
      setModoNovoPerfil(true);
      setShowCedenteEditor(true);
      setDadosCedente({ ...CEDENTE_VAZIO });
      setNomeNovoPerfil('');
      setPerfilSelecionadoId(null);
    } else {
      setModoNovoPerfil(false);
      setShowCedenteEditor(false);
      aplicarPerfil(id, perfisCedente);
    }
  }

  function handleSalvarPerfil() {
    if (!nomeNovoPerfil.trim()) {
      alert('Informe um nome para o perfil!');
      return;
    }
    const id = `perfil_${Date.now()}`;
    const novo = { id, label: nomeNovoPerfil.trim(), dados: { ...dadosCedente } };
    const atualizados = [...perfisCedente, novo];
    setPerfisCedente(atualizados);
    salvarPerfis(atualizados, id);
    setPerfilSelecionadoId(id);
    setModoNovoPerfil(false);
    setShowCedenteEditor(false);
  }

  function handleAtualizarPerfil() {
    const atualizados = perfisCedente.map(p =>
      p.id === perfilSelecionadoId ? { ...p, dados: { ...dadosCedente } } : p
    );
    setPerfisCedente(atualizados);
    salvarPerfis(atualizados, perfilSelecionadoId);
    alert('Perfil atualizado com sucesso!');
  }

  function handleExcluirPerfil(id) {
    if (!window.confirm('Excluir este perfil de Cedente?')) return;
    const atualizados = perfisCedente.filter(p => p.id !== id);
    setPerfisCedente(atualizados);
    const novoAtivo = atualizados.length > 0 ? atualizados[0].id : null;
    salvarPerfis(atualizados, novoAtivo);
    if (novoAtivo) aplicarPerfil(novoAtivo, atualizados);
    else { setDadosCedente({ ...CEDENTE_VAZIO }); setPerfilSelecionadoId(null); }
  }

  const [dadosVenda, setDadosVenda] = useState({
    numeroVenda: 1,
    titulo: 1,
    valorParcela: 70,
    dataEmissao: new Date().toISOString().slice(0, 10),
    vencimentoPrimeiraParcela: '',
    quantidadeParcelas: 4,
    descontos: 0,
    acrescimos: 0,
    instrucoes: '',
  });

  const [erro, setErro] = useState('');

  // ── Busca de membros (Supabase) ──────────────────────────
  const [pessoaSelecionadaId, setPessoaSelecionadaId] = useState(pessoaIdInicial);
  const [buscaMembro, setBuscaMembro] = useState('');
  const [resultadosBusca, setResultadosBusca] = useState([]);
  const [carregandoMembro, setCarregandoMembro] = useState(false);
  const [membroSelecionado, setMembroSelecionado] = useState(null);

  // No primeiro uso (sem perfis salvos), cria automaticamente um perfil inicial
  // com os dados da Igreja. NÃO altera dados_igreja nunca — só lê.
  useEffect(() => {
    async function carregarIgrejaGlobal() {
      try {
        const { data } = await supabase.from('dados_igreja').select('*').eq('id', 1).single();
        if (data) {
          setDadosIgrejaGlobal({
            nome_igreja: data.nome_igreja || 'Igreja',
            endereco: data.endereco || '',
            bairro: data.bairro || '',
            cidade: data.cidade || '',
            estado: data.estado || '',
            telefone: data.telefone || '',
            email_contato: data.email_contato || '',
          });
        }
      } catch (e) {
        console.error('Erro ao carregar dados globais da igreja:', e);
      }
    }
    carregarIgrejaGlobal();

    async function inicializarPerfis() {
      const salvo = localStorage.getItem('carne_perfis_cedente');
      if (salvo) {
        // Já tem perfis: só garante que o ativo está aplicado
        try {
          const lista = JSON.parse(salvo);
          const ativoId = localStorage.getItem('carne_perfil_ativo');
          if (ativoId && lista.length > 0) aplicarPerfil(ativoId, lista);
          else if (lista.length > 0) aplicarPerfil(lista[0].id, lista);
        } catch (_) {}
        return;
      }
      // Primeiro uso: cria perfil "Igreja" com dados do Supabase
      const { data, error } = await supabase.from('dados_igreja').select('*').eq('id', 1).single();
      if (!error && data) {
        const dadosIgreja = {
          nome: (data.nome_igreja || '').toUpperCase(),
          endereco: (data.endereco || '').toUpperCase(),
          numeroRua: data.numero || '',
          bairro: (data.bairro || '').toUpperCase(),
          cidade: (data.cidade || '').toUpperCase(),
          estado: (data.estado || '').toUpperCase(),
          cep: data.cep || '',
          email: data.email_contato || '',
          telefoneCelular: data.telefone || '',
          telefoneFixo: '',
          complemento: '',
          localPagamento: data.carne_local_pagamento || 'PAGÁVEL NA SECRETARIA DA IGREJA',
          chavePix: '',
        };
        const id = `perfil_${Date.now()}`;
        const perfis = [{ id, label: 'Igreja (padrão)', dados: dadosIgreja }];
        setPerfisCedente(perfis);
        salvarPerfis(perfis, id);
        aplicarPerfil(id, perfis);
        setDadosVenda(prev => ({ ...prev, instrucoes: data.carne_instrucoes || '' }));
      }
    }
    inicializarPerfis();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Busca incremental por nome (debounced)
  useEffect(() => {
    if (!buscaMembro || buscaMembro.length < 2) {
      setResultadosBusca([]);
      return;
    }
    const timeout = setTimeout(async () => {
      const { data, error } = await supabase
        .from('pessoas')
        .select('id, nome, cpf, telefone')
        .ilike('nome', `%${buscaMembro}%`)
        .order('nome')
        .limit(10);
      if (!error && data) setResultadosBusca(data);
    }, 300);
    return () => clearTimeout(timeout);
  }, [buscaMembro]);

  // Carrega dados completos do membro selecionado e popula o formulário
  const carregarMembro = useCallback(async (id) => {
    if (!id) return;
    setCarregandoMembro(true);
    try {
      const { data: p, error } = await supabase
        .from('pessoas')
        .select('id, nome, cpf, cep, endereco, numero, bairro, cidade, estado')
        .eq('id', id)
        .single();

      if (error) throw error;
      if (p) {
        setMembroSelecionado(p);
        setDadosCliente({
          nome: (p.nome || '').toUpperCase(),
          cpfCnpj: mascaraCPF(p.cpf || '') || p.cpf || '',
          telefone: mascaraTelefone(p.telefone || ''),
          endereco: (p.endereco || '').toUpperCase(),
          bairro: (p.bairro || '').toUpperCase(),
          cidade: (p.cidade || '').toUpperCase(),
          estado: (p.estado || '').toUpperCase(),
          cep: p.cep || '',
          numeroRua: p.numero || '',
          complemento: '',
        });
      }
    } catch (err) {
      console.error('Erro ao carregar membro:', err);
      setErro('Não foi possível carregar os dados do membro.');
    } finally {
      setCarregandoMembro(false);
    }
  }, []);

  // Se um pessoaId inicial foi passado via prop, carrega automaticamente
  useEffect(() => {
    if (pessoaIdInicial) {
      setPessoaSelecionadaId(pessoaIdInicial);
      carregarMembro(pessoaIdInicial);
    }
  }, [pessoaIdInicial, carregarMembro]);

  function selecionarMembro(p) {
    setPessoaSelecionadaId(p.id);
    setBuscaMembro('');
    setResultadosBusca([]);
    carregarMembro(p.id);
  }

  function limparMembroSelecionado() {
    setPessoaSelecionadaId(null);
    setMembroSelecionado(null);
    setDadosCliente({
      nome: '',
      cpfCnpj: '',
      telefone: '',
      endereco: '',
      bairro: '',
      cidade: '',
      estado: '',
      cep: '',
      numeroRua: '',
      complemento: '',
    });
  }

  // ── Vínculo com inscrição de evento (para baixa via QR Code) ──
  const [inscricaoId, setInscricaoId] = useState(inscricaoIdInicial);
  const [inscricaoSelecionada, setInscricaoSelecionada] = useState(null);
  const [buscaInscricao, setBuscaInscricao] = useState('');
  const [resultadosInscricao, setResultadosInscricao] = useState([]);

  // Busca inscrições em eventos (para vincular o carnê e habilitar baixa via QR)
  useEffect(() => {
    if (!buscaInscricao || buscaInscricao.length < 2) {
      setResultadosInscricao([]);
      return;
    }
    const timeout = setTimeout(async () => {
      const { data, error } = await supabase
        .from('agenda_inscricoes')
        .select('id, dados_inscricao, agenda_eventos(titulo)')
        .order('created_at', { ascending: false })
        .limit(50);
      if (!error && data) {
        const termo = buscaInscricao.toLowerCase();
        const filtrados = data.filter((insc) => {
          const nome = (insc.dados_inscricao?.nome || insc.dados_inscricao?.['Nome Completo'] || '')
            .toString()
            .toLowerCase();
          const evento = (insc.agenda_eventos?.titulo || '').toLowerCase();
          return nome.includes(termo) || evento.includes(termo);
        });
        setResultadosInscricao(filtrados.slice(0, 10));
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [buscaInscricao]);

  // Se um inscricaoId inicial foi passado via prop, carrega os dados básicos
  useEffect(() => {
    if (!inscricaoIdInicial) return;
    (async () => {
      const { data } = await supabase
        .from('agenda_inscricoes')
        .select('id, dados_inscricao, agenda_eventos(titulo)')
        .eq('id', inscricaoIdInicial)
        .single();
      if (data) {
        setInscricaoId(data.id);
        setInscricaoSelecionada(data);
      }
    })();
  }, [inscricaoIdInicial]);

  // Helper para achar valores no JSON da inscrição sem diferenciar maiúsculo/minúsculo
  const findInJsonGlobal = (json, keyNames) => {
    if (!json || typeof json !== 'object') return '';
    for (const k of Object.keys(json)) {
      if (keyNames.some(kn => k.toLowerCase() === kn.toLowerCase())) {
        return json[k];
      }
    }
    return '';
  };

  // Preenche dados do cliente e da venda a partir da inscrição selecionada
  useEffect(() => {
    if (!inscricaoSelecionada) return;
    const di = inscricaoSelecionada.dados_inscricao || {};

    const nome = findInJsonGlobal(di, ['nome', 'nome completo', 'completo', 'nome_completo']);
    const cpf = findInJsonGlobal(di, ['cpf', 'cnpj', 'cpf/cnpj', 'cpf_cnpj']);
    const telefone = findInJsonGlobal(di, ['telefone', 'celular', 'whatsapp', 'fone', 'contato']);
    const endereco = findInJsonGlobal(di, ['endereco', 'endereço', 'rua', 'logradouro']);
    const bairro = findInJsonGlobal(di, ['bairro']);
    const cidade = findInJsonGlobal(di, ['cidade']);
    const estado = findInJsonGlobal(di, ['estado', 'uf']);
    const cep = findInJsonGlobal(di, ['cep']);

    setDadosCliente(prev => ({
      nome: (nome || prev.nome || '').toUpperCase(),
      cpfCnpj: mascaraCPF(cpf || '') || cpf || prev.cpfCnpj || '',
      telefone: mascaraTelefone(telefone || '') || prev.telefone || '',
      endereco: (endereco || prev.endereco || '').toUpperCase(),
      bairro: (bairro || prev.bairro || '').toUpperCase(),
      cidade: (cidade || prev.cidade || '').toUpperCase(),
      estado: (estado || prev.estado || '').toUpperCase(),
      cep: cep || prev.cep || '',
      numeroRua: findInJsonGlobal(di, ['numero', 'número', 'num']) || prev.numeroRua || '',
      complemento: findInJsonGlobal(di, ['complemento']) || prev.complemento || '',
    }));

    // Função auxiliar para converter string de moeda ("R$ 150,00") em float
    const parseCurrency = (val) => {
      if (!val) return 0;
      if (typeof val === 'number') return val;
      const clean = val.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
      return parseFloat(clean) || 0;
    };

    // Se o evento associado tiver informações de valor e parcelas, preenche dadosVenda
    const ev = inscricaoSelecionada.agenda_eventos || {};
    
    // Obtém o valor total exato e imutável gravado na inscrição,
    // garantindo que não seja recalculado mesmo que o lote/valor base do evento mude depois.
    const valorTotal = extrairValorInscricao(di, ev);
    const qtdParcelas = Number(findInJsonGlobal(di, ['parcelas', 'qtd_parcelas', 'quantidade_parcelas'])) || extrairParcelasInscricao(di) || 1;
    const valorParcela = qtdParcelas > 0 ? (valorTotal / qtdParcelas) : valorTotal;

    // Define o título padrão do carnê como o título do evento
    const tituloCarnes = ev.titulo || 'Inscrição de Evento';

    setDadosVenda(prev => ({
      ...prev,
      titulo: tituloCarnes || prev.titulo,
      valorParcela: valorParcela || prev.valorParcela,
      quantidadeParcelas: qtdParcelas || prev.quantidadeParcelas,
      // Se não houver data de vencimento da primeira parcela preenchida, preenche com hoje
      vencimentoPrimeiraParcela: prev.vencimentoPrimeiraParcela || new Date().toISOString().slice(0, 10),
    }));
  }, [inscricaoSelecionada]);

  function selecionarInscricao(insc) {
    setInscricaoId(insc.id);
    setInscricaoSelecionada(insc);
    setBuscaInscricao('');
    setResultadosInscricao([]);
  }

  function removerVinculoInscricao() {
    setInscricaoId(null);
    setInscricaoSelecionada(null);
  }

  const parcelasBase = useMemo(() => {
    if (!dadosVenda.vencimentoPrimeiraParcela || !dadosVenda.quantidadeParcelas) return [];
    return gerarParcelas({
      vencimentoInicial: dadosVenda.vencimentoPrimeiraParcela,
      quantidadeParcelas: Number(dadosVenda.quantidadeParcelas),
      valorParcela: dadosVenda.valorParcela,
      descontos: dadosVenda.descontos,
      acrescimos: dadosVenda.acrescimos,
    }).map((p) => ({
      ...p,
      // Código embutido no QR: EVENTO|<inscricaoId>|<parcelaNum>
      // Compatível com LeitorQRCodeEvento, que dá baixa em agenda_inscricoes.dados_inscricao.parcelas_pagas
      codigo: inscricaoId ? `EVENTO|${inscricaoId}|${p.numero}` : null,
    }));
  }, [dadosVenda, inscricaoId]);

  // Gera os QR Codes (data URL) para cada parcela vinculada a uma inscrição
  const [parcelas, setParcelas] = useState([]);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      if (!parcelasBase.length) {
        setParcelas([]);
        return;
      }
      if (!inscricaoId) {
        setParcelas(parcelasBase);
        return;
      }
      const comQr = await Promise.all(
        parcelasBase.map(async (p) => {
          try {
            const textoQr = (dadosCedente.chavePix)
              ? gerarPayloadPix({
                  chave: dadosCedente.chavePix,
                  nome: dadosIgrejaGlobal?.nome_igreja || dadosCedente.nome,
                  cidade: dadosIgrejaGlobal?.cidade || dadosCedente.cidade,
                  valor: p.valorPago,
                  identificador: '***',
                  descricao: p.codigo
                })
              : p.codigo;
            const qrCodeDataUrl = await QRCode.toDataURL(textoQr, { width: 120, margin: 1 });
            return { ...p, qrCodeDataUrl };
          } catch (err) {
            console.error('Erro ao gerar QR Code:', err);
            return p;
          }
        })
      );
      if (!cancelado) setParcelas(comQr);
    })();
    return () => {
      cancelado = true;
    };
  }, [parcelasBase, inscricaoId, dadosCedente.chavePix, dadosIgrejaGlobal]);

  const valorTotal = useMemo(
    () => parcelas.reduce((acc, p) => acc + p.valorPago, 0),
    [parcelas]
  );

  function handleGerar(e) {
    e.preventDefault();
    setErro('');

    // Validações equivalentes às do VBA (MDcarne.Copia)
    if (!dadosVenda.quantidadeParcelas) {
      setErro('Informe o número de parcelas!');
      return;
    }
    if (!dadosVenda.vencimentoPrimeiraParcela) {
      setErro('Informe a data de vencimento da primeira parcela!');
      return;
    }
  }

  function handlePrint() {
    window.print();
  }

  // Monta o objeto "igreja" no formato esperado por cartaoDigital.js
  function montarIgrejaParaCartao() {
    return {
      nome_igreja: dadosCedente.nome,
      endereco: dadosCedente.endereco,
      bairro: dadosCedente.bairro,
      cidade: dadosCedente.cidade,
      estado: dadosCedente.estado,
      telefone: dadosCedente.telefoneCelular || dadosCedente.telefoneFixo,
      email_contato: dadosCedente.email,
    };
  }

  function montarDadosCartaoParcela(parcela) {
    const textoQr = (dadosCedente.chavePix)
      ? gerarPayloadPix({
          chave: dadosCedente.chavePix,
          nome: dadosIgrejaGlobal?.nome_igreja || dadosCedente.nome,
          cidade: dadosIgrejaGlobal?.cidade || dadosCedente.cidade,
          valor: parcela.valorPago,
          identificador: '***',
          descricao: parcela.codigo
        })
      : parcela.codigo;

    return {
      igreja: dadosIgrejaGlobal || montarIgrejaParaCartao(),
      evento: inscricaoSelecionada?.agenda_eventos?.titulo || 'Pagamento',
      nome: dadosCliente.nome,
      cpf: dadosCliente.cpfCnpj,
      valor: parcela.valorPago,
      parcelaNum: parcela.numero,
      totalParcelas: parcela.total,
      vencimento: parcela.vencimento,
      pago: false,
      codigoQr: textoQr,
    };
  }

  async function handleBaixarCartaoPNG(parcela) {
    if (!parcela.codigo) return;
    const nomeArquivo = `cartao_${(dadosCliente.nome || 'participante').replace(/\s+/g, '_').toLowerCase()}_parcela${parcela.numero}.png`;
    await baixarCartaoPNG(montarDadosCartaoParcela(parcela), nomeArquivo);
  }

  async function handleBaixarCartaoPDF(parcela) {
    if (!parcela.codigo) return;
    const nomeArquivo = `cartao_${(dadosCliente.nome || 'participante').replace(/\s+/g, '_').toLowerCase()}_parcela${parcela.numero}.pdf`;
    await baixarCartaoPDF(montarDadosCartaoParcela(parcela), nomeArquivo);
  }

  async function handleBaixarTodosCartoesPDF() {
    const elegiveis = parcelas.filter((p) => p.codigo);
    if (!elegiveis.length) return;
    const nomeArquivo = `cartoes_${(dadosCliente.nome || 'participante').replace(/\s+/g, '_').toLowerCase()}.pdf`;
    await baixarCartoesPDF(elegiveis.map(montarDadosCartaoParcela), nomeArquivo);
  }

  const handleWhatsAppParcela = async (parcela) => {
    const dataVenc = formatDate(parcela.vencimento);
    const valor = formatCurrency(parcela.valorPago);
    const nomeCliente = dadosCliente.nome;
    const igreja = dadosIgrejaGlobal?.nome_igreja || dadosCedente.nome || 'Igreja';

    // Tenta encontrar um link de pagamento configurado na inscrição
    const linkPagamento = (inscricaoSelecionada?.agenda_eventos?.formas_pagamento || [])
      .find(f => f.link_pagamento)?.link_pagamento || '';

    const nomeArquivo = `cartao_${(dadosCliente.nome || 'participante').replace(/\s+/g, '_').toLowerCase()}_parcela${parcela.numero}.pdf`;
    const dadosCartao = montarDadosCartaoParcela(parcela);

    // Tenta compartilhar o PDF direto pelo menu nativo (funciona em mobile)
    const compartilhado = await compartilharCartaoPDF(dadosCartao, nomeArquivo);

    if (!compartilhado) {
      // Se não for suportado (ex: Chrome desktop), tenta copiar a imagem PNG para a área de transferência
      let copiado = false;
      try {
        const canvas = await desenharCartaoDigital(dadosCartao);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        const item = new ClipboardItem({ 'image/png': blob });
        await navigator.clipboard.write([item]);
        copiado = true;
      } catch (clipErr) {
        console.warn('Erro ao copiar imagem para clipboard:', clipErr);
      }

      // Também baixa o PDF do cartão por conveniência
      await baixarCartaoPDF(dadosCartao, nomeArquivo);

      let msg = `*Olá ${nomeCliente}!* \n\nSegue os dados para pagamento da sua parcela do carnê da *${igreja}*:\n\n`;
      msg += `• *Parcela:* ${parcela.parcelaLabel}\n`;
      msg += `• *Vencimento:* ${dataVenc}\n`;
      msg += `• *Valor:* R$ ${valor}\n`;
      if (linkPagamento) msg += `\n• *Link para pagamento:* ${linkPagamento}\n`;

      if (copiado) {
        msg += `\n*DICA:* A imagem do cartão digital correspondente a esta parcela foi copiada para sua área de transferência. Basta colar (Ctrl+V) no chat do WhatsApp para enviá-la! O arquivo PDF também foi baixado.`;
        window.alert("Imagem do Cartão Digital copiada para a área de transferência!\n\nA conversa do WhatsApp será aberta em seguida. Basta colar (Ctrl+V) na conversa para enviar a imagem do cartão.");
      } else {
        msg += `\n*Nota:* O PDF do cartão digital correspondente a esta parcela foi baixado no seu dispositivo. Por favor, anexe o arquivo ao enviar esta mensagem.`;
      }

      const telLimpo = (dadosCliente.telefone || '').replace(/\D/g, '');
      const url = `https://wa.me/${telLimpo ? telLimpo : ''}?text=${encodeURIComponent(msg)}`;
      window.open(url, '_blank');
    }
  };

  const handleWhatsAppCarneCompleto = async () => {
    const nomeCliente = dadosCliente.nome || 'Prezado(a)';
    // Nome do evento: prioriza a inscrição vinculada, depois o nome do cedente
    const nomeEvento = inscricaoSelecionada?.agenda_eventos?.titulo || dadosCedente.nome || 'Carnê';
    const totalParcelas = parcelas.length;

    // Monta a mensagem no formato padrão solicitado
    const buildMsg = (comNota) => {
      let msg = `Olá *${nomeCliente}*!\n`;
      msg += `Segue o resumo do seu carnê da *${nomeEvento}*:\n\n`;
      msg += `• *Total de Parcelas:* ${totalParcelas}\n`;
      msg += `• *Valor Total:* R$ ${formatCurrency(valorTotal)}\n`;
      msg += `• *Valor da Parcela:* R$ ${formatCurrency(dadosVenda.valorParcela)}\n`;
      msg += `• *Vencimento Inicial:* ${formatDate(dadosVenda.vencimentoPrimeiraParcela)}\n`;
      if (comNota) {
        msg += `\n_Nota: O PDF contendo todas as parcelas consolidadas segue em anexo nesta mensagem._`;
      }
      return msg;
    };

    const telLimpo = (dadosCliente.telefone || '').replace(/\D/g, '');

    // Caso haja inscrições vinculadas com QR, gera PDF dos cartões digitais
    const elegiveis = parcelas.filter((p) => p.codigo);
    if (elegiveis.length) {
      const nomeArquivo = `carne_${(nomeEvento).replace(/\s+/g, '_').toLowerCase()}_${(dadosCliente.nome || 'participante').replace(/\s+/g, '_').toLowerCase()}.pdf`;
      const listaCartoes = elegiveis.map(montarDadosCartaoParcela);

      // Tenta compartilhar nativamente (mobile) — já inclui o PDF junto com a mensagem
      const compartilhado = await compartilharCartoesPDF(listaCartoes, nomeArquivo);
      if (compartilhado) return;

      // Fallback desktop: baixa o PDF e abre o WhatsApp com a mensagem + nota sobre o anexo
      await baixarCartoesPDF(listaCartoes, nomeArquivo);
      window.alert(
        'O PDF com todos os cartões digitais foi baixado.\n\nA conversa do WhatsApp será aberta em seguida. Por favor, anexe o arquivo PDF baixado antes de enviar.'
      );
      const url = `https://wa.me/${telLimpo ? telLimpo : ''}?text=${encodeURIComponent(buildMsg(true))}`;
      window.open(url, '_blank');
    } else {
      // Sem QR codes: envia apenas a mensagem de resumo (sem PDF)
      const url = `https://wa.me/${telLimpo ? telLimpo : ''}?text=${encodeURIComponent(buildMsg(false))}`;
      window.open(url, '_blank');
    }
  };

  const handleLimparGeral = () => {
    limparMembroSelecionado();
    removerVinculoInscricao();
    setDadosVenda(prev => ({
      numeroVenda: (Number(prev.numeroVenda) || 0) + 1,
      titulo: 1,
      valorParcela: 70,
      dataEmissao: new Date().toISOString().slice(0, 10),
      vencimentoPrimeiraParcela: '',
      quantidadeParcelas: 4,
      descontos: 0,
      acrescimos: 0,
      instrucoes: prev.instrucoes,
    }));
    setErro('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans pb-12">
      <div className="carne-print-page w-full pt-0 pb-3 sm:pb-6 space-y-6 print:p-0 print:max-w-none">
        {/* Cabeçalho */}
        <div className="print:hidden">
          <PageHeader
            titulo="Gerador de Carnê"
            onNavigate={onVoltar}
          >
            {onVoltar && (
              <button
                type="button"
                onClick={onVoltar}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 hover:border-slate-300 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <ArrowLeft size={14} />
                Voltar à Gestão do Evento
              </button>
            )}
          </PageHeader>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start print:block">
          {/* Coluna Esquerda: Formulários */}
          <div className="lg:col-span-5 space-y-6 print:hidden">

            {/* Passo 1: Identificação (Membro / Evento) */}
            <div className="bg-white border border-slate-100 rounded-[28px] p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                  <User size={18} />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-800 uppercase tracking-wider">Passo 1: Identificação</h3>
                  <p className="text-[10px] text-slate-400 font-medium">Associe o sacado e vincule a um evento</p>
                </div>
              </div>

              {/* Membro Selecionado ou Campo de Busca */}
              {membroSelecionado ? (
                <div className="flex items-center justify-between bg-blue-50/60 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/50 rounded-2xl px-4 py-3">
                  <div className="text-xs min-w-0">
                    <span className="text-[9px] font-black uppercase text-blue-600 dark:text-blue-400 tracking-wider">Cliente / Sacado</span>
                    <p className="font-extrabold text-slate-800 dark:text-slate-100 text-sm mt-0.5 truncate">{membroSelecionado.nome}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">{mascaraCPF(membroSelecionado.cpf || '') || 'CPF não informado'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={limparMembroSelecionado}
                    className="p-1.5 bg-white dark:bg-[#131d31] border border-slate-200 dark:border-[#2b3954] hover:border-red-300 dark:hover:border-rose-500/60 hover:text-red-600 dark:hover:text-rose-400 text-slate-500 dark:text-slate-300 rounded-lg transition cursor-pointer shrink-0"
                    title="Trocar membro"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">Buscar Membro</label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Buscar membro pelo nome..."
                      className="w-full bg-slate-50 dark:bg-[#0b1329] border-2 border-slate-100 dark:border-[#24334f] focus:border-blue-600/30 dark:focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none transition font-medium"
                      value={buscaMembro}
                      onChange={(e) => setBuscaMembro(e.target.value)}
                    />
                    {resultadosBusca.length > 0 && (
                      <ul className="absolute z-20 left-0 right-0 mt-1 bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-50 dark:divide-[#24334f]">
                        {resultadosBusca.map((p) => (
                          <li key={p.id}>
                            <button
                              type="button"
                              onClick={() => selecionarMembro(p)}
                              className="w-full text-left px-3 py-2.5 text-xs hover:bg-blue-50/50 dark:hover:bg-[#1c2b4a] flex justify-between items-center transition cursor-pointer"
                            >
                              <span className="font-bold text-slate-700 dark:text-slate-100">{p.nome}</span>
                              <span className="text-[10px] text-slate-400 font-semibold">{mascaraCPF(p.cpf || '') || ''}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1 font-medium">
                    Ou digite as informações do cliente manualmente abaixo.
                  </p>
                </div>
              )}

              {carregandoMembro && <p className="text-[10px] text-slate-400 italic">Carregando dados do membro...</p>}

              {/* Vínculo de Evento (QR Code) */}
              {inscricaoSelecionada ? (
                <div className="flex items-center justify-between bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50 rounded-2xl px-4 py-3">
                  <div className="text-xs min-w-0">
                    <span className="text-[9px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider">Inscrição Vinculada (QR Code)</span>
                    <p className="font-extrabold text-slate-800 dark:text-slate-100 text-sm mt-0.5 truncate">
                      {inscricaoSelecionada.dados_inscricao?.nome ||
                        inscricaoSelecionada.dados_inscricao?.['Nome Completo'] ||
                        'Inscrição'}
                    </p>
                    <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold mt-0.5 truncate">
                      Evento: {inscricaoSelecionada.agenda_eventos?.titulo || '—'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={removerVinculoInscricao}
                    className="p-1.5 bg-white dark:bg-[#131d31] border border-slate-200 dark:border-[#2b3954] hover:border-red-300 dark:hover:border-rose-500/60 hover:text-red-600 dark:hover:text-rose-400 text-slate-500 dark:text-slate-300 rounded-lg transition cursor-pointer shrink-0"
                    title="Remover vínculo"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">QR Code / Evento (Opcional)</label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Vincular inscrição de evento..."
                      className="w-full bg-slate-50 dark:bg-[#0b1329] border-2 border-slate-100 dark:border-[#24334f] focus:border-blue-600/30 dark:focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none transition font-medium"
                      value={buscaInscricao}
                      onChange={(e) => setBuscaInscricao(e.target.value)}
                    />
                    {resultadosInscricao.length > 0 && (
                      <ul className="absolute z-20 left-0 right-0 mt-1 bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-50 dark:divide-[#24334f]">
                        {resultadosInscricao.map((insc) => (
                          <li key={insc.id}>
                            <button
                              type="button"
                              onClick={() => selecionarInscricao(insc)}
                              className="w-full text-left px-3 py-2.5 text-xs hover:bg-blue-50/50 dark:hover:bg-[#1c2b4a] flex justify-between items-center transition cursor-pointer"
                            >
                              <span className="font-bold text-slate-700 dark:text-slate-100">
                                {insc.dados_inscricao?.nome || insc.dados_inscricao?.['Nome Completo'] || 'Sem nome'}
                              </span>
                              <span className="text-[10px] text-slate-400 font-semibold">{insc.agenda_eventos?.titulo}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Passo 2: Faturamento & Dados Cliente */}
            <form onSubmit={handleGerar} className="space-y-6">
              <div className="bg-white border border-slate-100 rounded-[28px] p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <div className="p-2 bg-amber-50 text-amber-600 rounded-xl">
                    <DollarSign size={18} />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-sm text-slate-800 uppercase tracking-wider">Passo 2: Dados do Carnê</h3>
                    <p className="text-[10px] text-slate-400 font-medium">Preencha os valores e dados do sacado</p>
                  </div>
                </div>

                {/* Dados Pessoais do Cliente */}
                <div className="space-y-3">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Informações do Cliente</h4>

                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Nome do Cliente</label>
                    <input
                      type="text"
                      className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                      value={dadosCliente.nome}
                      onChange={(e) => setDadosCliente((d) => ({ ...d, nome: e.target.value }))}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">WhatsApp / Telefone</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCliente.telefone}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, telefone: mascaraTelefone(e.target.value) }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">CPF / CNPJ</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCliente.cpfCnpj}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, cpfCnpj: mascaraCPF(e.target.value) }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Endereço</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCliente.endereco}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, endereco: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Bairro</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCliente.bairro}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, bairro: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-5">
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Cidade</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCliente.cidade}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, cidade: e.target.value }))}
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">UF</label>
                      <input
                        type="text"
                        maxLength={2}
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium uppercase text-center"
                        value={dadosCliente.estado}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, estado: e.target.value.toUpperCase() }))}
                      />
                    </div>
                    <div className="col-span-4">
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">CEP</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCliente.cep}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, cep: mascaraCEP(e.target.value) }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Nº Rua</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCliente.numeroRua}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, numeroRua: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Complemento</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCliente.complemento}
                        onChange={(e) => setDadosCliente((d) => ({ ...d, complemento: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                <hr className="border-slate-100 my-4" />

                {/* Dados Financeiros */}
                <div className="space-y-3">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Informações de Cobrança</h4>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Nº Venda / Pedido</label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosVenda.numeroVenda}
                        onChange={(e) => setDadosVenda((d) => ({ ...d, numeroVenda: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Título</label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosVenda.titulo}
                        onChange={(e) => setDadosVenda((d) => ({ ...d, titulo: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Valor da Parcela (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                      value={dadosVenda.valorParcela}
                      onChange={(e) => setDadosVenda((d) => ({ ...d, valorParcela: e.target.value }))}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">(-) Descontos (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosVenda.descontos}
                        onChange={(e) => setDadosVenda((d) => ({ ...d, descontos: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">(+) Acréscimos (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosVenda.acrescimos}
                        onChange={(e) => setDadosVenda((d) => ({ ...d, acrescimos: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Data de Emissão</label>
                      <input
                        type="date"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosVenda.dataEmissao}
                        onChange={(e) => setDadosVenda((d) => ({ ...d, dataEmissao: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Venc. 1ª Parcela</label>
                      <input
                        type="date"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosVenda.vencimentoPrimeiraParcela}
                        onChange={(e) => setDadosVenda((d) => ({ ...d, vencimentoPrimeiraParcela: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">
                        Quantidade de Parcelas
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosVenda.quantidadeParcelas}
                        onChange={(e) => setDadosVenda((d) => ({ ...d, quantidadeParcelas: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Instruções</label>
                    <textarea
                      rows={2}
                      className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                      value={dadosVenda.instrucoes}
                      onChange={(e) => setDadosVenda((d) => ({ ...d, instrucoes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>

              {/* Passo 3: Cedente — multi-perfil, completamente independente da Igreja */}
              <div className="bg-white border border-slate-100 rounded-[28px] p-6 shadow-sm space-y-4">
                {/* Cabeçalho fixo */}
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <div className="p-2 bg-violet-50 text-violet-600 rounded-xl">
                    <Building size={18} />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-sm text-slate-800 uppercase tracking-wider">Passo 3: Cedente / Evento</h3>
                    <p className="text-[10px] text-slate-400 font-medium">Escolha um perfil ou crie um novo — independente das Configurações da Igreja</p>
                  </div>
                </div>

                {/* Select de perfis */}
                <div className="space-y-2">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">Perfil do Cedente</label>
                  <div className="flex gap-2">
                    <select
                      className="flex-1 bg-slate-50 border-2 border-slate-100 focus:border-violet-400/50 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none transition cursor-pointer"
                      value={modoNovoPerfil ? '__novo__' : (perfilSelecionadoId || '')}
                      onChange={(e) => handleSelecionarPerfil(e.target.value)}
                    >
                      {perfisCedente.length === 0 && !modoNovoPerfil && (
                        <option value="">Nenhum perfil criado</option>
                      )}
                      {perfisCedente.map(p => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                      <option value="__novo__">➕ Criar novo perfil...</option>
                    </select>
                    {/* Botão editar/recolher o perfil ativo */}
                    {!modoNovoPerfil && perfilSelecionadoId && (
                      <button
                        type="button"
                        onClick={() => setShowCedenteEditor(v => !v)}
                        className="px-3 py-2 bg-slate-50 border-2 border-slate-100 hover:border-violet-300 text-slate-500 hover:text-violet-600 rounded-xl text-[10px] font-black uppercase tracking-wider transition cursor-pointer whitespace-nowrap"
                        title={showCedenteEditor ? 'Fechar editor' : 'Editar perfil'}
                      >
                        {showCedenteEditor ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    )}
                    {/* Botão excluir perfil */}
                    {!modoNovoPerfil && perfilSelecionadoId && (
                      <button
                        type="button"
                        onClick={() => handleExcluirPerfil(perfilSelecionadoId)}
                        className="px-3 py-2 bg-red-50 dark:bg-rose-950/40 border-2 border-red-100 dark:border-rose-800/60 hover:border-red-300 dark:hover:border-rose-600 text-red-400 dark:text-rose-400 hover:text-red-600 dark:hover:text-rose-300 rounded-xl transition cursor-pointer"
                        title="Excluir perfil"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>

                  {/* Preview rápido do perfil ativo (quando editor fechado) */}
                  {!showCedenteEditor && !modoNovoPerfil && perfilSelecionadoId && dadosCedente.nome && (
                    <div className="bg-violet-50/60 dark:bg-violet-950/40 border border-violet-100 dark:border-violet-800/50 rounded-2xl px-4 py-2.5 text-[10px] text-violet-800 dark:text-violet-200 font-semibold leading-relaxed">
                      <p className="font-black text-xs text-violet-900 dark:text-violet-100">{dadosCedente.nome}</p>
                      {dadosCedente.localPagamento && <p className="text-violet-600 dark:text-violet-300 mt-0.5">{dadosCedente.localPagamento}</p>}
                      {(dadosCedente.telefoneCelular || dadosCedente.email) && (
                        <p className="text-violet-500 dark:text-violet-400 mt-0.5">
                          {dadosCedente.telefoneCelular}{dadosCedente.telefoneCelular && dadosCedente.email ? ' · ' : ''}{dadosCedente.email}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Editor de perfil (novo ou edição do existente) */}
                {(showCedenteEditor || modoNovoPerfil) && (
                  <div className="space-y-4 pt-1 border-t border-slate-100 dark:border-[#24334f] animate-in fade-in slide-in-from-top-1 duration-200">

                    {/* Nome do perfil (só ao criar novo) */}
                    {modoNovoPerfil && (
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Nome do Perfil</label>
                        <input
                          type="text"
                          placeholder="Ex: Congresso MIB 2026, Retiro 2025..."
                          className="w-full bg-violet-50 dark:bg-violet-950/40 border-2 border-violet-200 dark:border-violet-800/60 focus:border-violet-400 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-bold text-slate-700 dark:text-slate-100"
                          value={nomeNovoPerfil}
                          onChange={(e) => setNomeNovoPerfil(e.target.value)}
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Nome do Cedente / Evento</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCedente.nome}
                        onChange={(e) => setDadosCedente((d) => ({ ...d, nome: e.target.value }))}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Telefone Celular</label>
                        <input
                          type="text"
                          className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                          value={dadosCedente.telefoneCelular}
                          onChange={(e) => setDadosCedente((d) => ({ ...d, telefoneCelular: mascaraTelefone(e.target.value) }))}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">E-mail</label>
                        <input
                          type="email"
                          className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                          value={dadosCedente.email}
                          onChange={(e) => setDadosCedente((d) => ({ ...d, email: e.target.value }))}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Endereço</label>
                        <input
                          type="text"
                          className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                          value={dadosCedente.endereco}
                          onChange={(e) => setDadosCedente((d) => ({ ...d, endereco: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Bairro</label>
                        <input
                          type="text"
                          className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                          value={dadosCedente.bairro}
                          onChange={(e) => setDadosCedente((d) => ({ ...d, bairro: e.target.value }))}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-3">
                      <div className="col-span-5">
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Cidade</label>
                        <input
                          type="text"
                          className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                          value={dadosCedente.cidade}
                          onChange={(e) => setDadosCedente((d) => ({ ...d, cidade: e.target.value }))}
                        />
                      </div>
                      <div className="col-span-3">
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">UF</label>
                        <input
                          type="text"
                          maxLength={2}
                          className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium uppercase text-center"
                          value={dadosCedente.estado}
                          onChange={(e) => setDadosCedente((d) => ({ ...d, estado: e.target.value.toUpperCase() }))}
                        />
                      </div>
                      <div className="col-span-4">
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">CEP</label>
                        <input
                          type="text"
                          className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                          value={dadosCedente.cep}
                          onChange={(e) => setDadosCedente((d) => ({ ...d, cep: mascaraCEP(e.target.value) }))}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Local de Pagamento</label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCedente.localPagamento}
                        onChange={(e) => setDadosCedente((d) => ({ ...d, localPagamento: e.target.value }))}
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Chave Pix (Opcional - Ativa o QR Code Pix)</label>
                      <input
                        type="text"
                        placeholder="Ex: CPF, CNPJ, Celular, E-mail ou Chave Aleatória"
                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-600/30 rounded-xl px-3 py-2 text-xs focus:outline-none transition font-medium"
                        value={dadosCedente.chavePix || ''}
                        onChange={(e) => setDadosCedente((d) => ({ ...d, chavePix: e.target.value }))}
                      />
                    </div>

                    {/* Ações do editor */}
                    <div className="flex gap-2 pt-1">
                      {modoNovoPerfil ? (
                        <>
                          <button
                            type="button"
                            onClick={handleSalvarPerfil}
                            className="flex-1 py-2.5 bg-gradient-to-r from-violet-500 to-purple-600 hover:from-violet-600 hover:to-purple-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <Save size={13} />
                            Salvar Novo Perfil
                          </button>
                          <button
                            type="button"
                            onClick={() => { setModoNovoPerfil(false); setShowCedenteEditor(false); if (perfilSelecionadoId) aplicarPerfil(perfilSelecionadoId, perfisCedente); }}
                            className="px-4 py-2.5 bg-slate-100 dark:bg-[#1c2b4a] hover:bg-slate-200 dark:hover:bg-[#24334f] text-slate-600 dark:text-slate-200 rounded-xl text-[10px] font-black uppercase tracking-wider transition cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={handleAtualizarPerfil}
                          className="flex-1 py-2.5 bg-gradient-to-r from-violet-500 to-purple-600 hover:from-violet-600 hover:to-purple-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                        >
                          <Save size={13} />
                          Salvar Alterações no Perfil
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {erro && (
                <div className="bg-red-50 dark:bg-rose-950/50 border border-red-100 dark:border-rose-800/60 text-red-600 dark:text-rose-300 text-xs rounded-2xl px-4 py-3 flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span className="font-semibold">{erro}</span>
                </div>
              )}

              {/* Bloco de Botões de Ações */}
              <div className="flex flex-col gap-2">
                {parcelas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => document.getElementById('preview-carne-secao')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    className="lg:hidden w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md hover:shadow-lg transition-all duration-200 cursor-pointer flex items-center justify-center gap-2"
                  >
                    Ver Carnê Gerado ↓
                  </button>
                )}

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={handleLimparGeral}
                    className="py-2.5 bg-slate-100 dark:bg-[#1c2b4a] hover:bg-slate-200 dark:hover:bg-[#24334f] text-slate-700 dark:text-slate-200 rounded-xl text-[10px] font-black uppercase tracking-wider shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Trash2 size={14} />
                    Limpar Formulário
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handlePrint}
                  className="w-full py-2.5 bg-gradient-to-r from-slate-700 to-slate-800 hover:from-slate-800 hover:to-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Printer size={15} />
                  Imprimir / Exportar PDF
                </button>
              </div>
            </form>
          </div>

          {/* Coluna Direita: Preview / Resumo */}
          <div className="lg:col-span-7 space-y-6 print:w-full print:p-0 print:m-0">
            {parcelas.length === 0 ? (
              /* Empty State Premium */
              <div className="bg-white border border-slate-100 rounded-[28px] p-12 shadow-sm text-center flex flex-col items-center justify-center min-h-[400px] print:hidden">
                <div className="w-16 h-16 bg-slate-50 text-slate-300 rounded-2xl flex items-center justify-center mb-4">
                  <FileText size={32} />
                </div>
                <h3 className="font-extrabold text-slate-800 text-base">Pré-visualização do Carnê</h3>
                <p className="text-xs text-slate-400 mt-2 max-w-xs leading-relaxed font-medium">
                  Preencha a data de vencimento e os valores para visualizar automaticamente os cupons e opções de compartilhamento digital.
                </p>
              </div>
            ) : (
              /* Seção Ativa */
              <div id="preview-carne-secao" className="space-y-6">
                {/* Resumo Card */}
                <div className="relative overflow-hidden bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-950 text-white border border-indigo-900/40 rounded-[28px] p-6 shadow-md print:hidden">
                  <div className="absolute top-0 right-0 w-32 h-32 rounded-full bg-indigo-500/10 blur-3xl -translate-y-12 translate-x-12 pointer-events-none" />
                  <span className="text-[9px] font-black uppercase tracking-[0.25em] bg-indigo-500/20 text-indigo-300 px-3 py-1 rounded-full border border-indigo-400/10 inline-block mb-3">
                    Resumo do Carnê
                  </span>

                  <div className="grid grid-cols-2 gap-4 mt-2">
                    <div>
                      <p className="text-[10px] text-indigo-200/60 uppercase font-black tracking-wider">Total do Faturamento</p>
                      <h4 className="text-2xl font-extrabold text-white">R$ {formatCurrency(valorTotal)}</h4>
                    </div>
                    <div>
                      <p className="text-[10px] text-indigo-200/60 uppercase font-black tracking-wider">Valor da Parcela</p>
                      <h4 className="text-xl font-extrabold text-indigo-100">R$ {formatCurrency(dadosVenda.valorParcela)}</h4>
                    </div>
                  </div>

                  <div className="border-t border-indigo-900/60 my-4 pt-3 flex flex-wrap justify-between gap-2 text-xs font-semibold text-indigo-200/80">
                    <p>🔢 Parcela(s): <span className="font-extrabold text-white">{parcelas.length}</span></p>
                    <p>📅 Vencimento Inicial: <span className="font-extrabold text-white">{formatDate(dadosVenda.vencimentoPrimeiraParcela)}</span></p>
                  </div>
                </div>

                {/* Cartões Digitais */}
                <div className="bg-white border border-slate-100 rounded-[28px] p-6 shadow-sm space-y-4 print:hidden">
                  <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                        <QrCode size={18} />
                      </div>
                      <div>
                        <h3 className="font-extrabold text-sm text-slate-800 uppercase tracking-wider">Cartões Digitais</h3>
                        <p className="text-[10px] text-slate-400 font-medium">
                          {inscricaoId
                            ? 'Envie as parcelas por WhatsApp com códigos QR integrados'
                            : 'Associe uma inscrição de evento para gerar os QR Codes'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleWhatsAppCarneCompleto}
                        className="px-3 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer shadow-sm shadow-emerald-600/25 dark:shadow-emerald-950/60"
                      >
                        <Share2 size={13} />
                        Enviar WhatsApp
                      </button>
                      {inscricaoId && (
                        <button
                          type="button"
                          onClick={handleBaixarTodosCartoesPDF}
                          className="px-3 py-2 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <Download size={13} />
                          Baixar Todos
                        </button>
                      )}
                    </div>
                  </div>

                  {inscricaoId ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {parcelas.map((parcela) => (
                        <div key={parcela.numero} className="border border-slate-100 dark:border-[#24334f] bg-slate-50/50 dark:bg-[#0f172a]/70 rounded-2xl p-3 flex flex-col items-center justify-between text-center gap-3">
                          <div>
                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Parcela</span>
                            <p className="text-sm font-black text-slate-800 dark:text-slate-100 mt-0.5">{parcela.parcelaLabel}</p>
                            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-1">R$ {formatCurrency(parcela.valorPago)}</p>
                          </div>

                          <div className="flex flex-col gap-1.5 w-full">
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => handleBaixarCartaoPNG(parcela)}
                                className="flex-1 py-1.5 bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 text-slate-600 dark:text-slate-200 rounded-lg text-[9px] font-extrabold uppercase transition cursor-pointer"
                              >
                                PNG
                              </button>
                              <button
                                type="button"
                                onClick={() => handleBaixarCartaoPDF(parcela)}
                                className="flex-1 py-1.5 bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 text-slate-600 dark:text-slate-200 rounded-lg text-[9px] font-extrabold uppercase transition cursor-pointer"
                              >
                                PDF
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleWhatsAppParcela(parcela)}
                              className="w-full py-1.5 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-transparent dark:border-emerald-800/50 rounded-lg text-[9px] font-extrabold uppercase transition flex items-center justify-center gap-1.5 cursor-pointer"
                              title="Enviar por WhatsApp"
                            >
                              <Share2 size={11} />
                              WhatsApp
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-slate-50 dark:bg-[#0f172a]/70 border border-slate-100 dark:border-[#24334f] rounded-2xl p-4 text-center">
                      <p className="text-xs text-slate-500 dark:text-slate-300 font-medium leading-relaxed">
                        Para habilitar a geração de cartões digitais de parcelas e códigos QR para baixa automática, vincule o carnê a uma <strong>Inscrição de Evento</strong> no Passo 1.
                      </p>
                    </div>
                  )}
                </div>

                {/* Pré-visualização Real das Lâminas do Carnê */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 px-1 print:hidden">
                    <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
                      <FileText size={16} />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-sm text-slate-800 uppercase tracking-wider">Lâminas do Carnê</h3>
                      <p className="text-[10px] text-slate-400 font-medium font-semibold">Visualização fiel dos cupons de pagamento</p>
                    </div>
                  </div>

                  <div className="space-y-4 lg:max-h-[900px] lg:overflow-y-auto print:max-h-none print:overflow-visible pr-1">
                    {parcelas.map((parcela, idx) => (
                      <div
                        key={parcela.numero}
                        className={`bg-white p-3 rounded-2xl shadow-sm border border-slate-100 hover:border-slate-200 transition print:p-0 print:border-none print:shadow-none print:rounded-none print:break-inside-avoid print:mb-4 ${(idx + 1) % 3 === 0 && idx !== parcelas.length - 1 ? 'print:break-after-page' : ''
                          }`}
                      >
                        <CupomCarne
                          dadosCedente={dadosCedente}
                          dadosCliente={dadosCliente}
                          dadosVenda={dadosVenda}
                          parcela={parcela}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
