export interface CompressedImage {
  dataUrl: string;
  base64: string;
  ocrBase64: string;
  mimeType: string;
  blob: Blob;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Erreur de conversion image.'));
    };
    reader.onerror = () => reject(new Error('Erreur de lecture image.'));
    reader.readAsDataURL(blob);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error("Échec de la compression de l'image."));
      },
      'image/jpeg',
      quality
    );
  });
}

export async function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.78
): Promise<CompressedImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
      image.src = objectUrl;
    });

    // Full proof image for Drive
    let width = img.naturalWidth;
    let height = img.naturalHeight;
    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexte graphique indisponible.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await canvasToBlob(canvas, quality);
    const dataUrl = await blobToDataUrl(blob);
    const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

    // Lighter image specifically for ultra-fast OCR
    const ocrMax = 900;
    let ocrBase64 = base64;
    if (width > ocrMax || height > ocrMax) {
      const ocrCanvas = document.createElement('canvas');
      let ow = width;
      let oh = height;
      if (ow >= oh) {
        oh = Math.round((oh * ocrMax) / ow);
        ow = ocrMax;
      } else {
        ow = Math.round((ow * ocrMax) / oh);
        oh = ocrMax;
      }
      ocrCanvas.width = ow;
      ocrCanvas.height = oh;
      const octx = ocrCanvas.getContext('2d');
      if (octx) {
        octx.drawImage(img, 0, 0, ow, oh);
        const ocrBlob = await canvasToBlob(ocrCanvas, 0.8);
        const ocrDataUrl = await blobToDataUrl(ocrBlob);
        ocrBase64 = ocrDataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      }
    }

    return {
      dataUrl,
      base64,
      ocrBase64,
      mimeType: 'image/jpeg',
      blob,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function captureVideoFrame(
  video: HTMLVideoElement,
  cropRectNormalized?: { x: number; y: number; w: number; h: number }
): Promise<CompressedImage> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) {
    throw new Error('Flux caméra indisponible.');
  }

  // 1. Drive proof image (full frame capped at 1280px)
  let dw = vw;
  let dh = vh;
  const maxDrive = 1280;
  if (dw > maxDrive || dh > maxDrive) {
    if (dw >= dh) {
      dh = Math.round((dh * maxDrive) / dw);
      dw = maxDrive;
    } else {
      dw = Math.round((dw * maxDrive) / dh);
      dh = maxDrive;
    }
  }

  const driveCanvas = document.createElement('canvas');
  driveCanvas.width = dw;
  driveCanvas.height = dh;
  const dctx = driveCanvas.getContext('2d');
  if (!dctx) {
    throw new Error('Contexte graphique indisponible.');
  }
  dctx.drawImage(video, 0, 0, dw, dh);

  const blob = await canvasToBlob(driveCanvas, 0.78);
  const dataUrl = await blobToDataUrl(blob);
  const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

  // 2. Cropped odometer band for ultra-fast OCR
  let ocrBase64 = base64;
  if (cropRectNormalized) {
    const sx = Math.max(0, Math.round(cropRectNormalized.x * vw));
    const sy = Math.max(0, Math.round(cropRectNormalized.y * vh));
    const sw = Math.min(vw - sx, Math.round(cropRectNormalized.w * vw));
    const sh = Math.min(vh - sy, Math.round(cropRectNormalized.h * vh));

    if (sw > 40 && sh > 20) {
      const targetW = Math.min(900, sw);
      const targetH = Math.round((sh * targetW) / sw);
      const ocrCanvas = document.createElement('canvas');
      ocrCanvas.width = targetW;
      ocrCanvas.height = targetH;
      const octx = ocrCanvas.getContext('2d');
      if (octx) {
        octx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
        const ocrBlob = await canvasToBlob(ocrCanvas, 0.84);
        const ocrDataUrl = await blobToDataUrl(ocrBlob);
        ocrBase64 = ocrDataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      }
    }
  }

  return {
    dataUrl,
    base64,
    ocrBase64,
    mimeType: 'image/jpeg',
    blob,
  };
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
