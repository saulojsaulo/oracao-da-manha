"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import {
  atualizarRoteiro,
  atualizarTestemunho,
  criarRoteiro,
  listarRoteiros,
  listarTestemunhos,
  lerRoteiro,
  type Roteiro as RoteiroSalvo,
  type Testemunho,
} from "@/lib/data";
import { gerarPublicacao, limitarPalavrasChave, LIMITE_PALAVRAS_CHAVE, montarTitulo, publicadosParaIndicar, type Publicacao } from "@/lib/publicacao";
import { ROTEIRO_DELIMITER } from "@/lib/prompts";
import { medir } from "@/lib/metrics";
import type { StepId, Variante, Vars } from "@/lib/types";

type Status = "idle" | "running" | "done" | "error" | "skipped";

interface Plano {
  tese?: string;
  frase_sintese?: string;
  passagem_principal?: { referencia?: string; referencia_confirmada?: boolean };
  historias_de_apoio?: { personagem?: string; referencia?: string }[];
  versiculo_da_objecao?: { referencia?: string };
  versiculo_de_fechamento?: { referencia?: string };
  [k: string]: unknown;
}

const STEPS: { id: StepId; nome: string; peso: number }[] = [
  { id: "plano", nome: "Plano", peso: 350 },
  { id: "abertura", nome: "Abertura", peso: 1000 },
  { id: "mensagemA", nome: "Mensagem I", peso: 1400 },
  { id: "mensagemB", nome: "Mensagem II", peso: 1400 },
  { id: "oracao", nome: "Oração", peso: 900 },
  { id: "apelo", nome: "Apelo", peso: 420 },
  { id: "revisor", nome: "Revisão", peso: 350 },
  { id: "publicacao", nome: "Título e descrição", peso: 300 },
];
const ESCRITA: StepId[] = ["abertura", "mensagemA", "mensagemB", "oracao", "apelo"];

const vazio = (): Record<StepId, string> => ({ plano: "", abertura: "", mensagemA: "", mensagemB: "", oracao: "", apelo: "", revisor: "", publicacao: "" });
const statusVazio = (): Record<StepId, Status> => ({ plano: "idle", abertura: "idle", mensagemA: "idle", mensagemB: "idle", oracao: "idle", apelo: "idle", revisor: "idle", publicacao: "idle" });

const sortear = (): Variante => ({
  aberturaTipo: Math.random() < 0.5 ? "versiculo" : "historia",
  testemunhoPosicao: Math.random() < 0.6 ? "antes_do_cta" : "depois_do_cta",
  autoridadeEspiritual: Math.random() < 0.5,
  urgencia: Math.random() < 0.4,
});

const hojeDDMM = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

const palavras = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

function extrairJSON(texto: string): Plano {
  const limpo = texto.replace(/```json|```/g, "");
  const ini = limpo.indexOf("{");
  const fim = limpo.lastIndexOf("}");
  if (ini < 0 || fim < 0) throw new Error("O plano não veio no formato esperado. Tente gerar de novo.");
  return JSON.parse(limpo.slice(ini, fim + 1));
}

