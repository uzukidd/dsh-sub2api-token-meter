import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createMeter} from '../store.js';
import {makeBilling} from '../billing.js';
import {defaults,convertedMoney,cleanSettings,billedMoney,compactNumber} from '../preferences.js';
import {meterClient} from '../entry.js';

const now = Date.parse('2026-12-31T16:00:00Z');
const base = 'https://billing.example.test/site';
const billing = makeBilling();
assert.equal(billing.day(now),'2027-01-01');
assert.equal(billing.baseURL(base+'/api/v1/'),base);
for (const value of ['https://user:pw@site.test','https://site.test?foo','file:///path','']) assert.throws(()=>billing.baseURL(value));
assert.equal(convertedMoney(100,defaults),'¥8.0000');
assert.equal(convertedMoney(.001,defaults),'¥0.000080');
assert.equal(convertedMoney(-.0001,defaults),'¥-0.000008');
assert.equal(convertedMoney(0,defaults),'¥0.0000');
assert.equal(convertedMoney(null,defaults),'—');
assert.equal(convertedMoney(1.23445,{rate:'1',symbol:''}),'1.2344');
assert.equal(cleanSettings({}).currencySymbol,'$');
assert.equal(cleanSettings({currencySymbol:' HK$ '}).currencySymbol,'HK$');
assert.equal(billedMoney(12.34),'$12.3400');
assert.equal(billedMoney(12.34,'HK$',true),'HK$12.34');
assert.equal(billedMoney(0,'',true),'0.00');
assert.equal(billedMoney(null,'€',true),'—');
assert.equal(billedMoney(10000,'€',true,'zh-CN'),'€1万');
assert.equal(billedMoney(10000,'€',true,'en-US'),'€10K');
assert.equal(compactNumber(5800000,'zh-CN'),'580万');
assert.equal(compactNumber(5800000,'en-US'),'5.8M');
for (const value of [{rate:''},{rate:'1e-13'},{rate:'-1'},{symbol:'123456789'},{symbol:'\n'},{currencySymbol:'123456789'},{currencySymbol:'\n'},{interval:0},{cacheInterval:1.5}]) assert.throws(()=>cleanSettings(value));
const row = {id:1,created_at:new Date(now).toISOString(),input_tokens:10,cache_read_tokens:40,cache_creation_tokens:50,output_tokens:9999};
const rows = [row,{...row,id:2,created_at:new Date(now-86400000).toISOString(),cache_read_tokens:0},{id:3,created_at:new Date(now-86400001).toISOString()}];
const cache = await billing.cache24h(async()=>({items:rows}),now);
assert.equal(cache.rate,40/160);assert.equal(cache.requests,2);
await assert.rejects(billing.cache24h(async()=>({items:[row],total:2}),now),/incomplete/);
await assert.rejects(billing.cache24h(async()=>({items:[{...row,created_at:'2027-01-01T00:00:00'}]}),now),/incomplete/);
const timeline=Array.from({length:100},(_,i)=>({...row,id:i}));
const pages = [{items:timeline,total:101},{items:[timeline[99],{...row,id:100}],total:102}];
assert.equal((await billing.cache24h(async()=>pages.shift(),now)).requests,101);
console.log('PASS: exact conversion, validation, Shanghai date, weighted cache, pagination and missing fields');

let stored={...defaults,base,proxy:true}, changed, fail=false, session='one', deletionFailure=false;
const calls=[];
const form={getSnapshot:()=>({value:stored,writable:true,revision:4}),subscribe(fn){changed=fn;return ()=>{changed=null;};},async mutate(ops,rev){
  assert.equal(rev,4);
  for(const {path:[key],value} of ops) {assert.ok(Object.hasOwn(stored,key)); stored[key]=value;}
  changed();return true;
}};
const rpc={async request(x) {
  if(x.action==='status') return {ok:true,value:{connected:!!session,session,base,remember:true}};
  if(x.action==='logout') {
    if (deletionFailure) return {ok:true,value:{error:'storage'}};
    session='';return {ok:true,value:{connected:false}};
  }
  assert.equal(x.action,'get'); assert.equal(x.session,session);assert.equal(x.base,undefined); assert.equal(x.token,undefined);
  calls.push(x);
  if(fail && x.path==='/auth/me')return {ok:true,value:{error:'network'}};
  const replies={
    '/auth/me':{user:{username:'name',balance:0}},'/usage/dashboard/stats':{today_actual_cost:10,total_actual_cost:50,today_tokens:1234},
    '/usage/stats':{total_actual_cost:x.query.start_date==='2027-01-01'?10:25},
    '/usage/dashboard/trend':{trend:[{date:'2027-01-01',actual_cost:10},{date:'2026-12-01',actual_cost:4}]},
    '/usage/dashboard/models':{models:[{model:'m',actual_cost:0}]},'/usage':{items:rows,total:rows.length},
  };
  return {ok:true,value:{data:replies[x.path]}};
}};
let opened=0;
const meter=createMeter({rpc,form,clock:()=>now,navigate:()=>opened++});
const snapshot=meter.getSnapshot;
try {
  let panel,sidebar;
  const unsub=meter.subscribe(()=>{panel=snapshot();});meter.subscribe(()=>{sidebar=snapshot();});
  await meter.start();
  assert.equal(panel,sidebar);assert.equal(panel.data.balance,0);assert.equal(panel.data.stats.monthCost,10);assert.equal(panel.data.cache.rate,.25);
  assert.equal(panel.data.period.cost,25);assert.equal(panel.data.trend7.length,1);
  assert.equal(calls.filter(x=>x.path==='/auth/me').length,1);
  const size=calls.length;
  meter.open('settings'); assert.equal(opened,1);assert.equal(panel.section,'settings');
  unsub(); assert.equal(snapshot().connected,true);
  assert.equal(await meter.save({...defaults,rate:'0.125',mode:'minimal',symbol:'HK$',currencySymbol:' US$ ',visible:false}),true);
  assert.equal(sidebar.settings.visible,false);assert.equal(meter.converted(100),'HK$12.5000');assert.equal(calls.length,size);
  assert.equal(stored.currencySymbol,'US$');assert.equal(stored.symbol,'HK$');assert.equal(sidebar.data.stats.todayCost,10);
  await Promise.all([meter.refresh(),meter.refresh()]);
  assert.equal(calls.filter(x=>x.path==='/auth/me').length,2);
  assert.equal(calls.filter(x=>x.query.page_size===100).length,2);
  await meter.range(30);assert.equal(sidebar.days,30);assert.equal(sidebar.data.cache.rate,.25);
  assert.equal(calls.filter(x=>x.query.page_size===100).length,2);
  assert.equal(await meter.save({...defaults,interval:0}),false);
  await meter.refresh();assert.equal(snapshot().settingsError,'invalidSettings');
  fail=true;const before=snapshot().data;
  assert.equal(await meter.refresh(),false);assert.equal(snapshot().data,before);assert.equal(snapshot().error,'network');
  await meter.save(defaults);assert.equal(snapshot().error,'network');assert.equal(snapshot().settingsError,'');
  deletionFailure=true;assert.equal(await meter.logout(),false);assert.equal(snapshot().logoutFailed,true);assert.equal(snapshot().data,null);
  deletionFailure=false;assert.equal(await meter.logout(),true);assert.equal(snapshot().connected,false);
} finally {meter.dispose();}
assert.equal(changed,null);
console.log('PASS: restore, shared updates, preferences, manual request merging, stale and logout retry');

