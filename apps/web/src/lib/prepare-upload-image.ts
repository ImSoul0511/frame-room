// Resize large JPEGs to the dimensions the API uses for the corresponding preview.
export async function prepareUploadImage(file: File, maxSide: number) {
  if (file.type !== 'image/jpeg' || file.size <= 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      const longestSide = Math.max(bitmap.width, bitmap.height);
      if (longestSide <= maxSide || bitmap.width * bitmap.height > 40_000_000) return file;

      const scale = maxSide / longestSide;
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
