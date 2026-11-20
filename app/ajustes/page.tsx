"use client";

import { useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import { CTA_DESCRICAO_PADRAO } from "@/lib/data";
import { chamarYoutube } from "@/lib/youtube";

export default function Ajustes() {
  const { config, atualizarConfig, session, token } = useApp();
  const [teste, setTeste] = useState("");
  const [testando, setTestando] = useState(false);

  const testarYoutube = async () => {
    setTestando(true);
    setTeste("");
    try {
      const r = await chamarYoutube(await token(), { acao: "canal", canal: config.youtube_canal, chave: config.youtube_api_key });
      setTeste(`Conectado ao canal ${r.canal}. ${r.videos.length} vídeos recentes encontrados.`);
    } catch (e) {
      setTeste(`Erro: ${(e as Error).message}`);
    } finally {
      setTestando(false);
    }
  };
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  const trocarSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErro("");
    const { error } = await supabase().auth.updateUser({ password: senha });
    if (error) setErro(error.message);
    else {
      setMsg("Senha alterada.");
      setSenha("");
    }
  };

  return (
    <>
      <div className="cabeca">
        <h1>Ajustes</h1>
        <p className="vivo"><span className="ponto" /> Salvo automaticamente</p>
      </div>

      <div className="grade-topo">
        <section className="card">
          <h2>Programa</h2>
          <p className="desc" style={{ marginBottom: 16 }}>Como o apresentador e o vídeo são citados no roteiro</p>
          <label className="campo">
            <span>Nome do apresentador</span>
            <input value={config.nome} onChange={(e) => atualizarConfig({ nome: e.target.value })} />
            <small>Aparece só pelo nome. Os roteiros nunca usam o título de pastor.</small>
          </label>
          <div className="linha">
            <label className="campo">
              <span>Programa</span>
              <input value={config.programa} onChange={(e) => atualizarConfig({ programa: e.target.value })} />
            </label>
            <label className="campo">
              <span>Horário</span>
              <input value={config.horario} onChange={(e) => atualizarConfig({ horario: e.target.value })} />
            </label>
          </div>
          <label className="campo">
            <span>Texto fixo do final (doação ou produto)</span>
            <textarea rows={7} value={config.cta_final} onChange={(e) => atualizarConfig({ cta_final: e.target.value })} placeholder="Colado no fim de todo roteiro, sem passar pela IA." />
          </label>
          <label className="campo">
            <span>Passagens a evitar (além das do histórico)</span>
            <textarea rows={3} value={config.evitar} onChange={(e) => atualizarConfig({ evitar: e.target.value })} placeholder="Uma por linha" />
          </label>
          <label className="switch">
            <input type="checkbox" checked={config.revisor} onChange={(e) => atualizarConfig({ revisor: e.target.checked })} />
            <span className="trilho" />
            Revisar o roteiro completo no final (mais lento, mais preciso)
          </label>
        </section>

        <div className="coluna">
          <form className="card" onSubmit={trocarSenha}>
            <h2>Conta</h2>
            <p className="desc" style={{ marginBottom: 16 }}>{session.user.email}</p>
            <label className="campo">
              <span>Nova senha</span>
              <input type="password" minLength={6} required autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            </label>
            <button className="btn">Trocar senha</button>
            {msg && <p className="ok-msg">{msg}</p>}
            {erro && <p className="erro">{erro}</p>}
          </form>

          <section className="card">
            <h2>Teleprompter</h2>
            <dl className="linhas" style={{ marginTop: 12, marginBottom: 0 }}>
              <div><dt>Tamanho do texto</dt><dd>{config.tp_fonte}px</dd></div>
              <div><dt>Velocidade</dt><dd>{config.tp_velocidade}</dd></div>
              <div><dt>Fundo</dt><dd>{config.tp_fundo === "preto" ? "Preto" : "Branco"}</dd></div>
              <div><dt>Espelhado</dt><dd>{config.tp_espelhar ? "Sim" : "Não"}</dd></div>
            </dl>
            <p className="nota">Ajuste direto na aba Teleprompter. As preferências ficam salvas na sua conta.</p>
          </section>
        </div>
      </div>

      <div className="grade-topo">
        <section className="card card-acento acento-vermelho">
          <h2>YouTube</h2>
          <p className="desc" style={{ marginBottom: 16 }}>Para vincular os vídeos publicados e acompanhar visualizações, curtidas e comentários</p>
          <label className="campo">
            <span>Chave da API do YouTube (YouTube Data API v3)</span>
            <input type="password" autoComplete="off" value={config.youtube_api_key} onChange={(e) => atualizarConfig({ youtube_api_key: e.target.value })} placeholder="AIza…" />
            <small>Crie em console.cloud.google.com → APIs e serviços → Credenciais → Criar chave de API, com a YouTube Data API v3 ativada. Se preferir, cadastre na Vercel como YOUTUBE_API_KEY e deixe este campo vazio.</small>
          </label>
          <label className="campo">
            <span>Canal (ID que começa com UC, ou o @ do canal)</span>
            <input value={config.youtube_canal} onChange={(e) => atualizarConfig({ youtube_canal: e.target.value })} placeholder="@seucanal" />
          </label>
          <button className="btn" onClick={testarYoutube} disabled={testando}>{testando ? "Testando…" : "Testar conexão"}</button>
          {teste && <p className={teste.startsWith("Erro") ? "erro" : "ok-msg"}>{teste}</p>}
        </section>

        <section className="card card-acento acento-roxo">
          <h2>Descrição do vídeo</h2>
          <p className="desc" style={{ marginBottom: 16 }}>Texto fixo que entra em toda descrição, depois do resumo do tema e antes dos vídeos indicados</p>
          <label className="campo">
            <span>Chamada para seguir o canal</span>
            <textarea rows={6} value={config.cta_descricao} onChange={(e) => atualizarConfig({ cta_descricao: e.target.value })} placeholder={CTA_DESCRICAO_PADRAO} />
            <small>Vazio usa o texto padrão. Você pode usar {"{programa}"}, {"{horario}"} e {"{nome}"}.</small>
          </label>
        </section>
      </div>
    </>
  );
}
