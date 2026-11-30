import { supabase } from './supabaseClient';

/**
 * Mapeamento dos códigos de UF do IBGE
 */
const UF_IBGE = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL',
  '28': 'SE', '29': 'BA', '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP', '41': 'PR',
  '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF'
};

/**
 * Converte string numérica brasileira ou internacional (ex: "1.234,56" ou "209.06") em número
 */
function parseNumeroBR(str) {
  if (typeof str === 'number') return isNaN(str) ? 0 : str;
  if (!str) return 0;
  let limpo = String(str)
    .replace(/R\$/gi, '')
    .replace(/[^\d,.-]/g, '')
    .trim();
  if (!limpo) return 0;
  if (limpo.includes(',') && limpo.includes('.')) {
    if (limpo.lastIndexOf(',') > limpo.lastIndexOf('.')) {
      limpo = limpo.replace(/\./g, '').replace(',', '.');
    } else {
      limpo = limpo.replace(/,/g, '');
    }
  } else if (limpo.includes(',')) {
    limpo = limpo.replace(',', '.');
  }
  const num = parseFloat(limpo);
  return isNaN(num) ? 0 : num;
}

/**
 * Sugere uma palavra-chave de categoria com base na descrição de um produto
 */
export function sugerirCategoriaItem(descricao) {
  const txt = String(descricao || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (
    txt.includes('limp') ||
    txt.includes('deterg') ||
    txt.includes('det.po') ||
    txt.includes('det po') ||
    txt.includes('desinf') ||
    txt.includes('sabao') ||
    txt.includes('agua sanit') ||
    txt.includes('esponja') ||
    txt.includes('la de aco') ||
    txt.includes('saco lixo') ||
    txt.includes('alcool') ||
    txt.includes('pano') ||
    txt.includes('vassoura') ||
    txt.includes('rodo') ||
    txt.includes('amaciante') ||
    txt.includes('alvejante') ||
    txt.includes('papel higien')
  ) {
    return 'limpeza';
  }

  if (
    txt.includes('copo') ||
    txt.includes('cafe') ||
    txt.includes('acucar') ||
    txt.includes('suco') ||
    txt.includes('agua mineral') ||
    txt.includes('biscoito') ||
    txt.includes('guardanapo') ||
    txt.includes('papel toalha') ||
    txt.includes('pao') ||
    txt.includes('leite') ||
    txt.includes('refri') ||
    txt.includes('cha ')
  ) {
    return 'consumo';
  }

  if (
    txt.includes('lampada') ||
    txt.includes('tomada') ||
    txt.includes('fio ') ||
    txt.includes('cabo ') ||
    txt.includes('tinta') ||
    txt.includes('parafuso') ||
    txt.includes('pilha') ||
    txt.includes('bateria')
  ) {
    return 'manutencao';
  }

  return null;
}

/**
 * Extrai a chave de acesso de 44 dígitos a partir de uma URL de QR Code ou texto puro
 * (aceita espaços, pontos, hífens, quebras de linha e URL codificada com %7C)
 */
export function extrairChaveAcesso(textoOuUrl) {
  if (!textoOuUrl) return null;
  let texto = String(textoOuUrl).trim();

  try {
    texto = decodeURIComponent(texto);
  } catch {
    // mantém texto original se não for URI válida
  }

  // 1. Parâmetro de query p=, chNFe=, chave=
  const matchParam = texto.match(/[?&](?:p|chNFe|chave)=([0-9]{44})/i);
  if (matchParam && matchParam[1]) {
    return matchParam[1];
  }

  // 2. Sequência contígua de 44 dígitos
  const match44 = texto.match(/(\d{44})/);
  if (match44 && match44[1]) {
    return match44[1];
  }

  // 3. Chave colada com espaços, pontos ou hífens (ex: "2626 1175 3153 3302 ...")
  const somenteAlfanum = texto.replace(/[\s.\-\r\n]/g, '');
  const match44Limpo = somenteAlfanum.match(/(\d{44})/);
  if (match44Limpo && match44Limpo[1]) {
    return match44Limpo[1];
  }

  return null;
}

/**
 * Extrai dia e valor total de QR Codes NFC-e v2 emitidos em contingência
 * Formato: ...?p=CHAVE|2|1|DIA|VALOR|DIGVAL|CSCID|HASH
 */
export function extrairParametrosContingenciaQR(textoOuUrl) {
  if (!textoOuUrl) return { dia: null, valorTotal: 0, emContingencia: false };
  let texto = String(textoOuUrl).trim();
  try {
    texto = decodeURIComponent(texto);
  } catch {
    // ignore
  }

  const matchP = texto.match(/[?&]p=([^&\s]+)/i);
  if (!matchP || !matchP[1]) return { dia: null, valorTotal: 0, emContingencia: false };

  const partes = matchP[1].split('|');
  // QR Code v2 offline/contingência tem >= 6 campos: [chave, versao, tpAmb, dia, vNF, digVal, cIdToken, cHashQRCode]
  if (partes.length >= 6 && /^\d{44}$/.test(partes[0])) {
    const diaNum = parseInt(partes[3], 10);
    const dia = !isNaN(diaNum) && diaNum >= 1 && diaNum <= 31 ? String(diaNum).padStart(2, '0') : null;
    const rawValor = String(partes[4] || '').trim();
    // Alguns PDVs gravam vNF em centavos sem ponto decimal (ex: "20906" = R$ 209,06)
    const valorTotal = /^\d+$/.test(rawValor)
      ? Math.round((Number(rawValor) / 100) * 100) / 100
      : parseNumeroBR(rawValor);
    return { dia, valorTotal, emContingencia: true };
  }

  return { dia: null, valorTotal: 0, emContingencia: false };
}

/**
 * Formata CNPJ para exibição amigável (ex: 00.000.000/0000-00)
 */
export function formatarCNPJ(cnpj) {
  const c = String(cnpj || '').replace(/\D/g, '');
  if (c.length !== 14) return cnpj;
  return c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

/**
 * Extrai dados estruturados a partir da Chave de Acesso de 44 dígitos (e parâmetros de contingência, se houver)
 */
export function extrairDadosChaveAcesso(chaveOuUrl) {
  const chave = extrairChaveAcesso(chaveOuUrl);
  if (!chave || chave.length !== 44) return null;

  const contingencia = extrairParametrosContingenciaQR(chaveOuUrl);

  const codUf = chave.slice(0, 2);
  const uf = UF_IBGE[codUf] || 'PE';
  const ano = '20' + chave.slice(2, 4);
  const mes = chave.slice(4, 6);
  const cnpj = chave.slice(6, 20);
  const modelo = chave.slice(20, 22);
  const serie = parseInt(chave.slice(22, 25), 10);
  const numeroNota = parseInt(chave.slice(25, 34), 10);

  const tipoDocumento = modelo === '65' ? 'NFC-e' : modelo === '55' ? 'NF-e' : 'Nota Fiscal';
  const cnpjFmt = formatarCNPJ(cnpj);
  const diaFinal = contingencia.dia || '01';
  const dataEstimada = `${ano}-${mes}-${diaFinal}`;

  const textoAnotacoes = `🧾 CHAVE DE ACESSO IMPORTADA\n` +
    `Documento: ${tipoDocumento} nº ${numeroNota} (Série ${serie})\n` +
    `Emitente (CNPJ): ${cnpjFmt}\n` +
    `Estado (UF): ${uf}\n` +
    `Emissão: ${diaFinal}/${mes}/${ano}${contingencia.emContingencia ? ' (Contingência)' : ''}\n` +
    `Chave: ${chave}\n` +
    `Link SEFAZ: http://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=${chave}|2|1`;

  return {
    chaveAcesso: chave,
    data: dataEstimada,
    numeroNota: String(numeroNota),
    serie: String(serie),
    emContingencia: contingencia.emContingencia,
    fornecedor: {
      razaoSocial: `Fornecedor CNPJ ${cnpjFmt}`,
      nomeFantasia: '',
      cnpj,
      cidade: '',
      uf,
      nomeExibicao: `Fornecedor (${cnpjFmt})`
    },
    descricaoSugerida: `Compra ${tipoDocumento} ${numeroNota} - CNPJ ${cnpjFmt}`,
    valorTotal: contingencia.valorTotal || 0,
    descontoTotal: 0,
    quantidadeItens: 0,
    itens: [],
    textoAnotacoes,
    categoriaSugerida: null,
    modoParcial: true
  };
}

/**
 * Monta o texto padronizado de anotações e categoria sugerida geral a partir dos itens
 */
function montarResumoAnotacoes({ xNome, xFant, cnpj, nNF, serie, chaveAcesso, itens, descontoTotal }) {
  let textoAnotacoes = `🧾 NOTA FISCAL IMPORTADA\n`;
  textoAnotacoes += `Estabelecimento: ${xNome}${xFant && xFant !== xNome ? ` (${xFant})` : ''}\n`;
  if (cnpj) textoAnotacoes += `CNPJ: ${formatarCNPJ(cnpj)}\n`;
  if (nNF) textoAnotacoes += `Nº Nota: ${nNF} (Série ${serie || '1'})\n`;
  if (chaveAcesso) textoAnotacoes += `Chave: ${chaveAcesso}\n`;
  if (descontoTotal > 0) {
    textoAnotacoes += `Desconto total: ${descontoTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}\n`;
  }
  textoAnotacoes += `\n📦 ITENS COMPRADOS (${itens.length} itens):\n`;

  itens.forEach((item) => {
    const vUnFmt = item.valorUnitario.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const vTotFmt = item.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const descTxt = item.desconto > 0
      ? ` (desc. -${item.desconto.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})`
      : '';
    textoAnotacoes += `• ${item.quantidade} ${item.unidade} × ${item.descricao} (${vUnFmt})${descTxt} = ${vTotFmt}\n`;
  });

  const textoTodosProdutos = itens.map((i) => i.descricao).join(' ');
  const categoriaSugerida = sugerirCategoriaItem(textoTodosProdutos);

  return { textoAnotacoes, categoriaSugerida };
}

/**
 * Analisa e extrai todas as informações estruturadas de uma string XML de NF-e / NFC-e
 */
export function parseNFeXML(xmlString) {
  if (!xmlString) throw new Error('Conteúdo XML vazio.');

  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlString, 'text/xml');

  const parserError = xmlDoc.querySelector('parsererror');
  if (parserError) {
    throw new Error('Formato XML inválido ou corrompido.');
  }

  const infNFe = xmlDoc.querySelector('infNFe');
  if (!infNFe) {
    throw new Error('Estrutura da Nota Fiscal (infNFe) não encontrada no documento.');
  }

  let chaveAcesso = infNFe.getAttribute('Id') || '';
  chaveAcesso = chaveAcesso.replace(/^NFe/i, '');
  if (!chaveAcesso) {
    const chNFeTag = xmlDoc.querySelector('chNFe');
    if (chNFeTag) chaveAcesso = chNFeTag.textContent.trim();
  }

  const ide = xmlDoc.querySelector('ide');
  const dhEmi = ide?.querySelector('dhEmi')?.textContent?.trim() || ide?.querySelector('dEmi')?.textContent?.trim() || '';
  const dataFormatada = dhEmi ? dhEmi.split('T')[0] : new Date().toISOString().split('T')[0];
  const nNF = ide?.querySelector('nNF')?.textContent?.trim() || '';
  const serie = ide?.querySelector('serie')?.textContent?.trim() || '';
  const natOp = ide?.querySelector('natOp')?.textContent?.trim() || '';

  const emit = xmlDoc.querySelector('emit');
  const xNome = emit?.querySelector('xNome')?.textContent?.trim() || '';
  const xFant = emit?.querySelector('xFant')?.textContent?.trim() || '';
  const cnpj = emit?.querySelector('CNPJ')?.textContent?.trim() || '';
  const xMun = emit?.querySelector('enderEmit > xMun')?.textContent?.trim() || '';
  const uf = emit?.querySelector('enderEmit > UF')?.textContent?.trim() || '';

  const fornecedorNome = xFant || xNome || 'Fornecedor';
  const fornecedorCompleto = `${fornecedorNome}${xMun ? ` (${xMun}/${uf})` : ''}`;

  const total = xmlDoc.querySelector('total');
  const vNFStr = total?.querySelector('vNF')?.textContent?.trim() ||
                 total?.querySelector('vNFTot')?.textContent?.trim() ||
                 xmlDoc.querySelector('vNFTot')?.textContent?.trim() || '0';
  const vDescTotStr = total?.querySelector('vDesc')?.textContent?.trim() || '0';
  const valorTotal = parseFloat(vNFStr) || 0;
  const descontoTotal = parseFloat(vDescTotStr) || 0;

  const detElements = xmlDoc.querySelectorAll('det');
  const itens = [];
  let totalQuantidadeItens = 0;

  detElements.forEach((det, idx) => {
    const prod = det.querySelector('prod');
    if (!prod) return;

    const nItem = det.getAttribute('nItem') || String(idx + 1);
    const cProd = prod.querySelector('cProd')?.textContent?.trim() || '';
    const xProd = prod.querySelector('xProd')?.textContent?.trim() || `Item ${nItem}`;
    const qComStr = prod.querySelector('qCom')?.textContent?.trim() || '1';
    const vUnComStr = prod.querySelector('vUnCom')?.textContent?.trim() || '0';
    const vProdStr = prod.querySelector('vProd')?.textContent?.trim() ||
                     det.querySelector('vItem')?.textContent?.trim() || '0';
    const vDescStr = prod.querySelector('vDesc')?.textContent?.trim() || '0';
    const uCom = prod.querySelector('uCom')?.textContent?.trim() || 'UN';

    const quantidade = parseFloat(qComStr) || 1;
    const valorUnitario = parseFloat(vUnComStr) || 0;
    const valorBruto = parseFloat(vProdStr) || (quantidade * valorUnitario);
    const desconto = parseFloat(vDescStr) || 0;
    const valorLiquido = Math.max(0, Math.round((valorBruto - desconto) * 100) / 100);

    totalQuantidadeItens += quantidade;

    itens.push({
      nItem,
      cProd,
      descricao: xProd,
      quantidade,
      unidade: uCom,
      valorUnitario,
      valorBruto: Math.round(valorBruto * 100) / 100,
      desconto: Math.round(desconto * 100) / 100,
      valorTotal: valorLiquido,
      categoriaSugerida: sugerirCategoriaItem(xProd)
    });
  });

  const { textoAnotacoes, categoriaSugerida } = montarResumoAnotacoes({
    xNome,
    xFant,
    cnpj,
    nNF,
    serie,
    chaveAcesso,
    itens,
    descontoTotal
  });

  return {
    chaveAcesso,
    data: dataFormatada,
    numeroNota: nNF,
    serie,
    naturezaOperacao: natOp,
    fornecedor: {
      razaoSocial: xNome,
      nomeFantasia: xFant,
      cnpj,
      cidade: xMun,
      uf,
      nomeExibicao: fornecedorCompleto
    },
    descricaoSugerida: `${fornecedorNome} - NF ${nNF || chaveAcesso.slice(-8)}`,
    valorTotal,
    descontoTotal,
    quantidadeItens: totalQuantidadeItens,
    itens,
    textoAnotacoes,
    categoriaSugerida,
    modoParcial: false
  };
}

/**
 * Analisa e extrai dados e itens do HTML retornado pelos portais da SEFAZ (ex: SEFAZ-PE, SVRS)
 */
export function parseNFCeHTML(htmlString, urlOuChave = '') {
  if (!htmlString) throw new Error('HTML da SEFAZ vazio.');

  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, 'text/html');
  const textoCompleto = doc.body?.textContent || '';

  // Chave de acesso
  const chaveAcesso = extrairChaveAcesso(textoCompleto) || extrairChaveAcesso(urlOuChave) || '';

  // Nome do estabelecimento
  const xNome =
    doc.querySelector('#u20')?.textContent?.trim() ||
    doc.querySelector('.txtTopo')?.textContent?.trim() ||
    doc.querySelector('#conteudo .txtTopo')?.textContent?.trim() ||
    'Estabelecimento';

  // CNPJ
  const matchCnpj = textoCompleto.match(/CNPJ\s*:\s*([\d.\-\/]{14,18})/i);
  const cnpj = matchCnpj ? matchCnpj[1].replace(/\D/g, '') : (chaveAcesso.length === 44 ? chaveAcesso.slice(6, 20) : '');

  // Data de emissão (DD/MM/YYYY)
  let dataFormatada = new Date().toISOString().split('T')[0];
  const matchData = textoCompleto.match(/Emiss[aã]o\s*:\s*(\d{2})\/(\d{2})\/(\d{4})/i) ||
                    textoCompleto.match(/(\d{2})\/(\d{2})\/(20\d{2})\s+\d{2}:\d{2}/);
  if (matchData) {
    dataFormatada = `${matchData[3]}-${matchData[2]}-${matchData[1]}`;
  }

  // Número e Série
  const matchNum = textoCompleto.match(/N[úu]mero\s*:\s*(\d+)/i);
  const matchSerie = textoCompleto.match(/S[ée]rie\s*:\s*(\d+)/i);
  const nNF = matchNum ? matchNum[1] : (chaveAcesso.length === 44 ? String(parseInt(chaveAcesso.slice(25, 34), 10)) : '');
  const serie = matchSerie ? matchSerie[1] : (chaveAcesso.length === 44 ? String(parseInt(chaveAcesso.slice(22, 25), 10)) : '1');

  // Itens na tabela padrão SEFAZ (#tabResult tr)
  const itens = [];
  const linhas = doc.querySelectorAll('#tabResult tr, table[id*="tabResult"] tr, tr[id^="Item"]');

  linhas.forEach((tr, idx) => {
    const titEl = tr.querySelector('.txtTit, .txtTit2');
    if (!titEl) return;

    const descricao = titEl.textContent.replace(/\s+/g, ' ').trim();
    if (!descricao) return;

    const codEl = tr.querySelector('.RCod');
    const cProd = codEl ? codEl.textContent.replace(/[^\dA-Za-z]/g, '').replace(/^C[oó]digo/i, '') : '';

    const qtdEl = tr.querySelector('.Rqtd');
    const unEl = tr.querySelector('.RUN');
    const unitEl = tr.querySelector('.RvlUnit');
    const valEl = tr.querySelector('.valor');

    const quantidade = qtdEl ? (parseNumeroBR(qtdEl.textContent) || 1) : 1;
    const unidade = unEl
      ? unEl.textContent.replace(/UN\s*:/i, '').trim() || 'UN'
      : 'UN';
    const valorUnitario = unitEl ? parseNumeroBR(unitEl.textContent) : 0;
    const valorBruto = valEl ? parseNumeroBR(valEl.textContent) : Math.round(quantidade * valorUnitario * 100) / 100;

    // Alguns portais exibem desconto inline na linha
    const textoLinha = tr.textContent || '';
    const matchDescItem = textoLinha.match(/desconto[^0-9]*([\d.,]+)/i);
    const descontoItem = matchDescItem ? parseNumeroBR(matchDescItem[1]) : 0;
    const valorLiquido = Math.max(0, Math.round((valorBruto - descontoItem) * 100) / 100);

    itens.push({
      nItem: String(idx + 1),
      cProd,
      descricao,
      quantidade,
      unidade,
      valorUnitario: valorUnitario || (quantidade > 0 ? Math.round((valorBruto / quantidade) * 100) / 100 : 0),
      valorBruto: Math.round(valorBruto * 100) / 100,
      desconto: Math.round(descontoItem * 100) / 100,
      valorTotal: valorLiquido,
      categoriaSugerida: sugerirCategoriaItem(descricao)
    });
  });

  if (itens.length === 0) {
    throw new Error('HTML da SEFAZ não continha tabela de itens (nota pendente de autorização ou protegida por CAPTCHA).');
  }

  // Totais e descontos globais
  let valorPagar = 0;
  let descontoTotal = 0;

  const linhasTotal = doc.querySelectorAll('#totalNota #linhaTotal, .totalNumb');
  doc.querySelectorAll('#totalNota > div, #totalNota tr').forEach((row) => {
    const txt = row.textContent || '';
    const numEl = row.querySelector('.totalNumb');
    if (!numEl) return;
    const val = parseNumeroBR(numEl.textContent);
    if (/valor\s+a\s+pagar/i.test(txt)) valorPagar = val;
    else if (/desconto/i.test(txt)) descontoTotal = val;
  });

  if (!valorPagar && linhasTotal.length > 0) {
    const matchValPagar = textoCompleto.match(/Valor\s+a\s+pagar\s*R?\$?\s*:?\s*([\d.,]+)/i);
    if (matchValPagar) valorPagar = parseNumeroBR(matchValPagar[1]);
  }
  if (!descontoTotal) {
    const matchDescTot = textoCompleto.match(/Descontos?\s*R?\$?\s*:?\s*([\d.,]+)/i);
    if (matchDescTot) descontoTotal = parseNumeroBR(matchDescTot[1]);
  }

  // Se houve desconto total na nota mas o HTML não trouxe desconto individual por item, rateia proporcionalmente
  const somaDescontosItens = itens.reduce((acc, it) => acc + it.desconto, 0);
  const somaBrutaItens = itens.reduce((acc, it) => acc + it.valorBruto, 0);
  if (descontoTotal > 0 && somaDescontosItens === 0 && somaBrutaItens > 0) {
    let descontoRestante = Math.round(descontoTotal * 100) / 100;
    itens.forEach((it, idx) => {
      const descProporcional = idx === itens.length - 1
        ? descontoRestante
        : Math.round((it.valorBruto / somaBrutaItens) * descontoTotal * 100) / 100;
      const descAplicado = Math.min(it.valorBruto, Math.max(0, descProporcional));
      it.desconto = Math.round(descAplicado * 100) / 100;
      it.valorTotal = Math.max(0, Math.round((it.valorBruto - it.desconto) * 100) / 100);
      descontoRestante = Math.round((descontoRestante - it.desconto) * 100) / 100;
    });
  }

  const somaFinalItens = Math.round(itens.reduce((acc, it) => acc + it.valorTotal, 0) * 100) / 100;
  const valorTotal = valorPagar > 0 ? valorPagar : somaFinalItens;
  const totalQuantidadeItens = itens.reduce((acc, it) => acc + it.quantidade, 0);

  const { textoAnotacoes, categoriaSugerida } = montarResumoAnotacoes({
    xNome,
    xFant: '',
    cnpj,
    nNF,
    serie,
    chaveAcesso,
    itens,
    descontoTotal
  });

  return {
    chaveAcesso,
    data: dataFormatada,
    numeroNota: nNF,
    serie,
    fornecedor: {
      razaoSocial: xNome,
      nomeFantasia: '',
      cnpj,
      cidade: '',
      uf: chaveAcesso.length === 44 ? (UF_IBGE[chaveAcesso.slice(0, 2)] || 'PE') : 'PE',
      nomeExibicao: xNome
    },
    descricaoSugerida: `${xNome} - NF ${nNF || chaveAcesso.slice(-8)}`,
    valorTotal,
    descontoTotal,
    quantidadeItens: totalQuantidadeItens,
    itens,
    textoAnotacoes,
    categoriaSugerida,
    modoParcial: false
  };
}

