import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase";

export const runtime = "nodejs";

const API = "https://www.googleapis.com/youtube/v3";

interface Corpo {
  acao: "videos" | "canal";
  ids?: string[];
  canal?: string;
  chave?: string;
}

async function logado(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await sb.auth.getUser(token);
  return !!data.user;
}

async function yt(caminho: string, params: Record<string, string>, chave: string) {
  const url = `${API}/${caminho}?${new URLSearchParams({ ...params, key: chave })}`;
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || `YouTube respondeu ${r.status}`);
  return j;
}

type Item = {
  id: string;
  snippet?: { title?: string; publishedAt?: string; thumbnails?: { medium?: { url?: string } } };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
};

const metricas = (v: Item) => ({
  id: v.id,
  titulo: v.snippet?.title || "",
  publicado_em: v.snippet?.publishedAt || null,
  thumb: v.snippet?.thumbnails?.medium?.url || "",
  views: Number(v.statistics?.viewCount || 0),
  likes: Number(v.statistics?.likeCount || 0),
  comments: Number(v.statistics?.commentCount || 0),
});

async function estatisticas(ids: string[], chave: string) {
  const saida: ReturnType<typeof metricas>[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await yt("videos", { part: "snippet,statistics", id: ids.slice(i, i + 50).join(",") }, chave);
    saida.push(...(j.items as Item[]).map(metricas));
  }
  return saida;
}

export async function POST(req: Request) {
  if (!(await logado(req))) return Response.json({ erro: "Faça login." }, { status: 401 });

  let corpo: Corpo;
  try {
    corpo = await req.json();
  } catch {
    return Response.json({ erro: "Requisição inválida." }, { status: 400 });
  }
  const chave = process.env.YOUTUBE_API_KEY || corpo.chave || "";
  if (!chave) {
    return Response.json({ erro: "Cadastre a chave da API do YouTube em Ajustes." }, { status: 400 });
  }

  try {
    if (corpo.acao === "videos") {
      const ids = (corpo.ids || []).filter((x) => /^[\w-]{11}$/.test(x));
      return Response.json({ videos: ids.length ? await estatisticas(ids, chave) : [] });
    }

    if (corpo.acao === "canal") {
      const c = (corpo.canal || "").trim();
      if (!c) return Response.json({ erro: "Informe o ID ou o @ do canal em Ajustes." }, { status: 400 });
      const filtro: Record<string, string> = c.startsWith("UC") ? { id: c } : { forHandle: c.startsWith("@") ? c : `@${c}` };
      const canal = await yt("channels", { part: "contentDetails,snippet", ...filtro }, chave);
      const uploads = canal.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploads) return Response.json({ erro: "Canal não encontrado. Confira o ID ou o @ em Ajustes." }, { status: 404 });
      const lista = await yt("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "50" }, chave);
      const ids = (lista.items || []).map((x: { contentDetails: { videoId: string } }) => x.contentDetails.videoId);
      return Response.json({ canal: canal.items[0].snippet?.title || "", videos: await estatisticas(ids, chave) });
    }

    return Response.json({ erro: "Ação desconhecida." }, { status: 400 });
  } catch (e) {
    return Response.json({ erro: (e as Error).message }, { status: 502 });
  }
}
