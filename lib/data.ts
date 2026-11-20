import { supabase } from "./supabase";

export interface Config {
  nome: string;
  programa: string;
  horario: string;
  cta_final: string;
  revisor: boolean;
  tp_fonte: number;
  tp_velocidade: number;
  tp_fundo: "branco" | "preto";
  tp_espelhar: boolean;
  evitar: string;
  cta_descricao: string;
  youtube_api_key: string;
  youtube_canal: string;
}

export const CONFIG_PADRAO: Config = {
  nome: "Saulo Santos",
  programa: "Oração da Manhã",
  horario: "04:00 da manhã",
  cta_final: "",
  revisor: true,
  tp_fonte: 56,
  tp_velocidade: 5,
  tp_fundo: "preto",
  tp_espelhar: false,
  evitar: "",
  cta_descricao: "",
  youtube_api_key: "",
  youtube_canal: "",
};

export const CTA_DESCRICAO_PADRAO =
  "🔔 Inscreva-se no canal e ative o sininho para receber a {programa} todos os dias às {horario}.\n🙏 Deixe seu pedido de oração nos comentários.\n💬 Compartilhe com quem você ama: essa palavra pode ser a resposta que alguém está esperando.";

export type StatusRoteiro = "gerado" | "programado" | "publicado";

export const STATUS_NOME: Record<StatusRoteiro, string> = {
  gerado: "Roteiro gerado",
  programado: "Programado",
  publicado: "Publicado",
};

export interface Metricas {
  views?: number;
  likes?: number;
  comments?: number;
  titulo?: string;
  thumb?: string;
  publicado_em?: string;
  atualizado_em?: string;
}

export interface Testemunho {
  id: string;
  titulo: string;
  texto: string;
  usos: number;
  created_at?: string;
}

export interface Roteiro {
  id: string;
  data: string;
  titulo: string;
  tema: string;
  passagens: string[];
  roteiro: string;
  plano: Record<string, unknown> | null;
  status: StatusRoteiro;
  descricao: string;
  palavras_chave: string;
  youtube_id: string;
  programado_para: string | null;
  publicado_em: string | null;
  metricas: Metricas | null;
  created_at: string;
  updated_at?: string;
}

const db = () => supabase();

async function uid(): Promise<string> {
  const { data } = await db().auth.getUser();
  if (!data.user) throw new Error("Sessão expirada. Entre novamente.");
  return data.user.id;
}

function falha(error: { message: string } | null) {
  if (error) {
    if (/relation .* does not exist|Could not find the table/i.test(error.message)) {
      throw new Error("As tabelas ainda não existem no Supabase. Rode o arquivo supabase/schema.sql no SQL Editor.");
    }
    throw new Error(error.message);
  }
}

/* Configurações */
export async function lerConfig(): Promise<Config> {
  const { data, error } = await db().from("configuracoes").select("*").maybeSingle();
  falha(error);
  return { ...CONFIG_PADRAO, ...(data || {}) } as Config;
}

export async function salvarConfig(c: Partial<Config>): Promise<void> {
  const user_id = await uid();
  const { error } = await db()
    .from("configuracoes")
    .upsert({ ...c, user_id, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  falha(error);
}

/* Testemunhos */
export async function listarTestemunhos(): Promise<Testemunho[]> {
  const { data, error } = await db()
    .from("testemunhos")
    .select("id,titulo,texto,usos,created_at")
    .order("created_at", { ascending: true });
  falha(error);
  return (data || []) as Testemunho[];
}

export async function criarTestemunho(titulo: string, texto: string): Promise<Testemunho> {
  const user_id = await uid();
  const { data, error } = await db()
    .from("testemunhos")
    .insert({ user_id, titulo, texto })
    .select("id,titulo,texto,usos,created_at")
    .single();
  falha(error);
  return data as Testemunho;
}

export async function atualizarTestemunho(id: string, campos: Partial<Testemunho>) {
  const { error } = await db().from("testemunhos").update(campos).eq("id", id);
  falha(error);
}

export async function excluirTestemunho(id: string) {
  const { error } = await db().from("testemunhos").delete().eq("id", id);
  falha(error);
}

/* Roteiros */
export async function listarRoteiros(limite = 60): Promise<Roteiro[]> {
  const { data, error } = await db()
    .from("roteiros")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limite);
  falha(error);
  return (data || []) as Roteiro[];
}

export async function lerRoteiro(id: string): Promise<Roteiro | null> {
  const { data, error } = await db().from("roteiros").select("*").eq("id", id).maybeSingle();
  falha(error);
  return (data as Roteiro) || null;
}

export async function criarRoteiro(r: Partial<Omit<Roteiro, "id" | "created_at" | "updated_at">>): Promise<Roteiro> {
  const user_id = await uid();
  const { data, error } = await db()
    .from("roteiros")
    .insert({ ...r, user_id })
    .select("*")
    .single();
  falha(error);
  return data as Roteiro;
}

export async function atualizarRoteiro(id: string, campos: Partial<Roteiro>) {
  const { error } = await db()
    .from("roteiros")
    .update({ ...campos, updated_at: new Date().toISOString() })
    .eq("id", id);
  falha(error);
}

export async function excluirRoteiro(id: string) {
  const { error } = await db().from("roteiros").delete().eq("id", id);
  falha(error);
}
