import React from 'react';
import { createPortal } from 'react-dom';

const LETRAS_MAIUSC = ['A', 'B', 'C', 'D'];
const LETRAS_MINUSC = ['a', 'b', 'c', 'd'];

function limparReferenciaLicao(enunciado) {
  let s = String(enunciado || '').trim();
  if (!s) return s;
  s = s.replace(
    /^(?:segundo|de acordo com|com base na|na|conforme(?:\s+estudado)?\s+na)\s+a?\s*li[cç][aã]o\s+\d+\s*[,:\-–—]?\s*/i,
    ''
  );
  s = s.replace(/,?\s*(?:com base na|conforme(?:\s+estudado)?\s+na|citado na)\s+li[cç][aã]o\s+\d+/gi, '');
  s = s.replace(/\s{2,}/g, ' ').replace(/\s+([?,.:;])/g, '$1').trim();
  if (s.length > 0) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  return s;
}

function extrairLicoesUnicas(questoes = []) {
  const vistas = new Map();
  questoes.forEach((q) => {
    const licao = String(q?.licao || '').trim();
    if (!licao) return;
    const chave = licao.toUpperCase();
    if (!vistas.has(chave)) {
      vistas.set(chave, {
        licao: chave,
        subtitulo: String(q?.licaoSubtitulo || '').trim()
      });
    } else if (!vistas.get(chave).subtitulo && q?.licaoSubtitulo) {
      vistas.get(chave).subtitulo = String(q.licaoSubtitulo).trim();
    }
  });
  return Array.from(vistas.values());
}

function CabecalhoOficial({
  a,
  tituloPrincipal,
  subtitulo,
  nomeAluno = '',
  mostrarLinhaNome = true,
  licoesResumo = []
}) {
  const escolaTexto = a.escola || 'ESCOLA DE LÍDERES BETESDA';
  const metaLinha = licoesResumo.length > 0
    ? licoesResumo
        .map((l) => {
          const rotulo = l.licao.replace(/^LI[CÇ][AÃ]O/i, 'Lição');
          return l.subtitulo ? `${rotulo}: ${l.subtitulo}` : rotulo;
        })
        .join('   /   ')
    : [
        a.turma ? `Turma: ${a.turma}` : '',
        a.professor ? `Professor(a): ${a.professor}` : '',
        a.anoLetivo ? `Ano letivo: ${a.anoLetivo}` : ''
      ]
        .filter(Boolean)
        .join('   /   ');

  return (
    <header>
      <span className="av-string-escola" data-text={escolaTexto.toUpperCase()} />
      <span className="av-string-titulo" data-text={tituloPrincipal} />

      <div className="av-header-grid">
        <img src="/logo-ELB.png" alt="Logo Escola de Líderes Betesda" className="av-logo" />
        <div className="av-header-text">
          <span className="av-escola-nome">{escolaTexto}</span>
          <h1 className="av-titulo">{tituloPrincipal}</h1>
          {subtitulo && <p className="av-subtitulo">{subtitulo}</p>}
        </div>
        <div />
      </div>

      {mostrarLinhaNome && (
        <div className="av-identificacao">
          <div className="av-ident-campo">
            <span className="av-ident-label">Nome:</span>
            <span className="av-ident-linha">{nomeAluno}</span>
          </div>
          <div className="av-ident-data">
            <span className="av-ident-label">Data:</span>
            <span className="av-data-traco" />
            <span>/</span>
            <span className="av-data-traco" />
            <span>/</span>
            <span className="av-data-traco" style={{ width: '14mm' }} />
          </div>
        </div>
      )}

      {metaLinha && <div className="av-meta-barra">{metaLinha}</div>}
      <hr className="av-divisor-laranja" />
    </header>
  );
}

