// Shrinks a photo in the browser before upload: max 1600 px on the long side,
// JPEG, honoring the phone's rotation. Keeps uploads small and strips metadata
// such as GPS location from the original file.
export async function shrinkPhoto(file, { maxSide = 1600, quality = 0.82 } = {}) {
  if (!file?.type?.startsWith('image/')) throw new Error('Choose an image file.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo format is not supported. Try a JPEG or PNG.');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('Could not prepare the photo.');
  return blob;
}
