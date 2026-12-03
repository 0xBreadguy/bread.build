// Commit the starting style before toggling a CSS transition. In particular,
// display:none → visible in one task otherwise has no rendered start frame.
export function commitStyle(element){void element.offsetHeight;}

export async function finishMotion(...elements){
  const animations=elements.flatMap(element=>element?.getAnimations?.()??[]);
  await Promise.all(animations.map(animation=>animation.finished.catch(()=>{})));
}

export function revealEntry(heading){
  const entry=heading.closest('.explore-entry');
  if(!entry)return;
  delete entry.dataset.material;
  heading.inert=false;
  for(const link of entry.querySelectorAll?.('.explore-entry-secondary')??[])link.inert=false;
  const body=entry.querySelector?.('.explore-entry-body');
  if(body)body.inert=false;
}
