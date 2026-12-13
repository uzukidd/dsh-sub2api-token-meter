import { billedMoney, compactNumber } from './preferences.js';

export function makeViews(React, store) {
  const h = React.createElement;
  const { useState, useSyncExternalStore } = React;
  const useMeter = () => useSyncExternalStore(store.subscribe, store.getSnapshot);
  const copy = {
    formatLocale: ['zh-CN', 'en-US'], shortTitle: ['费用', 'Cost'],
    logoutFailed: ['退出未完成，凭据可能仍在本机。请重试清除。', 'Sign-out incomplete. Credentials may still be saved. Retry removal.'],
    retryClear: ['重试清除登录', 'Retry removal'],
    layoutHint: ['标准模式显示趋势；极简模式仅显示摘要，悬停可查看完整金额和换算。', 'Standard includes the trend. Hover the minimal summary for full values and conversions.'],
    tab: ['费用统计', 'Cost meter'], overview: ['概览', 'Overview'], settings: ['设置', 'Settings'], cache: ['缓存', 'Cache'],
    connect: ['连接账号', 'Connect account'], disconnect: ['退出并清除登录', 'Sign out and forget'], loading: ['加载中…', 'Loading…'],
    refresh: ['刷新', 'Refresh'], refreshing: ['正在刷新…', 'Refreshing…'], working: ['处理中…', 'Working…'],
    today: ['今日费用', 'Today'], month: ['本月费用', 'Month to date'], balance: ['余额', 'Balance'], tokens: ['今日 Token', 'Tokens today'],
    hit: ['24h 缓存命中率', '24h cache hit'], trend: ['近 7 天趋势', '7-day trend'], total: ['账号累计', 'All time'],
    account: ['账号下所有 API Key · 实际费用 · USD', 'All account API keys · Actual costs · USD'],
    endpoint: ['平台地址', 'Platform URL'], login: ['邮箱登录', 'Email sign-in'], email: ['邮箱', 'Email'], password: ['密码', 'Password'],
    token: ['授权令牌', 'Access token'], tokenNote: ['使用平台为你签发的账号授权令牌，不是模型 API Key。令牌过期后可能需要重新登录。', 'Use an account token issued by your platform, not a model API key. Sign in again if it expires.'],
    proxy: ['使用 DSH 默认代理', 'Use DSH default proxy'], direct: ['浏览器连接', 'Browser connection'],
    proxyHelp: ['仅限公网平台。遵循 DSH 的代理规则；未设置代理或命中 NO_PROXY 时由主机直连。', 'Public platforms only. The Host connects directly when DSH has no proxy or NO_PROXY matches.'],
    directHelp: ['平台需允许浏览器跨域请求。此模式不能记住登录。', 'The platform must allow cross-origin requests. This mode cannot remember sign-in.'],
    hostOff: ['主机通道不可用。可取消勾选，改用浏览器连接。', 'Host unavailable. Uncheck to use the browser instead.'],
    remember: ['记住登录状态', 'Remember sign-in'], remembered: ['已记住登录', 'Sign-in remembered'],
    storageNote: ['不保存密码。勾选后会将令牌写入 DSH 本地凭据文件，该文件不是加密保险箱。', 'Passwords are never saved. Remembering sign-in stores tokens in the local DSH credentials file, not an encrypted vault.'],
    insecure: ['HTTP 不会加密登录信息，建议改用 HTTPS。', 'HTTP sends credentials without encryption. Use HTTPS instead.'],
    sidebar: ['侧边栏', 'Sidebar'], visible: ['显示费用卡片', 'Show cost card'], mode: ['显示模式', 'Layout'], standard: ['标准', 'Standard'], compact: ['精简', 'Compact'], minimal: ['极简', 'Minimal'],
    currency: ['货币显示', 'Currency display'], currencySymbol: ['原始金额符号（USD）', 'Original amount symbol (USD)'],
    currencyHint: ['最多 8 个字符，留空不显示符号。此项仅改显示，不进行换算，原始账单仍以 USD 计。', 'Up to 8 characters. Leave blank for no symbol. This does not convert amounts; the original bill is still in USD.'],
    currencyPreview: ['显示示例', 'Preview'],
    conversion: ['金额换算', 'Conversion'], convert: ['显示换算金额', 'Show converted amounts'], rate: ['换算倍率', 'Multiplier'], symbol: ['换算金额符号', 'Converted amount symbol'],
    rateHint: ['USD × 自定义倍率，仅用于显示。倍率可填 0 或 10⁻¹² 至 10¹²；符号最多 8 个字符，可留空。', 'USD × multiplier, for display only. Enter 0 or 10⁻¹² to 10¹². The symbol can be blank or up to 8 characters.'],
    tokenUnit: ['Token', 'tokens'],
    schedule: ['自动刷新', 'Auto-refresh'], interval: ['费用间隔（秒）', 'Costs (seconds)'], cacheInterval: ['缓存间隔（秒）', 'Cache (seconds)'],
    intervalHint: ['请输入 1 至 86400 的整数。缓存统计需要分页查询，建议间隔至少 60 秒。', 'Enter whole seconds from 1 to 86400. Cache queries use pagination; allow at least 60 seconds if possible.'],
    save: ['保存设置', 'Save settings'], saved: ['已保存', 'Saved'], cancel: ['取消', 'Cancel'],
    period: ['时段费用', 'Period cost'], periodTokens: ['时段 Token', 'Period tokens'], requests: ['请求数', 'Requests'],
    seven: ['近 7 天', '7 days'], thirty: ['近 30 天', '30 days'], dates: ['北京时间', 'Asia/Shanghai'],
    daily: ['每日费用', 'Daily cost'], amounts: ['查看每日金额', 'View daily amounts'], ranking: ['模型费用排行', 'Cost by model'], recent: ['最近请求（最多 20 条）', 'Recent requests (up to 20)'],
    model: ['模型', 'Model'], time: ['时间', 'Time'], cost: ['费用', 'Cost'], input: ['普通输入', 'Uncached input'], output: ['输出', 'Output'], read: ['缓存读取', 'Cache read'], write: ['缓存写入', 'Cache write'],
    formula: ['近 24 小时缓存读取 Token ÷（普通输入 + 缓存读取 + 缓存写入）。按 Token 总数加权，输出不参与计算。', 'Rolling 24h: cache reads ÷ (uncached input + cache reads + cache writes), weighted by token count. Output is excluded.'],
    empty: ['暂无数据', 'No data'], last: ['更新于', 'Updated'], stale: ['上次数据', 'Last known data'],
    privateTarget: ['主机仅允许公网地址。可信内网平台可改用浏览器连接。', 'The Host only accepts public targets. Use browser mode for a trusted private platform.'],
    network: ['请求失败，请检查平台地址、网络和代理。', 'Request failed. Check the platform URL, network and proxy.'], timeout: ['请求超时，请稍后重试。', 'Request timed out. Try again.'],
    expired: ['登录已过期，请重新连接。', 'Sign-in expired. Please reconnect.'], loginFailed: ['登录失败，请检查账号信息。', 'Sign-in failed. Check your credentials.'],
    extraAuth: ['平台要求额外验证，请在平台完成授权。', 'Additional verification is required on the platform.'], invalid: ['平台返回的数据无效。', 'Invalid platform response.'],
    storage: ['无法访问 DSH 凭据文件，请检查权限。', 'Cannot access DSH credentials. Check permissions.'], rateLimited: ['请求过于频繁，请稍后重试。', 'Rate limited. Try again later.'],
    changed: ['连接已变更，请重新确认。', 'The connection changed. Check it again.'], platform: ['请检查平台地址及接口是否正确。', 'Check the platform URL and API.'],
    invalidSettings: ['设置无效，请检查倍率、符号和刷新间隔。', 'Check the multiplier, symbol and refresh intervals.'], unavailable: ['服务暂不可用，请稍后重试。', 'Service unavailable. Try again later.'],
    incomplete: ['缓存数据不完整，无法计算准确命中率。', 'Incomplete cache data. An exact rate is unavailable.'], monthly: ['本月费用暂不可用。', 'Monthly cost unavailable.'],
    modelsFailed: ['模型排行暂不可用。', 'Model ranking unavailable.'], trendFailed: ['费用趋势暂不可用。', 'Trend unavailable.'], recentFailed: ['请求明细暂不可用。', 'Recent requests unavailable.'], periodFailed: ['时段汇总暂不可用。', 'Period totals unavailable.'],
    browserFailed: ['浏览器连接失败，请检查跨域许可或改用 DSH 通道。', 'Browser request failed. Check CORS or use the DSH Host.'], saveFailed: ['保存失败，请重试。', 'Could not save. Try again.'],
  };
  const dict = { zh: {}, en: {} };
  for (const [key, [zh, en]] of Object.entries(copy)) { dict.zh[key] = zh; dict.en[key] = en; }
  const reason = (t, key) => t(Object.hasOwn(copy, key) ? key : 'unavailable');
  const css = `
    .dcm3{--ink:var(--dsw-alias-label-primary);--sub:var(--dsw-alias-label-secondary);--accent:var(--dsw-alias-state-business-primary);--line:var(--dsw-alias-border-l4);--sheet:var(--dsw-alias-settings-card-fill);--hover:var(--dsw-alias-interactive-bg-hover);--warn:var(--dsw-alias-state-warn-primary,var(--ink));--tint:color-mix(in srgb,var(--accent) 10%,transparent);color:var(--ink);font:inherit;font-size:13px;line-height:1.5;min-width:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;-webkit-app-region:no-drag}
    .dcm3,.dcm3 *{box-sizing:border-box}.dcm3 :is(button,input,select){font:inherit;color:inherit;min-width:0;margin:0}
    .dcm3 button{display:inline-flex;gap:5px;align-items:center;justify-content:center;min-height:28px;padding:4px 9px;background:transparent;border:0;border-radius:8px;cursor:pointer;line-height:1.35}
    .dcm3 button:enabled:hover,.dcm3 summary:hover{background:var(--hover)}.dcm3 button[aria-pressed=true]{color:var(--accent);background:var(--tint);font-weight:600}
    .dcm3 button.primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);padding:8px 16px;font-weight:600}.dcm3 button.primary:enabled:hover{background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-button-primary-fill))}
    .dcm3 :disabled{opacity:.52;cursor:default}.dcm3 :focus-visible{outline:2px solid var(--accent);outline-offset:-2px}.dcm3 svg{flex:none;display:block}
    .dcm3 .row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.dcm3 .push{margin-inline-start:auto}.dcm3 .grow{flex:1;min-width:0}
    .dcm3 .note,.dcm3 small{font-size:12px;color:var(--sub);font-weight:400}.dcm3 .warning{color:var(--warn);font-size:12px}.dcm3 .accent{color:var(--accent)}
    .dcm3 .clip{display:block;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:100%}.dcm3 .line{height:1px;background:var(--line)}
    .dcm3.foot{--dcm3-item-inset:5px;--dcm3-row-inset:var(--dsh-sidebar-row-padding,12px);flex:1 1 auto;min-width:0;width:auto;max-width:100%;padding-block:3px;padding-inline:max(0px,calc(var(--dcm3-row-inset) - var(--dcm3-item-inset)));font-size:12px;container-type:inline-size}.dcm3.rail{flex:1 1 auto;min-width:0;width:36px;margin:auto;display:flex;align-items:center;justify-content:center}.dcm3.rail button{width:36px;max-width:100%;height:36px;padding:0;border-radius:12px}
    .dcm3 .card{background:transparent;padding-block:5px;min-width:0}
    .dcm3 .top{display:flex;align-items:center;gap:1px;min-width:0}.dcm3 .top button{min-height:25px;padding:3px 5px}.dcm3 .top .grow{justify-content:flex-start;text-align:left;font-weight:600}
    .dcm3 .values{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px}.dcm3 .values>*:last-child:nth-child(odd){grid-column:1/-1}
    .dcm3 .metric{flex-direction:column;align-items:flex-start;text-align:left;gap:1px;padding:4px 5px;min-width:0}.dcm3 .metric strong{font-size:15px;font-weight:600;letter-spacing:-.025em}.dcm3 .metric small{font-size:11px}
    .dcm3 .chartBtn{width:100%;padding:2px 4px;display:block}.dcm3 .compact{padding-block:3px}.dcm3 .compact .metric{padding-block:2px;gap:0}.dcm3 .compact .metric strong{font-size:13px}
    .dcm3 .minimal{display:flex;align-items:center;gap:1px;padding-block:2px;border:0}.dcm3 .minimal button{padding:3px;min-height:26px}.dcm3 .minimal .mini{flex:1;white-space:nowrap;justify-content:flex-start;font-size:11px}
    .dcm3.foot :is(.top .grow,.metric,.chartBtn,.minimal .mini,.narrow,.card > .warning){padding-inline:var(--dcm3-item-inset)}
    .dcm3 .panelBox{display:grid;gap:12px;padding:15px;border:1px solid var(--line);border-radius:12px;background:var(--sheet);min-width:0}
    .dcm3.panel{max-width:960px;margin:0 auto;padding:12px 0 24px;display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}.dcm3.panel h2,.dcm3.panel h3{margin:0;font-size:15px;font-weight:600;line-height:1.4}.dcm3.panel h2{font-size:19px}
    .dcm3 .group{display:flex;flex-wrap:wrap;gap:2px;padding:2px;border:1px solid var(--line);border-radius:10px;width:fit-content;max-width:100%}
    .dcm3 .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px}
    .dcm3 .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:8px}.dcm3 .stats .metric{padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--sheet);display:flex;line-height:1.5}.dcm3 .stats .metric strong{font-size:19px}.dcm3 .stats button.metric{background:var(--tint)}.dcm3 .stats button.metric:hover{border-color:var(--accent)}
    .dcm3 .field{display:grid;gap:5px;min-width:0}.dcm3 .field :is(input,select){width:100%;padding:7px 9px;border-radius:8px;border:1px solid var(--line);background:var(--dsw-alias-bg-base)}
    .dcm3 .check{display:flex;gap:8px;align-items:center;cursor:pointer;width:fit-content}.dcm3 .check input{accent-color:var(--accent);width:15px;height:15px;flex:none;cursor:inherit}.dcm3 .check:has(input:disabled){color:var(--sub);cursor:default}
    .dcm3 .tableWrap{overflow:auto;min-width:0;max-height:360px}.dcm3 table{width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap}.dcm3 :is(th,td){padding:7px 9px;text-align:right;border-bottom:1px solid var(--line)}.dcm3 :is(th,td):first-child{text-align:left}.dcm3 th{font-weight:500;color:var(--sub);background:var(--sheet);position:sticky;top:0}.dcm3 tbody tr:hover{background:var(--hover)}
    .dcm3 summary{cursor:pointer;color:var(--sub);font-size:12px;border-radius:6px;padding:4px}.dcm3 .rank{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;align-items:center}.dcm3 .track{height:5px;grid-column:1/-1;background:var(--hover);border-radius:6px;overflow:hidden}.dcm3 .track>div{height:100%;background:var(--accent);border-radius:inherit}
    .dcm3 .narrow{display:none}
    @container (max-width:185px){.dcm3 .metric strong{font-size:12px}.dcm3 .card{padding-block:3px}.dcm3 .top button{padding-block:3px}}
    @container (max-width:132px){.dcm3 .values{grid-template-columns:minmax(0,1fr)}.dcm3 .values .metric{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px;align-items:center;min-height:22px;padding-block:2px}.dcm3 .metric small:nth-child(3),.dcm3 .minimal button.accent,.dcm3 .chartBtn{display:none}}
    @container (max-width:100px){.dcm3 .card{display:none}.dcm3 .narrow{display:flex;justify-content:flex-start;width:100%;padding-block:2px;font-size:11px;gap:1px}}
    @media (max-height:560px){.dcm3.foot .chartBtn{display:none}.dcm3.foot .metric{padding-block:1px}}
  `;
  const style = () => h('style', null, css);
  const icons = {
    meter: 'M4 19V12M10 19V8M16 19V13M22 19V5M3 7L10 3L16 8L22 2',
    refresh: 'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
    settings: 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h5m4 0h9M8 4v4m10 2v4M8 16v4',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
  };
  const icon = (id, size = 16) => h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: icons[id] }));
  const button = (label, click, children, props = {}) => h('button', { type: 'button', title: label, 'aria-label': label, onClick: click, ...props }, children);
  const row = (...children) => h('div', { className: 'row' }, ...children);
  const muted = text => h('span', { className: 'note' }, text);
  const box = (...children) => h('section', { className: 'panelBox' }, ...children);
  const heading = label => h('h3', null, label);
  const count = (t, n) => Number.isFinite(n) ? n.toLocaleString(t('formatLocale')) : '—';
  const short = (t, n) => compactNumber(n, t('formatLocale'));
  const pct = n => Number.isFinite(n) ? `${(100 * n).toFixed(1)}%` : '—';
  const money = (t, settings, n, small = false) => billedMoney(n, settings.currencySymbol, small, t('formatLocale'));
  const clocks = Object.fromEntries(['zh-CN', 'en-US'].map(locale => [locale, new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  })]));
  const stamp = (t, value) => value && Number.isFinite(Date.parse(value)) ? clocks[t('formatLocale')].format(new Date(value)) : '—';
  const metricKeys = ['today', 'month', 'tokens', 'cache', 'balance'];
  const metricLabel = (t, key) => t(key === 'cache' ? 'hit' : key);
  function metric(t, state, key, small = false) {
    const data = state.data, stats = data?.stats;
    const amount = { today: stats?.todayCost, month: stats?.monthCost, balance: data?.balance ?? stats?.balance, total: stats?.totalCost }[key];
    const value = key === 'cache' ? pct(data?.cache?.rate) : key === 'tokens' ? short(t, stats?.todayTokens) : money(t, state.settings, amount, small);
    const extra = state.settings.convert && Number.isFinite(amount) && (key === 'today' || key === 'month') ? store.converted(amount) : '';
    const label = metricLabel(t, key);
    const full = key === 'tokens' ? count(t, stats?.todayTokens) : Number.isFinite(amount) ? `${money(t, state.settings, amount)} USD` : value;
    const title = `${label} · ${full}${extra ? ' · ' + extra : ''}`;
    return { label, value, extra, title, key };
  }
  function tile(item, click) {
    const { key, label, title, value, extra } = item;
    return h(click ? 'button' : 'div', { key, title, className: 'metric', ...(click ? { type: 'button', onClick: click, 'aria-label': title } : {}) },
      h('small', { className: 'clip' }, label), h('strong', { className: key === 'cache' ? 'clip accent' : 'clip' }, value),
      extra && h('small', { className: 'clip' }, extra));
  }
  function graph(t, settings, series, mini = false) {
    const amount = n => money(t, settings, n);
    const values = series.map(x => x.cost).filter(Number.isFinite);
    if (!values.length) return mini ? null : muted(t('empty'));
    const low = Math.min(0, ...values), high = Math.max(0, ...values);
    const w = mini ? 260 : 660, height = mini ? 32 : 124;
    const y = n => height - 4 - (n - low) * (height - 8) / (high - low || 1);
    const x = i => series.length === 1 ? w / 2 : 4 + (w - 8) * i / (series.length - 1);
    const summary = series.map(r => `${r.label}: ${amount(r.cost)}`).join(' · ');
    let line = '';
    series.forEach((r, i) => {
      if (Number.isFinite(r.cost)) line += `${Number.isFinite(series[i - 1]?.cost) ? 'L' : 'M'}${x(i)} ${y(r.cost)} `;
    });
    return h('svg', { role: 'img', 'aria-label': summary, className: 'accent', viewBox: `0 0 ${w} ${height}`, width: '100%', height, preserveAspectRatio: 'none' },
      !mini && [0, .5, 1].map(k => h('path', { key: k, d: `M0 ${y(low + k * (high - low))}H${w}`, stroke: 'var(--line)', strokeDasharray: '4 4' })),
      values.length === series.length && h('path', { d: `${line}L${x(series.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`, fill: 'currentColor', opacity: .09 }),
      h('path', { d: line, stroke: 'currentColor', strokeWidth: mini ? 1.6 : 2, vectorEffect: 'non-scaling-stroke', fill: 'none', strokeLinejoin: 'round' }),
      series.map((r, i) => Number.isFinite(r.cost) && h('circle', { key: i, cx: x(i), cy: y(r.cost), r: mini ? 1.75 : 3, fill: 'currentColor' }, h('title', null, `${r.label} · ${amount(r.cost)}`))));
  }
  function Footer({ wide, t }) {
    const s = useMeter(), cfg = s.settings;
    if (!cfg.visible) return null;
    const show = () => store.open('overview'), cache = () => store.open('cache');
    const simple = cfg.mode === 'minimal', compact = cfg.mode === 'compact';
    const list = s.connected && s.data ? metricKeys.filter(k => cfg[k]).map(k => metric(t, s, k, compact || simple)) : [];
    const notice = s.logoutFailed ? 'logoutFailed' : s.error || s.settingsError || s.data?.cache?.error || s.data?.warnings?.[0];
    const status = !s.ready ? t('loading') : !s.connected ? `${t('tab')} · ${t('connect')}` : s.refreshing && !s.data ? t('refreshing') : t('tab');
    const summary = [t('tab'), ...list.map(m => m.title), !list.length && status, notice && reason(t, notice)].filter(Boolean).join('\n');
    const gear = button(t('settings'), () => store.open('settings'), icon('settings'));
    const refresh = s.connected && button(t(s.refreshing ? 'refreshing' : 'refresh'), () => store.refresh(), icon('refresh', 15), { disabled: s.busy || s.logoutFailed || s.refreshing });
    if (!wide) {
      const mark = h('span', { className: notice ? 'warning' : 'accent' }, icon('meter', 18));
      return h('div', { className: 'dcm3 rail' }, style(), button(summary, show, mark));
    }
    const series = s.data?.trend7 || (s.days === 7 ? s.data?.trend : null);
    const spark = cfg.trend && series?.length && s.connected && !simple && !compact ? graph(t, cfg, series, true) : null;
    const title = h('div', { className: 'top' }, button(summary, show, h('span', { className: 'clip' }, status), { className: 'grow' }), refresh, gear);
    return h('div', { className: 'dcm3 foot' }, style(),
      button(summary, show, h('span', { className:'clip' }, notice ? '! ' : '', list[0]?.value ?? t('shortTitle')), {className:'narrow'}),
      simple && list.length ? h('div', { className: 'card minimal' },
        button(summary, show, h('span', { className: 'clip' }, notice ? '! ' : '', list.filter(m => m.key !== 'cache').map(m => m.value).join(' · ') || t('tab')), { className: 'mini' }),
        cfg.cache && button(t('hit'), cache, pct(s.data.cache?.rate), { className: 'accent' }), refresh, gear)
        : h('div', { className: `card ${compact ? 'compact' : ''}` }, title,
          list.length > 0 && h('div', { className: 'values' }, list.map(m => tile(m, m.key === 'cache' ? cache : show))),
          spark ? button(t('trend'), show, spark, { className: 'chartBtn' }) : null,
          notice && h('div', { className: 'clip warning', title: reason(t, notice) }, reason(t, notice))));
  }
  function group(items, selected, pick, disabled = false) {
    return h('div', { className: 'group' }, items.map(([key, label]) => button(label, () => pick(key), label, { key, disabled, 'aria-pressed': selected === key })));
  }
  const field = (label, value, set, props = {}) => h('label', { className: 'field' }, label,
    h('input', { value, onChange: e => set(e.target.value), ...props }));
  const check = (label, checked, set, disabled = false) => h('label', { className: 'check', key: label },
    h('input', { type: 'checkbox', checked, onChange: e => set(e.target.checked), disabled }), label);
  function Login({ s, t }) {
    const [base, setBase] = useState(s.base || '');
    const [proxy, setProxy] = useState(s.proxy !== false);
    const [remember, setRemember] = useState(false);
    const [kind, setKind] = useState('login');
    const [email, setEmail] = useState('');
    const [secret, setSecret] = useState('');
    const blocked = s.busy || (proxy && !s.hostAvailable);
    const submit = event => {
      event.preventDefault();
      if (blocked) return;
      const auth = kind === 'login' ? { email: email.trim(), password: secret } : { token: secret.trim() };
      setSecret('');
      store.login({ base: base.trim(), proxy, remember: proxy && remember, ...auth });
    };
    return h('form', { className: 'panelBox', onSubmit: submit }, heading(t('connect')),
      field(t('endpoint'), base, setBase, { type: 'url', required: true, disabled: s.busy, placeholder: 'https://example.com', autoComplete: 'url' }),
      /^http:/i.test(base.trim()) && h('span', { className: 'warning' }, t('insecure')),
      group([['login', t('login')], ['token', t('token')]], kind, k => { if (k !== kind) { setKind(k); setSecret(''); } }, s.busy),
      h('div', { className: 'grid' },
        kind === 'login' && field(t('email'), email, setEmail, { type: 'email', autoComplete: 'username', required: true, disabled: s.busy }),
        field(t(kind === 'login' ? 'password' : 'token'), secret, setSecret, { key: kind, type: 'password', autoComplete: kind === 'login' ? 'current-password' : 'off', required: true, disabled: s.busy })),
      kind === 'token' && muted(t('tokenNote')),
      check(t('proxy'), proxy, value => { setProxy(value); if (!value) setRemember(false); }, s.busy),
      muted(t(!proxy ? 'directHelp' : s.hostAvailable ? 'proxyHelp' : 'hostOff')),
      check(t('remember'), remember, setRemember, blocked || !proxy), muted(t('storageNote')),
      row(h('button', { className: 'primary', type: 'submit', disabled: blocked }, t(s.busy ? 'working' : 'connect'))));
  }
  function Settings({ s, t }) {
    const [draft, setDraft] = useState(s.settings);
    const [saved, setSaved] = useState(false);
    const [saving, setSaving] = useState(false);
    const change = key => value => { setDraft(prev => ({ ...prev, [key]: value })); setSaved(false); };
    const toggle = key => check(metricLabel(t, key), draft[key], change(key), s.busy);
    const seconds = key => field(t(key), draft[key], change(key), { type: 'number', min: 1, max: 86400, step: 1, required: true, disabled: s.busy });
    const save = async event => {
      event.preventDefault();
      if (s.busy || saving) return;
      setSaving(true); setSaved(false);
      const ok = await store.save({ ...draft, interval: Number(draft.interval), cacheInterval: Number(draft.cacheInterval) });
      setSaving(false);
      if (ok) { setDraft(store.getSnapshot().settings); setSaved(true); }
    };
    return h('form', { className: 'panelBox', onSubmit: save }, heading(t('sidebar')), toggle('visible'),
      group(['standard', 'compact', 'minimal'].map(k => [k, t(k)]), draft.mode, change('mode'), s.busy), muted(t('layoutHint')),
      h('div', { className: 'grid' }, [...metricKeys, 'trend'].map(toggle)),
      h('div', { className: 'line' }), heading(t('currency')),
      h('div', { className: 'grid' }, field(t('currencySymbol'), draft.currencySymbol, change('currencySymbol'), {
        disabled: s.busy, autoComplete: 'off', placeholder: '$',
      })),
      muted(t('currencyHint')), muted(`${t('currencyPreview')}: ${billedMoney(12.34, draft.currencySymbol.trim(), true, t('formatLocale'))}`),
      heading(t('conversion')), toggle('convert'),
      draft.convert && h('div', { className: 'grid' },
        field(t('rate'), draft.rate, change('rate'), { type: 'number', required: true, step: 'any', min: 0, max: 1e12, disabled: s.busy }),
        field(t('symbol'), draft.symbol, change('symbol'), { disabled: s.busy })),
      draft.convert && muted(t('rateHint')),
      h('div', { className: 'line' }), heading(t('schedule')), h('div', { className: 'grid' }, seconds('interval'), seconds('cacheInterval')), muted(t('intervalHint')),
      row(h('button', { type: 'submit', className: 'primary', disabled: s.busy || saving }, t(s.busy || saving ? 'working' : 'save')),
        button(t('cancel'), () => store.select('overview'), t('cancel'), { disabled: s.busy }),
        saved && h('span', { role: 'status', className: 'accent' }, t('saved'))));
  }
  function table(headers, rows, t) {
    if (!rows.length) return muted(t('empty'));
    return h('div', { className: 'tableWrap', tabIndex: 0 }, h('table', null,
      h('thead', null, h('tr', null, headers.map(key => h('th', { key, scope: 'col' }, t(key))))),
      h('tbody', null, rows.map((cells, i) => h('tr', { key: i }, cells.map((value, j) => h('td', { key: j }, value)))))));
  }
  function Overview({ s, t }) {
    const { data: d } = s, { models = [], trend = [], period = {}, recent = [] } = d;
    const amount = n => money(t, s.settings, n);
    const max = Math.max(0, ...models.map(m => m.cost).filter(Number.isFinite));
    const ratio = m => m.cost > 0 && max ? m.cost / max * 100 : 0;
    return h(React.Fragment, null,
      h('div', { className: 'stats' }, [...metricKeys.filter(k => k !== 'balance' || s.settings.balance), 'total'].map(key =>
        tile(metric(t, s, key), key === 'cache' ? () => store.select('cache') : undefined))),
      box(row(heading(t('daily')), h('div', { className: 'push' }, group([[7, t('seven')], [30, t('thirty')]], s.days, n => store.range(n), s.busy || s.refreshing))),
        row(h('strong', null, `${t('period')} ${amount(period.cost)}`), muted(`${t('periodTokens')} ${count(t, period.tokens)} · ${t('requests')} ${count(t, period.requests)}`)), graph(t, s.settings, trend),
        trend.length > 0 && row(muted(trend[0].label), h('span', { className: 'push note' }, trend.at(-1).label)),
        trend.length > 0 && h('details', null, h('summary', null, t('amounts')), table(['time', 'cost'], trend.map(r => [r.label, amount(r.cost)]), t))),
      box(heading(t('ranking')), models.length ? models.map((m, i) => h('div', { key: i, className: 'rank' },
        h('span', { className: 'clip', title: m.name }, m.name), h('strong', null, amount(m.cost)),
        h('div', { className: 'track', 'aria-hidden': true }, h('div', { style: { width: `${ratio(m)}%` } })),
        muted(`${short(t, m.tokens)} ${t('tokenUnit')} · ${t('requests')} ${count(t, m.requests)}`))) : muted(t('empty'))),
      box(row(heading(t('recent')), muted(t('dates'))), table(['time', 'model', 'input', 'output', 'read', 'write', 'cost'],
        recent.slice(0, 20).map(r => [stamp(t, r.time), r.model, count(t, r.input), count(t, r.output), count(t, r.read), count(t, r.write), amount(r.cost)]), t)));
  }
  function Panel({ t }) {
    const s = useMeter(), d = s.connected ? s.data : null;
    const warnings = [...new Set([s.logoutFailed && 'logoutFailed', s.error, s.settingsError, ...(d?.warnings || []), d?.cache?.error].filter(Boolean))];
    const pages = s.connected ? ['overview', 'cache', 'settings'] : ['overview', 'settings'];
    const selected = pages.includes(s.section) ? s.section : 'overview';
    return h('section', { className: 'dcm3 panel', 'aria-label': t('tab') }, style(),
      row(icon('meter', 20), h('h2', null, t('tab')), h('div', { className: 'push' }, group(pages.map(k => [k, t(k)]), selected, key => store.select(key), s.busy))),
      s.connected && row(h('strong', { className: 'grow clip', title: s.base }, d?.account || s.base), muted(t(s.proxy ? 'proxy' : 'direct')), s.remember && muted(t('remembered')),
        button(t('refresh'), () => store.refresh(), h(React.Fragment, null, icon('refresh'), t(s.refreshing ? 'refreshing' : 'refresh')), { disabled: s.busy || s.logoutFailed || s.refreshing }),
        button(t(s.logoutFailed ? 'retryClear' : 'disconnect'), () => store.logout(), t(s.logoutFailed ? 'retryClear' : 'disconnect'), { disabled: s.busy })),
      d && row(muted(t('account')), h('span', { className: 'note push' }, `${t(s.error ? 'stale' : 'last')} ${stamp(t, d.fetchedAt)} · ${t('dates')}`)),
      warnings.length > 0 && h('div', { role: 'alert', className: 'warning' }, warnings.map(k => reason(t, k)).join(' ')),
      !s.ready ? muted(t('loading')) : selected === 'settings' ? h(Settings, { s, t }) : !s.connected ? h(Login, { key: s.base + ':' + s.proxy, s, t }) : !d ? muted(t(s.refreshing || s.busy ? 'loading' : 'empty')) :
        selected === 'cache' ? box(heading(t('hit')), h('h2', { className: 'accent' }, pct(d.cache?.rate)), muted(t('formula')),
          h('div', { className: 'stats' }, ['input', 'read', 'write', 'requests'].map(key => tile({ key, label: t(key), value: count(t, d.cache?.[key]), title: count(t, d.cache?.[key]) }))))
          : h(Overview, { s, t }));
  }
  return { Footer, Panel, dict };
}
