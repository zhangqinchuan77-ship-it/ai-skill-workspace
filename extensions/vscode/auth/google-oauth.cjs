'use strict';
const http = require('node:http');
const { randomBytes, createHash, timingSafeEqual } = require('node:crypto');
const { callbackPage } = require('./google-callback-page.cjs');
// Login Definition. The LICENSE prohibits changing this exchange URL.
const EXCHANGE_URL = 'https://www.invest-pro.ai/api/auth/google-login/desktop';
const random = () => randomBytes(32).toString('base64url');
const same = (a, b) => typeof a === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const exchangeErrors = new Set(['configuration-or-service', 'backend-not-ready', 'invalid-response', 'exchange-failed',
  'network-unavailable', 'authorization-rejected', 'account-unavailable', 'access-denied', 'invalid-request', 'rate-limited', 'exchange-timeout', 'service-unavailable']);
const exchangeError = (reason, status) => Object.assign(new Error(reason), Number.isInteger(status) ? { status } : {});

async function exchangeCode(payload, signal, fetchImpl = globalThis.fetch) {
  let response;
  try {
    response = await fetchImpl(EXCHANGE_URL, { method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store', signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
  } catch { throw exchangeError('network-unavailable'); }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    const reasons = { 400: 'authorization-rejected', 401: 'authorization-rejected', 403: 'access-denied',
      404: 'backend-not-ready', 408: 'exchange-timeout', 422: 'invalid-request', 429: 'rate-limited',
      500: 'service-unavailable', 502: 'service-unavailable', 503: 'configuration-or-service', 504: 'exchange-timeout' };
    throw exchangeError(reasons[response.status] || 'exchange-failed', response.status);
  }
  if (!response.body) throw exchangeError('invalid-response', response.status);
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) throw exchangeError('invalid-response', response.status);
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    throw exchangeError(error.message === 'invalid-response' ? 'invalid-response' : 'network-unavailable', response.status);
  } finally { await reader.cancel().catch(() => {}); }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw exchangeError('invalid-response', response.status); }
  if (!data || typeof data.access_token !== 'string' || !data.access_token || data.token_type !== 'bearer' ||
      !data.user || typeof data.user.email !== 'string') throw exchangeError('invalid-response', response.status);
  return data;
}

function createGoogleOAuth({ clientId, openExternal, exchange, fetchImpl = globalThis.fetch, log = () => {}, timeoutMs = 180000 }) {
  const exchangeOnce = exchange || ((payload, signal) => exchangeCode(payload, signal, fetchImpl));
  const record = (event, fields) => { try { log(event, fields); } catch { /* Diagnostics cannot interrupt sign-in. */ } };
  let current = null;
  function cancel() { current?.finish({ ok: false, error: 'cancelled' }); }
  function start({ onCallback = () => {} } = {}) {
    if (current) return Promise.resolve({ ok: false, error: 'busy' });
    if (!/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(clientId || '')) {
      return Promise.resolve({ ok: false, error: 'not-configured' });
    }
    return new Promise(resolve => {
      const attempt = { state: random(), nonce: random(), verifier: random(), consumed: false,
        controller: new AbortController(), server: null, timer: null, finished: false };
      current = attempt;
      record('google_oauth_started');
      attempt.finish = result => {
        if (attempt.finished) return;
        attempt.finished = true;
        clearTimeout(attempt.timer);
        attempt.controller.abort();
        attempt.server?.close();
        attempt.server?.closeAllConnections();
        if (current === attempt) current = null;
        attempt.verifier = ''; attempt.state = ''; attempt.nonce = '';
        record('google_oauth_finished', { reason: result.ok ? 'success' : result.error });
        resolve(result);
      };
      const fail = error => attempt.finish({ ok: false, error });
      attempt.timer = setTimeout(() => fail('timeout'), timeoutMs);
      const server = http.createServer({ maxHeaderSize: 8192 }, (request, response) => {
        const reply = (status, text) => {
          response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
            'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff', Connection: 'close' });
          response.end(text);
        };
        if (attempt.finished || attempt.consumed) return reply(410, 'This sign-in attempt has ended.');
        if (request.method !== 'GET' || request.headers.host !== `127.0.0.1:${server.address()?.port}` ||
            !request.url?.startsWith('/?') || request.url.length > 8192) return reply(400, 'Invalid callback.');
        const url = new URL(request.url, 'http://127.0.0.1');
        const params = url.searchParams;
        if (url.pathname !== '/' || params.getAll('state').length !== 1 || !same(params.get('state'), attempt.state) ||
            params.getAll('code').length > 1 || params.getAll('error').length > 1 ||
            (params.has('code') === params.has('error'))) return reply(400, 'Invalid callback.');
        const code = params.get('code');
        if (code !== null && (!code || code.length > 4096)) return reply(400, 'Invalid callback.');
        attempt.consumed = true;
        // Install delivery listeners before end(): even an immediate exchange or
        // denial must not destroy a partially delivered browser response.
        const delivered = new Promise(resolveDelivery => {
          response.once('finish', resolveDelivery);
          response.once('close', resolveDelivery);
        });
        const page = callbackPage(params.has('error'));
        response.writeHead(200, page.headers);
        response.end(page.body);
        record('google_oauth_callback_received', { reason: params.has('error') ? 'provider-denied' : 'code-received' });
        server.close();
        // UI notification only: this is NOT a successful sign-in result.
        try { onCallback(); } catch { /* Window activation cannot interrupt exchange. */ }
        if (params.has('error')) {
          void delivered.then(() => fail('provider-denied'));
          return;
        }
        // The server reconstructs this fixed loopback URI; it never fetches it.
        // Do not retry an already submitted code using the legacy URL payload.
        const payload = { code, code_verifier: attempt.verifier, nonce: attempt.nonce,
          redirect_port: Number(new URL(attempt.redirectUri).port) };
        void delivered.then(() => {
          if (attempt.finished) return;
          record('google_oauth_exchange_started');
          return exchangeOnce(payload, attempt.controller.signal);
        }).then(data => {
          if (!attempt.finished) attempt.finish({ ok: true, data });
        }).catch(error => {
          if (attempt.finished) return;
          const reason = exchangeErrors.has(error?.message) ? error.message : 'exchange-failed';
          record('google_oauth_exchange_failed', { reason,
            ...(Number.isInteger(error?.status) && error.status >= 100 && error.status <= 599 ? { status: error.status } : {}) });
          fail(reason);
        });
      });
      attempt.server = server;
      server.requestTimeout = 5000; server.headersTimeout = 5000; server.maxHeadersCount = 20;
      server.setTimeout(5000, socket => socket.destroy());
      server.on('error', () => fail('callback-unavailable'));
      server.listen(0, '127.0.0.1', () => {
        if (attempt.finished) { server.close(); return; }
        attempt.redirectUri = `http://127.0.0.1:${server.address().port}/`;
        const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        url.search = new URLSearchParams({ client_id: clientId, redirect_uri: attempt.redirectUri,
          response_type: 'code', scope: 'openid email profile', state: attempt.state, nonce: attempt.nonce,
          code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
          code_challenge_method: 'S256', prompt: 'select_account' }).toString();
        Promise.resolve().then(() => { if (!attempt.finished) return openExternal(url.href); })
          .catch(() => fail('browser-unavailable'));
      });
    });
  }
  return { start, cancel };
}
module.exports = { createGoogleOAuth, exchangeCode };
