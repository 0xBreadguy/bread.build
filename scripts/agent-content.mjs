import {FACTS, TOPICS, CATALOG_VERSION} from '../site/explore/data.mjs';
import {metricsForFact} from '../site/explore/post-metrics.mjs';
import {POST_METRICS} from '../site/explore/post-metrics-data.mjs';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const DEFAULT_SITE_URL='https://bread.build/';
export const DISCOVERY_LINKS=`<link rel="alternate" type="text/markdown" href="/browse/index.md" title="Portfolio in Markdown">
<link rel="alternate" type="application/json" href="/catalog.json" title="Portfolio catalog">
<link rel="describedby" href="/llms.txt">`;

const markdown=value=>String(value).replace(/[\\`*_[\]<>#]/g,'\\$&');
const xml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const mdLink=(label,url)=>`[${markdown(label)}](<${url.replace(/>/g,'%3E')}>)`;

export function agentResources(siteUrl=DEFAULT_SITE_URL){
  const base=new URL(siteUrl);
  if(!['https:','http:'].includes(base.protocol)||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw new Error('SITE_URL must be an HTTP(S) origin');
  const url=path=>new URL(path,base).href;
  const entries=FACTS.map(fact=>({
    id:fact.id,category:fact.category,title:fact.title,detail:fact.detail,
    date:fact.date||null,...(fact.role?{role:fact.role}:{}),
    ...(fact.organization?{organization:fact.organization}:{}),
    ...(fact.tier?{tier:fact.tier}:{}),
    ...(fact.stack?.length?{stack:fact.stack}:{}),
    ...(fact.receipts?.length?{receipts:fact.receipts}:{}),
    ...(fact.lineage?.length?{lineage:fact.lineage}:{}),
    ...(fact.agentContract?{agentContract:fact.agentContract}:{}),
    ...(fact.preview?.description?{description:fact.preview.description}:{}),
    citationUrl:url(`/browse/#${fact.id}`),
    links:fact.links.map(link=>({label:link.label,url:url(link.url)})),
    metrics:metricsForFact(fact)?{...metricsForFact(fact),source:POST_METRICS.source}:null,
  }));
  const catalog={schemaVersion:1,catalogVersion:CATALOG_VERSION,siteUrl:base.href,
    description:'Bread’s approved portfolio: projects, writing, work history, interests and public contacts.',
    dateNotes:'Dates retain the approved copy. Missing dates and project status are not inferred. Metrics are dated snapshots, not live counts.',
    topics:TOPICS,entries};
  const sections=TOPICS.map(topic=>`## ${markdown(topic.label)}\n\n`+entries.filter(entry=>entry.category===topic.id).map(entry=>[
    `### ${markdown(entry.title)}`,`ID: ${entry.id}`,
    mdLink('Cite this entry',entry.citationUrl),
    ...(entry.role?[`Role: ${markdown(entry.role)}`]:[]),
    ...(entry.date?[`Date: ${markdown(entry.date)}`]:[]),
    ...(entry.tier?[`Tier: ${markdown(entry.tier)}`]:[]),
    ...(entry.stack?.length?[`Stack: ${entry.stack.map(markdown).join(' · ')}`]:[]),
    ...(entry.receipts?.length?[`Notes: ${entry.receipts.map(markdown).join(' · ')}`]:[]),
    ...(entry.agentContract?[`For agents (${markdown(entry.agentContract.label)}): \`${entry.agentContract.command}\``]:[]),
    markdown(entry.detail),
    ...(entry.description?[markdown(entry.description)]:[]),
    ...entry.links.map(link=>`- ${mdLink(link.label,link.url)}`),
    ...(entry.metrics?[`X metrics observed ${entry.metrics.observedAt}: ${entry.metrics.impressions} views; ${entry.metrics.likes} likes; ${entry.metrics.bookmarks} bookmarks. Source: ${markdown(entry.metrics.source)}. ${mdLink('Original post',entry.metrics.url)}`]:[]),
  ].join('\n\n')).join('\n\n')).join('\n\n');
  const md=`# Bread.Build\n\n> Bread’s approved portfolio, generated from the same facts as the website.\n\nCatalog version: ${CATALOG_VERSION}\n\n${catalog.dateNotes}\n\n${mdLink('HTML catalog',url('/browse/'))} · ${mdLink('JSON catalog',url('/catalog.json'))}\n\n${sections}\n`;
  const flagships=entries.filter(entry=>entry.tier==='flagship').map(entry=>`- [${markdown(entry.title)}](${entry.citationUrl}): ${markdown(entry.detail)}`).join('\n');
  const llms=`# Bread.Build\n\n> Bread’s portfolio: native apps, developer tools, visual explainers, writing, work history, and interests.\n\nUse the catalog for the complete approved public content; search and animations are optional. Each record provides a stable HTML citation URL. Dates are supplied copy, and metrics are explicitly dated snapshots. Omitted status or dates should not be inferred.\n\n## Flagships\n\n${flagships}\n\n## Portfolio\n\n- [Complete portfolio in Markdown](${url('/browse/index.md')}): All entries, source links and citation URLs.\n- [Structured catalog](${url('/catalog.json')}): Versioned JSON with stable IDs, tiers, stack, agent commands, and dated metrics.\n- [HTML catalog](${url('/browse/')}): Script-free reading and permanent entry anchors.\n`;
  const sitemap=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/','/explore/','/browse/'].map(path=>`  <url><loc>${xml(url(path))}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Map([
    ['/browse/index.md',{type:'text/markdown; charset=utf-8',body:md}],
    ['/catalog.json',{type:'application/json; charset=utf-8',body:JSON.stringify(catalog,null,2)+'\n'}],
    ['/llms.txt',{type:'text/plain; charset=utf-8',body:llms}],
    ['/sitemap.xml',{type:'application/xml; charset=utf-8',body:sitemap}],
    ['/robots.txt',{type:'text/plain; charset=utf-8',body:`User-agent: *\nDisallow:\n\nSitemap: ${url('/sitemap.xml')}\n`}],
  ]);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.argv[2])throw new Error('Pass the deployment directory');
  for(const [path,resource] of agentResources(process.env.SITE_URL||DEFAULT_SITE_URL)){
    const file=resolve(process.argv[2],'.'+path);
    await mkdir(resolve(file,'..'),{recursive:true});
    await writeFile(file,resource.body);
  }
}
