import UTIF from 'utif';
import {getDocument} from 'pdfjs-dist/build/pdf.mjs';
import {WorkerMessageHandler} from 'pdfjs-dist/build/pdf.worker.mjs';

// The editor is a single local file. Keep PDF rendering offline as well.
globalThis.pdfjsWorker = {WorkerMessageHandler};
export function canvas(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c;
}
function check(w,h){
  if(!(w>0 && h>0 && w*h<=48000000)) throw Error('Use an image of up to 48 megapixels.');
}
export async function decode(file){
  if(file.size>48000000) throw Error('Choose a file smaller than 48 MB.');
  if(/\.pdf$/i.test(file.name)){
    const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true,useWasm:false});
    try{
      const pdf=await task.promise;
      const page=await pdf.getPage(1), unit=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:3200/Math.max(unit.width,unit.height)});
      const sheet=canvas(Math.round(viewport.width),Math.round(viewport.height));
      await page.render({canvasContext:sheet.getContext('2d'),viewport}).promise;
      return sheet;
    }finally{await task.destroy()}
  }
  if(/\.tiff?$/i.test(file.name)){
    const buf=await file.arrayBuffer(), page=UTIF.decode(buf)[0];
    check(page.t256[0],page.t257[0]);
    UTIF.decodeImage(buf,page);
    const sheet=canvas(page.width,page.height);
    sheet.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(UTIF.toRGBA8(page)),page.width,page.height),0,0);
    return sheet;
  }
  const image=await createImageBitmap(file);
  check(image.width,image.height);
  return image;
}
