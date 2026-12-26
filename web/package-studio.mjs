import {build} from 'esbuild';
import {mkdirSync,readFileSync as file,writeFileSync as write} from 'node:fs';
const read=p=>file(p,'utf8');
const game=read('index.html').replace('__BUNDLE__',()=>read('preview.bundle.js'));
const license=['fflate','utif','pako','pdfjs-dist','leaflet'].map(pkg=>pkg+'\n'+read('node_modules/'+pkg+'/LICENSE')).join('\n');
const leaflet=read('node_modules/leaflet/dist/leaflet.css').replace(/url\(images\/[^)]+\)/g,'none');
mkdirSync('../Builds',{recursive:true});
for(const page of ['home','studio']){
const result=await build({entryPoints:[page+'.mjs'],bundle:true,format:'esm',target:'es2022',minify:true,write:false,
 define:{SERVICE_URL:JSON.stringify(process.env.SUPABASE_URL||''),PUBLIC_KEY:JSON.stringify(process.env.SUPABASE_PUBLISHABLE_KEY||''),GAME_TEMPLATE:JSON.stringify(game),NOMME_SURVEY:JSON.stringify(file('nomme.gz').toString('base64'))}});
const script=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
write(page==='home'?'../Builds/Home.html':'../Fieldwork.html',read(page+'.html').replace('__LEAFLET__',()=>leaflet).replace('__STUDIO__',()=>script)+'\n<!--\n'+license+'\n-->');
}