/**
 * Consulta a NFC-e via Edge Function do Supabase (suportando XML e HTML da SEFAZ)
 * ou realiza extração inteligente da Chave de Acesso / QR Code de contingência
 */
export async function consultarNFCe(urlOuChave) {
  if (!urlOuChave) throw new Error('Informe o link ou a chave de acesso da nota.');

  let urlConsulta = String(urlOuChave).trim();
  const chave = extrairChaveAcesso(urlConsulta);

  try {
    urlConsulta = decodeURIComponent(urlConsulta);
  } catch {
    // ignore
  }

  if (!urlConsulta.startsWith('http://') && !urlConsulta.startsWith('https://')) {
    if (chave) {
      urlConsulta = `http://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=${chave}|2|1`;
    } else {
      throw new Error('Chave de acesso de 44 dígitos ou URL da nota fiscal inválida.');
    }
  }

  let motivoParcial = '';

  const tentarParseResposta = (conteudo) => {
    if (!conteudo || typeof conteudo !== 'string') return null;
    if (conteudo.includes('<infNFe')) {
      return parseNFeXML(conteudo);
    }
    const matchErroXml = conteudo.match(/<erro>([^<]+)<\/erro>/i);
    if (matchErroXml) {
      motivoParcial = `SEFAZ retornou código de erro ${matchErroXml[1]} (nota em contingência pendente de transmissão ou QR Code expirado).`;
      return null;
    }
    if (conteudo.includes('tabResult') || conteudo.includes('txtTit')) {
      return parseNFCeHTML(conteudo, urlConsulta);
    }
    return null;
  };

  // 1. Tenta consulta via proxy same-origin (/api/consultar-nfce — Vite Dev e Vercel)
  try {
    const respApi = await fetch('/api/consultar-nfce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: urlConsulta, chave })
    });
    const contentType = respApi.headers.get('content-type') || '';
    if (respApi.ok && contentType.includes('application/json')) {
      const jsonApi = await respApi.json().catch(() => null);
      const conteudoApi = jsonApi?.xml || jsonApi?.html || '';
      const resultadoApi = tentarParseResposta(conteudoApi);
      if (resultadoApi) return resultadoApi;
      if (!motivoParcial) {
        motivoParcial = jsonApi?.error || 'A SEFAZ não retornou os itens desta nota (pode exigir CAPTCHA ou ainda estar pendente).';
      }
    } else if (!respApi.ok) {
      motivoParcial = `Proxy /api/consultar-nfce indisponível (HTTP ${respApi.status}).`;
    }
  } catch (err) {
    console.warn('Proxy /api/consultar-nfce indisponível:', err);
  }

  // 2. Tenta consulta direta via Edge Function do Supabase (se implantada)
  try {
    const { data: resFunc, error: errFunc } = await supabase.functions.invoke('consultar-nfce', {
      body: { url: urlConsulta, chave }
    });

    const conteudo = resFunc?.xml || resFunc?.html || '';
    if (!errFunc && conteudo) {
      const resultadoFunc = tentarParseResposta(conteudo);
      if (resultadoFunc) return resultadoFunc;
    }
  } catch (err) {
    console.warn('Edge Function consultar-nfce indisponível:', err);
  }

  // 3. Fallback: extração estruturada dos 44 dígitos + dados de contingência (data/valor) do QR Code
  if (chave && chave.length === 44) {
    const dadosChave = extrairDadosChaveAcesso(urlConsulta);
    if (dadosChave) {
      return {
        ...dadosChave,
        motivoParcial: motivoParcial || 'A SEFAZ não disponibilizou a lista de produtos automaticamente.'
      };
    }
  }

  throw new Error(
    'Não foi possível consultar a SEFAZ automaticamente neste momento. ' +
    'Você pode colar os 44 dígitos da chave, enviar a foto do cupom na aba "Foto do Cupom (IA)" ou fazer upload do arquivo .XML.'
  );
}

