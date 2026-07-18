import {useCallback, useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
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
import {captureFrame, composeFinalImage, loadOverlay} from './image.js';
import {useSpatialNav} from './useSpatialNav.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function App() {
  const [step, setStep] = useState('start');
  const [photo, setPhoto] = useState(null);
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const [finalImage, setFinalImage] = useState(null);
  const [genError, setGenError] = useState('');

  const [cameraError, setCameraError] = useState('');
  const [cameraRetry, setCameraRetry] = useState(0);
  const [countdown, setCountdown] = useState(null);

  const [email, setEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const countdownIdRef = useRef(0);
  const attemptRef = useRef(0); // varia o enquadramento a cada "Gerar de novo"
  const overlayRef = useRef(null);

  useSpatialNav();

  // Moldura do evento (public/overlay.png). Se o arquivo não existir, segue sem.
  useEffect(() => {
    loadOverlay(`${import.meta.env.BASE_URL}overlay.png`).then((img) => {
      overlayRef.current = img;
    });
  }, []);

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
    attemptRef.current = 0;
    setScenarioId(SCENARIOS[0].id); // próximo convidado começa no padrão
    setPhoto(null);
    setFinalImage(null);
    setGenError('');
    setEmail('');
    setEmailStatus(null);
    setEmailOpen(false);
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
      setPhoto(captureFrame(video));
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

  async function generateOne() {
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
    setEmailStatus(null);

    try {
      const generatedUrl = await generateImage({
        apiKey: CONFIG.apiKey,
        model: CONFIG.model,
        photoDataUrl: photo,
        scenario,
        variantIndex: attemptRef.current++,
      });
      setFinalImage(await composeFinalImage(generatedUrl, overlayRef.current));
      setStep('final');
    } catch (err) {
      setGenError(err?.message || 'A geração falhou. Tente novamente.');
    }
  }

  // flushSync renderiza o campo ainda dentro do gesto de toque: o focus()
  // logo em seguida abre o teclado no tablet/celular.
  function openEmailDialog() {
    flushSync(() => {
      setEmailOpen(true);
      setEmailStatus(null);
    });
    document.querySelector('.pb-email-form input')?.focus();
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
        imageDataUrl: finalImage,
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
      const file = await dataUrlToFile(finalImage, 'foto-do-evento.jpg');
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
    link.href = finalImage;
    link.download = 'foto-do-evento.jpg';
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
              só receber a foto por e-mail.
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
                  <Heading className="pb-count-num" level={2} justify="center">
                    {countdown === 0 ? '📸' : countdown}
                  </Heading>
                </VStack>
              ) : (
                <VStack className="pb-tap-hint" gap={2} hAlign="center">
                  <Heading className="pb-tap-icon" level={2} justify="center" aria-hidden>
                    👆
                  </Heading>
                  <Text
                    className="pb-hint-text"
                    weight="semibold"
                    justify="center"
                    textWrap="balance"
                  >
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
              <Heading className="pb-title" level={1} justify="center">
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
              <Heading className="pb-title" level={1} justify="center">
                Escolha o estilo da sua foto
              </Heading>
              <HStack gap={3} wrap="wrap" hAlign="center" maxWidth={760}>
                {SCENARIOS.map((s) => (
                  <SelectableCard
                    key={s.id}
                    label={`${s.icon} ${s.name}`}
                    isSelected={scenarioId === s.id}
                    onChange={() => setScenarioId(s.id)}
                    width="min(200px, 42vw)"
                  >
                    <VStack gap={1} hAlign="center" paddingBlock={1}>
                      <Text className="pb-scenario-icon" justify="center" aria-hidden>
                        {s.icon}
                      </Text>
                      <Text weight="semibold" justify="center">
                        {s.name}
                      </Text>
                    </VStack>
                  </SelectableCard>
                ))}
              </HStack>
              <HStack gap={3} wrap="wrap" hAlign="center">
                <Button
                  label="Gerar minha foto ✨"
                  variant="primary"
                  size="lg"
                  onClick={generateOne}
                />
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
              <Button label="Tentar novamente" variant="primary" size="lg" onClick={generateOne} />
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
              <Text color="secondary">Isso leva só alguns segundos</Text>
            </VStack>
          </MediaTheme>
        </>
      )}

      {step === 'final' && finalImage && (
        <>
          <img className="pb-stage pb-stage-blur" src={finalImage} alt="" aria-hidden />
          <img
            className="pb-stage-contain pb-final-reveal"
            src={finalImage}
            alt="Sua foto mágica final"
            draggable={false}
          />
          <MediaTheme mode="dark">
            {!emailOpen && (
              <>
                <VStack
                  className="pb-stage-overlay pb-scrim-bottom"
                  vAlign="end"
                  hAlign="center"
                  gap={4}
                  paddingInline={6}
                  paddingBlock={8}
                >
                  <Heading className="pb-title" level={1} justify="center">
                    Ficou incrível! 🎉
                  </Heading>
                  {emailReady ? (
                    <Button
                      label="Receber por e-mail"
                      variant="primary"
                      size="lg"
                      onClick={openEmailDialog}
                    />
                  ) : (
                    <HStack gap={3} wrap="wrap" hAlign="center">
                      <Button label="Compartilhar" variant="primary" size="lg" onClick={handleShare} />
                      <Button label="Baixar" variant="secondary" size="lg" onClick={handleDownload} />
                    </HStack>
                  )}
                </VStack>
                <HStack className="pb-corner" gap={2}>
                  <Button label="Gerar de novo" variant="ghost" size="sm" onClick={generateOne} />
                  <Button label="Recomeçar" variant="ghost" size="sm" onClick={restart} />
                </HStack>
              </>
            )}
            {emailOpen && (
              <VStack
                className="pb-stage-overlay pb-email-scrim"
                vAlign="center"
                hAlign="center"
                gap={4}
                paddingInline={6}
              >
                <Heading className="pb-title" level={2} justify="center">
                  Insira seu e-mail
                </Heading>
                <VStack className="pb-email-form" gap={3} width="100%" maxWidth={480}>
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
                    label={isSending ? 'Enviando…' : 'Receber imagem agora'}
                    variant="primary"
                    size="lg"
                    isDisabled={isSending}
                    clickAction={handleSendEmail}
                  />
                  <Button
                    label="Voltar"
                    variant="ghost"
                    size="sm"
                    isDisabled={isSending}
                    onClick={() => setEmailOpen(false)}
                  />
                </VStack>
              </VStack>
            )}
          </MediaTheme>
        </>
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
