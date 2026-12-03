import {POST_METRICS} from './post-metrics-data.mjs';

const compact=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1});
const full=new Intl.NumberFormat('en');
const longDate=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
export const formatMetricCount=value=>compact.format(value);

// Phosphor regular icons, MIT. The bundled license is assets/icons/phosphor-LICENSE.txt.
const icons={
  impressions:'M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.47,133.47,0,0,1,25,128,133.33,133.33,0,0,1,48.07,97.25C70.33,75.19,97.22,64,128,64s57.67,11.19,79.93,33.25A133.46,133.46,0,0,1,231.05,128C223.84,141.46,192.43,192,128,192Zm0-112a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z',
  likes:'M178,40c-20.65,0-38.73,8.88-50,23.89C116.73,48.88,98.65,40,78,40a62.07,62.07,0,0,0-62,62c0,70,103.79,126.66,108.21,129a8,8,0,0,0,7.58,0C136.21,228.66,240,172,240,102A62.07,62.07,0,0,0,178,40ZM128,214.8C109.74,204.16,32,155.69,32,102A46.06,46.06,0,0,1,78,56c19.45,0,35.78,10.36,42.6,27a8,8,0,0,0,14.8,0c6.82-16.67,23.15-27,42.6-27a46.06,46.06,0,0,1,46,46C224,155.61,146.24,204.15,128,214.8Z',
  bookmarks:'M184,32H72A16,16,0,0,0,56,48V224a8,8,0,0,0,12.24,6.78L128,193.43l59.77,37.35A8,8,0,0,0,200,224V48A16,16,0,0,0,184,32Zm0,177.57-51.77-32.35a8,8,0,0,0-8.48,0L72,209.57V48H184Z',
};
const labels={impressions:'views',likes:'likes',bookmarks:'bookmarks'};

export function metricsForFact(fact,snapshot=POST_METRICS){
  if(!Object.hasOwn(snapshot.posts,fact.id))return null;
  const metrics=snapshot.posts[fact.id];
  // A changed destination must never inherit counts from the former post.
  return fact.links.some(link=>link.url===metrics.url)&&Number.isFinite(Date.parse(metrics.observedAt))&&Object.keys(labels).every(key=>Number.isSafeInteger(metrics[key])&&metrics[key]>=0)?metrics:null;
}

export function appendPostMetrics({doc,body,fact}){
  const metrics=metricsForFact(fact);if(!metrics)return;
  const checked=longDate.format(new Date(metrics.observedAt)),author=new URL(metrics.url).pathname.split('/')[1];
  const row=doc.createElement('div');row.className='explore-post-metrics';row.setAttribute('role','group');
  row.setAttribute('aria-label',`Public X post by @${author}, metrics checked ${checked}`);
  for(const [key,label]of Object.entries(labels)){
    const metric=doc.createElement('span'),name=`${full.format(metrics[key])} ${label} on X`;
    metric.className='explore-post-metric';metric.setAttribute('role','img');metric.setAttribute('aria-label',name);
    metric.title=`${name}. Snapshot ${checked}.`;
    const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg'),path=doc.createElementNS('http://www.w3.org/2000/svg','path');
    svg.setAttribute('viewBox','0 0 256 256');svg.setAttribute('fill','currentColor');svg.setAttribute('width','14');svg.setAttribute('height','14');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    path.setAttribute('d',icons[key]);svg.append(path);
    const value=doc.createElement('span');value.setAttribute('aria-hidden','true');value.textContent=formatMetricCount(metrics[key]);metric.append(svg,value);row.append(metric);
  }
  body.append(row);
}
