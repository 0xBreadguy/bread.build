const GRAPH_SWEEP=.40,GRAPH_FLIGHT=.42;
const GRAPH_REVEAL_START=.08+GRAPH_FLIGHT*.8,GRAPH_REVEAL_SPAN=GRAPH_SWEEP;

// Measure real text lines once, after the search layout finishes moving. The
// captured glyphs supply material; the final copy stays normal, selectable HTML.
export function mergeTextLines(rects){
  const lines=[];
  for(const rect of [...rects].filter(rect=>rect.width>0&&rect.height>0).sort((a,b)=>a.top-b.top||a.left-b.left)){
    const bottom=rect.bottom??rect.top+rect.height,right=rect.right??rect.left+rect.width;
    const line=lines.find(line=>Math.min(line.bottom,bottom)-Math.max(line.top,rect.top)>Math.min(line.height,rect.height)*.5);
    if(line){line.left=Math.min(line.left,rect.left);line.right=Math.max(line.right,right);line.top=Math.min(line.top,rect.top);line.bottom=Math.max(line.bottom,bottom);line.width=line.right-line.left;line.height=line.bottom-line.top;}
    else lines.push({left:rect.left,right,top:rect.top,bottom,width:rect.width,height:rect.height});
  }
  return lines;
}

// One line per calendar row. Material lands on active days, and busier days
// draw more of it, so the swarm thickens where the work actually happened.
function graphLines(element){
  const rows=new Map();
  for(const day of element.querySelectorAll('[data-count]')){
    const rect=day.getBoundingClientRect();if(!rect.width)continue;
    let line=rows.get(rect.top);
    if(!line){line={left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height,points:[]};rows.set(rect.top,line);}
    line.left=Math.min(line.left,rect.left);line.right=Math.max(line.right,rect.right);line.width=line.right-line.left;
    for(let i=0;i<Number(day.dataset.level)*2;i++)line.points.push(rect.left+rect.width/2);
  }
  return [...rows.values()];
}

export function measureAssembly(doc,headings,viewport){
  const groups=[],entries=[];
  for(const heading of headings){
    const entry=heading.closest('.explore-entry');
    if(!entry)continue;
    const box=entry.getBoundingClientRect();
    if(box.bottom<=viewport.top||box.top>=viewport.bottom)continue;
    const row=entries.length;entries.push(heading);
    const targets=[heading,...entry.querySelectorAll('.explore-entry-date,.explore-entry-role,.explore-entry-detail,.explore-entry-secondary,.explore-post-metrics,.github-activity-grid,.github-activity-readout')];
    for(const element of targets){
      const graph=element.matches?.('.github-activity-grid')??false;
      const bounds=element.getBoundingClientRect(),range=doc.createRange();range.selectNodeContents(element);
      const lines=(graph?graphLines(element):mergeTextLines(range.getClientRects())).filter(line=>line.bottom>viewport.top&&line.top<viewport.bottom);
      if(!lines.length)continue;
      const kind=graph?'graph':element===heading?'title':element.matches('.explore-entry-secondary')?'link':'detail';
      groups.push({element,bounds,lines,kind,row});
    }
  }
  // Keep the original stagger for short lists; fit taller lists into the same
  // wave so even the last supporting line finishes before animation cleanup.
  const stagger=Math.min(.025,.075/Math.max(1,entries.length-1));
  for(const group of groups){
    group.delay=group.row*stagger+(group.kind==='title'?0:group.kind==='link'?.16:group.kind==='graph'?.08:.10);
    group.reveal=group.row*stagger+(group.kind==='title'?.48:group.kind==='link'?.66:group.kind==='graph'?GRAPH_REVEAL_START:.60);
    if(group.kind==='graph')group.revealSpan=GRAPH_REVEAL_SPAN;
  }
  return {groups,entries};
}

export function assemblyStreams(groups,{repeat=false,budget=160}={}){
  const streams=groups.flatMap(group=>group.lines.map((line,lineIndex)=>({group,line,lineIndex,count:0,
    wanted:line.points?(repeat?Math.ceil(line.points.length/4):line.points.length):repeat?(group.kind==='title'?4:2):group.kind==='title'?Math.min(14,Math.max(5,Math.ceil(line.width/14))):Math.min(7,Math.max(3,Math.ceil(line.width/80)))})));
  // Give every heading material first, then share the remaining pieces across
  // visible lines in rounds. Earlier descriptions cannot exhaust the heap.
  const priority=[...streams.filter(stream=>stream.group.kind==='title'),...streams.filter(stream=>stream.group.kind!=='title')];
  let remaining=budget,added=true;
  while(remaining>0&&added){
    added=false;
    for(const stream of priority){
      if(stream.count>=stream.wanted)continue;
      stream.count++;remaining--;added=true;
      if(!remaining)break;
    }
  }
  return streams;
}

// The graph is a time axis, so it sweeps left to right instead of line by line.
export const graphFlight=sweep=>({delay:.08+sweep*GRAPH_SWEEP,end:.08+sweep*GRAPH_SWEEP+GRAPH_FLIGHT});
export const graphRevealClip=progress=>progress>=1?'inset(0)':`inset(0 ${(1-Math.max(0,progress))*100}% 0 0)`;

export function textRevealClip({bounds,lines},progress){
  if(progress<=0)return 'inset(0 100% 0 0)';
  if(progress>=1)return 'inset(0)';
  const value=progress*lines.length,index=Math.min(lines.length-1,Math.floor(value)),line=lines[index];
  const percentage=(value,size)=>Math.max(0,Math.min(100,value/Math.max(1,size)*100));
  const x=percentage(line.left-bounds.left+line.width*(value-index),bounds.width);
  const top=percentage(line.top-bounds.top,bounds.height),bottom=percentage(line.bottom-bounds.top,bounds.height);
  return `polygon(0 0,100% 0,100% ${top}%,${x}% ${top}%,${x}% ${bottom}%,0 ${bottom}%)`;
}
