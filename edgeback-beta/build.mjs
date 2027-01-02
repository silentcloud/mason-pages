import {readFileSync,writeFileSync} from 'node:fs';
const file = p => new URL(p, import.meta.url);
const base = JSON.parse(readFileSync(file('src/package.json')));
const script = readFileSync(file('src/tweak.js'),'utf8');
for (const [key,name,app] of [['telegram','Telegram','ph.telegra.Telegraph'],['x','X','com.atebits.Tweetie2']]) {
  const pkg = {...base,id:base.id+'.'+key,name:base.name+' · '+name,app,
    prefs:base.prefs.map(row=>row.key==='directStack'?{...row,default:key==='x'}:row),
    script:script.replace('const telegram = false;', 'const telegram = '+(key==='telegram')+';')};
  new Function(pkg.script);
  if (Buffer.byteLength(pkg.script)>0x30000) throw Error('Script too large');
  const data = JSON.stringify({name:pkg.name,description:pkg.description,packages:[pkg]},null,1)+'\n';
  const target=file(key+'/repo.json');
  if(process.argv.includes('--check')){
    if(readFileSync(target,'utf8')!==data) throw Error('Stale '+key);
  } else writeFileSync(target,data);
}
