"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import {
  atualizarRoteiro,
  excluirRoteiro,
  listarRoteiros,
  STATUS_NOME,
  type Roteiro,
  type StatusRoteiro,
} from "@/lib/data";
import {
  extrairIdYoutube,
  gerarPublicacao,
  limitarPalavrasChave,
  LIMITE_PALAVRAS_CHAVE,
  publicadosParaIndicar,
  urlVideo,
} from "@/lib/publicacao";
import { chamarYoutube, normalizar, numero, type VideoYT } from "@/lib/youtube";
import type { Vars } from "@/lib/types";

type Coluna = "data" | "titulo" | "status" | "duracao" | "views" | "likes" | "comments";
type Filtro = "todos" | StatusRoteiro;

const STATUS: StatusRoteiro[] = ["gerado", "programado", "publicado"];
const palavras = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const minutos = (r: Roteiro) => Math.round(palavras(r.roteiro) / 170);

/** Converte "20/11/2026", "20-11" etc. em timestamp; cai na data de criação. */
function quando(r: Roteiro): number {
  const m = r.data?.match(/(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?/);
  const criado = new Date(r.created_at);
  if (!m) return criado.getTime();
  const ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : criado.getFullYear();
  return new Date(ano, Number(m[2]) - 1, Number(m[1])).getTime();
}

function paraInputData(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function Pagina() {
  return (
    <Suspense fallback={null}>
      <Programacao />
    </Suspense>
  );
}

function Programacao() {
  const { config, token } = useApp();
  const params = useSearchParams();
  const [lista, setLista] = useState<Roteiro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [ordem, setOrdem] = useState<{ col: Coluna; asc: boolean }>({ col: "data", asc: false });
  const [aberto, setAberto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState("");

  useEffect(() => {
    listarRoteiros(500)
      .then((rs) => {
        setLista(rs.map((r) => ({ ...r, status: r.status || "gerado" })));
        const abrir = params.get("abrir");
        if (abrir) setAberto(abrir);
      })
      .catch((e: Error) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const contagem = useMemo(() => {
    const c = { gerado: 0, programado: 0, publicado: 0, views: 0, comViews: 0 };
    lista.forEach((r) => {
      c[r.status]++;
      if (r.metricas?.views != null) {
        c.views += r.metricas.views;
        c.comViews++;
      }
    });
    return c;
  }, [lista]);

  const visiveis = useMemo(() => {
    const q = normalizar(busca);
    const f = lista.filter(
      (r) =>
        (filtro === "todos" || r.status === filtro) &&
        (!q || normalizar(`${r.titulo} ${r.tema} ${r.data} ${(r.passagens || []).join(" ")} ${r.palavras_chave}`).includes(q))
    );
    const valor = (r: Roteiro): number | string => {
      switch (ordem.col) {
        case "data": return quando(r);
        case "titulo": return normalizar(r.titulo || r.tema);
        case "status": return STATUS.indexOf(r.status);
        case "duracao": return palavras(r.roteiro);
        case "views": return r.metricas?.views ?? -1;
        case "likes": return r.metricas?.likes ?? -1;
        case "comments": return r.metricas?.comments ?? -1;
      }
    };
    return [...f].sort((a, b) => {
      const va = valor(a);
      const vb = valor(b);
      const c = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
      return ordem.asc ? c : -c;
    });
  }, [lista, busca, filtro, ordem]);

  const ordenar = (col: Coluna) =>
    setOrdem((o) => (o.col === col ? { col, asc: !o.asc } : { col, asc: col === "titulo" }));

  const atualizarLocal = (id: string, campos: Partial<Roteiro>) =>
    setLista((l) => l.map((r) => (r.id === id ? { ...r, ...campos } : r)));

  const aplicarMetricas = useCallback(async (videos: VideoYT[], alvo: Roteiro[]) => {
    const agora = new Date().toISOString();
    let n = 0;
    for (const v of videos) {
      const r = alvo.find((x) => x.youtube_id === v.id);
      if (!r) continue;
      const campos: Partial<Roteiro> = {
        metricas: { views: v.views, likes: v.likes, comments: v.comments, titulo: v.titulo, thumb: v.thumb, publicado_em: v.publicado_em || undefined, atualizado_em: agora },
        publicado_em: r.publicado_em || v.publicado_em,
      };
      await atualizarRoteiro(r.id, campos);
      atualizarLocal(r.id, campos);
      n++;
    }
    return n;
  }, []);

  const atualizarMetricas = async () => {
    const comVideo = lista.filter((r) => r.youtube_id);
    if (!comVideo.length) return setAviso("Nenhum roteiro tem link do YouTube ainda. Use Sincronizar canal ou cole o link no roteiro.");
    setOcupado("metricas"); setErro(""); setAviso("");
    try {
      const { videos } = await chamarYoutube(await token(), { acao: "videos", ids: comVideo.map((r) => r.youtube_id), chave: config.youtube_api_key });
      const n = await aplicarMetricas(videos, comVideo);
      setAviso(`Métricas de ${n} ${n === 1 ? "vídeo atualizadas" : "vídeos atualizadas"}.`);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado("");
    }
  };

  const sincronizarCanal = async () => {
    setOcupado("canal"); setErro(""); setAviso("");
    try {
      const { canal, videos } = await chamarYoutube(await token(), { acao: "canal", canal: config.youtube_canal, chave: config.youtube_api_key });
      const usados = new Set(lista.map((r) => r.youtube_id).filter(Boolean));
      let vinculados = 0;
      const atualizada = [...lista];
      for (const v of videos) {
        if (usados.has(v.id)) continue;
        const tv = normalizar(v.titulo);
        const r = atualizada.find((x) => {
          if (x.youtube_id) return false;
          const tr = normalizar(x.titulo);
          const dt = normalizar(x.data || "");
          return (tr && (tv === tr || tv.includes(tr) || tr.includes(tv))) || (dt.length >= 5 && tv.includes(dt) && tv.includes(normalizar(config.programa)));
        });
        if (!r) continue;
        const campos: Partial<Roteiro> = { youtube_id: v.id, status: "publicado", publicado_em: v.publicado_em };
        await atualizarRoteiro(r.id, campos);
        Object.assign(r, campos);
        atualizarLocal(r.id, campos);
        usados.add(v.id);
        vinculados++;
      }
      const comVideo = atualizada.filter((r) => r.youtube_id);
      await aplicarMetricas(videos, comVideo);
      setAviso(`${canal ? `Canal ${canal}: ` : ""}${videos.length} vídeos lidos, ${vinculados} ${vinculados === 1 ? "roteiro vinculado" : "roteiros vinculados"} e métricas atualizadas.`);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado("");
    }
  };

  const seta = (col: Coluna) => (ordem.col === col ? (ordem.asc ? "▲" : "▼") : "");
  const Cabeca = ({ col, nome, num }: { col: Coluna; nome: string; num?: boolean }) => (
    <th aria-sort={ordem.col === col ? (ordem.asc ? "ascending" : "descending") : "none"} className={num ? "num" : ""}>
      <button onClick={() => ordenar(col)}>
        {nome} <span className="seta">{seta(col)}</span>
      </button>
    </th>
  );

  return (
    <>
      <div className="cabeca">
        <h1>Programação</h1>
        <div className="acoes">
          <span className="vivo">{lista.length} {lista.length === 1 ? "roteiro" : "roteiros"}</span>
          <button className="btn" onClick={atualizarMetricas} disabled={!!ocupado}>{ocupado === "metricas" ? "Atualizando…" : "Atualizar métricas"}</button>
          <button className="btn btn-vermelho" onClick={sincronizarCanal} disabled={!!ocupado}>{ocupado === "canal" ? "Sincronizando…" : "Sincronizar canal com o YouTube"}</button>
        </div>
      </div>

      <div className="kpis">
        <button className={`kpi kpi-azul ${filtro === "gerado" ? "ativo" : ""}`} onClick={() => setFiltro(filtro === "gerado" ? "todos" : "gerado")}>
          <span className="rotulo">Roteiros gerados</span><strong>{contagem.gerado}</strong>
        </button>
        <button className={`kpi kpi-ambar ${filtro === "programado" ? "ativo" : ""}`} onClick={() => setFiltro(filtro === "programado" ? "todos" : "programado")}>
          <span className="rotulo">Programados</span><strong>{contagem.programado}</strong>
        </button>
        <button className={`kpi kpi-verde ${filtro === "publicado" ? "ativo" : ""}`} onClick={() => setFiltro(filtro === "publicado" ? "todos" : "publicado")}>
          <span className="rotulo">Publicados</span><strong>{contagem.publicado}</strong>
        </button>
        <div className="kpi kpi-roxo">
          <span className="rotulo">Visualizações</span>
          <strong>{numero(contagem.views)}</strong>
          <span className="nota">{contagem.comViews ? `média de ${numero(Math.round(contagem.views / contagem.comViews))} por vídeo` : "sincronize com o YouTube"}</span>
        </div>
      </div>

      <div className="filtros">
        <input className="busca" placeholder="Buscar por título, tema, passagem ou palavra-chave" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        <div className="grupo" role="group" aria-label="Status">
          {(["todos", ...STATUS] as Filtro[]).map((f) => (
            <button key={f} className={`pill ${filtro === f ? "ativo" : ""}`} onClick={() => setFiltro(f)}>
              {f === "todos" ? "Todos" : STATUS_NOME[f]}
            </button>
          ))}
        </div>
      </div>

      {erro && <p className="faixa-erro" role="alert">{erro}</p>}
      {aviso && <p className="faixa-ok">{aviso}</p>}

      <section className="card sem-padding">
        {carregando ? (
          <p className="nota" style={{ padding: 24 }}>Carregando…</p>
        ) : !lista.length ? (
          <div className="vazio-estado" style={{ padding: 24 }}>
            <p>Nenhum roteiro ainda.</p>
            <p className="nota">Gere um roteiro na aba <Link href="/">Roteiro</Link> e ele aparece aqui com o status Roteiro gerado.</p>
          </div>
        ) : (
          <div className="grid-rolagem">
            <table className="grid">
              <thead>
                <tr>
                  <Cabeca col="data" nome="Data" />
                  <Cabeca col="titulo" nome="Título" />
                  <Cabeca col="status" nome="Status" />
                  <Cabeca col="duracao" nome="Duração" num />
                  <Cabeca col="views" nome="Views" num />
                  <Cabeca col="likes" nome="Curtidas" num />
                  <Cabeca col="comments" nome="Comentários" num />
                </tr>
              </thead>
              <tbody>
                {visiveis.map((r) => (
                  <Fragment key={r.id}>
                    <tr
                      className={`linha-grid ${aberto === r.id ? "aberta" : ""}`}
                      onClick={() => setAberto(aberto === r.id ? null : r.id)}
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setAberto(aberto === r.id ? null : r.id); } }}
                      aria-expanded={aberto === r.id}
                    >
                      <td className="data">{r.data || new Date(r.created_at).toLocaleDateString("pt-BR")}</td>
                      <td>
                        <div className="titulo-item">{r.titulo || r.tema}</div>
                        <div className="sub">{(r.passagens || []).slice(0, 3).join(" · ")}</div>
                      </td>
                      <td><span className={`status status-${r.status}`}>{STATUS_NOME[r.status]}</span></td>
                      <td className="num">{minutos(r)} min</td>
                      <td className="num forte">{numero(r.metricas?.views)}</td>
                      <td className="num">{numero(r.metricas?.likes)}</td>
                      <td className="num">{numero(r.metricas?.comments)}</td>
                    </tr>
                    {aberto === r.id && (
                      <tr className="detalhe">
                        <td colSpan={7}>
                          <Detalhe
                            r={r}
                            todos={lista}
                            onSalvo={(c) => atualizarLocal(r.id, c)}
                            onExcluido={() => { setLista((l) => l.filter((x) => x.id !== r.id)); setAberto(null); }}
                            aplicarMetricas={aplicarMetricas}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {!visiveis.length && (
                  <tr><td colSpan={7} className="nota" style={{ padding: 24 }}>Nenhum roteiro com esse filtro.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */

function Detalhe({
  r,
  todos,
  onSalvo,
  onExcluido,
  aplicarMetricas,
}: {
  r: Roteiro;
  todos: Roteiro[];
  onSalvo: (c: Partial<Roteiro>) => void;
  onExcluido: () => void;
  aplicarMetricas: (v: VideoYT[], alvo: Roteiro[]) => Promise<number>;
}) {
  const { config, token } = useApp();
  const [f, setF] = useState({
    titulo: r.titulo,
    status: r.status,
    descricao: r.descricao || "",
    palavras_chave: r.palavras_chave || "",
    link: r.youtube_id ? urlVideo(r.youtube_id) : "",
    programado_para: paraInputData(r.programado_para),
    roteiro: r.roteiro,
  });
  const [mostrarRoteiro, setMostrarRoteiro] = useState(false);
  const [alterado, setAlterado] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  const mudar = (c: Partial<typeof f>) => { setF((x) => ({ ...x, ...c })); setAlterado(true); setMsg(""); };

  const salvar = async () => {
    setErro(""); setMsg("");
    const youtube_id = f.link ? extrairIdYoutube(f.link) : "";
    if (f.link && !youtube_id) return setErro("O link do YouTube não parece válido. Cole o endereço do vídeo ou o ID de 11 caracteres.");
    if (f.palavras_chave.length > LIMITE_PALAVRAS_CHAVE) return setErro(`As palavras-chave passam de ${LIMITE_PALAVRAS_CHAVE} caracteres. Remova algumas.`);
    const status: StatusRoteiro = youtube_id && f.status === "gerado" ? "publicado" : f.status;
    const campos: Partial<Roteiro> = {
      titulo: f.titulo.trim(),
      status,
      descricao: f.descricao,
      palavras_chave: limitarPalavrasChave(f.palavras_chave),
      youtube_id,
      programado_para: f.programado_para ? new Date(f.programado_para).toISOString() : null,
      roteiro: f.roteiro,
    };
    setOcupado("salvar");
    try {
      await atualizarRoteiro(r.id, campos);
      onSalvo(campos);
      setF((x) => ({ ...x, status }));
      setAlterado(false);
      setMsg("Alterações salvas.");
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado("");
    }
  };

  const excluir = async () => {
    if (!confirm(`Excluir "${r.titulo || r.tema}"? Isso não pode ser desfeito.`)) return;
    try {
      await excluirRoteiro(r.id);
      onExcluido();
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  const regerar = async () => {
    setOcupado("ia"); setErro(""); setMsg("");
    try {
      const vars: Vars = {
        nome: config.nome, programa: config.programa, horario: config.horario,
        data: r.data, tema: r.tema, dor: "", passagem: "", testemunho: "",
        variante: { aberturaTipo: "versiculo", testemunhoPosicao: "antes_do_cta", autoridadeEspiritual: false, urgencia: false },
        passagensRecentes: "",
      };
      const p = await gerarPublicacao({
        token: await token(), vars, plano: r.plano ? JSON.stringify(r.plano) : "",
        roteiro: f.roteiro, candidatos: publicadosParaIndicar(todos, r.id), config,
      });
      mudar({ titulo: p.titulo, descricao: p.descricao, palavras_chave: p.palavras_chave });
      setMsg("Título, descrição e palavras-chave gerados. Revise e salve.");
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado("");
    }
  };

  const metricasDeste = async () => {
    const id = extrairIdYoutube(f.link);
    if (!id) return setErro("Cole o link do vídeo no YouTube primeiro.");
    setOcupado("yt"); setErro(""); setMsg("");
    try {
      if (id !== r.youtube_id) {
        await atualizarRoteiro(r.id, { youtube_id: id, status: "publicado" });
        onSalvo({ youtube_id: id, status: "publicado" });
        setF((x) => ({ ...x, status: "publicado" }));
      }
      const { videos } = await chamarYoutube(await token(), { acao: "videos", ids: [id], chave: config.youtube_api_key });
      if (!videos.length) throw new Error("O YouTube não encontrou esse vídeo. Vídeos privados ou agendados só aparecem depois de públicos.");
      await aplicarMetricas(videos, [{ ...r, youtube_id: id }]);
      setMsg("Métricas atualizadas.");
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado("");
    }
  };

  const copiar = async (t: string, o: string) => {
    await navigator.clipboard.writeText(t);
    setMsg(`${o} copiado.`);
  };

  const m = r.metricas;

  return (
    <div className={`painel-detalhe borda-${f.status}`}>
      <div className="detalhe-grade">
        <div>
          <div className="campo">
            <span>Status</span>
            <div className="grupo" role="group" aria-label="Status do roteiro">
              {STATUS.map((s) => (
                <button key={s} className={`pill pill-${s} ${f.status === s ? "ativo" : ""}`} onClick={() => mudar({ status: s })}>
                  {STATUS_NOME[s]}
                </button>
              ))}
            </div>
          </div>

          <label className="campo">
            <span className="campo-topo">Título <button type="button" className="link" onClick={() => copiar(f.titulo, "Título")}>Copiar</button></span>
            <input value={f.titulo} onChange={(e) => mudar({ titulo: e.target.value })} />
          </label>

          <div className="linha">
            <label className="campo">
              <span>Programado para</span>
              <input type="datetime-local" value={f.programado_para} onChange={(e) => mudar({ programado_para: e.target.value })} />
            </label>
            <label className="campo">
              <span>Link do vídeo no YouTube</span>
              <input value={f.link} onChange={(e) => mudar({ link: e.target.value })} placeholder="https://youtu.be/…" />
            </label>
          </div>

          <label className="campo">
            <span className="campo-topo">Descrição do vídeo <button type="button" className="link" onClick={() => copiar(f.descricao, "Descrição")}>Copiar</button></span>
            <textarea rows={9} value={f.descricao} onChange={(e) => mudar({ descricao: e.target.value })} placeholder="Gere com a IA ou escreva aqui." />
          </label>

          <label className="campo">
            <span className="campo-topo">
              <span className={f.palavras_chave.length > LIMITE_PALAVRAS_CHAVE ? "texto-erro" : ""}>
                Palavras-chave · {f.palavras_chave.length}/{LIMITE_PALAVRAS_CHAVE}
              </span>
              <button type="button" className="link" onClick={() => copiar(f.palavras_chave, "Palavras-chave")}>Copiar</button>
            </span>
            <textarea rows={3} value={f.palavras_chave} onChange={(e) => mudar({ palavras_chave: e.target.value })} placeholder="separadas por vírgula" />
          </label>
        </div>

        <aside className="detalhe-lado">
          <div className="metricas-video">
            {m?.thumb ? <img src={m.thumb} alt="" /> : <div className="thumb-vazia">{r.youtube_id ? "busque as métricas para ver a miniatura" : "sem vídeo vinculado"}</div>}
            <div className="mini-kpis">
              <div><span>Views</span><strong>{numero(m?.views)}</strong></div>
              <div><span>Curtidas</span><strong>{numero(m?.likes)}</strong></div>
              <div><span>Comentários</span><strong>{numero(m?.comments)}</strong></div>
            </div>
            <p className="nota">
              {m?.atualizado_em ? `Atualizado em ${new Date(m.atualizado_em).toLocaleString("pt-BR")}` : "Cole o link do vídeo e busque as métricas."}
            </p>
            <div className="acoes">
              <button className="btn" onClick={metricasDeste} disabled={!!ocupado}>{ocupado === "yt" ? "Buscando…" : "Buscar métricas"}</button>
              {r.youtube_id && <a className="btn" href={urlVideo(r.youtube_id)} target="_blank" rel="noreferrer">Abrir no YouTube</a>}
            </div>
          </div>

          <dl className="linhas">
            <div><dt>Tema</dt><dd>{r.tema}</dd></div>
            <div><dt>Duração</dt><dd>{minutos({ ...r, roteiro: f.roteiro })} min</dd></div>
            <div><dt>Passagens</dt><dd>{(r.passagens || []).join(", ") || "—"}</dd></div>
          </dl>
        </aside>
      </div>

      <div className="campo">
        <button className="link" onClick={() => setMostrarRoteiro(!mostrarRoteiro)}>{mostrarRoteiro ? "Esconder roteiro" : "Ver e editar o roteiro"}</button>
        {mostrarRoteiro && <textarea className="roteiro-inline" rows={18} value={f.roteiro} onChange={(e) => mudar({ roteiro: e.target.value })} />}
      </div>

      <div className="acoes detalhe-acoes">
        <button className="btn btn-escuro" onClick={salvar} disabled={!!ocupado || !alterado}>{ocupado === "salvar" ? "Salvando…" : alterado ? "Salvar" : "Salvo"}</button>
        <button className="btn btn-roxo" onClick={regerar} disabled={!!ocupado}>{ocupado === "ia" ? "Gerando…" : "Gerar título, descrição e palavras-chave"}</button>
        <Link className="btn btn-teal" href={`/teleprompter?id=${r.id}`}>Teleprompter</Link>
        <Link className="btn" href={`/?id=${r.id}`}>Abrir no editor</Link>
        <span className="espaco" />
        <button className="btn btn-perigo" onClick={excluir} disabled={!!ocupado}>Excluir</button>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {msg && <p className="ok-msg">{msg}</p>}
    </div>
  );
}
