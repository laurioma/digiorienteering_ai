import {build} from 'esbuild';
import {mkdirSync,readFileSync as file,writeFileSync as write} from 'node:fs';
const read=p=>file(p,'utf8');
const game=read('index.html').replace('__BUNDLE__',()=>read('preview.bundle.js'));
const license=['fflate','leaflet'].map(pkg=>pkg+'\n'+read('node_modules/'+pkg+'/LICENSE')).join('\n');
const leaflet=read('node_modules/leaflet/dist/leaflet.css').replace(/url\(images\/[^)]+\)/g,'none');
mkdirSync('../Builds',{recursive:true});
const commit=process.env.GITHUB_SHA,version=commit?commit+' '+new Date().toISOString().slice(0,10):'local';
// Tests build their own homepage and admin page and leave the tracked studio alone.
const home=process.env.HOME_FILE||'../Builds/Home.html',outputs={home,admin:home.replace(/[^\\/]*$/,'Admin.html'),studio:'../Fieldwork.html'};
for(const page of process.env.HOME_FILE?['home','admin']:['home','admin','studio']){
const result=await build({entryPoints:[page+'.mjs'],bundle:true,format:'esm',target:'es2022',minify:true,write:false,
 define:{VERSION:JSON.stringify(version),SERVICE_URL:JSON.stringify(process.env.SUPABASE_URL||''),PUBLIC_KEY:JSON.stringify(process.env.SUPABASE_PUBLISHABLE_KEY||''),GAME_TEMPLATE:JSON.stringify(game),NOMME_SURVEY:JSON.stringify(file('nomme.gz').toString('base64'))}});
const script=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
write(outputs[page],read(page+'.html').replace('__LEAFLET__',()=>leaflet).replace('__STUDIO__',()=>script)+'\n<!--\n'+license+'\n-->');
}