/**
 * Envia a foto do cupom fiscal (em base64) para a rota /api/ler-cupom-ia (Gemini Vision)
 * e converte a resposta no formato padrão de nota processada do MIB Church.
 */
export async function lerCupomPorFotoIA(imageBase64, mimeType = 'image/jpeg') {
  const resp = await fetch('/api/ler-cupom-ia', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType })
  });

  const contentType = resp.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await resp.json().catch(() => null) : null;

  if (!resp.ok) {
    throw new Error(data?.error || `Erro ao analisar foto do cupom (HTTP ${resp.status}).`);
  }

  const nota = data?.nota;
  if (!nota || !Array.isArray(nota.itens) || nota.itens.length === 0) {
    throw new Error('Não foi possível extrair os itens desta foto. Tente tirar uma foto mais nítida e de frente para o cupom.');
  }

  const emitente = nota.emitente || 'Estabelecimento';
  const cnpj = nota.cnpj || '';
  const numeroNota = nota.numeroNota || '';
  const chaveAcesso = nota.chaveAcesso || '';
  const dataFormatada = nota.data || new Date().toISOString().split('T')[0];

  const itens = nota.itens.map((item, idx) => ({
    codigo: item.codigo || String(idx + 1),
    descricao: item.descricao,
    quantidade: item.quantidade || 1,
    unidade: item.unidade || 'UN',
    valorUnitario: item.valorUnitario || 0,
    desconto: item.desconto || 0,
    valorTotal: item.valorTotal || 0,
    categoriaSugerida: sugerirCategoriaItem(item.descricao)
  }));

  const descontoTotal = nota.descontoTotal || itens.reduce((acc, i) => acc + (i.desconto || 0), 0);
  const valorTotal = nota.valorTotal || Math.round(itens.reduce((acc, i) => acc + (i.valorTotal || 0), 0) * 100) / 100;

  const { textoAnotacoes, categoriaSugerida } = montarResumoAnotacoes({
    xNome: emitente,
    xFant: '',
    cnpj,
    nNF: numeroNota,
    serie: '',
    chaveAcesso,
    itens,
    descontoTotal
  });

  return {
    chaveAcesso,
    data: dataFormatada,
    numeroNota,
    serie: '',
    naturezaOperacao: 'VENDA AO CONSUMIDOR (FOTO IA)',
    fornecedor: {
      razaoSocial: emitente,
      nomeFantasia: emitente,
      cnpj,
      cidade: '',
      uf: '',
      nomeExibicao: emitente
    },
    descricaoSugerida: `${emitente}${numeroNota ? ` - NF ${numeroNota}` : ''}`,
    valorTotal,
    descontoTotal,
    quantidadeItens: itens.reduce((acc, i) => acc + (i.quantidade || 1), 0),
    itens,
    textoAnotacoes,
    categoriaSugerida,
    modoParcial: false,
    viaFotoIA: true
  };
}
