import {build} from 'esbuild';
import {readFileSync as file,writeFileSync as write} from 'node:fs';
const read=p=>file(p,'utf8');
const game=read('index.html').replace('__BUNDLE__',()=>read('preview.bundle.js'));
const license=['fflate','utif','pako','pdfjs-dist','leaflet'].map(pkg=>pkg+'\n'+read('node_modules/'+pkg+'/LICENSE')).join('\n');
const leaflet=read('node_modules/leaflet/dist/leaflet.css').replace(/url\(images\/[^)]+\)/g,'none');
const result=await build({entryPoints:['studio.mjs'],bundle:true,format:'esm',target:'es2022',minify:true,write:false,
 define:{GAME_TEMPLATE:JSON.stringify(game),NOMME_SURVEY:JSON.stringify(file('nomme.gz').toString('base64'))}});
const script=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
write('../Fieldwork.html',read('studio.html').replace('__LEAFLET__',()=>leaflet).replace('__STUDIO__',()=>script)+'\n<!--\n'+license+'\n-->');
