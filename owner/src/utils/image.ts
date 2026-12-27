/**
 * Compresses an uploaded image file client-side to a compact JPEG data URL
 * so it stays well within Firestore document & blueprint boundaries.
 */
export async function compressImageToDataUrl(
  file: File,
  options: { maxDimension: number; quality: number; maxChars: number },
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a JPG, PNG, or WEBP image file.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image must be under 20 MB.');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Could not read the selected image.'));
      element.src = bitmapUrl;
    });

    const scale = Math.min(1, options.maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let quality = options.quality;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > options.maxChars && quality > 0.35) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (dataUrl.length > options.maxChars) {
      throw new Error('Image is too detailed to save. Please try a smaller photo.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
