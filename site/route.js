/* Direct explorer visits need the same first-paint state as in-page navigation. */
(() => {
  if(/^\/explore\/?$/.test(window.location.pathname))document.documentElement.dataset.exploreRoute='true';
  // Old chapter links now open the current catalog rather than a retired layout.
  const key=window.location.hash.slice(1);
  const queries={work:'Projects',writing:'Writing',media:'Conversations',about:'About Bread',beliefs:'How I work',
    faucet:'Canonical asset faucets',charge:'EVM Charge','modern-market':'Modern Market',conversations:'Conversations',
    names:'.MEGA Domains',blocks:'10ms blocks',polymarkets:'How Many Polymarkets?'};
  const query=Object.hasOwn(queries,key)?queries[key]:(key.startsWith('belief-')?'How I work':null);
  if(query){
    const params=new URLSearchParams(window.location.search);params.set('q',query);
    window.location.replace('/explore/?'+params.toString());
  }
})();
