// Run in the installed DSH Electron Node runtime, isolated from the Desktop profile.
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import dns from 'node:dns/promises';
import assert from 'node:assert/strict';
import { apply, Config } from '../plugin.js';
import { clientContract } from '../entry.js';
import { createMeter } from '../store.js';
import { defaults } from '../preferences.js';
const host = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'));
const { Context } = host('@deepseek-ai/cordis');
const { TypertRegistry } = host('@deepseek-ai/dsh-typert-registry');
const { TypertGatewayService } = host('@deepseek-ai/dsh-api-gateway');
const { installProxyFromEnvironment, proxyRouteFor } = host('@deepseek-ai/dsh-http-proxy');
const ctx = new Context();
new TypertRegistry(ctx);
ctx.provide('remoteAccess', { decide: () => ({ kind: 'deny' }) });
ctx.provide('credentials',{readRecord:async()=>undefined,modifyRecord:async()=>assert.fail('unexpected persistent grant'),deleteRecord:async()=>assert.fail('unexpected deletion')});
const gateway = new TypertGatewayService(ctx, {});
assert.ok(Config);
apply(ctx);
const peer = { principal: { kind: 'owner' }, signal: new AbortController().signal };
const invoke = (request, signal, caller = peer) => gateway.invoke({ namespace: 'costMeterMvp', method: 'request', args: { request }, signal, peer: caller });
const sockets = new Set(), tunnels = [], calls = [];
const proxy = createServer((request, response) => {
  // DSH can use an absolute-form HTTP request for a public literal instead of CONNECT.
  if (request.url !== 'http://8.8.8.8/api/v1/usage/stats') return response.writeHead(400).end();
  tunnels.push(new URL(request.url).hostname + ':80');
  platform.emit('request', request, response);
});
// Terminate all requests locally, never forward the test traffic.
const platform = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const url = new URL(req.url, 'http://fixture.test');
  calls.push([req.method, url.pathname, req.headers.host, body]);
  res.setHeader('Connection', 'close');
  res.setHeader('Content-Type', 'application/json');
  if (req.headers.authorization === 'Bearer old') return res.writeHead(401).end();
  const data = {'/api/v1/auth/login':{access_token:'old',refresh_token:'renew'},'/api/v1/auth/refresh':{access_token:'fresh'},'/api/v1/auth/me':{username:'fixture'},'/api/v1/usage/dashboard/stats':{today_actual_cost:0},'/api/v1/usage/stats':{total_actual_cost:1.5},'/api/v1/usage/dashboard/models':{models:[]},'/api/v1/usage/dashboard/trend':{trend:[]},'/api/v1/usage':{items:[],total:0}}[url.pathname];
  res.end(JSON.stringify({code:0,data}));
});
proxy.on('connect', (req, socket) => {
  sockets.add(socket); socket.once('close', () => sockets.delete(socket));
  tunnels.push(req.url);
  socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  platform.emit('connection', socket);
});
proxy.listen(0,'127.0.0.1');
await once(proxy,'listening');
const original = dns.lookup;
const send = globalThis.fetch;
globalThis.fetch = async (...args) => {
  try { return await send(...args); }
  catch (error) { console.error('Test transport:', error.cause?.message || error.message); throw error; }
};
let restore;
try {
  const settings = new Map([['HTTP_PROXY', {value:`http://127.0.0.1:${proxy.address().port}`}], ['NO_PROXY',{value:'excluded.test'}]]);
  restore = await installProxyFromEnvironment(settings, message => { throw Error(message); });
  const base = 'http://fixture.test';
  assert.equal(proxyRouteFor(new URL(base)).proxied, true);
  assert.equal(proxyRouteFor(new URL('http://excluded.test')).proxied, false);
  const fixture = {address:'8.8.8.8',family:4};
  dns.lookup = async name => {
    if (name === 'fixture.test.') return [fixture];
    if (name === 'mixed.test.') return [fixture,{address:'10.0.0.4',family:4}];
    throw Error('Unexpected DNS');
  };
  syncBuiltinESMExports();
  const req = {action:'login',base,token:'fixture-token',remember:false};
  await assert.rejects(invoke(req, undefined, {...peer,principal:{kind:'visitor'}}), {code:'remote-access/denied'});
  assert.equal((await invoke({...req,path:'/admin'})).error,'invalid');
  for (const name of ['localhost','127.0.0.1','10.1.2.3','172.16.0.1','192.168.0.1','169.254.1.1','100.64.0.1','[::1]','[fc00::1]','[::ffff:127.0.0.1]','[fe80::1]','[2001:db8::1]','billing.lan','billing.local','mixed.test']) {
    assert.equal((await invoke({...req,base:`http://${name}`})).error,'privateTarget', name);
  }
  assert.equal(tunnels.length,0);
  console.log('PASS: access checks, invalid endpoint, 15 restricted targets, no outbound connection');
  // Mount the same manifest used by the sidebar and dashboard.
  const client = new Context();
  new TypertRegistry(client);
  client.provide('connection', {interactions:'none', rpc:{open(){},async call(prefix,endpoint,payload,signal) {
    assert.equal(prefix,'/api'); assert.equal(endpoint,'costMeterMvp/request');
    return {ok:true,value:await invoke(structuredClone(payload.args.request),signal)};
  }}});
  host('@deepseek-ai/dsh-api-gateway/client').apply(client);
  const unmount = await client.remote.$mount(clientContract());
  const rpc = client.get('remote.costMeterMvp');
  assert.equal(typeof rpc.request,'function');
  const form = {getSnapshot:()=>({value:{...defaults,base,proxy:true},writable:true}),subscribe:()=>()=>{}};
  const meter = createMeter({rpc,form});
  await meter.start();
  assert.equal(await meter.login({base,email:'fixture@example.test',password:'dummy',proxy:true}),true,meter.getSnapshot().error);
  const {data,error} = meter.getSnapshot();
  assert.equal(error,''); assert.equal(data.stats.todayCost,0); assert.equal(data.stats.monthCost,1.5); assert.equal(data.account,'fixture');
  assert.deepEqual(data.warnings,[]);assert.equal(data.cache.requests,0);
  assert.equal(await meter.logout(),true);
  meter.dispose();
  assert.ok(tunnels.length >= 10 && tunnels.every(path => path === '8.8.8.8:80'));
  assert.ok(calls.every(([method,path,hostname,body]) => hostname === 'fixture.test' && (path.endsWith('/login') || path.endsWith('/refresh') ? method === 'POST' && body : method === 'GET' && !body)));
  console.log('PASS: DSH proxy, pinned CONNECT + original Host, login, 401 renewal, summary, details and cache');
  const before = tunnels.length;
  assert.equal((await invoke({...req,base:'http://localhost'})).error,'privateTarget');
  assert.equal(tunnels.length,before);
  await unmount();
  console.log('PASS: owner login restricted to approved platform routes, client RPC unmounted');
} finally {
  globalThis.fetch = send;
  dns.lookup = original; syncBuiltinESMExports();
  for (const socket of sockets) socket.destroy();
  proxy.close();
  await restore?.();
}
