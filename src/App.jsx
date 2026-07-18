import {useCallback, useEffect, useRef, useState} from 'react';
import {VStack, HStack} from '@astryxdesign/core/Stack';
import {Button} from '@astryxdesign/core/Button';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {SelectableCard} from '@astryxdesign/core/SelectableCard';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Banner} from '@astryxdesign/core/Banner';
import {MediaTheme} from '@astryxdesign/core/theme';

import {CONFIG, SCENARIOS} from './config.js';
import {
  generateImage,
  isEmailConfigured,
  sendPhotoByEmail,
  uploadPhoto,
  dataUrlToFile,
} from './api.js';
import {useSpatialNav} from './useSpatialNav.js';

const MAX_PHOTO_SIZE = 1024;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resizeToDataUrl(source, width, height, mirror) {
  const scale = Math.min(1, MAX_PHOTO_SIZE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function App() {
  const [step, setStep] = useState('start');
  const [photo, setPhoto] = useState(null);
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const [results, setResults] = useState([]);
  const [chosenIndex, setChosenIndex] = useState(0);
  const [genError, setGenError] = useState('');
  const [genProgress, setGenProgress] = useState(0);

  const [cameraError, setCameraError] = useState('');
  const [cameraRetry, setCameraRetry] = useState(0);
  const [countdown, setCountdown] = useState(null);

  const [email, setEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState(null);
  const [isSending, setIsSending] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const countdownIdRef = useRef(0);
  const trackRef = useRef(null);

  useSpatialNav();

  // Câmera ligada apenas na etapa de captura
  useEffect(() => {
    if (step !== 'capture' || photo) return undefined;
    let cancelled = false;
    setCameraError('');
    navigator.mediaDevices
      ?.getUserMedia({video: {facingMode: 'user', width: {ideal: 1280}, height: {ideal: 960}}})
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError(
            'Não foi possível acessar a câmera. Verifique a permissão do navegador e tente de novo.',
          );
        }
      });
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Este aparelho não tem câmera disponível no navegador.');
    }
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [step, photo, cameraRetry]);

  // Foco no primeiro botão a cada troca de etapa (navegação por controle de TV).
  // Na captura o foco fica livre: Enter/OK do controle dispara o timer, como o toque.
  useEffect(() => {
    if (step === 'capture' && !photo) {
      document.activeElement?.blur?.();
      return;
    }
    const el = document.querySelector('main button, main input');
    el?.focus();
  }, [step, photo]);

  const restart = useCallback(() => {
    countdownIdRef.current += 1; // cancela qualquer contagem em andamento
    setPhoto(null);
    setResults([]);
    setChosenIndex(0);
    setGenError('');
    setEmail('');
    setEmailStatus(null);
    setIsSending(false);
    setCountdown(null);
    setStep('start');
  }, []);

  // Tela de agradecimento volta ao início sozinha (modo quiosque)
  useEffect(() => {
    if (step !== 'sent') return undefined;
    const timer = setTimeout(restart, 12000);
    return () => clearTimeout(timer);
  }, [step, restart]);

  function startCountdown() {
    const id = ++countdownIdRef.current;
    setCountdown(3);
    const tick = (n) => {
      if (countdownIdRef.current !== id) return; // cancelada (Voltar/novo toque)
      if (n === 0) {
        snapPhoto();
        setCountdown(null);
        return;
      }
      setTimeout(() => {
        if (countdownIdRef.current !== id) return;
        setCountdown(n - 1);
        tick(n - 1);
      }, 1000);
    };
    tick(3);
  }

  function snapPhoto() {
    const video = videoRef.current;
    if (!video) return;
    const capture = () => {
      navigator.vibrate?.(60);
      setPhoto(resizeToDataUrl(video, video.videoWidth, video.videoHeight, true));
    };
    if (video.videoWidth) {
      capture();
      return;
    }
    // Câmera ainda aquecendo: captura no primeiro frame disponível (até 4s)
    const onReady = () => {
      video.removeEventListener('loadeddata', onReady);
      if (video.videoWidth) capture();
    };
    video.addEventListener('loadeddata', onReady);
    setTimeout(() => video.removeEventListener('loadeddata', onReady), 4000);
  }

  // Toque em qualquer lugar da tela (ou Enter/OK do controle) dispara o timer de 3s
  useEffect(() => {
    if (step !== 'capture' || photo || countdown !== null || cameraError) {
      return undefined;
    }
    function trigger(event) {
      if (event.target.closest?.('button, input, label, a')) return;
      startCountdown();
    }
    function onKeyDown(event) {
      if (event.key === 'Enter') trigger(event);
    }
    window.addEventListener('pointerdown', trigger);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', trigger);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [step, photo, countdown, cameraError]);

  async function generateAll() {
    if (!CONFIG.apiKey) {
      setGenError(
        'A chave da API não foi configurada neste build. Defina VITE_OPENROUTER_API_KEY e publique novamente.',
      );
      setStep('generating');
      return;
    }
    const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
    setStep('generating');
    setGenError('');
    setResults([]);
    setGenProgress(0);

    const total = Math.max(1, Math.min(3, CONFIG.variations));
    const tasks = Array.from({length: total}, (_, i) =>
      generateImage({
        apiKey: CONFIG.apiKey,
        model: CONFIG.model,
        photoDataUrl: photo,
        scenarioPrompt: scenario.prompt,
        variantIndex: i,
      }).finally(() => setGenProgress((p) => p + 1)),
    );

    const settled = await Promise.allSettled(tasks);
    const images = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (images.length === 0) {
      const firstError = settled.find((r) => r.status === 'rejected');
      setGenError(firstError?.reason?.message || 'A geração falhou. Tente novamente.');
      return;
    }
    setResults(images);
    setChosenIndex(0);
    setStep('results');
  }

  // Slider de favoritas: swipe atualiza o índice; setas/bolinhas rolam até o slide
  function onTrackScroll() {
    const el = trackRef.current;
    if (!el || el.clientWidth === 0) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    setChosenIndex(Math.max(0, Math.min(results.length - 1, i)));
  }

  function goToSlide(i) {
    const el = trackRef.current;
    if (!el) return;
    const target = Math.max(0, Math.min(results.length - 1, i));
    const left = target * el.clientWidth;
    if ('scrollBehavior' in document.documentElement.style) {
      el.scrollTo({left, behavior: 'smooth'});
    } else {
      el.scrollLeft = left; // navegadores antigos (TVs) sem scroll suave
    }
    setChosenIndex(target);
  }

  async function handleSendEmail() {
    if (!EMAIL_REGEX.test(email)) {
      setEmailStatus({type: 'error', message: 'Digite um e-mail válido.'});
      return;
    }
    setIsSending(true);
    try {
      const photoUrl = await uploadPhoto({
        imgbbKey: CONFIG.imgbbKey,
        imageDataUrl: results[chosenIndex],
      });
      await sendPhotoByEmail({
        emailjs: CONFIG.emailjs,
        toEmail: email,
        eventName: CONFIG.eventName,
        photoUrl,
      });
      setStep('sent');
    } catch (err) {
      setEmailStatus({type: 'error', message: `Falha no envio: ${err.message}`});
    } finally {
      setIsSending(false);
    }
  }

  async function handleShare() {
    try {
      const file = await dataUrlToFile(results[chosenIndex], 'foto-do-evento.png');
      if (navigator.canShare?.({files: [file]})) {
        await navigator.share({files: [file], title: CONFIG.eventName});
      } else {
        handleDownload();
      }
    } catch {
      /* usuário cancelou o compartilhamento */
    }
  }

  function handleDownload() {
    const link = document.createElement('a');
    link.href = results[chosenIndex];
    link.download = 'foto-do-evento.png';
    link.click();
  }

  const emailReady = isEmailConfigured(CONFIG.emailjs, CONFIG.imgbbKey);

  return (
    <main className="pb-app">
      {step === 'start' && (
        <section className="pb-screen">
          <VStack gap={6} hAlign="center" maxWidth={640}>
            <Text type="label" color="secondary">
              {CONFIG.eventName}
            </Text>
            <Heading level={1} type="display-2" justify="center" textWrap="balance">
              Sua foto mágica ✨
            </Heading>
            <Text type="large" color="secondary" justify="center" as="p" textWrap="balance">
              Tire uma selfie e a inteligência artificial coloca você no cenário do evento. Depois é
              só escolher a favorita e receber por e-mail.
            </Text>
            <Button label="Começar" variant="primary" size="lg" onClick={() => setStep('capture')} />
          </VStack>
        </section>
      )}

      {step === 'capture' && !photo && cameraError && (
        <section className="pb-screen">
          <VStack gap={4} hAlign="center" maxWidth={560}>
            <Banner status="warning" title="Câmera indisponível" description={cameraError} />
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button
                label="Tentar novamente"
                variant="primary"
                onClick={() => setCameraRetry((n) => n + 1)}
              />
              <Button label="Voltar" variant="ghost" onClick={restart} />
            </HStack>
          </VStack>
        </section>
      )}

      {step === 'capture' && !photo && !cameraError && (
        <>
          <video ref={videoRef} className="pb-stage pb-video" autoPlay playsInline muted />
          <MediaTheme mode="dark">
            <VStack
              className="pb-stage-overlay pb-scrim-min"
              vAlign="center"
              hAlign="center"
              paddingInline={6}
            >
              {countdown !== null ? (
                <VStack key={countdown} className="pb-countdown" hAlign="center">
                  <Heading level={2} type="display-1" justify="center">
                    {countdown === 0 ? '📸' : countdown}
                  </Heading>
                </VStack>
              ) : (
                <VStack className="pb-tap-hint" gap={2} hAlign="center">
                  <Heading level={2} type="display-2" justify="center" aria-hidden>
                    👆
                  </Heading>
                  <Text type="large" weight="semibold" justify="center" textWrap="balance">
                    Toque na tela para tirar seu retrato
                  </Text>
                </VStack>
              )}
            </VStack>
            {countdown === null && (
              <HStack className="pb-corner">
                <Button label="Voltar" variant="ghost" size="sm" onClick={restart} />
              </HStack>
            )}
          </MediaTheme>
        </>
      )}

      {step === 'capture' && photo && (
        <>
          <img className="pb-stage pb-flash" src={photo} alt="Sua foto capturada" />
          <MediaTheme mode="dark">
            <VStack
              className="pb-stage-overlay pb-scrim-bottom"
              vAlign="end"
              hAlign="center"
              gap={4}
              paddingInline={6}
              paddingBlock={8}
            >
              <Heading level={1} justify="center">
                Gostou da foto?
              </Heading>
              <HStack gap={3} wrap="wrap" hAlign="center">
                <Button
                  label="Usar esta foto"
                  variant="primary"
                  size="lg"
                  onClick={() => setStep('scenario')}
                />
                <Button
                  label="Tirar outra"
                  variant="secondary"
                  size="lg"
                  onClick={() => setPhoto(null)}
                />
              </HStack>
            </VStack>
          </MediaTheme>
        </>
      )}

      {step === 'scenario' && (
        <>
          <img className="pb-stage pb-stage-blur" src={photo} alt="" aria-hidden />
          <MediaTheme mode="dark">
            <VStack
              className="pb-stage-overlay"
              vAlign="center"
              hAlign="center"
              gap={5}
              paddingInline={5}
            >
              <Heading level={1} justify="center">
                Escolha seu cenário
              </Heading>
              <HStack gap={3} wrap="wrap" hAlign="center" maxWidth={760}>
                {SCENARIOS.map((s) => (
                  <SelectableCard
                    key={s.id}
                    label={s.name}
                    isSelected={scenarioId === s.id}
                    onChange={() => setScenarioId(s.id)}
                    width="min(200px, 42vw)"
                  >
                    <Text type="large" justify="center">
                      {s.name}
                    </Text>
                  </SelectableCard>
                ))}
              </HStack>
              <HStack gap={3} wrap="wrap" hAlign="center">
                <Button label="Gerar minha foto ✨" variant="primary" size="lg" onClick={generateAll} />
                <Button label="Voltar" variant="ghost" size="sm" onClick={() => setStep('capture')} />
              </HStack>
            </VStack>
          </MediaTheme>
        </>
      )}

      {step === 'generating' && genError && (
        <section className="pb-screen">
          <VStack gap={4} hAlign="center" maxWidth={560}>
            <Banner status="error" title="Ops, algo deu errado" description={genError} />
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button label="Tentar novamente" variant="primary" size="lg" onClick={generateAll} />
              <Button label="Recomeçar" variant="ghost" onClick={restart} />
            </HStack>
          </VStack>
        </section>
      )}

      {step === 'generating' && !genError && (
        <>
          <img className="pb-stage pb-stage-blur" src={photo} alt="" aria-hidden />
          <MediaTheme mode="dark">
            <VStack className="pb-stage-overlay" vAlign="center" hAlign="center" gap={4}>
              <Spinner size="lg" label="Criando sua foto mágica…" />
              <Text color="secondary">
                {genProgress} de {Math.max(1, Math.min(3, CONFIG.variations))} imagens prontas
              </Text>
            </VStack>
          </MediaTheme>
        </>
      )}

      {step === 'results' && (
        <section className="pb-results">
          <VStack paddingBlock={3} paddingInline={4} hAlign="center">
            <Heading level={1} justify="center">
              Escolha sua favorita
            </Heading>
          </VStack>

          <section className="pb-carousel-wrap">
            <ul
              className="pb-carousel"
              ref={trackRef}
              onScroll={onTrackScroll}
              aria-label="Fotos geradas"
            >
              {results.map((src, i) => (
                <li key={i} className="pb-slide">
                  <img src={src} alt={`Opção ${i + 1} de ${results.length}`} draggable={false} />
                </li>
              ))}
            </ul>
            {results.length > 1 && (
              <>
                <span className="pb-arrow pb-arrow-left">
                  <Button
                    label="Anterior"
                    variant="secondary"
                    isDisabled={chosenIndex === 0}
                    onClick={() => goToSlide(chosenIndex - 1)}
                  >
                    ‹
                  </Button>
                </span>
                <span className="pb-arrow pb-arrow-right">
                  <Button
                    label="Próxima"
                    variant="secondary"
                    isDisabled={chosenIndex === results.length - 1}
                    onClick={() => goToSlide(chosenIndex + 1)}
                  >
                    ›
                  </Button>
                </span>
              </>
            )}
          </section>

          <VStack gap={3} hAlign="center" paddingInline={4} paddingBlock={4}>
            {results.length > 1 && (
              <HStack gap={2} hAlign="center" aria-label="Escolher opção">
                {results.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`pb-dot${chosenIndex === i ? ' pb-dot-active' : ''}`}
                    aria-label={`Opção ${i + 1}`}
                    aria-pressed={chosenIndex === i}
                    onClick={() => goToSlide(i)}
                  />
                ))}
              </HStack>
            )}
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button
                label="Usar esta foto"
                variant="primary"
                size="lg"
                onClick={() => setStep('send')}
              />
              <Button label="Gerar de novo" variant="ghost" size="sm" onClick={generateAll} />
              <Button label="Recomeçar" variant="ghost" size="sm" onClick={restart} />
            </HStack>
          </VStack>
        </section>
      )}

      {step === 'send' && (
        <section className="pb-send">
          <section className="pb-send-photo">
            <img src={results[chosenIndex]} alt="Sua foto escolhida" draggable={false} />
          </section>
          <VStack gap={3} hAlign="center" paddingInline={5} paddingBlock={4}>
            <Heading level={2} justify="center">
              Ficou incrível! 🎉
            </Heading>
            {emailReady ? (
              <VStack gap={3} width="100%" maxWidth={480}>
                <TextInput
                  type="email"
                  label="Seu e-mail"
                  placeholder="voce@exemplo.com"
                  value={email}
                  onChange={(value) => {
                    setEmail(value);
                    setEmailStatus(null);
                  }}
                  status={emailStatus ?? undefined}
                  size="lg"
                />
                <Button
                  label={isSending ? 'Enviando…' : 'Receber por e-mail'}
                  variant="primary"
                  size="lg"
                  isDisabled={isSending}
                  clickAction={handleSendEmail}
                />
              </VStack>
            ) : (
              <Text type="supporting" justify="center">
                Use os botões abaixo para guardar sua foto.
              </Text>
            )}
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button label="Compartilhar" variant="secondary" onClick={handleShare} />
              <Button label="Baixar" variant="secondary" onClick={handleDownload} />
              <Button label="Voltar" variant="ghost" size="sm" onClick={() => setStep('results')} />
              <Button label="Recomeçar" variant="ghost" size="sm" onClick={restart} />
            </HStack>
          </VStack>
        </section>
      )}

      {step === 'sent' && (
        <section className="pb-screen">
          <VStack gap={5} hAlign="center" maxWidth={640}>
            <Heading level={1} type="display-2" justify="center">
              Foto enviada! 💌
            </Heading>
            <Text type="large" color="secondary" justify="center" as="p">
              Confira sua caixa de entrada (e o spam, só por garantia). Obrigado por participar!
            </Text>
            <Button label="Nova foto" variant="primary" size="lg" onClick={restart} />
          </VStack>
        </section>
      )}
    </main>
  );
}
