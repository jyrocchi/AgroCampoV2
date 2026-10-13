export const MAX_PHOTO_BYTES = 300 * 1024;
const MAX_EDGE = 1280;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;

export function formatPhotoSize(bytes) {
  if (bytes < 1024) return `${new Intl.NumberFormat('es-CL').format(bytes)}\u00a0B`;
  const megabytes = bytes >= 1024 * 1024;
  return `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: megabytes ? 1 : 0 }).format(bytes / (megabytes ? 1024 * 1024 : 1024))}\u00a0${megabytes ? 'MB' : 'KB'}`;
}
async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try { const bitmap = await createImageBitmap(file); return { image: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }; } catch { /* Usa el decodificador nativo de imágenes como alternativa. */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.decoding = 'async';
    const loaded = new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
    image.src = url; await loaded;
    return { image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch { URL.revokeObjectURL(url); throw new Error('No se pudo abrir la foto. Elige una imagen JPG, PNG o WebP compatible.'); }
}
function jpegBlob(canvas, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (!blob || blob.type !== 'image/jpeg') reject(new Error('No se pudo optimizar la foto. Prueba con otra imagen.'));
    else resolve(blob);
  }, 'image/jpeg', quality));
}
function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('No se pudo preparar la foto para el envío.'));
    reader.readAsDataURL(blob);
  });
}
export async function optimizePhoto(file) {
  if (!file || (file.type && !file.type.startsWith('image/'))) throw new Error('Selecciona una imagen válida.');
  if (file.size > MAX_SOURCE_BYTES) throw new Error('La foto original debe pesar menos de 20 MB.');
  const decoded = await decodeImage(file);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  try {
    if (!context || !decoded.width || !decoded.height) throw new Error('No se pudo leer esta foto. Selecciona otra imagen.');
    let scale = Math.min(1, MAX_EDGE / Math.max(decoded.width, decoded.height));
    for (let attempt = 0; attempt < 12; attempt++) {
      canvas.width = Math.max(1, Math.round(decoded.width * scale));
      canvas.height = Math.max(1, Math.round(decoded.height * scale));
      context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
      // Fondo blanco para imágenes transparentes; nunca se amplía la imagen original.
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(decoded.image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.78, 0.68, 0.58, 0.48]) {
        const blob = await jpegBlob(canvas, quality);
        if (blob.size <= MAX_PHOTO_BYTES) return { blob, dataUrl: await dataUrl(blob), bytes: blob.size, originalBytes: file.size, width: canvas.width, height: canvas.height };
      }
      scale *= 0.8;
    }
    throw new Error('La foto sigue siendo demasiado grande. Selecciona otra imagen.');
  } finally { decoded.release(); canvas.width = canvas.height = 1; }
}
