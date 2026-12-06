export const PALAVRAS_POR_MINUTO = 170;

export interface Metricas {
  palavras: number;
  minutos: number;
  irmaos: number;
  confirmacoes: number;
  leituras: number;
  livros: number;
  pastor: number;
  fraseSintese: number;
  escrito: number;
}

const count = (text: string, re: RegExp) => (text.match(re) || []).length;

export function medir(texto: string, fraseSintese = ""): Metricas {
  const palavras = texto.trim() ? texto.trim().split(/\s+/).length : 0;
  const nucleo = fraseSintese
    .toLowerCase()
    .replace(/[.!?,"“”]/g, "")
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");
  return {
    palavras,
    minutos: palavras / PALAVRAS_POR_MINUTO,
    irmaos: count(texto, /irm[ãa]os/gi),
    confirmacoes: count(
      texto,
      /(Amém\?|né\?|não é verdade\?|certo\?|tá bom\?|concorda\?|não é assim\?|não é mesmo\?)/gi
    ),
    leituras: count(texto, /diz assim,? ó/gi),
    livros: new Set(
      Array.from(texto.matchAll(/diz em ([\p{L}\s]+?),\s*cap[ií]tulo/giu)).map((x) =>
        x[1].trim().toLowerCase().replace(/^(primeiro|segundo|terceiro|1|2|3)\s+/, "")
      )
    ).size,
    pastor: count(texto, /\bpastor/gi),
    fraseSintese: nucleo
      ? count(texto.toLowerCase(), new RegExp(nucleo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))
      : 0,
    escrito: count(
      texto,
      /(?<![\p{L}-])(nós|teremos|faremos|seremos|estaremos|poderemos|veremos|será|serão|estará|estarão|abrirá|fará|terá|darei|portanto|contudo|todavia|entretanto|ademais|outrossim|dessa forma|desta forma|além disso|visto que|uma vez que|à medida que)(?![\p{L}])|\p{L}+-(nos|lo|la|los|las|me|te|se)(?![\p{L}])/giu
    ),
  };
}

export interface Alerta {
  ok: boolean;
  texto: string;
}

export function avaliar(m: Metricas): Alerta[] {
  return [
    {
      ok: m.palavras >= 3900 && m.palavras <= 4700,
      texto: `${m.palavras.toLocaleString("pt-BR")} palavras (alvo 4.100–4.450)`,
    },
    { ok: m.irmaos >= 26 && m.irmaos <= 50, texto: `"Irmãos" ${m.irmaos}× (alvo 30–45)` },
    { ok: m.confirmacoes >= 20 && m.confirmacoes <= 60, texto: `${m.confirmacoes} confirmações (alvo 20–40)` },
    { ok: m.leituras >= 4 && m.leituras <= 7, texto: `${m.leituras} leituras (alvo 4–6)` },
    { ok: m.livros >= 4, texto: `${m.livros} livros da Bíblia (alvo 4+)` },
    { ok: m.fraseSintese >= 3 && m.fraseSintese <= 8, texto: `Frase-síntese ${m.fraseSintese}× (alvo 3–6)` },
    { ok: m.pastor === 0, texto: m.pastor === 0 ? `Nenhum "pastor"` : `"Pastor" aparece ${m.pastor}×` },
    { ok: m.escrito <= 5, texto: `${m.escrito} marcas de texto escrito (alvo 0–5)` },
  ];
}
