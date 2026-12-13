import { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import { Card, CardHeader, uploadImagemCelula } from './ui';
import { Camera, Check, MapPin, Tent, Users, CalendarDays, FileText, X } from 'lucide-react';

function FormularioCelula({ onCelulaCadastrada }) {
  const [nome, setNome] = useState('');
  const [dataAbertura, setDataAbertura] = useState('');
  const [liderId, setLiderId] = useState('');
  const [coLiderId, setCoLiderId] = useState(''); // Novo
  const [auxiliarId, setAuxiliarId] = useState(''); // Novo
  const [diaSemana, setDiaSemana] = useState('');
  const [horario, setHorario] = useState('');
  const [faixaEtaria, setFaixaEtaria] = useState('');
  const [genero, setGenero] = useState('Mista');
  const [celulaMaeId, setCelulaMaeId] = useState('');
  const [endereco, setEndereco] = useState('');
  const [bairro, setBairro] = useState('');
  const [numero, setNumero] = useState('');
  const [zonaId, setZonaId] = useState('');
  const [anotacoes, setAnotacoes] = useState('');
  const [arquivoImagem, setArquivoImagem] = useState(null);
  const [previewImagem, setPreviewImagem] = useState('');
  
  const [pessoasPossiveis, setPessoasPossiveis] = useState([]);
  const [celulasExistentes, setCelulasExistentes] = useState([]);
  const [zonas, setZonas] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState('');

  useEffect(() => {
    async function carregarDadosIniciais() {
      const { data: pessoas } = await supabase
        .from('pessoas')
        .select('id, nome')
        .eq('status', 'ativo')
        .order('nome');
      if (pessoas) setPessoasPossiveis(pessoas);

      const { data: dadosZonas } = await supabase
        .from('zonas_moradia')
        .select('*')
        .order('nome');
      if (dadosZonas) setZonas(dadosZonas);

      const { data: celulas } = await supabase
        .from('celulas')
        .select('id, nome')
        .order('nome');
      if (celulas) setCelulasExistentes(celulas);
    }
    carregarDadosIniciais();
  }, []);

  const resetarFormulario = () => {
    setNome('');
    setDataAbertura('');
    setLiderId('');
    setCoLiderId('');
    setAuxiliarId('');
    setDiaSemana('');
    setHorario('');
    setFaixaEtaria('');
    setGenero('Mista');
    setCelulaMaeId('');
    setEndereco('');
    setBairro('');
    setNumero('');
    setZonaId('');
    setAnotacoes('');
    setArquivoImagem(null);
    setPreviewImagem('');
  };

  async function handleSubmit(e) {
    e.preventDefault();
    if (!nome.trim()) return;

    setEnviando(true);
    setMensagem('');

    try {
      let imagemUrl = null;
      if (arquivoImagem) {
        imagemUrl = await uploadImagemCelula(arquivoImagem, `nova-${Date.now()}`);
      }

      const { error } = await supabase
        .from('celulas')
        .insert([{
          nome: nome.trim(),
          data_abertura: dataAbertura || null,
          lider_id: liderId || null,
          co_lider_id: coLiderId || null,
          auxiliar_id: auxiliarId || null,
          dia_semana: diaSemana || null,
          horario: horario || null,
          faixa_etaria: faixaEtaria || null,
          genero: genero || null,
          celula_mae_id: celulaMaeId || null,
          endereco,
          bairro,
          numero,
          zona_id: zonaId || null,
          anotacoes,
          imagem_url: imagemUrl,
        }]);

      if (error) throw error;

      setMensagem('Nova célula cadastrada com sucesso!');
      resetarFormulario();

      if (onCelulaCadastrada) onCelulaCadastrada();
    } catch (err) {
      setMensagem(`Erro ao cadastrar célula: ${err.message}`);
    } finally {
      setEnviando(false);
    }
  }

  const labelClass = 'block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5';
  const inputClass =
    'w-full px-3.5 py-2.5 border border-slate-200 dark:border-[#2b3954] rounded-xl text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0b1329] placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition';
  const sectionClass =
    'p-4 sm:p-5 rounded-2xl bg-slate-50/80 dark:bg-[#121c33] border border-slate-200/70 dark:border-[#24334f] space-y-4';
  const sectionTitleClass =
    'flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400';

  return (
    <Card className="w-full p-0 overflow-hidden bg-white dark:bg-[#17223b] border border-slate-200/80 dark:border-[#2b3954] shadow-sm">
      <CardHeader
        titulo="Multiplicar / Criar Nova Célula"
        subtitulo="Registre a liderança, agenda, endereço e dados oficiais da nova célula."
      />

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
        {/* Identidade / Foto da Célula */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-2xl bg-slate-50/80 dark:bg-[#121c33] border border-slate-200/70 dark:border-[#24334f]">
          <div className="shrink-0">
            {previewImagem ? (
              <img
                src={previewImagem}
                alt="Preview da célula"
                className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-[#2b3954] shadow-xs"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Tent className="w-8 h-8" />
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Imagem da Célula
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#1c2b4a] hover:bg-blue-50 dark:hover:bg-[#24375d] text-xs font-bold text-slate-700 dark:text-blue-300 cursor-pointer transition shadow-2xs">
                <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{previewImagem ? 'Alterar imagem' : 'Escolher imagem'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const arquivo = e.target.files?.[0];
                    if (!arquivo) return;
                    setArquivoImagem(arquivo);
                    setPreviewImagem(URL.createObjectURL(arquivo));
                  }}
                />
              </label>
              {previewImagem && (
                <button
                  type="button"
                  onClick={() => {
                    setArquivoImagem(null);
                    setPreviewImagem('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2b3954] text-xs font-semibold text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Remover
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
              Opcional. Ajuda a identificar a célula na lista e no painel.
            </p>
          </div>
        </div>

        {/* Informações Básicas */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label className={labelClass}>Nome da Célula *</label>
            <input
              type="text"
              required
              placeholder="Ex: Célula Videira..."
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Data de Abertura</label>
            <input
              type="date"
              value={dataAbertura}
              onChange={(e) => setDataAbertura(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Célula de Origem (Mãe)</label>
            <select
              value={celulaMaeId}
              onChange={(e) => setCelulaMaeId(e.target.value)}
              className={inputClass}
            >
              <option value="">Sem célula mãe</option>
              {celulasExistentes.map((c) => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Equipe de Liderança */}
        <div className={sectionClass}>
          <div className={sectionTitleClass}>
            <Users className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
            <span>Equipe de Liderança</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Líder Principal</label>
              <select
                value={liderId}
                onChange={(e) => setLiderId(e.target.value)}
                className={inputClass}
              >
                <option value="">-- Selecione o Líder --</option>
                {pessoasPossiveis.map((p) => (
                  <option key={p.id} value={p.id}>{p.nome}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Co-Líder</label>
              <select
                value={coLiderId}
                onChange={(e) => setCoLiderId(e.target.value)}
                className={inputClass}
              >
                <option value="">-- Opcional --</option>
                {pessoasPossiveis.map((p) => (
                  <option key={p.id} value={p.id}>{p.nome}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Auxiliar de Célula</label>
              <select
                value={auxiliarId}
                onChange={(e) => setAuxiliarId(e.target.value)}
                className={inputClass}
              >
                <option value="">-- Opcional --</option>
                {pessoasPossiveis.map((p) => (
                  <option key={p.id} value={p.id}>{p.nome}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Perfil e Agenda */}
        <div className={sectionClass}>
          <div className={sectionTitleClass}>
            <CalendarDays className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            <span>Perfil e Agenda Semanal</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className={labelClass}>Faixa Etária</label>
              <select
                value={faixaEtaria}
                onChange={(e) => setFaixaEtaria(e.target.value)}
                className={inputClass}
              >
                <option value="">Selecione</option>
                <option value="Criancas">Crianças</option>
                <option value="Adolescentes">Adolescentes</option>
                <option value="Jovens">Jovens</option>
                <option value="Adultos">Adultos</option>
                <option value="Mista">Mista</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Gênero</label>
              <select
                value={genero}
                onChange={(e) => setGenero(e.target.value)}
                className={inputClass}
              >
                <option value="Mista">Mista</option>
                <option value="Masculina">Masculina</option>
                <option value="Feminina">Feminina</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Dia da Reunião</label>
              <select
                value={diaSemana}
                onChange={(e) => setDiaSemana(e.target.value)}
                className={inputClass}
              >
                <option value="">Selecione o dia</option>
                <option value="Segunda-feira">Segunda-feira</option>
                <option value="Terça-feira">Terça-feira</option>
                <option value="Quarta-feira">Quarta-feira</option>
                <option value="Quinta-feira">Quinta-feira</option>
                <option value="Sexta-feira">Sexta-feira</option>
                <option value="Sábado">Sábado</option>
                <option value="Domingo">Domingo</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Horário</label>
              <input
                type="time"
                value={horario}
                onChange={(e) => setHorario(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* Localização e Endereço */}
        <div className={sectionClass}>
          <div className={sectionTitleClass}>
            <MapPin className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            <span>Localização e Endereço</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Região / Zona Geográfica</label>
              <select
                value={zonaId}
                onChange={(e) => setZonaId(e.target.value)}
                className={inputClass}
              >
                <option value="">-- Selecione a Região --</option>
                {zonas.map((z) => (
                  <option key={z.id} value={z.id}>{z.nome}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Bairro</label>
              <input
                type="text"
                placeholder="Nome do bairro"
                value={bairro}
                onChange={(e) => setBairro(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-3">
              <label className={labelClass}>Endereço</label>
              <input
                type="text"
                placeholder="Rua, Avenida ou Travessa"
                value={endereco}
                onChange={(e) => setEndereco(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Número</label>
              <input
                type="text"
                placeholder="Nº"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* Anotações */}
        <div>
          <label className={`${labelClass} flex items-center gap-1.5`}>
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>Anotações</span>
          </label>
          <textarea
            value={anotacoes}
            onChange={(e) => setAnotacoes(e.target.value)}
            rows="3"
            className={inputClass}
            placeholder="Observações pastorais, detalhes do local ou contexto da multiplicação"
          />
        </div>

        {mensagem && (
          <div
            className={`p-3.5 rounded-xl text-xs font-bold text-center border ${
              mensagem.includes('Erro')
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
                : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {mensagem}
          </div>
        )}

        {/* Botão flutuante para mobile */}
        <button
          type="submit"
          disabled={enviando || !nome.trim()}
          className="md:hidden fixed bottom-6 right-6 z-50 w-14 h-14 bg-emerald-600 text-white rounded-full shadow-2xl flex items-center justify-center active:scale-95 transition-all disabled:opacity-50 disabled:bg-slate-400 cursor-pointer"
          title="Confirmar Abertura"
        >
          {enviando ? (
            <svg className="animate-spin h-6 w-6" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>
          ) : (
            <Check className="w-7 h-7" strokeWidth={3} />
          )}
        </button>

        {/* Rodapé de ações desktop */}
        <div className="hidden md:flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-[#24334f]">
          <button
            type="button"
            onClick={resetarFormulario}
            disabled={enviando}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#2b3954] bg-white dark:bg-[#1c2b4a] hover:bg-slate-50 dark:hover:bg-[#24375d] text-slate-600 dark:text-slate-300 text-xs font-bold transition cursor-pointer disabled:opacity-50"
          >
            Limpar Campos
          </button>
          <button
            type="submit"
            disabled={enviando || !nome.trim()}
            className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-6 py-2.5 rounded-xl text-xs font-bold shadow-sm shadow-emerald-600/20 border border-emerald-400/20 transition disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{enviando ? 'Gravando...' : 'Confirmar Abertura da Célula'}</span>
          </button>
        </div>
      </form>
    </Card>
  );
}

export default FormularioCelula;
