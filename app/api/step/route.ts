import { createClient } from "@supabase/supabase-js";
import { masterPrompt, stepPrompt, STEP_CONFIG } from "@/lib/prompts";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase";
import type { StepRequest } from "@/lib/types";

export const runtime = "nodejs";
// A revisão pode levar alguns minutos. Veja o README sobre limites da Vercel.
export const maxDuration = 300;

const VALID_STEPS = new Set(Object.keys(STEP_CONFIG));

async function usuarioAutorizado(req: Request): Promise<string | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return "Faça login para gerar roteiros.";
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return "Sessão inválida ou expirada. Entre novamente.";

  const permitidos = (process.env.ALLOWED_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (permitidos.length && !permitidos.includes((data.user.email || "").toLowerCase())) {
    return "Este e-mail não tem permissão para gerar roteiros.";
  }
  return null;
}

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return new Response("A variável OPENAI_API_KEY não está configurada na Vercel.", { status: 500 });
  }

  const negado = await usuarioAutorizado(req);
  if (negado) return new Response(negado, { status: 401 });

  let body: StepRequest;
  try {
    body = (await req.json()) as StepRequest;
  } catch {
    return new Response("Corpo da requisição inválido.", { status: 400 });
  }
  if (!body?.step || !VALID_STEPS.has(body.step) || !body.vars) {
    return new Response("Etapa ou variáveis ausentes.", { status: 400 });
  }

  const cfg = STEP_CONFIG[body.step];
  const model = process.env.OPENAI_MODEL || "gpt-5.6-luna";
  const esforco = process.env.OPENAI_REASONING_EFFORT || cfg.esforco;

  const upstream = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      instructions: masterPrompt(body.vars),
      input: stepPrompt(body.step, body.vars, body.plano, body.textoAnterior, body.roteiro, body.videos),
      max_output_tokens: cfg.maxTokens,
      reasoning: { effort: esforco },
      store: false,
      stream: true,
    }),
  });

  if (!upstream.ok || !upstream.body) {
    const detalhe = await upstream.text().catch(() => "");
    let msg = detalhe;
    try {
      msg = JSON.parse(detalhe)?.error?.message || detalhe;
    } catch {
      /* mantém o texto */
    }
    return new Response(`A OpenAI recusou a chamada (${upstream.status}): ${msg}`, { status: 502 });
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = "";
      const emitir = (t: string) => controller.enqueue(encoder.encode(t));
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

          let corte: number;
          while ((corte = buffer.indexOf("\n\n")) >= 0) {
            const evento = buffer.slice(0, corte);
            buffer = buffer.slice(corte + 2);
            const linha = evento.split("\n").find((l) => l.startsWith("data:"));
            if (!linha) continue;
            const json = linha.slice(5).trim();
            if (!json || json === "[DONE]") continue;

            let data: {
              type?: string;
              delta?: string;
              message?: string;
              error?: { message?: string };
              response?: { error?: { message?: string }; incomplete_details?: { reason?: string } };
            };
            try {
              data = JSON.parse(json);
            } catch {
              continue;
            }

            if (data.type === "response.output_text.delta" && data.delta) {
              emitir(data.delta);
            } else if (data.type === "response.incomplete") {
              if (data.response?.incomplete_details?.reason === "max_output_tokens") {
                emitir("\n\n[[ERRO]] O texto passou do limite desta etapa. Tente gerar de novo.");
              }
            } else if (data.type === "response.failed" || data.type === "error") {
              const m = data.response?.error?.message || data.error?.message || data.message || "falha na OpenAI";
              emitir(`\n\n[[ERRO]] ${m}`);
            }
          }
        }
      } catch (err) {
        emitir(`\n\n[[ERRO]] ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
