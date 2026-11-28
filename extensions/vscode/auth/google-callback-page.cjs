'use strict';
const { createHash } = require('node:crypto');

// Fixed, non-interpolated script: no authorization data or external resources.
const script = "try{history.replaceState(null,'','/')}catch{}try{window.close()}catch{}";
const hash = createHash('sha256').update(script).digest('base64');

function callbackPage(denied) {
  const message = denied
    ? '已取消 Google 授权。请返回 InvestPro 重试。'
    : '请返回 InvestPro 查看登录结果。';
  return {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      Connection: 'close',
    },
    body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>InvestPro</title></head><body><main><h1>InvestPro</h1><p>${message}</p><p>此标签页可关闭。 / You may close this tab. Check InvestPro for your sign-in result.</p></main><script>${script}</script></body></html>`,
  };
}

module.exports = { callbackPage };
