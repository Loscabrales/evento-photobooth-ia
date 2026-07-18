// Credenciais internas do app: entram no build via variáveis de ambiente VITE_*.
// - Desenvolvimento local: crie um arquivo .env.local (nunca versionado — veja .env.example).
// - Produção (GitHub Pages): cadastre as mesmas variáveis como Secrets do repositório;
//   o workflow de deploy injeta os valores no build.
const env = import.meta.env;

export const CONFIG = {
  eventName: env.VITE_EVENT_NAME || 'Nosso Evento',
  apiKey: env.VITE_OPENROUTER_API_KEY || '',
  model: env.VITE_IMAGE_MODEL || 'google/gemini-3.1-flash-lite-image',
  variations: 3,
  emailjs: {
    serviceId: env.VITE_EMAILJS_SERVICE_ID || '',
    templateId: env.VITE_EMAILJS_TEMPLATE_ID || '',
    publicKey: env.VITE_EMAILJS_PUBLIC_KEY || '',
  },
  // Hospedagem da foto para o link do e-mail (https://api.imgbb.com)
  imgbbKey: env.VITE_IMGBB_API_KEY || '',
};

// Prompts em inglês: os modelos de imagem seguem instruções em inglês com mais fidelidade.
export const SCENARIOS = [
  {
    id: 'neon',
    name: '🎉 Balada Neon',
    prompt:
      'at a vibrant night party, surrounded by colorful neon lights, confetti falling and an out-of-focus dancing crowd behind them, professional event photography',
  },
  {
    id: 'astronauta',
    name: '🚀 Astronauta',
    prompt:
      'wearing a detailed astronaut spacesuit with the helmet visor open so the face stays clearly visible, floating in outer space with planet Earth glowing in the background',
  },
  {
    id: 'heroi',
    name: '🦸 Super-herói',
    prompt:
      'dressed as a superhero with a tailored suit and flowing cape, in an epic pose on a skyscraper rooftop at sunset, cinematic movie-poster lighting',
  },
  {
    id: 'praia',
    name: '🏖️ Praia Tropical',
    prompt:
      'on a paradise tropical beach at golden-hour sunset, with palm trees, soft white sand and turquoise sea in the background',
  },
];
