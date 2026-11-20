export interface VideoYT {
  id: string;
  titulo: string;
  publicado_em: string | null;
  thumb: string;
  views: number;
  likes: number;
  comments: number;
}

export async function chamarYoutube(
  token: string,
  corpo: { acao: "videos"; ids: string[]; chave?: string } | { acao: "canal"; canal: string; chave?: string }
): Promise<{ canal?: string; videos: VideoYT[] }> {
  const r = await fetch("/api/youtube", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `Erro ${r.status} ao falar com o YouTube.`);
  return j;
}

export const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const numero = (n?: number | null) =>
  n == null ? "—" : n >= 1000 ? `${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : n.toLocaleString("pt-BR");
