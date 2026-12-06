"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "./AuthProvider";

// O dia de trabalho é uma sequência real: escrever, gravar, publicar.
const PRODUCAO = [
  { href: "/", nome: "Escrever o roteiro", curto: "Roteiro" },
  { href: "/teleprompter", nome: "Gravar no teleprompter", curto: "Teleprompter" },
  { href: "/programacao", nome: "Programar e publicar", curto: "Programação" },
];
const ACERVO = [
  { href: "/testemunhos", nome: "Testemunhos", curto: "Testemunhos" },
  { href: "/ajustes", nome: "Ajustes", curto: "Ajustes" },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { session, config, configErro, sair } = useApp();
  const [hoje, setHoje] = useState<{ dia: string; resto: string } | null>(null);

  useEffect(() => {
    const d = new Date();
    setHoje({
      dia: String(d.getDate()),
      resto: `${d.toLocaleDateString("pt-BR", { weekday: "long" })}, ${d.toLocaleDateString("pt-BR", { month: "long" })}`,
    });
  }, []);

  const ativo = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="moldura">
      <aside className="lateral">
        <div className="folhinha" aria-label="Hoje">
          <span className="folhinha-dia">{hoje?.dia ?? ""}</span>
          <span className="folhinha-resto">{hoje?.resto ?? ""}</span>
        </div>
        <div className="programa">
          <strong>{config.programa}</strong>
          <span>{config.nome}, às {config.horario}</span>
        </div>

        <nav className="menu" aria-label="Seções">
          <p className="menu-grupo">Produção do dia</p>
          <ol>
            {PRODUCAO.map((a, i) => (
              <li key={a.href}>
                <Link href={a.href} className={ativo(a.href) ? "ativo" : ""} aria-current={ativo(a.href) ? "page" : undefined}>
                  <span className="passo">{i + 1}</span>
                  <span className="nome-longo">{a.nome}</span>
                  <span className="nome-curto">{a.curto}</span>
                </Link>
              </li>
            ))}
          </ol>
          <p className="menu-grupo">Acervo</p>
          <ul>
            {ACERVO.map((a) => (
              <li key={a.href}>
                <Link href={a.href} className={ativo(a.href) ? "ativo" : ""} aria-current={ativo(a.href) ? "page" : undefined}>
                  <span className="nome-longo">{a.nome}</span>
                  <span className="nome-curto">{a.curto}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="conta">
          <span title={session.user.email}>{session.user.email}</span>
          <button className="link" onClick={sair}>Sair</button>
        </div>
      </aside>

      <main className="area">
        {configErro && <p className="faixa-erro" role="alert">{configErro}</p>}
        {children}
      </main>
    </div>
  );
}
