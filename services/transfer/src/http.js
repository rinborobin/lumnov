// Shared HTTP pieces: the { error, message, data } envelope, error codes, request log, validators.

// HTTP status for each error code. 421 (client not allowed) travels as 403.
const HTTP_STATUS = { 400: 400, 403: 403, 409: 409, 421: 403, 422: 422, 423: 423, 504: 504 };

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function send(res, data, message = 'Success') {
  res.status(200).json({ error: 0, message, data });
}

export function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`);
  });
  next();
}

export function notFound(req, _res, next) {
  next(new ApiError(400, `No route for ${req.method} ${req.path}`));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ApiError) {
    // ?? 500: registry errors relayed from GDI can carry codes we do not map (e.g. 500).
    return res.status(HTTP_STATUS[err.code] ?? 500).json({ error: err.code, message: err.message, data: null });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(422).json({ error: 422, message: 'Request body is not valid JSON', data: null });
  }
  if (err.type === 'entity.too.large') {
    return res.status(422).json({ error: 422, message: 'Request body is too large', data: null });
  }
  console.error(err);
  res.status(500).json({ error: 500, message: 'Internal error', data: null });
}

export const isIdNumber = (v) => typeof v === 'string' && /^\d{9}$/.test(v);

// yyyy-MM-dd and a real calendar date (rejects 2026-02-30).
export function isDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export const isNonEmptyString = (v) => typeof v === 'string' && v.trim() !== '';
