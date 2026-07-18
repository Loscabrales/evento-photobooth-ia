// Credenciais internas do app: entram no build via variáveis de ambiente VITE_*.
// - Desenvolvimento local: crie um arquivo .env.local (nunca versionado — veja .env.example).
// - Produção (GitHub Pages): cadastre as mesmas variáveis como Secrets do repositório;
//   o workflow de deploy injeta os valores no build.
const env = import.meta.env;

export const CONFIG = {
  eventName: env.VITE_EVENT_NAME || 'Nosso Evento',
  apiKey: env.VITE_OPENROUTER_API_KEY || '',
  model: env.VITE_IMAGE_MODEL || 'google/gemini-3.1-flash-lite-image',
  emailjs: {
    serviceId: env.VITE_EMAILJS_SERVICE_ID || '',
    templateId: env.VITE_EMAILJS_TEMPLATE_ID || '',
    publicKey: env.VITE_EMAILJS_PUBLIC_KEY || '',
  },
  // Hospedagem da foto para o link do e-mail (https://api.imgbb.com)
  imgbbKey: env.VITE_IMGBB_API_KEY || '',
};

// Prompts em inglês: os modelos de imagem seguem instruções em inglês com mais fidelidade.
// kind: 'scene' = pessoa fotorrealista transportada para um novo cenário;
// kind: 'style' = a foto inteira é re-renderizada em outro estilo artístico.
export const SCENARIOS = [
  {
    id: 'neon',
    icon: '🎉',
    name: 'Balada Neon',
    kind: 'scene',
    prompt:
      'at a vibrant night party, surrounded by colorful neon lights, confetti falling and an out-of-focus dancing crowd behind them, professional event photography',
  },
  {
    id: 'astronauta',
    icon: '🚀',
    name: 'Astronauta',
    kind: 'scene',
    prompt:
      'wearing a detailed astronaut spacesuit with the helmet visor open so the face stays clearly visible, floating in outer space with planet Earth glowing in the background',
  },
  {
    id: 'heroi',
    icon: '🦸',
    name: 'Super-herói',
    kind: 'scene',
    prompt:
      'dressed as a superhero with a tailored suit and flowing cape, in an epic pose on a skyscraper rooftop at sunset, cinematic movie-poster lighting',
  },
  {
    id: 'praia',
    icon: '🏖️',
    name: 'Praia Tropical',
    kind: 'scene',
    prompt:
      'on a paradise tropical beach at golden-hour sunset, with palm trees, soft white sand and turquoise sea in the background',
  },
  {
    id: 'pixel',
    icon: '👾',
    name: 'Pixelado',
    kind: 'style',
    prompt:
      'Transform to pixel art: retro 8-bit or 16-bit video game style, clear pixel grid visible, reduced resolution with blocky appearance, simplified color palette, nostalgic arcade game aesthetic, maintain subject’s key features while pixelating.',
  },
  {
    id: 'pixar',
    icon: '🎬',
    name: 'Estilo Pixar',
    kind: 'style',
    prompt:
      'A highly stylized 3D caricature of this Character, with expressive facial features, and playful exaggeration. Rendered in a smooth, polished style with clean materials and soft ambient lighting. Bold color background to emphasize the character’s charm and presence.',
  },
];
