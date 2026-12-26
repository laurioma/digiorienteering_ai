import {build} from 'esbuild';
import {readFileSync as file,writeFileSync as write} from 'node:fs';
const read=p=>file(p,'utf8');
const game=read('index.html').replace('__BUNDLE__',()=>read('preview.bundle.js'));
const license=['fflate','utif','pako','pdfjs-dist'].map(pkg=>pkg+'\n'+read('node_modules/'+pkg+'/LICENSE')).join('\n');
const result=await build({entryPoints:['studio.mjs'],bundle:true,format:'esm',target:'es2022',minify:true,write:false,
 define:{DEMO_ROCKS:JSON.stringify([{"x": 146.0, "z": 72.0}, {"x": 84.0, "z": 145.0}, {"x": 90.0, "z": 147.0}, {"x": 67.0, "z": 196.0}, {"x": 104.0, "z": 202.0}, {"x": 75.0, "z": 229.0}, {"x": 153.0, "z": 246.0}, {"x": 218.0, "z": 180.0}, {"x": 265.0, "z": 118.0}, {"x": 289.0, "z": 253.0}, {"x": 159.0, "z": 125.0}, {"x": 164.0, "z": 121.0}, {"x": 132.0, "z": 55.0}, {"x": 55.0, "z": 79.0}, {"x": 207.0, "z": 213.0}]),GAME_TEMPLATE:JSON.stringify(game),DEMO_IMAGE:JSON.stringify('data:image/png;base64,'+file('demo.png').toString('base64'))}});
const script=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
write('../Fieldwork.html',read('studio.html').replace('__STUDIO__',()=>script)+'\n<!--\n'+license+'\n-->');
