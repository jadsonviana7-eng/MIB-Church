import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import Impressao from './Impressao';
import './avaliacoes.css';
import {
  Sparkles,
  Printer,
  Save,
  FileText,
  Users,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Bookmark,
  Trash2,
  X,
  ClipboardList,
  Plus,
  Cloud
} from 'lucide-react';

const STORAGE_KEY_PROVAS = 'mib_escola_provas_geradas_v1';
const STORAGE_KEY_MODELOS_GABARITO = 'mib_escola_gabaritos_modelos_v1';
const LETRAS = ['A', 'B', 'C', 'D'];
const EMPTY_ARRAY = [];

const INICIAL = {
  escola: 'Escola de Líderes Betesda',
  titulo: '',
  disciplina: '',
  professor: '',
  anoLetivo: String(new Date().getFullYear()),
  turmaId: '',
  turma: '',
  ano: '',
  fechadas: 18,
  abertas: 7,
  nivel: 'médio',
  instrucoes: '',
  texto: ''
};

function lerProvasSalvas() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROVAS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function gravarProvasSalvas(lista) {
  try {
    localStorage.setItem(STORAGE_KEY_PROVAS, JSON.stringify(lista || []));
  } catch (err) {
    console.warn('Não foi possível salvar provas no dispositivo:', err);
  }
}

function lerBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || '').split(',')[1] || '');
    r.onerror = () => reject(new Error('Falha ao ler arquivo.'));
    r.readAsDataURL(file);
  });
}

