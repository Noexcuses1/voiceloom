import multer from 'multer';
import env from '../config/env.js';
import { AppError } from '../utils/errors.js';

const storage = multer.memoryStorage();

function fileFilter(allowed, fieldName) {
  return (req, file, cb) => {
    if (!allowed.includes(file.mimetype)) {
      return cb(new AppError(400, `Unsupported file type for ${fieldName}: ${file.mimetype}`));
    }
    cb(null, true);
  };
}

export const avatarUpload = multer({
  storage,
  limits: { fileSize: env.uploads.maxAvatarBytes, files: 1 },
  fileFilter: fileFilter(['image/png', 'image/jpeg', 'image/webp', 'image/gif'], 'avatar'),
}).single('avatar');

export const voiceAudioUpload = multer({
  storage,
  limits: { fileSize: env.uploads.maxAudioBytes, files: 1 },
  fileFilter: fileFilter(
    ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/webm', 'audio/ogg', 'audio/x-m4a', 'audio/aac'],
    'audio'
  ),
}).single('audio');
