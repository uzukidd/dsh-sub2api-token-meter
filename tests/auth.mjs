// Run in a separate DSH Electron Node process: in-memory grants and no network.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { apply } from '../server.js';
const host = createRequire(join(process.env.DSH_INSTALL_DIR,'package.json'));
const { Context } = host('@deepseek-ai/cordis');
const { TypertRegistry } = host('@deepseek-ai/dsh-typert-registry');
const { TypertGatewayService } = host('@deepseek-ai/dsh-api-gateway');
let record, writes = 0, refreshes = 0, sent = 0, refreshStatus = 200, cancel;
const store = {
  async readRecord() { return structuredClone(record); },
  async modifyRecord(_,fn) {
    const value = await fn(structuredClone(record));
    if (value) { record = structuredClone(value); writes++; }
    return structuredClone(record);
  },
  async deleteRecord() { record = undefined; },
};
function boot() {
  const ctx = new Context();
  new TypertRegistry(ctx);
  ctx.provide('credentials',store);
  ctx.provide('remoteAccess',{decide:()=>({kind:'deny'})});
  const gateway = new TypertGatewayService(ctx,{});
  apply(ctx);
  const peer = {principal:{kind:'owner'},signal:new AbortController().signal};
  return (request,signal) => gateway.invoke({namespace:'costMeterMvp', method:'request', args:{request},signal,peer});
}
const original = globalThis.fetch;
const base = 'https://8.8.8.8/site';
const login = {action:'login',base:base+'/api/v1/',email:'fixture@example.test',password:'password-test',remember:true};
const status = {action:'status'};
const empty = {connected:false,remember:false,base:'',session:''};
const ok = data => Response.json({code:0,data});
const get = (session,path='/usage/stats') => ({action:'get',path,session,query:{}});
const logout = session => ({action:'logout',session});
globalThis.fetch = async (url,opts) => {
  sent++;
  assert.equal(url.origin + '/site',base);
  const path = url.pathname.slice('/site/api/v1'.length);
  if (path === '/auth/login') return ok({access_token:'initial-token',refresh_token:'refresh-one'});
  if (path === '/auth/me') {
    if (opts.headers.Authorization === 'Bearer rejected') return new Response(null,{status:401});
    return ok({user:{username:'fixture',access_token:'private',password:'private',balance:0}});
  }
  if (path === '/auth/refresh') {
    refreshes++;
    await new Promise(resolve=>setImmediate(resolve));
    if (refreshStatus !== 200) return new Response(null,{status:refreshStatus});
    return ok({access_token:'new-token',refresh_token:'refresh-two'});
  }
  if (cancel) return new Promise((_,reject)=>{
    opts.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});
    cancel();
  });
  if (opts.headers.Authorization !== 'Bearer new-token' || refreshStatus !== 200) return Response.json({code:'TOKEN_EXPIRED'});
  if (path === '/usage') return ok({items:[{id:1,model:'new-token',input_tokens:0,api_key:{name:'secret'},created_at:'2026-10-01T00:00:00Z'}],total:1});
  return ok({total_actual_cost:0,total_cost:9,token:'private'});
};
try {
  let rpc = boot();
  assert.deepEqual(await rpc(status),empty);
  assert.deepEqual(await rpc({...login,token:'forbidden'}),{error:'invalid'});
  assert.deepEqual(await rpc({...login,base:'https://127.0.0.1'}),{error:'privateTarget'});
  assert.equal(sent,0);
  const first = await rpc(login);
  assert.deepEqual(first,{base,session:first.session,connected:true,remember:true});
  assert.equal(record.kind,'grant'); assert.ok(!JSON.stringify(record).includes('password-test'));
  assert.deepEqual(await rpc({...get(first.session),base:'https://1.1.1.1'}),{error:'invalid'});
  assert.deepEqual(await rpc(get(first.session,'/auth/login')),{error:'invalid'});
  const batch = await Promise.all(Array.from({length:5},()=>rpc(get(first.session))));
  for (const x of batch) assert.deepEqual(x,{data:{total_actual_cost:0}});
  assert.equal(refreshes,1); assert.equal(writes,2); assert.equal(record.payload.refresh,'refresh-two');
  assert.deepEqual(await rpc(get(first.session,'/auth/me')),{data:{user:{username:'fixture',balance:0}}});
  assert.deepEqual(await rpc(get(first.session,'/usage')),{data:{items:[{id:1,input_tokens:0,created_at:'2026-10-01T00:00:00Z'}],total:1}});
  rpc = boot();
  const second = await rpc(status);
  assert.notEqual(second.session,first.session);
  assert.deepEqual(await rpc(logout(first.session)),{error:'changed'});
  assert.deepEqual(await rpc(get(second.session)),{data:{total_actual_cost:0}});
  refreshStatus = 503;
  assert.deepEqual(await rpc(get(second.session)),{error:'platform'});
  assert.deepEqual(await rpc(status),second);
  refreshStatus = 401;
  assert.deepEqual(await rpc(get(second.session)),{error:'expired'});
  assert.equal(record,undefined);
  assert.deepEqual(await rpc(status),empty);
  const remembered = await rpc({action:'login',base,remember:true,token:'Bearer manual-token'});
  assert.deepEqual(remembered,{base,session:remembered.session,connected:true,remember:true});
  assert.equal(record.payload.access,'manual-token');
  assert.deepEqual(await rpc({action:'login',base,remember:true,token:'rejected'}),{error:'loginFailed'});
  assert.deepEqual(await rpc(status),remembered);
  rpc = boot();
  assert.equal((await rpc(status)).remember,true);
  const manual = await rpc({action:'login',base,remember:false,token:'Bearer manual-token'});
  assert.equal(manual.connected,true); assert.equal(manual.remember,false);
  assert.equal(record,undefined);
  assert.deepEqual(await rpc(get(manual.session)),{error:'expired'});
  assert.deepEqual(await rpc(status),empty);
  refreshStatus = 200;
  const current = await rpc(login);
  const ready = new Promise(resolve=>{cancel=resolve;});
  const pending = rpc(get(current.session));
  await ready;
  assert.deepEqual(await rpc(logout(current.session)),empty);
  assert.deepEqual(await pending,{error:'changed'}); assert.equal(record,undefined);
  console.log('PASS: owner RPC, grant opt-in and restore, generation change, strict paths, safe fields, merged renewal, transient failures, expiry and logout cancellation');
} finally { globalThis.fetch = original; }
