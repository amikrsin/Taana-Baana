export const PRODUCT_CATEGORIES = [
  'Women - Kurtis',
  'Women - Dresses',
  'Women - Tops',
  'Women - Co-ord Sets',
  'Women - Bottom Wear',
  'Men - Shirts',
  'Men - T-shirts',
  'Men - Trousers',
  'Men - Denim',
  'Kids - Boys',
  'Kids - Girls',
  'Kids - Infant Wear',
  'Winter Wear',
  'Nightwear',
  'Home Furnishing',
] as const;

export const ALLOWED_IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const EXT_TO_IMAGE_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_CSV_BYTES = 1024 * 1024;
export const MAX_CSV_ROWS = 200;

export const SAFE_IMAGE_KEY_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,120}\.(jpg|png|webp)$/;

export function isValidImageKey(key: string): boolean {
  return SAFE_IMAGE_KEY_REGEX.test(key);
}

export function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return 'image/webp';
  }
  return null;
}

export function getMimeFromImageKey(key: string): string | null {
  const match = key.match(/\.(jpg|png|webp)$/);
  if (!match) return null;
  return EXT_TO_IMAGE_MIME[match[1]] ?? null;
}
