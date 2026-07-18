# Foto Mágica · Evento 📸✨

Experiência de photobooth com IA para eventos, rodando 100% no navegador:

1. O convidado tira uma selfie (ou envia uma foto);
2. Escolhe um cenário temático;
3. A IA (`google/gemini-3.1-flash-lite-image` via [OpenRouter](https://openrouter.ai)) gera até 3 versões da foto mantendo o rosto;
4. O convidado escolhe a favorita e recebe por e-mail (ou compartilha/baixa).

Funciona de celular a TV (navegação por setas/D-pad suportada). UI construída com o
[Astryx](https://github.com/facebook/astryx), o design system open-source da Meta.

## Rodando localmente

```bash
npm install
npm run dev
```

## Configuração (no app publicado)

Toque na engrenagem (⚙) no canto superior direito:

- **Chave da OpenRouter** — formato `sk-or-v1-…`.
  ⚠️ Como é um MVP estático (sem backend), a chave fica salva no `localStorage` do
  aparelho e é visível para quem inspecionar o navegador. Use uma chave dedicada
  com **limite de crédito baixo** e revogue depois do evento. Nunca commite a chave no repositório.
- **Modelo de imagem** — padrão `google/gemini-3.1-flash-lite-image`.
- **EmailJS (opcional, para envio por e-mail)** — crie uma conta em [emailjs.com](https://www.emailjs.com),
  conecte um serviço de e-mail e crie um template com:
  - destinatário: `{{to_email}}`;
  - variável `{{event_name}}` (opcional, para o assunto/corpo);
  - um anexo do tipo **Form File Attachment** com o nome de parâmetro `foto`
    (atenção: anexos exigem plano pago do EmailJS; sem isso, use os botões
    Compartilhar/Baixar, que funcionam sem configuração).
  Depois preencha Service ID, Template ID e Public Key nas configurações.

Os cenários temáticos ficam em [src/config.js](src/config.js) (`SCENARIOS`) — edite os prompts
para o contexto do seu evento antes de publicar.

## Deploy (GitHub Pages)

O push na branch `main` dispara o workflow em
[.github/workflows/deploy.yml](.github/workflows/deploy.yml), que builda com Vite e publica no
GitHub Pages automaticamente.

## Limitações do MVP

- A câmera exige HTTPS (o GitHub Pages já fornece) e permissão do usuário; TVs sem câmera
  usam o envio de arquivo.
- Sem backend: chave da API exposta no cliente (mitigue com limite de crédito) e anexo de
  e-mail dependente do EmailJS. Para produção, mova a chamada da OpenRouter e o envio de
  e-mail para uma função serverless (Cloudflare Workers/Vercel).
