import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { X, Loader2, HeartHandshake, Users, Package, Gift, Plus, Sparkles } from 'lucide-react';
import { gerarSlugVaquinha, gerarTxIdSocial } from './socialUtils';

// ============================================================================
// 1. MODAL: NOVA / EDITAR VAQUINHA (EMERGÊNCIAS & CAMPANHAS)
// ============================================================================
export function ModalVaquinha({ aberto, onFechar, vaquinha, beneficiarios = [], onSalvo }) {
  const [titulo, setTitulo] = useState('');
  const [resumo, setResumo] = useState('');
  const [historia, setHistoria] = useState('');
  const [categoria, setCategoria] = useState('Emergência Médica');
  const [urgencia, setUrgencia] = useState('emergencia');
  const [beneficiarioId, setBeneficiarioId] = useState('');
  const [metaValor, setMetaValor] = useState('1000');
  const [chavePix, setChavePix] = useState('');
  const [nomeRecebedorPix, setNomeRecebedorPix] = useState('MIB CHURCH');
  const [cidadePix, setCidadePix] = useState('GARANHUNS');
  const [imagemCapa, setImagemCapa] = useState('');
  const [dataLimite, setDataLimite] = useState('');
  const [status, setStatus] = useState('ativa');
  const [visibilidadePublica, setVisibilidadePublica] = useState(true);
  const [destaque, setDestaque] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    setErro('');
    if (vaquinha) {
      setTitulo(vaquinha.titulo || '');
      setResumo(vaquinha.resumo || '');
      setHistoria(vaquinha.historia || '');
      setCategoria(vaquinha.categoria || 'Emergência');
      setUrgencia(vaquinha.urgencia || 'alta');
      setBeneficiarioId(vaquinha.beneficiario_id || '');
      setMetaValor(String(vaquinha.meta_valor ?? 1000));
      setChavePix(vaquinha.chave_pix || '');
      setNomeRecebedorPix(vaquinha.nome_recebedor_pix || 'MIB CHURCH');
      setCidadePix(vaquinha.cidade_pix || 'GARANHUNS');
      setImagemCapa(vaquinha.imagem_capa || '');
      setDataLimite(vaquinha.data_limite || '');
      setStatus(vaquinha.status || 'ativa');
      setVisibilidadePublica(vaquinha.visibilidade_publica !== false);
      setDestaque(Boolean(vaquinha.destaque));
    } else {
      setTitulo('');
      setResumo('');
      setHistoria('');
      setCategoria('Emergência Médica');
      setUrgencia('emergencia');
      setBeneficiarioId('');
      setMetaValor('1500');
      setChavePix('');
      setNomeRecebedorPix('MIB CHURCH');
      setCidadePix('GARANHUNS');
      setImagemCapa('');
      setDataLimite('');
      setStatus('ativa');
      setVisibilidadePublica(true);
      setDestaque(true);
    }
  }, [aberto, vaquinha]);

  if (!aberto) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!titulo.trim()) return setErro('Informe o título da vaquinha.');
    if (!chavePix.trim()) return setErro('Informe a chave PIX para receber doações.');
    const meta = parseFloat(String(metaValor).replace(',', '.')) || 0;
    if (meta <= 0) return setErro('Informe uma meta de arrecadação válida.');

    setSalvando(true);
    setErro('');
    try {
      const payload = {
        titulo: titulo.trim(),
        slug: vaquinha?.slug || gerarSlugVaquinha(titulo),
        resumo: resumo.trim(),
        historia: historia.trim(),
        categoria: categoria.trim() || 'Emergência',
        urgencia,
        beneficiario_id: beneficiarioId || null,
        meta_valor: Math.round(meta * 100) / 100,
        chave_pix: chavePix.trim(),
        nome_recebedor_pix: nomeRecebedorPix.trim() || 'MIB CHURCH',
        cidade_pix: cidadePix.trim() || 'GARANHUNS',
        imagem_capa: imagemCapa.trim(),
        data_limite: dataLimite || null,
        status,
        visibilidade_publica: visibilidadePublica,
        destaque,
        atualizado_em: new Date().toISOString()
      };

      const { error } = vaquinha?.id
        ? await supabase.from('social_vaquinhas').update(payload).eq('id', vaquinha.id)
        : await supabase.from('social_vaquinhas').insert([payload]);

      if (error) throw error;
      onSalvo?.();
      onFechar();
    } catch (err) {
      setErro(err?.message || 'Erro ao salvar vaquinha.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 pb-4 sm:p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        <div className="shrink-0 p-4 bg-gradient-to-r from-rose-600 to-orange-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HeartHandshake size={20} />
            <h3 className="font-bold text-sm sm:text-base">{vaquinha ? 'Editar Vaquinha' : 'Nova Vaquinha / Campanha Solidária'}</h3>
          </div>
          <button type="button" onClick={onFechar} className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {erro && <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold">{erro}</div>}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Título da Campanha *</label>
              <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ex: Cirurgia de Emergência — Irmão José" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-rose-500/30" required />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Urgência</label>
              <select value={urgencia} onChange={e => setUrgencia(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none">
                <option value="emergencia">🚨 Emergência Extrema</option>
                <option value="alta">⚡ Prioridade Alta</option>
                <option value="normal">💚 Campanha Contínua</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Meta (R$) *</label>
              <input type="number" step="0.01" min="1" value={metaValor} onChange={e => setMetaValor(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold text-slate-800 dark:text-slate-100 outline-none" required />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Categoria</label>
              <input value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Saúde, Moradia, Alimentação..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Data Limite (opcional)</label>
              <input type="date" value={dataLimite} onChange={e => setDataLimite(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50 space-y-3">
            <p className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Dados PIX para QR Code Automático</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Chave PIX *</label>
                <input value={chavePix} onChange={e => setChavePix(e.target.value)} placeholder="CNPJ, CPF, E-mail ou Tel" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none" required />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Nome do Recebedor</label>
                <input value={nomeRecebedorPix} onChange={e => setNomeRecebedorPix(e.target.value)} placeholder="MIB CHURCH" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Cidade</label>
                <input value={cidadePix} onChange={e => setCidadePix(e.target.value)} placeholder="GARANHUNS" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Beneficiário Vinculado (opcional)</label>
              <select value={beneficiarioId} onChange={e => setBeneficiarioId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none">
                <option value="">Causa coletiva / Sem vínculo específico</option>
                {beneficiarios.map(b => <option key={b.id} value={b.id}>{b.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Status</label>
              <select value={status} onChange={e => setStatus(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none">
                <option value="ativa">Ativa (Recebendo doações)</option>
                <option value="pausada">Pausada</option>
                <option value="concluida">Meta Atingida / Concluída</option>
                <option value="encerrada">Encerrada</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Resumo Curto (aparece no card e no compartilhamento)</label>
            <input value={resumo} onChange={e => setResumo(e.target.value)} placeholder="Uma frase clara explicando o propósito e impacto da ajuda..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">História Completa / Detalhes da Situação</label>
            <textarea rows={4} value={historia} onChange={e => setHistoria(e.target.value)} placeholder="Conte a história com transparência, como os recursos serão usados e como cada doação fará diferença..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none resize-y" />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">URL da Imagem de Capa (opcional)</label>
            <input value={imagemCapa} onChange={e => setImagemCapa(e.target.value)} placeholder="https://..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none" />
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input type="checkbox" checked={visibilidadePublica} onChange={e => setVisibilidadePublica(e.target.checked)} className="w-4 h-4 accent-emerald-600 rounded" />
              <span>Habilitar Link Público (qualquer pessoa pode visualizar e doar)</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input type="checkbox" checked={destaque} onChange={e => setDestaque(e.target.checked)} className="w-4 h-4 accent-rose-600 rounded" />
              <span>Destacar no topo</span>
            </label>
          </div>
        </form>

        <div className="shrink-0 p-4 border-t border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#17223b] flex items-center justify-end gap-2">
          <button type="button" onClick={onFechar} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">Cancelar</button>
          <button type="button" onClick={handleSubmit} disabled={salvando} className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50">
            {salvando ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            <span>{vaquinha ? 'Salvar Alterações' : 'Publicar Vaquinha'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. MODAL: NOVO / EDITAR BENEFICIÁRIO
// ============================================================================
export function ModalBeneficiario({ aberto, onFechar, beneficiario, pessoas = [], onSalvo }) {
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('');
  const [membrosFamilia, setMembrosFamilia] = useState('1');
  const [vulnerabilidade, setVulnerabilidade] = useState('media');
  const [necessidades, setNecessidades] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [pessoaId, setPessoaId] = useState('');
  const [status, setStatus] = useState('ativo');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    setErro('');
    if (beneficiario) {
      setNome(beneficiario.nome || '');
      setCpf(beneficiario.cpf || '');
      setTelefone(beneficiario.telefone || '');
      setEndereco(beneficiario.endereco || '');
      setBairro(beneficiario.bairro || '');
      setCidade(beneficiario.cidade || '');
      setMembrosFamilia(String(beneficiario.membros_familia ?? 1));
      setVulnerabilidade(beneficiario.vulnerabilidade || 'media');
      setNecessidades(beneficiario.necessidades || '');
      setObservacoes(beneficiario.observacoes || '');
      setPessoaId(beneficiario.pessoa_id || '');
      setStatus(beneficiario.status || 'ativo');
    } else {
      setNome('');
      setCpf('');
      setTelefone('');
      setEndereco('');
      setBairro('');
      setCidade('');
      setMembrosFamilia('1');
      setVulnerabilidade('media');
      setNecessidades('');
      setObservacoes('');
      setPessoaId('');
      setStatus('ativo');
    }
  }, [aberto, beneficiario]);

  if (!aberto) return null;

  const preencherDeMembro = (id) => {
    setPessoaId(id);
    const p = pessoas.find(m => String(m.id) === String(id));
    if (p) {
      if (!nome) setNome(p.nome || '');
      if (!telefone) setTelefone(p.telefone || p.celular || '');
      if (!endereco) setEndereco(p.endereco || '');
      if (!bairro) setBairro(p.bairro || '');
      if (!cidade) setCidade(p.cidade || '');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!nome.trim()) return setErro('Informe o nome completo da pessoa ou responsável familiar.');
    setSalvando(true);
    setErro('');
    try {
      const payload = {
        nome: nome.trim(),
        cpf: cpf.trim(),
        telefone: telefone.trim(),
        endereco: endereco.trim(),
        bairro: bairro.trim(),
        cidade: cidade.trim(),
        membros_familia: Math.max(1, parseInt(membrosFamilia, 10) || 1),
        vulnerabilidade,
        necessidades: necessidades.trim(),
        observacoes: observacoes.trim(),
        pessoa_id: pessoaId || null,
        status,
        atualizado_em: new Date().toISOString()
      };
      const { error } = beneficiario?.id
        ? await supabase.from('social_beneficiarios').update(payload).eq('id', beneficiario.id)
        : await supabase.from('social_beneficiarios').insert([payload]);
      if (error) throw error;
      onSalvo?.();
      onFechar();
    } catch (err) {
      setErro(err?.message || 'Erro ao salvar beneficiário.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 pb-4 sm:p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[88dvh]">
        <div className="shrink-0 p-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users size={20} />
            <h3 className="font-bold text-sm sm:text-base">{beneficiario ? 'Editar Beneficiário' : 'Cadastrar Pessoa / Família Assistida'}</h3>
          </div>
          <button type="button" onClick={onFechar} className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {erro && <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-bold">{erro}</div>}

          {pessoas.length > 0 && !beneficiario && (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Importar de Membro da Igreja (opcional)</label>
              <select value={pessoaId} onChange={e => preencherDeMembro(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none">
                <option value="">Pessoa da comunidade (sem vínculo)</option>
                {pessoas.slice(0, 300).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Nome Completo *</label>
              <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome da pessoa ou chefe de família" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" required />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Pessoas na Casa</label>
              <input type="number" min="1" value={membrosFamilia} onChange={e => setMembrosFamilia(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">WhatsApp / Telefone</label>
              <input value={telefone} onChange={e => setTelefone(e.target.value)} placeholder="(87) 99999-9999" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">CPF (protegido na listagem)</label>
              <input value={cpf} onChange={e => setCpf(e.target.value)} placeholder="000.000.000-00" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Endereço</label>
              <input value={endereco} onChange={e => setEndereco(e.target.value)} placeholder="Rua, número, referência" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Bairro</label>
              <input value={bairro} onChange={e => setBairro(e.target.value)} placeholder="Bairro" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Nível de Vulnerabilidade</label>
              <select value={vulnerabilidade} onChange={e => setVulnerabilidade(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none">
                <option value="emergencia">🚨 Emergência Imediata</option>
                <option value="alta">🟠 Alta</option>
                <option value="media">🔵 Média</option>
                <option value="baixa">🟢 Baixa / Pontual</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Status de Acompanhamento</label>
              <select value={status} onChange={e => setStatus(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none">
                <option value="ativo">Ativo (Prioridade)</option>
                <option value="acompanhamento">Em Acompanhamento</option>
                <option value="atendido">Já Atendido</option>
                <option value="arquivado">Arquivado</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Principais Necessidades</label>
            <input value={necessidades} onChange={e => setNecessidades(e.target.value)} placeholder="Ex: Cesta básica, fraldas G, medicamento para pressão..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Observações Pastorais / Diaconia</label>
            <textarea rows={3} value={observacoes} onChange={e => setObservacoes(e.target.value)} placeholder="Histórico da visita, situação familiar, contatos de apoio..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none resize-y" />
          </div>
        </form>

        <div className="shrink-0 p-4 border-t border-slate-200 dark:border-[#2b3954] flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">Cancelar</button>
          <button type="button" onClick={handleSubmit} disabled={salvando} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50">
            {salvando ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
            <span>{beneficiario ? 'Salvar' : 'Cadastrar'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. MODAL: NOVA ENTREGA / ATENDIMENTO SOCIAL
// ============================================================================
export function ModalEntregaSocial({ aberto, onFechar, beneficiarios = [], tiposAcao = [], beneficiarioPreSelecionado = '', responsavelPadrao = '', onSalvo }) {
  const [beneficiarioId, setBeneficiarioId] = useState('');
  const [tipoAcaoId, setTipoAcaoId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [quantidade, setQuantidade] = useState('1');
  const [unidade, setUnidade] = useState('UN');
  const [dataPrevista, setDataPrevista] = useState(() => new Date().toISOString().split('T')[0]);
  const [responsavel, setResponsavel] = useState('');
  const [status, setStatus] = useState('agendado');
  const [descricao, setDescricao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    setErro('');
    setBeneficiarioId(beneficiarioPreSelecionado || beneficiarios[0]?.id || '');
    const primeiroTipo = tiposAcao[0];
    setTipoAcaoId(primeiroTipo?.id || '');
    setTitulo(primeiroTipo?.nome || '');
    setUnidade(primeiroTipo?.unidade || 'UN');
    setQuantidade('1');
    setDataPrevista(new Date().toISOString().split('T')[0]);
    setResponsavel(responsavelPadrao || '');
    setStatus('agendado');
    setDescricao('');
  }, [aberto, beneficiarioPreSelecionado, beneficiarios, tiposAcao, responsavelPadrao]);

  if (!aberto) return null;

  const handleMudarTipo = (id) => {
    setTipoAcaoId(id);
    const t = tiposAcao.find(item => item.id === id);
    if (t) {
      setTitulo(t.nome);
      setUnidade(t.unidade || 'UN');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!beneficiarioId) return setErro('Selecione o beneficiário.');
    if (!titulo.trim()) return setErro('Informe o título/descrição da ação.');
    setSalvando(true);
    setErro('');
    try {
      const { error } = await supabase.from('social_acoes_entregas').insert([{
        beneficiario_id: beneficiarioId,
        tipo_acao_id: tipoAcaoId || null,
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        quantidade: parseFloat(String(quantidade).replace(',', '.')) || 1,
        unidade: unidade.trim() || 'UN',
        data_prevista: dataPrevista,
        data_entrega: status === 'entregue' ? new Date().toISOString() : null,
        responsavel: responsavel.trim(),
        status
      }]);
      if (error) throw error;
      onSalvo?.();
      onFechar();
    } catch (err) {
      setErro(err?.message || 'Erro ao registrar ação social.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 pb-4 sm:p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[88dvh]">
        <div className="shrink-0 p-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Package size={20} />
            <h3 className="font-bold text-sm sm:text-base">Registrar Ação / Entrega Social</h3>
          </div>
          <button type="button" onClick={onFechar} className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {erro && <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-bold">{erro}</div>}

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Beneficiário *</label>
            <select value={beneficiarioId} onChange={e => setBeneficiarioId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" required>
              <option value="">Selecione...</option>
              {beneficiarios.map(b => <option key={b.id} value={b.id}>{b.nome}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Tipo de Ação</label>
              <select value={tipoAcaoId} onChange={e => handleMudarTipo(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none">
                <option value="">Outro / Personalizado</option>
                {tiposAcao.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Título da Entrega *</label>
              <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ex: Cesta Básica Mensal" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" required />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Qtd</label>
              <input type="number" step="0.5" min="0.5" value={quantidade} onChange={e => setQuantidade(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Unidade</label>
              <input value={unidade} onChange={e => setUnidade(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Data</label>
              <input type="date" value={dataPrevista} onChange={e => setDataPrevista(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Responsável pela Entrega</label>
              <input value={responsavel} onChange={e => setResponsavel(e.target.value)} placeholder="Nome do voluntário / diácono" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Status</label>
              <select value={status} onChange={e => setStatus(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none">
                <option value="solicitado">Solicitado</option>
                <option value="agendado">Agendado</option>
                <option value="entregue">Entregue</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Detalhes / Observações</label>
            <textarea rows={2} value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Itens incluídos, ponto de entrega..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none resize-y" />
          </div>
        </form>

        <div className="shrink-0 p-4 border-t border-slate-200 dark:border-[#2b3954] flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">Cancelar</button>
          <button type="button" onClick={handleSubmit} disabled={salvando} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50">
            {salvando ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
            <span>Salvar Ação</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. MODAL: REGISTRAR DOAÇÃO (PIX / DINHEIRO / ITENS)
// ============================================================================
export function ModalDoacaoSocial({ aberto, onFechar, vaquinhas = [], tiposAcao = [], vaquinhaPreSelecionada = '', onSalvo }) {
  const [tipoDoacao, setTipoDoacao] = useState('dinheiro');
  const [vaquinhaId, setVaquinhaId] = useState('');
  const [tipoAcaoId, setTipoAcaoId] = useState('');
  const [doadorNome, setDoadorNome] = useState('');
  const [doadorTelefone, setDoadorTelefone] = useState('');
  const [anonimo, setAnonimo] = useState(false);
  const [valor, setValor] = useState('');
  const [descricaoItem, setDescricaoItem] = useState('');
  const [quantidadeItem, setQuantidadeItem] = useState('1');
  const [formaPagamento, setFormaPagamento] = useState('pix');
  const [status, setStatus] = useState('confirmada');
  const [mensagemApoio, setMensagemApoio] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    setErro('');
    setTipoDoacao('dinheiro');
    setVaquinhaId(vaquinhaPreSelecionada || '');
    setTipoAcaoId('');
    setDoadorNome('');
    setDoadorTelefone('');
    setAnonimo(false);
    setValor('');
    setDescricaoItem('');
    setQuantidadeItem('1');
    setFormaPagamento('pix');
    setStatus('confirmada');
    setMensagemApoio('');
  }, [aberto, vaquinhaPreSelecionada]);

  if (!aberto) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const valNum = parseFloat(String(valor).replace(',', '.')) || 0;
    if (tipoDoacao === 'dinheiro' && valNum <= 0) return setErro('Informe o valor da doação.');
    if (tipoDoacao === 'item' && !descricaoItem.trim()) return setErro('Descreva o item doado.');

    setSalvando(true);
    setErro('');
    try {
      const { error } = await supabase.from('social_doacoes').insert([{
        vaquinha_id: vaquinhaId || null,
        tipo_acao_id: tipoAcaoId || null,
        doador_nome: anonimo ? 'Anônimo' : (doadorNome.trim() || 'Anônimo'),
        doador_telefone: doadorTelefone.trim(),
        anonimo,
        tipo_doacao: tipoDoacao,
        valor: tipoDoacao === 'dinheiro' ? Math.round(valNum * 100) / 100 : 0,
        descricao_item: tipoDoacao === 'item' ? descricaoItem.trim() : '',
        quantidade_item: tipoDoacao === 'item' ? (parseFloat(String(quantidadeItem).replace(',', '.')) || 1) : 1,
        forma_pagamento: tipoDoacao === 'item' ? 'entrega_fisica' : formaPagamento,
        status,
        mensagem_apoio: mensagemApoio.trim(),
        codigo_pix_txid: gerarTxIdSocial('MIBDOA'),
        confirmado_em: status === 'confirmada' ? new Date().toISOString() : null
      }]);
      if (error) throw error;

      // Recalcula total arrecadado da vaquinha se a doação já estiver confirmada
      if (vaquinhaId && status === 'confirmada' && tipoDoacao === 'dinheiro') {
        const { data: somaRows } = await supabase
          .from('social_doacoes')
          .select('valor')
          .eq('vaquinha_id', vaquinhaId)
          .eq('status', 'confirmada')
          .eq('tipo_doacao', 'dinheiro');
        const novoTotal = (somaRows || []).reduce((acc, r) => acc + (Number(r.valor) || 0), 0);
        await supabase.from('social_vaquinhas').update({ valor_arrecadado: Math.round(novoTotal * 100) / 100 }).eq('id', vaquinhaId);
      }

      onSalvo?.();
      onFechar();
    } catch (err) {
      setErro(err?.message || 'Erro ao registrar doação.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 pb-4 sm:p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-[#17223b] rounded-3xl border border-slate-200 dark:border-[#2b3954] shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[88dvh]">
        <div className="shrink-0 p-4 bg-gradient-to-r from-violet-600 to-indigo-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Gift size={20} />
            <h3 className="font-bold text-sm sm:text-base">Registrar Doação</h3>
          </div>
          <button type="button" onClick={onFechar} className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {erro && <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-bold">{erro}</div>}

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900">
            <button type="button" onClick={() => setTipoDoacao('dinheiro')} className={`py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${tipoDoacao === 'dinheiro' ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>💰 Dinheiro / PIX</button>
            <button type="button" onClick={() => setTipoDoacao('item')} className={`py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${tipoDoacao === 'item' ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>📦 Itens / Alimentos</button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Doador</label>
              <input value={doadorNome} onChange={e => setDoadorNome(e.target.value)} disabled={anonimo} placeholder="Nome do doador" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none disabled:opacity-50" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">WhatsApp (opcional)</label>
              <input value={doadorTelefone} onChange={e => setDoadorTelefone(e.target.value)} placeholder="(87) 99999-9999" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={anonimo} onChange={e => setAnonimo(e.target.checked)} className="w-4 h-4 accent-violet-600 rounded" />
            <span>Manter doador como Anônimo no mural público</span>
          </label>

          {tipoDoacao === 'dinheiro' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Valor (R$) *</label>
                <input type="number" step="0.01" min="0.01" value={valor} onChange={e => setValor(e.target.value)} placeholder="100,00" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold text-slate-800 dark:text-slate-100 outline-none" required />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Forma</label>
                <select value={formaPagamento} onChange={e => setFormaPagamento(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none">
                  <option value="pix">PIX</option>
                  <option value="dinheiro">Dinheiro</option>
                  <option value="cartao">Cartão</option>
                  <option value="transferencia">Transferência</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Status</label>
                <select value={status} onChange={e => setStatus(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none">
                  <option value="confirmada">✓ Confirmada</option>
                  <option value="pendente">⏳ Pendente</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Descrição do Item *</label>
                <input value={descricaoItem} onChange={e => setDescricaoItem(e.target.value)} placeholder="Ex: Cesta Básica, Roupas Infantis..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" required />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Quantidade</label>
                <input type="number" min="1" value={quantidadeItem} onChange={e => setQuantidadeItem(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Destino: Vaquinha (opcional)</label>
              <select value={vaquinhaId} onChange={e => setVaquinhaId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none">
                <option value="">Fundo Social Geral</option>
                {vaquinhas.map(v => <option key={v.id} value={v.id}>{v.titulo}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Tipo de Ação (opcional)</label>
              <select value={tipoAcaoId} onChange={e => setTipoAcaoId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none">
                <option value="">Geral</option>
                {tiposAcao.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Mensagem de Apoio / Observação</label>
            <textarea rows={2} value={mensagemApoio} onChange={e => setMensagemApoio(e.target.value)} placeholder="Deus abençoe essa família!" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none resize-y" />
          </div>
        </form>

        <div className="shrink-0 p-4 border-t border-slate-200 dark:border-[#2b3954] flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">Cancelar</button>
          <button type="button" onClick={handleSubmit} disabled={salvando} className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50">
            {salvando ? <Loader2 size={15} className="animate-spin" /> : <Gift size={15} />}
            <span>Registrar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
