import QRCode from 'qrcode';

const WIDTH = 1920;
const HEIGHT = 1200;

let _logoCachePromise = null;

function carregarLogoIgreja(url = '/logo-mib-mundau.png') {
  if (_logoCachePromise) return _logoCachePromise;
  _logoCachePromise = carregarImagemSegura(url);
  return _logoCachePromise;
}

/**
 * Carrega imagem sem contaminar (tainted) o canvas para exportação toDataURL('image/png').
 */
function carregarImagemSegura(url) {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Redimensiona e comprime um arquivo de imagem enviado do PC para 1920x1200 JPEG leve (~250KB)
 * para armazenamento seguro no localStorage sem consumir espaço/tráfego do Supabase.
 */
export function comprimirImagemFundo1920x1200(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Nenhum arquivo selecionado.'));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        const ctx = canvas.getContext('2d');
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const scale = Math.max(WIDTH / iw, HEIGHT / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(img, (WIDTH - dw) / 2, (HEIGHT - dh) / 2, dw, dh);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => reject(new Error('Não foi possível ler a imagem enviada.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Falha ao abrir arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

function desenharFundoPersonalizado(ctx, fundoImg, overlayOpacidade = 0.22) {
  if (!fundoImg || !(fundoImg.naturalWidth || fundoImg.width)) return false;
  const iw = fundoImg.naturalWidth || fundoImg.width;
  const ih = fundoImg.naturalHeight || fundoImg.height;
  const scale = Math.max(WIDTH / iw, HEIGHT / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(fundoImg, (WIDTH - dw) / 2, (HEIGHT - dh) / 2, dw, dh);

  const op = Math.max(0, Math.min(0.75, Number(overlayOpacidade) || 0));
  if (op > 0) {
    ctx.fillStyle = `rgba(5, 10, 24, ${op})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  return true;
}

function desenharRetanguloArredondado(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function ajustarTextoLinhaUnica(ctx, texto, maxWidth) {
  const str = String(texto || '').trim();
  if (!str) return '';
  if (ctx.measureText(str).width <= maxWidth) return str;
  let cut = str;
  while (cut.length > 3 && ctx.measureText(`${cut}...`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

function desenharTextoQuebrado(ctx, texto, x, y, maxWidth, lineHeight, maxLines = 3) {
  const palavras = String(texto || '').trim().split(/\s+/);
  const linhas = [];
  let atual = '';

  for (const palavra of palavras) {
    const teste = atual ? `${atual} ${palavra}` : palavra;
    if (ctx.measureText(teste).width <= maxWidth) {
      atual = teste;
    } else {
      if (atual) linhas.push(atual);
      atual = palavra;
      if (linhas.length >= maxLines) break;
    }
  }
  if (atual && linhas.length < maxLines) {
    linhas.push(atual);
  }

  linhas.forEach((linha, idx) => {
    ctx.fillText(linha, x, y + idx * lineHeight);
  });

  return linhas.length * lineHeight;
}

function formatarDataNascimentoExtenso(dataNasc) {
  const partes = String(dataNasc || '').split('-');
  if (partes.length !== 3) return '';
  const meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  const dia = Number(partes[2]);
  const mesIdx = Number(partes[1]) - 1;
  const mesNome = meses[mesIdx] || partes[1];
  return `${String(dia).padStart(2, '0')} de ${mesNome} (${partes[2]}/${partes[1]})`;
}

function desenharCabecalhoComLogo(
  ctx,
  logo,
  { badgeTexto, corBadgeBg, corBadgeBorda, corBadgeTexto, nomeIgreja = 'MIB CHURCH', x = 96, y = 66, w = WIDTH - 192 }
) {
  if (logo) {
    const maxH = 74;
    const scale = maxH / (logo.naturalHeight || logo.height || 100);
    const drawW = (logo.naturalWidth || logo.width || 100) * scale;
    ctx.drawImage(logo, x, y, drawW, maxH);
    ctx.fillStyle = 'rgba(255,255,255,0.90)';
    ctx.font = '800 22px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(nomeIgreja.toUpperCase(), x + drawW + 22, y + 45);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '800 26px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(nomeIgreja.toUpperCase(), x, y + 45);
  }

  ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
  const badgeW = Math.max(260, ctx.measureText(badgeTexto.toUpperCase()).width + 64);
  const badgeX = x + w - badgeW;
  const badgeY = y + 10;

  desenharRetanguloArredondado(ctx, badgeX, badgeY, badgeW, 54, 27);
  ctx.fillStyle = corBadgeBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = corBadgeBorda;
  ctx.stroke();

  ctx.fillStyle = corBadgeTexto;
  ctx.textAlign = 'center';
  ctx.fillText(badgeTexto.toUpperCase(), badgeX + badgeW / 2, badgeY + 34);
}

function desenharBokehCelebrativo(ctx, corA, corB) {
  const orbes = [
    [160, 210, 48, corA], [310, 140, 24, corB], [1740, 200, 56, corA], [1640, 320, 26, corB],
    [150, 960, 52, corB], [290, 1060, 28, corA], [1760, 980, 62, corA], [1610, 1080, 24, corB],
    [960, 105, 16, corA], [500, 1100, 20, corB], [1420, 1110, 22, corA], [1220, 130, 14, corB]
  ];
  for (const [bx, by, r, cor] of orbes) {
    const g = ctx.createRadialGradient(bx, by, 2, bx, by, r);
    g.addColorStop(0, cor);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function desenharCantoneirasElegantes(ctx, x, y, w, h, cor) {
  const len = 46;
  ctx.strokeStyle = cor;
  ctx.lineWidth = 3;

  // Top-Left
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.stroke();

  // Top-Right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  ctx.stroke();

  // Bottom-Left
  ctx.beginPath();
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  ctx.stroke();

  // Bottom-Right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
}

function desenharAvatarCircular(ctx, img, cx, cy, raio, nomeFallback = 'M', corAnel = '#fbbf24', corAura = 'rgba(251, 191, 36, 0.42)') {
  const aura = ctx.createRadialGradient(cx, cy, raio * 0.72, cx, cy, raio + 52);
  aura.addColorStop(0, corAura);
  aura.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, raio + 52, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, raio, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (img && (img.naturalWidth || img.width)) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const size = raio * 2;
    const scale = Math.max(size / iw, size / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = cx - dw / 2;
    const dy = cy - dh * 0.42;
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    const grad = ctx.createLinearGradient(cx - raio, cy - raio, cx + raio, cy + raio);
    grad.addColorStop(0, '#1e3a8a');
    grad.addColorStop(1, '#312e81');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - raio, cy - raio, raio * 2, raio * 2);

    const iniciais = String(nomeFallback || 'M')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join('');
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.font = `900 ${Math.round(raio * 0.72)}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText(iniciais || 'M', cx, cy + raio * 0.25);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, raio + 6, 0, Math.PI * 2);
  ctx.strokeStyle = corAnel;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, raio + 18, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

const TEMAS_CARTAO_ANIVERSARIO = {
  dourado: {
    bg0: '#040917',
    bg1: '#0f1d45',
    bg2: '#1d103c',
    glowCentro: 'rgba(245, 158, 11, 0.22)',
    glowCanto: 'rgba(236, 72, 153, 0.16)',
    bokehA: 'rgba(251, 191, 36, 0.28)',
    bokehB: 'rgba(244, 114, 182, 0.20)',
    cardBorda: 'rgba(251, 191, 36, 0.42)',
    cantoneira: 'rgba(253, 230, 138, 0.65)',
    titulo0: '#fef3c7',
    titulo1: '#fbbf24',
    titulo2: '#f472b6',
    anel: '#fbbf24',
    aura: 'rgba(251, 191, 36, 0.44)',
    pillBg: 'rgba(251, 191, 36, 0.20)',
    pillBorda: 'rgba(251, 191, 36, 0.60)',
    pillTexto: '#fde68a'
  },
  rose: {
    bg0: '#1f0718',
    bg1: '#4c0519',
    bg2: '#2e1065',
    glowCentro: 'rgba(244, 114, 182, 0.24)',
    glowCanto: 'rgba(251, 191, 36, 0.16)',
    bokehA: 'rgba(251, 113, 133, 0.30)',
    bokehB: 'rgba(253, 230, 138, 0.22)',
    cardBorda: 'rgba(251, 113, 133, 0.45)',
    cantoneira: 'rgba(254, 205, 211, 0.65)',
    titulo0: '#fff1f2',
    titulo1: '#fda4af',
    titulo2: '#fde68a',
    anel: '#fb7185',
    aura: 'rgba(244, 114, 182, 0.42)',
    pillBg: 'rgba(244, 63, 94, 0.24)',
    pillBorda: 'rgba(251, 113, 133, 0.60)',
    pillTexto: '#fecdd3'
  },
  celestial: {
    bg0: '#041226',
    bg1: '#0e295c',
    bg2: '#083344',
    glowCentro: 'rgba(56, 189, 248, 0.24)',
    glowCanto: 'rgba(251, 191, 36, 0.16)',
    bokehA: 'rgba(125, 211, 252, 0.28)',
    bokehB: 'rgba(253, 230, 138, 0.22)',
    cardBorda: 'rgba(125, 211, 252, 0.42)',
    cantoneira: 'rgba(186, 230, 253, 0.65)',
    titulo0: '#f0f9ff',
    titulo1: '#7dd3fc',
    titulo2: '#fde68a',
    anel: '#38bdf8',
    aura: 'rgba(56, 189, 248, 0.42)',
    pillBg: 'rgba(14, 165, 233, 0.24)',
    pillBorda: 'rgba(125, 211, 252, 0.60)',
    pillTexto: '#bae6fd'
  }
};

/**
 * Cartão Especial de Aniversário Full HD (1920x1200) — "1 por vez"
 */
export async function gerarArteAniversarianteIndividual({
  pessoa,
  titulo = 'FELIZ ANIVERSÁRIO!',
  mensagem = 'Que o Senhor te abençoe e te guarde todos os dias da sua vida!',
  tema = 'dourado',
  fundoUrl = '',
  overlayOpacidade = 0.18,
  nomeIgreja = 'MIB Church'
} = {}) {
  const pal = TEMAS_CARTAO_ANIVERSARIO[tema] || TEMAS_CARTAO_ANIVERSARIO.dourado;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const [logo, fotoImg, fundoImg] = await Promise.all([
    carregarLogoIgreja(),
    carregarImagemSegura(pessoa?.foto_url),
    carregarImagemSegura(fundoUrl)
  ]);

  const cardX = 110;
  const cardY = 82;
  const cardW = WIDTH - 220;
  const cardH = HEIGHT - 164;

  const usouFundoCustom = desenharFundoPersonalizado(ctx, fundoImg, overlayOpacidade);
  if (!usouFundoCustom) {
    // Fundo rico degradê padrão
    const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bg.addColorStop(0, pal.bg0);
    bg.addColorStop(0.5, pal.bg1);
    bg.addColorStop(1, pal.bg2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow1 = ctx.createRadialGradient(WIDTH / 2, 520, 40, WIDTH / 2, 520, 660);
    glow1.addColorStop(0, pal.glowCentro);
    glow1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow2 = ctx.createRadialGradient(1660, 960, 20, 1660, 960, 640);
    glow2.addColorStop(0, pal.glowCanto);
    glow2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    desenharBokehCelebrativo(ctx, pal.bokehA, pal.bokehB);

    desenharRetanguloArredondado(ctx, cardX, cardY, cardW, cardH, 42);
    ctx.fillStyle = 'rgba(10, 18, 42, 0.56)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = pal.cardBorda;
    ctx.stroke();

    desenharRetanguloArredondado(ctx, cardX + 22, cardY + 22, cardW - 44, cardH - 44, 30);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    desenharCantoneirasElegantes(ctx, cardX + 38, cardY + 38, cardW - 76, cardH - 76, pal.cantoneira);
  }

  desenharCabecalhoComLogo(ctx, logo, {
    badgeTexto: 'Cartão de Aniversário',
    corBadgeBg: pal.pillBg,
    corBadgeBorda: pal.pillBorda,
    corBadgeTexto: pal.pillTexto,
    nomeIgreja,
    x: cardX + 64,
    y: cardY + 52,
    w: cardW - 128
  });

  // 1. "FELIZ ANIVERSÁRIO!" acima
  const titleGrad = ctx.createLinearGradient(WIDTH / 2 - 440, 220, WIDTH / 2 + 440, 310);
  titleGrad.addColorStop(0, pal.titulo0);
  titleGrad.addColorStop(0.5, pal.titulo1);
  titleGrad.addColorStop(1, pal.titulo2);
  ctx.fillStyle = titleGrad;
  ctx.textAlign = 'center';
  ctx.font = '900 78px "Segoe UI", Arial, sans-serif';
  ctx.fillText(ajustarTextoLinhaUnica(ctx, titulo.toUpperCase(), cardW - 180), WIDTH / 2, 294);

  // Linha divisória suave acima da foto
  const lineG = ctx.createLinearGradient(WIDTH / 2 - 220, 0, WIDTH / 2 + 220, 0);
  lineG.addColorStop(0, 'rgba(255,255,255,0)');
  lineG.addColorStop(0.5, pal.anel);
  lineG.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = lineG;
  ctx.fillRect(WIDTH / 2 - 220, 318, 440, 3);

  // 2. Foto (avatar) GRANDE no centro da tela
  desenharAvatarCircular(ctx, fotoImg, WIDTH / 2, 550, 200, pessoa?.nome || 'M', pal.anel, pal.aura);

  // 3. Nome grande abaixo da foto
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 66px "Segoe UI", Arial, sans-serif';
  ctx.fillText(ajustarTextoLinhaUnica(ctx, pessoa?.nome || '', cardW - 140), WIDTH / 2, 848);

  // 4. Data de nascimento abaixo do nome
  const dataNascFmt = formatarDataNascimentoExtenso(pessoa?.data_nascimento) || 'Hoje!';
  ctx.font = '800 32px "Segoe UI", Arial, sans-serif';
  const pillW = Math.max(380, ctx.measureText(dataNascFmt).width + 84);
  const pillH = 64;
  const pillX = (WIDTH - pillW) / 2;
  const pillY = 878;

  desenharRetanguloArredondado(ctx, pillX, pillY, pillW, pillH, 32);
  ctx.fillStyle = pal.pillBg;
  ctx.fill();
  ctx.strokeStyle = pal.pillBorda;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = pal.pillTexto;
  ctx.textAlign = 'center';
  ctx.fillText(dataNascFmt, WIDTH / 2, pillY + 43);

  // 5. Mensagem de bênção na base do cartão
  ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
  ctx.textAlign = 'center';
  ctx.font = 'italic 600 30px "Segoe UI", Arial, sans-serif';
  desenharTextoQuebrado(ctx, mensagem, WIDTH / 2, 1005, cardW - 220, 40, 2);

  return canvas.toDataURL('image/png');
}

/**
 * Arte 1920x1200 — Aniversariantes agrupados (até 6 por tela)
 */
export async function gerarArteAniversariantes({
  aniversariantes = [],
  titulo = 'FELIZ ANIVERSÁRIO!',
  mensagem = 'Que o Senhor te abençoe e te guarde todos os dias da sua vida!',
  tema = 'dourado',
  fundoUrl = '',
  overlayOpacidade = 0.22,
  nomeIgreja = 'MIB Church'
} = {}) {
  if (aniversariantes.length === 1) {
    return gerarArteAniversarianteIndividual({
      pessoa: aniversariantes[0],
      titulo,
      mensagem,
      tema,
      fundoUrl,
      overlayOpacidade,
      nomeIgreja
    });
  }

  const pal = TEMAS_CARTAO_ANIVERSARIO[tema] || TEMAS_CARTAO_ANIVERSARIO.dourado;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const [logo, fundoImg] = await Promise.all([
    carregarLogoIgreja(),
    carregarImagemSegura(fundoUrl)
  ]);

  const usouFundoCustom = desenharFundoPersonalizado(ctx, fundoImg, overlayOpacidade);
  if (!usouFundoCustom) {
    const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bg.addColorStop(0, pal.bg0);
    bg.addColorStop(0.5, pal.bg1);
    bg.addColorStop(1, pal.bg2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow1 = ctx.createRadialGradient(340, 260, 20, 340, 260, 680);
    glow1.addColorStop(0, pal.glowCentro);
    glow1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow2 = ctx.createRadialGradient(1580, 940, 20, 1580, 940, 680);
    glow2.addColorStop(0, pal.glowCanto);
    glow2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    desenharRetanguloArredondado(ctx, 44, 40, WIDTH - 88, HEIGHT - 80, 36);
    ctx.strokeStyle = pal.cardBorda;
    ctx.lineWidth = 2;
    ctx.stroke();

    desenharBokehCelebrativo(ctx, pal.bokehA, pal.bokehB);
  }

  desenharCabecalhoComLogo(ctx, logo, {
    badgeTexto: 'Celebração da Vida',
    corBadgeBg: pal.pillBg,
    corBadgeBorda: pal.pillBorda,
    corBadgeTexto: pal.pillTexto,
    nomeIgreja,
    x: usouFundoCustom ? 150 : 96,
    y: usouFundoCustom ? 116 : 66,
    w: usouFundoCustom ? WIDTH - 300 : WIDTH - 192
  });

  const titleGrad = ctx.createLinearGradient(WIDTH / 2 - 420, 190, WIDTH / 2 + 420, 280);
  titleGrad.addColorStop(0, pal.titulo0);
  titleGrad.addColorStop(0.5, pal.titulo1);
  titleGrad.addColorStop(1, pal.titulo2);
  ctx.fillStyle = titleGrad;
  ctx.textAlign = 'center';
  ctx.font = '900 78px "Segoe UI", Arial, sans-serif';
  ctx.fillText(ajustarTextoLinhaUnica(ctx, titulo.toUpperCase(), WIDTH - 220), WIDTH / 2, 245);

  const divGrad = ctx.createLinearGradient(WIDTH / 2 - 180, 0, WIDTH / 2 + 180, 0);
  divGrad.addColorStop(0, 'rgba(255,255,255,0)');
  divGrad.addColorStop(0.5, pal.anel);
  divGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(WIDTH / 2 - 180, 275, 360, 3);

  const lista = aniversariantes.slice(0, 6);
  const emDuasColunas = lista.length > 3;
  const areaTop = 335;
  const areaH = 620;
  const linhasQtd = emDuasColunas ? Math.ceil(lista.length / 2) : Math.max(1, lista.length);
  const cardH = Math.min(168, Math.floor((areaH - (linhasQtd - 1) * 26) / linhasQtd));
  const totalBlockH = linhasQtd * cardH + (linhasQtd - 1) * 26;
  const startY = areaTop + (areaH - totalBlockH) / 2;

  lista.forEach((p, idx) => {
    const col = emDuasColunas ? idx % 2 : 0;
    const row = emDuasColunas ? Math.floor(idx / 2) : idx;
    const cardW = emDuasColunas ? 790 : 1220;
    const startX = emDuasColunas ? (WIDTH - (cardW * 2 + 34)) / 2 : (WIDTH - cardW) / 2;
    const cx = startX + col * (cardW + 34);
    const cy = startY + row * (cardH + 26);

    desenharRetanguloArredondado(ctx, cx, cy, cardW, cardH, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = pal.cardBorda;
    ctx.stroke();

    const partes = String(p.data_nascimento || '').split('-');
    const dataStr = partes.length === 3 ? `${partes[2]}/${partes[1]}` : 'HOJE';

    const pillW = 140;
    const pillH = 54;
    const pillX = cx + cardW - pillW - 28;
    const pillY = cy + (cardH - pillH) / 2;
    desenharRetanguloArredondado(ctx, pillX, pillY, pillW, pillH, 16);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = pal.pillBorda;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = pal.pillTexto;
    ctx.textAlign = 'center';
    ctx.font = '900 26px "Segoe UI", Arial, sans-serif';
    ctx.fillText(dataStr, pillX + pillW / 2, pillY + 36);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    const fontSize = lista.length <= 2 ? 46 : lista.length === 3 ? 40 : 34;
    ctx.font = `800 ${fontSize}px "Segoe UI", Arial, sans-serif`;
    const nomeFmt = ajustarTextoLinhaUnica(ctx, p.nome, cardW - pillW - 88);
    ctx.fillText(nomeFmt, cx + 36, cy + cardH / 2 + fontSize * 0.33);
  });

  ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
  ctx.textAlign = 'center';
  ctx.font = '600 32px "Segoe UI", Arial, sans-serif';
  desenharTextoQuebrado(ctx, mensagem, WIDTH / 2, 1045, WIDTH - 260, 42, 2);

  return canvas.toDataURL('image/png');
}

/**
 * Arte 1920x1200 — Ficha Completa do Visitante INDIVIDUAL (SEM TELEFONE)
 * Cores padronizadas com a página "Ficha de Visitante" de Utilitários (Pink-900 -> #4c0519 -> #3b0764 / Rose)
 */
export async function gerarArteVisitanteFicha({
  visitante,
  zonaNome = '',
  titulo = 'SEJA MUITO BEM-VINDO(A)!',
  mensagem = 'É uma imensa alegria receber você na MIB Church. Sinta-se em casa!',
  fundoUrl = '',
  overlayOpacidade = 0.25,
  nomeIgreja = 'MIB Church'
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const [logo, fundoImg] = await Promise.all([
    carregarLogoIgreja(),
    carregarImagemSegura(fundoUrl)
  ]);

  const usouFundoCustom = desenharFundoPersonalizado(ctx, fundoImg, overlayOpacidade);
  if (!usouFundoCustom) {
    // Degradê oficial da página Ficha de Visitante (pink-900 -> #4c0519 -> #3b0764)
    const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bg.addColorStop(0, '#831843');
    bg.addColorStop(0.5, '#4c0519');
    bg.addColorStop(1, '#3b0764');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow1 = ctx.createRadialGradient(WIDTH / 2, 460, 40, WIDTH / 2, 460, 680);
    glow1.addColorStop(0, 'rgba(244, 63, 94, 0.28)');
    glow1.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow2 = ctx.createRadialGradient(1620, 960, 20, 1620, 960, 680);
    glow2.addColorStop(0, 'rgba(236, 72, 153, 0.24)');
    glow2.addColorStop(1, 'rgba(236, 72, 153, 0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    desenharRetanguloArredondado(ctx, 44, 40, WIDTH - 88, HEIGHT - 80, 36);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.38)';
    ctx.lineWidth = 2;
    ctx.stroke();

    desenharBokehCelebrativo(ctx, 'rgba(251, 113, 133, 0.28)', 'rgba(244, 114, 182, 0.22)');
  }

  desenharCabecalhoComLogo(ctx, logo, {
    badgeTexto: 'Recepção e Acolhimento',
    corBadgeBg: 'rgba(244, 63, 94, 0.28)',
    corBadgeBorda: 'rgba(251, 113, 133, 0.45)',
    corBadgeTexto: '#fecdd3',
    nomeIgreja,
    x: usouFundoCustom ? 140 : 96,
    y: usouFundoCustom ? 110 : 66,
    w: usouFundoCustom ? WIDTH - 280 : WIDTH - 192
  });

  // Título acima
  const titleGrad = ctx.createLinearGradient(WIDTH / 2 - 460, 195, WIDTH / 2 + 460, 275);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.5, '#fecdd3');
  titleGrad.addColorStop(1, '#f9a8d4');
  ctx.fillStyle = titleGrad;
  ctx.textAlign = 'center';
  ctx.font = '900 62px "Segoe UI", Arial, sans-serif';
  ctx.fillText(ajustarTextoLinhaUnica(ctx, titulo.toUpperCase(), WIDTH - 240), WIDTH / 2, 260);

  // Nome GRANDE no centro da tela
  const nomeCardW = 1520;
  const nomeCardH = 220;
  const nomeCardX = (WIDTH - nomeCardW) / 2;
  const nomeCardY = 330;

  desenharRetanguloArredondado(ctx, nomeCardX, nomeCardY, nomeCardW, nomeCardH, 34);
  ctx.fillStyle = 'rgba(15, 10, 28, 0.42)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 88px "Segoe UI", Arial, sans-serif';
  ctx.fillText(
    ajustarTextoLinhaUnica(ctx, visitante?.nome || 'Visitante Especial', nomeCardW - 100),
    WIDTH / 2,
    nomeCardY + 140
  );

  // Demais informações da ficha abaixo (EXCETO TELEFONE)
  const dataFmt = visitante?.data ? String(visitante.data).split('-').reverse().join('/') : '';
  const blocosFicha = [
    { label: 'VISITA', valor: visitante?.quantas_vezes || '1ª vez' },
    { label: 'CULTO / DATA', valor: [visitante?.culto, dataFmt].filter(Boolean).join(' · ') || 'Culto MIB' },
    { label: 'BAIRRO / ZONA', valor: zonaNome || 'Não informado' },
    { label: 'SITUAÇÃO', valor: visitante?.esta_de_passagem ? 'Está de passagem' : 'Morador(a) local' }
  ];

  const gridY = 605;
  const boxW = 360;
  const gap = 26;
  const totalGridW = blocosFicha.length * boxW + (blocosFicha.length - 1) * gap;
  const startGridX = (WIDTH - totalGridW) / 2;

  blocosFicha.forEach((b, idx) => {
    const bx = startGridX + idx * (boxW + gap);
    desenharRetanguloArredondado(ctx, bx, gridY, boxW, 156, 24);
    ctx.fillStyle = 'rgba(24, 6, 22, 0.52)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(253, 164, 175, 0.35)';
    ctx.stroke();

    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'center';
    ctx.font = '900 20px "Segoe UI", Arial, sans-serif';
    ctx.fillText(b.label, bx + boxW / 2, gridY + 48);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 28px "Segoe UI", Arial, sans-serif';
    ctx.fillText(ajustarTextoLinhaUnica(ctx, b.valor, boxW - 36), bx + boxW / 2, gridY + 108);
  });

  // Observações da ficha (se existirem)
  const obs = String(visitante?.observacoes || '').trim();
  if (obs) {
    const obsY = 805;
    const obsW = totalGridW;
    const obsX = startGridX;
    desenharRetanguloArredondado(ctx, obsX, obsY, obsW, 146, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(249, 168, 212, 0.40)';
    ctx.stroke();

    ctx.fillStyle = '#fbcfe8';
    ctx.textAlign = 'center';
    ctx.font = '900 19px "Segoe UI", Arial, sans-serif';
    ctx.fillText('OBSERVAÇÕES / ACOMPANHAMENTO', WIDTH / 2, obsY + 40);

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 28px "Segoe UI", Arial, sans-serif';
    desenharTextoQuebrado(ctx, obs, WIDTH / 2, obsY + 86, obsW - 90, 36, 2);
  }

  // Mensagem de acolhimento no rodapé
  ctx.fillStyle = 'rgba(255, 241, 242, 0.94)';
  ctx.textAlign = 'center';
  ctx.font = '600 32px "Segoe UI", Arial, sans-serif';
  desenharTextoQuebrado(ctx, mensagem, WIDTH / 2, obs ? 1035 : 960, WIDTH - 260, 42, 2);

  return canvas.toDataURL('image/png');
}

/**
 * Arte 1920x1200 — Visitantes (Individual com Ficha Completa ou Lista com paleta Ficha de Visitante)
 */
export async function gerarArteVisitantes({
  visitantes = [],
  zonasPorId = {},
  titulo = 'SEJAM BEM-VINDOS!',
  mensagem = 'É uma imensa alegria receber você na MIB Church. Sinta-se em casa!',
  fundoUrl = '',
  overlayOpacidade = 0.25,
  nomeIgreja = 'MIB Church'
} = {}) {
  if (visitantes.length === 1) {
    const v = visitantes[0];
    const zNome = v?.zona_id ? (zonasPorId[String(v.zona_id)] || v.zona_nome || '') : '';
    return gerarArteVisitanteFicha({
      visitante: v,
      zonaNome: zNome,
      titulo,
      mensagem,
      fundoUrl,
      overlayOpacidade,
      nomeIgreja
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const [logo, fundoImg] = await Promise.all([
    carregarLogoIgreja(),
    carregarImagemSegura(fundoUrl)
  ]);

  const usouFundoCustom = desenharFundoPersonalizado(ctx, fundoImg, overlayOpacidade);
  if (!usouFundoCustom) {
    // Cores oficiais da página Ficha de Visitante
    const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bg.addColorStop(0, '#831843');
    bg.addColorStop(0.5, '#4c0519');
    bg.addColorStop(1, '#3b0764');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow1 = ctx.createRadialGradient(340, 280, 20, 340, 280, 680);
    glow1.addColorStop(0, 'rgba(244, 63, 94, 0.28)');
    glow1.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow2 = ctx.createRadialGradient(1580, 920, 20, 1580, 920, 650);
    glow2.addColorStop(0, 'rgba(236, 72, 153, 0.24)');
    glow2.addColorStop(1, 'rgba(236, 72, 153, 0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    desenharRetanguloArredondado(ctx, 44, 40, WIDTH - 88, HEIGHT - 80, 36);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    desenharBokehCelebrativo(ctx, 'rgba(251, 113, 133, 0.25)', 'rgba(244, 114, 182, 0.20)');
  }

  desenharCabecalhoComLogo(ctx, logo, {
    badgeTexto: 'Recepção e Acolhimento',
    corBadgeBg: 'rgba(244, 63, 94, 0.28)',
    corBadgeBorda: 'rgba(251, 113, 133, 0.45)',
    corBadgeTexto: '#fecdd3',
    nomeIgreja,
    x: usouFundoCustom ? 140 : 96,
    y: usouFundoCustom ? 110 : 66,
    w: usouFundoCustom ? WIDTH - 280 : WIDTH - 192
  });

  const titleGrad = ctx.createLinearGradient(WIDTH / 2 - 420, 190, WIDTH / 2 + 420, 280);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.5, '#fecdd3');
  titleGrad.addColorStop(1, '#f9a8d4');
  ctx.fillStyle = titleGrad;
  ctx.textAlign = 'center';
  ctx.font = '900 78px "Segoe UI", Arial, sans-serif';
  ctx.fillText(ajustarTextoLinhaUnica(ctx, titulo.toUpperCase(), WIDTH - 220), WIDTH / 2, 245);

  const divGrad = ctx.createLinearGradient(WIDTH / 2 - 180, 0, WIDTH / 2 + 180, 0);
  divGrad.addColorStop(0, 'rgba(251,113,133,0)');
  divGrad.addColorStop(0.5, 'rgba(251,113,133,0.9)');
  divGrad.addColorStop(1, 'rgba(251,113,133,0)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(WIDTH / 2 - 180, 275, 360, 3);

  const lista = visitantes.slice(0, 6);
  const emDuasColunas = lista.length > 3;
  const areaTop = 335;
  const areaH = 620;
  const linhasQtd = emDuasColunas ? Math.ceil(lista.length / 2) : Math.max(1, lista.length);
  const cardH = Math.min(168, Math.floor((areaH - (linhasQtd - 1) * 26) / linhasQtd));
  const totalBlockH = linhasQtd * cardH + (linhasQtd - 1) * 26;
  const startY = areaTop + (areaH - totalBlockH) / 2;

  lista.forEach((v, idx) => {
    const col = emDuasColunas ? idx % 2 : 0;
    const row = emDuasColunas ? Math.floor(idx / 2) : idx;
    const cardW = emDuasColunas ? 790 : 1220;
    const startX = emDuasColunas ? (WIDTH - (cardW * 2 + 34)) / 2 : (WIDTH - cardW) / 2;
    const cx = startX + col * (cardW + 34);
    const cy = startY + row * (cardH + 26);

    desenharRetanguloArredondado(ctx, cx, cy, cardW, cardH, 24);
    ctx.fillStyle = 'rgba(24, 6, 22, 0.45)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(253, 164, 175, 0.40)';
    ctx.stroke();

    const tagTxt = v.quantas_vezes || 'Visitante';
    ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
    const pillW = Math.max(145, ctx.measureText(tagTxt).width + 44);
    const pillH = 48;
    const pillX = cx + cardW - pillW - 28;
    const pillY = cy + (cardH - pillH) / 2;
    desenharRetanguloArredondado(ctx, pillX, pillY, pillW, pillH, 16);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)';
    ctx.stroke();

    ctx.fillStyle = '#fecdd3';
    ctx.textAlign = 'center';
    ctx.fillText(tagTxt, pillX + pillW / 2, pillY + 31);

    const zNome = v?.zona_id ? (zonasPorId[String(v.zona_id)] || '') : '';
    const subInfo = [
      zNome,
      v.esta_de_passagem ? 'De passagem' : '',
      v.culto
    ].filter(Boolean).join(' · ');

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    const fontSize = lista.length <= 2 ? 44 : lista.length === 3 ? 38 : 32;
    ctx.font = `800 ${fontSize}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText(
      ajustarTextoLinhaUnica(ctx, v.nome, cardW - pillW - 88),
      cx + 36,
      cy + (subInfo ? cardH * 0.47 : cardH / 2 + fontSize * 0.33)
    );

    if (subInfo) {
      ctx.fillStyle = '#fbcfe8';
      ctx.font = '600 23px "Segoe UI", Arial, sans-serif';
      ctx.fillText(ajustarTextoLinhaUnica(ctx, subInfo, cardW - pillW - 88), cx + 36, cy + cardH * 0.78);
    }
  });

  ctx.fillStyle = 'rgba(255, 241, 242, 0.94)';
  ctx.textAlign = 'center';
  ctx.font = '600 32px "Segoe UI", Arial, sans-serif';
  desenharTextoQuebrado(ctx, mensagem, WIDTH / 2, 1045, WIDTH - 260, 42, 2);

  return canvas.toDataURL('image/png');
}

/**
 * Arte Full HD WUXGA (1920x1200) — QR Code de Auto Check-in do Culto
 */
export async function gerarArteQrCheckinCulto({
  sessao,
  urlCheckin,
  fundoUrl = '',
  overlayOpacidade = 0.28,
  nomeIgreja = 'MIB Church'
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const [logo, fundoImg] = await Promise.all([
    carregarLogoIgreja(),
    carregarImagemSegura(fundoUrl)
  ]);

  const usouFundoCustom = desenharFundoPersonalizado(ctx, fundoImg, overlayOpacidade);
  if (!usouFundoCustom) {
    const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bg.addColorStop(0, '#070f26');
    bg.addColorStop(0.55, '#0f2357');
    bg.addColorStop(1, '#083b3a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow = ctx.createRadialGradient(1400, 600, 40, 1400, 600, 660);
    glow.addColorStop(0, 'rgba(16, 185, 129, 0.25)');
    glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    desenharRetanguloArredondado(ctx, 44, 40, WIDTH - 88, HEIGHT - 80, 36);
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  desenharCabecalhoComLogo(ctx, logo, {
    badgeTexto: 'Auto Check-in no Culto',
    corBadgeBg: 'rgba(16, 185, 129, 0.18)',
    corBadgeBorda: 'rgba(52, 211, 153, 0.50)',
    corBadgeTexto: '#a7f3d0',
    nomeIgreja,
    x: usouFundoCustom ? 140 : 96,
    y: usouFundoCustom ? 110 : 66,
    w: usouFundoCustom ? WIDTH - 280 : WIDTH - 192
  });

  const leftX = 110;
  const leftMaxW = 900;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 70px "Segoe UI", Arial, sans-serif';
  const tituloH = desenharTextoQuebrado(ctx, sessao?.titulo || 'Culto MIB Church', leftX, 315, leftMaxW, 82, 2);

  const partesDt = String(sessao?.data_culto || '').split('-');
  const dataFmt = partesDt.length === 3 ? `${partesDt[2]}/${partesDt[1]}/${partesDt[0]}` : '';
  const dataHoraTexto = `${dataFmt}${sessao?.horario ? `  •  às ${sessao.horario}` : ''}`;

  const infoY = 330 + tituloH;
  ctx.fillStyle = '#93c5fd';
  ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
  ctx.fillText(dataHoraTexto, leftX, infoY);

  const passos = [
    'Aponte a câmera do seu celular para o QR Code ao lado.',
    'Confirme sua presença com seu acesso de membro.',
    'Se estiver com sua família, marque todos com 1 toque!'
  ];

  passos.forEach((passo, idx) => {
    const py = infoY + 100 + idx * 106;
    ctx.beginPath();
    ctx.arc(leftX + 24, py - 10, 24, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#6ee7b7';
    ctx.textAlign = 'center';
    ctx.font = '900 24px "Segoe UI", Arial, sans-serif';
    ctx.fillText(String(idx + 1), leftX + 24, py - 2);

    ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
    ctx.textAlign = 'left';
    ctx.font = '600 29px "Segoe UI", Arial, sans-serif';
    desenharTextoQuebrado(ctx, passo, leftX + 68, py - 2, leftMaxW - 76, 38, 2);
  });

  const codY = 965;
  desenharRetanguloArredondado(ctx, leftX, codY, 480, 102, 22);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#93c5fd';
  ctx.font = '800 18px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CÓDIGO MANUAL DO CULTO NO APP', leftX + 28, codY + 36);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px Consolas, monospace';
  ctx.fillText(String(sessao?.codigo_checkin || 'MIB'), leftX + 28, codY + 80);

  const boxSize = 710;
  const boxX = WIDTH - 110 - boxSize;
  const boxY = 235;

  desenharRetanguloArredondado(ctx, boxX, boxY, boxSize, boxSize + 82, 42);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
  ctx.stroke();

  const qrDataUrl = await QRCode.toDataURL(urlCheckin || 'https://mib-church.vercel.app', {
    width: 610,
    margin: 1,
    color: { dark: '#071127', light: '#ffffff' }
  });
  const qrImg = await carregarImagemSegura(qrDataUrl);

  if (qrImg) {
    ctx.drawImage(qrImg, boxX + 50, boxY + 42, 610, 610);
  }

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = '900 28px "Segoe UI", Arial, sans-serif';
  ctx.fillText('ESCANEIE PARA REGISTRAR PRESENÇA', boxX + boxSize / 2, boxY + boxSize + 40);

  return canvas.toDataURL('image/png');
}
