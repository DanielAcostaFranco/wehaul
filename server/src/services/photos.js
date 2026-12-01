import { randomUUID } from 'node:crypto';
import supabase from '../config/supabase.js';

// Item photos live in a private Supabase Storage bucket. The browser never gets
// storage credentials: it uploads through the API and sees photos through signed
// links that expire.

export const PHOTO_BUCKET = 'trip-photos';
export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const SIGNED_URL_SECONDS = 60 * 60;

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, expose: true, ...(code ? { code } : {}) });
}

// Trust the file's first bytes, not the Content-Type the browser claims.
export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

const PATH_PATTERN = /^([0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|png|webp)$/i;

// Photos attached to a trip must be ones this customer uploaded.
export function validatePhotoPaths(userId, paths) {
  if (paths === undefined || paths === null) return [];
  if (!Array.isArray(paths)) throw httpError(400, 'Photos must be a list.');
  if (paths.length > MAX_PHOTOS) throw httpError(400, `Add up to ${MAX_PHOTOS} photos.`);
  const unique = [...new Set(paths)];
  for (const path of unique) {
    const match = typeof path === 'string' && path.match(PATH_PATTERN);
    if (!match || match[1] !== userId) throw httpError(400, 'One of the photos is not valid. Remove it and add it again.', 'INVALID_PHOTO');
  }
  return unique;
}

export async function uploadTripPhoto(userId, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw httpError(400, 'Choose a photo to upload.');
  if (buffer.length > MAX_PHOTO_BYTES) throw httpError(413, 'That photo is too large (2 MB max).', 'PHOTO_TOO_LARGE');
  const type = detectImageType(buffer);
  if (!type) throw httpError(400, 'Photos must be JPEG, PNG or WebP images.', 'PHOTO_TYPE');
  const path = `${userId}/${randomUUID()}.${type.ext}`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, buffer, { contentType: type.mime, upsert: false });
  if (error) {
    console.error(`Photo upload failed: ${error.message}`);
    throw httpError(502, 'We could not save the photo. Try again.', 'PHOTO_UPLOAD_FAILED');
  }
  const [signed] = await signPhotos([path]);
  return signed;
}

export async function signPhotos(paths) {
  if (!paths?.length) return [];
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) {
    console.warn(`Could not sign photo links: ${error.message}`);
    return [];
  }
  return data.filter((item) => item.signedUrl).map((item) => ({ path: item.path, url: item.signedUrl }));
}
