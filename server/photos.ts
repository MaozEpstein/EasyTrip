import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Photos the user adds to a place they closed. They are kept as files beside the server, so they
 * survive a cleared browser and show in any browser that opens this server. There are no accounts
 * yet: a photo is reachable by anyone who has its address, which is a long random name.
 */
export const PHOTO_DIR = path.resolve('data', 'photos');
export const PHOTO_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;
const MAX_BYTES = 700_000;

/** Saves a JPEG sent as a data URL and returns the address it is served at; null when it is not one. */
export async function savePhoto(dataUrl: unknown): Promise<string | null> {
  const encoded = typeof dataUrl === 'string' ? /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)?.[1] : null;
  if (!encoded || encoded.length > MAX_BYTES * 1.4) return null;
  const bytes = Buffer.from(encoded, 'base64');
  // Really a JPEG, whatever the label says.
  if (bytes.length < 100 || bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  const name = `${randomUUID()}.jpg`;
  await mkdir(PHOTO_DIR, { recursive: true });
  await writeFile(path.join(PHOTO_DIR, name), bytes);
  return `/api/photos/${name}`;
}
