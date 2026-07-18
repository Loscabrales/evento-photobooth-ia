const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const EMAILJS_URL = 'https://api.emailjs.com/api/v1.0/email/send-form';

const VARIANT_HINTS = [
  'Enquadramento: plano médio, pessoa olhando para a câmera.',
  'Enquadramento: corpo inteiro, pose espontânea e divertida.',
  'Enquadramento: close cinematográfico com iluminação dramática.',
];

function buildPrompt(scenarioPrompt, variantIndex) {
  return (
    'Edite esta foto. Mantenha o rosto da pessoa idêntico ao original — ' +
    'mesmos traços faciais, tom de pele e expressão natural. ' +
    `Coloque a pessoa ${scenarioPrompt}. ` +
    `${VARIANT_HINTS[variantIndex % VARIANT_HINTS.length]} ` +
    'Alta qualidade, sem texto nem marca d’água. Gere apenas a imagem final.'
  );
}

export async function generateImage({apiKey, model, photoDataUrl, scenarioPrompt, variantIndex}) {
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
            {type: 'text', text: buildPrompt(scenarioPrompt, variantIndex)},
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

export function isEmailConfigured(emailjs) {
  return Boolean(emailjs.serviceId && emailjs.templateId && emailjs.publicKey);
}

// Envia via EmailJS (https://www.emailjs.com). O template precisa ter um
// anexo do tipo "Form File Attachment" com o nome de parâmetro "foto"
// e usar {{to_email}} como destinatário.
export async function sendPhotoByEmail({emailjs, toEmail, eventName, imageDataUrl}) {
  const blob = await (await fetch(imageDataUrl)).blob();
  const form = new FormData();
  form.append('service_id', emailjs.serviceId);
  form.append('template_id', emailjs.templateId);
  form.append('user_id', emailjs.publicKey);
  form.append('to_email', toEmail);
  form.append('event_name', eventName);
  form.append('foto', new File([blob], 'foto-do-evento.png', {type: blob.type || 'image/png'}));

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
