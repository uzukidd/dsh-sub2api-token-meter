import { createMeter } from './store.js';
import { makeViews } from './views.js';

const pkg = '@local/dsh-cost-meter-mvp';
const namespace = 'costMeterMvp';
const id = 'cost-meter-mvp';
export function clientContract() {
  function codec(name, check) {
    const schema = {parse(value) {
      if (!value || typeof value !== 'object' || !check(value)) throw Error('Invalid cost meter payload');
      return value;
    }};
    return {mode:'strict',typeSymbol:`${pkg}#${name}`,schema,create:()=>schema};
  }
  const contribution = {package:pkg,face:'host',descriptors:[{
    id:`${pkg}#${namespace}/request`,service:namespace,namespace,method:'request',
    invocation:{kind:'direct'},cancellation:{parameter:'signal'},
    parameters:[{name:'request',wire:'request',source:'json',codec:codec('UsageProxyRequest', x => ['get','login','logout','status'].includes(x.action))}],
    result:codec('UsageProxyReply', x => typeof x.connected === 'boolean' || typeof x.error === 'string' || x.data != null),
  }]};
  return contribution;
}
export function meterClient(React) {
  const contribution = clientContract();
  return {
    inject:['slots','locale','remote','configForms','remoteAccess'],
    async apply(ctx) {
      let rpc;
      try {
        await ctx.remote.$mount(contribution);
        rpc = ctx.get(`remote.${namespace}`);
      } catch { /* Browser mode remains a manual choice when the Host is unavailable. */ }
      ctx.remoteAccess.whenAccess('pluginManager/listBundles', function* () {
        const form = ctx.configForms.get(id);
        const store = createMeter({rpc,form,navigate:()=>ctx.get('pluginNavigation')?.openBundle(pkg)});
        const {Footer,Panel,dict} = makeViews(React,store);
        yield ctx.locale.register(namespace,dict);
        const t = ctx.locale.bind(namespace);
        const insert = (name,options,view) => ctx.slots.inject(name, () => ctx.slots.register({name,locale:namespace,...options},view));
        yield insert('sidebar.footer.action',{id,order:-20},Footer);
        yield insert('plugins.tab',{id,order:40,label:()=>t('tab')},Panel);
        yield insert('plugins.bundle.config',{key:pkg},Panel);
        yield ctx.on('connection/reset', () => { void store.restore(); });
        yield () => store.dispose();
        void store.start();
      });
    },
  };
}
