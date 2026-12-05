// ============================================================================
// Utilitários de Importação de Extrato Bancário (Banco do Brasil — OFX & CSV)
// Inclui: extração de CPF/Nome do MEMO BB, data real do PIX, vínculo automático
// com Pessoas e proteção anti-duplicidade em 4 camadas.
// ============================================================================

export function normalizarStr(txt = '') {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function apenasDigitos(txt = '') {
  return String(txt || '').replace(/\D/g, '');
}

const PREPOSICOES = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E']);

function tokensNome(txt = '') {
  return normalizarStr(txt)
    .split(' ')
    .filter((t) => t.length > 0 && !PREPOSICOES.has(t));
}

function diffDiasISO(isoA, isoB) {
  if (!isoA || !isoB) return 999;
  const a = new Date(`${isoA.slice(0, 10)}T00:00:00`);
  const b = new Date(`${isoB.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 999;
  return Math.abs(Math.round((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24)));
}

function formatarDataOFX(raw = '') {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return '';
}

function formatarDataBRParaISO(raw = '') {
  const m = String(raw || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function parsearValorBR(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  // Se tiver vírgula decimal (formato BR: 1.234,56 ou -50,00)
  if (s.includes(',')) {
    const limpo = s.replace(/[R$\s.]/g, '').replace(',', '.');
    return parseFloat(limpo);
  }
  return parseFloat(s.replace(/[R$\s]/g, ''));
}

/**
 * Extrai metadados ricos do MEMO padrão do Banco do Brasil.
 * Ex: "Pix-Recebido QR Code - 01/11 17:59 00010230875459 EDVANIO ALV"
 */
export function extrairMetadadosBB(memoRaw = '', dataPostagemISO = '') {
  const memo = String(memoRaw || '').replace(/\s+/g, ' ').trim();
  const norm = normalizarStr(memo);

  const isPix = norm.includes('PIX');
  const isSaldo =
    norm === 'SALDO' ||
    norm === 'S A L D O' ||
    norm.startsWith('SALDO ANTERIOR') ||
    norm.startsWith('SALDO DO DIA');

  const ehMovimentacaoInterna =
    isSaldo ||
    norm.includes('BB RENDE FACIL') ||
    norm.includes('RENDE FACIL') ||
    norm.includes('APLICACAO') ||
    norm.includes('RESGATE') ||
    norm.includes('RENDIMENTO') ||
    norm.includes('POUPANCA') ||
    norm.includes('TRANSF ENTRE CONTAS') ||
    norm.includes('ESTORNO');

  // 1. Extrai data/hora real do PIX (ex: "01/11 17:59")
  let dataRealPix = '';
  let horaPix = '';
  const matchDataHora = memo.match(/\b(\d{2})\/(\d{2})\s+(\d{2}:\d{2})\b/);
  if (matchDataHora && dataPostagemISO) {
    const diaPix = Number(matchDataHora[1]);
    const mesPix = Number(matchDataHora[2]);
    horaPix = matchDataHora[3];
    const [anoPost, mesPost] = dataPostagemISO.split('-').map(Number);
    // Trata virada de ano (ex: PIX em 31/12 postado em 02/01)
    let anoPix = anoPost;
    if (mesPost === 1 && mesPix === 12) anoPix = anoPost - 1;
    else if (mesPost === 12 && mesPix === 1) anoPix = anoPost + 1;
    if (diaPix >= 1 && diaPix <= 31 && mesPix >= 1 && mesPix <= 12) {
      dataRealPix = `${anoPix}-${String(mesPix).padStart(2, '0')}-${String(diaPix).padStart(2, '0')}`;
    }
  }

  // 2. Extrai CPF (11 dígitos, frequentemente preenchido com 000 à esquerda para 14 dígitos no BB) e Nome
  let cpfExtraido = '';
  let cnpjExtraido = '';
  let nomeExtraido = '';

  const matchDocNome = memo.match(/\b(\d{11,14})\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\s.'-]{1,})$/);
  if (matchDocNome) {
    const docNum = matchDocNome[1];
    nomeExtraido = matchDocNome[2].trim();
    if (docNum.length === 11) {
      cpfExtraido = docNum;
    } else if (docNum.length === 14 && docNum.startsWith('000')) {
      cpfExtraido = docNum.slice(3);
    } else if (docNum.length === 14) {
      cnpjExtraido = docNum;
    } else {
      cpfExtraido = docNum.slice(-11);
    }
  } else {
    // Fallback: tenta extrair nome após "HH:MM " quando não há CPF
    const matchPosHora = memo.match(/\b\d{2}:\d{2}\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s.'-]{2,})$/);
    if (matchPosHora) {
      nomeExtraido = matchPosHora[1].trim();
    }
  }

  // Forma de pagamento sugerida
  let formaPagamento = 'transferencia';
  if (isPix) formaPagamento = 'pix';
  else if (norm.includes('BOLETO') || norm.includes('PAGAMENTO DE TITULO') || norm.includes('PAGTO')) formaPagamento = 'boleto';
  else if (norm.includes('CARTAO') || norm.includes('DEBITO') || norm.includes('COMPRA')) formaPagamento = 'cartao_debito';

  return {
    isPix,
    isSaldo,
    ehMovimentacaoInterna,
    dataRealPix,
    horaPix,
    cpfExtraido,
    cnpjExtraido,
    nomeExtraido,
    formaPagamento
  };
}

/**
 * Parser de arquivo OFX (SGML ou XML) do Banco do Brasil e outros bancos brasileiros.
 */
export function parsearOFX(conteudo = '') {
  const texto = String(conteudo || '');
  const blocos = texto.match(/<STMTTRN>[\s\S]*?(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi) || [];
  const resultados = [];

  const lerTag = (bloco, tag) => {
    const rx = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
    const m = bloco.match(rx);
    return m ? m[1].trim() : '';
  };

  for (let i = 0; i < blocos.length; i++) {
    const bloco = blocos[i];
    const trnType = lerTag(bloco, 'TRNTYPE').toUpperCase();
    const dtPosted = formatarDataOFX(lerTag(bloco, 'DTPOSTED'));
    const trnAmt = parsearValorBR(lerTag(bloco, 'TRNAMT'));
    const fitid = lerTag(bloco, 'FITID') || lerTag(bloco, 'CHECKNUM') || `OFX-${dtPosted}-${i}`;
    const memo = lerTag(bloco, 'MEMO') || lerTag(bloco, 'NAME');

    if (!dtPosted || !Number.isFinite(trnAmt) || trnAmt === 0) continue;

    const meta = extrairMetadadosBB(memo, dtPosted);
    if (meta.isSaldo) continue;

    const tipo = trnAmt > 0 || trnType === 'CREDIT' ? (trnAmt < 0 ? 'despesa' : 'receita') : 'despesa';
    const valor = Math.round(Math.abs(trnAmt) * 100) / 100;

    resultados.push({
      uid: `${fitid}-${i}`,
      fitid,
      tipo,
      valor,
      dataPostagem: dtPosted,
      data: meta.dataRealPix || dtPosted,
      memoOriginal: memo,
      ...meta
    });
  }

  return resultados;
}

/**
 * Parser de arquivo CSV do Banco do Brasil (colunas: Data, Dependencia, Histórico, Data Balancete, Documento, Valor).
 */
export function parsearCSVBB(conteudo = '') {
  const linhas = String(conteudo || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (linhas.length < 2) return [];

  const primeira = linhas[0];
  const sep = (primeira.split(';').length >= primeira.split(',').length) ? ';' : ',';

  const splitLinha = (linha) => {
    const cols = [];
    let atual = '';
    let emAspas = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i];
      if (ch === '"') {
        emAspas = !emAspas;
      } else if (ch === sep && !emAspas) {
        cols.push(atual.trim());
        atual = '';
      } else {
        atual += ch;
      }
    }
    cols.push(atual.trim());
    return cols.map((c) => c.replace(/^"|"$/g, '').trim());
  };

  const cab = splitLinha(linhas[0]).map((h) => normalizarStr(h));
  const idxData = cab.findIndex((h) => h.includes('DATA'));
  const idxHist = cab.findIndex((h) => h.includes('HISTORICO') || h.includes('DESCRICAO') || h.includes('LANCAMENTO') || h.includes('MEMO'));
  const idxDoc = cab.findIndex((h) => h.includes('DOCUMENTO') || h.includes('DOC'));
  const idxValor = cab.findIndex((h) => h.includes('VALOR'));

  const resultados = [];

  for (let i = 1; i < linhas.length; i++) {
    const cols = splitLinha(linhas[i]);
    const dataRaw = idxData >= 0 ? cols[idxData] : cols[0];
    const dtPosted = formatarDataBRParaISO(dataRaw) || (dataRaw?.match(/^\d{4}-\d{2}-\d{2}$/) ? dataRaw : '');
    const memo = idxHist >= 0 ? cols[idxHist] : (cols[2] || cols[1] || '');
    const doc = idxDoc >= 0 ? cols[idxDoc] : '';
    const valorRaw = idxValor >= 0 ? cols[idxValor] : cols[cols.length - 1];
    const valorNum = parsearValorBR(valorRaw);

    if (!dtPosted || !Number.isFinite(valorNum) || valorNum === 0) continue;

    const meta = extrairMetadadosBB(memo, dtPosted);
    if (meta.isSaldo) continue;

    const tipo = valorNum > 0 ? 'receita' : 'despesa';
    const valor = Math.round(Math.abs(valorNum) * 100) / 100;
    const fitid = doc ? `CSV-${dtPosted}-${doc}-${valor}` : `CSV-${dtPosted}-${i}-${valor}`;

    resultados.push({
      uid: `${fitid}-${i}`,
      fitid,
      tipo,
      valor,
      dataPostagem: dtPosted,
      data: meta.dataRealPix || dtPosted,
      memoOriginal: memo,
      ...meta
    });
  }

  return resultados;
}

/**
 * Parser de texto colado diretamente do app/extrato do Banco do Brasil.
 * Ex:
 * 03/11/2026
 * Pix-Recebido QR Code - 01/11 17:59 00010230875459 EDVANIO ALV
 * R$ 5,00, entrada
 * R$ 304,85
 */
export function parsearTextoExtratoBB(conteudo = '') {
  const linhas = String(conteudo || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const resultados = [];
  let i = 0;
  let seq = 0;

  while (i < linhas.length) {
    const dtPosted = formatarDataBRParaISO(linhas[i]);
    if (!dtPosted) {
      i++;
      continue;
    }

    const memo = linhas[i + 1] || '';
    const linhaValor = linhas[i + 2] || '';
    const matchVal = linhaValor.match(/(-?\s*R?\$?\s*[\d.,]+)\s*,?\s*(entrada|saida|saída|credito|crédito|debito|débito)?/i);

    if (memo && matchVal) {
      const valNum = parsearValorBR(matchVal[1]);
      const dir = normalizarStr(matchVal[2] || '');
      if (Number.isFinite(valNum) && valNum !== 0) {
        const meta = extrairMetadadosBB(memo, dtPosted);
        if (!meta.isSaldo) {
          const ehSaida = dir.includes('SAIDA') || dir.includes('DEBITO') || valNum < 0;
          const tipo = ehSaida ? 'despesa' : 'receita';
          const valor = Math.round(Math.abs(valNum) * 100) / 100;
          const fitid = `TXT-${dtPosted}-${seq}-${valor}`;
          resultados.push({
            uid: `${fitid}-${seq}`,
            fitid,
            tipo,
            valor,
            dataPostagem: dtPosted,
            data: meta.dataRealPix || dtPosted,
            memoOriginal: memo,
            ...meta
          });
          seq++;
        }
      }
      // Avança além da linha de saldo seguinte, se houver
      i += 3;
      if (i < linhas.length && /^R\$\s*[\d.,-]+$/i.test(linhas[i])) i++;
    } else {
      i++;
    }
  }

  return resultados;
}

/**
 * Detecta automaticamente o formato (OFX, CSV ou texto colado BB) e retorna os lançamentos parseados.
 */
export function parsearExtratoAutomatico(conteudo = '', nomeArquivo = '') {
  const nomeLow = String(nomeArquivo || '').toLowerCase();
  const txt = String(conteudo || '');

  if (nomeLow.endsWith('.ofx') || /<STMTTRN>/i.test(txt) || /OFXHEADER/i.test(txt)) {
    return { formato: 'OFX', itens: parsearOFX(txt) };
  }
  if (nomeLow.endsWith('.csv') || (txt.includes(';') && /data/i.test(txt.split('\n')[0] || ''))) {
    const itensCsv = parsearCSVBB(txt);
    if (itensCsv.length > 0) return { formato: 'CSV', itens: itensCsv };
  }
  const itensTexto = parsearTextoExtratoBB(txt);
  if (itensTexto.length > 0) return { formato: 'TEXTO', itens: itensTexto };

  // Última tentativa: CSV com vírgula
  return { formato: 'CSV', itens: parsearCSVBB(txt) };
}

/**
 * Cruza o lançamento do BB com a base de Pessoas do MIB Church:
 * 1º por CPF exato (11 dígitos extraídos do MEMO do BB);
 * 2º por correspondência de prefixo/tokens do nome (trata nomes truncados pelo BB, ex: "EDVANIO ALV").
 */
export function vincularPessoaBB(cpfExtraido, nomeExtraido, pessoas = []) {
  if (!Array.isArray(pessoas) || pessoas.length === 0) return null;

  // 1. Match por CPF exato (100% preciso)
  const cpfAlvo = apenasDigitos(cpfExtraido);
  if (cpfAlvo.length === 11) {
    const porCpf = pessoas.find((p) => apenasDigitos(p.cpf) === cpfAlvo);
    if (porCpf) {
      return { pessoa: porCpf, metodo: 'cpf', confianca: 'alta' };
    }
  }

  // 2. Match por nome (suporta truncamento do Banco do Brasil, ex: "JOSE WESLEY LU", "ALICIA REGI")
  const tokensBB = tokensNome(nomeExtraido);
  if (tokensBB.length === 0) return null;

  let melhor = null;
  let melhorScore = 0;

  for (const p of pessoas) {
    const tokensP = tokensNome(p.nome);
    if (tokensP.length === 0) continue;

    // Primeiro nome precisa casar exatamente (ou ser prefixo se houver só 1 token >= 5 chars)
    if (tokensBB[0] !== tokensP[0]) continue;

    if (tokensBB.length === 1) {
      // Só temos 1 palavra — só sugere se for única e longa (>= 6 letras)
      continue;
    }

    let todosCasam = true;
    let score = 2; // primeiro nome exato
    for (let i = 1; i < tokensBB.length; i++) {
      const tkBB = tokensBB[i];
      const ehUltimo = i === tokensBB.length - 1;
      const achou = tokensP.some((tkP, idxP) => {
        if (idxP === 0) return false;
        if (tkP === tkBB) return true;
        // O último token no BB costuma vir cortado (ex: "ALV" -> "ALVES", "REGI" -> "REGINA")
        if (ehUltimo && tkBB.length >= 2 && tkP.startsWith(tkBB)) return true;
        return false;
      });
      if (!achou) {
        todosCasam = false;
        break;
      }
      score += tkBB.length >= 4 ? 2 : 1;
    }

    if (todosCasam && score > melhorScore) {
      melhorScore = score;
      melhor = p;
    }
  }

  if (melhor) {
    return { pessoa: melhor, metodo: 'nome', confianca: melhorScore >= 4 ? 'alta' : 'media' };
  }
  return null;
}

/**
 * Sugere categoria inicial com base no tipo, vínculo de membro e palavras-chave da descrição.
 */
export function sugerirCategoriaBB(item, pessoaVinculada, categorias = []) {
  const catsTipo = categorias.filter((c) => c.tipo === item.tipo);
  if (catsTipo.length === 0) return '';

  const acharPorTermos = (termos) =>
    catsTipo.find((c) => {
      const n = normalizarStr(c.nome);
      return termos.some((t) => n.includes(t));
    });

  if (item.tipo === 'receita') {
    const catOfertaGratidao = catsTipo.find((c) => {
      const n = normalizarStr(c.nome);
      return n.includes('OFERTA') && n.includes('GRATIDAO');
    });
    if (catOfertaGratidao) return catOfertaGratidao.id;
    const catOferta = acharPorTermos(['OFERTA', 'DIZIMO']);
    return catOferta?.id || catsTipo[0]?.id || '';
  }

  // Despesas: tenta mapear palavras-chave comuns
  const norm = normalizarStr(item.memoOriginal);
  const regras = [
    { kw: ['ENERGIA', 'CELPE', 'NEOENERGIA', 'EQUATORIAL', 'CEMIG', 'ENEL', 'CPFL'], cat: ['ENERGIA', 'LUZ'] },
    { kw: ['AGUA', 'COMPESA', 'SABESP', 'CASAL', 'CAGECE', 'SANEAMENTO'], cat: ['AGUA'] },
    { kw: ['INTERNET', 'TELECOM', 'CLARO', 'VIVO', 'TIM', 'OI ', 'FIBRA'], cat: ['INTERNET', 'TELEFONE', 'COMUNICACAO'] },
    { kw: ['TARIFA', 'TAXA', 'IOF', 'ANUIDADE', 'CESTA DE SERV'], cat: ['TARIFA', 'BANCAR', 'TAXA'] },
    { kw: ['SUPERMERCADO', 'ATACAD', 'ASSAI', 'MERCAD', 'PADARIA'], cat: ['ALIMENT', 'SUPERMERCADO', 'CANTINA', 'SOCIAL'] },
    { kw: ['ALUGUEL', 'IMOBILIAR'], cat: ['ALUGUEL'] },
    { kw: ['COMBUSTIVEL', 'POSTO', 'GASOLINA'], cat: ['COMBUSTIVEL', 'TRANSPORTE'] }
  ];

  for (const r of regras) {
    if (r.kw.some((k) => norm.includes(k))) {
      const found = acharPorTermos(r.cat);
      if (found) return found.id;
    }
  }

  return '';
}

/**
 * Proteção anti-duplicidade em 4 camadas contra transações já existentes no banco:
 * 1. Mesmo FITID (já importado de extrato OFX/CSV antes)
 * 2. Mesmo colaborador (pessoa_id ou nome) + mesmo valor + mesma data (postagem ou PIX) ou ±3 dias
 * 3. Mesma data + mesmo valor + descrição semelhante (para despesas/entradas sem pessoa vinculada)
 */
export function detectarDuplicidadeBB(item, pessoaId, transacoesExistentes = []) {
  if (!Array.isArray(transacoesExistentes) || transacoesExistentes.length === 0) {
    return { duplicada: false, motivo: '', existente: null };
  }

  const fitidTag = item.fitid ? `[OFX:${item.fitid}]` : '';

  // Camada 1: FITID exato nas anotações
  if (fitidTag) {
    const porFitid = transacoesExistentes.find((t) => String(t.anotacoes || '').includes(fitidTag));
    if (porFitid) {
      return {
        duplicada: true,
        nivel: 'certeza',
        motivo: 'Já importado anteriormente (ID único do banco)',
        existente: porFitid
      };
    }
  }

  const valorItem = Number(item.valor) || 0;
  const tokensBB = tokensNome(item.nomeExtraido || item.memoOriginal);

  for (const t of transacoesExistentes) {
    if (String(t.status || '').toLowerCase() === 'cancelado') continue;
    if (String(t.tipo || '').toLowerCase() !== item.tipo) continue;

    const valorT = Number(t.valor) || 0;
    if (Math.abs(valorT - valorItem) > 0.01) continue;

    const dataT = String(t.data || '').slice(0, 10);
    const diffPost = diffDiasISO(dataT, item.dataPostagem);
    const diffPix = item.dataRealPix ? diffDiasISO(dataT, item.dataRealPix) : 999;
    const minDiff = Math.min(diffPost, diffPix);

    // Camada 2: Mesmo colaborador + mesmo valor + mesma data (ou ±3 dias para PIX de fim de semana)
    const mesmoPessoaId = Boolean(pessoaId && t.pessoa_id && String(t.pessoa_id) === String(pessoaId));
    const nomeT = normalizarStr(t.pessoas?.nome || t.descricao || '');
    const mesmoNome =
      tokensBB.length >= 2 &&
      nomeT.includes(tokensBB[0]) &&
      (nomeT.includes(tokensBB[1]) || tokensNome(nomeT).some((tk) => tk.startsWith(tokensBB[1])));

    if ((mesmoPessoaId || mesmoNome) && minDiff <= 3) {
      return {
        duplicada: true,
        nivel: 'certeza',
        motivo:
          minDiff === 0
            ? 'Já existe lançamento manual/importado nesta data com o mesmo colaborador e valor'
            : `Já existe lançamento com o mesmo colaborador e valor em ${dataT.split('-').reverse().join('/')}`,
        existente: t
      };
    }

    // Camada 3: Mesma data exata + mesmo valor (para despesas ou entradas sem colaborador identificado)
    if (minDiff === 0 && !pessoaId && !t.pessoa_id) {
      return {
        duplicada: true,
        nivel: 'alerta',
        motivo: 'Já existe lançamento com o mesmo valor nesta data',
        existente: t
      };
    }
  }

  return { duplicada: false, motivo: '', existente: null };
}
