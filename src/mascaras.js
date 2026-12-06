export function soNumeros(valor) {
  return String(valor ?? '').replace(/\D/g, '');
}

export function mascaraCPF(valor) {
  const n = soNumeros(valor).slice(0, 11);
  return n
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

export function mascaraCNPJ(valor) {
  const n = soNumeros(valor).slice(0, 14);
  return n
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/(\d{3})(\d{4})/, '$1/$2')
    .replace(/(\d{4})(\d{2})/, '$1-$2');
}

export function mascaraTelefone(valor) {
  let n = soNumeros(valor);
  // Se colar número com DDI +55 (13 dígitos começando com 55), remove o 55 automaticamente
  if (n.length === 13 && n.startsWith('55')) {
    n = n.slice(2);
  }
  n = n.slice(0, 11);
  if (n.length === 0) return '';
  if (n.length <= 2) return `(${n}`;
  if (n.length === 3) return `(${n.slice(0, 2)}) ${n.slice(2)}`;
  if (n.length <= 7) return `(${n.slice(0, 2)}) ${n.slice(2, 3)} ${n.slice(3)}`;
  return `(${n.slice(0, 2)}) ${n.slice(2, 3)} ${n.slice(3, 7)}-${n.slice(7, 11)}`;
}

export const TELEFONE_PLACEHOLDER = '(00) 9 0000-0000';
export const TELEFONE_PATTERN = '\\(\\d{2}\\) 9 \\d{4}-\\d{4}';
export const MENSAGEM_TELEFONE_INVALIDO =
  'Informe um telefone celular válido com DDD e o dígito 9 no formato (00) 9 0000-0000.';

/**
 * Valida se o telefone possui DDD válido (11-99), dígito 9 na 3ª posição e 11 dígitos no total: (00) 9 0000-0000.
 */
export function validarTelefoneCelular(valor) {
  let n = soNumeros(valor);
  if (n.length === 13 && n.startsWith('55')) {
    n = n.slice(2);
  }
  if (n.length !== 11) return false;
  const ddd = Number(n.slice(0, 2));
  if (!Number.isFinite(ddd) || ddd < 11 || ddd > 99) return false;
  if (n[2] !== '9') return false;
  if (/^(\d)\1{10}$/.test(n)) return false;
  return true;
}

export function mascaraCEP(valor) {
  const n = soNumeros(valor).slice(0, 8);
  return n.replace(/(\d{5})(\d)/, '$1-$2');
}

export function mascaraMoeda(valor) {
  if (valor === null || valor === undefined || valor === '') return '';
  if (typeof valor === 'number') {
    const inteiro = Math.round(valor);
    const numero = inteiro / 100;
    return numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  const n = soNumeros(valor);
  if (!n) return '';
  const numero = Number(n) / 100;
  return numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function desmascararMoeda(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'number') return Math.round(valor * 100) / 100;
  const n = soNumeros(valor);
  if (!n) return null;
  return Math.round(Number(n)) / 100;
}

export function mascaraDataBR(valor) {
  const n = soNumeros(valor).slice(0, 8);
  return n
    .replace(/(\d{2})(\d)/, '$1/$2')
    .replace(/(\d{2})(\d)/, '$1/$2');
}

export function dataISOparaBR(iso) {
  if (!iso) return '';
  const parte = String(iso).split('T')[0];
  const [ano, mes, dia] = parte.split('-');
  if (!ano || !mes || !dia) return '';
  return `${dia.padStart(2, '0')}/${mes.padStart(2, '0')}/${ano}`;
}

export function dataBRparaISO(br) {
  if (!br) return null;
  const n = soNumeros(br);
  if (n.length !== 8) return null;
  const dia = n.slice(0, 2);
  const mes = n.slice(2, 4);
  const ano = n.slice(4, 8);
  return `${ano}-${mes}-${dia}`;
}

export function desmascararCPF(valor) {
  const n = soNumeros(valor);
  return n || null;
}

export function desmascararCNPJ(valor) {
  const n = soNumeros(valor);
  return n || null;
}

export function desmascararTelefone(valor) {
  const n = soNumeros(valor);
  return n || null;
}

export function desmascararCEP(valor) {
  const n = soNumeros(valor);
  return n || null;
}
