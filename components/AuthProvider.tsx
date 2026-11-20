"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { CONFIG_PADRAO, lerConfig, salvarConfig, type Config } from "@/lib/data";

interface Ctx {
  session: Session;
  config: Config;
  configErro: string;
  atualizarConfig: (c: Partial<Config>) => void;
  token: () => Promise<string>;
  sair: () => Promise<void>;
}

const AuthCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("useApp fora do AuthProvider");
  return c;
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [pronto, setPronto] = useState(false);
  const [recuperando, setRecuperando] = useState(false);
  const [config, setConfig] = useState<Config>(CONFIG_PADRAO);
  const [configErro, setConfigErro] = useState("");
  const pendente = useRef<Partial<Config>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setPronto(true);
    });
    const { data } = sb.auth.onAuthStateChange((evento, s) => {
      setSession(s);
      if (evento === "PASSWORD_RECOVERY") setRecuperando(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    lerConfig()
      .then((c) => {
        setConfig({ ...c, tp_velocidade: Number(c.tp_velocidade), tp_fonte: Number(c.tp_fonte) });
        setConfigErro("");
      })
      .catch((e: Error) => setConfigErro(e.message));
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const atualizarConfig = useCallback((c: Partial<Config>) => {
    setConfig((atual) => ({ ...atual, ...c }));
    pendente.current = { ...pendente.current, ...c };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const enviar = pendente.current;
      pendente.current = {};
      salvarConfig(enviar).catch((e: Error) => setConfigErro(e.message));
    }, 600);
  }, []);

  const token = useCallback(async () => {
    const { data } = await supabase().auth.getSession();
    if (!data.session) throw new Error("Sessão expirada. Entre novamente.");
    return data.session.access_token;
  }, []);

  const sair = useCallback(async () => {
    await supabase().auth.signOut();
  }, []);

  if (!pronto) return <div className="carregando">Carregando…</div>;
  if (recuperando && session) return <NovaSenha onPronto={() => setRecuperando(false)} />;
  if (!session) return <Login />;

  return (
    <AuthCtx.Provider value={{ session, config, configErro, atualizarConfig, token, sair }}>
      {children}
    </AuthCtx.Provider>
  );
}

/* ------------------------------------------------------------------ */

function Login() {
  const [modo, setModo] = useState<"entrar" | "criar" | "esqueci">("entrar");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro("");
    setMsg("");
    setEnviando(true);
    const sb = supabase();
    try {
      if (modo === "entrar") {
        const { error } = await sb.auth.signInWithPassword({ email, password: senha });
        if (error) throw error;
      } else if (modo === "criar") {
        const { data, error } = await sb.auth.signUp({
          email,
          password: senha,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) setMsg("Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.");
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        });
        if (error) throw error;
        setMsg("Enviamos um link para redefinir a senha. Confira seu e-mail.");
      }
    } catch (err) {
      const m = (err as Error).message || "";
      if (/invalid login/i.test(m)) setErro("E-mail ou senha incorretos.");
      else if (/signups not allowed/i.test(m)) setErro("O cadastro está fechado. Peça acesso ao administrador.");
      else if (/email not confirmed/i.test(m)) setErro("Confirme seu e-mail pelo link que enviamos antes de entrar.");
      else setErro(m || "Não foi possível continuar.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="login">
      <form className="card login-card" onSubmit={enviar}>
        <p className="vivo"><span className="ponto" /> Oração da Manhã</p>
        <h1>{modo === "entrar" ? "Entrar" : modo === "criar" ? "Criar conta" : "Redefinir senha"}</h1>
        <label className="campo">
          <span>E-mail</span>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {modo !== "esqueci" && (
          <label className="campo">
            <span>Senha</span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={modo === "entrar" ? "current-password" : "new-password"}
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
          </label>
        )}
        <button className="btn btn-escuro largo" disabled={enviando}>
          {enviando ? "Aguarde…" : modo === "entrar" ? "Entrar" : modo === "criar" ? "Criar conta" : "Enviar link"}
        </button>
        {erro && <p className="erro" role="alert">{erro}</p>}
        {msg && <p className="ok-msg">{msg}</p>}
        <div className="login-links">
          {modo !== "entrar" && <button type="button" className="link" onClick={() => setModo("entrar")}>Já tenho conta</button>}
          {modo === "entrar" && <button type="button" className="link" onClick={() => setModo("esqueci")}>Esqueci a senha</button>}
          {modo === "entrar" && <button type="button" className="link" onClick={() => setModo("criar")}>Criar conta</button>}
        </div>
      </form>
    </div>
  );
}

function NovaSenha({ onPronto }: { onPronto: () => void }) {
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase().auth.updateUser({ password: senha });
    if (error) setErro(error.message);
    else onPronto();
  };
  return (
    <div className="login">
      <form className="card login-card" onSubmit={salvar}>
        <h1>Nova senha</h1>
        <label className="campo">
          <span>Digite a nova senha</span>
          <input type="password" required minLength={6} autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <button className="btn btn-escuro largo">Salvar senha</button>
        {erro && <p className="erro">{erro}</p>}
      </form>
    </div>
  );
}
