import { supabase } from '../supabaseClient';

const STORAGE_KEY_HOLYRICS_CFG = 'mib_holyrics_config_v1';
const STORAGE_KEY_HOLYRICS_FUNDOS = 'mib_holyrics_fundos_v1';
const CLOUD_BRIDGE_TABLE = 'holyrics_bridge_mib';

export const FUNDOS_HOLYRICS_PRESETS = [
  { id: 'padrao', nome: 'Padrão do Sistema', url: '' },
  { id: 'gala', nome: 'Festa Dourada', url: '/fundos-holyrics/aniversario-gala.jpg' }
];

export const FUNDOS_HOLYRICS_PADRAO = {
  aniversariantes: { modo: 'padrao', customDataUrl: '', overlayOpacidade: 0.16 },
  visitantes: { modo: 'padrao', customDataUrl: '', overlayOpacidade: 0.25 },
  qrcode: { modo: 'padrao', customDataUrl: '', overlayOpacidade: 0.28 }
};

export function resolverUrlFundoArte(cfgFundo) {
  if (!cfgFundo) return '';
  if (cfgFundo.modo === 'gala') return '/fundos-holyrics/aniversario-gala.jpg';
  if (cfgFundo.modo === 'custom') return cfgFundo.customDataUrl || '';
  return '';
}

export function carregarFundosHolyrics() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HOLYRICS_FUNDOS);
    if (!raw) return { ...FUNDOS_HOLYRICS_PADRAO };
    const parsed = JSON.parse(raw);
    return {
      aniversariantes: { ...FUNDOS_HOLYRICS_PADRAO.aniversariantes, ...(parsed?.aniversariantes || {}) },
      visitantes: { ...FUNDOS_HOLYRICS_PADRAO.visitantes, ...(parsed?.visitantes || {}) },
      qrcode: { ...FUNDOS_HOLYRICS_PADRAO.qrcode, ...(parsed?.qrcode || {}) }
    };
  } catch {
    return { ...FUNDOS_HOLYRICS_PADRAO };
  }
}

export function salvarFundosHolyrics(fundos) {
  try {
    localStorage.setItem(STORAGE_KEY_HOLYRICS_FUNDOS, JSON.stringify(fundos));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: 'Imagem muito grande para salvar no navegador. Use uma imagem menor ou a opção Festa Dourada.'
    };
  }
}

export const CONFIG_HOLYRICS_PADRAO = {
  modoConexao: 'local', // 'local' (PC da projeção) | 'nuvem' (Celular / Remoto via Supabase)
  usarPonte: true,
  bridgeUrl: 'http://127.0.0.1:3131',
  holyricsUrl: 'http://127.0.0.1:8091',
  imageDir: '',
  token: ''
};

export function ehDispositivoMovel() {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 900 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
}

export function carregarConfigHolyrics() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HOLYRICS_CFG);
    if (!raw) {
      return {
        ...CONFIG_HOLYRICS_PADRAO,
        modoConexao: ehDispositivoMovel() ? 'nuvem' : 'local'
      };
    }
    return { ...CONFIG_HOLYRICS_PADRAO, ...JSON.parse(raw) };
  } catch {
    return {
      ...CONFIG_HOLYRICS_PADRAO,
      modoConexao: ehDispositivoMovel() ? 'nuvem' : 'local'
    };
  }
}

export function salvarConfigHolyrics(cfg) {
  const limpo = {
    modoConexao: cfg?.modoConexao === 'nuvem' ? 'nuvem' : 'local',
    usarPonte: cfg?.usarPonte !== false,
    bridgeUrl: String(cfg?.bridgeUrl || CONFIG_HOLYRICS_PADRAO.bridgeUrl).trim().replace(/\/+$/, ''),
    holyricsUrl: String(cfg?.holyricsUrl || CONFIG_HOLYRICS_PADRAO.holyricsUrl).trim().replace(/\/+$/, ''),
    imageDir: String(cfg?.imageDir || '').trim(),
    token: String(cfg?.token || '').trim()
  };
  try {
    localStorage.setItem(STORAGE_KEY_HOLYRICS_CFG, JSON.stringify(limpo));
  } catch {
    // ignore storage errors
  }
  return limpo;
}

