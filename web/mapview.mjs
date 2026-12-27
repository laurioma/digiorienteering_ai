// Which part of the sheet is shown. The centre is kept as a fraction of the sheet, not
// in pixels, so the view survives closing the map and turning the phone.
export function mapView(limit=16){
  let zoom=1,cx=.5,cy=.5,angle=null;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  // view: size of the window, sheet: size of the image that is fitted inside it.
  function base(view,sheet){
    const fit=Math.min(view.width/sheet.width,view.height/sheet.height);
    return {width:sheet.width*fit,height:sheet.height*fit};
  }
  function settle(view,sheet){
    const b=base(view,sheet);
    // Every point of a turned sheet may reach the middle, or its corners could not be read.
    const room=(full,part)=>angle===null?Math.max(0,(1-part/(full*zoom))/2):.5;
    cx=clamp(cx,.5-room(b.width,view.width),.5+room(b.width,view.width));
    cy=clamp(cy,.5-room(b.height,view.height),.5+room(b.height,view.height));
    return {zoom,x:(.5-cx)*b.width*zoom,y:(.5-cy)*b.height*zoom};
  }
  // Clockwise turn of the sheet around the middle of the window, or null for north up.
  function turn(value){angle=value}
  const straight=(dx,dy,c=Math.cos(angle),s=Math.sin(angle))=>[dx*c+dy*s,dy*c-dx*s];
  function pan(dx,dy,view,sheet){
    [dx,dy]=straight(dx,dy);
    const b=base(view,sheet);
    cx-=dx/(b.width*zoom);cy-=dy/(b.height*zoom);
    return settle(view,sheet);
  }
  // Keep the point under the fingers or cursor in place. dx, dy: offset from the middle.
  function scale(factor,dx,dy,view,sheet){
    [dx,dy]=straight(dx,dy);
    const next=clamp(zoom*factor,1,limit),b=base(view,sheet);
    cx+=dx/b.width*(1/zoom-1/next);cy+=dy/b.height*(1/zoom-1/next);
    zoom=next;
    return settle(view,sheet);
  }
  // Frame points given as fractions of the sheet, with a margin and a smallest span.
  function show(points,span,view,sheet){
    const b=base(view,sheet),side=key=>points.map(p=>p[key]);
    const box=['x','y'].map(key=>[Math.min(...side(key)),Math.max(...side(key))]);
    let [w,h]=box.map(([a,b])=>Math.max(span,(b-a)*1.45));
    // Leave room to turn further without losing the ends.
    if(angle!==null)w=h=Math.max(span,Math.hypot(...box.map(([a,b])=>b-a))*1.45);
    zoom=clamp(Math.min(view.width/(w*b.width),view.height/(h*b.height)),1,limit);
    [cx,cy]=box.map(([a,b])=>(a+b)/2);
    return settle(view,sheet);
  }
  // How far the corners of a turned sheet may stand out of the window, as a fraction of
  // it. Enough for any angle at zoom 1, and nothing once the sheet covers the window.
  function overhang(){
    return angle===null?0:Math.max(0,(Math.SQRT2-zoom)/2);
  }
  function fit(){zoom=1;cx=cy=.5}
  return {settle,overhang,turn,pan,scale,show,fit,get zoom(){return zoom}};
}
