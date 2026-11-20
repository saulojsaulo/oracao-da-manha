# Oração da Manhã · Roteiros e Teleprompter

Sistema de roteiros diários para a **Oração da Manhã** de **Saulo Santos** (04:00 da manhã), com login pelo Supabase, geração pelo **GPT-5.6 Luna** (OpenAI) e teleprompter para gravação.

As abas do sistema:

- **Roteiro**: gera o roteiro em 7 etapas (plano, abertura, mensagem I, mensagem II, oração, apelo, revisão), mede a qualidade e salva no histórico.
- **Teleprompter**: tamanho do texto e velocidade ajustáveis, fundo preto ou branco, espelhamento, contagem regressiva, tela cheia e atalhos de teclado.
- **Programação**: grade com todos os roteiros, filtro por status e busca, ordenação clicando no título das colunas. Clique numa linha para ver e editar título, descrição, palavras-chave, status (Roteiro gerado, Programado, Publicado), link do YouTube e o próprio roteiro.
- **Testemunhos**: banco de histórias reais usado pela IA.
- **Ajustes**: nome, programa, horário, texto fixo final, revisão e senha.

## 1. Preparar o Supabase (uma vez)

1. Abra o projeto em [supabase.com/dashboard](https://supabase.com/dashboard) (`jmufmyvyabtbbyaaajdc`).
2. Vá em **SQL Editor → New query**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**. Isso cria as tabelas `configuracoes`, `testemunhos` e `roteiros` com regras de segurança (cada usuário só vê os próprios dados).
3. Vá em **Authentication → URL Configuration**:
   - em **Site URL**, coloque o endereço do site na Vercel (ex.: `https://oracao-da-manha.vercel.app`);
   - em **Redirect URLs**, adicione o mesmo endereço. Isso faz os links de confirmação e de "esqueci a senha" voltarem para o site.
4. Crie seu usuário: pelo próprio site (**Criar conta**) ou em **Authentication → Users → Add user**.
5. Recomendado: depois de criar sua conta, desligue novos cadastros em **Authentication → Sign In / Providers → Allow new users to sign up**. Assim ninguém mais cria conta.

### Atualizando de uma versão anterior

Rode de novo o `supabase/schema.sql` inteiro no SQL Editor. Ele só acrescenta as colunas novas (status, descrição, palavras-chave, YouTube) e não apaga nada.

## 2. Publicar na Vercel

1. Envie esta pasta para um repositório no GitHub (pode ser privado).
2. Na [Vercel](https://vercel.com), clique em **Add New → Project** e importe o repositório.
3. Em **Environment Variables**, cadastre:

| Variável | Obrigatória | Valor |
| --- | --- | --- |
| `OPENAI_API_KEY` | Sim | Sua chave da OpenAI ([platform.openai.com/api-keys](https://platform.openai.com/api-keys)) |
| `OPENAI_MODEL` | Não | `gpt-5.6-luna` (padrão) |
| `ALLOWED_EMAILS` | Recomendada | Seu e-mail. Só os e-mails listados (separados por vírgula) podem gerar roteiros |
| `NEXT_PUBLIC_SUPABASE_URL` | Não | Já vem no código: `https://jmufmyvyabtbbyaaajdc.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Não | Já vem no código (é a chave pública, segura no navegador) |
| `YOUTUBE_API_KEY` | Não | Chave da YouTube Data API v3. Se preferir, cadastre em Ajustes no próprio site |
| `OPENAI_REASONING_EFFORT` | Não | Força um nível de raciocínio em todas as etapas (`low`, `medium`, `high`). Sem ela, o plano e a revisão usam `medium` e as demais, `low` |

4. Clique em **Deploy**. Ao abrir o site, entre com o e-mail e a senha do Supabase.

A chave da OpenAI fica só no servidor. Cada chamada de geração confere o login do Supabase e, se `ALLOWED_EMAILS` estiver preenchida, o e-mail. Ninguém sem acesso gasta seus créditos.

### Limite de tempo

Cada etapa é uma chamada separada, com no máximo 300 segundos (`maxDuration`). O GPT-5.6 Luna é rápido, então as etapas costumam levar segundos. Se a revisão estourar o tempo, ative o **Fluid Compute** em *Project → Settings → Functions* ou desligue a revisão em **Ajustes**. Se uma etapa falhar, **Continuar de onde parou** retoma sem perder o que já foi escrito.

## Publicação e YouTube

- Ao final de cada roteiro, a IA gera o **título** no padrão `Oração da Manhã - 20/11/2026 - Resumo em até 4 palavras`, a **descrição** (resumo do tema com até 100 palavras + chamada para seguir o canal + "Assista também" com até 2 vídeos já publicados) e as **palavras-chave** (até 500 caracteres, separadas por vírgula).
- Os links do "Assista também" vêm dos vídeos marcados como Publicados na Programação, nunca inventados pela IA.
- Em **Ajustes → YouTube**, cadastre a chave da API e o canal (`@seucanal` ou o ID `UC…`) e clique em **Testar conexão**. Para criar a chave: console.cloud.google.com → APIs e serviços → ative a YouTube Data API v3 → Credenciais → Criar chave de API.
- Na Programação, **Sincronizar canal** lê os últimos 50 vídeos do canal, vincula cada um ao roteiro de mesmo título (ou mesma data), marca como Publicado e traz views, curtidas e comentários. **Atualizar métricas** só renova os números.
- Vídeos privados ou agendados não aparecem pela API até ficarem públicos.

## Teleprompter

- **Tamanho do texto** de 28 a 120 px e **velocidade** de 1 a 15. A velocidade acompanha o tamanho da letra, então o ritmo de leitura fica parecido quando você aumenta a fonte.
- **Fundo preto** (texto branco) ou **fundo branco** (texto preto).
- **Espelhar** inverte o texto para uso com vidro de teleprompter.
- **Contagem 3, 2, 1** antes de começar do início.
- A linha de leitura fica marcada pelas setas verdes. Clique no texto para iniciar ou pausar; a roda do mouse ajusta a posição.
- **Atalhos:** Espaço (iniciar/pausar), ↑ ↓ (velocidade), + − (tamanho), R (voltar ao início), F (tela cheia), B (trocar fundo), M (espelhar).
- O texto fixo do final (Ajustes) pode entrar ou não no teleprompter.
- As preferências ficam salvas na sua conta.

## Onde ajustar o estilo dos roteiros

- `lib/prompts.ts`: persona, regras de linguagem, prompt de cada etapa, checklist do revisor e limites por etapa (`STEP_CONFIG`).
- `lib/metrics.ts`: metas das métricas de qualidade.
- `app/globals.css`: cores e layout.

## Rodar no seu computador (opcional)

```bash
npm install
cp .env.example .env.local   # preencha OPENAI_API_KEY
npm run dev                  # http://localhost:3000
```

## Cuidados

- Leia cada roteiro antes de gravar, principalmente as referências bíblicas (o plano marca as que precisam de conferência).
- Os prompts proíbem "revelações" sobre indivíduos, promessas de cura garantida, testemunhos inventados e a palavra "pastor".
- Os roteiros são escritos como fala do dia a dia ("a gente vai ter" em vez de "nós teremos"). A métrica "Marcas de texto escrito" conta o que ainda soa lido (nós, futuro formal, perdoa-nos, portanto…); a revisão reescreve essas frases.
