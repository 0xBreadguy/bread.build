const smooth=value=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};

// A relaxed breath: 2.72s inhale, 3.4s exhale and 0.68s at rest.
export function breathAt(time){
  const phase=((time%6800)+6800)%6800/6800;
  return phase<.4?smooth(phase/.4):phase<.9?1-smooth((phase-.4)/.5):0;
}

// Registered source rows: keep the whole toast/head and the hoodie hem pinned.
// Only the fabric below the collar expands and lifts before ASCII sampling.
export function breathingRow(row,breath){
  const weight=smooth((row-400)/50)*(1-smooth((row-490)/76));
  const amount=Math.max(0,Math.min(1,breath))*weight;
  return {expand:.018*amount,lift:.006*amount};
}