export default function GeradorAvaliacoes({
  aberto = true,
  onFechar,
  turmaAtual = null,
  turmas = EMPTY_ARRAY,
  escolas = EMPTY_ARRAY,
  disciplinas = EMPTY_ARRAY,
  alunosTurma = EMPTY_ARRAY,
  modal = true
}) {
  const [f, setF] = useState(INICIAL);
  const [arquivo, setArquivo] = useState(null);
  const [alunosSelecionados, setAlunosSelecionados] = useState([]);
  const [carregandoAlunos, setCarregandoAlunos] = useState(false);
  const [disciplinasDisponiveis, setDisciplinasDisponiveis] = useState([]);
  const [carregandoDisciplinas, setCarregandoDisciplinas] = useState(false);
  const [salvas, setSalvas] = useState(() => lerProvasSalvas());
  const [provaAtualId, setProvaAtualId] = useState(null);
  const [salvandoProva, setSalvandoProva] = useState(false);
  const [nuvemProvasDisponivel, setNuvemProvasDisponivel] = useState(false);
  const [questoes, setQuestoes] = useState([]);
  const [modoImpressao, setModoImpressao] = useState('prova');
  const [status, setStatus] = useState({ tipo: '', texto: '' });
  const [ocupado, setOcupado] = useState(false);
  const [salvandoGabarito, setSalvandoGabarito] = useState(false);

  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  // Normaliza lista de alunos da turma recebida via props
  const alunosDaTurmaAtual = useMemo(() => {
    return (alunosTurma || [])
      .filter((a) => !['desistente', 'inativo', 'trancado'].includes(String(a.status || '').toLowerCase()))
      .map((a) => ({
        id: a.aluno_id || a.id,
        nome: a.alunos?.pessoas?.nome || a.nome || 'Sem nome'
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [alunosTurma]);

  // Carrega provas salvas do Supabase (com fallback automático para localStorage)
  useEffect(() => {
    if (!aberto) return;
    let ativo = true;
    setSalvas(lerProvasSalvas());

    (async () => {
      try {
        const { data, error } = await supabase
          .from('escolas_provas_geradas')
          .select('*')
          .order('updated_at', { ascending: false });
        if (!ativo) return;
        if (!error && Array.isArray(data)) {
          setNuvemProvasDisponivel(true);
          const normalizadas = data.map((p) => ({
            id: p.id,
            escola: p.escola || '',
            titulo: p.titulo || '',
            disciplina: p.disciplina || '',
            professor: p.professor || '',
            turmaId: p.turma_id || '',
            turma: p.turma || '',
            ano: p.ano || '',
            anoLetivo: p.ano_letivo || String(new Date().getFullYear()),
            nivel: p.nivel || 'médio',
            fechadas: Number(p.fechadas ?? 0),
            abertas: Number(p.abertas ?? 0),
            instrucoes: p.instrucoes || '',
            questoes: Array.isArray(p.questoes) ? p.questoes : [],
            criadaEm: p.created_at,
            origem: 'nuvem'
          }));
          const locaisPendentes = lerProvasSalvas().filter(
            (loc) => String(loc.id || '').startsWith('prova_') &&
              !normalizadas.some((n) => String(n.titulo || '').toLowerCase() === String(loc.titulo || '').toLowerCase())
          );
          const mescladas = [...normalizadas, ...locaisPendentes];
          setSalvas(mescladas);
          gravarProvasSalvas(mescladas);
        } else {
          setNuvemProvasDisponivel(false);
        }
      } catch {
        if (ativo) setNuvemProvasDisponivel(false);
      }
    })();

    return () => { ativo = false; };
  }, [aberto]);

  // Pré-preenche dados quando aberto a partir de uma turma específica (ou se só houver 1 turma cadastrada)
  useEffect(() => {
    if (!aberto) return;
    setSalvas(lerProvasSalvas());

    const alvo = turmaAtual || (turmas && turmas.length === 1 ? turmas[0] : null);
    if (alvo) {
      const escolaObj = (escolas || []).find((e) => String(e.id) === String(alvo.escola_id));
      const primeiraDisc = turmaAtual ? (disciplinas || [])[0] : null;
      setF((prev) => ({
        ...prev,
        escola: escolaObj?.nome || prev.escola || 'Escola de Líderes Betesda',
        turmaId: String(alvo.id),
        turma: alvo.nome || '',
        ano: String(alvo.ano || prev.ano || ''),
        disciplina: prev.disciplina || primeiraDisc?.disciplinas?.nome || '',
        professor: prev.professor || primeiraDisc?.professores?.pessoas?.nome || ''
      }));
      if (turmaAtual) {
        setAlunosSelecionados(alunosDaTurmaAtual);
      }
    }
  }, [aberto, turmaAtual, turmas, escolas, disciplinas, alunosDaTurmaAtual]);

  // Se o usuário trocar de turma no seletor (modo painel central), busca os alunos matriculados no Supabase
  useEffect(() => {
    if (!aberto || !f.turmaId) return;
    if (turmaAtual && String(turmaAtual.id) === String(f.turmaId)) {
      setAlunosSelecionados(alunosDaTurmaAtual);
      return;
    }

    let ativo = true;
    setCarregandoAlunos(true);
    (async () => {
      try {
        const { data } = await supabase
          .from('alunos_turmas')
          .select('id, aluno_id, status, alunos(id, pessoas(nome))')
          .eq('turma_id', f.turmaId);
        if (!ativo) return;
        const lista = (data || [])
          .filter((a) => !['desistente', 'inativo', 'trancado'].includes(String(a.status || '').toLowerCase()))
          .map((a) => ({
            id: a.aluno_id || a.id,
            nome: a.alunos?.pessoas?.nome || 'Sem nome'
          }))
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        setAlunosSelecionados(lista);
      } catch {
        if (ativo) setAlunosSelecionados([]);
      } finally {
        if (ativo) setCarregandoAlunos(false);
      }
    })();

    return () => { ativo = false; };
  }, [aberto, f.turmaId, turmaAtual?.id, alunosTurma]);

  // Carrega disciplinas cadastradas em Gestão de Turmas (turmas_disciplinas)
  useEffect(() => {
    if (!aberto) return;

    if (turmaAtual && f.turmaId && String(turmaAtual.id) === String(f.turmaId) && disciplinas.length > 0) {
      const listaProp = disciplinas
        .map((d) => ({
          id: String(d.id),
          nome: d.disciplinas?.nome || d.nome || '',
          professor: d.professores?.pessoas?.nome || ''
        }))
        .filter((d) => d.nome);
      setDisciplinasDisponiveis(listaProp);
      setCarregandoDisciplinas(false);
      if (listaProp.length === 1) {
        setF((prev) => ({
          ...prev,
          disciplina: prev.disciplina || listaProp[0].nome,
          professor: prev.professor || listaProp[0].professor
        }));
      }
      return;
    }

    let ativo = true;
    setCarregandoDisciplinas(true);
    (async () => {
      try {
        let q = supabase
          .from('turmas_disciplinas')
          .select('*, disciplinas(id, nome), professores(id, pessoa_id, pessoas(nome))');
        if (f.turmaId) {
          q = q.eq('turma_id', f.turmaId);
        }
        const { data, error } = await q;
        if (!ativo) return;

        let lista = [];
        if (!error && Array.isArray(data) && data.length > 0) {
          const mapaUnico = new Map();
          data.forEach((d) => {
            const nome = String(d.disciplinas?.nome || d.nome || '').trim();
            if (!nome) return;
            const key = nome.toLowerCase();
            if (!mapaUnico.has(key)) {
              mapaUnico.set(key, {
                id: String(d.id),
                nome,
                professor: d.professores?.pessoas?.nome || ''
              });
            }
          });
          lista = Array.from(mapaUnico.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        } else if (!f.turmaId) {
          const fallback = await supabase.from('disciplinas').select('id, nome').order('nome');
          if (!ativo) return;
          lista = (fallback.data || [])
            .map((d) => ({ id: String(d.id), nome: String(d.nome || '').trim(), professor: '' }))
            .filter((d) => d.nome);
        }

        setDisciplinasDisponiveis(lista);

        // Se a turma tiver exatamente 1 disciplina cadastrada, já seleciona e preenche o professor
        if (f.turmaId && lista.length === 1) {
          setF((prev) => ({
            ...prev,
            disciplina: lista[0].nome,
            professor: lista[0].professor || prev.professor
          }));
        }
      } catch {
        if (ativo) setDisciplinasDisponiveis([]);
      } finally {
        if (ativo) setCarregandoDisciplinas(false);
      }
    })();

    return () => { ativo = false; };
  }, [aberto, f.turmaId, turmaAtual?.id, disciplinas]);

  const escolherDisciplina = (nomeDisc) => {
    const encontrada = disciplinasDisponiveis.find((d) => d.nome === nomeDisc);
    setF((x) => ({
      ...x,
      disciplina: nomeDisc,
      professor: encontrada?.professor || x.professor
    }));
  };

  const escolherTurma = (id) => {
    const t = (turmas || []).find((x) => String(x.id) === String(id));
    const escolaObj = t ? (escolas || []).find((e) => String(e.id) === String(t.escola_id)) : null;
    setF((x) => ({
      ...x,
      turmaId: id,
      turma: t?.nome || '',
      ano: String(t?.ano || ''),
      escola: escolaObj?.nome || x.escola
    }));
  };

  async function handleGerar(e) {
    e.preventDefault();
    if (arquivo && arquivo.size > 4.2 * 1024 * 1024) {
      setStatus({ tipo: 'erro', texto: 'O arquivo deve ter no máximo 4 MB.' });
      return;
    }

    setOcupado(true);
    setStatus({ tipo: 'info', texto: 'Gerando avaliação com IA… isso pode levar alguns segundos.' });

    try {
      const isPdf = arquivo && (arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name || ''));
      const textoExtra = arquivo && !isPdf ? `\n${await arquivo.text()}` : '';
      const textoFinal = `${f.texto || ''}${textoExtra}`.trim();
      const pdfBase64 = isPdf ? await lerBase64(arquivo) : '';

      if (!textoFinal && !pdfBase64) {
        throw new Error('Envie um arquivo PDF/TXT ou cole o conteúdo da lição.');
      }

      const resp = await fetch('/api/gerar-avaliacao-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texto: textoFinal,
          pdfBase64,
          fechadas: Number(f.fechadas),
          abertas: Number(f.abertas),
          nivel: f.nivel,
          ano: f.ano,
          disciplina: f.disciplina,
          instrucoes: f.instrucoes
        })
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao gerar avaliação.');
      }

      setQuestoes(data.questoes || []);
      setStatus({
        tipo: 'sucesso',
        texto: `${(data.questoes || []).length} questões geradas! Revise abaixo antes de salvar ou imprimir.`
      });
    } catch (err) {
      setStatus({ tipo: 'erro', texto: err?.message || 'Falha ao gerar avaliação.' });
    } finally {
      setOcupado(false);
    }
  }

  const editarQuestao = (idx, dados) => {
    setQuestoes((qs) => qs.map((q, i) => (i === idx ? { ...q, ...dados } : q)));
  };

  const removerQuestao = (idx) => {
    setQuestoes((qs) => qs.filter((_, i) => i !== idx));
  };

  const adicionarQuestaoManual = (tipo) => {
    setQuestoes((qs) => [
      ...qs,
      tipo === 'aberta'
        ? { tipo: 'aberta', enunciado: '', respostaEsperada: '' }
        : { tipo: 'fechada', enunciado: '', alternativas: ['', '', '', ''], correta: 0 }
    ]);
  };

  const imprimir = (modo) => {
    setModoImpressao(modo);
    const tituloAnterior = document.title;
    const baseLimpa = String(f.titulo || f.disciplina || 'Avaliacao')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const nomePdf = modo === 'cartoes'
      ? `Cartao de Respostas - ${baseLimpa}`
      : modo === 'gabarito'
      ? `Gabarito - ${baseLimpa}`
      : baseLimpa;

    document.title = nomePdf;
    document.body.classList.add('mib-print-avaliacao');
    const limpar = () => {
      document.body.classList.remove('mib-print-avaliacao');
      document.title = tituloAnterior;
      window.removeEventListener('afterprint', limpar);
    };
    window.addEventListener('afterprint', limpar);
    setTimeout(() => {
      window.print();
      setTimeout(limpar, 1500);
    }, 120);
  };

  const handleSalvarProva = async () => {
    if (!questoes.length) return;
    setSalvandoProva(true);
    try {
      const { texto, ...meta } = f;
      const tituloFinal = (meta.titulo || `Avaliação - ${meta.disciplina || 'Sem título'}`).trim();
      const payloadDb = {
        escola: meta.escola || '',
        titulo: tituloFinal,
        disciplina: meta.disciplina || '',
        professor: meta.professor || '',
        turma_id: meta.turmaId || '',
        turma: meta.turma || '',
        ano: meta.ano || '',
        ano_letivo: meta.anoLetivo || String(new Date().getFullYear()),
        nivel: meta.nivel || 'médio',
        fechadas: questoes.filter((q) => q.tipo === 'fechada').length,
        abertas: questoes.filter((q) => q.tipo === 'aberta').length,
        instrucoes: meta.instrucoes || '',
        questoes,
        updated_at: new Date().toISOString()
      };

      let registroFinal = {
        id: provaAtualId || `prova_${Date.now()}`,
        ...meta,
        titulo: tituloFinal,
        questoes,
        criadaEm: new Date().toISOString(),
        origem: 'local'
      };

      let salvouNaNuvem = false;
      try {
        if (provaAtualId && !String(provaAtualId).startsWith('prova_')) {
          const { data, error } = await supabase
            .from('escolas_provas_geradas')
            .update(payloadDb)
            .eq('id', provaAtualId)
            .select('*')
            .single();
          if (!error && data) {
            salvouNaNuvem = true;
            setNuvemProvasDisponivel(true);
            registroFinal = {
              id: data.id,
              ...meta,
              titulo: data.titulo,
              questoes: data.questoes,
              criadaEm: data.created_at,
              origem: 'nuvem'
            };
          }
        } else {
          const { data, error } = await supabase
            .from('escolas_provas_geradas')
            .insert([payloadDb])
            .select('*')
            .single();
          if (!error && data) {
            salvouNaNuvem = true;
            setNuvemProvasDisponivel(true);
            registroFinal = {
              id: data.id,
              ...meta,
              titulo: data.titulo,
              questoes: data.questoes,
              criadaEm: data.created_at,
              origem: 'nuvem'
            };
          }
        }
      } catch {
        // Fallback local silencioso se a tabela ainda não foi criada no Supabase
      }

      setProvaAtualId(registroFinal.id);
      const novaLista = [
        registroFinal,
        ...salvas.filter((x) => x.id !== registroFinal.id && x.id !== provaAtualId)
      ];
      setSalvas(novaLista);
      gravarProvasSalvas(novaLista);
      setStatus({
        tipo: 'sucesso',
        texto: salvouNaNuvem
          ? `Avaliação "${tituloFinal}" salva no banco de dados (Supabase)!`
          : `Avaliação "${tituloFinal}" salva neste dispositivo! (Execute supabase_provas_geradas.sql no Supabase para sincronizar na nuvem.)`
      });
    } finally {
      setSalvandoProva(false);
    }
  };

  const handleAbrirSalva = (id) => {
    const a = salvas.find((x) => String(x.id) === String(id));
    if (!a) return;
    const { questoes: qs, criadaEm, id: _id, origem: _origem, ...meta } = a;
    setProvaAtualId(a.id);
    setF({ ...INICIAL, ...meta });
    setQuestoes(Array.isArray(qs) ? qs : []);
    setStatus({ tipo: 'info', texto: `Avaliação "${a.titulo}" carregada.` });
  };

  const handleExcluirSalva = async (id) => {
    const alvo = salvas.find((x) => String(x.id) === String(id));
    if (!alvo) return;
    const novaLista = salvas.filter((x) => String(x.id) !== String(id));
    setSalvas(novaLista);
    gravarProvasSalvas(novaLista);
    if (String(provaAtualId) === String(id)) {
      setProvaAtualId(null);
    }
    if (alvo.origem === 'nuvem' && !String(alvo.id).startsWith('prova_')) {
      try {
        await supabase.from('escolas_provas_geradas').delete().eq('id', alvo.id);
      } catch {
        // ignora erro silenciosamente
      }
    }
    setStatus({ tipo: 'info', texto: `Avaliação "${alvo.titulo}" excluída.` });
  };

  // Integração direta com o Corretor por Foto: salva o gabarito na Biblioteca de Gabaritos!
  const handleEnviarParaBibliotecaGabaritos = async () => {
    if (!questoes.length) return;
    setSalvandoGabarito(true);
    try {
      const nomeModelo = (f.titulo || f.disciplina || 'Avaliação Gerada').trim();
      const pesoIgual = Math.round((10 / questoes.length) * 100) / 100;
      const gabaritoFormatado = questoes.map((q, idx) => ({
        numero: idx + 1,
        tipo: q.tipo === 'aberta' ? 'discursiva' : 'objetiva',
        gabarito: q.tipo === 'aberta' ? '' : (LETRAS[q.correta] || 'A'),
        peso: pesoIgual,
        referencia: q.tipo === 'aberta' ? (q.respostaEsperada || '') : (q.alternativas?.[q.correta] || '')
      }));

      let modeloFinal = {
        id: `local_${Date.now()}`,
        nome: nomeModelo,
        questoes: gabaritoFormatado,
        updated_at: new Date().toISOString(),
        origem: 'local'
      };

      try {
        const { data, error } = await supabase
          .from('escolas_gabaritos_modelos')
          .insert([{ nome: nomeModelo, questoes: gabaritoFormatado }])
          .select('id, nome, questoes, updated_at')
          .single();
        if (!error && data) {
          modeloFinal = { ...data, origem: 'nuvem' };
        }
      } catch {
        // Fallback local silencioso
      }

      const existentes = (() => {
        try {
          const raw = localStorage.getItem(STORAGE_KEY_MODELOS_GABARITO);
          const p = raw ? JSON.parse(raw) : [];
          return Array.isArray(p) ? p : [];
        } catch {
          return [];
        }
      })();
      const atualizados = [
        modeloFinal,
        ...existentes.filter((m) => String(m.nome || '').toLowerCase() !== nomeModelo.toLowerCase())
      ];
      localStorage.setItem(STORAGE_KEY_MODELOS_GABARITO, JSON.stringify(atualizados));

      setStatus({
        tipo: 'sucesso',
        texto: `Gabarito "${nomeModelo}" enviado para a Biblioteca do Corretor por Foto! Agora você já pode corrigir os cartões impressos pelo celular.`
      });
    } finally {
      setSalvandoGabarito(false);
    }
  };

  if (!aberto) return null;

  const corpo = (
    <div className="bg-white dark:bg-[#111a30] border border-slate-200 dark:border-[#2b3954] w-full max-w-5xl max-h-[94dvh] sm:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden">
      {/* Cabeçalho */}
      <div className="shrink-0 px-4 py-3.5 bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-indigo-800 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Sparkles size={18} />
          </div>
          <div className="min-w-0">
            <span className="block text-[9px] font-black uppercase tracking-widest text-blue-200">
              Escolas · Avaliações com IA
            </span>
            <h3 className="text-sm sm:text-base font-extrabold truncate">
              Gerador de Provas, Cartões de Respostas e Gabarito
            </h3>
          </div>
        </div>
        {onFechar && (
          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Conteúdo */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
        {/* Seletor de Avaliações Salvas */}
        {salvas.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] flex flex-wrap items-center gap-2">
            <ClipboardList size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              Provas salvas:
              {nuvemProvasDisponivel && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                  <Cloud size={10} /> Nuvem
                </span>
              )}
            </span>
            <select
              value={provaAtualId || ''}
              onChange={(e) => {
                if (!e.target.value) {
                  setProvaAtualId(null);
                  return;
                }
                handleAbrirSalva(e.target.value);
              }}
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#0d162a] text-xs font-bold text-slate-800 dark:text-slate-100"
            >
              <option value="">Abrir avaliação salva ({salvas.length})…</option>
              {salvas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.titulo} {a.turma ? `— ${a.turma}` : ''} ({a.questoes?.length || 0} questões)
                </option>
              ))}
            </select>
            {provaAtualId && (
              <button
                type="button"
                onClick={() => handleExcluirSalva(provaAtualId)}
                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200/60 dark:border-rose-800/50 cursor-pointer"
                title="Excluir esta avaliação salva"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}

        {/* Formulário de Geração */}
        <form onSubmit={handleGerar} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Escola
              </label>
              <input
                required
                value={f.escola}
                onChange={(e) => set('escola', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Turma ({carregandoAlunos ? 'carregando...' : `${alunosSelecionados.length} alunos`})
              </label>
              {turmas.length > 0 ? (
                <select
                  value={f.turmaId}
                  onChange={(e) => escolherTurma(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  <option value="">Selecione a turma</option>
                  {turmas.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.nome}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={f.turma}
                  onChange={(e) => set('turma', e.target.value)}
                  placeholder="Nome da turma"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
                />
              )}
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Disciplina / Módulo {carregandoDisciplinas ? '(carregando...)' : ''}
              </label>
              <select
                required
                value={f.disciplina}
                onChange={(e) => escolherDisciplina(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="">
                  {carregandoDisciplinas
                    ? 'Carregando disciplinas...'
                    : disciplinasDisponiveis.length === 0
                    ? 'Nenhuma disciplina cadastrada na turma'
                    : 'Selecione a disciplina / módulo'}
                </option>
                {f.disciplina && !disciplinasDisponiveis.some((d) => d.nome === f.disciplina) && (
                  <option value={f.disciplina}>{f.disciplina}</option>
                )}
                {disciplinasDisponiveis.map((d) => (
                  <option key={d.id} value={d.nome}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Título da Avaliação
              </label>
              <input
                required
                placeholder="Ex: II Avaliação do Módulo I"
                value={f.titulo}
                onChange={(e) => set('titulo', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Professor(a)
              </label>
              <input
                required
                placeholder="Nome do professor"
                value={f.professor}
                onChange={(e) => set('professor', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Ano Letivo
              </label>
              <input
                required
                value={f.anoLetivo}
                onChange={(e) => set('anoLetivo', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Questões Fechadas (A–D)
              </label>
              <input
                type="number"
                min="0"
                max="50"
                value={f.fechadas}
                onChange={(e) => set('fechadas', Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Questões Abertas (Discursivas)
              </label>
              <input
                type="number"
                min="0"
                max="50"
                value={f.abertas}
                onChange={(e) => set('abertas', Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-bold text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Nível de Dificuldade
              </label>
              <select
                value={f.nivel}
                onChange={(e) => set('nivel', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="fácil">Fácil</option>
                <option value="médio">Médio</option>
                <option value="difícil">Difícil</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Orientações para a IA (opcional)
            </label>
            <input
              value={f.instrucoes}
              onChange={(e) => set('instrucoes', e.target.value)}
              placeholder="Ex.: focar nas lições 4, 5 e 6; priorizar aplicação bíblica prática"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs font-semibold text-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Conteúdo Base (PDF, TXT ou MD — até 4 MB)
              </label>
              <input
                type="file"
                accept=".pdf,.txt,.md"
                onChange={(e) => setArquivo(e.target.files?.[0] || null)}
                className="w-full px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] text-xs text-slate-700 dark:text-slate-200 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white file:text-xs file:font-bold cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Ou cole o texto da lição / apostila
              </label>
              <textarea
                rows={3}
                value={f.texto}
                onChange={(e) => set('texto', e.target.value)}
                placeholder="Cole aqui o texto das lições que a IA deve usar como base..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] text-xs text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={ocupado}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold flex items-center gap-2 shadow-md shadow-indigo-600/25 cursor-pointer disabled:opacity-50"
            >
              {ocupado ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              <span>{ocupado ? 'Gerando Avaliação com IA…' : 'Gerar Avaliação com IA'}</span>
            </button>

            <button
              type="button"
              onClick={() => adicionarQuestaoManual('fechada')}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <Plus size={13} />
              <span>Questão Fechada</span>
            </button>
            <button
              type="button"
              onClick={() => adicionarQuestaoManual('aberta')}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <Plus size={13} />
              <span>Questão Aberta</span>
            </button>
          </div>
        </form>

        {/* Status / Feedback */}
        {status.texto && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              status.tipo === 'erro'
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
                : status.tipo === 'sucesso'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300'
            }`}
          >
            {status.tipo === 'erro' ? (
              <AlertTriangle size={15} className="shrink-0" />
            ) : status.tipo === 'sucesso' ? (
              <CheckCircle2 size={15} className="shrink-0" />
            ) : (
              <Loader2 size={15} className={`shrink-0 ${ocupado ? 'animate-spin' : ''}`} />
            )}
            <span>{status.texto}</span>
          </div>
        )}

        {/* Editor das Questões Geradas + Barra de Impressão */}
        {questoes.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-[#24334f]">
            {/* Barra de ações (Salvar / Imprimir / Enviar Gabarito) */}
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954]">
              <button
                type="button"
                disabled={salvandoProva}
                onClick={handleSalvarProva}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {salvandoProva ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{salvandoProva ? 'Salvando…' : provaAtualId ? 'Atualizar Prova' : 'Salvar Prova'}</span>
              </button>

              <button
                type="button"
                onClick={() => imprimir('prova')}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 dark:bg-[#0d162a] dark:hover:bg-[#1c2b4a] text-white border border-slate-700 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={14} />
                <span>Imprimir Prova</span>
              </button>

              <button
                type="button"
                onClick={() => imprimir('cartoes')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Users size={14} />
                <span>
                  Cartões ({alunosSelecionados.length > 0 ? `${alunosSelecionados.length} alunos` : 'Avulso'})
                </span>
              </button>

              <button
                type="button"
                onClick={() => imprimir('gabarito')}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <FileText size={14} />
                <span>Imprimir Gabarito</span>
              </button>

              <button
                type="button"
                disabled={salvandoGabarito}
                onClick={handleEnviarParaBibliotecaGabaritos}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ml-auto disabled:opacity-50"
                title="Salva o gabarito na Biblioteca para corrigir os cartões impressos por foto"
              >
                {salvandoGabarito ? <Loader2 size={14} className="animate-spin" /> : <Bookmark size={14} />}
                <span>Enviar Gabarito p/ Corretor por Foto</span>
              </button>
            </div>

            {/* Lista editável de questões */}
            <div className="space-y-3">
              {questoes.map((q, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-xl bg-white dark:bg-[#17223b] border border-slate-200 dark:border-[#2b3954] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-800 dark:bg-[#0d162a] text-white text-[11px] font-black">
                        Questão {String(i + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase ${
                          q.tipo === 'aberta'
                            ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {q.tipo === 'aberta' ? 'Discursiva' : 'Objetiva'}
                      </span>
                      <input
                        value={q.licao || ''}
                        onChange={(e) => editarQuestao(i, { licao: e.target.value })}
                        placeholder="Ex: LIÇÃO 7"
                        className="w-24 px-2 py-0.5 rounded-lg border border-orange-200 dark:border-orange-800/50 bg-orange-50/50 dark:bg-[#0d162a] text-[10px] font-extrabold uppercase text-orange-700 dark:text-orange-300"
                        title="Lição a que pertence esta questão"
                      />
                      <input
                        value={q.licaoSubtitulo || ''}
                        onChange={(e) => editarQuestao(i, { licaoSubtitulo: e.target.value })}
                        placeholder="Tema da lição (opcional)"
                        className="w-44 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#0d162a] text-[10px] text-slate-600 dark:text-slate-300"
                        title="Subtítulo/tema exibido na faixa da lição"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removerQuestao(i)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      title="Remover questão"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <textarea
                    rows={2}
                    value={q.enunciado}
                    onChange={(e) => editarQuestao(i, { enunciado: e.target.value })}
                    placeholder="Enunciado da questão..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#0d162a] text-xs font-semibold text-slate-800 dark:text-slate-100"
                  />

                  {q.tipo === 'fechada' ? (
                    <div className="space-y-1.5">
                      {(q.alternativas || ['', '', '', '']).map((t, j) => (
                        <div key={j} className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => editarQuestao(i, { correta: j })}
                            className={`w-7 h-7 rounded-lg text-xs font-black border shrink-0 cursor-pointer transition ${
                              q.correta === j
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-slate-50 dark:bg-[#0d162a] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-[#2b3954]'
                            }`}
                            title="Marcar como alternativa correta"
                          >
                            {LETRAS[j]}
                          </button>
                          <input
                            value={t}
                            onChange={(e) =>
                              editarQuestao(i, {
                                alternativas: (q.alternativas || ['', '', '', '']).map((x, n) =>
                                  n === j ? e.target.value : x
                                )
                              })
                            }
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#0d162a] text-xs text-slate-800 dark:text-slate-100"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div>
                      <span className="block text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-300 mb-1">
                        Resposta Esperada (Gabarito do Professor)
                      </span>
                      <textarea
                        rows={2}
                        value={q.respostaEsperada || ''}
                        onChange={(e) => editarQuestao(i, { respostaEsperada: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800/50 bg-indigo-50/40 dark:bg-[#0d162a] text-xs text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            <Impressao a={{ ...f, questoes }} modo={modoImpressao} alunos={alunosSelecionados} />
          </div>
        )}
      </div>
    </div>
  );

  if (!modal) return corpo;

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      {corpo}
    </div>
  );
}
