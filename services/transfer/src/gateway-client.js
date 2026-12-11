// Every call to the GDI registry goes through CamDX as RESIDENCE-TRANSFER,
// tagged with the application id so the gateway can check consent and log it.

import { ApiError } from './http.js';

export const CLIENT = 'CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER';
const TIMEOUT_MS = 15_000;

// An error answer from the registry or the gateway. Relayed as-is when a route cannot recover.
export class GdiError extends ApiError {}

// config.gatewayUrl is read on every call, so tests can wire servers up in any order.
export function createGatewayClient(config) {
  async function call(method, path, { requestId, body, client = CLIENT } = {}) {
    let response;
    try {
      response = await fetch(`${config.gatewayUrl}/r1/CAMBODIA/GOV/MOI/GDI${path}`, {
        method,
        headers: { 'X-Road-Client': client, 'X-Request-Id': requestId, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new GdiError(504, 'CamDX gateway unreachable');
    }
    const json = await response.json().catch(() => null);
    if (!json || typeof json.error !== 'number') {
      throw new GdiError(504, `Unexpected answer from CamDX (HTTP ${response.status})`);
    }
    if (json.error !== 0) throw new GdiError(json.error, json.message);
    return json.data;
  }

  return {
    get: (path, options) => call('GET', path, options),
    post: (path, body, options) => call('POST', path, { ...options, body }),
    // Raw probe for the demo panel: returns status and body instead of throwing.
    async probe(path, { requestId, client }) {
      try {
        const data = await call('GET', path, { requestId, client });
        return { error: 0, data };
      } catch (err) {
        return { error: err.code, message: err.message };
      }
    },
    // Gateway exchange log, newest first: one application's calls, or the latest of all.
    async log(requestId, limit = 200) {
      const query = requestId ? `requestId=${encodeURIComponent(requestId)}&` : '';
      let response;
      try {
        response = await fetch(`${config.gatewayUrl}/log?${query}limit=${limit}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch {
        throw new GdiError(504, 'CamDX gateway unreachable');
      }
      return (await response.json()).data;
    },
  };
}
