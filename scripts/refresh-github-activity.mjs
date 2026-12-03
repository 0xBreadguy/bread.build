import {rename,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

// Rewrites the GitHub activity snapshot from the contribution calendar. Deploys
// run this before packaging. Any failure keeps the existing snapshot, because a
// refresh must never block a deploy or publish a graph with missing activity.
const LOGIN='0xBreadguy',DAY_MS=864e5,WEEKS_BACK=26,MAX_DROP=.1;
const TARGET=fileURLToPath(new URL('../site/explore/github-activity-data.mjs',import.meta.url));
const QUERY='query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}';
const iso=ms=>new Date(ms).toISOString().slice(0,10);
const dayMs=date=>Date.parse(`${date}T00:00:00Z`);

// The Sunday 26 weeks before this week's Sunday gives 27 calendar columns.
export function activityWindow(now=new Date()){
  const today=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  return {from:today-(now.getUTCDay()+WEEKS_BACK*7)*DAY_MS,today};
}

export function snapshotFromCalendar(calendar,now=new Date()){
  const {from,today}=activityWindow(now);
  const days=calendar.weeks.flatMap(week=>week.contributionDays).filter(day=>dayMs(day.date)<=today);
  days.forEach((day,index)=>{
    if(day.date!==iso(from+index*DAY_MS))throw Error(`Unexpected calendar day ${day.date}, wanted ${iso(from+index*DAY_MS)}`);
    if(!Number.isSafeInteger(day.contributionCount)||day.contributionCount<0)throw Error(`Invalid count on ${day.date}`);
  });
  if(!days.length||dayMs(days.at(-1).date)<today-DAY_MS)throw Error(`Calendar ends early, at ${days.at(-1)?.date}`);
  const counts=days.map(day=>day.contributionCount);
  return {login:LOGIN,observedAt:days.at(-1).date,firstDay:days[0].date,total:counts.reduce((sum,count)=>sum+count,0),days:counts};
}

// A token that can't see private counts would quietly empty most of the graph.
// Past days rarely lose contributions, so a sharp drop means something is wrong.
export function assertNoLostActivity(existing,next){
  const offset=Math.round((dayMs(next.firstDay)-dayMs(existing.firstDay))/DAY_MS);
  let before=0,after=0;
  next.days.forEach((count,index)=>{
    const previous=existing.days[index+offset];
    if(previous===undefined)return;
    before+=previous;after+=count;
  });
  if(after<before*(1-MAX_DROP))throw Error(`Shared days fell from ${before} to ${after} contributions`);
}

export const formatSnapshot=({login,observedAt,firstDay,total,days})=>`// GitHub contribution snapshot: daily counts only, with no repository names.
// Deploys regenerate this with scripts/refresh-github-activity.mjs.
export const GITHUB_ACTIVITY=Object.freeze({
  login:'${login}',observedAt:'${observedAt}',firstDay:'${firstDay}',total:${total},
  days:Object.freeze([${days.join(',')}]),
});
`;

async function fetchCalendar(token,now){
  const response=await fetch('https://api.github.com/graphql',{method:'POST',signal:AbortSignal.timeout(15000),
    headers:{Authorization:`bearer ${token}`,'Content-Type':'application/json','User-Agent':'bread-build'},
    body:JSON.stringify({query:QUERY,variables:{login:LOGIN,from:new Date(activityWindow(now).from).toISOString(),to:now.toISOString()}})});
  if(!response.ok)throw Error(`GitHub returned ${response.status}`);
  const result=await response.json();
  if(result.errors?.length)throw Error(result.errors[0].message);
  return result.data.user.contributionsCollection.contributionCalendar;
}

async function refresh(){
  const token=process.env.GITHUB_TOKEN;
  if(!token)throw Error('GITHUB_TOKEN is not set');
  const now=new Date(),next=snapshotFromCalendar(await fetchCalendar(token,now),now);
  const {GITHUB_ACTIVITY}=await import('../site/explore/github-activity-data.mjs');
  assertNoLostActivity(GITHUB_ACTIVITY,next);
  await writeFile(`${TARGET}.tmp`,formatSnapshot(next));
  await rename(`${TARGET}.tmp`,TARGET);
  console.log(`GitHub activity: ${next.total} contributions, ${next.firstDay} to ${next.observedAt}`);
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  await refresh().catch(error=>console.log(`::warning title=GitHub activity not refreshed::${error.message}. Keeping the existing snapshot.`));
}
