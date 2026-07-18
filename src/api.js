const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const EMAILJS_URL = 'https://api.emailjs.com/api/v1.0/email/send-form';

const VARIANT_HINTS = [
  'Framing: medium shot from the waist up, everyone looking straight at the camera with natural smiles.',
  'Framing: wider full-body shot, spontaneous and fun poses that belong to the scene.',
  'Framing: cinematic close-up with shallow depth of field and dramatic but flattering light, keeping everyone in frame.',
];

// Base de TUDO: consistência máxima com a imagem do usuário. Este bloco abre
// todos os prompts (cenário e estilo) e enumera traço a traço o que não pode
// mudar — repetição e especificidade são o que os modelos de imagem respeitam.
// Cobre fotos com UMA ou VÁRIAS pessoas: todas entram no resultado, cada uma
// com a própria identidade, sem misturar traços entre elas.
const IDENTITY_BLOCK = [
  'TOP PRIORITY — IDENTITY CONSISTENCY: EVERY person visible in the reference photo MUST',
  'appear in the result, and each one MUST be unmistakably the same person as in the reference.',
  'Count the people first: the result must contain exactly the same number of people —',
  'no one added, removed, duplicated or merged. If there are two or more people, keep their',
  'positions relative to each other and NEVER mix or swap features between them.',
  "Treat the reference photo as the single source of truth for each person's appearance.",
  'For EACH person, preserve exactly: face shape and proportions; eyes (shape, color, spacing);',
  'eyebrows; nose; mouth, smile and teeth; skin tone; hairstyle, hair color and hairline;',
  'facial hair; glasses and accessories; visible marks such as freckles, moles or scars;',
  'apparent age; gender expression; and body type. Never beautify, slim, rejuvenate,',
  'change ethnicity or swap identity. Someone who knows these people must recognize',
  'each of them instantly.',
].join(' ');

const OUTPUT_BLOCK =
  'OUTPUT: exactly one high-resolution image in PORTRAIT orientation with a 3:4 aspect ratio (vertical). No text, watermark, borders or split frames.';

// Prompt em inglês: modelos de imagem seguem instruções em inglês com mais fidelidade.
// kind 'scene': pessoa fotorrealista transportada para novo cenário (identidade + integração).
// kind 'style': re-renderiza a foto em outro estilo artístico, traduzindo cada traço
// de identidade para o estilo — estilizado, mas inconfundivelmente a mesma pessoa.
function buildPrompt(scenario, variantIndex) {
  if (scenario.kind === 'style') {
    return [
      'Restyle this photo into a different artistic style.',
      IDENTITY_BLOCK,
      `STYLE: ${scenario.prompt}`,
      'Translate every identity feature listed above faithfully into the target style, for every person',
      'in the photo: stylized rendering, but each character must clearly read as the corresponding',
      'person from the reference photo.',
      'Keep the poses, expressions and framing close to the reference photo.',
      OUTPUT_BLOCK,
    ].join(' ');
  }
  return [
    'Edit this photo: take the person (or people) from the reference image and place them into a completely new scene.',
    IDENTITY_BLOCK,
    `NEW SCENE: place them ${scenario.prompt}.`,
    'If there are multiple people, they all share the same scene together, each with their own',
    'version of the outfit or costume the scene calls for.',
    VARIANT_HINTS[variantIndex % VARIANT_HINTS.length],
    'INTEGRATION: the result must look like one single real photograph, never a collage or cut-out.',
    "Re-light every person to match the scene's light direction, color temperature and intensity;",
    'add realistic contact shadows and subtle reflected light on skin and clothes;',
    'match perspective, lens characteristics, film grain and white balance between subjects and background;',
    'blend hair and body edges naturally into the environment.',
    'Change the original clothing and background as needed so everything belongs to the new scene,',
    'but keep every face untouched and photorealistic.',
    OUTPUT_BLOCK,
  ].join(' ');
}

export async function generateImage({apiKey, model, photoDataUrl, scenario, variantIndex}) {
  const res = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      modalities: ['image', 'text'],
      messages: [
        {
          role: 'user',
          content: [
            {type: 'text', text: buildPrompt(scenario, variantIndex)},
            {type: 'image_url', image_url: {url: photoDataUrl}},
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    let message = `Erro ${res.status} na OpenRouter`;
    try {
      const body = await res.json();
      if (body?.error?.message) message = body.error.message;
    } catch {
      /* mantém a mensagem padrão */
    }
    throw new Error(message);
  }

  const data = await res.json();
  const url = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!url) throw new Error('O modelo não retornou uma imagem. Tente novamente.');
  return url;
}

export function isEmailConfigured(emailjs, imgbbKey) {
  return Boolean(emailjs.serviceId && emailjs.templateId && emailjs.publicKey && imgbbKey);
}

const IMGBB_URL = 'https://api.imgbb.com/1/upload';
const IMGBB_EXPIRATION_SECONDS = 60 * 60 * 24 * 30; // apagada sozinha em 30 dias

// Hospeda a foto no ImgBB e devolve a URL pública direta (i.ibb.co/…).
// Necessário porque o app é estático: sem servidor próprio, o e-mail só
// consegue exibir/baixar a foto a partir de um link hospedado.
export async function uploadPhoto({imgbbKey, imageDataUrl}) {
  const form = new FormData();
  form.append('key', imgbbKey);
  form.append('image', imageDataUrl.split(',')[1]); // base64 sem o prefixo data:
  form.append('name', 'foto-do-evento');
  form.append('expiration', String(IMGBB_EXPIRATION_SECONDS));

  const res = await fetch(IMGBB_URL, {method: 'POST', body: form});
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.data?.url) {
    throw new Error(data?.error?.message || `Erro ${res.status} ao hospedar a foto`);
  }
  return data.data.url;
}

// Envia via EmailJS (https://www.emailjs.com). O template usa {{to_email}}
// como destinatário e recebe {{event_name}} e {{photo_url}} (foto hospedada
// no ImgBB — exibida inline no corpo e oferecida como link de download).
export async function sendPhotoByEmail({emailjs, toEmail, eventName, photoUrl}) {
  const form = new FormData();
  form.append('service_id', emailjs.serviceId);
  form.append('template_id', emailjs.templateId);
  form.append('user_id', emailjs.publicKey);
  form.append('to_email', toEmail);
  form.append('event_name', eventName);
  form.append('photo_url', photoUrl);

  const res = await fetch(EMAILJS_URL, {method: 'POST', body: form});
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Erro ${res.status} ao enviar o e-mail`);
  }
}

export async function dataUrlToFile(dataUrl, fileName) {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], fileName, {type: blob.type || 'image/png'});
}
