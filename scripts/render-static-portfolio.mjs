import {FACTS,TOPICS} from '../site/explore/data.mjs';
import {contactMark} from '../site/explore/contact-marks.mjs';
import {projectLinkMark} from '../site/explore/project-links.mjs';
import {indicatorMarkup} from '../site/explore/link-indicator.mjs';
import {DISCOVERY_LINKS} from './agent-content.mjs';
import {metricsForFact} from '../site/explore/post-metrics.mjs';
import {pathToFileURL} from 'node:url';

const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const attributes=values=>Object.entries(values).map(([key,value])=>`${key}="${escape(value)}"`).join(' ');

function renderContactMark(fact){
  const mark=contactMark(fact);if(!mark)return '';
  return `<span class="explore-organization-mark explore-contact-mark" aria-hidden="true"><svg ${attributes(mark.attributes)}>${mark.shapes.map(([tag,values])=>`<${tag} ${attributes(values)}></${tag}>`).join('')}</svg></span>`;
}

function renderEntry(fact){
  const contact=fact.category==='contact';
  const icons=fact.links.map(link=>({link,mark:projectLinkMark(fact,link)})).filter(({mark})=>mark);
  const links=fact.links.filter(link=>!icons.some(icon=>icon.link===link));
  const iconLinks=icons.map(({link,mark})=>`<a class="explore-entry-secondary explore-project-link" href="${escape(link.url)}" aria-label="${escape(mark.label)}" title="${escape(mark.label)}"><svg ${attributes({...mark.attributes,'aria-hidden':'true',focusable:'false','data-platform':mark.platform})}>${mark.shapes.map(([tag,values])=>`<${tag} ${attributes(values)}></${tag}>`).join('')}</svg></a>`).join('');
  const metrics=metricsForFact(fact);
  const metricText=metrics?`<p class="explore-entry-detail">X metrics observed ${escape(metrics.observedAt)}: ${metrics.impressions} views; ${metrics.likes} likes; ${metrics.bookmarks} bookmarks.</p>`:'';
  const stackLine=fact.stack?.length?`<p class="explore-entry-date">${escape(fact.stack.join(' · '))}</p>`:'';
  const receiptsLine=fact.receipts?.length?`<p class="explore-entry-date">${escape(fact.receipts.join(' · '))}</p>`:'';
  const extraCopy=fact.preview?.description?`<p class="explore-entry-detail">${escape(fact.preview.description)}</p>`:'';
  const agentLine=fact.agentContract?`<p class="explore-entry-date">${escape(fact.agentContract.label)}: <code>${escape(fact.agentContract.command)}</code></p>`:'';
  const body=`${fact.role?`<p class="explore-entry-detail">${escape(fact.role)}</p>`:''}${fact.date&&!['now','personal'].includes(fact.category)?`<p class="explore-entry-date">${escape(fact.date)}</p>`:''}${stackLine}${contact&&fact.links.length?'':`<p class="explore-entry-detail">${escape(fact.detail)}</p>`}${extraCopy}${receiptsLine}${agentLine}${links.map(link=>`<p class="explore-entry-detail"><a href="${escape(link.url)}">${escape(link.label)}${!contact?indicatorMarkup(link.url):''}</a></p>`).join('')}`;
  const heading=`<h3 class="explore-entry-title">${renderContactMark(fact)}${escape(fact.title)}</h3>`;
  return `<li class="explore-entry${contact?' explore-entry-contact':''}${fact.category==='projects'?' explore-entry-project':''}" id="${fact.id}">${fact.category==='projects'?`<div class="explore-entry-heading">${heading}${iconLinks}</div>`:heading}${contact?`<div class="explore-entry-body">${body}</div>`:body}${metricText}</li>`;
}

// One catalog owns both the interactive results and the script-free fallback.
export function renderStaticPortfolio(){
  const sections=TOPICS.map(topic=>`<section aria-labelledby="${topic.id}"><h2 id="${topic.id}" class="explore-entry-title">${escape(topic.label)}</h2><ul class="explore-list">${FACTS.filter(fact=>fact.category===topic.id).map(renderEntry).join('')}</ul></section>`).join('');
  return `<!doctype html>
<html lang="en" data-theme="dark"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
${DISCOVERY_LINKS}
<title>Work &amp; ideas — Bread.Build</title><meta name="description" content="My projects, writing, work history, and interests."><link rel="icon" href="/favicon.png?v=portrait-20261103" type="image/png">
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/themes.css"><link rel="stylesheet" href="/explore/explore.css"><link rel="stylesheet" href="/explore/project-links.css"><link rel="stylesheet" href="/explore/static.css">
</head><body><a class="skip" href="#entries">Skip to the portfolio</a><main class="static-portfolio" id="entries"><nav aria-label="Navigation"><a href="/">Back to Bread</a> · <a href="/explore/">Search my work &amp; ideas</a></nav><h1 class="explore-title">Work &amp; ideas</h1>${sections}</main></body></html>\n`;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.stdout.write(renderStaticPortfolio());
