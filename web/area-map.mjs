import L from 'leaflet';
import {projection} from './osm.mjs';

const $=id=>document.getElementById(id);
let map,frame,fallback,tiles,positioning=false;
function bounds(area){
  const {dx,dy}=projection(area);
  const x=area.metres/(2*dx),y=area.metres/(2*dy);
  return L.latLngBounds([area.lat-y,area.lon-x],[area.lat+y,area.lon+x]);
}
function sync(){
  if(positioning)return;
  const p=map.getCenter();
  const lat=Math.max(-84,Math.min(84,p.lat)),lon=Math.max(-179.8,Math.min(179.8,p.lng));
  if(lat!==p.lat||lon!==p.lng){
    map.setView([lat,lon],map.getZoom(),{animate:false});
    return;
  }
  $('lat').value=lat.toFixed(7);
  $('lon').value=lon.toFixed(7);
  frame.setBounds(bounds({lat,lon,metres:+$('area').value}));
}
function centre(fit){
  const area={lat:$('lat').valueAsNumber,lon:$('lon').valueAsNumber,metres:+$('area').value};
  let box;
  try{box=bounds(area)}catch{return}
  const zoom=fit?map.getBoundsZoom(box,false,[56,56]):map.getZoom();
  positioning=true;
  try{map.setView([area.lat,area.lon],zoom,{animate:false})}
  finally{positioning=false}
  frame.setBounds(box);
}
export function showAreaMap(area,sheet){
  if(!map){
    map=L.map('areaMap',{minZoom:3,maxZoom:19,zoomSnap:.25,zoomAnimation:false,
      scrollWheelZoom:'center',doubleClickZoom:false,inertia:false});
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('<a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');
    frame=L.rectangle(bounds(area),{color:'#ad0067',weight:3,fillOpacity:.07,interactive:false});
    map.on('click',e=>map.panTo(e.latlng,{animate:false}));
    map.on('move',sync);
    $('lat').onchange=$('lon').onchange=()=>centre(false);
    $('area').onchange=()=>centre(true);
    new ResizeObserver(()=>{if($('picker').open)map.invalidateSize({pan:true})}).observe($('areaMap'));
  }
  tiles?.off('tileerror').remove();fallback?.remove();
  map.invalidateSize();
  $('lat').value=area.lat;$('lon').value=area.lon;
  centre(true);
  frame.addTo(map);
  const message=$('tileMessage');
  message.hidden=true;
  function localPreview(){
    if(fallback&&map.hasLayer(fallback))return;
    fallback=L.imageOverlay(sheet.toDataURL(),bounds(area),{pane:'tilePane',zIndex:0}).addTo(map);
    message.textContent='Live tiles unavailable. The current area is shown using its generated map.';
    message.hidden=false;
  }
  if(!/^https?:$/.test(location.protocol)){
    localPreview();
    message.textContent='Showing the current area. Open the hosted studio for live map tiles.';
  }else{
    tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19,noWrap:true,updateWhenIdle:true,keepBuffer:1
    });
    tiles.on('tileerror',localPreview).addTo(map);
  }
}
