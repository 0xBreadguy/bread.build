import {platformMark} from './contact-marks.mjs';

// One destination policy for project actions, interactive text and script-free links.
const platforms={
  'x.com':['x','X'],'twitter.com':['x','X'],'github.com':['github','GitHub'],
  'linkedin.com':['linkedin','LinkedIn'],'t.me':['telegram','Telegram'],
};
const svgAttributes={viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round'};
const globe={attributes:svgAttributes,shapes:[
  ['circle',{cx:'12',cy:'12',r:'9'}],
  ['path',{d:'M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3Z'}],
]};
function webURL(url){
  try{const parsed=new URL(url);return ['http:','https:'].includes(parsed.protocol)?parsed:null;}catch{return null;}
}
export function destinationMark(url){
  const parsed=webURL(url);if(!parsed)return null;
  const host=parsed.hostname.toLowerCase().replace(/^www\./,'');
  if(!Object.hasOwn(platforms,host))return null;
  const [platform,name]=platforms[host];
  return {...platformMark(platform),platform,name};
}
function indicator(url){
  if(url.startsWith('/')&&!url.startsWith('//'))return {tag:'span',attributes:{class:'explore-link-arrow','aria-hidden':'true'},text:'\u00a0→'};
  if(!webURL(url))return null;
  const mark=destinationMark(url)??globe;
  return {tag:'svg',attributes:{class:'explore-link-globe',...mark.attributes,'aria-hidden':'true',focusable:'false',...(mark.platform?{'data-platform':mark.platform}:{})},shapes:mark.shapes};
}
export function indicatorMarkup(url){
  const mark=indicator(url);if(!mark)return '';
  const attributes=values=>Object.entries(values).map(([key,value])=>`${key}="${value}"`).join(' ');
  return `<${mark.tag} ${attributes(mark.attributes)}>${mark.text??mark.shapes.map(([tag,values])=>`<${tag} ${attributes(values)}></${tag}>`).join('')}</${mark.tag}>`;
}
export function appendIndicator(doc,link,url){
  const mark=indicator(url);if(!mark)return;
  const element=mark.tag==='svg'?doc.createElementNS('http://www.w3.org/2000/svg','svg'):doc.createElement(mark.tag);
  for(const [key,value] of Object.entries(mark.attributes))element.setAttribute(key,value);
  if(mark.text)element.textContent=mark.text;
  else for(const [tag,attributes] of mark.shapes){
    const shape=doc.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attributes))shape.setAttribute(key,value);
    element.append(shape);
  }
  link.append(element);
}
