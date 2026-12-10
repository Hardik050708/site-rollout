import type { AssetUpload } from '../types';

const acceptedPhotos = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

export async function compressPhoto(file: File, maxWidth = 1280): Promise<File> {
  if (!acceptedPhotos.has(file.type)) throw new Error('Choose a JPEG, PNG, WebP, GIF, or AVIF photo.');
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    // A height cap keeps very tall phone photos within mobile canvas limits.
    const scale = Math.min(1, maxWidth / image.naturalWidth, 2560 / image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Image compression is unavailable in this browser.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const output = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob?.type === 'image/jpeg') resolve(blob);
        else reject(new Error('This photo could not be encoded as JPEG.'));
      }, 'image/jpeg', 0.75);
    });
    return new File([output], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: output.type });
  } finally {
    URL.revokeObjectURL(source);
  }
}

export async function photoUpload(
  file: File,
  details: Omit<Extract<AssetUpload, { kind: 'photo' }>, 'kind' | 'fileName' | 'blob'>,
): Promise<AssetUpload> {
  const prepared = await compressPhoto(file);
  return { ...details, kind: 'photo', fileName: prepared.name, blob: prepared };
}
