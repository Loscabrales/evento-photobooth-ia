const STORAGE_KEY = 'photobooth-config-v1';

export const DEFAULT_CONFIG = {
  eventName: 'Nosso Evento',
  // Cole a chave nas Configurações (⚙) do app publicado. Nunca commitar chaves no repositório.
  apiKey: '',
  model: 'google/gemini-3.1-flash-lite-image',
  variations: 3,
  emailjs: {
    serviceId: '',
    templateId: '',
    publicKey: '',
  },
};

export const SCENARIOS = [
  {
    id: 'neon',
    name: '🎉 Balada Neon',
    prompt:
      'em uma festa noturna vibrante com luzes neon coloridas, confetes caindo e multidão desfocada ao fundo, estilo fotografia profissional de evento',
  },
  {
    id: 'astronauta',
    name: '🚀 Astronauta',
    prompt:
      'vestindo um traje espacial completo de astronauta, flutuando no espaço com a Terra brilhando ao fundo, fotorrealista',
  },
  {
    id: 'heroi',
    name: '🦸 Super-herói',
    prompt:
      'como um super-herói de uniforme e capa, em pose épica no topo de um prédio ao pôr do sol, estilo pôster de cinema',
  },
  {
    id: 'praia',
    name: '🏖️ Praia Tropical',
    prompt:
      'em uma praia tropical paradisíaca ao pôr do sol, com coqueiros, areia clara e mar azul-turquesa, fotorrealista',
  },
];

export function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {...DEFAULT_CONFIG};
    const stored = JSON.parse(raw);
    return {
      ...DEFAULT_CONFIG,
      ...stored,
      emailjs: {...DEFAULT_CONFIG.emailjs, ...(stored.emailjs || {})},
    };
  } catch {
    return {...DEFAULT_CONFIG};
  }
}

export function saveConfig(config) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}
