import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabaseClient';
import { Avatar, Card, PageHeader } from './ui';
import { repertorioService } from './services/repertorioService';
import {
  baixarDataUrlPng,
  carregarConfigHolyrics,
  carregarFundosHolyrics,
  corresponderMusicasRepertorio,
  enviarMusicasPlaylistHolyrics,
  fecharApresentacaoHolyrics,
  FUNDOS_HOLYRICS_PRESETS,
  listarMusicasHolyrics,
  montarSlidesAniversariantes,
  montarSlidesVisitantes,
  obterStatusNuvemHolyrics,
  projetarApresentacaoRapidaHolyrics,
  projetarImagemArteHolyrics,
  resolverUrlFundoArte,
  salvarConfigHolyrics,
  salvarFundosHolyrics,
  sincronizarRepertorioNuvemHolyrics,
  testarConexaoHolyrics
} from './services/holyricsService';
import {
  comprimirImagemFundo1920x1200,
  gerarArteAniversarianteIndividual,
  gerarArteAniversariantes,
  gerarArteQrCheckinCulto,
  gerarArteVisitanteFicha,
  gerarArteVisitantes
} from './utils/holyricsArtesCanvas';
import {
  formatarDataCultoBR,
  gerarCodigoCheckin,
  invalidarCachePresencaCultos,
  sugerirTituloCultoHoje
} from './utils/presencaCultosUtils';
import {
  AlertTriangle,
  Cake,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  Image as ImageIcon,
  ListMusic,
  Loader2,
  Monitor,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Type,
  Upload,
  UserPlus,
  Wifi,
  WifiOff,
  X
} from 'lucide-react';

