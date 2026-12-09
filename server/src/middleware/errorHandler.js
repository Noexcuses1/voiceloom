import { AppError } from '../utils/errors.js';
import logger from '../utils/logger.js';

export function notFound(req, _res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, _req, res, _next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Internal server error';

  if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(', ');
  }

  if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid identifier';
  }

  if (err.code === 11000) {
    status = 409;
    message = 'Duplicate value for a unique field';
  }

  if (err.name === 'MulterError') {
    status = 400;
    message = `Upload error: ${err.message}`;
  }

  if (status >= 500) {
    logger.error('Unhandled error', err);
  }

  res.status(status).json({
    success: false,
    error: { message, details: err.details || undefined },
  });
}
