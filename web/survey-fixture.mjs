// Synthetic regional packs for the survey tests. Heights follow a known plane.
export const cmAt=(x,z)=>3000+x*2+z;
export function region(extra){
  const cm=[];
  for(let j=0;j<1051;j++)for(let i=0;i<1051;i++)cm.push(cmAt(i*2,j*2));
  return {area:[59.39038,24.67894,2100],cm,trees:[],buildings:[],fences:[],marks:[],...extra};
}
export const empty=()=>({buildings:[],trees:[],rocks:[],landmarks:[],fences:[],lines:[],areas:[]});
export const area=metres=>({lat:59.39038,lon:24.67894,metres});
