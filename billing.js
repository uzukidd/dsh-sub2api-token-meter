export function makeBilling() {
  const timezone = 'Asia/Shanghai';
  const date = new Intl.DateTimeFormat('sv-SE', {timeZone:timezone, year:'numeric', month:'2-digit', day:'2-digit'});
  const day = time => date.format(time);
  const number = value => (typeof value === 'number' || (typeof value === 'string' && value.trim())) && Number.isFinite(Number(value)) ? Number(value) : null;
  const count = value => Number.isSafeInteger(number(value)) && Number(value) >= 0 ? Number(value) : null;
  const text = value => typeof value === 'string' && value.trim() ? value : '—';
  const expired = err => ['expired','storage','changed','privateTarget'].includes(err.message);
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  function baseURL(value) {
    const raw = String(value).trim();
    if (raw.length > 2048 || /[\\\s?#]/.test(raw) || !/^https?:\/\//i.test(raw)) throw Error('invalid');
    let url;
    try { url = new URL(raw); } catch { throw Error('invalid'); }
    if (url.username || url.password) throw Error('invalid');
    return url.origin + url.pathname.replace(/\/+$/, '').replace(/\/api\/v1$/, '');
  }

  // Browser mode is explicitly selected for platforms reachable only from the Client.
  // Its grant is private to this closure, never sent to DSH or written to disk.
  async function browserLogin(input, signal) {
    const base = input.base;
    let access = '', renewal = '', refreshing;
    signal.addEventListener('abort', () => { access = ''; renewal = ''; }, {once:true});
    async function request(path, query, body, token) {
      const url = new URL(base + '/api/v1' + path);
      for (const [k,v] of Object.entries(query || {})) url.searchParams.set(k, v);
      const headers = { Accept:'application/json', 'X-User-UI-Request':'1' };
      if (body) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = `Bearer ${token}`;
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(19000)]);
      let response, raw;
      try {
        response = await fetch(url, { method:body ? 'POST':'GET', body:body ? JSON.stringify(body):undefined,
          headers, signal:deadline, credentials:'omit', cache:'no-store', redirect:'error', referrerPolicy:'no-referrer' });
        raw = await response.text();
      } catch { throw Error(deadline.aborted ? 'timeout' : 'browserFailed'); }
      if (response.status === 401) throw Error('expired');
      if (response.status === 429) throw Error('rateLimited');
      if (!response.ok || raw.length > 4194304) throw Error(path === '/auth/login' ? 'loginFailed' : path === '/auth/refresh' && [400,403].includes(response.status) ? 'expired' : 'platform');
      let value;
      try { value = JSON.parse(raw); } catch { throw Error('platform'); }
      if (object(value) && 'code' in value) {
        if ([401,'401','UNAUTHORIZED','TOKEN_EXPIRED'].includes(value.code)) throw Error('expired');
        if (value.code !== 0) throw Error(path === '/auth/login' ? 'loginFailed' : path === '/auth/refresh' ? 'expired' : 'platform');
        value = value.data;
      }
      if (!object(value)) throw Error('platform');
      return value;
    }
    function accept(grant, reason) {
      signal.throwIfAborted();
      if (typeof grant.access_token !== 'string' || !grant.access_token.trim()) throw Error(reason);
      access = grant.access_token.trim();
      if (typeof grant.refresh_token === 'string' && grant.refresh_token) renewal = grant.refresh_token;
    }
    async function get(path, query) {
      const current = access;
      try { return await request(path, query, null, current); }
      catch (err) { if (err.message !== 'expired' || !renewal) throw err; }
      if (access === current) {
        refreshing ??= request('/auth/refresh', null, {refresh_token:renewal}).then(grant => accept(grant,'expired')).finally(() => { refreshing = null; });
        await refreshing;
      }
      return request(path, query, null, access);
    }
    try {
      if (input.token) accept({access_token:input.token}, 'loginFailed');
      else accept(await request('/auth/login', null, {email:input.email,password:input.password}), 'extraAuth');
      await get('/auth/me');
    } catch (err) { throw err.message === 'expired' ? Error('loginFailed') : err; }
    return get;
  }

  async function cache24h(get, now) {
    const start = now - 86400000;
    const query = {start_date:day(start), end_date:day(now), timezone, page_size:100, sort_by:'created_at', sort_order:'desc'};
    const deadline = performance.now() + 30000;
    const seen = new Set();
    let previous = Infinity, unique = 0, initial, input = 0, read = 0, write = 0, requests = 0;
    function valid(ok) { if (!ok) throw Error('incomplete'); }
    function integer(n) { valid(Number.isSafeInteger(n) && n >= 0); return n; }
    for (let page = 1; page <= 200; page++) {
      valid(performance.now() < deadline);
      const result = await get('/usage', {...query,page});
      valid(performance.now() < deadline);
      const rows = result.items;
      valid(Array.isArray(rows) && rows.length <= 100);
      const total = 'total' in result ? integer(result.total) : null;
      valid(total === null || total >= rows.length);
      if (page === 1) initial = total;
      const before = unique;
      let crossed = false;
      for (const r of rows) {
        valid(object(r));
        if (typeof r.id === 'string' || typeof r.id === 'number') {
          if (seen.has(r.id)) continue;
          seen.add(r.id);
        }
        unique++;
        const time = typeof r.created_at === 'string' && /(?:Z|[+-]\d\d:\d\d)$/i.test(r.created_at) ? Date.parse(r.created_at) : NaN;
        valid(Number.isFinite(time) && time <= previous);
        previous = time;
        if (time < start) { crossed = true; continue; }
        if (time > now) continue;
        input += integer(r.input_tokens); read += integer(r.cache_read_tokens); write += integer(r.cache_creation_tokens);
        requests++;
      }
      valid(!rows.length || unique > before);
      const end = (page - 1) * 100 + rows.length;
      if (crossed || rows.length < 100 || (total !== null && end >= total)) {
        valid(crossed || ((initial === null || unique >= initial) && (total === null || end >= total)));
        const denominator = integer(input + read + write);
        return {rate:denominator ? read / denominator : null, input, read, write, requests, error:'', fetchedAt:now};
      }
    }
    throw Error('incomplete');
  }

  async function summary(get, now, days, details, previous) {
    const today = day(now);
    const month = {start_date:today.slice(0,8)+'01', end_date:today, timezone};
    const period = { ...month, start_date:day(now - (days - 1) * 86400000) };
    const warnings = details ? [] : (previous?.warnings || []).filter(x => x !== 'monthly');
    async function optional(key, task) {
      try { return await task; }
      catch (err) { if (expired(err)) throw err; warnings.push(key); return null; }
    }
    const profile = await get('/auth/me');
    const user = object(profile.user) ? profile.user : profile;
    const dash = await get('/usage/dashboard/stats');
    const monthly = await optional('monthly',get('/usage/stats',month));
    const monthCost = number(monthly?.total_actual_cost);
    if (monthly && monthCost === null) warnings.push('monthly');
    const stats = { todayCost:number(dash.today_actual_cost), monthCost, totalCost:number(dash.total_actual_cost),
      todayTokens:count(dash.today_tokens), todayRequests:count(dash.today_requests),
      todayInput:count(dash.today_input_tokens), todayOutput:count(dash.today_output_tokens) };
    const data = { ...previous, account:text(user.username || user.name || user.display_name || user.email),
      balance:number(user.balance), stats, warnings, fetchedAt:new Date(now).toISOString() };
    if (!details) return data;
    async function list(path, params, key) {
      const rows = (await get(path,params))[key];
      if (!Array.isArray(rows) || !rows.every(object)) throw Error('platform');
      return rows;
    }
    const [trend, models, recent, totals] = await Promise.all([
      optional('trendFailed', list('/usage/dashboard/trend', {...period,granularity:'day'},'trend')),
      optional('modelsFailed', list('/usage/dashboard/models',period,'models')),
      optional('recentFailed', list('/usage',{...period,page:1,page_size:20,sort_by:'created_at',sort_order:'desc'},'items')),
      period.start_date === month.start_date ? monthly : optional('periodFailed',get('/usage/stats',period)),
    ]);
    data.period = {cost:number(totals?.total_actual_cost), tokens:count(totals?.total_tokens), requests:count(totals?.total_requests)};
    data.trend = (trend || []).map(r => ({label:text(r.date),cost:number(r.actual_cost)})).sort((a,b)=>a.label.localeCompare(b.label));
    data.trend7 = data.trend.filter(r => r.label.slice(0,10) >= day(now-6*86400000)).slice(-7);
    data.models = (models || []).map(r => ({name:text(r.model),cost:number(r.actual_cost),tokens:count(r.total_tokens),requests:count(r.requests)}))
      .sort((a,b)=>(b.cost ?? -Infinity)-(a.cost ?? -Infinity)).slice(0,8);
    data.recent = (recent || []).slice(0,20).map(r => ({time:text(r.created_at),model:text(r.model),input:count(r.input_tokens),
      output:count(r.output_tokens),read:count(r.cache_read_tokens),write:count(r.cache_creation_tokens),cost:number(r.actual_cost)}));
    return data;
  }
  return { baseURL, browserLogin, cache24h, summary, day, expired };
}
