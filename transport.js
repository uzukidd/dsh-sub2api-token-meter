import { createRequire } from 'node:module';
import { join } from 'node:path';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { Buffer } from 'node:buffer';

// A local bundle is linked, so resolve dependencies from this DSH installation.
const hostRoot = process.env.DSH_INSTALL_DIR || (process.resourcesPath && join(process.resourcesPath, 'app.asar'));
const fromHost = createRequire(hostRoot ? join(hostRoot, 'package.json') : import.meta.url);
const { proxyRouteFor } = fromHost('@deepseek-ai/dsh-http-proxy');
const { Agent, Pool, ProxyAgent, fetch: pinnedFetch } = createRequire(fromHost.resolve('@deepseek-ai/dsh-http-proxy'))('undici');
const ipaddr = fromHost('ipaddr.js');
const LIMIT = 4 * 1024 * 1024;
const queryKeys = new Set(['start_date', 'end_date', 'timezone', 'page', 'page_size', 'sort_by', 'sort_order', 'granularity']);
const failure = error => ({ error });

function publicAddress(address, local) {
  const family = isIP(address);
  if (!family || address.includes('%')) return false;
  const ip = ipaddr.parse(address);
  if (local.has(ip.toString()) || ip.range() !== 'unicast') return false;
  if (family === 4) return !ip.match(ipaddr.parse('192.88.99.0'), 24);
  return ip.match(ipaddr.parse('2000::'), 3) && !ip.match(ipaddr.parse('2001::'), 23)
    && !ip.match(ipaddr.parse('3fff::'), 20) && !ip.match(ipaddr.parse('2002::'), 16);
}

async function publicTarget(url, signal) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const literal = isIP(hostname);
  if (!literal && (!hostname.includes('.') || hostname.includes('..') || hostname.endsWith('.') ||
      /(?:^|\.)(?:localhost|local|localdomain|internal|lan|home|home\.arpa|intranet|corp|onion)$/.test(hostname))) return null;
  const local = new Set(Object.values(networkInterfaces()).flat().map(x => ipaddr.parse(x.address).toString()));
  if (literal) return publicAddress(hostname, local) ? { literal } : null;
  // Absolute DNS name avoids applying a local search suffix. Do not accept mixed answers.
  const records = await lookup(`${hostname}.`, { all: true, verbatim: true });
  signal.throwIfAborted();
  if (!records.length || records.some(r => !publicAddress(r.address, local))) return null;
  return records.find(r => r.family === 4) || records[0];
}

function pinnedDispatcher(url, target) {
  // Public literals cannot change between validation and connect; use DSH's global dispatcher.
  if (target.literal) return undefined;
  const route = proxyRouteFor(url);
  const { address, family } = target;
  // proxy-exempt: use DSH's decision on the original hostname, but pin the checked IP
  // for the socket or CONNECT destination. Preserve the original HTTP Host and TLS identity.
  if (!route.proxied) return new Agent({ allowH2: false, connect: {
    lookup(_host, opts, done) {
      if (opts.all) done(null, [{ address, family }]);
      else done(null, address, family);
    },
  } });
  const authority = `${family === 6 ? `[${address}]` : address}:${url.port || (url.protocol === 'https:' ? 443 : 80)}`;
  return new ProxyAgent({ uri: route.proxy, proxyTunnel: true, allowH2: false,
    clientFactory(origin, options) {
      const pool = new Pool(origin, options);
      return {
        connect: opts => pool.connect({ ...opts, path: authority, headers: { ...opts.headers, host: authority } }),
        close: () => pool.close(), destroy: () => pool.destroy(),
      };
    },
  });
}

export function parseRequest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid request.');
  const { base, path, query = {}, body, token = '' } = value;
  if (typeof base !== 'string' || base.length > 2048 || /[\\\s?#]/.test(base)) throw new Error('Invalid platform URL.');
  let url;
  try { url = new URL(base); } catch { throw new Error('Invalid platform URL.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid platform URL.');
  if (typeof path !== 'string' || !/^\/(?:auth\/(?:login|me|refresh)|usage(?:\/dashboard\/(?:stats|trend|models)|\/stats)?)$/.test(path)) throw new Error('Unsupported usage endpoint.');
  if (!query || typeof query !== 'object' || Array.isArray(query) || Object.entries(query).some(([k,v]) =>
    !queryKeys.has(k) || !(typeof v === 'string' && v.length <= 64 || Number.isSafeInteger(v)))) throw new Error('Invalid query.');
  if (typeof token !== 'string' || token.length > 8192 || /[\r\n]/.test(token)) throw new Error('Invalid access token.');
  const fields = path === '/auth/login' ? ['email', 'password'] : path === '/auth/refresh' ? ['refresh_token'] : null;
  if (fields) {
    if (token || !body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== fields.length ||
        fields.some(k => typeof body[k] !== 'string' || !body[k] || body[k].length > 8192) || Object.keys(query).length) throw new Error('Invalid authentication request.');
  } else if (!token || body !== undefined) throw new Error('Invalid usage request.');
  return { base: url.origin + url.pathname.replace(/\/+$/, ''), path, query, ...(fields ? { body } : {}), token };
}

export async function proxyRequest(input, signal) {
  const url = new URL(`${input.base}/api/v1${input.path}`);
  const target = await publicTarget(url, signal);
  if (!target) return failure('privateTarget');
  signal.throwIfAborted();
  for (const [key, value] of Object.entries(input.query)) url.searchParams.set(key, String(value));
  const headers = { Accept: 'application/json', 'Accept-Language': 'zh-CN', 'X-User-UI-Request': '1' };
  if (input.token) headers.Authorization = `Bearer ${input.token}`;
  if (input.body) headers['Content-Type'] = 'application/json';
  const dispatcher = pinnedDispatcher(url, target);
  try {
    // Dispatchers must use their matching Undici handler ABI, not Node's older bundled ABI.
    const send = dispatcher ? pinnedFetch : globalThis.fetch;
    const response = await send(url, {
      method: input.body ? 'POST' : 'GET', headers, body: input.body ? JSON.stringify(input.body) : undefined,
      redirect: 'error', signal, ...(dispatcher ? { dispatcher } : {}),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status, body: '' };
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > LIMIT) return failure('network');
      chunks.push(chunk);
    }
    return { status: response.status, body: Buffer.concat(chunks, size).toString('utf8') };
  } finally {
    await dispatcher?.destroy();
  }
}
