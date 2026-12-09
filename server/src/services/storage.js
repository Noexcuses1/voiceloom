import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';
import env from '../config/env.js';
import logger from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, '../../uploads');

function ensureUploadsDir() {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
}

if (env.cloudinary.configured) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
  });
}

/**
 * Store an image buffer and return a URL string.
 *
 * Resolution order:
 *  1. Cloudinary (persistent external storage) when configured.
 *  2. In production without Cloudinary, the image is persisted as a
 *     `data:` URI in MongoDB — the Render filesystem is ephemeral, so we
 *     never rely on local disk in production.
 *  3. In development, writes to the local `uploads/` directory.
 */
export async function storeImage(buffer, { folder = 'avatars', format = 'png' } = {}) {
  const mime = formatToMime(format);

  if (env.cloudinary.configured) {
    const result = await cloudinary.uploader.upload(
      `data:${mime};base64,${buffer.toString('base64')}`,
      {
        folder,
        resource_type: 'image',
        transformation: [{ width: 800, height: 800, crop: 'limit' }],
      }
    );
    return result.secure_url;
  }

  if (env.isProd) {
    // Persist inline so the image survives redeploys and instance restarts.
    return `data:${mime};base64,${buffer.toString('base64')}`;
  }

  ensureUploadsDir();
  const ext = format === 'jpeg' ? 'jpg' : format;
  const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  const filePath = path.join(uploadsDir, name);
  await fs.promises.writeFile(filePath, buffer);
  return `/uploads/${name}`;
}

export async function deleteStoredImage(url) {
  if (!url) return;
  try {
    if (url.startsWith('data:')) return; // stored inline in MongoDB, nothing to delete
    if (env.cloudinary.configured && url.includes('cloudinary.com')) {
      const publicId = extractCloudinaryPublicId(url);
      if (publicId) await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
      return;
    }
    if (url.startsWith('/uploads/')) {
      const name = path.basename(url);
      const filePath = path.join(uploadsDir, name);
      if (fs.existsSync(filePath)) await fs.promises.unlink(filePath);
    }
  } catch (err) {
    logger.warn('Failed to delete stored image', { url, error: err.message });
  }
}

function formatToMime(format) {
  const map = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
  return map[format] || 'image/png';
}

function extractCloudinaryPublicId(url) {
  const match = url.match(/\/upload\/v\d+\/(.+?)(?:\.\w+)?$/);
  return match ? match[1] : null;
}
