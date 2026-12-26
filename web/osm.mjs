export const demo={lat:59.392584,lon:24.690785,metres:500};
export const credit='© OpenStreetMap contributors · ODbL · openstreetmap.org/copyright';
export function projection({lat,lon,metres}){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>84||Math.abs(lon)>179.8||![500,1000,2000].includes(metres))
    throw Error('Enter valid coordinates and a listed area width.');
  const dy=111320,dx=dy*Math.cos(lat*Math.PI/180);
  return {dx,dy,point:p=>({x:512+(p.lon-lon)*dx*1024/metres,y:512-(p.lat-lat)*dy*1024/metres})};
}
export function queryFor(lat,lon,metres){
  const {dx,dy}=projection({lat,lon,metres}),r=metres/2+60;
  const box=[lat-r/dy,lon-r/dx,lat+r/dy,lon+r/dx].map(n=>n.toFixed(7)).join(',');
  return '[out:json][timeout:20][bbox:'+box+'];('+
    'way[highway];way[building];way[landuse];way[natural];way[waterway];way[leisure];'+
    'way[barrier~"^(fence|wall|retaining_wall|hedge)$"];node[man_made~"^(tower|mast|chimney)$"];'+
    'node[amenity~"^(bench|waste_basket|shelter)$"];node[highway~"^(street_lamp|bus_stop|stop)$"];'+
    'node[information=guidepost];node[leisure=picnic_table];node[traffic_sign];'+
    'node[barrier~"^(gate|lift_gate|bollard|kissing_gate)$"];node[power~"^(tower|pole)$"];way[power~"^(line|minor_line)$"];'+
    'rel[natural~"^(water|wood|scrub)$"];rel[landuse=forest];'+
    'node[natural~"^(tree|stone|rock)$"];);out geom;';
}
export const endpoint='https://overpass-api.de/api/interpreter?data=';
export function validate(data){
  if(data?.remark||!Array.isArray(data?.elements)||data.elements.length>40000)throw Error('Incomplete or oversized OSM extract.');
  let count=0;
  for(const item of data.elements){
    const parts=item.type==='relation'?item.members.filter(m=>m.type==='way'):[item];
    if(parts.length>3000)throw Error('Oversized boundary.');
    for(const part of parts){
      const points=part.type==='node'?[part]:part.geometry;
      if(!Array.isArray(points)||!points.every(p=>++count<=300000&&Number.isFinite(p?.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180))
      throw Error('Invalid map geometry.');
    }
  }
}
// Clip each segment before rasterising so a way leaving the map and coming
// back never creates a shortcut across the course.
export function clipWay(points,n){
  const paths=[];
  let line;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(!a||!b){line=null;continue}
    let lo=0,hi=1;
    for(const k of ['x','y']){
      const d=b[k]-a[k];
      if(!d){
        if(a[k]<0||a[k]>=n)hi=-1;
        continue;
      }
      const t=-a[k]/d,u=(n-.0001-a[k])/d;
      lo=Math.max(lo,Math.min(t,u));
      hi=Math.min(hi,Math.max(t,u));
    }
    if(lo>=hi){line=null;continue}
    const at=t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
    if(!line||lo>0){line=[at(lo)];paths.push(line)}
    line.push(at(hi));
    if(hi<1)line=null;
  }
  return paths;
}



// Join boundary ways in either direction. Never close an incomplete ring.
export function rings(parts){
  const remaining=parts.filter(p=>p.length>1).slice(),result=[];
  const same=(a,b)=>a.lat===b.lat&&a.lon===b.lon;
  while(remaining.length){
    const ring=remaining.pop().slice();
    while(!same(ring[0],ring.at(-1))){
      const tail=ring.at(-1);
      const i=remaining.findIndex(p=>same(tail,p[0])||same(tail,p.at(-1)));
      if(i<0)break;
      const next=remaining.splice(i,1)[0].slice();
      if(!same(tail,next[0]))next.reverse();
      for(let j=1;j<next.length;j++)ring.push(next[j]);
    }
    if(ring.length>=4&&same(ring[0],ring.at(-1)))result.push(ring);
  }
  return result;
}

// Classes that share a movement type but not a map symbol.
const areaKind=t=>['heath','wetland','scrub'].includes(t.natural)?t.natural:t.landuse==='farmland'?'farmland':
  t.leisure==='park'&&!t.natural&&!t.landuse?'park':undefined;

