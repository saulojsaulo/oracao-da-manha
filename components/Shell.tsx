"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AuthProvider";

const ABAS = [
  { href: "/", nome: "Roteiro", cor: "teal" },
  { href: "/programacao", nome: "Programação", cor: "azul" },
  { href: "/teleprompter", nome: "Teleprompter", cor: "roxo" },
  { href: "/testemunhos", nome: "Testemunhos", cor: "ambar" },
  { href: "/ajustes", nome: "Ajustes", cor: "cinza" },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { session, config, configErro, sair } = useApp();

  return (
    <div className="app">
      <header className="barra-topo">
        <div className="marca">
          <span className="ponto" />
          <strong>{config.programa}</strong>
          <span className="marca-sub">{config.nome} · {config.horario}</span>
        </div>
        <nav className="pills" aria-label="Seções">
          {ABAS.map((a) => (
            <Link key={a.href} href={a.href} className={`pill nav-${a.cor} ${path === a.href ? "ativo" : ""}`}>
              <span className={`ponto ${a.cor}`} />
              {a.nome}
            </Link>
          ))}
        </nav>
        <div className="conta">
          <span>{session.user.email}</span>
          <button className="link" onClick={sair}>Sair</button>
        </div>
      </header>
      {configErro && <p className="faixa-erro" role="alert">{configErro}</p>}
      <main>{children}</main>
    </div>
  );
}
