// Reuse the landing footer's contact symbols in both portfolio reading views.
const paths={
  'contact-email':[['rect',{x:'3',y:'5',width:'18',height:'14',rx:'1'}],['path',{d:'m3 6 9 7 9-7'}]],
  'contact-x':[['path',{d:'M4 3h4l12 18h-4L4 3ZM20 3l-6.6 8.3M10.6 14 4 21'}]],
  'contact-github':[['path',{d:'M9 21v-3.5c-3 .7-3.5-1.5-5-2M15 21v-3.5c0-.8-.2-1.3-.7-1.7 3.2-.4 5.7-1.7 5.7-5.5 0-1.4-.5-2.5-1.4-3.4.3-.9.3-2.1-.2-3.4-1.1-.2-2.4.3-3.5 1.1a10.4 10.4 0 0 0-5.8 0C8 3.8 6.7 3.3 5.6 3.5c-.5 1.3-.5 2.5-.2 3.4C4.5 7.8 4 8.9 4 10.3c0 3.8 2.5 5.1 5.7 5.5-.5.4-.7.9-.7 1.7'}]],
  'contact-linkedin':[['rect',{x:'3',y:'9',width:'4',height:'12'}],['path',{d:'M5 3v.1M11 21V9h4v2c1-3 6-3 6 2v8M15 14v7'}]],
  'contact-telegram':[['path',{d:'m21 3-6.5 18-3.8-7.7L3 9.5 21 3Z'}],['path',{d:'M21 3 10.7 13.3'}]],
};
const attributes={viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round'};
export function contactMark(fact){
  return fact.category==='contact'?platformMark(fact.id.replace(/^contact-/,'')):null;
}
export function platformMark(platform){
  return Object.hasOwn(paths,`contact-${platform}`)?{attributes,shapes:paths[`contact-${platform}`]}:null;
}
export function decorateContact({doc,item,heading,fact}){
  const mark=contactMark(fact);if(!mark)return;
  item.classList.add('explore-entry-contact');
  const slot=doc.createElement('span');slot.className='explore-organization-mark explore-contact-mark';slot.setAttribute('aria-hidden','true');
  const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries(mark.attributes))svg.setAttribute(key,value);
  for(const [tag,attributes] of mark.shapes){const shape=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attributes))shape.setAttribute(key,value);svg.append(shape);}
  slot.append(svg);heading.prepend(slot);
}