export default function Impressao({ a, modo, alunos = [] }) {
  const questoes = Array.isArray(a?.questoes) ? a.questoes : [];
  if (!questoes.length) return null;

  const valorPorQuestao = (10 / questoes.length).toFixed(2).replace(/0$/, '').replace('.', ',');
  const licoesResumo = extrairLicoesUnicas(questoes);

  return createPortal(
    <div id="av-impressao">
      {/* ── 1. PROVA OFICIAL EM 2 COLUNAS DIVIDIDA POR LIÇÕES ── */}
      {modo === 'prova' && (
        <section>
          <CabecalhoOficial
            a={a}
            tituloPrincipal={a.titulo || 'Avaliação'}
            subtitulo={a.disciplina || ''}
            mostrarLinhaNome
            licoesResumo={licoesResumo}
          />

          <div className="av-colunas">
            {questoes.map((q, i) => {
              const licaoAtual = String(q?.licao || '').trim().toUpperCase();
              const licaoAnterior = i > 0 ? String(questoes[i - 1]?.licao || '').trim().toUpperCase() : '';
              const mostrarBannerLicao = licaoAtual && licaoAtual !== licaoAnterior;
              const enunciadoLimpo = limparReferenciaLicao(q.enunciado);

              return (
                <React.Fragment key={i}>
                  {mostrarBannerLicao && (
                    <div className="av-licao-banner">
                      <span className="av-licao-titulo">{licaoAtual}</span>
                      {q.licaoSubtitulo && (
                        <span className="av-licao-sub">{q.licaoSubtitulo}</span>
                      )}
                    </div>
                  )}

                  <div className="av-q">
                    <div className="av-q-topo">
                      <span className="av-q-num">{i + 1}</span>
                      <p className="av-q-enunciado">{enunciadoLimpo}</p>
                    </div>

                    {q.tipo === 'fechada' ? (
                      <div className="av-alts">
                        {(q.alternativas || []).map((t, j) => (
                          <p className="av-alt" key={j}>
                            <span className="av-alt-box">{LETRAS_MINUSC[j]}</span>
                            <span>{t}</span>
                          </p>
                        ))}
                      </div>
                    ) : (
                      <div className="av-linhas-disc">
                        {[0, 1, 2, 3, 4].map((n) => (
                          <div className="av-pontos" key={n} />
                        ))}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </section>
      )}

      {/* ── 2. CARTÕES DE RESPOSTAS INDIVIDUAIS (1 POR ALUNO) ── */}
      {modo === 'cartoes' &&
        (alunos.length > 0 ? alunos : [{ id: 'avulso', nome: '' }]).map((al) => (
          <section className="av-cartao" key={al.id}>
            <CabecalhoOficial
              a={a}
              tituloPrincipal="CARTÃO DE RESPOSTAS"
              subtitulo={a.titulo || a.disciplina || ''}
              nomeAluno={al.nome || ''}
              mostrarLinhaNome
              licoesResumo={licoesResumo}
            />

            <div className="av-instrucoes-box">
              <div className="av-instrucoes-texto">
                <span className="av-instrucoes-titulo">INSTRUÇÕES</span>
                <div>• Use somente caneta preta. • Marque uma única alternativa por questão.</div>
                <div>• Preencha todo o quadrado. Rasuras ou marcação dupla anulam a questão.</div>
              </div>
              <div className="av-legenda-marcacao">
                <div className="av-legenda-col">
                  <span>Correto</span>
                  <div className="av-legenda-icons">
                    <span className="av-mark-ok" />
                  </div>
                </div>
                <div className="av-legenda-col">
                  <span>Incorreto</span>
                  <div className="av-legenda-icons">
                    <span className="av-mark-err">✕</span>
                    <span className="av-mark-err">✓</span>
                    <span className="av-mark-err">•</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="av-grade">
              {questoes.map((q, i) => (
                <div className="av-grade-row" key={i}>
                  <span className="av-grade-num">{String(i + 1).padStart(2, '0')}</span>
                  {q.tipo === 'fechada' ? (
                    LETRAS_MAIUSC.map((l) => (
                      <span className="av-grade-box" key={l}>
                        {l}
                      </span>
                    ))
                  ) : (
                    <span className="av-grade-disc">Discursiva — responder no caderno</span>
                  )}
                </div>
              ))}
            </div>

            <div className="av-cartao-rodape">
              <div className="av-assinatura">Assinatura do aluno</div>
              <div className="av-nota-box">
                <span>Acertos: ________</span>
                <span>Nota: ________</span>
              </div>
            </div>
          </section>
        ))}

      {/* ── 3. GABARITO DO PROFESSOR (TAMBÉM DIVIDIDO POR LIÇÕES) ── */}
      {modo === 'gabarito' && (
        <section>
          <CabecalhoOficial
            a={a}
            tituloPrincipal={`Gabarito do Professor — ${a.titulo || 'Avaliação'}`}
            subtitulo={a.disciplina || ''}
            mostrarLinhaNome={false}
            licoesResumo={licoesResumo}
          />
          <p style={{ fontSize: '9.5pt', color: '#475569', marginBottom: '4mm' }}>
            Sugestão: {valorPorQuestao} ponto por questão (total 10,0 · {questoes.length} questões).
          </p>
          {questoes.map((q, i) => {
            const licaoAtual = String(q?.licao || '').trim().toUpperCase();
            const licaoAnterior = i > 0 ? String(questoes[i - 1]?.licao || '').trim().toUpperCase() : '';
            const mostrarTituloLicao = licaoAtual && licaoAtual !== licaoAnterior;

            return (
              <React.Fragment key={i}>
                {mostrarTituloLicao && (
                  <h3 className="av-gabarito-licao">
                    {licaoAtual.replace(/^LI[CÇ][AÃ]O/i, 'Lição')}
                    {q.licaoSubtitulo ? ` — ${q.licaoSubtitulo}` : ''}
                  </h3>
                )}
                <p className="av-gabarito-item">
                  <b>{i + 1}.</b>{' '}
                  {q.tipo === 'fechada'
                    ? `${LETRAS_MINUSC[q.correta] || 'a'}) ${q.alternativas?.[q.correta] || ''}`
                    : q.respostaEsperada}
                </p>
              </React.Fragment>
            );
          })}
        </section>
      )}
    </div>,
    document.body
  );
}
