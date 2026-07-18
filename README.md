# Foto Mágica · Evento 📸✨

Experiência de photobooth com IA para eventos, rodando 100% no navegador em modo quiosque
(tela cheia, sem rolagem — pensada para totem/tablet):

1. O convidado toca em **Começar** e a câmera preenche a tela toda;
2. Toca em qualquer lugar → contagem de 3s → retrato (sempre cortado em 3:4);
3. Escolhe um cenário temático e a IA (`google/gemini-3.1-flash-lite-image` via
   [OpenRouter](https://openrouter.ai)) gera **uma** versão mantendo o rosto
   ("Gerar de novo" varia o enquadramento a cada tentativa);
4. A foto final sai em 3:4 (1080×1440) com a **moldura do evento** aplicada, e o
   convidado recebe por e-mail (ou compartilha/baixa).

## Moldura do evento (overlay)

Coloque um PNG **transparente de 1080×1440 (3:4)** em [public/overlay.png](public/overlay.png):
ele é composto sobre toda foto gerada (tela, download, compartilhamento e e-mail).
O arquivo atual é um placeholder — troque pela arte do evento. Sem o arquivo, o app
funciona normalmente, apenas sem moldura.

Funciona de celular a TV (navegação por setas/D-pad suportada). UI construída com o
[Astryx](https://github.com/facebook/astryx), o design system open-source da Meta.

## Rodando localmente

```bash
npm install
cp .env.example .env.local   # preencha as credenciais
npm run dev
```

## Credenciais (internas, sem interface)

Não há tela de configuração: as credenciais entram no build via variáveis `VITE_*`
(veja [.env.example](.env.example)).

- **Local** — arquivo `.env.local` (ignorado pelo git).
- **Produção (GitHub Pages)** — em *Settings → Secrets and variables → Actions*, crie os
  **secrets** `VITE_OPENROUTER_API_KEY`, `VITE_EMAILJS_SERVICE_ID`,
  `VITE_EMAILJS_TEMPLATE_ID`, `VITE_EMAILJS_PUBLIC_KEY`, `VITE_IMGBB_API_KEY` e
  (opcional) as **variables** `VITE_EVENT_NAME` e `VITE_IMAGE_MODEL`.
  O workflow injeta tudo no build.

⚠️ Como é um app estático (sem backend), os valores ficam embutidos no JavaScript publicado.
Use uma chave da OpenRouter dedicada com **limite de crédito baixo** e revogue depois do evento.

### E-mail (EmailJS + ImgBB)

O envio funciona sem anexo (recurso pago do EmailJS): a foto é hospedada no
[ImgBB](https://api.imgbb.com) (grátis, expira sozinha em 30 dias) e o e-mail exibe a
imagem inline com um link/botão de download.

1. Crie uma chave gratuita em [api.imgbb.com](https://api.imgbb.com) → `VITE_IMGBB_API_KEY`.
2. Crie uma conta em [emailjs.com](https://www.emailjs.com), conecte um serviço de e-mail e
   crie um template com destinatário `{{to_email}}` e as variáveis `{{event_name}}` e
   `{{photo_url}}` no corpo.

Se as variáveis do EmailJS ou do ImgBB não estiverem no build, o app esconde o campo de
e-mail e oferece apenas Compartilhar/Baixar.

Os cenários temáticos ficam em [src/config.js](src/config.js) (`SCENARIOS`) — os prompts são em
inglês (os modelos seguem melhor); edite para o contexto do seu evento antes de publicar.

## Deploy (GitHub Pages)

O push na branch `main` dispara o workflow em
[.github/workflows/deploy.yml](.github/workflows/deploy.yml), que builda com Vite e publica no
GitHub Pages automaticamente.

## Limitações do MVP

- A câmera exige HTTPS (o GitHub Pages já fornece) e permissão do usuário.
- Sem backend: chave da API exposta no cliente (mitigue com limite de crédito) e anexo de
  e-mail dependente do EmailJS. Para produção, mova a chamada da OpenRouter e o envio de
  e-mail para uma função serverless (Cloudflare Workers/Vercel).
