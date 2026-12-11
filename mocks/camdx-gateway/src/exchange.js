// The /r1 exchange: check, forward, log. See CLAUDE.md "Mock 2: camdx-gateway".
import { ApiError } from './http.js';

const TIMEOUT_MS = 10_000;

// providers: { 'MOI/GDI': baseUrl }. consentCheckUrl: null = mocks-only phase, check skipped.
export function exchangeHandler(db, { providers, consentCheckUrl }) {
  const isMember = db.prepare('SELECT 1 FROM members WHERE client = ?');
  const rulesFor = db.prepare('SELECT method, pathPattern FROM access_rules WHERE client = ? AND provider = ?');
  const writeLog = db.prepare(
    `INSERT INTO exchange_log (timestamp, client, provider, method, path, requestId, result, errorCode, consent, durationMs)
     VALUES (@timestamp, @client, @provider, @method, @path, @requestId, @result, @errorCode, @consent, @durationMs)`,
  );

  return async (req, res) => {
    const started = performance.now();
    const target = parseTarget(req.originalUrl);
    const entry = {
      timestamp: new Date().toISOString(),
      client: req.get('X-Road-Client') ?? null,
      provider: target?.provider ?? null,
      method: req.method,
      path: target ? target.path + target.query : req.originalUrl,
      requestId: req.get('X-Request-Id') ?? null,
      result: 'DENIED',
      errorCode: null,
      consent: null,
    };

    try {
      // 1. Caller is a known member.
      if (!entry.client || !isMember.get(entry.client)) {
        throw new ApiError(421, `Client ${entry.client ?? '(no X-Road-Client header)'} is not a CamDX member`);
      }

      // 2. An access rule allows this client + provider + method + path.
      const allowed =
        target && rulesFor.all(entry.client, target.provider).some(
          (rule) => rule.method === req.method && matchPath(rule.pathPattern, target.path),
        );
      if (!allowed) {
        throw new ApiError(421, `Client ${entry.client} may not call ${req.method} ${entry.path} on ${entry.provider ?? 'this route'}`);
      }

      // 3. The call is tied to an application with active consent.
      if (!entry.requestId) {
        entry.consent = 'missing';
        throw new ApiError(403, 'X-Request-Id header is required');
      }
      if (consentCheckUrl) {
        entry.consent = 'missing';
        await requireConsent(consentCheckUrl, entry.requestId);
        entry.consent = 'ok';
      } else {
        entry.consent = 'skipped';
      }

      // 4. Forward and pass the provider's answer back unchanged.
      entry.result = 'ALLOWED';
      const upstream = await forward(providers[target.provider], target, req);
      entry.errorCode = upstream.errorCode;
      res.status(upstream.status).set('Content-Type', upstream.contentType).send(upstream.body);
    } catch (err) {
      entry.errorCode = err instanceof ApiError ? err.code : 500;
      throw err;
    } finally {
      // 5. Always log, denied calls included.
      writeLog.run({ ...entry, durationMs: Math.round(performance.now() - started) });
    }
  };
}

// '/r1/CAMBODIA/GOV/MOI/GDI/persons/1?x=1' → { provider: 'MOI/GDI', path: '/persons/1', query: '?x=1' }.
// Returns null when the URL is not a CamDX service path or the path is unsafe.
export function parseTarget(originalUrl) {
  const q = originalUrl.indexOf('?');
  const rawPath = q === -1 ? originalUrl : originalUrl.slice(0, q);
  const query = q === -1 ? '' : originalUrl.slice(q);
  const match = rawPath.match(/^\/r1\/CAMBODIA\/GOV\/([^/]+)\/([^/]+)(\/.*)$/);
  if (!match || !isSafePath(match[3])) return null;
  return { provider: `${match[1]}/${match[2]}`, path: match[3], query };
}

// Rejects anything that could change meaning once the provider's URL parser cleans it up:
// empty, "." or ".." segments (also percent-encoded), encoded slashes, backslashes.
function isSafePath(path) {
  return path
    .slice(1)
    .split('/')
    .every((segment) => {
      let decoded;
      try {
        decoded = decodeURIComponent(segment);
      } catch {
        return false;
      }
      return decoded !== '' && decoded !== '.' && decoded !== '..' && !/[/\\]/.test(decoded) && !segment.includes('\\');
    });
}

// '*' matches one segment; a '*' at the end matches one or more ('/persons/*' covers '/persons/1/household').
export function matchPath(pattern, path) {
  const want = pattern.split('/');
  const got = path.split('/');
  for (let i = 0; i < want.length; i += 1) {
    if (got[i] === undefined) return false;
    if (want[i] === '*' && i === want.length - 1) return true;
    if (want[i] !== '*' && want[i] !== got[i]) return false;
  }
  return got.length === want.length;
}

// GET {CONSENT_CHECK_URL}/{requestId} must answer data.active: true.
async function requireConsent(consentCheckUrl, requestId) {
  let response;
  try {
    response = await fetch(`${consentCheckUrl.replace(/\/$/, '')}/${encodeURIComponent(requestId)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(504, 'Consent service unreachable');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.data?.active !== true) {
    throw new ApiError(403, `No active consent for request ${requestId}`);
  }
}

async function forward(baseUrl, target, req) {
  if (!baseUrl) throw new ApiError(504, `No address configured for provider ${target.provider}`);
  const headers = { 'X-Road-Client': req.get('X-Road-Client'), 'X-Request-Id': req.get('X-Request-Id') };
  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.body?.length) {
    headers['Content-Type'] = req.get('Content-Type') ?? 'application/json';
    body = req.body;
  }

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${target.path}${target.query}`, {
      method: req.method,
      headers,
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    return {
      status: response.status,
      contentType: response.headers.get('Content-Type') ?? 'application/json',
      body: text,
      errorCode: envelopeErrorCode(text),
    };
  } catch {
    throw new ApiError(504, `Provider ${target.provider} unreachable`);
  }
}

function envelopeErrorCode(text) {
  try {
    const code = JSON.parse(text).error;
    return Number.isInteger(code) ? code : null;
  } catch {
    return null;
  }
}
