function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default async function handler(req, res) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const origin = `${proto}://${host}`;
  const destino = `${origin}/lista-alimentos`;

  let titulo = '🥫 Lista Solidária de Alimentos — MIB Church';
  let descricao = 'Acesse a lista digital, marque os alimentos que deseja doar e informe a data de entrega. Sua generosidade alimenta famílias!';
  const imagem = `${origin}/capa-lista-alimentos.jpg`;

  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

    if (supabaseUrl && supabaseKey) {
      const headers = {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        Accept: 'application/json'
      };
      const base = supabaseUrl.replace(/\/$/, '');
      const [resItens, resComp, resCfg] = await Promise.all([
        fetch(`${base}/rest/v1/social_lista_alimentos_itens?ativo=eq.true&select=id,quantidade_meta`, { headers }),
        fetch(`${base}/rest/v1/social_lista_alimentos_compromissos?status=in.(comprometido,entregue)&select=item_id,quantidade`, { headers }),
        fetch(`${base}/rest/v1/social_lista_alimentos_config?id=eq.padrao&select=titulo,descricao_data,data_evento,local_padrao&limit=1`, { headers })
      ]);

      let infoEvento = '';
      if (resCfg.ok) {
        const cfgRows = await resCfg.json();
        const cfg = Array.isArray(cfgRows) ? cfgRows[0] : null;
        if (cfg) {
          if (cfg.titulo) titulo = `🥫 ${cfg.titulo} — MIB Church`;
          const dt = cfg.data_evento ? cfg.data_evento.split('-').reverse().join('/') : '';
          const partes = [cfg.descricao_data, dt, cfg.local_padrao].filter(Boolean);
          if (partes.length > 0) infoEvento = `${partes.join(' • ')} | `;
        }
      }

      if (resItens.ok && resComp.ok) {
        const itens = await resItens.json();
        const comps = await resComp.json();
        if (Array.isArray(itens) && itens.length > 0) {
          const porItem = {};
          for (const c of (Array.isArray(comps) ? comps : [])) {
            if (!c.item_id) continue;
            porItem[c.item_id] = (porItem[c.item_id] || 0) + (Number(c.quantidade) || 0);
          }
          const metaTotal = itens.reduce((acc, i) => acc + (Number(i.quantidade_meta) || 0), 0);
          const garantidos = itens.reduce((acc, i) => {
            const comp = porItem[i.id] || 0;
            return acc + Math.min(comp, Number(i.quantidade_meta) || comp);
          }, 0);
          const pct = metaTotal > 0 ? Math.min(100, Math.round((garantidos / metaTotal) * 100)) : 0;
          descricao = `${infoEvento}Já garantimos ${garantidos} de ${metaTotal} itens (${pct}% da meta)! Marque os alimentos que você deseja doar.`;
        } else if (infoEvento) {
          descricao = `${infoEvento}${descricao}`;
        }
      }
    }
  } catch (err) {
    console.warn('OG lista-alimentos fallback:', err?.message);
  }

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(titulo)}</title>
  <meta name="description" content="${escapeHtml(descricao)}" />

  <!-- Open Graph (WhatsApp, Facebook, Telegram, LinkedIn) -->
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="MIB Church • Ação Social" />
  <meta property="og:title" content="${escapeHtml(titulo)}" />
  <meta property="og:description" content="${escapeHtml(descricao)}" />
  <meta property="og:image" content="${escapeHtml(imagem)}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:url" content="${escapeHtml(destino)}" />

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(titulo)}" />
  <meta name="twitter:description" content="${escapeHtml(descricao)}" />
  <meta name="twitter:image" content="${escapeHtml(imagem)}" />

  <meta http-equiv="refresh" content="0;url=${escapeHtml(destino)}" />
  <script>window.location.replace(${JSON.stringify(destino)});</script>
</head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0b1329;color:#fff;margin:0;padding:24px;text-align:center;">
  <div>
    <p style="font-weight:800;font-size:17px;margin-bottom:8px;">${escapeHtml(titulo)}</p>
    <p style="font-size:13px;opacity:0.85;max-width:420px;">${escapeHtml(descricao)}</p>
    <a href="${escapeHtml(destino)}" style="display:inline-block;margin-top:18px;padding:12px 20px;border-radius:12px;background:#10b981;color:#fff;text-decoration:none;font-weight:800;font-size:13px;">Abrir Lista de Alimentos</a>
  </div>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  return res.status(200).send(html);
}
