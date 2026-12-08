'use strict';
// Abuse limits shared by the HTTP and WebSocket server: who is connecting,
// and simple per-address budgets. Home-network and loopback addresses are
// exempt so a whole family on one Wi-Fi is never blocked.

function clientIp(req, env = process.env) {
  const trustProxy = !!env.RENDER || env.TRUST_PROXY === '1';
  if (trustProxy) {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
    // Render appends the real client address last; earlier entries can be forged.
    if (fwd.length) return fwd[fwd.length - 1];
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

const LOCAL = /^(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)|^(f[cd][0-9a-f]{2}|fe80):/i;
function isLocalAddress(ip) { return ip === '::1' || ip === 'unknown' || LOCAL.test(String(ip)); }

/** Counts events per key in a rolling one-minute window. Returns false once `limit` is used up. */
function makeBudget(limit, windowMs = 60000) {
  const map = new Map();
  const take = (key, now = Date.now()) => {
    let b = map.get(key);
    if (!b || now - b.start >= windowMs) { b = { start: now, used: 0 }; map.set(key, b); }
    if (b.used >= limit) return false;
    b.used++;
    return true;
  };
  take.blocked = (key, now = Date.now()) => { const b = map.get(key); return !!b && now - b.start < windowMs && b.used >= limit; };
  take.sweep = (now = Date.now()) => { for (const [k, b] of map) if (now - b.start >= windowMs) map.delete(k); };
  take.size = () => map.size;
  return take;
}

/** Sends one frame, or drops a connection whose unread backlog has grown too large. */
function safeSend(ws, text, maxBuffered) {
  if (!ws || ws.readyState !== 1) return false;
  if (ws.bufferedAmount > maxBuffered) { try { ws.terminate(); } catch (e) { /* ignore */ } return false; }
  try { ws.send(text); return true; } catch (e) { return false; }
}

module.exports = { clientIp, isLocalAddress, makeBudget, safeSend };