// Source adapters return objects in north-up editor coordinates.
export function osmLayer(area,data){
  validate(data);
  const {point}=projection(area);
  const layer={source:'OpenStreetMap',credit,areas:[],lines:[],buildings:[],trees:[],rocks:[],fences:[],landmarks:[],fixtures:[]};
  const inside=p=>p.x>=0&&p.x<1024&&p.y>=0&&p.y<1024;
  for(const item of data.elements){
    const t=item.tags||{},id=item.id;
    if(item.type==='relation'){
      const type=t.natural==='water'?4:t.natural==='scrub'?3:0;
      const group=inner=>rings(item.members.filter(m=>m.type==='way'&&(m.role==='inner')===inner).map(m=>m.geometry));
      const outer=group(false);
      if(outer.length)layer.areas.push({type,id,kind:areaKind(t),rings:outer.concat(group(true)).map(r=>r.map(point))});
      continue;
    }
    if(item.type==='node'){
      const p=point(item);
      if(inside(p)){
        const fixture=t.power==='tower'?'pylon':t.power==='pole'?'pole':
          t.information==='guidepost'?'guidepost':t.leisure==='picnic_table'?'picnic_table':
          t.traffic_sign?'sign':t.barrier||t.highway||t.amenity;
        if(fixture)layer.fixtures.push({...p,kind:fixture});
        if(t.natural==='tree')layer.trees.push({...p,id});
        if(['stone','rock'].includes(t.natural))layer.rocks.push({...p,id});
        const kind={tower:'Torn',mast:'Sidemast',chimney:'Korsten'}[t.man_made];
        if(kind)layer.landmarks.push({...p,id,kind,height:Math.min(300,Math.max(1,parseFloat(t.height)||15))});
      }
      continue;
    }
    const points=item.geometry.map(point);
    if(points.length<2)continue;
    const a=points[0],b=points.at(-1);
    const closed=points.length>=4&&a.x===b.x&&a.y===b.y;
    if(['line','minor_line'].includes(t.power)||t.natural==='tree_row'||t.barrier==='hedge'){
      const kind=t.power||t.natural||'hedge';
      for(const path of clipWay(points,1024))layer.lines.push({kind,points:path});
    }else if(t.natural==='cliff'){
      const height=Math.min(40,Math.max(.5,parseFloat(t.height)||2.5));
      for(const path of clipWay(points,1024))layer.lines.push({kind:'cliff',points:path,height});
    }else if(t.building&&t.building!=='no'&&closed){
      if(points.some(inside))layer.buildings.push({id,points,kind:t.building,roof:t['roof:shape'],height:Math.min(120,Math.max(2,parseFloat(t.height)||Number(t['building:levels'])*3||6))});
    }else if(['fence','wall','retaining_wall'].includes(t.barrier)){
      for(const path of clipWay(points,1024))layer.fences.push({kind:t.barrier==='fence'?'Piirdeaed':'Müür',points:path,
        style:t.fence_type,height:Math.min(8,Math.max(.3,parseFloat(t.height)||1.5))});
    }else if(t.highway&&t.area!=='yes'&&!['construction','proposed'].includes(t.highway)){
      const width=['footway','path','steps','bridleway'].includes(t.highway)?1.4:
        ['track','cycleway','service'].includes(t.highway)?2.5:5;
      const surface=t.highway==='steps'?'steps':
        ['gravel','fine_gravel','compacted','pebblestone'].includes(t.surface)?'gravel':
        ['asphalt','paved','concrete','paving_stones'].includes(t.surface)?'paved':
        ['dirt','earth','ground','unpaved','sand','grass'].includes(t.surface)||width<2?'trail':
        t.highway==='track'?'gravel':'paved';
      for(const path of clipWay(points,1024))layer.lines.push({id,points:path,width,kind:'road',highway:t.highway,faint:/^(bad|horrible|no)$/.test(t.trail_visibility)||undefined,surface,bridge:!!t.bridge&&t.bridge!=='no'});
    }else if(t.waterway&&t.waterway!=='riverbank'&&t.natural!=='water'){
      if(t.tunnel==='culvert'||t.tunnel==='yes')continue;
      const deep=['river','canal'].includes(t.waterway);
      const width=Math.min(80,Math.max(.5,parseFloat(t.width)||(deep?6:t.waterway==='ditch'?1:2)));
      for(const path of clipWay(points,1024))layer.lines.push({id,points:path,width,kind:'water',deep,channel:t.waterway});
    }else if(closed){
      const type=t.natural==='water'||t.waterway==='riverbank'||t.landuse==='reservoir'?4:
        t.natural==='wood'||t.landuse==='forest'?0:t.natural==='scrub'?3:
        ['heath','wetland'].includes(t.natural)?2:
        ['grass','farmland','meadow','recreation_ground'].includes(t.landuse)||['park','pitch'].includes(t.leisure)||t.natural==='grassland'?1:null;
      if(type!==null)layer.areas.push({type,points,id,kind:areaKind(t)});
    }
  }
  return layer;
}
