import assert from "node:assert/strict";
import test from "node:test";
import {cpSync,mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {build} from "../build.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const address="https://silentcloud.github.io/mason-pages/jinsb/";
const legacy=["pinframe","sweep"];
const repo=JSON.parse(read("repo.json"));
test("published file is a complete and reproducible inline source",()=>{
  assert.equal(build(),read("repo.json"));
  assert.equal(repo.name,"Mason Tweaks");
  assert.ok(repo.packages.length>=2);
  assert.equal(new Set(repo.packages.map(p=>p.id)).size,repo.packages.length);
  for (const p of repo.packages) {
    assert.ok(p.script.length && p.version && p.name && p.id);
    assert.equal(p.source,undefined);assert.equal(p.file,undefined);
  }
});
test("older installations can change sources with identical scripts and preference keys",()=>{
  for(const dir of legacy) {
    const [old]=JSON.parse(read("../"+dir+"/repo.json")).packages;
    const pkg=repo.packages.find(p=>p.id===old.id);
    const version=["local.pinframe.ios@0.6.1","io.github.silentcloud.sweep@0.1.1"].includes(old.id+"@"+old.version)
      ? old.version+"+1" : old.version;
    assert.deepEqual(pkg,{...old,version});
    const folder="../"+dir+"/source/tweaks/"+old.name+"/";
    assert.equal(pkg.script,read(folder+"tweak.js"));
    const {script,...meta}=old;
    assert.deepEqual(meta,JSON.parse(read(folder+"package.json")));
  }
});
test("the installation pages and EdgeBack guide point to the one shared source",()=>{
  assert.ok(read("../edgeback/README.md").includes(address));
  for(const path of ["","../pinframe/","../sweep/"]) {
    const html=read(path+"index.html");
    assert.equal(html.match(/id="address"[^>]*>([^<]+)</)[1],address);
    assert.match(html,/Mason Tweaks/);
    assert.ok(html.includes("https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json"));
    assert.ok(read(path+"README.md").includes(address));
  }
});
test("the catalog copies the source URL even after a failed refresh and supports manual selection",async()=>{
  const html=read("index.html");
  const js=html.split("<script>")[1].split("</script>")[0];
  const run=new Function("document","window","navigator","fetch","setTimeout",js.replace(/loadCatalog\(\);\s*$/,"return loadCatalog();"));
  for (const ok of [true,false]) {
    let copied,selected,requested;
    const node=()=>({
      children:[],append(...items){this.children.push(...items);},setAttribute(){},replaceChildren(...rows){this.rows=rows;},
      addEventListener(event,fn){this[event]=fn;}
    });
    const nodes=Object.fromEntries(["address","hint","copy","copyText","count","packages"].map(k=>[k,node()]));
    nodes.address.textContent=html.match(/id="address"[^>]*>([^<]+)</)[1];
    for (const id of ["frame","sweep","edgeback","spotify"]) nodes[id]={content:{cloneNode:node}};
    const doc={createElement:node,getElementById:k=>nodes[k],
      createRange:()=>({selectNodeContents:n=>{selected=n.textContent;}})};
    const win={getSelection:()=>({removeAllRanges(){},addRange(){}})};
    const nav={clipboard:{writeText:async v=>{copied=v;}}};
    await run(doc,win,nav,async u=>{requested=u;return {ok,json:async()=>repo};},()=>{});
    assert.equal(requested,address+"repo.json");
    assert.equal(nodes.count.textContent,ok?repo.packages.length+" packages":"Source unavailable");
    const edge=repo.packages.filter(p=>p.id.startsWith("local.edgeback."));
    assert.equal(nodes.packages.rows.length,ok?repo.packages.length-edge.length+1:1);
    if(ok) {
      const music=nodes.packages.rows.find(item=>item.children[0].className==="badge spotify");
      const titleLink=music.children[1].children[0].children[0].children[0];
      assert.equal(titleLink.textContent,"Spotify Lite");
      assert.match(titleLink.href,/\/jinsb\/tweaks\/SpotifyLite$/);
      const card=nodes.packages.rows.find(item=>item.children[0].className==="badge edgeback");
      const labels=card.children[1].children.find(part=>part.className==="targets");
      assert.deepEqual(labels.children.map(n=>n.textContent),edge.map(p=>p.name.split(" · ")[1]+" v"+p.version));
    }
    assert.equal(copied,undefined);
    await nodes.copy.click();
    assert.equal(copied,address);
    nav.clipboard=undefined;
    await nodes.copy.click();
    assert.equal(selected,address);
    assert.match(nodes.hint.textContent,/Press and hold/);
  }
});
test("the shared source lists only the tested WeChat and X packages for EdgeBack",()=>{
  const edge=repo.packages.filter(p=>p.id.startsWith("local.edgeback."));
  assert.deepEqual(edge.map(p=>[p.id,p.app]),[
    ["local.edgeback.wechat","com.tencent.xin"],["local.edgeback.x","com.atebits.Tweetie2"]
  ]);
  assert.ok(edge.every(p=>p.section==="Apps" && !p.name.includes("Beta")));
  const x=edge[1];
  assert.equal(x.prefs.find(p=>p.key==="directStack").default,true);
  assert.equal(x.prefs.find(p=>p.key==="diagnostics").default,false);
});
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),"mason-catalog-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  for (const dir of legacy) {
    mkdirSync(join(root,dir));
    writeFileSync(join(root,dir,"repo.json"),read("../"+dir+"/repo.json"));
  }
  cpSync(new URL("../../edgeback/src",import.meta.url),join(root,"edgeback","src"),{recursive:true});
  const site=join(root,"jinsb"),folder=join(site,"tweaks","Example");
  mkdirSync(folder,{recursive:true});
  const meta={name:"Example",version:"1.0.0",id:"demo.example",app:"org.example.target",only:"bar",prefs:[]};
  writeFileSync(join(folder,"package.json"),JSON.stringify(meta));
  writeFileSync(join(folder,"tweak.js"),'throw Error("This script must never run at build time");');
  return {root,site,folder,meta};
}
test("custom EdgeBack targets require their own matching package and script",t=>{
  const {site,root}=fixture(t);
  const dir=join(root,"edgeback","src","x");
  const file=join(dir,"package.json"),p=JSON.parse(readFileSync(file,"utf8"));
  writeFileSync(file,JSON.stringify({...p,id:"local.edgeback.wechat"}));
  assert.throws(()=>build(site),/Invalid custom metadata/);
  writeFileSync(file,JSON.stringify(p));
  rmSync(join(dir,"tweak.js"));
  assert.throws(()=>build(site),/ENOENT/);
});
test("a future package appears automatically, with its app filter and optional icon",t=>{
  const {root,site,folder}=fixture(t);
  writeFileSync(join(folder,"icon.png"),Buffer.from([10,20,30]));
  const source=JSON.parse(build(site));
  const apps=JSON.parse(read("../edgeback/src/apps.json"));
  assert.equal(source.packages.length,legacy.length+apps.length+1);
  const extra=source.packages.find(p=>p.id==="demo.example");
  assert.equal(extra.app,"org.example.target");assert.equal(extra.iconData,"ChQe");
  const path=join(root,"sweep","repo.json");
  const next=JSON.parse(read("../sweep/repo.json"));next.packages[0].version="5.0.0";
  writeFileSync(path,JSON.stringify(next));
  assert.equal(JSON.parse(build(site)).packages.find(p=>p.name==="Sweep").version,"5.0.0");
});
test("per-app packages require unique bundle IDs and keys, with no wildcard targets",t=>{
  const {root,site}=fixture(t),file=join(root,"edgeback","src","apps.json");
  const a={key:"first",name:"First",app:"org.example.first"};
  const b={key:"second",name:"Second",app:"org.example.second"};
  writeFileSync(file,JSON.stringify([a,b]));
  assert.deepEqual(JSON.parse(build(site)).packages.filter(p=>p.id.startsWith("local.edgeback.")).map(p=>p.app),[a.app,b.app]);
  for(const rows of [[],[a,{...b,app:a.app}],[a,{...b,key:a.key}],[{...a,app:"*"}],[{...a,app:null}]]) {
    writeFileSync(file,JSON.stringify(rows));
    assert.throws(()=>build(site),/Invalid|Duplicate/);
  }
});
test("colliding IDs, invalid syntax and empty packages cannot overwrite the catalog",t=>{
  const {site,folder,meta}=fixture(t);
  writeFileSync(join(folder,"package.json"),JSON.stringify({...meta,id:"local.pinframe.ios"}));
  assert.throws(()=>build(site),/Duplicate ID/);
  writeFileSync(join(folder,"package.json"),JSON.stringify(meta));
  writeFileSync(join(folder,"tweak.js"),"void(");
  assert.throws(()=>build(site),SyntaxError);
  writeFileSync(join(folder,"tweak.js")," ");
  assert.throws(()=>build(site),/Missing script/);
});
