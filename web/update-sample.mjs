import {demo,queryFor,endpoint,validate} from './osm.mjs';
import {writeFile} from 'node:fs/promises';
const response=await fetch(endpoint+encodeURIComponent(queryFor(demo.lat,demo.lon,demo.metres)),{headers:{'User-Agent':'FieldworkOrienteering/0.1 (https://github.com/laurioma/digiorienteering_ai)',Accept:'application/json'}});
if(!response.ok)throw Error(String(response.status));
const data=await response.json();
validate(data);
const counts={};
for(const item of data.elements){
 delete item.nodes;delete item.bounds;
 for(const tag of Object.keys(item.tags||{}))if(!['highway','natural','building','landuse','waterway','leisure','area','height','building:levels','footway','barrier','man_made'].includes(tag))delete item.tags[tag];
 const t=item.tags;
 const key=t.natural||t.landuse||t.highway||t.leisure||t.building;
 counts[key]=(counts[key]||0)+1;
}
console.log(counts);
await writeFile(new URL('nomme.json',import.meta.url),JSON.stringify(data));
