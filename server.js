import { createRequire } from 'node:module';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseRequest, proxyRequest } from './transport.js';

const root = process.env.DSH_INSTALL_DIR || (process.resourcesPath && join(process.resourcesPath, 'app.asar'));
const fromHost = createRequire(root ? join(root, 'package.json') : import.meta.url);
const { TypertRemoteService } = fromHost('@deepseek-ai/dsh-typert-protocol');
const { credentialKey } = fromHost('@deepseek-ai/dsh-credentials');
const KEY = credentialKey('cost-meter-mvp', 'account');
const PACKAGE = '@local/dsh-cost-meter-mvp';
const NS = 'costMeterMvp';
const ERRORS = new Set(['privateTarget','network','timeout','expired','loginFailed','extraAuth','invalid','storage','rateLimited','changed','platform']);
const READ = new Set(['/auth/me','/usage','/usage/stats','/usage/dashboard/stats','/usage/dashboard/models','/usage/dashboard/trend']);
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => object(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
const text = (v, max = 8192) => typeof v === 'string' && v.length > 0 && v.length <= max;
const token = v => text(v) && /^[\x21-\x7e]+$/.test(v);
const fail = error => ({error});

function canonicalBase(value) {
  if (!text(value, 2048)) throw Error('invalid');
  const base = value.trim();
  if (!/^https?:\/\//i.test(base) || /[\s\\?#\x00-\x1f\x7f]/.test(base)) throw Error('invalid');
  const url = new URL(base);
  if (url.username || url.password) throw Error('invalid');
  const path = url.pathname.replace(/\/+$/, '').replace(/\/api\/v1$/, '').replace(/\/+$/, '');
  return url.origin + path;
}

// Invalid requests become a non-executable operation. Never reflect parser diagnostics.
function validate(x) {
  try {
    if (!object(x)) return null;
    if (x.action === 'status' && exact(x,['action'])) return {action:'status'};
    if (x.action === 'login' && typeof x.remember === 'boolean') {
      const login = {action:'login', base:canonicalBase(x.base), remember:x.remember};
      if (exact(x,['action','base','remember','token']) && text(x.token,8200)) {
        const value = x.token.trim().replace(/^Bearer[ \t]+/i,'');
        if (token(value)) return {...login, token:value};
      }
      if (exact(x,['action','base','remember','email','password']) && text(x.email,512) && x.email.trim() && text(x.password)) {
        return {...login, email:x.email.trim(), password:x.password};
      }
    }
    if (!text(x.session,128)) return null;
    if (x.action === 'logout' && exact(x,['action','session'])) return {action:'logout',session:x.session};
    if (x.action === 'get' && exact(x,['action','session','path','query']) && READ.has(x.path) && object(x.query)) {
      if (x.path === '/auth/me' && Object.keys(x.query).length) return null;
      const query = {...x.query};
      parseRequest({base:'https://billing.invalid',path:x.path,query,token:'validate'});
      return {action:'get',session:x.session,path:x.path,query};
    }
  } catch { /* invalid request */ }
  return null;
}

function codec(name, parse) {
  const schema = {parse};
  return {mode:'strict',typeSymbol:`${PACKAGE}#${name}`,schema,create:()=>schema};
}
const manifest = {
  package:PACKAGE,face:'host',model:{services:[],events:[],objects:[]},schemas:[],
  invocations:[{
    id:`${PACKAGE}#${NS}/request`,service:NS,namespace:NS,method:'request',
    invocation:{kind:'direct'},cancellation:{parameter:'signal'},
    parameters:[{name:'request',wire:'request',source:'json',codec:codec('UsageProxyRequest',validate)}],
    result:codec('UsageProxyReply', x => {
      if (exact(x,['error']) && ERRORS.has(x.error)) return x;
      if (exact(x,['data']) && object(x.data)) return x;
      if (exact(x,['connected','base','remember','session']) && typeof x.connected === 'boolean' && typeof x.remember === 'boolean' && typeof x.base === 'string' && typeof x.session === 'string') return x;
      throw Error('Invalid response');
    }),
  }],
};

const lists = {
  '/usage':['items',['id','created_at','model','input_tokens','output_tokens','cache_read_tokens','cache_creation_tokens','actual_cost']],
  '/usage/dashboard/models':['models',['model','actual_cost','total_tokens','requests']],
  '/usage/dashboard/trend':['trend',['date','actual_cost','total_tokens','requests']],
};
function project(path, data, auth) {
  // No upstream objects cross RPC, even when nested in an otherwise allowed field.
  function pick(src, fields) {
    const out = {};
    for (const key of fields) {
      const v = src[key];
      if (Number.isFinite(v) || v === null) out[key] = v;
      else if (text(v,512) && !v.includes(auth.access) && !(auth.refresh && v.includes(auth.refresh))) out[key] = v;
    }
    return out;
  }
  if (path === '/auth/me') {
    const user = pick(object(data.user) ? data.user : data,['username','name','display_name','email','balance']);
    return {data:object(data.user) ? {user} : user};
  }
  if (Object.hasOwn(lists,path)) {
    const [key,fields] = lists[path];
    if (!Array.isArray(data[key]) || !data[key].every(object)) return fail('platform');
    const out = {[key]:data[key].map(item => pick(item,fields))};
    if (path === '/usage' && Object.hasOwn(data,'total')) out.total = pick(data,['total']).total ?? null;
    return {data:out};
  }
  return {data:pick(data,['today_actual_cost','total_actual_cost','today_tokens','today_requests','today_input_tokens','today_output_tokens','total_tokens','total_requests'])};
}

async function call(input, signal) {
  signal.throwIfAborted();
  const result = await proxyRequest(parseRequest(input),signal);
  signal.throwIfAborted();
  if (result.error) return fail(ERRORS.has(result.error) ? result.error : 'network');
  const login = input.path === '/auth/login', refresh = input.path === '/auth/refresh';
  const authFailure = () => fail(login ? 'loginFailed' : 'expired');
  if (result.status === 429) return fail('rateLimited');
  if (result.status === 401 || ((login || refresh) && [400,403].includes(result.status))) return authFailure();
  if (!(result.status >= 200 && result.status < 300)) return fail('platform');
  let data;
  try { data = JSON.parse(result.body); } catch { return fail('platform'); }
  if (!object(data)) return fail('platform');
  if (Object.hasOwn(data,'code')) {
    const code = data.code;
    if ([429,'429','RATE_LIMITED'].includes(code)) return fail('rateLimited');
    if ([401,'401','UNAUTHORIZED','TOKEN_EXPIRED','INVALID_REFRESH_TOKEN','REFRESH_TOKEN_EXPIRED','INVALID_CREDENTIALS'].includes(code)) return authFailure();
    if (code !== 0) return login || (refresh && [400,403,'400','403','FORBIDDEN'].includes(code)) ? authFailure() : fail('platform');
    data = data.data;
  }
  return object(data) ? {data} : fail('platform');
}

function grant(base, data, oldRefresh = '') {
  if (!token(data.access_token) || (data.refresh_token && !token(data.refresh_token))) return null;
  return {base,access:data.access_token,refresh:data.refresh_token || oldRefresh};
}
const saved = ({base,access,refresh}) => ({kind:'grant',payload:{base,access,refresh}});

// Serialize state changes, not the dashboard's concurrent reads. Session IDs
// identify generations only; the owner check applies separately to every RPC.
class Accounts {
  constructor(store) {
    this.store = store;
    this.queue = Promise.resolve();
    this.current = null;
    this.loaded = false;
    this.pending = null;
  }
  exclusive(fn) {
    const result = this.queue.then(fn);
    this.queue = result.catch(() => {});
    return result;
  }
  replace(auth, remember) {
    this.current?.lifetime.abort();
    this.current = auth ? {...auth,remember,session:randomUUID(),lifetime:new AbortController()} : null;
    this.loaded = true;
  }
  status() {
    const a = this.current;
    return {connected:!!a,base:a?.base ?? '',remember:!!a?.remember,session:a?.session ?? ''};
  }
  async restore() {
    if (this.loaded) return;
    const record = await this.store.readRecord(KEY);
    if (!record) return this.replace(null);
    const a = record.payload;
    if (record.kind !== 'grant' || !object(a) || !token(a.access) || (a.refresh !== '' && !token(a.refresh)) || canonicalBase(a.base) !== a.base) throw Error('storage');
    this.replace({base:a.base,access:a.access,refresh:a.refresh},true);
  }
  async login(x, signal) {
    this.pending?.abort();
    const pending = this.pending = new AbortController();
    const active = AbortSignal.any([signal,pending.signal]);
    try {
      let auth;
      if (x.token) auth = {base:x.base,access:x.token,refresh:''};
      else {
        const reply = await call({base:x.base,path:'/auth/login',body:{email:x.email,password:x.password}},active);
        if (reply.error) return reply;
        auth = grant(x.base,reply.data);
        if (!auth) return fail('extraAuth');
      }
      const verify = () => call({base:x.base,path:'/auth/me',token:auth.access},active);
      let verified = await verify();
      if (verified.error === 'expired' && auth.refresh) {
        const reply = await call({base:x.base,path:'/auth/refresh',body:{refresh_token:auth.refresh}},active);
        if (reply.error) return reply.error === 'expired' ? fail('loginFailed') : reply;
        auth = grant(x.base,reply.data,auth.refresh);
        if (!auth) return fail('loginFailed');
        verified = await verify();
      }
      if (verified.error) return verified.error === 'expired' ? fail('loginFailed') : verified;
      const profile = verified.data.user ?? verified.data;
      if (!object(profile) || !['id','username','name','display_name','email','balance'].some(k => text(profile[k]) || Number.isFinite(profile[k]))) return fail('loginFailed');
      return await this.exclusive(async () => {
        if (active.aborted) return fail(pending.signal.aborted ? 'changed' : 'timeout');
        try {
          if (x.remember) await this.store.modifyRecord(KEY, async () => { active.throwIfAborted(); return saved(auth); });
          else if (this.current?.remember) await this.store.deleteRecord(KEY);
        } catch { return fail(active.aborted ? 'timeout' : 'storage'); }
        this.replace(auth,x.remember);
        return this.status();
      });
    } catch { return fail(pending.signal.aborted ? 'changed' : signal.aborted ? 'timeout' : 'network'); }
    finally { if (this.pending === pending) this.pending = null; }
  }
  async clear(a) {
    if (this.current !== a) return fail('changed');
    if (a.remember) {
      try {
        const stored = await this.store.readRecord(KEY);
        if (stored && !matches(stored,a)) {
          this.replace(null); this.loaded = false;
          return fail('changed');
        }
        await this.store.deleteRecord(KEY);
      } catch { return fail('storage'); }
    }
    this.replace(null);
    return this.status();
  }
  async renew(a, failed) {
    if (a.refreshing) return a.refreshing;
    if (a.access !== failed) return null;
    // Rotation belongs to the account, not a single waiter. Cancelling one
    // reader must not invalidate a replacement token for all other readers.
    const signal = AbortSignal.any([a.lifetime.signal,AbortSignal.timeout(19000)]);
    a.refreshing = (async () => {
      const reply = a.refresh ? await call({base:a.base,path:'/auth/refresh',body:{refresh_token:a.refresh}},signal) : fail('expired');
      if (reply.error && reply.error !== 'expired') return reply;
      const next = reply.data && grant(a.base,reply.data,a.refresh);
      return this.exclusive(async () => {
        if (a !== this.current) return fail('changed');
        if (!next) {
          const cleared = await this.clear(a);
          return cleared.error ? cleared : fail('expired');
        }
        if (a.remember) {
          let matched = false;
          try {
            await this.store.modifyRecord(KEY, async record => {
              if (!matches(record,a) || signal.aborted) return undefined;
              matched = true;
              return saved(next);
            });
          } catch { return fail('storage'); }
          if (!matched) {
            this.replace(null); this.loaded = false;
            return fail('changed');
          }
        }
        Object.assign(a,next);
        return null;
      });
    })().catch(() => fail(a !== this.current ? 'changed' : signal.aborted ? 'timeout' : 'network'))
      .finally(() => { a.refreshing = null; });
    return a.refreshing;
  }
  async get(x, a, signal) {
    const active = AbortSignal.any([a.lifetime.signal,signal]);
    const read = () => call({base:a.base,path:x.path,query:x.query,token:a.access},active);
    try {
      const failed = a.access;
      let result = await read();
      if (result.error === 'expired') {
        const error = await this.renew(a,failed);
        if (error) return error;
        const retry = a.access;
        result = await read();
        if (result.error === 'expired') return this.exclusive(async () => {
          if (a !== this.current || a.access !== retry) return fail('changed');
          const cleared = await this.clear(a);
          return cleared.error ? cleared : fail('expired');
        });
      }
      if (a !== this.current) return fail('changed');
      return result.error ? result : project(x.path,result.data,a);
    } catch { return fail(a !== this.current ? 'changed' : active.aborted ? 'timeout' : 'network'); }
  }
  async run(x, signal) {
    const a = await this.exclusive(async () => { await this.restore(); return this.current; });
    signal.throwIfAborted();
    if (x.action === 'status') return this.status();
    if (x.action === 'login') return this.login(x,signal);
    if (!a || x.session !== a.session) return fail('changed');
    if (x.action === 'get') return this.get(x,a,signal);
    this.pending?.abort();
    return this.exclusive(() => signal.aborted ? fail('timeout') : this.clear(a));
  }
}

class UsageService extends TypertRemoteService {
  constructor(ctx) {
    super(ctx,NS);
    const lifetime = new AbortController();
    this.lifetime = lifetime.signal;
    this.accounts = new Accounts(ctx.credentials);
    ctx.effect(() => () => {
      lifetime.abort(); this.accounts.pending?.abort(); this.accounts.replace(null);
    }, 'cost-meter-mvp: dispose accounts');
  }
  async request(request, signal) {
    if (this.ctx.invocation?.peer?.principal?.kind !== 'owner') return fail('invalid');
    if (!request) return fail('invalid');
    const active = AbortSignal.any([signal,this.lifetime,AbortSignal.timeout(19000)]);
    if (active.aborted) return fail('timeout');
    let onAbort;
    const cancelled = new Promise(resolve => {
      onAbort = () => resolve(fail('timeout'));
      active.addEventListener('abort',onAbort,{once:true});
    });
    try { return await Promise.race([this.accounts.run(request,active),cancelled]); }
    catch { return fail(active.aborted ? 'timeout' : 'storage'); }
    finally { active.removeEventListener('abort',onAbort); }
  }
}
export const inject = ['typert','credentials'];
export function apply(ctx) {
  new UsageService(ctx);
  ctx.typert.register(manifest);
}
function matches(r, a) {
  return r?.kind === 'grant' && r.payload?.base === a.base && r.payload.access === a.access && r.payload.refresh === a.refresh;
}
