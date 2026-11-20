"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { listarRoteiros, type Roteiro } from "@/lib/data";

const FONTE_MIN = 28;
const FONTE_MAX = 120;
const VEL_MIN = 1;
const VEL_MAX = 15;

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mmss = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export default function Pagina() {
  return (
    <Suspense fallback={null}>
      <Teleprompter />
    </Suspense>
  );
}

function Teleprompter() {
  const { config, atualizarConfig } = useApp();
  const params = useSearchParams();
  const [roteiros, setRoteiros] = useState<Roteiro[]>([]);
  const [selecionado, setSelecionado] = useState<string>("");
  const [incluirCTA, setIncluirCTA] = useState(true);
  const [contagemAtiva, setContagemAtiva] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const fonte = config.tp_fonte;
  const velocidade = config.tp_velocidade;
  const fundo = config.tp_fundo;
  const espelhar = config.tp_espelhar;

  const [tocando, setTocando] = useState(false);
  const [contagem, setContagem] = useState(0);
  const [progresso, setProgresso] = useState(0);
  const [restante, setRestante] = useState(0);
  const [barraVisivel, setBarraVisivel] = useState(true);
  const [altura, setAltura] = useState(600);

  const palcoRef = useRef<HTMLDivElement>(null);
  const textoRef = useRef<HTMLDivElement>(null);
  const pos = useRef(0);
  const ultimo = useRef<number | null>(null);
  const raf = useRef<number | null>(null);
  const ocultar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tocandoRef = useRef(false);
  const velRef = useRef(velocidade);
  const fonteRef = useRef(fonte);
  velRef.current = velocidade;
  fonteRef.current = fonte;

  useEffect(() => {
    listarRoteiros(60)
      .then((rs) => {
        setRoteiros(rs);
        const id = params.get("id");
        setSelecionado(id && rs.some((r) => r.id === id) ? id : rs[0]?.id || "");
      })
      .catch((e: Error) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const roteiro = roteiros.find((r) => r.id === selecionado);
  const texto = roteiro ? [roteiro.roteiro, incluirCTA ? config.cta_final.trim() : ""].filter(Boolean).join("\n\n") : "";
  const paragrafos = texto.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  // Velocidade em px/s proporcional ao tamanho da letra: o ritmo de leitura
  // (linhas por segundo) fica parecido quando você muda a fonte.
  const pxPorSegundo = () => velRef.current * fonteRef.current * 0.12;

  const limites = () => {
    const palco = palcoRef.current;
    const conteudo = textoRef.current;
    if (!palco || !conteudo) return { max: 0 };
    return { max: Math.max(0, conteudo.scrollHeight - palco.clientHeight) };
  };

  const pintar = useCallback(() => {
    if (textoRef.current) textoRef.current.style.transform = `translate3d(0, ${-pos.current}px, 0)`;
    const { max } = limites();
    setProgresso(max ? pos.current / max : 0);
    setRestante(max ? (max - pos.current) / pxPorSegundo() : 0);
  }, []);

  const parar = useCallback(() => {
    tocandoRef.current = false;
    setTocando(false);
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    ultimo.current = null;
  }, []);

  const passo = useCallback(
    (t: number) => {
      if (!tocandoRef.current) return;
      if (ultimo.current !== null) {
        const dt = (t - ultimo.current) / 1000;
        const { max } = limites();
        pos.current = Math.min(max, pos.current + pxPorSegundo() * dt);
        pintar();
        if (pos.current >= max) return parar();
      }
      ultimo.current = t;
      raf.current = requestAnimationFrame(passo);
    },
    [parar, pintar]
  );

  const tocar = useCallback(() => {
    if (tocandoRef.current) return;
    tocandoRef.current = true;
    setTocando(true);
    ultimo.current = null;
    raf.current = requestAnimationFrame(passo);
  }, [passo]);

  const alternar = useCallback(() => {
    if (contagem) return;
    if (tocandoRef.current) return parar();
    if (contagemAtiva && pos.current < 2) {
      setContagem(3);
      return;
    }
    tocar();
  }, [contagem, contagemAtiva, parar, tocar]);

  // Contagem regressiva 3, 2, 1
  useEffect(() => {
    if (!contagem) return;
    const t = setTimeout(() => {
      if (contagem === 1) {
        setContagem(0);
        tocar();
      } else setContagem(contagem - 1);
    }, 1000);
    return () => clearTimeout(t);
  }, [contagem, tocar]);

  const reiniciar = useCallback(() => {
    parar();
    setContagem(0);
    pos.current = 0;
    pintar();
  }, [parar, pintar]);

  const telaCheia = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen();
    else palcoRef.current?.requestFullscreen?.();
  }, []);

  const mudarFonte = useCallback(
    (delta: number) => atualizarConfig({ tp_fonte: limitar(fonteRef.current + delta, FONTE_MIN, FONTE_MAX) }),
    [atualizarConfig]
  );
  const mudarVelocidade = useCallback(
    (delta: number) => atualizarConfig({ tp_velocidade: limitar(Math.round((velRef.current + delta) * 2) / 2, VEL_MIN, VEL_MAX) }),
    [atualizarConfig]
  );

  // Mede a altura do palco (muda em tela cheia) para alinhar o texto à linha de leitura
  useEffect(() => {
    const palco = palcoRef.current;
    if (!palco) return;
    const ro = new ResizeObserver(() => setAltura(palco.clientHeight));
    ro.observe(palco);
    return () => ro.disconnect();
  }, [roteiros.length]);
  useEffect(() => { requestAnimationFrame(pintar); }, [altura, pintar]);

  // Ao trocar de roteiro, volta ao começo
  useEffect(() => { reiniciar(); }, [selecionado, incluirCTA]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ao mudar a fonte, mantém a posição relativa
  useEffect(() => { requestAnimationFrame(pintar); }, [fonte, pintar]);
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);

  // Barra de controle some durante a leitura
  const mostrarBarra = useCallback(() => {
    setBarraVisivel(true);
    if (ocultar.current) clearTimeout(ocultar.current);
    ocultar.current = setTimeout(() => { if (tocandoRef.current) setBarraVisivel(false); }, 2500);
  }, []);
  useEffect(() => { if (!tocando) setBarraVisivel(true); else mostrarBarra(); }, [tocando, mostrarBarra]);

  // Atalhos de teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName) && alvo.getAttribute("type") !== "range") return;
      const k = e.key;
      if (k === " ") { e.preventDefault(); alternar(); }
      else if (k === "ArrowUp") { e.preventDefault(); mudarVelocidade(0.5); }
      else if (k === "ArrowDown") { e.preventDefault(); mudarVelocidade(-0.5); }
      else if (k === "+" || k === "=") mudarFonte(4);
      else if (k === "-" || k === "_") mudarFonte(-4);
      else if (k === "r" || k === "R" || k === "Home") reiniciar();
      else if (k === "f" || k === "F") telaCheia();
      else if (k === "m" || k === "M") atualizarConfig({ tp_espelhar: !espelhar });
      else if (k === "b" || k === "B") atualizarConfig({ tp_fundo: fundo === "preto" ? "branco" : "preto" });
      else return;
      mostrarBarra();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [alternar, atualizarConfig, espelhar, fundo, mostrarBarra, mudarFonte, mudarVelocidade, reiniciar, telaCheia]);

  // Rolar com a roda do mouse ajusta a posição
  const onWheel = (e: React.WheelEvent) => {
    const { max } = limites();
    pos.current = limitar(pos.current + e.deltaY, 0, max);
    pintar();
    mostrarBarra();
  };

  return (
    <>
      <div className="cabeca">
        <h1>Teleprompter</h1>
        <p className="vivo">
          <span className={`ponto ${tocando ? "" : "cinza"}`} /> {tocando ? "Rolando" : contagem ? "Começando" : "Pausado"}
        </p>
      </div>

      <div className="filtros">
        <select
          value={selecionado}
          onChange={(e) => setSelecionado(e.target.value)}
          style={{ width: "auto", minWidth: 280, maxWidth: "100%", borderRadius: 999 }}
          aria-label="Roteiro"
        >
          {!roteiros.length && <option value="">Nenhum roteiro salvo</option>}
          {roteiros.map((r) => (
            <option key={r.id} value={r.id}>{r.data ? `${r.data} · ` : ""}{r.titulo || r.tema}</option>
          ))}
        </select>
        <div className="grupo" role="group" aria-label="Fundo">
          <button className={`pill ${fundo === "preto" ? "ativo" : ""}`} onClick={() => atualizarConfig({ tp_fundo: "preto" })}>Fundo preto</button>
          <button className={`pill ${fundo === "branco" ? "ativo" : ""}`} onClick={() => atualizarConfig({ tp_fundo: "branco" })}>Fundo branco</button>
        </div>
        <button className={`pill ${espelhar ? "ativo" : ""}`} onClick={() => atualizarConfig({ tp_espelhar: !espelhar })}>Espelhar</button>
        <button className={`pill ${contagemAtiva ? "ativo" : ""}`} onClick={() => setContagemAtiva(!contagemAtiva)}>Contagem 3, 2, 1</button>
        {!!config.cta_final.trim() && (
          <button className={`pill ${incluirCTA ? "ativo" : ""}`} onClick={() => setIncluirCTA(!incluirCTA)}>Incluir texto final</button>
        )}
      </div>

      <div className="tp-controles">
        <section className="card">
          <div className="tp-valor"><span className="rotulo">Tamanho do texto</span><strong>{fonte}px</strong></div>
          <input type="range" min={FONTE_MIN} max={FONTE_MAX} step={2} value={fonte} onChange={(e) => atualizarConfig({ tp_fonte: Number(e.target.value) })} aria-label="Tamanho do texto" />
        </section>
        <section className="card">
          <div className="tp-valor"><span className="rotulo">Velocidade</span><strong>{velocidade.toLocaleString("pt-BR")}</strong></div>
          <input type="range" min={VEL_MIN} max={VEL_MAX} step={0.5} value={velocidade} onChange={(e) => atualizarConfig({ tp_velocidade: Number(e.target.value) })} aria-label="Velocidade" />
        </section>
        <section className="card">
          <p className="rotulo">Tempo restante</p>
          <span className="numero-m">{roteiro ? mmss(restante) : "—"}</span>
        </section>
        <section className="card">
          <p className="rotulo">Lido</p>
          <span className="numero-m laranja">{roteiro ? `${Math.round(progresso * 100)}%` : "—"}</span>
        </section>
      </div>

      {erro && <p className="faixa-erro">{erro}</p>}

      {!carregando && !roteiros.length ? (
        <section className="card vazio-estado" style={{ maxWidth: "none" }}>
          <p>Ainda não há roteiros salvos.</p>
          <p className="nota">Gere um roteiro na aba <Link href="/">Roteiro</Link> e ele aparece aqui.</p>
        </section>
      ) : (
        <div
          ref={palcoRef}
          className={`palco ${fundo}`}
          onClick={alternar}
          onMouseMove={mostrarBarra}
          onWheel={onWheel}
          role="region"
          aria-label="Área de leitura do teleprompter"
        >
          <div ref={textoRef} className={`palco-texto ${espelhar ? "espelho" : ""}`}>
            <div className="miolo" style={{ fontSize: fonte, paddingTop: altura * 0.35 - fonte * 0.6, paddingBottom: altura * 0.65 }}>
              {paragrafos.map((p, i) => <p key={i}>{p}</p>)}
            </div>
          </div>
          <div className="sombra-topo" />
          <div className="sombra-base" />
          <div className="guia" />
          {contagem > 0 && <div className="contagem">{contagem}</div>}
          <div className="palco-progresso" style={{ width: `${progresso * 100}%` }} />

          <div className={`palco-barra ${barraVisivel ? "" : "oculta"}`} onClick={(e) => e.stopPropagation()}>
            <button className="play" onClick={alternar}>{tocando ? "Pausar" : contagem ? "…" : "Iniciar"}</button>
            <button onClick={reiniciar}>Voltar ao início</button>
            <button onClick={() => mudarVelocidade(-0.5)} aria-label="Mais devagar">Devagar</button>
            <button onClick={() => mudarVelocidade(0.5)} aria-label="Mais rápido">Rápido</button>
            <button onClick={() => mudarFonte(-4)} aria-label="Diminuir texto">A−</button>
            <button onClick={() => mudarFonte(4)} aria-label="Aumentar texto">A+</button>
            <button onClick={telaCheia}>Tela cheia</button>
            <span className="info">{mmss(restante)}</span>
          </div>
        </div>
      )}

      <p className="atalhos">
        Atalhos: <kbd>Espaço</kbd> iniciar/pausar · <kbd>↑</kbd> <kbd>↓</kbd> velocidade · <kbd>+</kbd> <kbd>−</kbd> tamanho ·{" "}
        <kbd>R</kbd> início · <kbd>F</kbd> tela cheia · <kbd>B</kbd> fundo · <kbd>M</kbd> espelhar. A roda do mouse ajusta a posição.
      </p>
    </>
  );
}