async function chamarEtapa(body: unknown, token: string, onChunk: (t: string) => void, signal: AbortSignal) {
  const res = await fetch("/api/step", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const msg = await res.text().catch(() => "");
    throw new Error(msg || `O servidor respondeu com erro ${res.status}.`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let tudo = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const t = dec.decode(value, { stream: true });
    tudo += t;
    if (!tudo.includes("[[ERRO]]")) onChunk(t);
  }
  if (tudo.includes("[[ERRO]]")) throw new Error(tudo.split("[[ERRO]]")[1].trim());
  return tudo;
}

export default function Pagina() {
  return (
    <Suspense fallback={null}>
      <Roteiro />
    </Suspense>
  );
}

function Roteiro() {
  const { config, token } = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const idUrl = params.get("id");

  const [testemunhos, setTestemunhos] = useState<Testemunho[]>([]);
  const [recentes, setRecentes] = useState<string[]>([]);
  const [todos, setTodos] = useState<RoteiroSalvo[]>([]);
  const [pub, setPub] = useState<Publicacao>({ titulo: "", descricao: "", palavras_chave: "" });

  const [tema, setTema] = useState("");
  const [dor, setDor] = useState("");
  const [passagem, setPassagem] = useState("");
  const [data, setData] = useState("");
  const [testemunhoId, setTestemunhoId] = useState("");
  const [variante, setVariante] = useState<Variante>({ aberturaTipo: "versiculo", testemunhoPosicao: "antes_do_cta", autoridadeEspiritual: true, urgencia: false });

  const [secoes, setSecoes] = useState(vazio);
  const [status, setStatus] = useState(statusVazio);
  const [plano, setPlano] = useState<Plano | null>(null);
  const [relatorio, setRelatorio] = useState("");
  const [texto, setTexto] = useState("");
  const [salvoId, setSalvoId] = useState<string | null>(null);
  const [alterado, setAlterado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [rodando, setRodando] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const varsRef = useRef<Vars | null>(null);
  const acc = useRef(vazio());
  const planoTexto = useRef("");

  useEffect(() => {
    setData(hojeDDMM());
    setVariante(sortear());
    listarTestemunhos().then(setTestemunhos).catch(() => {});
    listarRoteiros(100)
      .then((rs) => {
        setTodos(rs);
        setRecentes(rs.slice(0, 30).flatMap((r) => r.passagens || []));
      })
      .catch(() => {});
  }, []);

  // Abre um roteiro salvo (?id=)
  useEffect(() => {
    if (!idUrl || idUrl === salvoId) return;
    lerRoteiro(idUrl)
      .then((r) => {
        if (!r) return setErro("Roteiro não encontrado.");
        setTexto(r.roteiro);
        setPlano((r.plano as Plano) || null);
        setPub({ titulo: r.titulo, descricao: r.descricao || "", palavras_chave: r.palavras_chave || "" });
        setSalvoId(r.id);
        setTema(r.tema);
        setStatus(statusVazio());
        setSecoes(vazio());
        setRelatorio("");
        setAlterado(false);
      })
      .catch((e: Error) => setErro(e.message));
  }, [idUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const passagensRecentes = useMemo(() => {
    const extras = config.evitar.split(/[\n;]+/).map((s) => s.trim()).filter(Boolean);
    return Array.from(new Set([...recentes, ...extras])).join("; ");
  }, [recentes, config.evitar]);

  const textoAoVivo = useMemo(() => ESCRITA.map((s) => secoes[s].trim()).filter(Boolean).join("\n\n"), [secoes]);
  const textoAtual = rodando ? textoAoVivo : texto;
  const m = useMemo(() => medir(textoAtual, plano?.frase_sintese || ""), [textoAtual, plano]);

  const executar = useCallback(
    async (inicio: number) => {
      setErro("");
      setAviso("");
      setRodando(true);
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      if (inicio === 0) {
        const t = testemunhos.find((x) => x.id === testemunhoId);
        varsRef.current = {
          nome: config.nome, programa: config.programa, horario: config.horario, data,
          tema: tema.trim(), dor: dor.trim(), passagem: passagem.trim(),
          testemunho: t ? `${t.titulo}: ${t.texto}` : "",
          variante, passagensRecentes,
        };
        acc.current = vazio();
        planoTexto.current = "";
        setSecoes(vazio());
        setStatus(statusVazio());
        setPlano(null);
        setRelatorio("");
        setTexto("");
        setPub({ titulo: "", descricao: "", palavras_chave: "" });
        setSalvoId(null);
        if (idUrl) router.replace("/");
      }
      const vars = varsRef.current!;
      let publicacao: Publicacao | null = null;

      try {
        for (let i = inicio; i < STEPS.length; i++) {
          const step = STEPS[i].id;
          if (step === "revisor" && !config.revisor) {
            setStatus((s) => ({ ...s, revisor: "skipped" }));
            continue;
          }
          if (step === "publicacao") {
            setStatus((s) => ({ ...s, publicacao: "running" }));
            try {
              publicacao = await gerarPublicacao({
                token: await token(),
                vars,
                plano: planoTexto.current,
                roteiro: acc.current.revisor || ESCRITA.map((x) => acc.current[x].trim()).join("\n\n"),
                candidatos: publicadosParaIndicar(todos),
                config,
                signal: ctrl.signal,
              });
              setPub(publicacao);
              setStatus((s) => ({ ...s, publicacao: "done" }));
            } catch (e) {
              if ((e as Error).name === "AbortError") throw e;
              setStatus((s) => ({ ...s, publicacao: "error" }));
              setAviso(`Título e descrição não foram gerados (${(e as Error).message}). Gere de novo em Programação.`);
            }
            continue;
          }
          acc.current[step] = "";
          setSecoes((s) => ({ ...s, [step]: "" }));
          setStatus((s) => ({ ...s, [step]: "running" }));

          const idx = ESCRITA.indexOf(step);
          const anteriores = (idx >= 0 ? ESCRITA.slice(0, idx) : ESCRITA)
            .map((s) => acc.current[s].trim()).filter(Boolean).join("\n\n");

          const resposta = await chamarEtapa(
            { step, vars, plano: planoTexto.current, textoAnterior: anteriores, roteiro: step === "revisor" ? anteriores : undefined },
            await token(),
            (chunk) => {
              acc.current[step] += chunk;
              const atual = acc.current[step];
              setSecoes((s) => ({ ...s, [step]: atual }));
            },
            ctrl.signal
          );

          if (step === "plano") {
            const p = extrairJSON(resposta);
            planoTexto.current = JSON.stringify(p, null, 2);
            setPlano(p);
          }
          if (step === "revisor") {
            const partes = resposta.split(ROTEIRO_DELIMITER);
            if (partes.length > 1 && palavras(partes[1]) > 2500) {
              setRelatorio(partes[0].replace(/^RELATÓRIO\s*/i, "").trim());
              acc.current.revisor = partes[1].trim();
            } else {
              setRelatorio("A revisão não devolveu o roteiro completo. Mantida a versão sem revisão.");
              acc.current.revisor = "";
            }
          }
          setStatus((s) => ({ ...s, [step]: "done" }));
        }

        const semRevisao = ESCRITA.map((s) => acc.current[s].trim()).join("\n\n");
        const final = acc.current.revisor || semRevisao;
        setTexto(final);

        const p = planoTexto.current ? (JSON.parse(planoTexto.current) as Plano) : null;
        const refs = [
          p?.passagem_principal?.referencia,
          ...(p?.historias_de_apoio || []).map((h) => h.referencia),
          p?.versiculo_da_objecao?.referencia,
          p?.versiculo_de_fechamento?.referencia,
        ].filter((r): r is string => !!r && r.trim().length > 0);

        try {
          const titulo = publicacao?.titulo || montarTitulo(vars.programa, vars.data, vars.tema);
          const salvo = await criarRoteiro({
            data: vars.data, titulo, tema: vars.tema,
            passagens: refs, roteiro: final, plano: p, status: "gerado",
            descricao: publicacao?.descricao || "", palavras_chave: publicacao?.palavras_chave || "",
          });
          if (!publicacao) setPub({ titulo, descricao: "", palavras_chave: "" });
          setSalvoId(salvo.id);
          setTodos((t) => [salvo, ...t]);
          setRecentes((r) => [...refs, ...r]);
          router.replace(`/?id=${salvo.id}`);
          setAviso((a) => a || "Roteiro salvo na Programação com o status Roteiro gerado.");
        } catch (e) {
          setErro(`O roteiro foi gerado, mas não foi salvo: ${(e as Error).message}`);
        }
        if (testemunhoId) {
          const t = testemunhos.find((x) => x.id === testemunhoId);
          if (t) {
            atualizarTestemunho(t.id, { usos: t.usos + 1 }).catch(() => {});
            setTestemunhos((ts) => ts.map((x) => (x.id === t.id ? { ...x, usos: x.usos + 1 } : x)));
          }
        }
      } catch (e) {
        setStatus((s) => {
          const n = { ...s };
          (Object.keys(n) as StepId[]).forEach((k) => { if (n[k] === "running") n[k] = "error"; });
          return n;
        });
        if ((e as Error).name === "AbortError") setErro("Geração interrompida. Você pode continuar de onde parou.");
        else setErro((e as Error).message || "Algo deu errado na geração.");
      } finally {
        setRodando(false);
        abortRef.current = null;
      }
    },
    [config, data, dor, idUrl, passagem, passagensRecentes, router, tema, testemunhoId, testemunhos, todos, token, variante]
  );

  const primeiraPendente = STEPS.findIndex((s) => status[s.id] === "error" || status[s.id] === "idle");
  const podeContinuar = !rodando && !!varsRef.current && primeiraPendente > 0 && !!erro;

  const iniciar = () => {
    if (!tema.trim() || !dor.trim()) return setErro("Preencha o tema e quem o vídeo acolhe para gerar o roteiro.");
    void executar(0);
  };

  const sortearTestemunho = () => {
    if (!testemunhos.length) return;
    const menor = Math.min(...testemunhos.map((t) => t.usos));
    const c = testemunhos.filter((t) => t.usos === menor);
    setTestemunhoId(c[Math.floor(Math.random() * c.length)].id);
  };

  const salvarEdicao = async () => {
    if (!salvoId) return;
    try {
      await atualizarRoteiro(salvoId, { roteiro: texto, ...pub, palavras_chave: limitarPalavrasChave(pub.palavras_chave) });
      setAlterado(false);
      setAviso("Alterações salvas.");
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  const textoComCTA = [texto, config.cta_final.trim()].filter(Boolean).join("\n\n");
  const copiar = async () => {
    await navigator.clipboard.writeText(textoComCTA);
    setAviso("Roteiro copiado.");
  };
  const baixar = () => {
    const titulo = pub.titulo ? `${pub.titulo}\n\n` : "";
    const blob = new Blob([titulo + textoComCTA], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `oracao-da-manha-${(varsRef.current?.data || data).replace(/\//g, "-")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const estado = rodando ? "Gerando" : texto ? (salvoId ? "Salvo" : "Pronto") : "Aguardando";
  const minutos = Math.round(m.minutos);

  const linhasQualidade: { rotulo: string; valor: string; ok: boolean }[] = [
    { rotulo: "Palavras", valor: m.palavras.toLocaleString("pt-BR"), ok: m.palavras >= 3900 && m.palavras <= 4700 },
    { rotulo: "“Irmãos”", valor: `${m.irmaos}×`, ok: m.irmaos >= 26 && m.irmaos <= 50 },
    { rotulo: "Confirmações (Amém?, né?)", valor: String(m.confirmacoes), ok: m.confirmacoes >= 20 },
    { rotulo: "Leituras bíblicas", valor: String(m.leituras), ok: m.leituras >= 4 && m.leituras <= 7 },
    { rotulo: "Livros da Bíblia diferentes", valor: String(m.livros), ok: m.livros >= 4 },
    { rotulo: "Frase-síntese", valor: `${m.fraseSintese}×`, ok: m.fraseSintese >= 3 },
    { rotulo: "Palavra “pastor”", valor: m.pastor ? `${m.pastor}×` : "nenhuma", ok: m.pastor === 0 },
    { rotulo: "Marcas de texto escrito", valor: String(m.escrito), ok: m.escrito <= 5 },
  ];

  const seg = (ativo: boolean) => `seg ${ativo ? "ativo" : ""}`;

  return (
    <>
      <header className="cabeca">
        <h1>Roteiro</h1>
        <p className={`estado estado-${rodando ? "gerando" : texto ? "pronto" : "parado"}`}>{estado}</p>
      </header>

      <div className="estudio">
        <aside className="briefing">
          <h2>Briefing de hoje</h2>
          <label className="campo">
            <span>Tema</span>
            <input value={tema} onChange={(e) => setTema(e.target.value)} placeholder="Deus está com você também nos vales" />
          </label>
          <label className="campo">
            <span>Quem o vídeo acolhe</span>
            <textarea rows={3} value={dor} onChange={(e) => setDor(e.target.value)} placeholder="Quem está na pior fase da vida e pensa em desistir" />
          </label>
          <div className="linha">
            <label className="campo">
              <span>Passagem principal</span>
              <input value={passagem} onChange={(e) => setPassagem(e.target.value)} placeholder="Opcional" />
            </label>
            <label className="campo curto">
              <span>Data</span>
              <input value={data} onChange={(e) => setData(e.target.value)} placeholder="dd/mm/aaaa" />
            </label>
          </div>
          <div className="linha">
            <label className="campo">
              <span>Testemunho</span>
              <select value={testemunhoId} onChange={(e) => setTestemunhoId(e.target.value)}>
                <option value="">Sem testemunho específico</option>
                {testemunhos.map((t) => (
                  <option key={t.id} value={t.id}>{t.titulo}{t.usos ? ` (usado ${t.usos}×)` : ""}</option>
                ))}
              </select>
            </label>
            <button className="btn" onClick={sortearTestemunho} disabled={!testemunhos.length}>Sortear</button>
          </div>
          {!testemunhos.length && <p className="nota">Cadastre histórias reais em <Link href="/testemunhos">Testemunhos</Link>.</p>}

          <fieldset className="variacao">
            <legend>Variação deste vídeo</legend>
            <div className="segmentos" role="group" aria-label="Como abre">
              <button className={seg(variante.aberturaTipo === "versiculo")} onClick={() => setVariante({ ...variante, aberturaTipo: "versiculo" })}>Abre com versículo</button>
              <button className={seg(variante.aberturaTipo === "historia")} onClick={() => setVariante({ ...variante, aberturaTipo: "historia" })}>Abre com história</button>
            </div>
            <div className="segmentos" role="group" aria-label="Posição do testemunho">
              <button className={seg(variante.testemunhoPosicao === "antes_do_cta")} onClick={() => setVariante({ ...variante, testemunhoPosicao: "antes_do_cta" })}>Testemunho antes do convite</button>
              <button className={seg(variante.testemunhoPosicao === "depois_do_cta")} onClick={() => setVariante({ ...variante, testemunhoPosicao: "depois_do_cta" })}>Depois</button>
            </div>
            <label className="switch">
              <input type="checkbox" checked={variante.autoridadeEspiritual} onChange={(e) => setVariante({ ...variante, autoridadeEspiritual: e.target.checked })} />
              <span className="trilho" /> Repreensão na oração
            </label>
            <label className="switch">
              <input type="checkbox" checked={variante.urgencia} onChange={(e) => setVariante({ ...variante, urgencia: e.target.checked })} />
              <span className="trilho" /> Urgência no apelo
            </label>
            <button className="link" onClick={() => setVariante(sortear())}>Sortear outra variação</button>
          </fieldset>

          <div className="acoes">
            {rodando ? (
              <button className="btn btn-escuro largo" onClick={() => abortRef.current?.abort()}>Parar geração</button>
            ) : (
              <button className="btn btn-principal largo" onClick={iniciar}>Gerar roteiro</button>
            )}
            {podeContinuar && <button className="btn largo" onClick={() => executar(primeiraPendente)}>Continuar de onde parou</button>}
          </div>
          {erro && <p className="erro" role="alert">{erro}</p>}

          <section className="qualidade" aria-label="Qualidade do roteiro">
            <h3>Qualidade</h3>
            <p className="nota">Comparada aos roteiros de referência</p>
            <dl className="linhas">
              {linhasQualidade.map((l) => (
                <div key={l.rotulo}>
                  <dt>{l.rotulo}</dt>
                  <dd className={!textoAtual ? "" : l.ok ? "ok" : "fora"}>{textoAtual ? l.valor : "—"}</dd>
                </div>
              ))}
            </dl>
          </section>
        </aside>

        <article className="folha">
          <div className="folha-topo">
            <div>
              <h2 className="folha-titulo">{pub.titulo || tema || "Roteiro de hoje"}</h2>
              <p className="folha-meta">
                {textoAtual
                  ? `${minutos} min de fala, ${m.palavras.toLocaleString("pt-BR")} palavras. O alvo é de 24 a 26 minutos.`
                  : "Leva de 3 a 6 minutos para escrever. O alvo é de 24 a 26 minutos de fala."}
              </p>
            </div>
            {texto && !rodando && (
              <div className="acoes">
                {salvoId && <button className="btn" onClick={salvarEdicao} disabled={!alterado}>{alterado ? "Salvar alterações" : "Salvo"}</button>}
                <button className="btn" onClick={copiar}>Copiar</button>
                <button className="btn" onClick={baixar}>Baixar .txt</button>
                {salvoId && <Link className="btn btn-principal" href={`/teleprompter?id=${salvoId}`}>Gravar no teleprompter</Link>}
              </div>
            )}
          </div>

          <ol className="etapas" aria-label="Etapas da geração">
            {STEPS.map((s) => (
              <li key={s.id} className={`etapa ${status[s.id]}`} style={{ flexGrow: s.peso }}>
                <span className="faixa" />
                <span className="etapa-nome">
                  {s.nome}
                  {status[s.id] === "running" ? ", escrevendo" : status[s.id] === "skipped" ? ", pulada" : status[s.id] === "error" ? ", falhou" : ""}
                </span>
              </li>
            ))}
          </ol>

          {plano && (plano.tese || plano.frase_sintese) && (
            <dl className="plano">
              {plano.tese && (<><dt>Tese</dt><dd>{plano.tese}</dd></>)}
              {plano.frase_sintese && (<><dt>Frase-síntese</dt><dd className="sintese">“{plano.frase_sintese}”</dd></>)}
              {plano.passagem_principal?.referencia && (
                <>
                  <dt>Passagem</dt>
                  <dd>
                    {plano.passagem_principal.referencia}{" "}
                    {plano.passagem_principal.referencia_confirmada === false && <span className="badge alerta">confira a referência</span>}
                  </dd>
                </>
              )}
              {!!plano.historias_de_apoio?.length && (<><dt>Histórias de apoio</dt><dd>{plano.historias_de_apoio.map((h) => `${h.personagem} (${h.referencia})`).join(", ")}</dd></>)}
            </dl>
          )}

          {relatorio && (
            <details className="relatorio">
              <summary>O que a revisão corrigiu</summary>
              <p>{relatorio}</p>
            </details>
          )}
          {aviso && !rodando && <p className="faixa-ok">{aviso}</p>}

          {textoAtual ? (
            <textarea
              className="texto-roteiro"
              value={textoAtual}
              readOnly={rodando}
              onChange={(e) => { setTexto(e.target.value); setAlterado(true); setAviso(""); }}
              aria-label="Roteiro"
            />
          ) : (
            <div className="vazio-estado">
              {status.plano === "running" ? (
                <p>Montando o plano da mensagem: passagens, histórias, objeções e a oração.</p>
              ) : (
                <>
                  <p>Preencha o tema e quem o vídeo acolhe, e clique em Gerar roteiro.</p>
                  <p className="nota">O roteiro vai para a Programação com o status Roteiro gerado e pode ser aberto no teleprompter.</p>
                </>
              )}
            </div>
          )}
          {config.cta_final.trim() && texto && !rodando && <p className="nota">O texto fixo do final (Ajustes) entra ao copiar, baixar e no teleprompter.</p>}

          {(pub.titulo || pub.descricao) && !rodando && (
            <section className="publicacao">
              <div className="folha-topo">
                <div>
                  <h3>Publicação no YouTube</h3>
                  <p className="nota">Pronto para colar no YouTube Studio</p>
                </div>
                {salvoId && <Link className="btn" href={`/programacao?abrir=${salvoId}`}>Ver na Programação</Link>}
              </div>
              <CampoCopiavel rotulo="Título" valor={pub.titulo} onChange={(v) => { setPub({ ...pub, titulo: v }); setAlterado(true); }} />
              <CampoCopiavel rotulo="Descrição do vídeo" valor={pub.descricao} linhas={8} onChange={(v) => { setPub({ ...pub, descricao: v }); setAlterado(true); }} />
              <CampoCopiavel
                rotulo={`Palavras-chave, ${pub.palavras_chave.length} de ${LIMITE_PALAVRAS_CHAVE} caracteres`}
                valor={pub.palavras_chave}
                linhas={3}
                excedeu={pub.palavras_chave.length > LIMITE_PALAVRAS_CHAVE}
                onChange={(v) => { setPub({ ...pub, palavras_chave: v }); setAlterado(true); }}
              />
              {salvoId && alterado && <button className="btn btn-escuro" onClick={salvarEdicao}>Salvar alterações</button>}
            </section>
          )}
        </article>
      </div>
    </>
  );
}

function CampoCopiavel({ rotulo, valor, onChange, linhas = 1, excedeu = false }: { rotulo: string; valor: string; onChange: (v: string) => void; linhas?: number; excedeu?: boolean }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    await navigator.clipboard.writeText(valor);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  };
  return (
    <div className="campo">
      <span className="campo-topo">
        <span className={excedeu ? "texto-erro" : ""}>{rotulo}</span>
        <button type="button" className="link" onClick={copiar}>{copiado ? "Copiado" : "Copiar"}</button>
      </span>
      {linhas > 1 ? (
        <textarea rows={linhas} value={valor} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input value={valor} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}
