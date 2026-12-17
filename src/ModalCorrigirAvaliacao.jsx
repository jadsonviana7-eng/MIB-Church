import React, { useState, useMemo, useEffect, useRef } from 'react';
import { supabase } from './supabaseClient';
import {
  Camera,
  Upload,
  FileText,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  Plus,
  Trash2,
  Check,
  Loader2,
  Eye,
  EyeOff,
  RotateCcw,
  UserCheck,
  X,
  ClipboardCheck,
  Bookmark,
  FolderOpen,
  Cloud,
  ShieldAlert,
  Lock
} from 'lucide-react';

const STORAGE_KEY_GABARITOS = 'mib_escola_gabaritos_v1';
const STORAGE_KEY_MODELOS = 'mib_escola_gabaritos_modelos_v1';
const LETRAS_PADRAO = ['A', 'B', 'C', 'D'];

function normalizarTexto(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function encontrarMelhorAluno(nomeLido, alunos = []) {
  const alvo = normalizarTexto(nomeLido);
  if (!alvo || alvo.length < 2 || !alunos.length) return '';

  const tokensAlvo = alvo.split(' ').filter((t) => t.length >= 2);
  let melhorId = '';
  let melhorScore = 0;

  for (const a of alunos) {
    const nome = normalizarTexto(a?.alunos?.pessoas?.nome || '');
    if (!nome) continue;
    if (nome === alvo) return a.aluno_id;

    let score = 0;
    if (nome.includes(alvo) || alvo.includes(nome)) score += 60;

    const tokensNome = nome.split(' ').filter((t) => t.length >= 2);
    let acertos = 0;
    for (const t of tokensAlvo) {
      if (tokensNome.includes(t)) {
        acertos += 1;
      } else if (tokensNome.some((tn) => tn.startsWith(t) || t.startsWith(tn))) {
        acertos += 0.6;
      }
    }
    if (tokensAlvo.length > 0) {
      score += (acertos / tokensAlvo.length) * 50;
      if (tokensNome[0] && tokensAlvo[0] && tokensNome[0] === tokensAlvo[0]) {
        score += 15;
      }
    }

    if (score > melhorScore) {
      melhorScore = score;
      melhorId = a.aluno_id;
    }
  }

  return melhorScore >= 35 ? melhorId : '';
}

function carregarTodosGabaritos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GABARITOS);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function salvarGabaritoStorage(chave, dados) {
  try {
    const atual = carregarTodosGabaritos();
    atual[chave] = {
      ...dados,
      atualizadoEm: new Date().toISOString()
    };
    localStorage.setItem(STORAGE_KEY_GABARITOS, JSON.stringify(atual));
  } catch (err) {
    console.warn('Não foi possível salvar gabarito localmente:', err);
  }
}

function carregarModelosLocais() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MODELOS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function salvarModelosLocais(lista) {
  try {
    localStorage.setItem(STORAGE_KEY_MODELOS, JSON.stringify(lista || []));
  } catch (err) {
    console.warn('Não foi possível salvar modelos de gabarito localmente:', err);
  }
}

async function prepararArquivoParaIA(file) {
  if (!file) throw new Error('Nenhum arquivo selecionado.');

  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  if (isPdf) {
    if (file.size > 4.2 * 1024 * 1024) {
      throw new Error('O PDF é maior que 4 MB. Envie um PDF menor ou uma foto da folha.');
    }
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Falha ao ler o arquivo PDF.'));
      reader.readAsDataURL(file);
    });
    return {
      fileBase64: base64,
      mimeType: 'application/pdf',
      previewUrl: ''
    };
  }

  // Comprime fotos de celular para <= 1600px JPEG (rápido e dentro do limite da Vercel)
  const dataUrlOriginal = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler a imagem.'));
    reader.readAsDataURL(file);
  });

  const comprimida = await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => resolve(dataUrlOriginal);
    img.src = dataUrlOriginal;
  });

  return {
    fileBase64: comprimida,
    mimeType: 'image/jpeg',
    previewUrl: comprimida
  };
}

function fmtPt(val) {
  return Number(val || 0).toFixed(1).replace('.', ',');
}

function fmtPeso(val) {
  const n = Number(val || 0);
  return (Math.round(n * 100) / 100).toFixed(2).replace(/0$/, '').replace('.', ',');
}

