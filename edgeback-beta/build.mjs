import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const file = p => new URL(p, import.meta.url);
const base = JSON.parse(readFileSync(file('src/package.json')));
const script = readFileSync(file('src/tweak.js'),'utf8');
// Only X is being released. Keep Telegram's published 0.3.2 artifact intact
// until its next release. Removing the pin rebuilds it from the shared source.
const pinned = {telegram:'4edcea7744b6099d8c5b5244b83ef1957ee029ac89efb259657e9586f20e3144'};
for (const [key,name,app] of [['telegram','Telegram','ph.telegra.Telegraph'],['x','X','com.atebits.Tweetie2']]) {
  const target=file(key+'/repo.json');
  if (pinned[key]) {
    if (createHash('sha256').update(readFileSync(target)).digest('hex')!==pinned[key])
      throw Error('Unexpected change to pinned '+key+' feed');
    continue;
  }
  const pkg = {...base,id:base.id+'.'+key,name:base.name+' · '+name,app,
    prefs:base.prefs.map(row=>row.key==='directStack'?{...row,default:key==='x'}:row),
    script:script.replace('const telegram = false;', 'const telegram = '+(key==='telegram')+';')};
  new Function(pkg.script);
  if (Buffer.byteLength(pkg.script)>0x30000) throw Error('Script too large');
  const data = JSON.stringify({name:pkg.name,description:pkg.description,packages:[pkg]},null,1)+'\n';
  if(process.argv.includes('--check')){
    if(readFileSync(target,'utf8')!==data) throw Error('Stale '+key);
  } else writeFileSync(target,data);
}
