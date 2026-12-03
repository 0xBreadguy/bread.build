// Start only the home scene's actual dependencies, before the app module graph.
(() => {
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const sync=()=>{if(motion.matches)delete document.documentElement.dataset.nativeFirstFrame;else document.documentElement.dataset.nativeFirstFrame='true';};
  sync();motion.addEventListener('change',sync);
  if(motion.matches||/^\/explore\/?$/.test(location.pathname))return;
  for(const [rel,href,as] of [['modulepreload','/vendor/asciify-bread-experiment.mjs'],['preload','/assets/character/landing/portrait.webp','image']]){
    const link=document.createElement('link');link.rel=rel;link.href=href;if(as)link.as=as;document.head.append(link);
  }
})();
