import { defaults, cleanSettings, convertedMoney } from './preferences.js';
import { makeBilling } from './billing.js';

// One store per Client plugin activation. Slot unmounts never own an account or a polling loop.
export function createMeter({rpc, form, navigate, billing = makeBilling(), clock = Date.now}) {
  const listeners = new Set();
  let state = {ready:false, connected:false, remember:false, base:'', proxy:true, busy:false,
    refreshing:false, logoutFailed:false, settingsError:'', error:'', settings:defaults, days:7, data:null, section:'overview', hostAvailable:!!rpc};
  let current, pending, disposed = false, unsubscribe, timer, restoring, saving = false;
  const update = patch => {
    if (disposed) return;
    state = {...state,...patch};
    for (const fn of listeners) fn();
  };
  const codes = new Set(['privateTarget','network','timeout','expired','loginFailed','extraAuth','invalid','storage',
    'rateLimited','changed','platform','invalidSettings','unavailable','incomplete','browserFailed','saveFailed']);
  const reason = err => codes.has(err?.message) ? err.message : 'network';
  async function remote(input, signal) {
    if (!rpc) throw Error('unavailable');
    const reply = await rpc.request(input, signal);
    signal.throwIfAborted();
    if (!reply?.ok || !reply.value) throw Error('unavailable');
    if (reply.value.error) throw Error(reply.value.error);
    return reply.value;
  }
  function syncSettings() {
    const value = form?.getSnapshot().value;
    if (!value) return;
    try {
      const settings = cleanSettings(value);
      const prefs = current || pending ? {} : {base:value.base ? billing.baseURL(value.base) : '', proxy:value.proxy !== false};
      update({settings, ...prefs});
      schedule();
    } catch { update({error:'invalidSettings'}); }
  }
  async function persist(fields) {
    if (!form) throw Error('saveFailed');
    const {value,writable,revision} = form.getSnapshot();
    const ops = Object.entries(fields).filter(([k,v])=>v !== value?.[k]).map(([k,v])=>({op:'set',path:[k],value:v}));
    if (ops.length && (!writable || !await form.mutate(ops,revision))) throw Error('saveFailed');
  }
  async function save(input) {
    if (saving) return false;
    saving = true;
    try {
      const settings = cleanSettings(input);
      await persist(settings);
      update({settings,settingsError:''}); schedule(); return true;
    } catch (err) { update({settingsError:err.message === 'invalidSettings' ? err.message : 'saveFailed'}); return false; }
    finally { saving = false; }
  }
  function stop() {
    clearTimeout(timer);
    pending?.abort(); pending = null;
    current?.controller.abort(); current = null;
  }
  function reset(error = '') {
    stop();
    update({ready:true,logoutFailed:false,connected:false,remember:false,busy:false,refreshing:false,data:null,section:'overview',error});
  }
  function begin(status, controller, browserGet) {
    const {base,session,remember} = status;
    const get = browserGet || (async (path, query = {}) => (await remote({action:'get',session,path,query},controller.signal)).data);
    const account = {controller,session,get,summaryAt:0,detailsAt:0,cacheAt:0,cache:null};
    current = account;
    pending = null;
    update({ready:true,busy:false,connected:true,proxy:!browserGet,remember,base,data:null,error:'',section:'overview'});
    return account;
  }
  async function restore() {
    if (disposed || state.logoutFailed || pending || state.busy || (current && !state.proxy)) return;
    if (!rpc) { update({ready:true}); return; }
    if (restoring) return restoring;
    const controller = pending = new AbortController();
    restoring = (async () => {
      try {
        const status = await remote({action:'status'}, controller.signal);
        if (pending !== controller) return;
        pending = null;
        if (!status.connected) { reset(); syncSettings(); return; }
        if (current?.session !== status.session) { stop(); begin(status,controller); }
        await refresh();
      } catch (err) {
        if (pending === controller) { pending = null; update({ready:true,error:reason(err)}); }
      } finally { restoring = null; }
    })();
    return restoring;
  }
  async function login(input) {
    if (disposed || state.busy || current || pending) return false;
    const controller = pending = new AbortController();
    update({busy:true,error:''});
    try {
      const base = billing.baseURL(input.base);
      const proxy = input.proxy !== false;
      const remember = proxy && input.remember === true;
      const token = input.token?.trim().replace(/^Bearer[ \t]+/i,'');
      const credentials = token ? {token} : {email:input.email?.trim(), password:input.password};
      if (!token && (!credentials.email || !credentials.password)) throw Error('invalid');
      const status = proxy ? await remote({action:'login',base,remember,...credentials},controller.signal) : {base,remember:false,session:''};
      const direct = proxy ? null : await billing.browserLogin({base,...credentials},controller.signal);
      if (pending !== controller) return false;
      const account = begin(status,controller,direct);
      // Only the normalized address and network choice are non-secret preferences.
      const saved = persist({base,proxy}).then(()=>true,()=>false);
      await refresh();
      if (!await saved && current === account && !state.settingsError) update({settingsError:'saveFailed'});
      return current === account;
    } catch (err) {
      if (pending === controller) { controller.abort(); pending = null; update({busy:false,error:reason(err)}); }
      return false;
    }
  }
  async function logout() {
    if (state.busy || !current) return false;
    const a = current;
    clearTimeout(timer); a.controller.abort();
    const controller = pending = new AbortController();
    update({busy:true,data:null,refreshing:false,error:''});
    try {
      if (a.session) await remote({action:'logout',session:a.session},controller.signal);
      if (pending !== controller) return false;
      reset(); return true;
    } catch (err) {
      if (pending === controller) {
        pending = null;
        // Retain the logout handle for a retry; do not poll while deletion is unconfirmed.
        if (err.message === 'changed') reset('changed');
        else update({busy:false,logoutFailed:true,error:reason(err)});
      }
      return false;
    }
  }
  const alive = a => a && current === a && !disposed && !a.controller.signal.aborted;
  function schedule() {
    clearTimeout(timer);
    const a = current;
    if (!alive(a)) return;
    const due = [];
    if (!a.summaryJob) due.push(a.summaryAt + state.settings.interval * 1000);
    if (!a.cacheJob && state.data) due.push(a.cacheAt + state.settings.cacheInterval * 1000);
    if (!due.length) return;
    timer = setTimeout(() => {
      if (!alive(a)) return;
      const time = clock();
      if (!a.summaryJob && time - a.summaryAt >= state.settings.interval*1000) void load(a,state.days,false);
      if (!a.cacheJob && state.data && time - a.cacheAt >= state.settings.cacheInterval*1000) void cache(a);
      schedule();
    },Math.max(30,Math.min(...due) - clock()));
  }
  function cache(a) {
    if (a.cacheJob) return a.cacheJob;
    a.cacheJob = (async () => {
      try {
        a.cache = await billing.cache24h(a.get,clock());
      } catch (err) {
        if (!alive(a)) return false;
        if (['expired','changed'].includes(err.message)) { reset(reason(err)); return false; }
        a.cache = {rate:null,error:reason(err)};
      } finally {
        a.cacheAt = clock(); a.cacheJob = null;
        if (alive(a)) {
          if (state.data) update({data:{...state.data,cache:a.cache}});
          schedule();
        }
      }
      return !a.cache?.error;
    })();
    return a.cacheJob;
  }
  function load(a, days, force) {
    if (a.summaryJob) return a.summaryJob;
    const now = clock();
    const details = force || !state.data || days !== state.days || now - a.detailsAt >= 60000 || billing.day(now) !== billing.day(a.detailsAt);
    update({refreshing:true});
    a.summaryJob = (async () => {
      try {
        const data = await billing.summary(a.get,now,days,details,state.data);
        if (!alive(a)) return false;
        update({days,data:{...data,cache:a.cache},error:''});
        return true;
      } catch (err) {
        if (alive(a)) {
          if (['expired','changed'].includes(err.message)) reset(reason(err));
          else update({error:reason(err)});
        }
        return false;
      } finally {
        a.summaryJob = null; a.summaryAt = clock();
        if (details) a.detailsAt = a.summaryAt;
        if (alive(a)) { update({refreshing:false}); schedule(); }
      }
    })();
    return a.summaryJob;
  }
  async function refresh() {
    const a = current;
    if (!alive(a)) return false;
    const success = await load(a,state.days,true);
    if (success && alive(a)) await cache(a);
    return success && !!alive(a);
  }
  async function range(days) {
    const a = current;
    if (!alive(a) || ![7,30].includes(days)) return false;
    if (a.summaryJob) await a.summaryJob;
    return alive(a) && (state.days === days || load(a,days,true));
  }
  const select = section => update({section});
  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    getSnapshot: () => state,
    start() { unsubscribe = form?.subscribe(syncSettings); syncSettings(); return restore(); },
    dispose() { disposed = true; stop(); unsubscribe?.(); listeners.clear(); },
    restore, login, logout, save, refresh, range, select,
    open(section = 'overview') { select(section); navigate(); },
    converted: amount => convertedMoney(amount,state.settings),
  };
}