function obterDataBrasil(deslocDias = 0) {
  const d = new Date();
  if (deslocDias !== 0) d.setDate(d.getDate() + deslocDias);
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

function formatarDiaMesNasc(dataNasc) {
  const partes = String(dataNasc || '').split('-');
  if (partes.length !== 3) return '';
  return `${partes[2]}/${partes[1]}`;
}

function SeletorFundoArte({ valor, onChange, onErro }) {
  const inputRef = React.useRef(null);
  const [processando, setProcessando] = useState(false);

  const modo = valor?.modo || 'padrao';
  const opacidade = Number.isFinite(valor?.overlayOpacidade) ? valor.overlayOpacidade : 0.2;
  const temCustom = Boolean(valor?.customDataUrl);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessando(true);
    try {
      const dataUrl = await comprimirImagemFundo1920x1200(file);
      onChange({ ...valor, modo: 'custom', customDataUrl: dataUrl });
    } catch (err) {
      if (onErro) onErro(err?.message || 'Não foi possível processar a imagem.');
    } finally {
      setProcessando(false);
    }
  };

  return (
    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-[#24334f] bg-slate-50/70 dark:bg-[#131d31]/60 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
          <ImageIcon size={13} className="text-amber-500" />
          Imagem de Fundo (1920×1200)
        </span>
        {modo !== 'padrao' && (
          <button
            type="button"
            onClick={() => onChange({ ...valor, modo: 'padrao' })}
            className="text-[10px] font-extrabold text-slate-400 hover:text-rose-500 cursor-pointer"
          >
            Restaurar padrão
          </button>
        )}
      </div>

      <div className="sm:hidden grid grid-cols-3 gap-1.5">
        {FUNDOS_HOLYRICS_PRESETS.map((preset) => {
          const ativo = modo === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange({ ...valor, modo: preset.id })}
              className={`rounded-xl border py-2 px-1 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 transition ${
                ativo
                  ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                  : 'border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-slate-600 dark:text-slate-300'
              }`}
            >
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${ativo ? 'bg-white/20 text-white' : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'}`}>
                {preset.id === 'gala' ? <Sparkles size={14} /> : <ImageIcon size={14} />}
              </div>
              <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">
                {preset.id === 'gala' ? 'Dourada' : 'Padrão'}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={processando}
          className={`rounded-xl border py-2 px-1 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 transition ${
            modo === 'custom'
              ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
              : 'border-dashed border-slate-300 dark:border-[#374a6d] bg-white dark:bg-[#17223b] text-slate-600 dark:text-slate-200'
          }`}
        >
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${modo === 'custom' ? 'bg-white/20 text-white' : 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'}`}>
            {processando ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          </div>
          <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">
            {temCustom ? 'Trocar' : 'Do PC'}
          </span>
        </button>

        {temCustom && modo !== 'custom' && (
          <button
            type="button"
            onClick={() => onChange({ ...valor, modo: 'custom' })}
            className="rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] py-2 px-1 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-slate-600 dark:text-slate-300"
          >
            <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
              <ImageIcon size={14} />
            </div>
            <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">Minha Foto</span>
          </button>
        )}

        {temCustom && (
          <button
            type="button"
            onClick={() => onChange({ ...valor, modo: 'padrao', customDataUrl: '' })}
            className="rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] py-2 px-1 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-rose-500"
          >
            <div className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-500 flex items-center justify-center">
              <Trash2 size={14} />
            </div>
            <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">Remover</span>
          </button>
        )}
      </div>

      <div className="hidden sm:flex flex-wrap items-center gap-1.5">
        {FUNDOS_HOLYRICS_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange({ ...valor, modo: preset.id })}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border cursor-pointer transition ${
              modo === preset.id
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-200'
                : 'border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-slate-600 dark:text-slate-300'
            }`}
          >
            {preset.nome}
          </button>
        ))}

        {temCustom && (
          <button
            type="button"
            onClick={() => onChange({ ...valor, modo: 'custom' })}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border cursor-pointer transition ${
              modo === 'custom'
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-200'
                : 'border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-slate-600 dark:text-slate-300'
            }`}
          >
            Minha Imagem
          </button>
        )}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={processando}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border border-dashed border-slate-300 dark:border-[#374a6d] bg-white dark:bg-[#17223b] hover:border-blue-500 text-slate-600 dark:text-slate-200 cursor-pointer transition inline-flex items-center gap-1"
        >
          {processando ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
          <span>{temCustom ? 'Trocar Imagem' : 'Enviar do PC'}</span>
        </button>

        {temCustom && (
          <button
            type="button"
            onClick={() => onChange({ ...valor, modo: 'padrao', customDataUrl: '' })}
            title="Remover imagem enviada"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2b3954] text-slate-400 hover:text-rose-500 cursor-pointer"
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleUpload}
        className="hidden"
      />

      {modo !== 'padrao' && (
        <div className="flex items-center gap-2.5 pt-1">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
            Escurecer fundo: {Math.round(opacidade * 100)}%
          </span>
          <input
            type="range"
            min={0}
            max={60}
            step={2}
            value={Math.round(opacidade * 100)}
            onChange={(e) => onChange({ ...valor, overlayOpacidade: Number(e.target.value) / 100 })}
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>
      )}
    </div>
  );
}

export default function HolyricsModulo({
  pessoas = [],
  eventoInicialId = '',
  onVoltar = () => {}
}) {
  const [abaAtiva, setAbaAtiva] = useState('repertorio'); // 'repertorio' | 'aniversariantes' | 'visitantes' | 'qrcode'
  const [config, setConfig] = useState(() => carregarConfigHolyrics());
  const [configAberta, setConfigAberta] = useState(() => {
    const c = carregarConfigHolyrics();
    return c.modoConexao !== 'nuvem' && !c.token;
  });
  const [statusConexao, setStatusConexao] = useState({ estado: 'idle', msg: '' }); // 'idle' | 'testando' | 'conectado' | 'erro'
  const [nuvemStatus, setNuvemStatus] = useState({ carregando: false, dados: null, erro: '' });
  const [resultadoSyncNuvem, setResultadoSyncNuvem] = useState(null);
  const [pastaImgDetectada, setPastaImgDetectada] = useState('');
  const [avisoAcao, setAvisoAcao] = useState(null);

  // Aba 1: Repertório -> Playlist
  const [eventos, setEventos] = useState([]);
  const [mapaRepertorios, setMapaRepertorios] = useState({});
  const [eventoSelId, setEventoSelId] = useState(eventoInicialId ? String(eventoInicialId) : '');
  const [musicasHolyrics, setMusicasHolyrics] = useState([]);
  const [carregandoHolyricsMusicas, setCarregandoHolyricsMusicas] = useState(false);
  const [mapeamentoManual, setMapeamentoManual] = useState({}); // { indexMusicaRepertorio: holyricsSongId }
  const [enviandoPlaylist, setEnviandoPlaylist] = useState(false);

  // Aba 2: Aniversariantes ("1 por vez" com foto grande como padrão)
  const [filtroNiver, setFiltroNiver] = useState('semana'); // 'hoje' | 'semana' | 'mes'
  const [selecionadosNiver, setSelecionadosNiver] = useState(new Set());
  const [tituloSlideNiver, setTituloSlideNiver] = useState('FELIZ ANIVERSÁRIO!');
  const [msgSlideNiver, setMsgSlideNiver] = useState('Que Deus abençoe ricamente a sua vida!');
  const [temaCartaoNiver, setTemaCartaoNiver] = useState('dourado'); // 'dourado' | 'rose' | 'celestial'
  const [umPorSlideNiver, setUmPorSlideNiver] = useState(true);
  const [indiceNiverSlide, setIndiceNiverSlide] = useState(0);

  // Aba 3: Visitantes (ficha completa sem telefone, "1 por vez" como padrão)
  const [visitantes, setVisitantes] = useState([]);
  const [zonasPorId, setZonasPorId] = useState({});
  const [carregandoVisitantes, setCarregandoVisitantes] = useState(false);
  const [filtroVisitante, setFiltroVisitante] = useState('recentes'); // 'hoje' | 'recentes' | 'todos'
  const [selecionadosVis, setSelecionadosVis] = useState(new Set());
  const [tituloSlideVis, setTituloSlideVis] = useState('SEJA MUITO BEM-VINDO(A)!');
  const [msgSlideVis, setMsgSlideVis] = useState('É uma alegria receber você hoje na MIB Church!');
  const [umPorSlideVis, setUmPorSlideVis] = useState(true);
  const [indiceVisSlide, setIndiceVisSlide] = useState(0);

  // Aba 4: QR Code do Culto
  const [sessoesCulto, setSessoesCulto] = useState([]);
  const [sessaoQrSelId, setSessaoQrSelId] = useState('');
  const [carregandoSessoesQr, setCarregandoSessoesQr] = useState(false);

  // Artes HD em Canvas (1920x1200 - 16:10) e Fundos Personalizados (localStorage)
  const [arteNiverUrl, setArteNiverUrl] = useState('');
  const [arteVisUrl, setArteVisUrl] = useState('');
  const [arteQrUrl, setArteQrUrl] = useState('');
  const [fundosArtes, setFundosArtes] = useState(() => carregarFundosHolyrics());

  const atualizarFundoArte = useCallback((chave, novaCfg) => {
    setFundosArtes((prev) => {
      const next = { ...prev, [chave]: novaCfg };
      const res = salvarFundosHolyrics(next);
      if (!res.ok) {
        setAvisoAcao({ tipo: 'erro', msg: res.error });
      }
      return next;
    });
  }, []);

  const [projetando, setProjetando] = useState(false);
  const [copiadoTexto, setCopiadoTexto] = useState(false);

  // Carrega eventos & repertórios
  useEffect(() => {
    let ativo = true;
    (async () => {
      const [evs, reps] = await Promise.all([
        repertorioService.listarEventosMinisteriais(),
        repertorioService.listarTodosRepertorios()
      ]);
      if (!ativo) return;
      setEventos(evs || []);
      setMapaRepertorios(reps || {});

      if (!eventoInicialId && evs?.length > 0) {
        const hoje = obterDataBrasil();
        const comRep = evs.filter((e) => reps?.[String(e.id)]?.musicas?.length > 0);
        const candidato = comRep.find((e) => String(e.data_evento || '').slice(0, 10) >= hoje) || comRep[0] || evs[0];
        if (candidato) setEventoSelId(String(candidato.id));
      }
    })();
    return () => { ativo = false; };
  }, [eventoInicialId]);

  // Carrega visitantes recentes (sem telefone por privacidade) + zonas para exibir a ficha completa
  const carregarVisitantes = useCallback(async () => {
    setCarregandoVisitantes(true);
    try {
      const [{ data, error }, { data: zonasData }] = await Promise.all([
        supabase
          .from('visitantes_culto')
          .select('id, nome, zona_id, culto, data, quantas_vezes, esta_de_passagem, observacoes, created_at')
          .order('data', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('zonas_moradia')
          .select('id, nome')
      ]);

      if (Array.isArray(zonasData)) {
        const mapZ = {};
        zonasData.forEach((z) => {
          mapZ[String(z.id)] = z.nome;
        });
        setZonasPorId(mapZ);
      }

      if (!error && Array.isArray(data)) {
        setVisitantes(data);
        const limite4d = obterDataBrasil(-4);
        const recentes = data.filter((v) => String(v.data || '') >= limite4d);
        setSelecionadosVis(new Set((recentes.length > 0 ? recentes : data.slice(0, 10)).map((v) => String(v.id))));
      }
    } catch {
      // ignore
    } finally {
      setCarregandoVisitantes(false);
    }
  }, []);

  useEffect(() => {
    carregarVisitantes();
  }, [carregarVisitantes]);

  // Carrega sessões recentes de culto para o QR Code do telão (últimos 14 dias, máx 10)
  const carregarSessoesQr = useCallback(async () => {
    setCarregandoSessoesQr(true);
    try {
      const limite14 = obterDataBrasil(-14);
      const { data, error } = await supabase
        .from('cultos_sessoes')
        .select('id, data_culto, titulo, horario, codigo_checkin, checkin_aberto')
        .gte('data_culto', limite14)
        .order('data_culto', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(10);

      if (!error && Array.isArray(data)) {
        setSessoesCulto(data);
        const hoje = obterDataBrasil();
        const candidato = data.find((s) => s.data_culto === hoje && s.checkin_aberto) || data[0];
        if (candidato) setSessaoQrSelId((prev) => prev || String(candidato.id));
      }
    } catch {
      // ignore
    } finally {
      setCarregandoSessoesQr(false);
    }
  }, []);

  useEffect(() => {
    carregarSessoesQr();
  }, [carregarSessoesQr]);

  // Aniversariantes calculados diretamente de `pessoas` em memória (0 tráfego extra no Supabase)
  const aniversariantesFiltrados = useMemo(() => {
    const hojeStr = obterDataBrasil();
    const [, mesH, diaH] = hojeStr.split('-').map(Number);

    const janelaSemana = new Set();
    for (let i = 0; i < 7; i += 1) {
      const dt = obterDataBrasil(i).slice(5); // MM-DD
      janelaSemana.add(dt);
    }

    return (pessoas || [])
      .filter((p) => {
        const st = String(p.status || 'ativo').toLowerCase();
        if (st === 'excluido' || st === 'inativo' || !p.data_nascimento) return false;
        const partes = String(p.data_nascimento).split('-');
        if (partes.length !== 3) return false;
        const m = Number(partes[1]);
        const d = Number(partes[2]);
        const mmdd = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

        if (filtroNiver === 'hoje') return m === mesH && d === diaH;
        if (filtroNiver === 'semana') return janelaSemana.has(mmdd);
        return m === mesH;
      })
      .sort((a, b) => {
        const [, ma, da] = String(a.data_nascimento).split('-').map(Number);
        const [, mb, db] = String(b.data_nascimento).split('-').map(Number);
        if (ma !== mb) return ma - mb;
        if (da !== db) return da - db;
        return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
      });
  }, [pessoas, filtroNiver]);

  useEffect(() => {
    setSelecionadosNiver(new Set(aniversariantesFiltrados.map((p) => String(p.id))));
  }, [aniversariantesFiltrados]);

  const visitantesFiltrados = useMemo(() => {
    const hoje = obterDataBrasil();
    const limite4d = obterDataBrasil(-4);
    if (filtroVisitante === 'hoje') return visitantes.filter((v) => String(v.data || '') === hoje);
    if (filtroVisitante === 'recentes') return visitantes.filter((v) => String(v.data || '') >= limite4d);
    return visitantes;
  }, [visitantes, filtroVisitante]);

  const musicasRepertorioAtual = useMemo(() => {
    const rep = mapaRepertorios?.[String(eventoSelId)];
    return Array.isArray(rep?.musicas) ? rep.musicas : [];
  }, [mapaRepertorios, eventoSelId]);

  const correspondencias = useMemo(() => {
    const base = corresponderMusicasRepertorio(musicasRepertorioAtual, musicasHolyrics);
    return base.map((item, idx) => {
      const overrideId = mapeamentoManual[idx];
      if (overrideId !== undefined) {
        const manualObj = musicasHolyrics.find((h) => String(h.id) === String(overrideId));
        return {
          ...item,
          holyricsId: overrideId,
          holyricsTitulo: manualObj ? manualObj.title : '',
          holyricsArtista: manualObj ? (manualObj.artist || manualObj.author || '') : ''
        };
      }
      return item;
    });
  }, [musicasRepertorioAtual, musicasHolyrics, mapeamentoManual]);

  const musicasHolyricsOrdenadas = useMemo(
    () => [...musicasHolyrics].sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'pt-BR')),
    [musicasHolyrics]
  );

  const atualizarStatusNuvem = useCallback(async () => {
    setNuvemStatus((prev) => ({ ...prev, carregando: true, erro: '' }));
    try {
      const dados = await obterStatusNuvemHolyrics();
      setNuvemStatus({ carregando: false, dados, erro: '' });
      if (dados?.status === 'online' && dados?.holyrics_conectado) {
        setStatusConexao({
          estado: 'conectado',
          msg: `PC da projeção online via Nuvem (${dados.musicas_qtd || 0} músicas no Holyrics).`
        });
      }
    } catch (err) {
      setNuvemStatus({ carregando: false, dados: null, erro: err?.message || 'Erro ao consultar Ponte Nuvem.' });
    }
  }, []);

  useEffect(() => {
    if (config.modoConexao === 'nuvem') {
      atualizarStatusNuvem();
    }
  }, [config.modoConexao, atualizarStatusNuvem]);

  const alternarModoConexao = (novoModo) => {
    const salvo = salvarConfigHolyrics({ ...config, modoConexao: novoModo });
    setConfig(salvo);
    setAvisoAcao(null);
    setResultadoSyncNuvem(null);
    setStatusConexao({ estado: 'idle', msg: '' });
  };

  const handleSalvarETestar = async (e) => {
    e?.preventDefault();
    const salvo = salvarConfigHolyrics(config);
    setConfig(salvo);
    setStatusConexao({
      estado: 'testando',
      msg: salvo.modoConexao === 'nuvem'
        ? 'Enviando ping para o computador da projeção via Supabase...'
        : 'Testando comunicação com Holyrics...'
    });
    try {
      const res = await testarConexaoHolyrics(salvo);
      const imgDir = res?.pasta_imagens_detectada || '';
      setPastaImgDetectada(imgDir);
      setStatusConexao({
        estado: 'conectado',
        msg: salvo.modoConexao === 'nuvem'
          ? `Conectado ao PC da projeção via Nuvem!${res?.musicas_qtd ? ` (${res.musicas_qtd} músicas)` : ''}`
          : `Conectado ao Holyrics com sucesso!${imgDir ? ` Pasta de imagens: ${imgDir}` : ''}`
      });
      if (salvo.modoConexao === 'nuvem') {
        atualizarStatusNuvem();
      }
      setConfigAberta(false);
    } catch (err) {
      setStatusConexao({ estado: 'erro', msg: err?.message || 'Erro ao conectar.' });
    }
  };

  const handleCarregarMusicasHolyrics = async () => {
    setCarregandoHolyricsMusicas(true);
    setAvisoAcao(null);
    try {
      const salvo = salvarConfigHolyrics(config);
      const lista = await listarMusicasHolyrics(salvo);
      setMusicasHolyrics(lista);
      setMapeamentoManual({});
      setStatusConexao({ estado: 'conectado', msg: `${lista.length} música(s) carregadas do Holyrics.` });
      setAvisoAcao({ tipo: 'sucesso', msg: `${lista.length} músicas carregadas do banco local do Holyrics.` });
    } catch (err) {
      setAvisoAcao({ tipo: 'erro', msg: err?.message || 'Erro ao listar músicas do Holyrics.' });
    } finally {
      setCarregandoHolyricsMusicas(false);
    }
  };

  const handleEnviarRepertorioHolyrics = async () => {
    if (config.modoConexao === 'nuvem') {
      if (musicasRepertorioAtual.length === 0) {
        setAvisoAcao({ tipo: 'erro', msg: 'Este evento ainda não possui músicas no repertório.' });
        return;
      }
      setEnviandoPlaylist(true);
      setAvisoAcao(null);
      setResultadoSyncNuvem(null);
      try {
        const res = await sincronizarRepertorioNuvemHolyrics(musicasRepertorioAtual);
        setResultadoSyncNuvem(res);
        const faltando = Array.isArray(res?.naoEncontradas) && res.naoEncontradas.length > 0
          ? ` Não encontradas: ${res.naoEncontradas.join(', ')}.`
          : '';
        setAvisoAcao({
          tipo: 'sucesso',
          msg: `${res?.totalEnviadas || 0} música(s) adicionadas à Playlist do Holyrics no PC da igreja!${faltando}`
        });
      } catch (err) {
        setAvisoAcao({ tipo: 'erro', msg: err?.message || 'Falha ao enviar repertório pelo celular.' });
      } finally {
        setEnviandoPlaylist(false);
      }
      return;
    }

    const ids = correspondencias.map((c) => c.holyricsId).filter(Boolean);
    if (ids.length === 0) {
      setAvisoAcao({ tipo: 'erro', msg: 'Nenhuma música vinculada ao Holyrics ainda. Clique em "Carregar Músicas do Holyrics" primeiro.' });
      return;
    }

    setEnviandoPlaylist(true);
    setAvisoAcao(null);
    try {
      await enviarMusicasPlaylistHolyrics(ids, config);
      setAvisoAcao({
        tipo: 'sucesso',
        msg: `${ids.length} música(s) adicionadas na ordem exata à Playlist do Holyrics!`
      });
    } catch (err) {
      setAvisoAcao({ tipo: 'erro', msg: err?.message || 'Falha ao enviar playlist para o Holyrics.' });
    } finally {
      setEnviandoPlaylist(false);
    }
  };

  const listaNiverMarcados = useMemo(
    () => aniversariantesFiltrados.filter((p) => selecionadosNiver.has(String(p.id))),
    [aniversariantesFiltrados, selecionadosNiver]
  );

  const slidesNiverPreview = useMemo(
    () =>
      montarSlidesAniversariantes(listaNiverMarcados, {
        tituloSlide: tituloSlideNiver,
        mensagemBase: msgSlideNiver,
        umPorSlide: umPorSlideNiver
      }),
    [listaNiverMarcados, tituloSlideNiver, msgSlideNiver, umPorSlideNiver]
  );

  const listaVisMarcados = useMemo(
    () => visitantesFiltrados.filter((v) => selecionadosVis.has(String(v.id))),
    [visitantesFiltrados, selecionadosVis]
  );

  const slidesVisPreview = useMemo(
    () =>
      montarSlidesVisitantes(listaVisMarcados, {
        tituloSlide: tituloSlideVis,
        mensagemBase: msgSlideVis,
        umPorSlide: umPorSlideVis
      }),
    [listaVisMarcados, tituloSlideVis, msgSlideVis, umPorSlideVis]
  );

  const sessaoQrAtual = useMemo(
    () => sessoesCulto.find((s) => String(s.id) === String(sessaoQrSelId)) || sessoesCulto[0] || null,
    [sessoesCulto, sessaoQrSelId]
  );

  const urlCheckinSessaoAtual = useMemo(() => {
    if (!sessaoQrAtual?.codigo_checkin) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mib-church.vercel.app';
    return `${origin}/checkin-culto?codigo=${encodeURIComponent(sessaoQrAtual.codigo_checkin)}`;
  }, [sessaoQrAtual]);

  const niverAtivoIndividual = useMemo(() => {
    if (listaNiverMarcados.length === 0) return null;
    const idx = Math.min(indiceNiverSlide, listaNiverMarcados.length - 1);
    return listaNiverMarcados[idx] || listaNiverMarcados[0];
  }, [listaNiverMarcados, indiceNiverSlide]);

  const visAtivoIndividual = useMemo(() => {
    if (listaVisMarcados.length === 0) return null;
    const idx = Math.min(indiceVisSlide, listaVisMarcados.length - 1);
    return listaVisMarcados[idx] || listaVisMarcados[0];
  }, [listaVisMarcados, indiceVisSlide]);

  useEffect(() => {
    setIndiceNiverSlide((i) => (listaNiverMarcados.length === 0 ? 0 : Math.min(i, listaNiverMarcados.length - 1)));
  }, [listaNiverMarcados.length]);

  useEffect(() => {
    setIndiceVisSlide((i) => (listaVisMarcados.length === 0 ? 0 : Math.min(i, listaVisMarcados.length - 1)));
  }, [listaVisMarcados.length]);

  // Gera Artes Full HD em tempo real conforme seleção, modo e imagem de fundo
  const fundoNiverCfg = fundosArtes.aniversariantes;
  const fundoVisCfg = fundosArtes.visitantes;
  const fundoQrCfg = fundosArtes.qrcode;

  useEffect(() => {
    let ativo = true;
    if (listaNiverMarcados.length === 0) {
      setArteNiverUrl('');
      return undefined;
    }
    const fundoUrl = resolverUrlFundoArte(fundoNiverCfg);
    const overlayOpacidade = fundoNiverCfg?.overlayOpacidade ?? 0.16;

    const gerarPromise = umPorSlideNiver && niverAtivoIndividual
      ? gerarArteAniversarianteIndividual({
          pessoa: niverAtivoIndividual,
          titulo: tituloSlideNiver,
          mensagem: msgSlideNiver,
          tema: temaCartaoNiver,
          fundoUrl,
          overlayOpacidade
        })
      : gerarArteAniversariantes({
          aniversariantes: listaNiverMarcados,
          titulo: tituloSlideNiver,
          mensagem: msgSlideNiver,
          tema: temaCartaoNiver,
          fundoUrl,
          overlayOpacidade
        });

    gerarPromise.then((url) => {
      if (ativo) setArteNiverUrl(url);
    });
    return () => { ativo = false; };
  }, [listaNiverMarcados, umPorSlideNiver, niverAtivoIndividual, tituloSlideNiver, msgSlideNiver, temaCartaoNiver, fundoNiverCfg]);

  useEffect(() => {
    let ativo = true;
    if (listaVisMarcados.length === 0) {
      setArteVisUrl('');
      return undefined;
    }
    const fundoUrl = resolverUrlFundoArte(fundoVisCfg);
    const overlayOpacidade = fundoVisCfg?.overlayOpacidade ?? 0.25;

    const gerarPromise = umPorSlideVis && visAtivoIndividual
      ? gerarArteVisitanteFicha({
          visitante: visAtivoIndividual,
          zonaNome: visAtivoIndividual.zona_id ? (zonasPorId[String(visAtivoIndividual.zona_id)] || '') : '',
          titulo: tituloSlideVis,
          mensagem: msgSlideVis,
          fundoUrl,
          overlayOpacidade
        })
      : gerarArteVisitantes({
          visitantes: listaVisMarcados,
          zonasPorId,
          titulo: tituloSlideVis,
          mensagem: msgSlideVis,
          fundoUrl,
          overlayOpacidade
        });

    gerarPromise.then((url) => {
      if (ativo) setArteVisUrl(url);
    });
    return () => { ativo = false; };
  }, [listaVisMarcados, umPorSlideVis, visAtivoIndividual, zonasPorId, tituloSlideVis, msgSlideVis, fundoVisCfg]);

  useEffect(() => {
    let ativo = true;
    if (!sessaoQrAtual) {
      setArteQrUrl('');
      return undefined;
    }
    gerarArteQrCheckinCulto({
      sessao: sessaoQrAtual,
      urlCheckin: urlCheckinSessaoAtual,
      fundoUrl: resolverUrlFundoArte(fundoQrCfg),
      overlayOpacidade: fundoQrCfg?.overlayOpacidade ?? 0.28
    }).then((url) => {
      if (ativo) setArteQrUrl(url);
    });
    return () => { ativo = false; };
  }, [sessaoQrAtual, urlCheckinSessaoAtual, fundoQrCfg]);

  const handleAbrirCultoRapidoHoje = async () => {
    setAvisoAcao(null);
    try {
      const hoje = obterDataBrasil();
      const { data, error } = await supabase
        .from('cultos_sessoes')
        .insert([{
          titulo: sugerirTituloCultoHoje(),
          data_culto: hoje,
          horario: new Date().getDay() === 0 ? '18:00' : '19:00',
          checkin_aberto: true,
          codigo_checkin: gerarCodigoCheckin()
        }])
        .select('*')
        .single();
      if (error) throw error;
      invalidarCachePresencaCultos();
      await carregarSessoesQr();
      if (data?.id) setSessaoQrSelId(String(data.id));
      setAvisoAcao({ tipo: 'sucesso', msg: `Sessão "${data.titulo}" aberta para hoje com QR Code!` });
    } catch (err) {
      setAvisoAcao({ tipo: 'erro', msg: 'Erro ao abrir sessão de culto: ' + (err?.message || err) });
    }
  };

  const handleProjetarArteImagem = async (imageDataUrl, fileName, descricao) => {
    if (!imageDataUrl) {
      setAvisoAcao({ tipo: 'erro', msg: 'A arte ainda não foi gerada.' });
      return;
    }
    setProjetando(true);
    setAvisoAcao(null);
    try {
      await projetarImagemArteHolyrics({ fileName, imageDataUrl }, config);
      setAvisoAcao({
        tipo: 'sucesso',
        msg: `Arte HD de ${descricao} salva e projetada no Holyrics!`
      });
    } catch (err) {
      setAvisoAcao({ tipo: 'erro', msg: err?.message || 'Erro ao projetar arte no Holyrics.' });
    } finally {
      setProjetando(false);
    }
  };

  const handleProjetarSlides = async (slides, descricao) => {
    if (!slides || slides.length === 0) {
      setAvisoAcao({ tipo: 'erro', msg: 'Selecione pelo menos 1 nome para projetar no telão.' });
      return;
    }
    setProjetando(true);
    setAvisoAcao(null);
    try {
      await projetarApresentacaoRapidaHolyrics({ slides }, config);
      setAvisoAcao({ tipo: 'sucesso', msg: `${descricao} projetado no Holyrics (${slides.length} slide(s))!` });
    } catch (err) {
      setAvisoAcao({ tipo: 'erro', msg: err?.message || 'Erro ao projetar no Holyrics.' });
    } finally {
      setProjetando(false);
    }
  };

  const handleFecharProjecao = async () => {
    setAvisoAcao(null);
    try {
      await fecharApresentacaoHolyrics(config);
      setAvisoAcao({ tipo: 'sucesso', msg: 'Projeção atual encerrada no Holyrics.' });
    } catch (err) {
      setAvisoAcao({ tipo: 'erro', msg: err?.message || 'Erro ao fechar projeção.' });
    }
  };

  const copiarTextoSlides = (slides) => {
    const txt = (slides || []).map((s) => s.text).join('\n\n---\n\n');
    if (!txt) return;
    navigator.clipboard?.writeText(txt).then(() => {
      setCopiadoTexto(true);
      setTimeout(() => setCopiadoTexto(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="space-y-5">
      <div className="hidden md:block">
        <PageHeader
          titulo="Integração Holyrics"
          breadcrumb={['Utilitários', 'Integração Holyrics']}
          onNavigate={onVoltar}
          subtitulo="Sincronize o repertório do louvor para a playlist e projete Aniversariantes e Visitantes direto no telão."
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleFecharProjecao}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer hover:bg-slate-50"
            >
              <Square size={13} className="text-rose-500" />
              <span>Fechar Projeção</span>
            </button>
            <button
              type="button"
              onClick={() => setConfigAberta((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-[#1e3a8a] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Settings size={14} />
              <span>Configurar API</span>
              {configAberta ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        </PageHeader>
      </div>

      {/* Card de Título Mobile descendo do topo (padrão dos outros módulos) */}
      <div className="md:hidden -mt-1 w-full bg-white dark:bg-[#17223b] px-4 py-3 rounded-b-2xl rounded-t-none border border-t-0 border-slate-200/90 dark:border-[#2b3954] shadow-2xs flex items-center justify-between gap-2">
        <h1 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-slate-100 truncate">
          Integração Holyrics
        </h1>
        {config.modoConexao === 'nuvem' ? (
          <button
            type="button"
            onClick={atualizarStatusNuvem}
            className={`px-2 py-1 rounded-full text-[10px] font-black flex items-center gap-1 shrink-0 cursor-pointer ${
              nuvemStatus.dados?.status === 'online'
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
            }`}
          >
            <Cloud size={11} />
            <span>{nuvemStatus.carregando ? '...' : nuvemStatus.dados?.status === 'online' ? 'PC Online' : 'Offline'}</span>
            <RefreshCw size={10} className={nuvemStatus.carregando ? 'animate-spin' : ''} />
          </button>
        ) : (
          <span className="px-2 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-black flex items-center gap-1 shrink-0">
            <Monitor size={11} />
            <span>Local</span>
          </span>
        )}
      </div>

      {/* 4 Botões Quadrados de Modo e Controle — Somente Mobile (< md) */}
      <div className="md:hidden grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => alternarModoConexao('local')}
          className={`rounded-2xl border py-2.5 px-1 flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
            config.modoConexao !== 'nuvem'
              ? 'bg-[#1e3a8a] border-blue-500 text-white shadow-md shadow-blue-900/25'
              : 'bg-white dark:bg-[#17223b] border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200'
          }`}
        >
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${config.modoConexao !== 'nuvem' ? 'bg-white/20 text-white' : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'}`}>
            <Monitor size={16} />
          </div>
          <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">PC Local</span>
        </button>

        <button
          type="button"
          onClick={() => alternarModoConexao('nuvem')}
          className={`rounded-2xl border py-2.5 px-1 flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
            config.modoConexao === 'nuvem'
              ? 'bg-emerald-600 border-emerald-500 text-white shadow-md shadow-emerald-600/25'
              : 'bg-white dark:bg-[#17223b] border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200'
          }`}
        >
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${config.modoConexao === 'nuvem' ? 'bg-white/20 text-white' : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'}`}>
            <Smartphone size={16} />
          </div>
          <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">Celular</span>
        </button>

        <button
          type="button"
          onClick={() => setConfigAberta((v) => !v)}
          className={`rounded-2xl border py-2.5 px-1 flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
            configAberta
              ? 'bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/25'
              : 'bg-white dark:bg-[#17223b] border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200'
          }`}
        >
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${configAberta ? 'bg-white/20 text-white' : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'}`}>
            <Settings size={16} />
          </div>
          <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">Ajustes</span>
        </button>

        <button
          type="button"
          onClick={handleFecharProjecao}
          className="rounded-2xl border py-2.5 px-1 flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer bg-white dark:bg-[#17223b] border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200"
        >
          <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-500 flex items-center justify-center shrink-0">
            <Square size={15} />
          </div>
          <span className="text-[10px] font-extrabold leading-tight text-center truncate w-full">Fechar Tela</span>
        </button>
      </div>

      {/* Seletor rápido de modo no Desktop: PC Local vs Celular / Nuvem */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => alternarModoConexao('local')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition ${
              config.modoConexao !== 'nuvem'
                ? 'bg-[#1e3a8a] text-white shadow-sm'
                : 'bg-slate-100 dark:bg-[#131d31] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Monitor size={13} />
            <span>PC da Projeção (Local)</span>
          </button>
          <button
            type="button"
            onClick={() => alternarModoConexao('nuvem')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition ${
              config.modoConexao === 'nuvem'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-[#131d31] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Smartphone size={13} />
            <span>Celular / Remoto (Nuvem)</span>
          </button>
        </div>

        {config.modoConexao === 'nuvem' && (
          <div className="flex items-center gap-2 text-[11px] font-bold">
            {nuvemStatus.carregando ? (
              <span className="text-slate-400 flex items-center gap-1">
                <Loader2 size={12} className="animate-spin" /> Checando PC...
              </span>
            ) : nuvemStatus.erro ? (
              <span className="text-rose-500">{nuvemStatus.erro}</span>
            ) : nuvemStatus.dados?.status === 'online' ? (
              <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <Cloud size={13} />
                PC Online {nuvemStatus.dados?.holyrics_conectado ? `· Holyrics OK (${nuvemStatus.dados?.musicas_qtd || 0} músicas)` : '· Conecte o Token no PC 1x'}
              </span>
            ) : (
              <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <Cloud size={13} />
                PC da projeção offline no momento
              </span>
            )}
            <button
              type="button"
              onClick={atualizarStatusNuvem}
              title="Atualizar status da Ponte Nuvem"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2b3954] text-slate-500 hover:text-blue-600 cursor-pointer"
            >
              <RefreshCw size={12} />
            </button>
          </div>
        )}
      </div>

      {/* Status + Configurações do API Server Local / Nuvem */}
      {configAberta && (
        <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-blue-200 dark:border-blue-900/60 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {config.modoConexao === 'nuvem' ? <Cloud size={17} className="text-emerald-600 dark:text-emerald-400" /> : <Monitor size={17} className="text-blue-600 dark:text-blue-400" />}
              <strong className="text-sm font-extrabold text-slate-800 dark:text-white">
                {config.modoConexao === 'nuvem'
                  ? 'Controle pelo Celular / Remoto (Ponte Nuvem Supabase)'
                  : 'Conexão com o Holyrics API Server (PC Local)'}
              </strong>
            </div>
            {statusConexao.estado === 'conectado' ? (
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-black flex items-center gap-1">
                <Wifi size={12} /> Conectado
              </span>
            ) : statusConexao.estado === 'erro' ? (
              <span className="px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[11px] font-black flex items-center gap-1">
                <WifiOff size={12} /> Desconectado
              </span>
            ) : null}
          </div>

          {config.modoConexao === 'nuvem' ? (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-[#24334f] text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                <p>
                  <strong>Sem senha/token no celular:</strong> os comandos vão via <strong>Supabase Realtime</strong> direto para a Ponte no PC da projeção (economia máxima do plano gratuito).
                </p>
                <p>
                  <strong>Pré-requisito único:</strong> no computador do Holyrics, deixe a ponte rodando (<code>ATIVAR_PONTE_NO_WINDOWS.bat</code>) e clique 1 vez em <em>Salvar e Testar Conexão</em> lá no navegador do PC para guardar o Token localmente.
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSalvarETestar}
                  disabled={statusConexao.estado === 'testando'}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {statusConexao.estado === 'testando' ? <Loader2 size={14} className="animate-spin" /> : <Wifi size={14} />}
                  <span>Testar Ponte Nuvem</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-[#24334f] text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                <p>
                  <strong>1. No Holyrics:</strong> vá em <em>Arquivo &gt; Configurações &gt; API Server</em>, ative <strong>API server - Local</strong> (porta <code>8091</code>) e em <strong>Gerenciar Permissões</strong> marque na coluna <strong>Local</strong>:{' '}
                  <code>GetTokenInfo</code>, <code>GetSongs</code>, <code>AddLyricsToPlaylist</code>, <code>ShowQuickPresentation</code>, <code>ShowImage</code> e <code>CloseCurrentPresentation</code> (ou clique no título <strong>Local</strong> &rarr; <strong>Ativar todos</strong>).
                </p>
                <p>
                  <strong>2. No PC da projeção:</strong> execute <code>INICIAR_PONTE_HOLYRICS.bat</code> (ou clique 1x em <code>ATIVAR_PONTE_NO_WINDOWS.bat</code> para iniciar automaticamente e invisível ao ligar o Windows).
                </p>
              </div>

              <form onSubmit={handleSalvarETestar} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Ponte Local (porta 3131)
                  </label>
                  <input
                    type="text"
                    value={config.bridgeUrl}
                    onChange={(e) => setConfig((prev) => ({ ...prev, bridgeUrl: e.target.value }))}
                    placeholder="http://127.0.0.1:3131"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Endereço do Holyrics
                  </label>
                  <input
                    type="text"
                    value={config.holyricsUrl}
                    onChange={(e) => setConfig((prev) => ({ ...prev, holyricsUrl: e.target.value }))}
                    placeholder="http://127.0.0.1:8091"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Token do Holyrics
                  </label>
                  <input
                    type="password"
                    value={config.token}
                    onChange={(e) => setConfig((prev) => ({ ...prev, token: e.target.value }))}
                    placeholder="Cole aqui o token gerado no Holyrics"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Pasta Imagens (opcional)
                  </label>
                  <input
                    type="text"
                    value={config.imageDir || ''}
                    onChange={(e) => setConfig((prev) => ({ ...prev, imageDir: e.target.value }))}
                    placeholder={pastaImgDetectada || 'Auto (C:\\Holyrics\\...\\media\\image)'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-bold"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.usarPonte}
                      onChange={(e) => setConfig((prev) => ({ ...prev, usarPonte: e.target.checked }))}
                      className="w-4 h-4 rounded text-blue-600"
                    />
                    <span>Usar Ponte Local (evita bloqueio de CORS no navegador)</span>
                  </label>

                  <button
                    type="submit"
                    disabled={statusConexao.estado === 'testando'}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {statusConexao.estado === 'testando' ? <Loader2 size={14} className="animate-spin" /> : <Wifi size={14} />}
                    <span>Salvar e Testar Conexão</span>
                  </button>
                </div>
              </form>
            </>
          )}

          {statusConexao.msg && (
            <p className={`text-xs font-bold ${statusConexao.estado === 'erro' ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
              {statusConexao.msg}
            </p>
          )}
        </Card>
      )}

      {avisoAcao && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs font-bold ${
            avisoAcao.tipo === 'sucesso'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {avisoAcao.tipo === 'sucesso' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>{avisoAcao.msg}</span>
          </div>
          <button type="button" onClick={() => setAvisoAcao(null)} className="cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Abas Principais — Mobile (4 botões quadrados, ícone em cima + legenda embaixo) */}
      <div className="md:hidden grid grid-cols-4 gap-2 bg-white dark:bg-[#17223b] p-1.5 rounded-2xl border border-slate-200/90 dark:border-[#2b3954] shadow-2xs">
        {[
          { id: 'repertorio', shortLabel: 'Repertório', Icon: ListMusic, corAtivo: 'bg-gradient-to-tr from-blue-700 via-indigo-700 to-blue-800 text-white shadow-md shadow-blue-700/25', corIcone: 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400', badge: null },
          { id: 'aniversariantes', shortLabel: 'Niver', Icon: Cake, corAtivo: 'bg-gradient-to-tr from-rose-600 to-pink-600 text-white shadow-md shadow-rose-600/25', corIcone: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400', badge: aniversariantesFiltrados.length },
          { id: 'visitantes', shortLabel: 'Visitantes', Icon: UserPlus, corAtivo: 'bg-gradient-to-tr from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/25', corIcone: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400', badge: visitantesFiltrados.length },
          { id: 'qrcode', shortLabel: 'QR Culto', Icon: QrCode, corAtivo: 'bg-gradient-to-tr from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25', corIcone: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400', badge: null }
        ].map((tab) => {
          const ativo = abaAtiva === tab.id;
          const IconComp = tab.Icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAbaAtiva(tab.id)}
              className={`relative rounded-xl py-2 px-1 flex flex-col items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
                ativo
                  ? tab.corAtivo
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-[#1c2b4a]'
              }`}
            >
              {tab.badge > 0 && (
                <span className={`absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center ${ativo ? 'bg-white/25 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`}>
                  {tab.badge}
                </span>
              )}
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${ativo ? 'bg-white/20 text-white' : tab.corIcone}`}>
                <IconComp size={16} strokeWidth={ativo ? 2.4 : 2} />
              </div>
              <span className={`text-[9.5px] uppercase tracking-tight leading-tight truncate w-full text-center ${ativo ? 'font-black text-white' : 'font-bold text-slate-700 dark:text-slate-300'}`}>
                {tab.shortLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* Abas Principais — Desktop */}
      <div className="hidden md:flex flex-wrap gap-2">
        {[
          ['repertorio', 'Repertório → Playlist', ListMusic],
          ['aniversariantes', `Aniversariantes (${aniversariantesFiltrados.length})`, Cake],
          ['visitantes', `Visitantes no Culto (${visitantesFiltrados.length})`, UserPlus],
          ['qrcode', 'QR Code do Culto', QrCode]
        ].map(([id, label, IconComp]) => (
          <button
            key={id}
            type="button"
            onClick={() => setAbaAtiva(id)}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
              abaAtiva === id
                ? 'bg-[#1e3a8a] text-white shadow-sm'
                : 'bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200'
            }`}
          >
            <IconComp size={14} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ══════════════ ABA 1: REPERTÓRIO → PLAYLIST HOLYRICS ══════════════ */}
      {abaAtiva === 'repertorio' && (
        <div className="space-y-4">
          <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
              <div className="flex-1 min-w-0">
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                  Selecione o Culto / Repertório Salvo
                </label>
                <select
                  value={eventoSelId}
                  onChange={(e) => { setEventoSelId(e.target.value); setMapeamentoManual({}); }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs sm:text-sm font-extrabold"
                >
                  {eventos.length === 0 && <option value="">Nenhum culto encontrado</option>}
                  {eventos.map((ev) => {
                    const qtd = mapaRepertorios?.[String(ev.id)]?.musicas?.length || 0;
                    const dt = ev.data_evento ? new Date(ev.data_evento).toLocaleDateString('pt-BR') : '';
                    return (
                      <option key={ev.id} value={String(ev.id)}>
                        {dt ? `${dt} · ` : ''}{ev.titulo} ({qtd} música{qtd === 1 ? '' : 's'})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2">
                {config.modoConexao !== 'nuvem' ? (
                  <button
                    type="button"
                    disabled={carregandoHolyricsMusicas}
                    onClick={handleCarregarMusicasHolyrics}
                    className="rounded-2xl sm:rounded-xl py-2.5 px-2 sm:px-3.5 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-[10.5px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition"
                  >
                    {carregandoHolyricsMusicas ? <Loader2 size={16} className="animate-spin sm:w-3.5 sm:h-3.5" /> : <RefreshCw size={16} className="sm:w-3.5 sm:h-3.5" />}
                    <span className="text-center leading-tight">
                      {musicasHolyrics.length > 0
                        ? `Atualizar (${musicasHolyrics.length})`
                        : 'Catálogo Holyrics'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={atualizarStatusNuvem}
                    className="sm:hidden rounded-2xl py-2.5 px-2 bg-slate-100 dark:bg-[#131d31] border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200 text-[10.5px] font-extrabold flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition"
                  >
                    <RefreshCw size={16} className={nuvemStatus.carregando ? 'animate-spin text-emerald-500' : 'text-emerald-600'} />
                    <span>Checar PC</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={enviandoPlaylist || musicasRepertorioAtual.length === 0}
                  onClick={handleEnviarRepertorioHolyrics}
                  className="rounded-2xl sm:rounded-xl py-2.5 px-2 sm:px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-[10.5px] sm:text-xs font-black uppercase tracking-wider shadow-md flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition"
                >
                  {enviandoPlaylist ? <Loader2 size={16} className="animate-spin sm:w-3.5 sm:h-3.5" /> : <Play size={16} className="sm:w-3.5 sm:h-3.5" />}
                  <span className="text-center leading-tight">
                    <span className="sm:hidden">Enviar Playlist</span>
                    <span className="hidden sm:inline">
                      {config.modoConexao === 'nuvem'
                        ? 'Enviar p/ Holyrics (via Celular)'
                        : 'Enviar p/ Playlist do Holyrics'}
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {config.modoConexao === 'nuvem' && resultadoSyncNuvem && (
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs space-y-1">
                <div className="font-extrabold text-emerald-800 dark:text-emerald-200">
                  Enviadas ({resultadoSyncNuvem.totalEnviadas || 0} / {resultadoSyncNuvem.totalRepertorio || 0}):{' '}
                  <span className="font-semibold">{(resultadoSyncNuvem.enviadas || []).join(', ')}</span>
                </div>
                {Array.isArray(resultadoSyncNuvem.naoEncontradas) && resultadoSyncNuvem.naoEncontradas.length > 0 && (
                  <div className="text-amber-700 dark:text-amber-300 font-bold">
                    Não encontradas no Holyrics: {resultadoSyncNuvem.naoEncontradas.join(', ')}
                  </div>
                )}
              </div>
            )}

            {musicasRepertorioAtual.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Este evento ainda não possui músicas montadas no Repertório de Louvor.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#24334f] border border-slate-100 dark:border-[#24334f] rounded-2xl overflow-hidden">
                {correspondencias.map((item, idx) => (
                  <div
                    key={`${item.ordem}-${idx}`}
                    className="p-3.5 bg-slate-50/40 dark:bg-[#131d31]/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-[#1e3a8a] text-white text-xs font-black flex items-center justify-center shrink-0">
                        {item.ordem}
                      </span>
                      <div className="min-w-0">
                        <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                          {item.mibMusica?.titulo}
                        </strong>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.mibMusica?.artista || 'Sem artista'}
                          {item.mibMusica?.tom ? ` · Tom: ${item.mibMusica.tom}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 lg:w-96">
                      {config.modoConexao === 'nuvem' ? (
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                          Vinculação automática no PC da igreja ao enviar
                        </span>
                      ) : musicasHolyrics.length === 0 ? (
                        <span className="text-[11px] text-slate-400 italic">
                          Carregue o catálogo do Holyrics acima para vincular
                        </span>
                      ) : (
                        <select
                          value={item.holyricsId}
                          onChange={(e) => setMapeamentoManual((prev) => ({ ...prev, [idx]: e.target.value }))}
                          className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                            item.holyricsId
                              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                              : 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          <option value="">-- Não encontrada automaticamente (escolher) --</option>
                          {musicasHolyricsOrdenadas.map((h) => (
                            <option key={h.id} value={String(h.id)}>
                              {h.title}{h.artist ? ` — ${h.artist}` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ══════════════ ABA 2: ANIVERSARIANTES NO TELÃO ══════════════ */}
      {abaAtiva === 'aniversariantes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <strong className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                <Cake size={16} className="text-rose-500" />
                <span>Aniversariantes</span>
              </strong>
              <div className="grid grid-cols-3 sm:flex gap-1.5">
                {[
                  ['hoje', 'Hoje'],
                  ['semana', '7 Dias'],
                  ['mes', 'Mês atual']
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFiltroNiver(id)}
                    className={`rounded-xl sm:rounded-lg py-2 px-1.5 sm:py-1 sm:px-2.5 text-[10.5px] sm:text-[11px] font-extrabold cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 active:scale-95 transition ${
                      filtroNiver === id
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-[#131d31] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Calendar size={13} className="sm:hidden" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {aniversariantesFiltrados.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">Nenhum aniversariante neste período.</p>
            ) : (
              <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                {aniversariantesFiltrados.map((p) => {
                  const idStr = String(p.id);
                  const marcado = selecionadosNiver.has(idStr);
                  return (
                    <label
                      key={p.id}
                      className="p-2.5 rounded-xl border border-slate-100 dark:border-[#24334f] bg-slate-50/60 dark:bg-[#131d31] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() =>
                            setSelecionadosNiver((prev) => {
                              const next = new Set(prev);
                              if (next.has(idStr)) next.delete(idStr);
                              else next.add(idStr);
                              return next;
                            })
                          }
                          className="w-4 h-4 rounded text-rose-600"
                        />
                        <Avatar pessoa={p} tamanho="w-8 h-8" />
                        <span className="text-xs font-extrabold text-slate-800 dark:text-white truncate">{p.nome}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-black shrink-0">
                        {formatarDiaMesNasc(p.data_nascimento)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">Personalizar & Projetar</h3>
            <div className="space-y-3">
              <input
                type="text"
                value={tituloSlideNiver}
                onChange={(e) => setTituloSlideNiver(e.target.value)}
                placeholder="Título do slide"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-extrabold"
              />
              <input
                type="text"
                value={msgSlideNiver}
                onChange={(e) => setMsgSlideNiver(e.target.value)}
                placeholder="Mensagem bíblica ou bênção"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs"
              />
              <div className="space-y-1.5">
                <span className="block sm:hidden text-[10px] font-black uppercase tracking-wider text-slate-400">Tema do Cartão</span>
                <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className="hidden sm:inline text-[11px] font-extrabold text-slate-500 uppercase">Cartão:</span>
                  {[
                    ['dourado', 'Dourado', 'Dourado Real', 'bg-amber-500'],
                    ['rose', 'Rosé', 'Festa Rosé', 'bg-rose-500'],
                    ['celestial', 'Celestial', 'Azul Celestial', 'bg-sky-500']
                  ].map(([id, shortLabel, label, dotClass]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTemaCartaoNiver(id)}
                      className={`py-2 px-1.5 sm:px-2.5 sm:py-1 rounded-xl sm:rounded-lg text-[10.5px] sm:text-[11px] font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 border cursor-pointer transition active:scale-95 ${
                        temaCartaoNiver === id
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-200'
                          : 'border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#131d31] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span className={`w-3.5 h-3.5 sm:w-2.5 sm:h-2.5 rounded-full ${dotClass}`} />
                      <span className="sm:hidden">{shortLabel}</span>
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={umPorSlideNiver}
                  onChange={(e) => setUmPorSlideNiver(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600"
                />
                <span>1 por vez (Foto grande no centro + Nome + Data)</span>
              </label>

              <SeletorFundoArte
                valor={fundoNiverCfg}
                onChange={(cfg) => atualizarFundoArte('aniversariantes', cfg)}
                onErro={(msg) => setAvisoAcao({ tipo: 'erro', msg })}
              />
            </div>

            {/* Navegação quando "1 por vez" tem vários aniversariantes */}
            {umPorSlideNiver && listaNiverMarcados.length > 1 && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#131d31] border border-slate-200 dark:border-[#24334f]">
                <button
                  type="button"
                  onClick={() => setIndiceNiverSlide((i) => (i - 1 + listaNiverMarcados.length) % listaNiverMarcados.length)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft size={14} />
                  <span>Anterior</span>
                </button>
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 truncate">
                  {indiceNiverSlide + 1} / {listaNiverMarcados.length} · {niverAtivoIndividual?.nome?.split(' ')[0]}
                </span>
                <button
                  type="button"
                  onClick={() => setIndiceNiverSlide((i) => (i + 1) % listaNiverMarcados.length)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <span>Próximo</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            {/* Prévia da Arte HD 16:10 (1920x1200) */}
            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-[#2b3954] bg-slate-950 aspect-[16/10] flex items-center justify-center relative">
              {arteNiverUrl ? (
                <img src={arteNiverUrl} alt="Prévia Cartão Aniversariantes" className="w-full h-full object-contain" />
              ) : (
                <span className="text-xs text-blue-200/70 p-4 text-center">
                  Selecione pelo menos 1 aniversariante para gerar o cartão (1920×1200).
                </span>
              )}
              {arteNiverUrl && !umPorSlideNiver && listaNiverMarcados.length > 6 && (
                <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-[10px] text-amber-300 font-bold">
                  Arte exibe até 6 nomes (use Texto Rápido p/ vários slides)
                </span>
              )}
            </div>

            <div className="grid grid-cols-4 sm:flex sm:flex-wrap gap-2">
              <button
                type="button"
                disabled={projetando || !arteNiverUrl}
                onClick={() =>
                  handleProjetarArteImagem(
                    arteNiverUrl,
                    umPorSlideNiver && niverAtivoIndividual
                      ? `aniversariante-${niverAtivoIndividual.id}.png`
                      : 'aniversariantes-grupo-mib.png',
                    umPorSlideNiver && niverAtivoIndividual ? niverAtivoIndividual.nome : 'Aniversariantes'
                  )
                }
                className="sm:flex-1 py-2.5 px-1 sm:px-4 rounded-2xl sm:rounded-xl bg-gradient-to-r from-amber-500 via-rose-600 to-pink-600 hover:brightness-110 text-white text-[10px] sm:text-xs font-black uppercase tracking-tight sm:tracking-wider shadow-md flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition"
              >
                <ImageIcon size={16} className="sm:w-3.5 sm:h-3.5" />
                <span className="sm:hidden truncate w-full text-center">Projetar</span>
                <span className="hidden sm:inline">
                  {umPorSlideNiver && niverAtivoIndividual
                    ? `Projetar ${niverAtivoIndividual.nome.split(' ')[0]} no Holyrics`
                    : 'Projetar Arte HD no Holyrics'}
                </span>
              </button>
              <button
                type="button"
                disabled={projetando || slidesNiverPreview.length === 0}
                onClick={() => handleProjetarSlides(slidesNiverPreview, 'Aniversariantes (Texto)')}
                className="py-2.5 px-1 sm:px-3 rounded-2xl sm:rounded-xl bg-slate-100 dark:bg-[#131d31] border border-slate-200 dark:border-[#2b3954] text-[10px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition"
                title="Enviar como texto rápido (ShowQuickPresentation)"
              >
                <Type size={16} className="sm:w-3.5 sm:h-3.5" />
                <span>Texto</span>
              </button>
              <button
                type="button"
                disabled={!arteNiverUrl}
                onClick={() => baixarDataUrlPng(arteNiverUrl, 'cartao-aniversario-mib-1920x1200.png')}
                className="py-2.5 px-1 sm:px-3 rounded-2xl sm:rounded-xl border border-slate-200 dark:border-[#2b3954] text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-40 active:scale-95 transition"
                title="Baixar arte PNG Full HD"
              >
                <Download size={16} className="sm:w-3.5 sm:h-3.5" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => copiarTextoSlides(slidesNiverPreview)}
                className="py-2.5 px-1 sm:px-3 rounded-2xl sm:rounded-xl border border-slate-200 dark:border-[#2b3954] text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 transition"
              >
                {copiadoTexto ? <Check size={16} className="text-emerald-500 sm:w-3.5 sm:h-3.5" /> : <Copy size={16} className="sm:w-3.5 sm:h-3.5" />}
                <span className="sm:hidden">{copiadoTexto ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          </Card>
        </div>
      )}

      {/* ══════════════ ABA 3: VISITANTES NO CULTO ══════════════ */}
      {abaAtiva === 'visitantes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <strong className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                <UserPlus size={16} className="text-emerald-500" />
                <span>Visitantes Registrados</span>
              </strong>
              <div className="grid grid-cols-4 sm:flex items-center gap-1.5">
                {[
                  ['hoje', 'Hoje', 'Hoje'],
                  ['recentes', '4 Dias', 'Últimos 4d'],
                  ['todos', '30 Dias', 'Últimos 30']
                ].map(([id, shortLabel, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFiltroVisitante(id)}
                    className={`rounded-xl sm:rounded-lg py-2 px-1 sm:py-1 sm:px-2.5 text-[10px] sm:text-[11px] font-extrabold cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 active:scale-95 transition ${
                      filtroVisitante === id
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-[#131d31] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Calendar size={13} className="sm:hidden" />
                    <span className="sm:hidden">{shortLabel}</span>
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={carregarVisitantes}
                  className="rounded-xl sm:rounded-lg py-2 px-1 sm:p-1.5 bg-slate-100 dark:bg-[#131d31] text-slate-500 cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 text-[10px] font-extrabold active:scale-95 transition"
                  title="Atualizar lista de visitantes"
                >
                  <RefreshCw size={13} className={carregandoVisitantes ? 'animate-spin' : ''} />
                  <span className="sm:hidden">Atualizar</span>
                </button>
              </div>
            </div>

            {visitantesFiltrados.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">Nenhum visitante cadastrado neste período.</p>
            ) : (
              <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                {visitantesFiltrados.map((v) => {
                  const idStr = String(v.id);
                  const marcado = selecionadosVis.has(idStr);
                  return (
                    <label
                      key={v.id}
                      className="p-2.5 rounded-xl border border-slate-100 dark:border-[#24334f] bg-slate-50/60 dark:bg-[#131d31] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() =>
                            setSelecionadosVis((prev) => {
                              const next = new Set(prev);
                              if (next.has(idStr)) next.delete(idStr);
                              else next.add(idStr);
                              return next;
                            })
                          }
                          className="w-4 h-4 rounded text-emerald-600"
                        />
                        <div className="min-w-0">
                          <span className="block text-xs font-extrabold text-slate-800 dark:text-white truncate">{v.nome}</span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            {v.culto} · {v.quantas_vezes}
                            {v.zona_id && zonasPorId[String(v.zona_id)] ? ` · ${zonasPorId[String(v.zona_id)]}` : ''}
                            {v.esta_de_passagem ? ' · De passagem' : ''}
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 shrink-0 flex items-center gap-1">
                        <Calendar size={11} />
                        {v.data ? v.data.split('-').reverse().join('/') : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">Boas-Vindas no Telão</h3>
            <div className="space-y-3">
              <input
                type="text"
                value={tituloSlideVis}
                onChange={(e) => setTituloSlideVis(e.target.value)}
                placeholder="Título do acolhimento"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-extrabold"
              />
              <input
                type="text"
                value={msgSlideVis}
                onChange={(e) => setMsgSlideVis(e.target.value)}
                placeholder="Mensagem de boas-vindas"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs"
              />
              <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={umPorSlideVis}
                  onChange={(e) => setUmPorSlideVis(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600"
                />
                <span>Ficha completa individual (1 por vez · sem telefone)</span>
              </label>

              <SeletorFundoArte
                valor={fundoVisCfg}
                onChange={(cfg) => atualizarFundoArte('visitantes', cfg)}
                onErro={(msg) => setAvisoAcao({ tipo: 'erro', msg })}
              />
            </div>

            {/* Navegação quando "1 por vez" tem vários visitantes */}
            {umPorSlideVis && listaVisMarcados.length > 1 && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#131d31] border border-slate-200 dark:border-[#24334f]">
                <button
                  type="button"
                  onClick={() => setIndiceVisSlide((i) => (i - 1 + listaVisMarcados.length) % listaVisMarcados.length)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft size={14} />
                  <span>Anterior</span>
                </button>
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 truncate">
                  {indiceVisSlide + 1} / {listaVisMarcados.length} · {visAtivoIndividual?.nome?.split(' ')[0]}
                </span>
                <button
                  type="button"
                  onClick={() => setIndiceVisSlide((i) => (i + 1) % listaVisMarcados.length)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <span>Próximo</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            {/* Prévia da Arte HD 16:10 (1920x1200) */}
            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-[#2b3954] bg-slate-950 aspect-[16/10] flex items-center justify-center relative">
              {arteVisUrl ? (
                <img src={arteVisUrl} alt="Prévia Arte Visitantes" className="w-full h-full object-contain" />
              ) : (
                <span className="text-xs text-rose-200/70 p-4 text-center">
                  Selecione pelo menos 1 visitante para gerar a arte (1920×1200).
                </span>
              )}
              {arteVisUrl && !umPorSlideVis && listaVisMarcados.length > 6 && (
                <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-[10px] text-rose-300 font-bold">
                  Arte exibe até 6 nomes (use Texto p/ vários slides)
                </span>
              )}
            </div>

            <div className="grid grid-cols-4 sm:flex sm:flex-wrap gap-2">
              <button
                type="button"
                disabled={projetando || !arteVisUrl}
                onClick={() =>
                  handleProjetarArteImagem(
                    arteVisUrl,
                    umPorSlideVis && visAtivoIndividual
                      ? `visitante-${visAtivoIndividual.id}.png`
                      : 'visitantes-grupo-mib.png',
                    umPorSlideVis && visAtivoIndividual ? visAtivoIndividual.nome : 'Visitantes no Culto'
                  )
                }
                className="sm:flex-1 py-2.5 px-1 sm:px-4 rounded-2xl sm:rounded-xl bg-gradient-to-r from-pink-600 via-rose-600 to-purple-700 hover:brightness-110 text-white text-[10px] sm:text-xs font-black uppercase tracking-tight sm:tracking-wider shadow-md flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition"
              >
                <ImageIcon size={16} className="sm:w-3.5 sm:h-3.5" />
                <span className="sm:hidden truncate w-full text-center">Projetar</span>
                <span className="hidden sm:inline">
                  {umPorSlideVis && visAtivoIndividual
                    ? `Projetar ${visAtivoIndividual.nome.split(' ')[0]} no Holyrics`
                    : 'Projetar Arte HD no Holyrics'}
                </span>
              </button>
              <button
                type="button"
                disabled={projetando || slidesVisPreview.length === 0}
                onClick={() => handleProjetarSlides(slidesVisPreview, 'Visitantes (Texto)')}
                className="py-2.5 px-1 sm:px-3 rounded-2xl sm:rounded-xl bg-slate-100 dark:bg-[#131d31] border border-slate-200 dark:border-[#2b3954] text-[10px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition"
                title="Enviar como texto rápido (ShowQuickPresentation)"
              >
                <Type size={16} className="sm:w-3.5 sm:h-3.5" />
                <span>Texto</span>
              </button>
              <button
                type="button"
                disabled={!arteVisUrl}
                onClick={() => baixarDataUrlPng(arteVisUrl, 'visitantes-mib-1920x1200.png')}
                className="py-2.5 px-1 sm:px-3 rounded-2xl sm:rounded-xl border border-slate-200 dark:border-[#2b3954] text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-40 active:scale-95 transition"
                title="Baixar arte PNG Full HD"
              >
                <Download size={16} className="sm:w-3.5 sm:h-3.5" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => copiarTextoSlides(slidesVisPreview)}
                className="py-2.5 px-1 sm:px-3 rounded-2xl sm:rounded-xl border border-slate-200 dark:border-[#2b3954] text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 transition"
              >
                {copiadoTexto ? <Check size={16} className="text-emerald-500 sm:w-3.5 sm:h-3.5" /> : <Copy size={16} className="sm:w-3.5 sm:h-3.5" />}
                <span className="sm:hidden">{copiadoTexto ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          </Card>
        </div>
      )}

      {/* ══════════════ ABA 4: QR CODE DO CULTO NO TELÃO ══════════════ */}
      {abaAtiva === 'qrcode' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-5 p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                <QrCode size={16} className="text-emerald-500" />
                <span>Check-in do Culto no Telão</span>
              </strong>
              <button
                type="button"
                onClick={carregarSessoesQr}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#131d31] text-slate-500 cursor-pointer"
                title="Atualizar sessões de culto"
              >
                <RefreshCw size={13} className={carregandoSessoesQr ? 'animate-spin' : ''} />
              </button>
            </div>

            {sessoesCulto.length === 0 ? (
              <div className="p-5 rounded-2xl border border-dashed border-slate-200 dark:border-[#2b3954] bg-slate-50/70 dark:bg-[#131d31]/60 text-center space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma sessão de culto aberta nos últimos 14 dias. Abra o culto de hoje para gerar o QR Code de check-in.
                </p>
                <button
                  type="button"
                  onClick={handleAbrirCultoRapidoHoje}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Abrir Culto de Hoje</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                    Sessão de Culto Selecionada
                  </label>
                  <select
                    value={sessaoQrSelId}
                    onChange={(e) => setSessaoQrSelId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#131d31] text-xs font-extrabold"
                  >
                    {sessoesCulto.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {formatarDataCultoBR(s.data_culto)} · {s.titulo} ({s.codigo_checkin})
                      </option>
                    ))}
                  </select>
                </div>

                {sessaoQrAtual && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-[#24334f] space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Código manual:</span>
                      <strong className="font-mono text-sm font-black tracking-widest text-[#1e3a8a] dark:text-blue-300">
                        {sessaoQrAtual.codigo_checkin}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Auto check-in:</span>
                      <span className={`font-extrabold ${sessaoQrAtual.checkin_aberto ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {sessaoQrAtual.checkin_aberto ? 'Aberto p/ membros' : 'Encerrado'}
                      </span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleAbrirCultoRapidoHoje}
                  className="w-full py-2 px-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Abrir Nova Sessão para Hoje</span>
                </button>
              </div>
            )}

            <SeletorFundoArte
              valor={fundoQrCfg}
              onChange={(cfg) => atualizarFundoArte('qrcode', cfg)}
              onErro={(msg) => setAvisoAcao({ tipo: 'erro', msg })}
            />
          </Card>

          <Card className="lg:col-span-7 p-4 sm:p-5 bg-white dark:bg-[#17223b] border border-slate-100 dark:border-[#2b3954] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">
                <Sparkles size={15} className="text-emerald-500" />
                <span>Prévia WUXGA para o Telão (1920×1200)</span>
              </h3>
            </div>

            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-[#2b3954] bg-slate-950 aspect-[16/10] flex items-center justify-center">
              {arteQrUrl ? (
                <img src={arteQrUrl} alt="Prévia Arte QR Code Check-in" className="w-full h-full object-contain" />
              ) : (
                <span className="text-xs text-blue-200/70 p-4 text-center">
                  Abra ou selecione um culto para gerar a arte do QR Code.
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-2">
              <button
                type="button"
                disabled={projetando || !arteQrUrl}
                onClick={() => handleProjetarArteImagem(arteQrUrl, 'checkin-culto-mib.png', 'QR Code do Culto')}
                className="sm:flex-1 py-2.5 px-1 sm:px-4 rounded-2xl sm:rounded-xl bg-gradient-to-r from-[#1e3a8a] via-blue-600 to-emerald-600 hover:brightness-110 text-white text-[10px] sm:text-xs font-black uppercase tracking-tight sm:tracking-wider shadow-md flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition"
              >
                <ImageIcon size={16} className="sm:w-3.5 sm:h-3.5" />
                <span className="sm:hidden">Projetar QR</span>
                <span className="hidden sm:inline">Projetar QR Code HD no Holyrics</span>
              </button>
              <button
                type="button"
                disabled={projetando || !sessaoQrAtual}
                onClick={() =>
                  handleProjetarSlides(
                    [{
                      text: `AUTO CHECK-IN NO CULTO\n${sessaoQrAtual.titulo} (${formatarDataCultoBR(sessaoQrAtual.data_culto)})\n\nAbra o App MIB Church e informe o código:\n${sessaoQrAtual.codigo_checkin}`
                    }],
                    'Código de Check-in'
                  )
                }
                className="py-2.5 px-1 sm:px-3 rounded-2xl sm:rounded-xl bg-slate-100 dark:bg-[#131d31] border border-slate-200 dark:border-[#2b3954] text-[10px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition"
              >
                <Type size={16} className="sm:w-3.5 sm:h-3.5" />
                <span>Código</span>
              </button>
              <button
                type="button"
                disabled={!arteQrUrl}
                onClick={() => baixarDataUrlPng(arteQrUrl, `checkin-${sessaoQrAtual?.codigo_checkin || 'culto'}-1920x1200.png`)}
                className="py-2.5 px-1 sm:px-3 rounded-2xl sm:rounded-xl border border-slate-200 dark:border-[#2b3954] text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-40 active:scale-95 transition"
              >
                <Download size={16} className="sm:w-3.5 sm:h-3.5" />
                <span>PNG</span>
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
