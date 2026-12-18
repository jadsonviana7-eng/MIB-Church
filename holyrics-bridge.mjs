/**
 * Ponte Local MIB Church <-> Holyrics API Server + Ponte Nuvem (Supabase Realtime)
 * - Resolve CORS e Private Network Access entre https://mib-church.vercel.app e o Holyrics local.
 * - Salva artes HD (1920x1200) diretamente na pasta media/image/mib-church do Holyrics para ShowImage.
 * - Permite controle remoto pelo celular (Repertório, Artes HD, Textos e Fechar Tela) com economia máxima no Supabase.
 * Dependência externa única: @supabase/supabase-js (já instalada no projeto).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadEnvFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return;
    const content = fs.readFileSync(filePath, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // ignora erro de leitura opcional de .env
  }
}

loadEnvFile(path.join(__dirname, '.env.local'));
loadEnvFile(path.join(__dirname, '.env'));

const BRIDGE_PORT = Number(process.env.HOLYRICS_BRIDGE_PORT || 3131);
const DEFAULT_HOLYRICS_URL = (process.env.HOLYRICS_LOCAL_URL || 'http://127.0.0.1:8091').replace(/\/+$/, '');
const LOCAL_CFG_PATH = path.join(__dirname, '.holyrics-bridge-config.json');
const BRIDGE_TABLE = 'holyrics_bridge_mib';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  '';
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

let isProcessingCloudCmd = false;
let ultimoStatusSync = { assinatura: '', ts: 0 };

function lerConfigLocalDisco() {
  try {
    if (!fs.existsSync(LOCAL_CFG_PATH)) return {};
    const parsed = JSON.parse(fs.readFileSync(LOCAL_CFG_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function salvarConfigLocalDisco({ holyricsUrl, token, imageDir }) {
  if (!token) return;
  try {
    const atual = lerConfigLocalDisco();
    const proximo = {
      holyricsUrl: String(holyricsUrl || atual.holyricsUrl || DEFAULT_HOLYRICS_URL).replace(/\/+$/, ''),
      token: String(token || atual.token || '').trim(),
      imageDir: String(imageDir ?? atual.imageDir ?? '').trim(),
      updatedAt: new Date().toISOString()
    };
    if (
      atual.holyricsUrl === proximo.holyricsUrl &&
      atual.token === proximo.token &&
      atual.imageDir === proximo.imageDir
    ) {
      return;
    }
    fs.writeFileSync(LOCAL_CFG_PATH, JSON.stringify(proximo, null, 2), 'utf8');
  } catch {
    // não bloqueia operação principal se disco estiver protegido
  }
}

function obterCredenciaisLocaisEfetivas() {
  const disco = lerConfigLocalDisco();
  return {
    holyricsUrl: String(process.env.HOLYRICS_LOCAL_URL || disco.holyricsUrl || DEFAULT_HOLYRICS_URL).replace(/\/+$/, ''),
    token: String(process.env.HOLYRICS_API_TOKEN || disco.token || '').trim(),
    imageDir: String(process.env.HOLYRICS_MEDIA_IMAGE_DIR || disco.imageDir || '').trim()
  };
}

function detectarPastaImagensHolyrics(pastaCustom = '') {
  const candidatas = [
    pastaCustom,
    process.env.HOLYRICS_MEDIA_IMAGE_DIR,
    lerConfigLocalDisco().imageDir,
    'C:\\Holyrics\\Holyrics\\files\\media\\image',
    'C:\\Holyrics\\files\\media\\image',
    'D:\\Holyrics\\Holyrics\\files\\media\\image',
    'D:\\Holyrics\\files\\media\\image'
  ].filter(Boolean);

  for (const dir of candidatas) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {
      // ignora caminho inacessível
    }
  }
  return '';
}

function aplicarHeadersCors(res, reqOrigin = '*') {
  res.setHeader('Access-Control-Allow-Origin', reqOrigin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Holyrics-Url, X-Holyrics-Token, X-Holyrics-Image-Dir'
  );
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Vary', 'Origin');
}

function lerCorpoJson(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let tamanho = 0;
    req.on('data', (chunk) => {
      tamanho += chunk.length;
      if (tamanho > maxBytes) {
        reject(new Error('Payload muito grande.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON inválido na requisição.'));
      }
    });
    req.on('error', reject);
  });
}

function validarDestinoLocalSeguro(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)
    );
  } catch {
    return false;
  }
}

async function encaminharParaHolyrics(baseHolyrics, action, token, payload) {
  const destino = `${baseHolyrics}/api/${encodeURIComponent(action)}?token=${encodeURIComponent(token)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(destino, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
      signal: controller.signal
    });
    const texto = await resp.text();
    return { status: resp.status, texto };
  } finally {
    clearTimeout(timeout);
  }
}

async function chamarHolyricsJsonLocal(action, payload = {}, cfgOverride = {}) {
  const base = obterCredenciaisLocaisEfetivas();
  const holyricsUrl = String(cfgOverride.holyricsUrl || base.holyricsUrl).replace(/\/+$/, '');
  const token = String(cfgOverride.token || base.token || '').trim();

  if (!validarDestinoLocalSeguro(holyricsUrl)) {
    throw new Error('URL do Holyrics deve ser localhost ou IP da rede local.');
  }
  if (!token) {
    throw new Error(
      'Token do Holyrics ainda não foi salvo no PC da projeção. Abra o MIB Church no computador da projeção e clique 1 vez em "Salvar e Testar Conexão".'
    );
  }

  const { status, texto } = await encaminharParaHolyrics(holyricsUrl, action, token, payload);
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    json = null;
  }

  if (status < 200 || status >= 300 || json?.ok === false || json?.status === 'error') {
    const errMsg = String(json?.error || json?.message || `Holyrics retornou HTTP ${status}`);
    if (/unauthorized\s*action/i.test(errMsg)) {
      throw new Error(
        `Ação "${action}" não autorizada no Token do Holyrics. Em "Gerenciar permissões – API Server", marque "${action}" na coluna Local.`
      );
    }
    throw new Error(errMsg);
  }
  return json || { status: 'ok' };
}

function normalizarTituloMusica(texto) {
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

function corresponderMusicasRepertorio(musicasRepertorio = [], musicasHolyrics = []) {
  const indexHolyrics = (musicasHolyrics || []).map((h) => ({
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
      const exatos = indexHolyrics.filter((h) => h._normTitle === normT);
      if (exatos.length === 1) {
        match = exatos[0];
      } else if (exatos.length > 1) {
        match = exatos.find((h) => normA && h._normArtist.includes(normA)) || exatos[0];
      }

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
      titulo,
      artista,
      holyricsId: match ? String(match.id) : '',
      holyricsTitulo: match ? match.title : '',
      holyricsArtista: match ? (match.artist || match.author || '') : ''
    };
  });
}

function salvarEProjetarImagemLocal({ fileName = 'arte-mib.png', imageBase64 = '', imageDir = '', holyricsUrl, token }) {
  const nomeSeguro = path.basename(String(fileName || 'arte-mib.png')).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!/\.(png|jpg|jpeg)$/i.test(nomeSeguro)) {
    throw new Error('Formato de imagem inválido (use PNG ou JPG).');
  }

  const rawB64 = String(imageBase64 || '').replace(/^data:image\/\w+;base64,/i, '').trim();
  if (!rawB64) {
    throw new Error('Conteúdo da imagem não informado.');
  }

  const pastaBaseImg = detectarPastaImagensHolyrics(imageDir);
  if (!pastaBaseImg) {
    throw new Error(
      'Pasta de imagens do Holyrics (files\\media\\image) não encontrada. Informe o caminho nas configurações da integração.'
    );
  }

  const pastaDestino = path.join(pastaBaseImg, 'mib-church');
  fs.mkdirSync(pastaDestino, { recursive: true });
  const caminhoArquivo = path.join(pastaDestino, nomeSeguro);
  fs.writeFileSync(caminhoArquivo, Buffer.from(rawB64, 'base64'));

  const arquivoRelativo = `mib-church/${nomeSeguro}`;
  return chamarHolyricsJsonLocal('ShowImage', { file: arquivoRelativo }, { holyricsUrl, token }).then((res) => ({
    ...res,
    file: arquivoRelativo
  }));
}

async function verificarStatusHolyricsLocal() {
  const creds = obterCredenciaisLocaisEfetivas();
  const pastaImg = detectarPastaImagensHolyrics(creds.imageDir);
  if (!creds.token) {
    return {
      holyricsConectado: false,
      pastaImg,
      musicasQtd: 0
    };
  }
  try {
    const res = await chamarHolyricsJsonLocal('GetSongs', { fields: 'id' });
    const qtd = Array.isArray(res?.data) ? res.data.length : 0;
    return {
      holyricsConectado: true,
      pastaImg,
      musicasQtd: qtd
    };
  } catch {
    try {
      await chamarHolyricsJsonLocal('GetTokenInfo', {});
      return {
        holyricsConectado: true,
        pastaImg,
        musicasQtd: 0
      };
    } catch {
      return {
        holyricsConectado: false,
        pastaImg,
        musicasQtd: 0
      };
    }
  }
}

async function syncBridgeStatusToSupabase({ force = false, statusOverride = null } = {}) {
  if (!supabase) return;
  try {
    const check = statusOverride === 'offline'
      ? { holyricsConectado: false, pastaImg: detectarPastaImagensHolyrics(), musicasQtd: 0 }
      : await verificarStatusHolyricsLocal();

    const status = statusOverride || 'online';
    const assinatura = `${status}|${check.holyricsConectado}|${check.pastaImg || ''}|${check.musicasQtd}`;
    const elapsed = Date.now() - ultimoStatusSync.ts;

    if (!force && assinatura === ultimoStatusSync.assinatura && elapsed < 10 * 60 * 1000) {
      return;
    }

    const { error } = await supabase
      .from(BRIDGE_TABLE)
      .update({
        status,
        holyrics_conectado: check.holyricsConectado,
        pasta_imagens_detectada: check.pastaImg || null,
        musicas_qtd: check.musicasQtd || 0,
        updated_at: new Date().toISOString()
      })
      .eq('id', 1);

    if (!error) {
      ultimoStatusSync = { assinatura, ts: Date.now() };
    }
  } catch {
    // falha silenciosa para não interromper operação local
  }
}

async function executarComandoRemotoHolyrics(cmd) {
  const action = String(cmd?.action || '').trim();

  if (action === 'ping') {
    const check = await verificarStatusHolyricsLocal();
    return {
      ok: true,
      holyricsConectado: check.holyricsConectado,
      pastaImagens: check.pastaImg || null,
      musicasQtd: check.musicasQtd || 0
    };
  }

  if (action === 'sync-repertorio') {
    const musicasRepertorio = Array.isArray(cmd?.musicas) ? cmd.musicas : [];
    if (musicasRepertorio.length === 0) {
      throw new Error('Repertório vazio: nenhuma música informada.');
    }

    const songsRes = await chamarHolyricsJsonLocal('GetSongs', { fields: 'id,title,artist,author,key' });
    const musicasHolyrics = Array.isArray(songsRes?.data) ? songsRes.data : [];
    const matches = corresponderMusicasRepertorio(musicasRepertorio, musicasHolyrics);

    const idsParaEnviar = matches.filter((m) => m.holyricsId).map((m) => m.holyricsId);
    const naoEncontradas = matches.filter((m) => !m.holyricsId).map((m) => m.titulo);
    const enviadasNomes = matches.filter((m) => m.holyricsId).map((m) => m.holyricsTitulo || m.titulo);

    if (idsParaEnviar.length === 0) {
      throw new Error(
        `Nenhuma das ${musicasRepertorio.length} música(s) do repertório foi encontrada automaticamente no catálogo do Holyrics (${musicasHolyrics.length} músicas).`
      );
    }

    await chamarHolyricsJsonLocal('AddLyricsToPlaylist', { ids: idsParaEnviar });

    return {
      ok: true,
      totalRepertorio: musicasRepertorio.length,
      totalEnviadas: idsParaEnviar.length,
      enviadas: enviadasNomes,
      naoEncontradas
    };
  }

  if (action === 'show-quick-presentation') {
    const slides = Array.isArray(cmd?.slides) && cmd.slides.length > 0 ? cmd.slides : null;
    const text = String(cmd?.text || '').trim();
    const payload = slides ? { slides } : { text };
    if (!payload.slides && !payload.text) {
      throw new Error('Nenhum slide ou texto informado para projeção.');
    }
    await chamarHolyricsJsonLocal('ShowQuickPresentation', payload);
    return { ok: true };
  }

  if (action === 'show-image') {
    const res = await salvarEProjetarImagemLocal({
      fileName: cmd?.fileName || 'arte-mib.jpg',
      imageBase64: cmd?.imageBase64 || '',
      imageDir: cmd?.imageDir || ''
    });
    return { ok: true, file: res.file };
  }

  if (action === 'close-presentation') {
    await chamarHolyricsJsonLocal('CloseCurrentPresentation', {});
    return { ok: true };
  }

  throw new Error(`Ação remota desconhecida: ${action}`);
}

async function pollSupabaseHolyricsCommands() {
  if (!supabase || isProcessingCloudCmd) return;
  isProcessingCloudCmd = true;

  try {
    // Check ultraleve (~4 bytes): só baixa pending_cmd completo quando há comando 'pending'
    const { data: checkRow, error: checkErr } = await supabase
      .from(BRIDGE_TABLE)
      .select('id')
      .eq('id', 1)
      .eq('pending_cmd->>status', 'pending')
      .maybeSingle();

    if (checkErr || !checkRow) return;

    const { data: row, error } = await supabase
      .from(BRIDGE_TABLE)
      .select('id, pending_cmd')
      .eq('id', 1)
      .maybeSingle();

    if (error || !row?.pending_cmd) return;
    const cmd = row.pending_cmd;
    if (!cmd || cmd.status !== 'pending') return;

    if (cmd.createdAt && Date.now() - cmd.createdAt > 90000) {
      const { imageBase64: _drop, ...cmdSemImg } = cmd;
      await supabase
        .from(BRIDGE_TABLE)
        .update({
          pending_cmd: { ...cmdSemImg, status: 'error', error: 'Tempo limite excedido (90s).' },
          updated_at: new Date().toISOString()
        })
        .eq('id', 1);
      return;
    }

    console.log(`[Ponte Nuvem Holyrics] Executando comando remoto: ${cmd.action}`);

    const { imageBase64: _imgRemoved, musicas: _musicasRemoved, slides: _slidesRemoved, ...cmdResumo } = cmd;
    let updatedCmd;
    try {
      const result = await executarComandoRemotoHolyrics(cmd);
      updatedCmd = {
        ...cmdResumo,
        status: 'done',
        result,
        finishedAt: Date.now()
      };
    } catch (err) {
      updatedCmd = {
        ...cmdResumo,
        status: 'error',
        error: err?.message || String(err),
        finishedAt: Date.now()
      };
    }

    await supabase
      .from(BRIDGE_TABLE)
      .update({
        pending_cmd: updatedCmd,
        updated_at: new Date().toISOString()
      })
      .eq('id', 1);

    syncBridgeStatusToSupabase({ force: false });
  } catch (err) {
    console.warn('[Ponte Nuvem Holyrics] Erro no processamento:', err?.message || err);
  } finally {
    isProcessingCloudCmd = false;
  }
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '*';
  aplicarHeadersCors(res, origin);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${BRIDGE_PORT}`);

  if (req.method === 'GET' && (reqUrl.pathname === '/' || reqUrl.pathname === '/ping')) {
    const pastaImg = detectarPastaImagensHolyrics();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      servico: 'MIB Church - Ponte Holyrics',
      porta: BRIDGE_PORT,
      holyrics_padrao: DEFAULT_HOLYRICS_URL,
      pasta_imagens_detectada: pastaImg || null,
      ponte_nuvem_ativa: Boolean(supabase)
    }));
    return;
  }

  const baseHolyrics = String(req.headers['x-holyrics-url'] || DEFAULT_HOLYRICS_URL).replace(/\/+$/, '');
  const token = String(req.headers['x-holyrics-token'] || reqUrl.searchParams.get('token') || '').trim();

  // Salva imagem gerada (PNG/JPG) em <media/image>/mib-church/ e dispara ShowImage no Holyrics
  if (req.method === 'POST' && reqUrl.pathname === '/holyrics-show-image') {
    if (!validarDestinoLocalSeguro(baseHolyrics)) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'URL do Holyrics deve ser localhost ou IP da rede local.' }));
      return;
    }
    if (!token) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Token da API do Holyrics não informado.' }));
      return;
    }

    try {
      const body = await lerCorpoJson(req);
      const pastaCustom = String(req.headers['x-holyrics-image-dir'] || body?.imageDir || '').trim();
      salvarConfigLocalDisco({ holyricsUrl: baseHolyrics, token, imageDir: pastaCustom });

      const out = await salvarEProjetarImagemLocal({
        fileName: body?.fileName || 'arte-mib.png',
        imageBase64: body?.imageBase64 || '',
        imageDir: pastaCustom,
        holyricsUrl: baseHolyrics,
        token
      });

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(out));
      return;
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        ok: false,
        error: `Falha ao salvar/projetar imagem no Holyrics: ${err?.message || err}`
      }));
      return;
    }
  }

  // Proxy padrão: POST /holyrics/{Action}
  const match = reqUrl.pathname.match(/^\/holyrics\/([A-Za-z0-9_]+)$/);
  if (req.method === 'POST' && match) {
    const action = match[1];

    if (!validarDestinoLocalSeguro(baseHolyrics)) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'URL do Holyrics deve ser localhost ou IP da rede local.' }));
      return;
    }
    if (!token) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Token da API do Holyrics não informado.' }));
      return;
    }

    try {
      const payload = await lerCorpoJson(req);
      const { status, texto } = await encaminharParaHolyrics(baseHolyrics, action, token, payload);
      if (status >= 200 && status < 300) {
        const pastaCustom = String(req.headers['x-holyrics-image-dir'] || '').trim();
        salvarConfigLocalDisco({ holyricsUrl: baseHolyrics, token, imageDir: pastaCustom });
        syncBridgeStatusToSupabase({ force: false });
      }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(texto || JSON.stringify({ status: status >= 200 && status < 300 ? 'ok' : 'error' }));
      return;
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        ok: false,
        error: `Falha ao conectar ao Holyrics em ${baseHolyrics}: ${err?.message || err}`
      }));
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: false, error: 'Rota não encontrada na Ponte Holyrics.' }));
});

const imgDetectada = detectarPastaImagensHolyrics();
server.on('error', (err) => {
  if (err?.code === 'EADDRINUSE') {
    console.log(`[MIB Church] Ponte Holyrics já está ativa na porta ${BRIDGE_PORT}.`);
    process.exit(0);
  }
  throw err;
});

server.listen(BRIDGE_PORT, '0.0.0.0', () => {
  console.log(`\n[MIB Church] Ponte Holyrics ativa em http://127.0.0.1:${BRIDGE_PORT}`);
  console.log(`Destino padrão do Holyrics: ${DEFAULT_HOLYRICS_URL}`);
  console.log(`Pasta de imagens: ${imgDetectada || 'Não detectada automaticamente (use HOLYRICS_MEDIA_IMAGE_DIR ou configure no painel)'}`);
  console.log(`Ponte Nuvem (Celular -> PC via Supabase): ${supabase ? 'ATIVA (Realtime + Economia de Egress)' : 'INATIVA (configure VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local)'}`);
  console.log('Mantenha esta janela aberta durante o culto para sincronizar músicas, artes e projeções.\n');

  if (supabase) {
    try {
      supabase
        .channel('mib-holyrics-bridge')
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: BRIDGE_TABLE, filter: 'id=eq.1' },
          () => {
            pollSupabaseHolyricsCommands();
          }
        )
        .subscribe();
    } catch {
      // fallback de intervalo abaixo cobre eventuais indisponibilidades do WebSocket
    }

    // Fallback leve (consulta apenas id quando há comando pendente) + heartbeat esparso (10 min)
    setInterval(pollSupabaseHolyricsCommands, 30000);
    setInterval(() => syncBridgeStatusToSupabase({ force: false }), 10 * 60 * 1000);
    syncBridgeStatusToSupabase({ force: true });
    pollSupabaseHolyricsCommands();
  }
});

async function encerrarComSeguranca() {
  if (supabase) {
    await Promise.race([
      syncBridgeStatusToSupabase({ force: true, statusOverride: 'offline' }),
      new Promise((resolve) => setTimeout(resolve, 1500))
    ]);
  }
  process.exit(0);
}

process.on('SIGINT', encerrarComSeguranca);
process.on('SIGTERM', encerrarComSeguranca);