export default function ModalCorrigirAvaliacao({
  aberto,
  onFechar,
  disciplinas = [],
  avaliacoesItens = [],
  alunos = [],
  notasLocais = {},
  observacoesLocais = {},
  onAplicarNotaCorrigida
}) {
  const alunosAtivos = useMemo(() => {
    return (alunos || [])
      .filter((a) => !['desistente', 'inativo', 'trancado'].includes((a.status || '').toLowerCase()))
      .sort((a, b) => (a.alunos?.pessoas?.nome || '').localeCompare(b.alunos?.pessoas?.nome || '', 'pt-BR'));
  }, [alunos]);

  const opcoesAvaliacao = useMemo(() => {
    const lista = [];
    const contarNotasLancadas = (targetId) => {
      let count = 0;
      alunosAtivos.forEach((a) => {
        const val = notasLocais?.[`${targetId}_${a.aluno_id}`];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          count += 1;
        }
      });
      return count;
    };

    disciplinas.forEach((d) => {
      const items = (avaliacoesItens || [])
        .filter((it) => it.turma_disciplina_id === d.id)
        .sort((a, b) => {
          const ordA = Number.isFinite(Number(a?.ordem)) ? Number(a.ordem) : 9999;
          const ordB = Number.isFinite(Number(b?.ordem)) ? Number(b.ordem) : 9999;
          if (ordA !== ordB) return ordA - ordB;
          return (a?.created_at ? new Date(a.created_at).getTime() : 0) - (b?.created_at ? new Date(b.created_at).getTime() : 0);
        });

      if (items.length > 0) {
        items.forEach((it) => {
          const idStr = String(it.id);
          lista.push({
            id: idStr,
            tipo: 'item',
            discId: d.id,
            discNome: d.disciplinas?.nome || 'Módulo',
            itemNome: it.nome,
            nome: `${d.disciplinas?.nome || 'Módulo'} » ${it.nome}`,
            qtdNotas: contarNotasLancadas(idStr)
          });
        });
      } else {
        const idStr = String(d.id);
        lista.push({
          id: idStr,
          tipo: 'disciplina',
          discId: d.id,
          discNome: d.disciplinas?.nome || 'Módulo',
          itemNome: 'Nota Única',
          nome: `${d.disciplinas?.nome || 'Módulo'} (Nota Única)`,
          qtdNotas: contarNotasLancadas(idStr)
        });
      }
    });
    return lista;
  }, [disciplinas, avaliacoesItens, alunosAtivos, notasLocais]);

  const [avaliacaoAlvoId, setAvaliacaoAlvoId] = useState('');
  const [abaModal, setAbaModal] = useState('corrigir'); // 'corrigir' | 'gabarito'
  const [questoes, setQuestoes] = useState([]);
  const [tituloGabarito, setTituloGabarito] = useState('');
  const [modelosSalvos, setModelosSalvos] = useState(() => carregarModelosLocais());
  const [nomeNovoModelo, setNomeNovoModelo] = useState('');
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const [nuvemDisponivel, setNuvemDisponivel] = useState(false);

  // Estados de leitura do cartão
  const [processandoIA, setProcessandoIA] = useState(false);
  const [mensagemStatusIA, setMensagemStatusIA] = useState('');
  const [erro, setErro] = useState('');
  const [avisoSucesso, setAvisoSucesso] = useState('');

  // Resultado da correção atual
  const [previewFoto, setPreviewFoto] = useState('');
  const [mostrarFoto, setMostrarFoto] = useState(false);
  const [nomeLidoIA, setNomeLidoIA] = useState('');
  const [alunoSelecionadoId, setAlunoSelecionadoId] = useState('');
  const [respostasObjetivas, setRespostasObjetivas] = useState({}); // { [numero]: { marcada, status, confianca } }
  const [notasDiscursivas, setNotasDiscursivas] = useState({}); // { [numero]: 'certo' | 'parcial' | 'errado' | null }
  const [cartaoLido, setCartaoLido] = useState(false);
  const [confirmarSobrescrita, setConfirmarSobrescrita] = useState(false);
  const [salvandoNota, setSalvandoNota] = useState(false);
  const [historicoSessao, setHistoricoSessao] = useState([]);

  const inputGabaritoRef = useRef(null);
  const inputCameraRef = useRef(null);
  const inputArquivoCartaoRef = useRef(null);

  // Exige escolha consciente da avaliação de destino ao abrir o modal (evita sobrescrita acidental)
  useEffect(() => {
    if (!aberto) return;
    setAvaliacaoAlvoId('');
    setConfirmarSobrescrita(false);
    setCartaoLido(false);
    setPreviewFoto('');
    setMostrarFoto(false);
    setNomeLidoIA('');
    setAlunoSelecionadoId('');
    setRespostasObjetivas({});
    setNotasDiscursivas({});
    setErro('');
    setAvisoSucesso('');
  }, [aberto]);

  // Zera confirmação de sobrescrita ao trocar aluno, avaliação ou leitura
  useEffect(() => {
    setConfirmarSobrescrita(false);
  }, [alunoSelecionadoId, avaliacaoAlvoId, cartaoLido]);

  const opcaoSelecionada = useMemo(
    () => opcoesAvaliacao.find((op) => op.id === avaliacaoAlvoId) || null,
    [opcoesAvaliacao, avaliacaoAlvoId]
  );

  const notaExistenteAluno = useMemo(() => {
    if (!avaliacaoAlvoId || !alunoSelecionadoId) return null;
    const raw = notasLocais?.[`${avaliacaoAlvoId}_${alunoSelecionadoId}`];
    if (raw === undefined || raw === null || String(raw).trim() === '') return null;
    const num = parseFloat(String(raw).replace(',', '.'));
    return Number.isNaN(num) ? String(raw) : num;
  }, [avaliacaoAlvoId, alunoSelecionadoId, notasLocais]);

  const obsExistenteAluno = useMemo(() => {
    if (!avaliacaoAlvoId || !alunoSelecionadoId) return '';
    return observacoesLocais?.[`${avaliacaoAlvoId}_${alunoSelecionadoId}`] || '';
  }, [avaliacaoAlvoId, alunoSelecionadoId, observacoesLocais]);

  // Carrega biblioteca de modelos reutilizáveis (Supabase + localStorage)
  useEffect(() => {
    if (!aberto) return;
    let ativo = true;
    setModelosSalvos(carregarModelosLocais());

    (async () => {
      try {
        const { data, error } = await supabase
          .from('escolas_gabaritos_modelos')
          .select('id, nome, questoes, updated_at')
          .order('updated_at', { ascending: false });
        if (!ativo) return;
        if (!error && Array.isArray(data)) {
          setNuvemDisponivel(true);
          const normalizados = data.map((m) => ({
            id: m.id,
            nome: m.nome,
            questoes: Array.isArray(m.questoes) ? m.questoes : [],
            updated_at: m.updated_at,
            origem: 'nuvem'
          }));
          // Mantém modelos apenas locais que ainda não estejam na nuvem
          const locais = carregarModelosLocais().filter(
            (loc) => !normalizados.some((n) => normalizarTexto(n.nome) === normalizarTexto(loc.nome))
          );
          const mesclados = [...normalizados, ...locais];
          setModelosSalvos(mesclados);
          salvarModelosLocais(mesclados);
        } else {
          setNuvemDisponivel(false);
        }
      } catch {
        if (ativo) setNuvemDisponivel(false);
      }
    })();

    return () => { ativo = false; };
  }, [aberto]);

  // Carrega gabarito salvo sempre que muda a avaliação alvo
  useEffect(() => {
    if (!aberto) return;
    if (!avaliacaoAlvoId) {
      setQuestoes([]);
      setTituloGabarito('');
      setNomeNovoModelo('');
      setErro('');
      setAvisoSucesso('');
      return;
    }
    const todos = carregarTodosGabaritos();
    const salvo = todos[avaliacaoAlvoId];
    if (salvo && Array.isArray(salvo.questoes) && salvo.questoes.length > 0) {
      setQuestoes(salvo.questoes);
      setTituloGabarito(salvo.titulo || '');
      setNomeNovoModelo(salvo.titulo || '');
    } else {
      setQuestoes([]);
      setTituloGabarito('');
      const op = opcoesAvaliacao.find((o) => o.id === avaliacaoAlvoId);
      setNomeNovoModelo(op?.nome || '');
    }
    setErro('');
    setAvisoSucesso('');
  }, [aberto, avaliacaoAlvoId, opcoesAvaliacao]);

  const objetivas = useMemo(
    () => questoes.filter((q) => q.tipo === 'objetiva').sort((a, b) => a.numero - b.numero),
    [questoes]
  );

  const discursivas = useMemo(
    () => questoes.filter((q) => q.tipo === 'discursiva').sort((a, b) => a.numero - b.numero),
    [questoes]
  );

  const somaPesosGabarito = useMemo(
    () => Math.round(questoes.reduce((acc, q) => acc + (Number(q.peso) || 0), 0) * 100) / 100,
    [questoes]
  );

  const resumoCorrecao = useMemo(() => {
    let acertosObj = 0;
    let ptsObj = 0;
    let totalPtsObj = 0;
    let duvidasObj = 0;

    objetivas.forEach((q) => {
      const peso = Number(q.peso) || 0;
      totalPtsObj += peso;
      const resp = respostasObjetivas[q.numero];
      if (resp?.status === 'duvida') duvidasObj += 1;
      if (resp && resp.status !== 'dupla' && resp.marcada && resp.marcada === q.gabarito) {
        acertosObj += 1;
        ptsObj += peso;
      }
    });

    let ptsDisc = 0;
    let totalPtsDisc = 0;
    let discAvaliadas = 0;

    discursivas.forEach((q) => {
      const peso = Number(q.peso) || 0;
      totalPtsDisc += peso;
      const escolha = notasDiscursivas[q.numero];
      if (escolha === 'certo') {
        ptsDisc += peso;
        discAvaliadas += 1;
      } else if (escolha === 'parcial') {
        ptsDisc += peso / 2;
        discAvaliadas += 1;
      } else if (escolha === 'errado') {
        discAvaliadas += 1;
      }
    });

    const totalBruto = ptsObj + ptsDisc;
    const notaFinal = Math.min(10, Math.max(0, Math.round(totalBruto * 10) / 10));

    return {
      acertosObj,
      totalObj: objetivas.length,
      ptsObj: Math.round(ptsObj * 100) / 100,
      totalPtsObj: Math.round(totalPtsObj * 100) / 100,
      duvidasObj,
      ptsDisc: Math.round(ptsDisc * 100) / 100,
      totalPtsDisc: Math.round(totalPtsDisc * 100) / 100,
      discAvaliadas,
      totalDisc: discursivas.length,
      notaFinal
    };
  }, [objetivas, discursivas, respostasObjetivas, notasDiscursivas]);

  const persistirQuestoes = (novasQuestoes, novoTitulo = tituloGabarito) => {
    setQuestoes(novasQuestoes);
    if (avaliacaoAlvoId) {
      salvarGabaritoStorage(avaliacaoAlvoId, {
        titulo: novoTitulo,
        questoes: novasQuestoes
      });
    }
  };

  const limparLeituraAtual = () => {
    setPreviewFoto('');
    setMostrarFoto(false);
    setNomeLidoIA('');
    setAlunoSelecionadoId('');
    setRespostasObjetivas({});
    setNotasDiscursivas({});
    setCartaoLido(false);
    setErro('');
  };

  const handleImportarGabaritoArquivo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErro('');
    setAvisoSucesso('');
    setProcessandoIA(true);
    setMensagemStatusIA('Lendo gabarito do professor com IA...');

    try {
      const { fileBase64, mimeType } = await prepararArquivoParaIA(file);
      const resp = await fetch('/api/corrigir-avaliacao-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'extrair_gabarito',
          fileBase64,
          mimeType
        })
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao extrair gabarito.');
      }

      const listaExtraida = data?.gabarito?.questoes || [];
      const tituloExtraido = data?.gabarito?.titulo || '';
      setTituloGabarito(tituloExtraido);
      if (tituloExtraido) setNomeNovoModelo(tituloExtraido);
      persistirQuestoes(listaExtraida, tituloExtraido);
      setAvisoSucesso(
        `Gabarito importado com sucesso! ${listaExtraida.filter((q) => q.tipo === 'objetiva').length} objetivas e ${listaExtraida.filter((q) => q.tipo === 'discursiva').length} discursivas.`
      );
      setAbaModal('gabarito');
    } catch (err) {
      setErro(err?.message || 'Falha ao importar o gabarito.');
    } finally {
      setProcessandoIA(false);
      setMensagemStatusIA('');
    }
  };

  const handleProcessarFotoCartao = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (questoes.length === 0) {
      setErro('Configure ou importe o gabarito desta avaliação antes de corrigir um cartão.');
      setAbaModal('gabarito');
      return;
    }

    setErro('');
    setAvisoSucesso('');
    setProcessandoIA(true);
    setMensagemStatusIA('Analisando marcações do cartão-resposta...');

    try {
      const { fileBase64, mimeType, previewUrl } = await prepararArquivoParaIA(file);
      setPreviewFoto(previewUrl);

      const resp = await fetch('/api/corrigir-avaliacao-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'corrigir_cartao',
          fileBase64,
          mimeType,
          gabarito: questoes
        })
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao ler o cartão-resposta.');
      }

      const leitura = data?.leitura || {};
      const mapaObj = {};
      (leitura.respostas || []).forEach((r) => {
        mapaObj[r.numero] = {
          marcada: r.marcada || '',
          status: r.status || 'ok',
          confianca: r.confianca || 'media'
        };
      });

      setRespostasObjetivas(mapaObj);
      setNotasDiscursivas({});
      setNomeLidoIA(leitura.nomeAluno || '');
      const alunoSugerido = encontrarMelhorAluno(leitura.nomeAluno || '', alunosAtivos);
      setAlunoSelecionadoId(alunoSugerido);
      setCartaoLido(true);
      setAbaModal('corrigir');
    } catch (err) {
      setErro(err?.message || 'Não foi possível ler o cartão-resposta.');
    } finally {
      setProcessandoIA(false);
      setMensagemStatusIA('');
    }
  };

  const handleAlterarMarcacaoObjetiva = (numero, letra) => {
    setRespostasObjetivas((prev) => ({
      ...prev,
      [numero]: {
        marcada: letra,
        status: letra ? 'ok' : 'branco',
        confianca: 'alta'
      }
    }));
  };

  const handleAvaliarDiscursiva = (numero, nivel) => {
    setNotasDiscursivas((prev) => ({
      ...prev,
      [numero]: prev[numero] === nivel ? null : nivel
    }));
  };

  const handleConfirmarELancarNota = async () => {
    if (!avaliacaoAlvoId) {
      setErro('Selecione a avaliação de destino.');
      return;
    }
    if (!alunoSelecionadoId) {
      setErro('Selecione o aluno correspondente antes de lançar a nota.');
      return;
    }
    if (notaExistenteAluno !== null && !confirmarSobrescrita) {
      setErro('Este aluno já possui nota lançada nesta avaliação. Marque a caixa de confirmação de substituição para prosseguir.');
      return;
    }

    setSalvandoNota(true);
    setErro('');
    try {
      const alunoObj = alunosAtivos.find((a) => String(a.aluno_id) === String(alunoSelecionadoId));
      const nomeAlunoFinal = alunoObj?.alunos?.pessoas?.nome || 'Aluno';

      const resumoObs = discursivas.length > 0
        ? `Correção por foto: ${resumoCorrecao.acertosObj}/${resumoCorrecao.totalObj} obj (${fmtPt(resumoCorrecao.ptsObj)}) + discursivas (${fmtPt(resumoCorrecao.ptsDisc)}) = ${fmtPt(resumoCorrecao.notaFinal)}`
        : `Correção por foto: ${resumoCorrecao.acertosObj}/${resumoCorrecao.totalObj} acertos = ${fmtPt(resumoCorrecao.notaFinal)}`;

      const res = await onAplicarNotaCorrigida?.({
        targetId: avaliacaoAlvoId,
        alunoId: alunoSelecionadoId,
        nota: resumoCorrecao.notaFinal,
        observacao: resumoObs
      });

      if (res && res.success === false) {
        throw new Error(res.error?.message || 'Erro ao salvar a nota.');
      }

      setHistoricoSessao((prev) => [
        {
          id: `${Date.now()}`,
          alunoNome: nomeAlunoFinal,
          avaliacaoNome: opcaoSelecionada?.nome || '',
          nota: resumoCorrecao.notaFinal,
          notaAnterior: notaExistenteAluno,
          acertosObj: `${resumoCorrecao.acertosObj}/${resumoCorrecao.totalObj}`
        },
        ...prev
      ]);

      setAvisoSucesso(`Nota ${fmtPt(resumoCorrecao.notaFinal)} lançada com sucesso para ${nomeAlunoFinal}!`);
      limparLeituraAtual();
    } catch (err) {
      setErro(err?.message || 'Falha ao lançar a nota.');
    } finally {
      setSalvandoNota(false);
    }
  };

  // Edição manual do gabarito
  const handleAdicionarQuestao = () => {
    const proxNum = questoes.length > 0 ? Math.max(...questoes.map((q) => q.numero)) + 1 : 1;
    const pesoPadrao = questoes.length > 0 ? (Number(questoes[0].peso) || 0.4) : 0.4;
    persistirQuestoes([
      ...questoes,
      { numero: proxNum, tipo: 'objetiva', gabarito: 'A', peso: pesoPadrao, referencia: '' }
    ]);
  };

  const handleAtualizarQuestao = (idx, campo, valor) => {
    const copia = questoes.map((q, i) => {
      if (i !== idx) return q;
      const atualizado = { ...q, [campo]: valor };
      if (campo === 'tipo' && valor === 'discursiva') {
        atualizado.gabarito = '';
      } else if (campo === 'tipo' && valor === 'objetiva' && !atualizado.gabarito) {
        atualizado.gabarito = 'A';
      }
      return atualizado;
    });
    persistirQuestoes(copia);
  };

  const handleRemoverQuestao = (idx) => {
    const copia = questoes.filter((_, i) => i !== idx);
    persistirQuestoes(copia);
  };

  const handleDistribuirPesos = () => {
    if (!questoes.length) return;
    const pesoIgual = Math.round((10 / questoes.length) * 100) / 100;
    const copia = questoes.map((q) => ({ ...q, peso: pesoIgual }));
    persistirQuestoes(copia);
  };

  // Salvar gabarito atual na Biblioteca de Modelos Reutilizáveis
  const handleSalvarModeloBiblioteca = async () => {
    const nomeLimpo = String(nomeNovoModelo || tituloGabarito || '').trim();
    if (!nomeLimpo) {
      setErro('Digite um nome para salvar o gabarito na biblioteca (ex: Módulo I - II Avaliação).');
      return;
    }
    if (!questoes.length) {
      setErro('Adicione ou importe pelo menos uma questão antes de salvar o modelo.');
      return;
    }

    setSalvandoModelo(true);
    setErro('');
    try {
      const existente = modelosSalvos.find((m) => normalizarTexto(m.nome) === normalizarTexto(nomeLimpo));
      let modeloFinal = {
        id: existente?.id || `local_${Date.now()}`,
        nome: nomeLimpo,
        questoes,
        updated_at: new Date().toISOString(),
        origem: 'local'
      };

      // Tenta persistir também na nuvem (Supabase) para sincronizar entre PC e celular
      try {
        if (existente && existente.origem === 'nuvem' && !String(existente.id).startsWith('local_')) {
          const { data, error } = await supabase
            .from('escolas_gabaritos_modelos')
            .update({ nome: nomeLimpo, questoes, updated_at: new Date().toISOString() })
            .eq('id', existente.id)
            .select('id, nome, questoes, updated_at')
            .single();
          if (!error && data) {
            setNuvemDisponivel(true);
            modeloFinal = { ...data, origem: 'nuvem' };
          }
        } else {
          const { data, error } = await supabase
            .from('escolas_gabaritos_modelos')
            .insert([{ nome: nomeLimpo, questoes }])
            .select('id, nome, questoes, updated_at')
            .single();
          if (!error && data) {
            setNuvemDisponivel(true);
            modeloFinal = { ...data, origem: 'nuvem' };
          }
        }
      } catch {
        // Fallback silencioso para localStorage
      }

      const novaLista = [
        modeloFinal,
        ...modelosSalvos.filter((m) => m.id !== existente?.id && normalizarTexto(m.nome) !== normalizarTexto(nomeLimpo))
      ];
      setModelosSalvos(novaLista);
      salvarModelosLocais(novaLista);
      setTituloGabarito(nomeLimpo);
      persistirQuestoes(questoes, nomeLimpo);
      setAvisoSucesso(
        modeloFinal.origem === 'nuvem'
          ? `Gabarito "${nomeLimpo}" salvo na biblioteca e sincronizado na nuvem!`
          : `Gabarito "${nomeLimpo}" salvo na biblioteca deste dispositivo!`
      );
    } finally {
      setSalvandoModelo(false);
    }
  };

  // Aplicar um modelo salvo da biblioteca na avaliação atual
  const handleAplicarModeloSalvo = (modelo, irParaCorrigir = false) => {
    if (!modelo || !Array.isArray(modelo.questoes)) return;
    setTituloGabarito(modelo.nome);
    setNomeNovoModelo(modelo.nome);
    persistirQuestoes(modelo.questoes, modelo.nome);
    limparLeituraAtual();
    setAvisoSucesso(`Gabarito "${modelo.nome}" carregado para esta avaliação!`);
    if (irParaCorrigir) {
      setAbaModal('corrigir');
    }
  };

  // Excluir modelo da biblioteca
  const handleExcluirModeloSalvo = async (modelo) => {
    const novaLista = modelosSalvos.filter((m) => m.id !== modelo.id);
    setModelosSalvos(novaLista);
    salvarModelosLocais(novaLista);
    if (modelo.origem === 'nuvem' && !String(modelo.id).startsWith('local_')) {
      try {
        await supabase.from('escolas_gabaritos_modelos').delete().eq('id', modelo.id);
      } catch {
        // ignora erro silenciosamente
      }
    }
    setAvisoSucesso(`Modelo "${modelo.nome}" removido da biblioteca.`);
  };

  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-[#111a30] border border-slate-200 dark:border-[#2b3954] w-full max-w-4xl max-h-[94dvh] sm:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="shrink-0 px-4 py-3.5 bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-emerald-800 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Camera size={18} />
            </div>
            <div className="min-w-0">
              <span className="block text-[9px] font-black uppercase tracking-widest text-emerald-200">
                Correção Inteligente · Cartão-Resposta
              </span>
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                Corrigir Avaliação por Foto / Scanner
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Barra de Seleção da Avaliação + Abas */}
        <div className="shrink-0 px-4 py-3 bg-slate-50 dark:bg-[#0d162a] border-b border-slate-200 dark:border-[#24334f] flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="flex-1 min-w-0">
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Avaliação de Destino (Obrigatório conferir)
            </label>
            <select
              value={avaliacaoAlvoId}
              onChange={(e) => {
                setAvaliacaoAlvoId(e.target.value);
                limparLeituraAtual();
              }}
              className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 ${
                !avaliacaoAlvoId
                  ? 'border-amber-400 dark:border-amber-500/80 focus:ring-amber-500/30'
                  : opcaoSelecionada && opcaoSelecionada.qtdNotas > 0
                  ? 'border-amber-300 dark:border-amber-700/80 focus:ring-amber-500/30'
                  : 'border-emerald-300 dark:border-emerald-700/80 focus:ring-emerald-500/30'
              }`}
            >
              {opcoesAvaliacao.length === 0 ? (
                <option value="">Nenhuma avaliação cadastrada</option>
              ) : (
                <>
                  <option value="">-- Selecione a avaliação de destino --</option>
                  {opcoesAvaliacao.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.nome} ({op.qtdNotas > 0 ? `${op.qtdNotas} nota${op.qtdNotas > 1 ? 's' : ''} lançada${op.qtdNotas > 1 ? 's' : ''}` : 'vazia · 0 notas'})
                    </option>
                  ))}
                </>
              )}
            </select>

            {avaliacaoAlvoId && opcaoSelecionada && (
              <div className={`mt-1.5 flex items-center gap-1.5 text-[10px] font-bold ${
                opcaoSelecionada.qtdNotas > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}>
                {opcaoSelecionada.qtdNotas > 0 ? (
                  <>
                    <ShieldAlert size={12} className="shrink-0" />
                    <span>
                      Atenção: esta avaliação já possui {opcaoSelecionada.qtdNotas} nota(s) na caderneta. Alunos já avaliados exigirão confirmação explícita.
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={12} className="shrink-0" />
                    <span>Avaliação vazia (0 notas lançadas). Pronta para receber novas correções.</span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] self-stretch sm:self-center shrink-0">
            <button
              type="button"
              onClick={() => setAbaModal('corrigir')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-extrabold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                abaModal === 'corrigir'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Camera size={13} />
              <span>Corrigir Cartão</span>
            </button>
            <button
              type="button"
              onClick={() => setAbaModal('gabarito')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-extrabold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                abaModal === 'gabarito'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardCheck size={13} />
              <span>Gabarito ({questoes.length})</span>
            </button>
          </div>
        </div>

        {/* Inputs ocultos de arquivo / câmera */}
        <input
          ref={inputGabaritoRef}
          type="file"
          accept="application/pdf,image/*"
          onChange={handleImportarGabaritoArquivo}
          className="hidden"
        />
        <input
          ref={inputCameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleProcessarFotoCartao}
          className="hidden"
        />
        <input
          ref={inputArquivoCartaoRef}
          type="file"
          accept="image/*,application/pdf"
          onChange={handleProcessarFotoCartao}
          className="hidden"
        />

        {/* Conteúdo Rolável */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Feedbacks */}
          {processandoIA && (
            <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 flex items-center gap-3 text-blue-800 dark:text-blue-200">
              <Loader2 size={20} className="animate-spin shrink-0 text-blue-600 dark:text-blue-400" />
              <div>
                <p className="text-xs font-extrabold">{mensagemStatusIA || 'Processando com IA...'}</p>
                <p className="text-[11px] opacity-80">Isso leva apenas alguns segundos.</p>
              </div>
            </div>
          )}

          {erro && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2.5 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          {avisoSucesso && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              <CheckCircle2 size={16} className="shrink-0" />
              <span>{avisoSucesso}</span>
            </div>
          )}

          {/* ── BLOQUEIO DE SEGURANÇA ANTES DE SELECIONAR A AVALIAÇÃO DE DESTINO ── */}
          {!avaliacaoAlvoId ? (
            <div className="p-6 rounded-2xl border-2 border-dashed border-amber-300 dark:border-amber-700/60 bg-amber-50/60 dark:bg-amber-950/20 space-y-4">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 flex items-center justify-center">
                  <Lock size={24} />
                </div>
                <h4 className="text-sm font-extrabold text-slate-800 dark:text-white">
                  Passo 1: Selecione a Avaliação de Destino
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  Por segurança, nenhuma avaliação é pré-selecionada automaticamente. Escolha abaixo <strong>onde</strong> as notas corrigidas serão gravadas para evitar sobrescrever outra prova:
                </p>
              </div>

              {opcoesAvaliacao.length === 0 ? (
                <p className="text-center text-xs font-semibold text-rose-600 dark:text-rose-400">
                  Nenhuma avaliação cadastrada nesta turma. Crie uma avaliação na caderneta primeiro.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-2xl mx-auto">
                  {opcoesAvaliacao.map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => {
                        setAvaliacaoAlvoId(op.id);
                        limparLeituraAtual();
                      }}
                      className="px-3.5 py-3 rounded-xl bg-white dark:bg-[#17223b] hover:bg-blue-50 dark:hover:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] hover:border-blue-400 dark:hover:border-blue-500 flex items-center justify-between gap-2 text-left transition cursor-pointer shadow-2xs"
                    >
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-slate-400 dark:text-slate-400 truncate">
                          {op.discNome}
                        </span>
                        <span className="block text-xs font-extrabold text-slate-800 dark:text-white truncate">
                          {op.itemNome}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${
                          op.qtdNotas > 0
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60'
                            : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                        }`}
                      >
                        {op.qtdNotas > 0 ? `${op.qtdNotas} nota${op.qtdNotas > 1 ? 's' : ''}` : 'Vazia'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
          <>
          {/* ── ABA 1: CORRIGIR CARTÃO ── */}
          {abaModal === 'corrigir' && (
            <>
              {questoes.length === 0 ? (
                <div className="p-6 rounded-2xl border-2 border-dashed border-slate-200 dark:border-[#2b3954] bg-slate-50/70 dark:bg-[#152038] text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300 flex items-center justify-center">
                    <FileText size={24} />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-800 dark:text-white">
                      Primeiro, defina o Gabarito desta avaliação
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                      Envie o <strong>Gabarito_professor.pdf</strong> (ou foto) para a IA montar automaticamente todas as questões objetivas e discursivas.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={processandoIA}
                      onClick={() => inputGabaritoRef.current?.click()}
                      className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-extrabold flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles size={15} />
                      <span>Importar Gabarito (PDF ou Foto)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAbaModal('gabarito')}
                      className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      Montar Manualmente
                    </button>
                  </div>

                  {modelosSalvos.length > 0 && (
                    <div className="pt-4 mt-3 border-t border-slate-200 dark:border-[#2b3954] text-left space-y-2 max-w-lg mx-auto">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <FolderOpen size={12} className="text-blue-500" />
                        Ou reutilizar um gabarito salvo ({modelosSalvos.length})
                      </span>
                      <div className="space-y-1.5">
                        {modelosSalvos.map((m) => {
                          const qList = Array.isArray(m.questoes) ? m.questoes : [];
                          const nObj = qList.filter((q) => q.tipo === 'objetiva').length;
                          const nDisc = qList.filter((q) => q.tipo === 'discursiva').length;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => handleAplicarModeloSalvo(m, true)}
                              className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#17223b] hover:bg-blue-50 dark:hover:bg-[#1c2b4a] border border-slate-200 dark:border-[#2b3954] flex items-center justify-between gap-2 text-left transition cursor-pointer"
                            >
                              <div className="min-w-0">
                                <span className="block text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                                  {m.nome}
                                </span>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {nObj} objetivas · {nDisc} discursivas
                                </span>
                              </div>
                              <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-extrabold shrink-0">
                                Usar
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : !cartaoLido ? (
                <div className="space-y-4">
                  {/* Resumo do gabarito ativo */}
                  <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/40 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <span className="font-extrabold text-blue-900 dark:text-blue-200 block">
                        Gabarito ativo{tituloGabarito ? `: ${tituloGabarito}` : ''}
                      </span>
                      <span className="text-[11px] text-blue-700 dark:text-blue-300">
                        {objetivas.length} objetivas · {discursivas.length} discursivas · Total {fmtPt(somaPesosGabarito)} pts
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAbaModal('gabarito')}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#17223b] border border-blue-200 dark:border-blue-800 text-[11px] font-bold text-blue-700 dark:text-blue-300 cursor-pointer"
                    >
                      Ver / Editar Gabarito
                    </button>
                  </div>

                  {/* Botões de Captura */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={processandoIA}
                      onClick={() => inputCameraRef.current?.click()}
                      className="p-5 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/20 flex flex-col items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer disabled:opacity-50"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center">
                        <Camera size={26} />
                      </div>
                      <span className="text-sm font-extrabold">Tirar Foto do Cartão</span>
                      <span className="text-[11px] text-emerald-100">Abrir câmera do celular</span>
                    </button>

                    <button
                      type="button"
                      disabled={processandoIA}
                      onClick={() => inputArquivoCartaoRef.current?.click()}
                      className="p-5 rounded-2xl bg-white dark:bg-[#17223b] hover:bg-slate-50 dark:hover:bg-[#1c2b4a] border-2 border-dashed border-slate-300 dark:border-[#2b3954] text-slate-800 dark:text-slate-100 flex flex-col items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer disabled:opacity-50"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-300 flex items-center justify-center">
                        <Upload size={24} />
                      </div>
                      <span className="text-sm font-extrabold">Enviar Foto / Scanner</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">Galeria, imagem ou PDF escaneado</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                    Dica: fotografe a folha inteira de cima, em local bem iluminado e sem sombras fortes sobre os quadradinhos.
                  </p>

                  {/* Histórico da sessão atual */}
                  {historicoSessao.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <h5 className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Corrigidos nesta sessão ({historicoSessao.length})
                      </h5>
                      <div className="space-y-1.5">
                        {historicoSessao.map((h) => (
                          <div
                            key={h.id}
                            className="px-3 py-2 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/60 dark:border-emerald-800/40 flex items-center justify-between text-xs"
                          >
                            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">{h.alunoNome}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                Obj: {h.acertosObj}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white font-black text-xs">
                                {fmtPt(h.nota)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* ── TELA DE CONFERÊNCIA + DISCURSIVAS POR TOQUE RÁPIDO ── */
                <div className="space-y-4">
                  {/* Card do Aluno + Placar em Tempo Real */}
                  <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <UserCheck size={12} className="text-emerald-500" />
                          Aluno Identificado
                        </label>
                        {nomeLidoIA && (
                          <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-300 truncate max-w-[200px]">
                            Lido no papel: "{nomeLidoIA}"
                          </span>
                        )}
                      </div>
                      <select
                        value={alunoSelecionadoId}
                        onChange={(e) => setAlunoSelecionadoId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#0d162a] text-xs font-bold text-slate-800 dark:text-slate-100"
                      >
                        <option value="">-- Selecione o aluno da turma --</option>
                        {alunosAtivos.map((a) => (
                          <option key={a.aluno_id} value={a.aluno_id}>
                            {a.alunos?.pessoas?.nome || 'Sem nome'}
                          </option>
                        ))}
                      </select>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {previewFoto && (
                          <button
                            type="button"
                            onClick={() => setMostrarFoto((v) => !v)}
                            className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0d162a] border border-slate-200 dark:border-[#2b3954] text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                          >
                            {mostrarFoto ? <EyeOff size={12} /> : <Eye size={12} />}
                            <span>{mostrarFoto ? 'Ocultar Foto' : 'Ver Foto do Cartão'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={limparLeituraAtual}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0d162a] border border-slate-200 dark:border-[#2b3954] text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          <span>Nova Foto</span>
                        </button>
                      </div>
                    </div>

                    {/* Placar */}
                    <div className="flex items-center justify-between md:justify-end gap-3 px-4 py-2.5 rounded-xl bg-gradient-to-br from-[#172554] to-emerald-900 text-white shrink-0">
                      <div className="text-[11px] space-y-0.5">
                        <div>
                          <span className="text-blue-200">Objetivas:</span>{' '}
                          <strong>{resumoCorrecao.acertosObj}/{resumoCorrecao.totalObj}</strong>{' '}
                          <span className="text-emerald-200">({fmtPt(resumoCorrecao.ptsObj)})</span>
                        </div>
                        {discursivas.length > 0 && (
                          <div>
                            <span className="text-blue-200">Discursivas:</span>{' '}
                            <strong>{resumoCorrecao.discAvaliadas}/{resumoCorrecao.totalDisc}</strong>{' '}
                            <span className="text-emerald-200">({fmtPt(resumoCorrecao.ptsDisc)})</span>
                          </div>
                        )}
                      </div>
                      <div className="pl-3 border-l border-white/20 text-right">
                        <span className="block text-[9px] font-black uppercase tracking-wider text-emerald-200">
                          Nota Final
                        </span>
                        <span className="text-2xl font-black leading-none">
                          {fmtPt(resumoCorrecao.notaFinal)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* ── PROTEÇÃO CONTRA SOBRESCRITA DE NOTA JÁ LANÇADA ── */}
                  {alunoSelecionadoId && notaExistenteAluno !== null && (
                    <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border-2 border-amber-400 dark:border-amber-600/80 space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1 text-xs">
                          <p className="font-black text-amber-900 dark:text-amber-200">
                            Proteção contra sobrescrita: este aluno já possui nota nesta avaliação!
                          </p>
                          <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                            Destino: <strong>{opcaoSelecionada?.nome}</strong> · Nota atual na caderneta:{' '}
                            <strong className="px-1.5 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/70 text-amber-950 dark:text-amber-100">
                              {typeof notaExistenteAluno === 'number' ? fmtPt(notaExistenteAluno) : notaExistenteAluno}
                            </strong>{' '}
                            → Nova nota: <strong>{fmtPt(resumoCorrecao.notaFinal)}</strong>
                          </p>
                          {obsExistenteAluno && (
                            <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-1 italic truncate" title={obsExistenteAluno}>
                              Obs. anterior: {obsExistenteAluno}
                            </p>
                          )}
                        </div>
                      </div>

                      <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/80 dark:bg-[#0d162a] border border-amber-300 dark:border-amber-700/70 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={confirmarSobrescrita}
                          onChange={(e) => setConfirmarSobrescrita(e.target.checked)}
                          className="w-4 h-4 rounded accent-amber-600 cursor-pointer shrink-0"
                        />
                        <span className="text-xs font-extrabold text-amber-950 dark:text-amber-100">
                          Autorizar substituição da nota atual ({typeof notaExistenteAluno === 'number' ? fmtPt(notaExistenteAluno) : notaExistenteAluno}) pela nova nota ({fmtPt(resumoCorrecao.notaFinal)})
                        </span>
                      </label>
                    </div>
                  )}

                  {/* Preview expansível da foto */}
                  {mostrarFoto && previewFoto && (
                    <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-[#2b3954] bg-black/5">
                      <img
                        src={previewFoto}
                        alt="Foto do cartão-resposta"
                        className="w-full max-h-[420px] object-contain mx-auto"
                      />
                    </div>
                  )}

                  {/* 1. Conferência das Questões Objetivas */}
                  {objetivas.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                          Questões Objetivas ({resumoCorrecao.acertosObj}/{objetivas.length} acertos)
                        </h4>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          Toque em qualquer letra para ajustar
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {objetivas.map((q) => {
                          const resp = respostasObjetivas[q.numero] || { marcada: '', status: 'branco' };
                          const acertou = resp.status !== 'dupla' && resp.marcada === q.gabarito;
                          const duvida = resp.status === 'duvida';
                          const dupla = resp.status === 'dupla';

                          return (
                            <div
                              key={q.numero}
                              className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition ${
                                duvida
                                  ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/60'
                                  : acertou
                                  ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/50'
                                  : 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/50'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-7 h-7 rounded-lg bg-slate-800 dark:bg-[#0d162a] text-white text-[11px] font-black flex items-center justify-center shrink-0">
                                  {String(q.numero).padStart(2, '0')}
                                </span>
                                <div className="text-[10px] leading-tight">
                                  <span className="block font-bold text-slate-600 dark:text-slate-300">
                                    Gab: <strong className="text-slate-900 dark:text-white">{q.gabarito}</strong>
                                  </span>
                                  {dupla && (
                                    <span className="text-rose-600 dark:text-rose-400 font-bold">Dupla/Rasura</span>
                                  )}
                                  {duvida && (
                                    <span className="text-amber-600 dark:text-amber-400 font-bold">Conferir</span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {LETRAS_PADRAO.map((letra) => {
                                  const selecionada = resp.marcada === letra && !dupla;
                                  const isGab = q.gabarito === letra;
                                  return (
                                    <button
                                      key={letra}
                                      type="button"
                                      onClick={() => handleAlterarMarcacaoObjetiva(q.numero, selecionada ? '' : letra)}
                                      className={`w-7 h-7 rounded-lg text-[11px] font-black transition cursor-pointer border ${
                                        selecionada
                                          ? isGab
                                            ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                                            : 'bg-rose-600 text-white border-rose-500 shadow-xs'
                                          : isGab
                                          ? 'bg-white dark:bg-[#17223b] text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                          : 'bg-white dark:bg-[#17223b] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-[#2b3954]'
                                      }`}
                                      title={`Marcar ${letra}`}
                                    >
                                      {letra}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 2. Discursivas por Toque Rápido (com Gabarito na Tela) */}
                  {discursivas.length > 0 && (
                    <div className="space-y-2.5 pt-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                          Questões Discursivas ({resumoCorrecao.discAvaliadas}/{discursivas.length} avaliadas)
                        </h4>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          Toque rápido com o gabarito abaixo
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {discursivas.map((q) => {
                          const escolha = notasDiscursivas[q.numero];
                          const peso = Number(q.peso) || 0;
                          const meioPeso = Math.round((peso / 2) * 100) / 100;

                          return (
                            <div
                              key={q.numero}
                              className="p-3.5 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] space-y-2.5"
                            >
                              <div className="flex items-start gap-2.5">
                                <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                                  {String(q.numero).padStart(2, '0')}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                                      Resposta Esperada (Gabarito)
                                    </span>
                                    <span className="text-[10px] font-bold text-slate-400">
                                      Vale {fmtPeso(peso)} pt
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">
                                    {q.referencia || 'Sem texto de referência cadastrado no gabarito.'}
                                  </p>
                                </div>
                              </div>

                              <div className="grid grid-cols-3 gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleAvaliarDiscursiva(q.numero, 'certo')}
                                  className={`py-2 px-2 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1 transition cursor-pointer ${
                                    escolha === 'certo'
                                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                                      : 'bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50 hover:bg-emerald-100 dark:hover:bg-emerald-950/40'
                                  }`}
                                >
                                  <Check size={14} />
                                  <span>Certo ({fmtPeso(peso)})</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleAvaliarDiscursiva(q.numero, 'parcial')}
                                  className={`py-2 px-2 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1 transition cursor-pointer ${
                                    escolha === 'parcial'
                                      ? 'bg-amber-500 text-white border-amber-400 shadow-sm'
                                      : 'bg-amber-50/60 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/50 hover:bg-amber-100 dark:hover:bg-amber-950/40'
                                  }`}
                                >
                                  <span>◐ Parcial ({fmtPeso(meioPeso)})</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleAvaliarDiscursiva(q.numero, 'errado')}
                                  className={`py-2 px-2 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1 transition cursor-pointer ${
                                    escolha === 'errado'
                                      ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                                      : 'bg-rose-50/60 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/50 hover:bg-rose-100 dark:hover:bg-rose-950/40'
                                  }`}
                                >
                                  <XCircle size={14} />
                                  <span>Errado (0)</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ── ABA 2: GABARITO DA AVALIAÇÃO ── */}
          {abaModal === 'gabarito' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
                <div className="text-xs">
                  <span className="font-extrabold text-slate-800 dark:text-white block">
                    {questoes.length} questões ({objetivas.length} obj · {discursivas.length} disc)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Soma dos pontos: <strong className={Math.abs(somaPesosGabarito - 10) < 0.05 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>{fmtPt(somaPesosGabarito)}</strong> / 10,0
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={processandoIA}
                    onClick={() => inputGabaritoRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles size={13} />
                    <span>Importar PDF / Foto</span>
                  </button>
                  {questoes.length > 0 && (
                    <button
                      type="button"
                      onClick={handleDistribuirPesos}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0d162a] border border-slate-200 dark:border-[#2b3954] text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                      title="Dividir 10 pontos igualmente entre todas as questões"
                    >
                      Igualar 10 pts
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAdicionarQuestao}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={13} />
                    <span>Questão</span>
                  </button>
                </div>
              </div>

              {/* Salvar Gabarito na Biblioteca Reutilizável */}
              {questoes.length > 0 && (
                <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      <Bookmark size={12} />
                      Salvar Gabarito para Avaliações Futuras
                    </span>
                    {nuvemDisponivel && (
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <Cloud size={11} />
                        Sincronizado na nuvem
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={nomeNovoModelo}
                      onChange={(e) => setNomeNovoModelo(e.target.value)}
                      placeholder="Ex: Escola de Líderes - Módulo I - II Avaliação"
                      className="flex-1 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-white dark:bg-[#0d162a] text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                    <button
                      type="button"
                      disabled={salvandoModelo}
                      onClick={handleSalvarModeloBiblioteca}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {salvandoModelo ? <Loader2 size={13} className="animate-spin" /> : <Bookmark size={13} />}
                      <span>Salvar na Biblioteca</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Biblioteca de Gabaritos Salvos */}
              {modelosSalvos.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <FolderOpen size={12} className="text-blue-500" />
                    Biblioteca de Gabaritos Salvos ({modelosSalvos.length})
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {modelosSalvos.map((m) => {
                      const qList = Array.isArray(m.questoes) ? m.questoes : [];
                      const nObj = qList.filter((q) => q.tipo === 'objetiva').length;
                      const nDisc = qList.filter((q) => q.tipo === 'discursiva').length;
                      const soma = Math.round(qList.reduce((acc, q) => acc + (Number(q.peso) || 0), 0) * 100) / 100;
                      return (
                        <div
                          key={m.id}
                          className="p-2.5 rounded-xl bg-white dark:bg-[#0d162a] border border-slate-200 dark:border-[#2b3954] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="block text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate" title={m.nome}>
                              {m.nome}
                            </span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {nObj} obj · {nDisc} disc · {fmtPt(soma)} pts
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleAplicarModeloSalvo(m, false)}
                              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-extrabold cursor-pointer"
                            >
                              Usar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExcluirModeloSalvo(m)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title="Excluir da biblioteca"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {questoes.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-[#2b3954] rounded-2xl">
                  Nenhuma questão no gabarito ainda. Clique em <strong>Importar PDF / Foto</strong> ou adicione questões manualmente.
                </div>
              ) : (
                <div className="space-y-2">
                  {questoes.map((q, idx) => (
                    <div
                      key={`${q.numero}-${idx}`}
                      className="p-3 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] flex flex-col gap-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-slate-800 dark:bg-[#0d162a] text-white text-[11px] font-black flex items-center justify-center shrink-0">
                          {String(q.numero).padStart(2, '0')}
                        </span>

                        <select
                          value={q.tipo}
                          onChange={(e) => handleAtualizarQuestao(idx, 'tipo', e.target.value)}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#0d162a] text-xs font-bold text-slate-700 dark:text-slate-200"
                        >
                          <option value="objetiva">Objetiva</option>
                          <option value="discursiva">Discursiva</option>
                        </select>

                        {q.tipo === 'objetiva' && (
                          <div className="flex items-center gap-1">
                            {LETRAS_PADRAO.map((l) => (
                              <button
                                key={l}
                                type="button"
                                onClick={() => handleAtualizarQuestao(idx, 'gabarito', l)}
                                className={`w-7 h-7 rounded-lg text-xs font-black border cursor-pointer transition ${
                                  q.gabarito === l
                                    ? 'bg-blue-600 text-white border-blue-500'
                                    : 'bg-slate-50 dark:bg-[#0d162a] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-[#2b3954]'
                                }`}
                              >
                                {l}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center gap-1 ml-auto">
                          <span className="text-[10px] font-bold text-slate-400">Pts:</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="10"
                            value={q.peso}
                            onChange={(e) => handleAtualizarQuestao(idx, 'peso', parseFloat(e.target.value) || 0)}
                            className="w-16 px-2 py-1 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#0d162a] text-xs font-bold text-slate-800 dark:text-slate-100 text-center"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoverQuestao(idx)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Remover questão"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {q.tipo === 'discursiva' && (
                        <textarea
                          rows={2}
                          value={q.referencia || ''}
                          onChange={(e) => handleAtualizarQuestao(idx, 'referencia', e.target.value)}
                          placeholder="Resposta esperada pelo professor (exibida na tela na hora de corrigir)..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#0d162a] text-xs text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/30"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          </>
          )}
        </div>

        {/* Rodapé */}
        <div className="shrink-0 px-4 py-3 bg-slate-50 dark:bg-[#0d162a] border-t border-slate-200 dark:border-[#24334f] flex items-center justify-between gap-2">
          {avaliacaoAlvoId && abaModal === 'corrigir' && cartaoLido ? (
            <>
              <button
                type="button"
                onClick={limparLeituraAtual}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#17223b] cursor-pointer"
              >
                Descartar
              </button>
              <button
                type="button"
                disabled={salvandoNota || !alunoSelecionadoId || (notaExistenteAluno !== null && !confirmarSobrescrita)}
                onClick={handleConfirmarELancarNota}
                className={`px-5 py-2.5 rounded-xl text-white text-xs font-black uppercase tracking-wide shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  notaExistenteAluno !== null
                    ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 shadow-amber-600/25'
                    : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-600/25'
                }`}
              >
                {salvandoNota ? <Loader2 size={14} className="animate-spin" /> : notaExistenteAluno !== null ? <ShieldAlert size={15} /> : <CheckCircle2 size={15} />}
                <span>
                  {notaExistenteAluno !== null
                    ? confirmarSobrescrita
                      ? `Substituir Nota (${typeof notaExistenteAluno === 'number' ? fmtPt(notaExistenteAluno) : notaExistenteAluno} → ${fmtPt(resumoCorrecao.notaFinal)})`
                      : 'Confirme a substituição acima'
                    : `Lançar Nota (${fmtPt(resumoCorrecao.notaFinal)}) e Próximo`}
                </span>
              </button>
            </>
          ) : avaliacaoAlvoId && abaModal === 'gabarito' && questoes.length > 0 ? (
            <>
              <button
                type="button"
                onClick={onFechar}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => setAbaModal('corrigir')}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold flex items-center gap-2 shadow-md cursor-pointer"
              >
                <Camera size={14} />
                <span>Ir para Correção por Foto →</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onFechar}
              className="ml-auto px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
