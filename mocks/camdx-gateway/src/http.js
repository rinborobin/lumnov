// Shared HTTP pieces: the { error, message, data } envelope, error codes, request log.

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
    return res.status(HTTP_STATUS[err.code]).json({ error: err.code, message: err.message, data: null });
  }
  console.error(err);
  res.status(500).json({ error: 500, message: 'Internal error', data: null });
}