const oldFetch=globalThis.fetch;
const browser=[];
const direct=createMeter({form,clock:()=>now});
try {
  globalThis.fetch=async(url,opts)=>{
    browser.push([url.pathname,opts.method]);
    if(url.pathname==='/api/v1/auth/login') return Response.json({access_token:'in-memory-only'});
    if(url.pathname==='/api/v1/auth/me')return Response.json({username:'local'});
    return Response.json({items:[],trend:[],models:[],total_actual_cost:0});
  };
  await direct.start();
  assert.equal(await direct.login({base:'http://localhost',email:'fixture@example.test',password:'dummy',remember:true,proxy:false}),true);
  assert.deepEqual(browser.slice(0,2),[['/api/v1/auth/login','POST'],['/api/v1/auth/me','GET']]);
  assert.equal(direct.getSnapshot().remember,false);assert.equal(stored.proxy,false);
  assert.doesNotMatch(JSON.stringify([stored,direct.getSnapshot()]),/dummy|in-memory-only/);
  await direct.logout();
} finally {globalThis.fetch=oldFetch;direct.dispose();}
assert.ok(meterClient().inject.includes('configForms'));
const built=readFileSync(new URL('../client.js',import.meta.url),'utf8');
for(const name of ['sidebar.footer.action','plugins.tab','plugins.bundle.config'])assert.ok(built.includes(`insert('${name}'`));
assert.doesNotMatch(built,/localStorage|sessionStorage|@deepseek-ai\/dsh-client-ui-primitives/);
console.log('PASS: browser login is temporary, no secrets in preferences or snapshot');

// Check registration with the installed slot implementation. No DOM or render emulation.
const host = createRequire(join(process.env.DSH_INSTALL_DIR,'package.json'));
const {SlotCore, resolveSlotLabel} = host('@deepseek-ai/dsh-client-ui-slots');
const registry = new SlotCore();
const slots = ['sidebar.footer.action','plugins.tab','plugins.bundle.config'];
const release = registry.register({name:'root',children:Object.fromEntries(slots.map(name=>[name,{kind:name === slots[2]?'keyed':'list',scope:'root'}]))},()=>null);
let bundle, dictionary, revoke, language='zh';
vm.runInNewContext(built,{window:{__ModuleLoader__:{load(b){bundle=b;}}},AbortController,clearTimeout,setTimeout});
const plugin = bundle.factory(name=>{assert.equal(name,'react');return host('react');});
await plugin.apply({
  remote:{async $mount(c){assert.equal(c.descriptors[0].namespace,'costMeterMvp');}},
  get(key){if(key==='remote.costMeterMvp')return rpc;},
  remoteAccess:{whenAccess(action,fn){assert.equal(action,'pluginManager/listBundles');revoke=[...fn()];}},
  slots:{inject(name,fn){assert.ok(slots.includes(name));return fn();},register:(opts,view)=>registry.register(opts,view)},
  configForms:{get(key){assert.equal(key,'cost-meter-mvp');return form;}},
  locale:{register(ns,dict){dictionary=dict;return ()=>{};},bind(){return key=>dictionary[language][key];}},on(){return ()=>{};},
});
for (const name of slots) assert.equal(registry.entries(name).length,1);
assert.equal(resolveSlotLabel(registry.entries('plugins.tab')[0].options.label),'费用统计');
language='en'; assert.equal(resolveSlotLabel(registry.entries('plugins.tab')[0].options.label),'Cost meter');
assert.deepEqual(Object.keys(dictionary.en),Object.keys(dictionary.zh));
assert.equal(dictionary.en.currencySymbol,'Original amount symbol (USD)');
assert.equal(dictionary.zh.currencySymbol,'原始金额符号（USD）');
for (const fn of revoke.reverse()) await fn();
for (const name of slots) assert.equal(registry.entries(name).length,0);
release();
console.log('PASS: compiled factory, installed DSH SlotCore registry, localized labels and unload');
