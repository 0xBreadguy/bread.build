import test from 'node:test';
import assert from 'node:assert/strict';
import {FIELD_CONFIG} from '../site/field-config.mjs';
import {GITHUB_ACTIVITY} from '../site/explore/github-activity-data.mjs';
import {FACT_BY_ID} from '../site/explore/data.mjs';
import {activityWeeks,appendGithubActivity,dayGlyph} from '../site/explore/github-activity.mjs';
import {assemblyStreams} from '../site/explore/glyph-assembly.mjs';
import {activityWindow,assertNoLostActivity,formatSnapshot,snapshotFromCalendar} from './refresh-github-activity.mjs';
import {categoryLabel,exactTopic,topicFacts} from '../site/explore/search.mjs';

test('the snapshot covers about six months in whole Sunday-first weeks',()=>{
  const {days,total,firstDay}=GITHUB_ACTIVITY,weeks=activityWeeks();
  assert.equal(days.reduce((sum,count)=>sum+count,0),total);
  assert.equal(new Date(`${firstDay}T00:00:00Z`).getUTCDay(),0);
  assert.ok(weeks.length>=26&&weeks.length<=27);
  assert.ok(weeks.slice(0,-1).every(week=>week.length===7));
});

test('the catalog sentence states the same total as the snapshot',()=>{
  assert.ok(FACT_BY_ID.get('github-activity').detail.startsWith(`${GITHUB_ACTIVITY.total} contributions`));
});

test('only the activity entry trades its description for the graph',()=>{
  assert.equal(appendGithubActivity({fact:FACT_BY_ID.get('contact-github')}),false);
});

const DAY_MS=864e5;
const calendar=(first,counts)=>{
  const days=counts.map((contributionCount,index)=>({date:new Date(Date.parse(`${first}T00:00:00Z`)+index*DAY_MS).toISOString().slice(0,10),contributionCount}));
  return {weeks:Array.from({length:Math.ceil(days.length/7)},(_,week)=>({contributionDays:days.slice(week*7,week*7+7)}))};
};
const NOW=new Date('2026-11-05T06:17:00Z');

test('the refresh window starts on the Sunday 26 weeks before this week',()=>{
  const start=now=>new Date(activityWindow(new Date(now)).from).toISOString().slice(0,10);
  assert.equal(start('2026-11-05T06:17:00Z'),'2026-05-03');
  assert.equal(start('2026-11-01T00:00:00Z'),'2026-05-03');
  assert.equal(start('2026-11-08T23:59:00Z'),'2026-05-10');
});

test('a refresh totals the days itself and ignores days after today',()=>{
  const snapshot=snapshotFromCalendar(calendar('2026-05-03',[...Array(187).fill(2),99]),NOW);
  assert.equal(snapshot.days.length,187);assert.equal(snapshot.total,374);
  assert.equal(snapshot.firstDay,'2026-05-03');assert.equal(snapshot.observedAt,'2026-11-05');
});

test('a refresh rejects a calendar with the wrong start, gaps, bad counts or a stale end',()=>{
  assert.throws(()=>snapshotFromCalendar(calendar('2026-05-04',Array(186).fill(1)),NOW),/Unexpected calendar day/);
  const gap=calendar('2026-05-03',Array(187).fill(1));gap.weeks[3].contributionDays.splice(2,1);
  assert.throws(()=>snapshotFromCalendar(gap,NOW),/Unexpected calendar day/);
  assert.throws(()=>snapshotFromCalendar(calendar('2026-05-03',[...Array(186).fill(1),-1]),NOW),/Invalid count/);
  assert.throws(()=>snapshotFromCalendar(calendar('2026-05-03',Array(100).fill(1)),NOW),/ends early/);
  assert.throws(()=>snapshotFromCalendar({weeks:[]},NOW),/ends early/);
});

test('a refresh that loses shared activity is refused, while normal movement passes',()=>{
  const existing={firstDay:'2026-05-03',days:Array(14).fill(10)},later=days=>({firstDay:'2026-05-10',days});
  assert.throws(()=>assertNoLostActivity(existing,later(Array(14).fill(2))),/fell from 70 to 14/);
  assert.doesNotThrow(()=>assertNoLostActivity(existing,later(Array(14).fill(10))));
  assert.doesNotThrow(()=>assertNoLostActivity(existing,later([...Array(6).fill(10),4,0,0,0])));
  assert.doesNotThrow(()=>assertNoLostActivity(existing,{firstDay:'2026-06-07',days:[0,0,0]}));
});

test('a refreshed snapshot is a module the site can load',async()=>{
  const text=formatSnapshot({login:'0xBreadguy',observedAt:'2026-05-04',firstDay:'2026-05-03',total:3,days:[1,2]});
  const {GITHUB_ACTIVITY:loaded}=await import(`data:text/javascript,${encodeURIComponent(text)}`);
  assert.equal(loaded.total,3);assert.deepEqual([...loaded.days],[1,2]);
});

test('busier days climb the portrait ramp on a log scale',()=>{
  assert.deepEqual(dayGlyph(0,150),{glyph:'.',level:0});
  assert.equal(dayGlyph(150,150).glyph,FIELD_CONFIG.charset.at(-1));
  assert.equal(dayGlyph(150,150).level,5);
  assert.equal(dayGlyph(1,150).level,1);
  assert.equal(dayGlyph(1,1).glyph,FIELD_CONFIG.charset.at(-1));
  const ramp=[...FIELD_CONFIG.charset],indices=[1,2,5,10,40,96,150].map(count=>ramp.indexOf(dayGlyph(count,150).glyph));
  assert.deepEqual(indices,[...indices].sort((a,b)=>a-b));
});

test('graph rows request one stream per point within the shared glyph budget',()=>{
  const line={left:0,width:100,top:0,bottom:10,height:10,points:[10,10,50,90]},group={kind:'graph',lines:[line]};
  assert.equal(assemblyStreams([group])[0].count,4);
  assert.equal(assemblyStreams([group],{repeat:true})[0].count,1);
  assert.equal(assemblyStreams([group],{budget:3})[0].count,3);
});

test('a plain GitHub search returns the graph and keeps the contact row',()=>{
  for(const query of ['GitHub','git hub','github?']){
    const topic=exactTopic(query);
    assert.equal(categoryLabel(topic),'GitHub');
    assert.deepEqual(topicFacts(topic).map(fact=>fact.id),['github-activity','contact-github']);
  }
  assert.deepEqual(topicFacts('contact-github').map(fact=>fact.id),['contact-github']);
  assert.ok(topicFacts(exactTopic('What are you working on?')).some(fact=>fact.id==='github-activity'));
});
