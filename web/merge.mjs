import {segmentIndex,uncovered,lineLength} from './geometry.mjs';

// OSM is the base map. Add survey lines only where OSM has nothing similar.
// Limits are in metres: how far apart two drawings of one feature may be, and
// the shortest stretch worth adding.
const rules={
  road:{group:'road',limit:8,shortest:20},path:{group:'road',limit:8,shortest:15},
  clearing:{group:'road',limit:6,shortest:25},
  stream:{group:'water',limit:7,shortest:12},ditch:{group:'water',limit:6,shortest:12},gully:{group:'water',limit:5,shortest:10},
  tree_row:{group:'tree_row',limit:6,shortest:12},rail:{group:'rail',limit:2.5,shortest:15},
  bank:{group:'slope',limit:4,shortest:6},slope:{group:'slope',limit:6,shortest:8},steep:{group:'slope',limit:6,shortest:8}
};
const groups={road:'road',water:'water',tree_row:'tree_row',hedge:'tree_row',rail:'rail',cliff:'slope'};

export function mergeLines(base,survey,scale){
  const index={},added=[],report={};
  for(const kind of ['road','water','tree_row','rail','slope'])index[kind]=segmentIndex(20*scale);
  for(const l of base){
    const group=groups[l.kind];
    if(group)index[group].add(l.points,Math.min(8,l.width||0)*scale/2);
  }
  for(const kind in rules){
    const {group,limit,shortest}=rules[kind],kept=[];
    const count=report[kind]={added:0,skipped:0,lines:0};
    for(const line of survey){
      if(line.type!==kind)continue;
      const parts=uncovered(line.points,index[group],{limit:limit*scale,step:2*scale,bridge:limit*2.5*scale,shortest:shortest*scale});
      const length=parts.reduce((sum,p)=>sum+lineLength(p),0)/scale;
      count.added+=length;count.skipped+=lineLength(line.points)/scale-length;count.lines+=parts.length;
      for(const points of parts)kept.push({...line,points});
    }
    // Compare each source with the previous kinds, not with itself: parallel
    // tracks, ditches and paths in one source are separate features.
    for(const l of kept)index[group].add(l.points,(l.width||0)*scale/2,l);
    if(group==='road'||group==='water')for(const l of kept){
      if(kind!=='gully')l.points=connect(l,index[group],8*scale,scale);
    }
    added.push(...kept);
  }
  for(const l of survey)if(!rules[l.type])added.push(l);
  return {lines:added,report};
}
// Close the small gap between a new line and the network around it.
function connect(line,index,gap,scale){
  const points=line.points.slice(),ends=[points[0],points.at(-1)];
  ends.forEach((p,i)=>{
    const q=index.nearest(p,gap,null,line);
    if(!q||Math.hypot(q.x-p.x,q.y-p.y)<.3*scale)return;
    const other=ends[1-i];
    if(Math.hypot(q.x-other.x,q.y-other.y)<gap)return;
    if(i)points.push({x:q.x,y:q.y});else points.unshift({x:q.x,y:q.y});
  });
  return points;
}
