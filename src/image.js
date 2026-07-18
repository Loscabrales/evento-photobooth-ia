// Utilitários de imagem do fluxo 3:4.
// Tudo no app trabalha em retrato 3:4 (1080×1440) para encaixar no sistema
// de overlay: a moldura do evento (public/overlay.png, PNG transparente
// 1080×1440) é composta sobre a foto gerada — o que o convidado vê, baixa,
// compartilha e recebe por e-mail já sai com a moldura aplicada.

export const OUTPUT_WIDTH = 1080;
export const OUTPUT_HEIGHT = 1440;
const ASPECT = OUTPUT_WIDTH / OUTPUT_HEIGHT; // 3:4

const CAPTURE_WIDTH = 768;
const CAPTURE_HEIGHT = 1024;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível carregar a imagem.'));
    img.src = src;
  });
}

// Moldura opcional: resolve null se o arquivo não existir (overlay desligado).
export function loadOverlay(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// Captura um frame do vídeo já cortado ao centro em 3:4 e espelhado (selfie).
export function captureFrame(video) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (vw / vh > ASPECT) {
    sw = Math.round(vh * ASPECT);
    sx = Math.round((vw - sw) / 2);
  } else {
    sh = Math.round(vw / ASPECT);
    sy = Math.round((vh - sh) / 2);
  }

  const canvas = document.createElement('canvas');
  canvas.width = CAPTURE_WIDTH;
  canvas.height = CAPTURE_HEIGHT;
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

// Normaliza a imagem gerada para exatamente 3:4 (corte "cover" centralizado)
// e aplica a moldura por cima. Garante o formato mesmo se o modelo devolver
// outra proporção.
export async function composeFinalImage(generatedUrl, overlayImg) {
  const img = await loadImage(generatedUrl);
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_WIDTH;
  canvas.height = OUTPUT_HEIGHT;
  const ctx = canvas.getContext('2d');

  const scale = Math.max(OUTPUT_WIDTH / img.naturalWidth, OUTPUT_HEIGHT / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, (OUTPUT_WIDTH - dw) / 2, (OUTPUT_HEIGHT - dh) / 2, dw, dh);

  if (overlayImg) {
    ctx.drawImage(overlayImg, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  }
  return canvas.toDataURL('image/jpeg', 0.9);
}
