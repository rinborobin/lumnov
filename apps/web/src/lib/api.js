// Low-level call to the transfer service. Vite proxies /api to TRANSFER_URL (see vite.config.js).
// Every service answers { error, message, data }: error 0 returns data, anything else throws.

export class ApiFailure extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const NOT_ANSWERING = 'The transfer service is not answering. Start everything with npm run dev.';

export async function request(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiFailure(504, NOT_ANSWERING);
  }
  const json = await response.json().catch(() => null);
  if (!json) throw new ApiFailure(504, NOT_ANSWERING);
  if (json.error !== 0) throw new ApiFailure(json.error, json.message);
  return json.data;
}
