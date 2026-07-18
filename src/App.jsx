import {useCallback, useEffect, useRef, useState} from 'react';
import {VStack, HStack, StackItem} from '@astryxdesign/core/Stack';
import {Button} from '@astryxdesign/core/Button';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {SelectableCard} from '@astryxdesign/core/SelectableCard';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Banner} from '@astryxdesign/core/Banner';
import {FileInput} from '@astryxdesign/core/FileInput';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {Overlay} from '@astryxdesign/core/Overlay';
import {MediaTheme} from '@astryxdesign/core/theme';

import {DEFAULT_CONFIG, SCENARIOS, loadConfig, saveConfig} from './config.js';
import {generateImage, isEmailConfigured, sendPhotoByEmail, dataUrlToFile} from './api.js';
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

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        resolve(resizeToDataUrl(img, img.naturalWidth, img.naturalHeight, false));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível ler a imagem.'));
    };
    img.src = url;
  });
}

export default function App() {
  const [config, setConfig] = useState(loadConfig);
  const [step, setStep] = useState('start');
  const [photo, setPhoto] = useState(null);
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const [results, setResults] = useState([]);
  const [chosenIndex, setChosenIndex] = useState(null);
  const [genError, setGenError] = useState('');
  const [genProgress, setGenProgress] = useState(0);

  const [cameraError, setCameraError] = useState('');
  const [countdown, setCountdown] = useState(null);
  const [uploadFile, setUploadFile] = useState(null);

  const [email, setEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftConfig, setDraftConfig] = useState(config);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const countdownIdRef = useRef(0);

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
            'Não foi possível acessar a câmera neste aparelho. Você ainda pode enviar uma foto abaixo.',
          );
        }
      });
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Este aparelho não tem câmera disponível no navegador. Você ainda pode enviar uma foto abaixo.',
      );
    }
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [step, photo]);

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
    setChosenIndex(null);
    setGenError('');
    setEmail('');
    setEmailStatus(null);
    setUploadFile(null);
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
    if (step !== 'capture' || photo || countdown !== null || cameraError || settingsOpen) {
      return undefined;
    }
    function trigger(event) {
      if (event.target.closest?.('button, input, label, a, dialog')) return;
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
  }, [step, photo, countdown, cameraError, settingsOpen]);

  async function handleUpload(file) {
    setUploadFile(file);
    if (!file) return;
    try {
      setPhoto(await fileToDataUrl(file));
    } catch {
      setCameraError('Não foi possível ler essa imagem. Tente outro arquivo.');
      setUploadFile(null);
    }
  }

  async function generateAll() {
    if (!config.apiKey) {
      setGenError('Nenhuma chave da OpenRouter configurada. Toque na engrenagem (⚙) e cole a chave.');
      setStep('generating');
      return;
    }
    const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
    setStep('generating');
    setGenError('');
    setResults([]);
    setGenProgress(0);

    const total = Math.max(1, Math.min(3, config.variations));
    const tasks = Array.from({length: total}, (_, i) =>
      generateImage({
        apiKey: config.apiKey,
        model: config.model,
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

  async function handleSendEmail() {
    if (!EMAIL_REGEX.test(email)) {
      setEmailStatus({type: 'error', message: 'Digite um e-mail válido.'});
      return;
    }
    try {
      await sendPhotoByEmail({
        emailjs: config.emailjs,
        toEmail: email,
        eventName: config.eventName,
        imageDataUrl: results[chosenIndex],
      });
      setStep('sent');
    } catch (err) {
      setEmailStatus({type: 'error', message: `Falha no envio: ${err.message}`});
    }
  }

  async function handleShare() {
    try {
      const file = await dataUrlToFile(results[chosenIndex], 'foto-do-evento.png');
      if (navigator.canShare?.({files: [file]})) {
        await navigator.share({files: [file], title: config.eventName});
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

  function openSettings() {
    setDraftConfig(config);
    setSettingsOpen(true);
  }

  function saveSettings() {
    setConfig(draftConfig);
    saveConfig(draftConfig);
    setSettingsOpen(false);
  }

  const emailReady = isEmailConfigured(config.emailjs);

  return (
    <VStack minHeight="100dvh" gap={0}>
      <HStack as="header" paddingInline={4} paddingBlock={2} justify="between" align="center">
        <Text type="label" color="secondary">
          {config.eventName}
        </Text>
        <Button label="Configurações" variant="ghost" size="sm" onClick={openSettings}>
          ⚙
        </Button>
      </HStack>

      <StackItem size="fill" as="main">
        <VStack height="100%" paddingInline={4} paddingBlock={4} gap={6} hAlign="center" vAlign="center">
          {step === 'start' && (
            <>
              <Heading level={1} type="display-2" justify="center" textWrap="balance">
                Sua foto mágica ✨
              </Heading>
              <Text type="large" color="secondary" justify="center" as="p" textWrap="balance">
                Tire uma selfie e a inteligência artificial coloca você no cenário do evento.
                Depois é só escolher a favorita e receber por e-mail.
              </Text>
              <Button label="Começar" variant="primary" size="lg" onClick={() => setStep('capture')} />
            </>
          )}

          {step === 'capture' && !photo && (
            <>
              <Heading level={1} justify="center">
                Prepare o sorriso!
              </Heading>
              {cameraError ? (
                <Banner status="warning" title="Câmera indisponível" description={cameraError} />
              ) : (
                <Overlay
                  className="pb-camera"
                  position={countdown !== null ? 'fill' : 'bottom'}
                  align="center"
                  scrim="dark"
                  content={
                    <MediaTheme mode="dark">
                      {countdown !== null ? (
                        <Heading level={2} type="display-1" justify="center">
                          {countdown === 0 ? '📸' : countdown}
                        </Heading>
                      ) : (
                        <Text type="large" weight="semibold" justify="center">
                          👆 Toque na tela para tirar a foto
                        </Text>
                      )}
                    </MediaTheme>
                  }
                >
                  <video ref={videoRef} className="pb-video" autoPlay playsInline muted />
                </Overlay>
              )}
              {countdown === null && (
                <VStack gap={3} hAlign="center" width="100%" maxWidth={480}>
                  <FileInput
                    label={cameraError ? 'Envie uma foto do aparelho' : 'Ou envie uma foto do aparelho'}
                    value={uploadFile}
                    onChange={handleUpload}
                    accept="image/*"
                  />
                  <Button label="Voltar" variant="ghost" size="sm" onClick={restart} />
                </VStack>
              )}
            </>
          )}

          {step === 'capture' && photo && (
            <>
              <Heading level={1} justify="center">
                Gostou da foto?
              </Heading>
              <img className="pb-photo" src={photo} alt="Sua foto capturada" />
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
                  onClick={() => {
                    setPhoto(null);
                    setUploadFile(null);
                  }}
                />
              </HStack>
            </>
          )}

          {step === 'scenario' && (
            <>
              <Heading level={1} justify="center">
                Escolha seu cenário
              </Heading>
              <HStack gap={3} wrap="wrap" hAlign="center" maxWidth={980}>
                {SCENARIOS.map((s) => (
                  <SelectableCard
                    key={s.id}
                    label={s.name}
                    isSelected={scenarioId === s.id}
                    onChange={() => setScenarioId(s.id)}
                    width="min(220px, 44vw)"
                  >
                    <VStack gap={1} hAlign="center">
                      <Text type="large" justify="center">
                        {s.name}
                      </Text>
                    </VStack>
                  </SelectableCard>
                ))}
              </HStack>
              <HStack gap={3} wrap="wrap" hAlign="center">
                <Button label="Gerar minha foto ✨" variant="primary" size="lg" onClick={generateAll} />
                <Button label="Voltar" variant="ghost" size="sm" onClick={() => setStep('capture')} />
              </HStack>
            </>
          )}

          {step === 'generating' && (
            <>
              {genError ? (
                <VStack gap={4} hAlign="center" maxWidth={560}>
                  <Banner status="error" title="Ops, algo deu errado" description={genError} />
                  <HStack gap={3} wrap="wrap" hAlign="center">
                    <Button label="Tentar novamente" variant="primary" size="lg" onClick={generateAll} />
                    <Button label="Recomeçar" variant="ghost" onClick={restart} />
                  </HStack>
                </VStack>
              ) : (
                <VStack gap={4} hAlign="center">
                  <Spinner size="lg" label="Criando sua foto mágica…" />
                  <Text color="secondary">
                    {genProgress} de {Math.max(1, Math.min(3, config.variations))} imagens prontas
                  </Text>
                </VStack>
              )}
            </>
          )}

          {step === 'results' && (
            <>
              <Heading level={1} justify="center">
                Escolha a sua favorita
              </Heading>
              <HStack gap={3} wrap="wrap" hAlign="center" maxWidth={1100}>
                {results.map((src, i) => (
                  <SelectableCard
                    key={i}
                    label={`Opção ${i + 1}`}
                    isSelected={chosenIndex === i}
                    onChange={() => setChosenIndex(i)}
                    width="min(280px, 86vw)"
                    padding={2}
                  >
                    <img className="pb-result-img" src={src} alt={`Opção ${i + 1}`} />
                  </SelectableCard>
                ))}
              </HStack>
              <HStack gap={3} wrap="wrap" hAlign="center">
                <Button
                  label="Continuar"
                  variant="primary"
                  size="lg"
                  isDisabled={chosenIndex === null}
                  onClick={() => setStep('send')}
                />
                <Button label="Gerar de novo" variant="secondary" onClick={generateAll} />
                <Button label="Recomeçar" variant="ghost" onClick={restart} />
              </HStack>
            </>
          )}

          {step === 'send' && chosenIndex !== null && (
            <>
              <Heading level={1} justify="center">
                Ficou incrível! 🎉
              </Heading>
              <img className="pb-chosen-img" src={results[chosenIndex]} alt="Sua foto escolhida" />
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
                  label="Enviar por e-mail"
                  variant="primary"
                  size="lg"
                  isDisabled={!emailReady}
                  clickAction={handleSendEmail}
                />
                {!emailReady && (
                  <Text type="supporting" justify="center">
                    Envio por e-mail ainda não configurado — use compartilhar ou baixar, ou
                    configure o EmailJS na engrenagem (⚙).
                  </Text>
                )}
                <HStack gap={3} wrap="wrap" hAlign="center">
                  <Button label="Compartilhar" variant="secondary" onClick={handleShare} />
                  <Button label="Baixar" variant="secondary" onClick={handleDownload} />
                  <Button label="Recomeçar" variant="ghost" onClick={restart} />
                </HStack>
              </VStack>
            </>
          )}

          {step === 'sent' && (
            <>
              <Heading level={1} type="display-2" justify="center">
                Foto enviada! 💌
              </Heading>
              <Text type="large" color="secondary" justify="center" as="p">
                Confira sua caixa de entrada (e o spam, só por garantia). Obrigado por participar!
              </Text>
              <Button label="Nova foto" variant="primary" size="lg" onClick={restart} />
            </>
          )}
        </VStack>
      </StackItem>

      <Dialog isOpen={settingsOpen} onOpenChange={setSettingsOpen} purpose="form" width={520}>
        <DialogHeader
          title="Configurações"
          subtitle="Salvas apenas neste aparelho (localStorage)."
          onOpenChange={setSettingsOpen}
        />
        <VStack gap={4} paddingBlock={3}>
          <FormLayout>
            <TextInput
              label="Nome do evento"
              value={draftConfig.eventName}
              onChange={(v) => setDraftConfig((c) => ({...c, eventName: v}))}
            />
            <TextInput
              type="password"
              label="Chave da OpenRouter"
              description="Formato sk-or-v1-… Use uma chave com limite de crédito baixo: ela fica exposta no navegador."
              value={draftConfig.apiKey}
              onChange={(v) => setDraftConfig((c) => ({...c, apiKey: v.trim()}))}
            />
            <TextInput
              label="Modelo de imagem"
              description={`Padrão: ${DEFAULT_CONFIG.model}`}
              value={draftConfig.model}
              onChange={(v) => setDraftConfig((c) => ({...c, model: v.trim()}))}
            />
            <TextInput
              label="EmailJS · Service ID"
              isOptional
              value={draftConfig.emailjs.serviceId}
              onChange={(v) =>
                setDraftConfig((c) => ({...c, emailjs: {...c.emailjs, serviceId: v.trim()}}))
              }
            />
            <TextInput
              label="EmailJS · Template ID"
              isOptional
              description="O template precisa do anexo de formulário chamado “foto” e do campo {{to_email}}."
              value={draftConfig.emailjs.templateId}
              onChange={(v) =>
                setDraftConfig((c) => ({...c, emailjs: {...c.emailjs, templateId: v.trim()}}))
              }
            />
            <TextInput
              label="EmailJS · Public Key"
              isOptional
              value={draftConfig.emailjs.publicKey}
              onChange={(v) =>
                setDraftConfig((c) => ({...c, emailjs: {...c.emailjs, publicKey: v.trim()}}))
              }
            />
          </FormLayout>
          <HStack gap={3} justify="end">
            <Button label="Cancelar" variant="ghost" onClick={() => setSettingsOpen(false)} />
            <Button label="Salvar" variant="primary" onClick={saveSettings} />
          </HStack>
        </VStack>
      </Dialog>
    </VStack>
  );
}
