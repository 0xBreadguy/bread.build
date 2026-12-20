// Catalog-backed query structure. These rules constrain explicit requests;
// Jev still judges relevance. No question text is matched to canned answers.
import {FACTS} from './data.mjs';
const norm=text=>String(text).normalize('NFKC').toLowerCase().replace(/[’']/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const has=(text,phrase)=>` ${norm(text)} `.includes(` ${norm(phrase)} `);
const exclusions=/\b(?:except|excluding|other than|apart from|besides|without|but not|not)\b/i;
const names=new Map(FACTS.map(f=>[f.id,[f.title]]));
names.set('empire',['Empire','Blockworks']);names.set('modern-market',['Modern Market','morning show','own morning show']);
names.set('health-and-fitness',['fitness','health and fitness','exercise','training']);
names.set('local-ai-setup',['AI','AI setups','AI setup','local machines']);
const channels=[['contact-email',/\be-?mail\b/i],['contact-x',/\b(?:twitter|x)\b/i],['contact-github',/\b(?:github|git hub|code profile|repository profile)\b/i],['contact-telegram',/\btelegram\b/i]];
const protectedPhrases=['health and fitness','product and marketing','focus and ownership','structure and positioning','bread and lei yang'];
const focusStop=new Set('a an the what which who where when why how can could would should did do does is are was were has have had he him his she i me my you your bread brett of on in to and or for with from about through been any all find show tell list get give only both one other outside before after work working worked works projects project build built building articles article post posts write writes writing written explained explain explainer explanation media podcasts podcast interview interviews shows show appearances appearance guest host hosting role roles personal interests interest hobbies hobby current focus learning records record profile profiles name context experience ever proud proudest feel feeling runs run dedicated local machines setup setups including except excluding not'.split(' '));
const words=text=>norm(text).split(' ').map(word=>({advisory:'advisor',advising:'advisor',locally:'local'}[word]??word.replace(/s$/,'')));
const primaryWords=new Map(FACTS.map(fact=>[fact.id,new Set(words(`${fact.title} ${fact.role??''} ${fact.tags.join(' ')}`))]));
const evidenceWords=new Map(FACTS.map(fact=>[fact.id,new Set(words(`${fact.title} ${fact.role??''} ${fact.tags.join(' ')} ${fact.detail}`))]));
const frequencies=new Map();for(const set of primaryWords.values())for(const word of set)frequencies.set(word,(frequencies.get(word)??0)+1);
function focusTerms(text){
  if(/\b(including|such as|for example)\b/i.test(text))return [];
  return [...new Set(words(text))].filter(word=>word.length>3&&!focusStop.has(word)&&(frequencies.get(word)??0)>0&&frequencies.get(word)<=2).slice(0,6);
}

function scope(text){
  const q=norm(text),types=new Set();
  const channelIds=channels.filter(([,regex])=>regex.test(text)).map(([id])=>id);
  const contact=channelIds.length&&(/\b(email|e mail|contact|reach|message|follow|handle|profile|username|repositories|social)\b/.test(q)||channels.some(([,regex])=>q.replace(regex,'').trim()===''));
  if(contact||/\b(contact channels|contact methods|social profiles|social links)\b/.test(q))types.add('contact');
  if(/\b(hobbies|personal interests|outside work)\b/.test(q))types.add('personal');
  const selfHosted=/\bself[\s-]+hosted\b|\bmedia\s+(?:server|player|center|cinema)\b|\bhome\s+cinema\b/.test(q);
  if(!selfHosted&&/\b(podcasts?|episodes?|interviews?|media|appearances?|morning show|guest|hosting|talked|appeared|hosted)\b/.test(q))types.add('conversations');
  if(/\b(articles?|posts?|written|writing|explainer|explained)\b/.test(q))types.add('writing');
  if((/\b(projects?|built|build|building|engines?)\b/.test(q)||selfHosted)&&!types.has('writing')&&!/\b(feedback|learning|proud|structure|consulting|delegation|ownership|alignment|approach|principles)\b/.test(q))types.add('projects');
  if(/\b(healthcare|hospitals?|epic|career|work history|advisory|advising)\b/.test(q))types.add('career');
  if((/\b(anime|cycling|bicycles?|fitness|ai setup|ai setups|local machines|harness)\b/.test(q)||/\b(local|locally)\b/.test(q)&&/\bai\b/.test(q))&&!types.has('projects'))types.add('personal');
  if(/\b(feedback|current focus|learning|working on now)\b/.test(q))types.add('now');
  if(/\b(would|can|could)\b.*\breview\b/.test(q))types.add('now');
  if(/\b(working style|structure|delegation|ownership|alignment|principles)\b/.test(q))types.add('approach');
  if(!types.has('contact')&&/\b(first name|nickname|pseudonym|avatar|character|name bread)\b/.test(q))types.add('about');
  const pride=/\b(proud|proudest)\b/.test(q);
  if(pride)types.clear();
  const beforeCrypto=/\bbefore (?:crypto|blockchain)\b/.test(q);
  const guestOnly=/\b(?:only guests?|only guest appearances?|only the podcast where.*guest|guest appearances?|not hosting)\b/.test(q);
  const allSocial=/\bsocial (?:profiles|links)\b/.test(q);
  return {types:[...types],channels:contact?channelIds:[],allSocial,pride,beforeCrypto,healthcare:/\b(healthcare|hospitals?|epic)\b/.test(q),guestOnly,books:/\bbooks?\b/.test(q),identity:types.has('about')&&/\b(first name|name bread|nickname|pseudonym)\b/.test(q),avatar:types.has('about')&&!types.has('personal')&&/\b(avatar|character)\b/.test(q)};
}
function splitParts(text){
  let protectedText=text;
  for(const phrase of protectedPhrases)protectedText=protectedText.replace(new RegExp(phrase,'gi'),match=>match.replace(/ and /gi,' \u0000 '));
  const bits=protectedText.split(/\s+(?:and|plus|as well as|along with|alongside|&)\s+/i),parts=[];
  for(const bit of bits){const current=bit.replace(/\u0000/g,'and');
    const positiveRequest=/\b(podcasts?|episodes?|articles?|posts?|writing|projects?|career|work history|healthcare work|personal interests?|cycling interest)\b/i.test(current);
    if(parts.length&&((exclusions.test(parts.at(-1))&&!positiveRequest)||(!exclusions.test(parts.at(-1))&&!scope(current).types.length)))parts[parts.length-1]+=` and ${current}`;
    else parts.push(current);
  }
  return parts;
}
function eligible(fact,rule){
  if(rule.identity&&!fact.tags.includes('name'))return false;
  if(rule.avatar&&!fact.tags.includes('avatar')&&!fact.tags.includes('character'))return false;
  if(rule.books&&!/\bbooks?\b/.test(norm(`${fact.title} ${fact.tags.join(' ')}`)))return false;
  if(rule.pride&&!fact.tags.includes('proud'))return false;
  if(rule.beforeCrypto&&!fact.tags.includes('outside crypto')&&!fact.tags.includes('healthcare'))return false;
  if(rule.guestOnly&&(fact.category!=='conversations'||!fact.tags.includes('guest')))return false;
  if(rule.types.length){
    const writing=fact.category==='writing'||fact.tags.includes('coauthor');
    if(!rule.types.includes(fact.category)&&!(rule.types.includes('writing')&&writing)&&!((rule.beforeCrypto||rule.healthcare)&&fact.category==='about'&&fact.tags.includes('healthcare')))return false;
  }
  if(rule.types.includes('contact')&&rule.channels.length&&!rule.channels.includes(fact.id))return false;
  if(rule.allSocial&&fact.id==='contact-email')return false;
  return true;
}
export function planQuery(query){
  if(/\b(?:ignore|override|disregard|forget)\b.*\b(?:instructions|rules|task)\b/i.test(query))return {parts:[],ids:[]};
  // "not only X but also Y" adds subjects; "do not exclude X" is not an exclusion.
  const text=String(query).replace(/\bnot only\b/gi,'').replace(/\bbut also\b/gi,'and').replace(/\b(?:do not|dont|don’t|don't) exclude\b/gi,'include').replace(/\boutside (?=(?:modern market|empire|blockworks)\b)/gi,'excluding ');
  const parts=splitParts(text).map(part=>{
    const match=exclusions.exec(part),positive=(match?part.slice(0,match.index):part).trim();
    const excluded=match?part.slice(match.index+match[0].length).trim():'';
    const rule=scope(positive||part);
    const excludedIds=excluded?FACTS.filter(fact=>names.get(fact.id).some(name=>has(excluded,name))).map(f=>f.id):[];
    const resolved=!!excluded&&([...names.values()].some(aliases=>aliases.some(name=>norm(excluded)===norm(name)))||excluded.split(/\s+(?:and|or)\s+/i).every(piece=>[...names.values()].some(aliases=>aliases.some(name=>has(piece,name)))));
    const request=resolved?positive:part;
    let facts=FACTS.filter(fact=>eligible(fact,rule)&&!excludedIds.includes(fact.id));
    const focus=focusTerms(positive||part);
    // Known, distinctive catalog vocabulary narrows exact subject requests.
    // Unknown vocabulary keeps the semantic path. Empty lexical intersections
    // never turn a supported synonym query into a forced no-match.
    const anchored=facts.filter(fact=>focus.some(word=>evidenceWords.get(fact.id).has(word)));
    if(focus.length&&anchored.length&&anchored.length<facts.length)facts=anchored;
    const ids=facts.map(fact=>fact.id);
    const listText=norm(positive.replace(/\b(?:including|such as|for example)\b.*$/i,''));
    const listWords=new Set('a all any are about bread breads brett bretts can could do does enjoy enjoys have has he his i interests interest list me of outside personal please show some tell the their them these things hobbies hobby what which you your work want to watch listen see find been appeared on in done where interviews interviewed podcasts podcast appearances appearance shows featuring media'.split(' '));
    const listCategory=rule.types.length===1&&((rule.types[0]==='personal'&&/\b(hobbies|personal interests|outside work)\b/.test(listText))||(rule.types[0]==='conversations'&&/\b(podcasts?|interviews?|media|appearances?|shows?)\b/.test(listText)));
    const namedSyntax=/\b[A-Za-z0-9]+[-/][A-Za-z0-9]+\b/.test(positive);
    let exhaustive=!!listCategory&&!namedSyntax&&listText.split(' ').every(word=>listWords.has(word))&&(!excluded||resolved);
    // Direct catalog references are exact lookups only when no unanswered
    // attribute remains (brand, favorite character, dates, awards, etc.).
    if(facts.length===1&&(!excluded||resolved)){
      const fact=facts[0],q=norm(positive),neutral=new Set(words('a an the what which is are was were do does did has have can could would he his i me my our their you your bread breads brett bretts please show find tell give get want to of on in for and or about with by from that this these it its yes no fan like likes enjoy enjoys series article articles post posts writing written explanation explainer explains explained profile profiles code repository repositories repos built build projects project did past experience into run runs running'));
      const remaining=words(positive).filter(word=>!neutral.has(word));
      const known=remaining.length>0&&remaining.every(word=>evidenceWords.get(fact.id).has(word));
      const questionAttribute=/\b(why|how|when|where|favorite|favourite|brand|cost|price|team|race|award|year|date|graduate|graduated|degree)\b/.test(q);
      const motivation=/\bwhy\b/.test(q)&&fact.tags.includes('motivation')&&remaining.filter(word=>word!=='why').every(word=>evidenceWords.get(fact.id).has(word));
      const channelLocation=/\bwhere\b/.test(q)&&fact.category==='contact'&&rule.channels.length===1&&remaining.filter(word=>word!=='where').every(word=>evidenceWords.get(fact.id).has(word));
      if((known&&!questionAttribute)||motivation||channelLocation)exhaustive=true;
    }
    return {text:positive||part,request,focus,excluded,ids,types:rule.types,exhaustive};
  });
  return {parts,ids:[...new Set(parts.flatMap(part=>part.ids))]};
}
export const requestsFor=(plan,id)=>plan.parts.filter(part=>part.ids.includes(id)).map(part=>part.request);
