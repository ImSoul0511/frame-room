// Chat and brief JPEGs are stored at up to 1280px by the API.
export async function prepareUploadImage(file: File) {
  if (file.type !== 'image/jpeg' || file.size <= 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      const longestSide = Math.max(bitmap.width, bitmap.height);
      if (longestSide <= 1280 || bitmap.width * bitmap.height > 40_000_000) return file;

      const scale = 1280 / longestSide;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return file;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/webp', 0.94),
      );
      if (blob?.type === 'image/webp' && blob.size < file.size)
        return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: blob.type });
    } finally {
      bitmap.close();
    }
  } catch {
    // Send the original to the API when browser decoding or encoding is unavailable.
  }
  return file;
}
