import { AppError } from '../utils/errors.js';

/**
 * Validate request body/query/params against a zod schema.
 * Attaches parsed (sanitized) values back onto the request.
 */
export function validate({ body, query, params }) {
  return (req, _res, next) => {
    try {
      if (body) {
        const parsed = body.safeParse(req.body);
        if (!parsed.success) throw new AppError(400, formatZodError(parsed.error));
        req.body = parsed.data;
      }
      if (query) {
        const parsed = query.safeParse(req.query);
        if (!parsed.success) throw new AppError(400, formatZodError(parsed.error));
        req.query = parsed.data;
      }
      if (params) {
        const parsed = params.safeParse(req.params);
        if (!parsed.success) throw new AppError(400, formatZodError(parsed.error));
        req.params = parsed.data;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function formatZodError(error) {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'value'}: ${issue.message}`)
    .join('; ');
}