export function usuarioPodeAcessarHolyrics({ membroLogado, isLiderMinisterio = false, ministeriosDoUsuario = [] } = {}) {
  if (!membroLogado) return false;
  const p = String(membroLogado.permissao || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (['admin', 'administrador', 'pastor', 'pastores', 'secretaria', 'secretario'].includes(p)) {
    return true;
  }
  if (isLiderMinisterio) return true;

  const regexMidia = /(projec|midia|louvor|som|audio|multimid|transmiss)/i;
  const atuacaoStr = Array.isArray(membroLogado.atuacao)
    ? membroLogado.atuacao.join(' ')
    : String(membroLogado.atuacao || '');
  if (regexMidia.test(atuacaoStr)) return true;

  if (Array.isArray(ministeriosDoUsuario)) {
    return ministeriosDoUsuario.some((n) => regexMidia.test(String(n || '')));
  }
  return false;
}

async function chamarHolyrics(action, payload = {}, cfgInput = null) {
  const cfg = cfgInput || carregarConfigHolyrics();
  if (!cfg.token) {
    throw new Error('Informe o Token da API do Holyrics nas configurações acima.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    let url;
    const headers = { 'Content-Type': 'application/json' };

    if (cfg.usarPonte) {
      url = `${cfg.bridgeUrl}/holyrics/${encodeURIComponent(action)}`;
      headers['X-Holyrics-Url'] = cfg.holyricsUrl;
      headers['X-Holyrics-Token'] = cfg.token;
      if (cfg.imageDir) headers['X-Holyrics-Image-Dir'] = cfg.imageDir;
    } else {
      url = `${cfg.holyricsUrl}/api/${encodeURIComponent(action)}?token=${encodeURIComponent(cfg.token)}`;
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload || {}),
      signal: controller.signal
    });

    const json = await resp.json().catch(() => null);
    if (!resp.ok || json?.ok === false || json?.status === 'error') {
      const errMsg = String(json?.error || json?.message || `Holyrics retornou HTTP ${resp.status}`);
      if (/unauthorized\s*action/i.test(errMsg)) {
        throw new Error(
          `Ação "${action}" não autorizada no Token do Holyrics. Em "Gerenciar permissões – API Server", marque "${action}" na coluna Local (ou clique em "Local" → "Ativar (todos)").`
        );
      }
      throw new Error(errMsg);
    }
    return json || { status: 'ok' };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Tempo esgotado ao conectar com o Holyrics. Verifique se o programa e a ponte estão abertos.');
    }
    if (String(err?.message || '').toLowerCase().includes('failed to fetch')) {
      throw new Error(
        cfg.usarPonte
          ? `Não foi possível alcançar a Ponte Local (${cfg.bridgeUrl}). Execute "INICIAR_PONTE_HOLYRICS.bat" ou "npm run holyrics" no PC da projeção.`
          : `Conexão direta bloqueada por CORS ou Holyrics offline em ${cfg.holyricsUrl}. Ative a opção "Usar Ponte Local".`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

function formatarErroPonteNuvem(err) {
  const msg = String(err?.message || err || '');
  if (/holyrics_bridge_mib|42P01|does not exist|Could not find the table/i.test(msg)) {
    return 'Tabela da Ponte Nuvem ainda não criada no Supabase. Execute o arquivo supabase/add-holyrics-bridge.sql no SQL Editor do Supabase.';
  }
  if (/row-level security|permission denied|42501/i.test(msg)) {
    return 'Seu usuário não tem permissão de mídia/louvor/liderança para enviar comandos remotos ao Holyrics.';
  }
  return msg || 'Erro na comunicação com a Ponte Nuvem.';
}

async function compactarDataUrlParaNuvem(dataUrl) {
  if (!dataUrl || typeof document === 'undefined') return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 1920;
        canvas.height = img.naturalHeight || 1200;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function obterStatusNuvemHolyrics() {
  if (!supabase?.from) {
    throw new Error('Supabase não configurado neste ambiente.');
  }
  const { data, error } = await supabase
    .from(CLOUD_BRIDGE_TABLE)
    .select('id, status, holyrics_conectado, pasta_imagens_detectada, musicas_qtd, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (error) {
    throw new Error(formatarErroPonteNuvem(error));
  }
  return data || null;
}

export async function enviarComandoNuvemHolyrics(action, payload = {}, timeoutMs = 15000) {
  if (!supabase?.from) {
    throw new Error('Supabase não configurado neste ambiente.');
  }

  const requestId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const novoCmd = {
    requestId,
    action,
    status: 'pending',
    createdAt: Date.now(),
    ...payload
  };

  let finalizado = false;
  let channel = null;
  let pollTimer = null;
  let timeoutTimer = null;

  return new Promise((resolve, reject) => {
    const limpar = () => {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      if (pollTimer) clearInterval(pollTimer);
      if (channel && supabase.removeChannel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignora erro ao remover canal
        }
      }
    };

    const tratarLinha = (row) => {
      if (finalizado) return;
      const cmd = row?.pending_cmd;
      if (!cmd || cmd.requestId !== requestId) return;
      if (cmd.status === 'done') {
        finalizado = true;
        limpar();
        resolve(cmd.result || { ok: true });
      } else if (cmd.status === 'error') {
        finalizado = true;
        limpar();
        reject(new Error(cmd.error || 'O computador da projeção retornou um erro ao executar no Holyrics.'));
      }
    };

    timeoutTimer = setTimeout(() => {
      if (finalizado) return;
      finalizado = true;
      limpar();
      reject(
        new Error(
          'O PC da projeção não respondeu a tempo. Verifique se a Ponte Holyrics está rodando no computador da igreja e se o Holyrics está aberto.'
        )
      );
    }, timeoutMs);

    try {
      if (supabase.channel) {
        channel = supabase
          .channel(`mib-holyrics-cmd-${requestId}`)
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: CLOUD_BRIDGE_TABLE, filter: 'id=eq.1' },
            (ev) => tratarLinha(ev?.new)
          )
          .subscribe();
      }
    } catch {
      // fallback de checagem leve abaixo cobre caso WebSocket falhe
    }

    supabase
      .from(CLOUD_BRIDGE_TABLE)
      .update({
        pending_cmd: novoCmd,
        updated_at: new Date().toISOString()
      })
      .eq('id', 1)
      .select('id')
      .then(({ error }) => {
        if (error) {
          finalizado = true;
          limpar();
          reject(new Error(formatarErroPonteNuvem(error)));
          return;
        }

        pollTimer = setInterval(async () => {
          if (finalizado) return;
          try {
            const { data } = await supabase
              .from(CLOUD_BRIDGE_TABLE)
              .select('pending_cmd')
              .eq('id', 1)
              .maybeSingle();
            if (data) tratarLinha(data);
          } catch {
            // aguarda próximo ciclo ou realtime
          }
        }, 1800);
      });
  });
}

export async function sincronizarRepertorioNuvemHolyrics(musicasRepertorio = []) {
  const lista = (musicasRepertorio || [])
    .map((m) => ({
      titulo: String(m?.titulo || m?.title || '').trim(),
      artista: String(m?.artista || m?.artist || '').trim()
    }))
    .filter((m) => m.titulo);

  if (lista.length === 0) {
    throw new Error('O repertório selecionado não possui músicas.');
  }

  return enviarComandoNuvemHolyrics('sync-repertorio', { musicas: lista }, 18000);
}

export async function testarConexaoHolyrics(cfgInput = null) {
  const cfg = cfgInput || carregarConfigHolyrics();

  if (cfg.modoConexao === 'nuvem') {
    const statusRow = await obterStatusNuvemHolyrics();
    if (!statusRow) {
      throw new Error(
        'Sem acesso ou registro da Ponte Nuvem não encontrado. Execute o SQL atualizado supabase/add-holyrics-bridge.sql no Supabase.'
      );
    }
    const resPing = await enviarComandoNuvemHolyrics('ping', {}, 9000);
    if (!resPing?.holyricsConectado) {
      throw new Error(
        'Ponte no PC da igreja está online, mas o Holyrics local não respondeu ou ainda não recebeu o Token lá no PC.'
      );
    }
    return {
      status: 'ok',
      modo: 'nuvem',
      pasta_imagens_detectada: resPing.pastaImagens || statusRow.pasta_imagens_detectada || null,
      musicas_qtd: resPing.musicasQtd ?? statusRow.musicas_qtd ?? 0
    };
  }

  let pingInfo = {};
  if (cfg.usarPonte) {
    try {
      const rPing = await fetch(`${cfg.bridgeUrl}/ping`);
      if (!rPing.ok) throw new Error('Ponte respondeu com erro.');
      pingInfo = await rPing.json().catch(() => ({}));
    } catch {
      throw new Error(
        `Ponte Local offline em ${cfg.bridgeUrl}. Inicie "INICIAR_PONTE_HOLYRICS.bat" ou "npm run holyrics" no computador do Holyrics.`
      );
    }
  }
  try {
    const res = await chamarHolyrics('GetTokenInfo', {}, cfg);
    return { ...res, pasta_imagens_detectada: pingInfo?.pasta_imagens_detectada || null };
  } catch (errInfo) {
    try {
      const res = await chamarHolyrics('GetCPInfo', {}, cfg);
      return { ...res, pasta_imagens_detectada: pingInfo?.pasta_imagens_detectada || null };
    } catch {
      // Última tentativa usando uma das permissões principais já usadas pelo sistema
      try {
        const res = await chamarHolyrics('GetSongs', { fields: 'id' }, cfg);
        return { ...res, pasta_imagens_detectada: pingInfo?.pasta_imagens_detectada || null };
      } catch {
        throw errInfo;
      }
    }
  }
}

export async function listarMusicasHolyrics(cfgInput = null) {
  const res = await chamarHolyrics('GetSongs', { fields: 'id,title,artist,author,key' }, cfgInput);
  return Array.isArray(res?.data) ? res.data : [];
}

export async function enviarMusicasPlaylistHolyrics(ids = [], cfgInput = null) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new Error('Selecione ao menos uma música encontrada no Holyrics para enviar.');
  }
  return chamarHolyrics('AddLyricsToPlaylist', { ids: ids.map(String) }, cfgInput);
}

