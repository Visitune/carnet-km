import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Flashlight,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react';
import { captureVideoFrame, compressImageFile, type CompressedImage } from '../lib/imageUtils';
import type { CapturedOdometerPhoto, OcrOdometerResponse } from '../types';
import { captureLocation, type GeoLocationSnapshot } from '../lib/geo';
import { readOdometerImage } from '../lib/geminiOcr';
import { getAccessToken } from '../lib/firebaseAuth';

const DASHBOARD_HINT_KEY = 'carnet_km_dashboard_hint_v1';

interface OdometerCaptureStepProps {
  phase: 'start' | 'end';
  minExpectedKm?: number;
  lastKnownKm?: number;
  onConfirmReading: (captured: CapturedOdometerPhoto) => void;
  submitLabel?: string;
}

export const OdometerCaptureStep: React.FC<OdometerCaptureStepProps> = ({
  phase,
  minExpectedKm,
  lastKnownKm,
  onConfirmReading,
  submitLabel,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string>('image/jpeg');
  const [kmInput, setKmInput] = useState<string>('');
  const [ocrResult, setOcrResult] = useState<OcrOdometerResponse | null>(null);
  const [location, setLocation] = useState<GeoLocationSnapshot | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showHintEditor, setShowHintEditor] = useState(false);
  const [dashboardHint, setDashboardHint] = useState<string>(() => {
    try {
      return localStorage.getItem(DASHBOARD_HINT_KEY) || '';
    } catch {
      return '';
    }
  });

  const stopCameraStream = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setIsLiveCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const saveDashboardHint = (val: string) => {
    setDashboardHint(val);
    try {
      if (val.trim()) {
        localStorage.setItem(DASHBOARD_HINT_KEY, val);
      } else {
        localStorage.removeItem(DASHBOARD_HINT_KEY);
      }
    } catch {
      // Ignore storage error
    }
  };

  const runOcr = async (prepared: CompressedImage) => {
    setErrorMessage(null);
    setIsReading(true);
    setOcrResult(null);
    setLocation(null);
    void captureLocation().then(setLocation);
    setPhotoDataUrl(prepared.dataUrl);
    setPhotoMimeType(prepared.mimeType);

    try {
      const accessToken = (await getAccessToken()) || '';
      const payload = await readOdometerImage({
        imageBase64: prepared.ocrBase64,
        mimeType: prepared.mimeType,
        lastKnownKm: minExpectedKm ?? lastKnownKm,
        expectedMinKm: minExpectedKm,
        dashboardHint: dashboardHint.trim() || undefined,
        accessToken,
      });

      setOcrResult(payload);
      if (payload.found && payload.kilometers > 0) {
        setKmInput(String(payload.kilometers));
      } else if (typeof minExpectedKm === 'number' && minExpectedKm > 0) {
        setKmInput(String(minExpectedKm));
      } else {
        setKmInput('');
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Impossible de lire le compteur sur cette photo.';
      setErrorMessage(message);
    } finally {
      setIsReading(false);
    }
  };

  const openLiveCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setIsLiveCameraOpen(true);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
        setTorchSupported(Boolean(caps.torch));
      }

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError(
        "Accès caméra directe indisponible ici : utilisez le bouton Appareil photo ci-dessous."
      );
      cameraInputRef.current?.click();
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleCaptureFromVideo = async () => {
    if (!videoRef.current) return;
    try {
      // Crop the centered horizontal odometer target window for ultra-fast OCR
      const prepared = await captureVideoFrame(videoRef.current, {
        x: 0.08,
        y: 0.34,
        w: 0.84,
        h: 0.32,
      });
      stopCameraStream();
      await runOcr(prepared);
    } catch (err: unknown) {
      stopCameraStream();
      setErrorMessage(err instanceof Error ? err.message : 'Erreur lors de la capture.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void compressImageFile(file).then(runOcr).catch((err: unknown) => {
        setErrorMessage(
          err instanceof Error ? err.message : "Impossible de traiter l'image sélectionnée."
        );
      });
    }
  };

  const handleReset = () => {
    stopCameraStream();
    setPhotoDataUrl(null);
    setKmInput('');
    setOcrResult(null);
    setLocation(null);
    setErrorMessage(null);
  };

  const adjustKm = (delta: number) => {
    const current = Number(kmInput.replace(/\s+/g, ''));
    const base = Number.isFinite(current) && current > 0 ? current : minExpectedKm || lastKnownKm || 0;
    const next = Math.max(0, Math.round(base + delta));
    setKmInput(String(next));
    setErrorMessage(null);
  };

  const handleValidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoDataUrl) return;
    const numeric = Number(kmInput.replace(/\s+/g, ''));
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setErrorMessage('Veuillez saisir un kilométrage valide.');
      return;
    }
    if (typeof minExpectedKm === 'number' && numeric < minExpectedKm) {
      setErrorMessage(
        `Le kilométrage d'arrivée (${numeric.toLocaleString('fr-FR')} km) doit être supérieur ou égal au départ (${minExpectedKm.toLocaleString('fr-FR')} km).`
      );
      return;
    }

    onConfirmReading({
      dataUrl: photoDataUrl,
      mimeType: photoMimeType,
      kilometers: Math.round(numeric),
      ocrRawText: ocrResult?.rawText,
      ocrConfidence: ocrResult?.confidence,
      ocrNote: ocrResult?.note,
      latitude: location?.latitude,
      longitude: location?.longitude,
      placeLabel: location?.placeLabel,
      capturedAt: new Date().toISOString(),
    });
  };

  const title =
    phase === 'start'
      ? 'Photo du compteur au départ'
      : "Photo du compteur à l'arrivée";

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {lastKnownKm && !minExpectedKm
              ? `Dernier total connu : ${lastKnownKm.toLocaleString('fr-FR')} km`
              : 'Cadrez uniquement les chiffres du totaliseur principal (ODO).'}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!photoDataUrl && !isLiveCameraOpen && (
            <button
              type="button"
              onClick={() => setShowHintEditor((v) => !v)}
              title="Préciser le style de votre compteur"
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${
                showHintEditor || dashboardHint
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          )}
          {photoDataUrl && !isReading && (
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reprendre
            </button>
          )}
        </div>
      </div>

      {showHintEditor && !photoDataUrl && !isLiveCameraOpen && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
          <label
            htmlFor={`hint-${phase}`}
            className="block text-xs font-semibold text-slate-700"
          >
            Mémo compteur (optionnel, gardé sur votre téléphone)
          </label>
          <input
            id={`hint-${phase}`}
            type="text"
            value={dashboardHint}
            onChange={(e) => saveDashboardHint(e.target.value)}
            placeholder="Ex : Chiffres blancs en bas à gauche, 6 chiffres sans décimale"
            className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      )}

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {isLiveCameraOpen ? (
        <div className="space-y-3">
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] w-full">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />
            {/* Target framing overlay for odometer digits */}
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
              <div className="w-[84%] h-[32%] rounded-xl border-2 border-blue-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.52)] flex items-end justify-center pb-1.5">
                <span className="text-[11px] font-semibold text-white bg-slate-950/75 px-2.5 py-0.5 rounded-md">
                  Alignez les chiffres du compteur ici
                </span>
              </div>
            </div>

            <div className="absolute top-2.5 right-2.5 flex items-center gap-2">
              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  aria-label={torchOn ? 'Éteindre le flash' : 'Allumer le flash'}
                  className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors ${
                    torchOn
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900/75 text-white hover:bg-slate-900'
                  }`}
                >
                  <Flashlight className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={stopCameraStream}
                aria-label="Fermer la caméra"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900/75 text-white hover:bg-slate-900 flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCaptureFromVideo()}
            className="w-full min-h-[56px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all"
          >
            <Camera className="w-5 h-5" />
            <span>Capturer le compteur</span>
          </button>
        </div>
      ) : !photoDataUrl ? (
        <div className="space-y-2.5">
          {cameraError && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
              {cameraError}
            </p>
          )}
          <button
            type="button"
            onClick={() => void openLiveCamera()}
            className="w-full min-h-[56px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all shadow-sm"
          >
            <Video className="w-5 h-5" />
            <span>Visée directe avec cadre compteur</span>
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[46px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-slate-500" />
              <span>Appareil photo</span>
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="min-h-[46px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <ImageIcon className="w-4 h-4 text-slate-500" />
              <span>Galerie</span>
            </button>
          </div>
          {phase === 'start' && typeof lastKnownKm === 'number' && lastKnownKm > 0 && (
            <button
              type="button"
              onClick={() =>
                onConfirmReading({
                  dataUrl: '',
                  mimeType: '',
                  kilometers: lastKnownKm,
                  capturedAt: new Date().toISOString(),
                })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>
                Reprendre sans photo à{' '}
                <span className="font-mono tabular-nums text-slate-900">
                  {lastKnownKm.toLocaleString('fr-FR')} km
                </span>
              </span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900 aspect-video max-h-52 w-full">
            <img
              src={photoDataUrl}
              alt="Photo du compteur kilométrique"
              className="w-full h-full object-cover"
            />
            {isReading && (
              <div className="absolute inset-0 bg-slate-950/65 flex flex-col items-center justify-center gap-2 text-white px-4 text-center">
                <Loader2 className="w-7 h-7 animate-spin text-blue-300" />
                <p className="text-sm font-semibold">Lecture rapide du compteur...</p>
              </div>
            )}
          </div>

          {!isReading && (
            <form onSubmit={handleValidate} className="space-y-3.5">
              <p className="text-[11px] text-slate-500">
                {location
                  ? `Position enregistrée${location.placeLabel ? ` : ${location.placeLabel}` : ''}.`
                  : 'Position GPS indisponible : le trajet sera conservé sans localisation.'}
              </p>
              {ocrResult && (
                <p className="text-xs text-slate-600">
                  {ocrResult.found ? (
                    <>
                      Lecture détectée :{' '}
                      <strong className="text-slate-900">
                        {ocrResult.rawText || `${ocrResult.kilometers} km`}
                      </strong>
                      {ocrResult.note ? ` · ${ocrResult.note}` : ''}
                    </>
                  ) : (
                    <span className="text-amber-800">
                      Compteur difficile à lire ({ocrResult.note || 'saisissez le chiffre manuellement'}).
                    </span>
                  )}
                </p>
              )}

              <div>
                <label
                  htmlFor={`km-input-${phase}`}
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Kilométrage lu (ajustable en 1 touche)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustKm(-1)}
                    aria-label="Retirer 1 km"
                    className="min-h-[56px] min-w-[48px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors shrink-0"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <div className="relative flex-1">
                    <input
                      id={`km-input-${phase}`}
                      type="number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      min={0}
                      step={1}
                      value={kmInput}
                      onChange={(e) => {
                        setKmInput(e.target.value);
                        setErrorMessage(null);
                      }}
                      placeholder="Ex : 142350"
                      className="w-full min-h-[56px] pl-4 pr-12 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono tabular-nums text-2xl font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:bg-white"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-slate-500">
                      km
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => adjustKm(1)}
                    aria-label="Ajouter 1 km"
                    className="min-h-[56px] min-w-[48px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {errorMessage && (
                <p role="alert" className="text-xs text-red-700 font-medium">
                  {errorMessage}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[52px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all"
              >
                <Check className="w-5 h-5" />
                <span>
                  {submitLabel ||
                    (phase === 'start'
                      ? 'Valider le départ et démarrer'
                      : 'Valider le kilométrage d’arrivée')}
                </span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
