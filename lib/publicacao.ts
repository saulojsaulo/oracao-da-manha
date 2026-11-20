import { CTA_DESCRICAO_PADRAO, type Config, type Roteiro } from "./data";
import type { Vars } from "./types";

export const LIMITE_PALAVRAS_CHAVE = 500;

export const urlVideo = (id: string) => `https://youtu.be/${id}`;

/** "Oração da Manhã - 20/11/2026 - Deus está nos vales" */
export function montarTitulo(programa: string, data: string, resumo: string): string {
  const quatro = resumo.replace(/["“”.]/g, "").trim().split(/\s+/).slice(0, 4).join(" ");
  return [programa, data, quatro].filter(Boolean).join(" - ");
}

export function limitarPalavras(texto: string, max: number): string {
  const p = texto.trim().split(/\s+/);
  return p.length <= max ? texto.trim() : p.slice(0, max).join(" ").replace(/[,;:]$/, "") + "…";
}

/** Junta as palavras-chave por vírgula sem passar do limite e sem cortar no meio. */
export function limitarPalavrasChave(entrada: string | string[], limite = LIMITE_PALAVRAS_CHAVE): string {
  const lista = (Array.isArray(entrada) ? entrada : entrada.split(","))
    .map((k) => k.replace(/#/g, "").trim().toLowerCase())
    .filter(Boolean);
  const vistas = new Set<string>();
  let saida = "";
  for (const k of lista) {
    if (vistas.has(k)) continue;
    const candidato = saida ? `${saida}, ${k}` : k;
    if (candidato.length > limite) break;
    vistas.add(k);
    saida = candidato;
  }
  return saida;
}

export function ctaDescricao(config: Config): string {
  return (config.cta_descricao.trim() || CTA_DESCRICAO_PADRAO)
    .replace(/\{programa\}/g, config.programa)
    .replace(/\{horario\}/g, config.horario)
    .replace(/\{nome\}/g, config.nome);
}

export function montarDescricao(texto: string, config: Config, relacionados: Roteiro[]): string {
  const partes = [limitarPalavras(texto, 100), ctaDescricao(config)];
  const comLink = relacionados.filter((r) => r.youtube_id);
  if (comLink.length) {
    partes.push("▶️ Assista também:\n" + comLink.map((r) => `${r.titulo}\n${urlVideo(r.youtube_id)}`).join("\n\n"));
  }
  return partes.join("\n\n");
}

/** Vídeos publicados que podem ser indicados (os mais recentes primeiro). */
export function publicadosParaIndicar(todos: Roteiro[], excetoId?: string): Roteiro[] {
  return todos
    .filter((r) => r.status === "publicado" && r.youtube_id && r.id !== excetoId)
    .sort((a, b) => (b.publicado_em || b.created_at).localeCompare(a.publicado_em || a.created_at))
    .slice(0, 25);
}

export interface Publicacao {
  titulo: string;
  descricao: string;
  palavras_chave: string;
}

function extrairJSON(texto: string) {
  const limpo = texto.replace(/```json|```/g, "");
  const ini = limpo.indexOf("{");
  const fim = limpo.lastIndexOf("}");
  if (ini < 0 || fim < 0) throw new Error("A IA não devolveu título e descrição no formato esperado. Tente de novo.");
  return JSON.parse(limpo.slice(ini, fim + 1));
}

/** Gera título, descrição e palavras-chave. Os links vêm do banco, nunca da IA. */
export async function gerarPublicacao(opts: {
  token: string;
  vars: Vars;
  plano: string;
  roteiro: string;
  candidatos: Roteiro[];
  config: Config;
  signal?: AbortSignal;
}): Promise<Publicacao> {
  const videos = opts.candidatos.map((r, i) => ({ n: i + 1, titulo: r.titulo, tema: r.tema }));
  const res = await fetch("/api/step", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.token}` },
    body: JSON.stringify({ step: "publicacao", vars: opts.vars, plano: opts.plano, roteiro: opts.roteiro, videos }),
    signal: opts.signal,
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(texto || `Erro ${res.status} ao gerar a publicação.`);
  if (texto.includes("[[ERRO]]")) throw new Error(texto.split("[[ERRO]]")[1].trim());
  const j = extrairJSON(texto) as { resumo_titulo?: string; descricao?: string; palavras_chave?: string[] | string; relacionados?: number[] };
  const relacionados = (j.relacionados || [])
    .map((n) => opts.candidatos[Number(n) - 1])
    .filter((r): r is Roteiro => !!r)
    .slice(0, 2);
  return {
    titulo: montarTitulo(opts.config.programa, opts.vars.data, j.resumo_titulo || opts.vars.tema),
    descricao: montarDescricao(j.descricao || "", opts.config, relacionados),
    palavras_chave: limitarPalavrasChave(j.palavras_chave || ""),
  };
}

/** Aceita link completo, youtu.be, shorts ou o próprio ID. */
export function extrairIdYoutube(entrada: string): string {
  const t = entrada.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  const m = t.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : "";
}