export async function projetarApresentacaoRapidaHolyrics({ slides = null, text = '' }, cfgInput = null) {
  const cfg = cfgInput || carregarConfigHolyrics();
  const payload = Array.isArray(slides) && slides.length > 0
    ? { slides }
    : { text: String(text || '').trim() };

  if (!payload.slides && !payload.text) {
    throw new Error('Nenhum conteúdo informado para projeção.');
  }
  if (cfg.modoConexao === 'nuvem') {
    return enviarComandoNuvemHolyrics('show-quick-presentation', payload, 15000);
  }
  return chamarHolyrics('ShowQuickPresentation', payload, cfg);
}

export async function fecharApresentacaoHolyrics(cfgInput = null) {
  const cfg = cfgInput || carregarConfigHolyrics();
  if (cfg.modoConexao === 'nuvem') {
    return enviarComandoNuvemHolyrics('close-presentation', {}, 10000);
  }
  return chamarHolyrics('CloseCurrentPresentation', {}, cfg);
}

/**
 * Envia uma arte PNG/JPG Full HD gerada no navegador para a Ponte Local ou Nuvem,
 * salva na pasta media/image/mib-church do Holyrics e aciona ShowImage.
 */
export async function projetarImagemArteHolyrics({ fileName = 'arte-mib.png', imageDataUrl }, cfgInput = null) {
  const cfg = cfgInput || carregarConfigHolyrics();
  if (!imageDataUrl) {
    throw new Error('Arte não gerada para projeção.');
  }

  if (cfg.modoConexao === 'nuvem') {
    const jpgDataUrl = await compactarDataUrlParaNuvem(imageDataUrl);
    const nomeJpg = String(fileName || 'arte-mib.jpg').replace(/\.png$/i, '.jpg');
    return enviarComandoNuvemHolyrics(
      'show-image',
      {
        fileName: nomeJpg,
        imageBase64: jpgDataUrl,
        imageDir: cfg.imageDir || ''
      },
      20000
    );
  }

  if (!cfg.token) {
    throw new Error('Informe o Token da API do Holyrics nas configurações.');
  }
  if (!cfg.usarPonte) {
    throw new Error('Para enviar artes em imagem diretamente ao Holyrics, mantenha a opção "Usar Ponte Local" ativada.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const headers = {
      'Content-Type': 'application/json',
      'X-Holyrics-Url': cfg.holyricsUrl,
      'X-Holyrics-Token': cfg.token
    };
    if (cfg.imageDir) {
      headers['X-Holyrics-Image-Dir'] = cfg.imageDir;
    }

    const resp = await fetch(`${cfg.bridgeUrl}/holyrics-show-image`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName,
        imageBase64: imageDataUrl,
        imageDir: cfg.imageDir || ''
      }),
      signal: controller.signal
    });

    const json = await resp.json().catch(() => null);
    if (!resp.ok || json?.ok === false || json?.status === 'error') {
      const errMsg = String(json?.error || json?.message || `Holyrics retornou HTTP ${resp.status}`);
      if (/unauthorized\s*action/i.test(errMsg)) {
        throw new Error(
          'Ação "ShowImage" não autorizada no Token do Holyrics. Em "Gerenciar permissões – API Server", marque "ShowImage" na coluna Local.'
        );
      }
      throw new Error(errMsg);
    }
    return json || { status: 'ok' };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Tempo esgotado ao enviar arte para o Holyrics.');
    }
    if (String(err?.message || '').toLowerCase().includes('failed to fetch')) {
      throw new Error(
        `Ponte Local offline em ${cfg.bridgeUrl}. Execute "INICIAR_PONTE_HOLYRICS.bat" no computador da projeção.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export function baixarDataUrlPng(dataUrl, fileName = 'arte-mib-church.png') {
  if (!dataUrl || typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function normalizarTituloMusica(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\((ao vivo|live|acustico|acústico|feat\.?[^)]*)\)/gi, ' ')
    .replace(/\[(ao vivo|live|acustico|acústico|feat\.?[^\]]*)\]/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compara o repertório do MIB Church com o catálogo do Holyrics e encontra a melhor correspondência por título/artista.
 */
export function corresponderMusicasRepertorio(musicasRepertorio = [], musicasHolyrics = []) {
  const indexHolyrics = musicasHolyrics.map((h) => ({
    ...h,
    _normTitle: normalizarTituloMusica(h.title),
    _normArtist: normalizarTituloMusica(h.artist || h.author || '')
  }));

  return (musicasRepertorio || []).map((item, idx) => {
    const titulo = item?.titulo || item?.title || '';
    const artista = item?.artista || item?.artist || '';
    const normT = normalizarTituloMusica(titulo);
    const normA = normalizarTituloMusica(artista);

    let match = null;
    if (normT) {
      // 1. Título exato normalizado (prioriza artista compatível se houver homônimos)
      const exatos = indexHolyrics.filter((h) => h._normTitle === normT);
      if (exatos.length === 1) {
        match = exatos[0];
      } else if (exatos.length > 1) {
        match = exatos.find((h) => normA && h._normArtist.includes(normA)) || exatos[0];
      }

      // 2. Contém (ex.: título resumido no Holyrics)
      if (!match) {
        const contem = indexHolyrics.filter(
          (h) =>
            h._normTitle &&
            (h._normTitle.includes(normT) || normT.includes(h._normTitle))
        );
        if (contem.length > 0) {
          match = contem.find((h) => normA && h._normArtist.includes(normA)) || contem[0];
        }
      }
    }

    return {
      ordem: idx + 1,
      mibMusica: item,
      holyricsId: match ? String(match.id) : '',
      holyricsTitulo: match ? match.title : '',
      holyricsArtista: match ? (match.artist || match.author || '') : ''
    };
  });
}

export function montarSlidesAniversariantes(
  aniversariantes = [],
  { tituloSlide = 'FELIZ ANIVERSÁRIO!', mensagemBase = 'Que Deus abençoe ricamente a sua vida!', umPorSlide = false } = {}
) {
  if (!Array.isArray(aniversariantes) || aniversariantes.length === 0) return [];

  if (umPorSlide) {
    return aniversariantes.map((p) => {
      const partes = String(p.data_nascimento || '').split('-');
      const dataFmt = partes.length === 3 ? `${partes[2]}/${partes[1]}` : '';
      return {
        text: `${tituloSlide}\n\n${p.nome}${dataFmt ? ` (${dataFmt})` : ''}\n\n${mensagemBase}`
      };
    });
  }

  // Agrupa até 5 nomes por slide para leitura confortável no telão
  const tamanhoBloco = 5;
  const slides = [];
  for (let i = 0; i < aniversariantes.length; i += tamanhoBloco) {
    const grupo = aniversariantes.slice(i, i + tamanhoBloco);
    const linhas = grupo.map((p) => {
      const partes = String(p.data_nascimento || '').split('-');
      const dataFmt = partes.length === 3 ? ` (${partes[2]}/${partes[1]})` : '';
      return `• ${p.nome}${dataFmt}`;
    });
    slides.push({
      text: `${tituloSlide}\n\n${linhas.join('\n')}\n\n${mensagemBase}`
    });
  }
  return slides;
}

export function montarSlidesVisitantes(
  visitantes = [],
  { tituloSlide = 'SEJAM BEM-VINDOS!', mensagemBase = 'É uma alegria receber você na MIB Church!', umPorSlide = false } = {}
) {
  if (!Array.isArray(visitantes) || visitantes.length === 0) return [];

  if (umPorSlide) {
    return visitantes.map((v) => ({
      text: `${tituloSlide}\n\n${v.nome}\n\n${mensagemBase}`
    }));
  }

  const tamanhoBloco = 5;
  const slides = [];
  for (let i = 0; i < visitantes.length; i += tamanhoBloco) {
    const grupo = visitantes.slice(i, i + tamanhoBloco);
    const linhas = grupo.map((v) => `• ${v.nome}`);
    slides.push({
      text: `${tituloSlide}\n\n${linhas.join('\n')}\n\n${mensagemBase}`
    });
  }
  return slides;
}
