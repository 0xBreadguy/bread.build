import {FIELD_CONFIG} from '../field-config.mjs';
import {GITHUB_ACTIVITY} from './github-activity-data.mjs';

const DAY_MS=864e5;
const shortMonth=new Intl.DateTimeFormat('en-US',{month:'short',timeZone:'UTC'});
const weekday=new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'UTC'});
const longDate={format:date=>`${weekday.format(date)}, ${date.getUTCDate()} ${shortMonth.format(date)} ${date.getUTCFullYear()}`};
const plural=count=>`${count===0?'No':count} contribution${count===1?'':'s'}`;

// Busier days climb the portrait's own ramp. Counts are far too bursty for a
// linear scale, so the steps are logarithmic and empty days stay a faint dot.
export function dayGlyph(count,max,ramp=FIELD_CONFIG.charset){
  if(!count)return {glyph:'.',level:0};
  const scale=max>1?Math.log(count)/Math.log(max):1,top=ramp.length-1;
  return {glyph:ramp[Math.min(top,2+Math.round(scale*(top-2)))],level:1+Math.min(4,Math.floor(scale*5))};
}

export function activityWeeks({firstDay,days}=GITHUB_ACTIVITY){
  const start=Date.parse(`${firstDay}T00:00:00Z`),weeks=[];
  days.forEach((count,index)=>{
    if(index%7===0)weeks.push([]);
    weeks.at(-1).push({date:new Date(start+index*DAY_MS),count});
  });
  return weeks;
}

// Returns whether the graph took this entry's place for a description.
export function appendGithubActivity({doc,body,fact,signal,snapshot=GITHUB_ACTIVITY}){
  if(fact.id!=='github-activity')return false;
  const weeks=activityWeeks(snapshot),all=weeks.flat(),max=Math.max(...snapshot.days);
  const busiest=all.reduce((best,day)=>day.count>best.count?day:best,all[0]);
  const summary=`Busiest day: ${longDate.format(busiest.date)}, ${plural(busiest.count).toLowerCase()}`;
  const root=doc.createElement('div'),grid=doc.createElement('div'),readout=doc.createElement('p');
  root.className='github-activity';grid.className='github-activity-grid';readout.className='github-activity-readout';
  grid.style.setProperty('--github-weeks',String(weeks.length));
  grid.setAttribute('role','img');
  grid.setAttribute('aria-label',`${snapshot.total} GitHub contributions from ${longDate.format(all[0].date)} to ${longDate.format(all.at(-1).date)}. ${summary}.`);
  readout.textContent=summary;
  let previousMonth=null;
  weeks.forEach((week,index)=>{
    const column=doc.createElement('span');column.className='github-activity-week';
    const month=week[0].date.getUTCMonth();
    if(month!==previousMonth){
      const label=doc.createElement('span');label.className='github-activity-month';label.textContent=shortMonth.format(week[0].date);
      if(index===weeks.length-1)label.dataset.last='true';
      column.append(label);previousMonth=month;
    }
    for(const day of week){
      const {glyph,level}=dayGlyph(day.count,max),cell=doc.createElement('span');
      cell.className='github-activity-day';cell.textContent=glyph;cell.dataset.level=String(level);
      cell.dataset.count=String(day.count);cell.dataset.date=longDate.format(day.date);
      column.append(cell);
    }
    grid.append(column);
  });
  let active=null;
  const select=cell=>{
    if(cell===active)return;
    if(active)delete active.dataset.active;
    active=cell;
    if(cell){cell.dataset.active='true';readout.textContent=`${cell.dataset.date}: ${plural(Number(cell.dataset.count)).toLowerCase()}`;}
    else readout.textContent=summary;
  };
  grid.addEventListener('pointermove',event=>select(event.target.closest('[data-count]')),{signal});
  grid.addEventListener('pointerdown',event=>select(event.target.closest('[data-count]')),{signal});
  grid.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse')select(null);},{signal});
  root.append(grid,readout);body.append(root);
  return true;
}
