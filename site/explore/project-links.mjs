import {destinationMark} from './link-indicator.mjs';

// Match destinations rather than copy labels; only project references become
// icon links. The project's own website remains the primary title link.
export function projectLinkMark(fact,reference){
  if(fact.category!=='projects')return null;
  const mark=destinationMark(reference.url);if(!mark)return null;
  return {...mark,label:`${reference.label} on ${mark.name} — ${fact.title}`};
}

export function createProjectLink({doc,reference,mark,inert=false}){
  const link=doc.createElement('a');link.href=reference.url;
  link.className='explore-entry-secondary explore-project-link';link.inert=inert;
  link.setAttribute('aria-label',mark.label);link.title=mark.label;
  const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries({...mark.attributes,'aria-hidden':'true',focusable:'false','data-platform':mark.platform}))svg.setAttribute(key,value);
  for(const [tag,attributes] of mark.shapes){
    const shape=doc.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attributes))shape.setAttribute(key,value);
    svg.append(shape);
  }
  link.append(svg);return link;
}
