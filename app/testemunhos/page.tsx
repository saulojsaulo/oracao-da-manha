"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { atualizarTestemunho, criarTestemunho, excluirTestemunho, listarTestemunhos, type Testemunho } from "@/lib/data";

export default function Testemunhos() {
  const { config } = useApp();
  const [lista, setLista] = useState<Testemunho[]>([]);
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    listarTestemunhos().then(setLista).catch((e: Error) => setErro(e.message));
  }, []);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim() || !texto.trim()) return;
    setSalvando(true);
    setErro("");
    try {
      if (editando) {
        await atualizarTestemunho(editando, { titulo: titulo.trim(), texto: texto.trim() });
        setLista((l) => l.map((t) => (t.id === editando ? { ...t, titulo: titulo.trim(), texto: texto.trim() } : t)));
      } else {
        const novo = await criarTestemunho(titulo.trim(), texto.trim());
        setLista((l) => [...l, novo]);
      }
      setTitulo("");
      setTexto("");
      setEditando(null);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  };

  const editar = (t: Testemunho) => {
    setEditando(t.id);
    setTitulo(t.titulo);
    setTexto(t.texto);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const excluir = async (t: Testemunho) => {
    if (!confirm(`Excluir "${t.titulo}"?`)) return;
    try {
      await excluirTestemunho(t.id);
      setLista((l) => l.filter((x) => x.id !== t.id));
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  return (
    <>
      <div className="cabeca">
        <h1>Testemunhos</h1>
        <p className="vivo"><span className="ponto" /> {lista.length} histórias cadastradas</p>
      </div>

      <div className="grade-topo">
        <form className="card" onSubmit={salvar}>
          <h2>{editando ? "Editar testemunho" : "Novo testemunho"}</h2>
          <p className="desc" style={{ marginBottom: 16 }}>
            Histórias verdadeiras de {config.nome}. A IA reescreve no tom do vídeo, mas não inventa fatos.
          </p>
          <label className="campo">
            <span>Título</span>
            <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Quando perdi o emprego em 2015" />
          </label>
          <label className="campo">
            <span>O que aconteceu</span>
            <textarea rows={6} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="A cena, o que sentiu, a luta e como Deus agiu." />
          </label>
          <div className="acoes">
            <button className="btn btn-escuro" disabled={salvando}>{editando ? "Salvar alterações" : "Adicionar testemunho"}</button>
            {editando && <button type="button" className="btn" onClick={() => { setEditando(null); setTitulo(""); setTexto(""); }}>Cancelar</button>}
          </div>
          {erro && <p className="erro">{erro}</p>}
        </form>

        <section className="card">
          <h2>Como usar</h2>
          <dl className="linhas" style={{ marginTop: 12 }}>
            <div><dt>Ideal no banco</dt><dd>20 a 40 histórias</dd></div>
            <div><dt>Por vídeo</dt><dd>1 testemunho</dd></div>
            <div><dt>Sorteio</dt><dd>o menos usado</dd></div>
          </dl>
          <p className="nota">Inclua conversão, lutas, respostas de oração e erros que você cometeu. Quanto mais concreta a cena, mais pessoal fica o vídeo.</p>
        </section>
      </div>

      <div className="lista-cards">
        {lista.map((t) => (
          <article className="card" key={t.id}>
            <div className="card-cabeca" style={{ marginBottom: 0 }}>
              <h2>{t.titulo}</h2>
              <span className={`badge ${t.usos ? "" : "neutro"}`}>{t.usos ? `usado ${t.usos}×` : "nunca usado"}</span>
            </div>
            <p>{t.texto}</p>
            <div className="acoes">
              <button className="link" onClick={() => editar(t)}>Editar</button>
              <button className="link perigo" onClick={() => excluir(t)}>Excluir</button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
