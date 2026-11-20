export type StepId =
  | "plano"
  | "abertura"
  | "mensagemA"
  | "mensagemB"
  | "oracao"
  | "apelo"
  | "revisor"
  | "publicacao";

export interface Variante {
  aberturaTipo: "versiculo" | "historia";
  testemunhoPosicao: "antes_do_cta" | "depois_do_cta";
  autoridadeEspiritual: boolean;
  urgencia: boolean;
}

export interface Vars {
  nome: string;
  programa: string;
  horario: string;
  data: string;
  tema: string;
  dor: string;
  passagem: string;
  testemunho: string;
  variante: Variante;
  passagensRecentes: string;
}

export interface StepRequest {
  step: StepId;
  vars: Vars;
  plano?: string;
  textoAnterior?: string;
  roteiro?: string;
  videos?: { n: number; titulo: string; tema: string }[];
}
