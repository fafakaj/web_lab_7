import { build } from 'esbuild';
import {execFileSync} from 'node:child_process';
import { readFile,readdir,writeFile } from 'node:fs/promises';
const assets={};
for(const dir of ['java-1.21.1','makeup']){
 for(const name of await readdir('src/assets/'+dir)){
  if(name.endsWith('.png'))assets[name.slice(0,-4)]='data:image/png;base64,'+(await readFile('src/assets/'+dir+'/'+name)).toString('base64');
 }
}
const programs=execFileSync('python3',['compile-shaders.py'],{encoding:'utf8'});
const bundle=await build({entryPoints:['src/game.js'],bundle:true,format:'iife',minify:true,write:false,legalComments:'inline',loader:{'.glsl':'text'},define:{EMBEDDED_IMAGES:JSON.stringify(assets),MAKEUP_PROGRAMS:programs}});
const css=await readFile('src/style.css','utf8');
let fonts='';
for(const [subset,range] of [['cyrillic','U+0400-052F'],['latin','U+0000-024F,U+2000-206F']]){
 const bytes=await readFile('node_modules/@fontsource/pixelify-sans/files/pixelify-sans-'+subset+'-400-normal.woff2');
 fonts+="@font-face{font-family:Pixel;src:url(data:font/woff2;base64,"+bytes.toString('base64')+") format('woff2');unicode-range:"+range+";font-display:swap}\n";
}
const html=await readFile('src/shell.html','utf8');
const licenses=await Promise.all(['three/LICENSE','@fontsource/pixelify-sans/LICENSE'].map(path=>readFile('node_modules/'+path,'utf8')));
licenses.push('Minecraft Java Edition 1.21.1 artwork © Mojang Studios. MakeUp — Ultra Fast © Javier Garduño, LGPL-3.0-or-later.',await readFile('src/assets/makeup/LICENSE','utf8'),await readFile('src/assets/makeup/Credits','utf8'));
await writeFile('../frontend/public/agentcraft/index.html',html.replace('/*STYLE*/',()=>fonts+css).replace('/*GAME*/',()=>bundle.outputFiles[0].text.replaceAll('</script','<\\/script')).replace('</html>',()=>'<!--\n'+licenses.join('\n\n').replaceAll('--','—')+'\n-->\n</html>'));

