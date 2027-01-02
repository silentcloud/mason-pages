// Build one self-contained jinsb source. No plugin code is executed here.
import {readdirSync,readFileSync,writeFileSync,existsSync,renameSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname,join,resolve} from "node:path";

const here=dirname(fileURLToPath(import.meta.url));
const readJSON=file=>JSON.parse(readFileSync(file,"utf8"));
const fields=["id","name","version","author","description","section","only","app"];
const prefs=new Set(["switch","slider","text","choice","note"]);
const oldSources=["pinframe","sweep"];
const appProjects=["edgeback"];

// jinsb 2.6.0 tracks the source URL that installed each package. It only offers
// UPDATE for a greater version (NSString NSNumericSearch). The first shared
// builds have a packaging revision, so existing users can switch in place.
const firstSharedBuild=new Map([
  ["local.pinframe.ios","0.6.1"],
  ["io.github.silentcloud.sweep","0.1.1"]
]);

function checkPackage(p,seen) {
  for (const key of ["id","name","version","script"]) {
    if (typeof p[key]!=="string" || !p[key].trim()) throw Error("Missing "+key+" in "+(p.id||"package"));
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(p.id)) throw Error("Invalid ID "+p.id);
  if (seen.has(p.id)) throw Error("Duplicate ID "+p.id);
  seen.add(p.id);
  if ("source" in p || "file" in p || "installed" in p || "sha256" in p)
    throw Error(p.id+" must be an inline package without an installation source");
  if ("only" in p && !["bar","duo"].includes(p.only)) throw Error("Invalid device for "+p.id);
  if ("app" in p && (typeof p.app!=="string" || !/^[A-Za-z0-9.-]+$/.test(p.app))) throw Error("Invalid target for "+p.id);
  if (!Array.isArray(p.prefs)) throw Error("Invalid preferences for "+p.id);
  const keys=new Set();
  for (const row of p.prefs) {
    if (!prefs.has(row.kind) || !row.title) throw Error("Invalid preference for "+p.id);
    if (row.kind==="note") continue;
    if (!row.key || keys.has(row.key)) throw Error("Missing or duplicate key in "+p.id);
    keys.add(row.key);
  }
  if (Buffer.byteLength(p.script)>0x30000) throw Error("Resident script too large for "+p.id);
  new Function("__scope","with (__scope) {"+p.script+"\n}");
}

function fromFolder(dir) {
  const meta=readJSON(join(dir,"package.json"));
  const p=Object.fromEntries(fields.filter(k=>k in meta).map(k=>[k,meta[k]]));
  p.prefs=meta.prefs??[];
  p.script=readFileSync(join(dir,"tweak.js"),"utf8");
  const icon=join(dir,"icon.png");
  if (existsSync(icon)) p.iconData=readFileSync(icon,"base64");
  return p;
}

// Each app has one stable ID. Custom releases stay independent from the
// default script and from the separate beta feeds.
function appPackages(dir) {
  const base=fromFolder(dir),apps=readJSON(join(dir,"apps.json")),targets=new Set();
  if (!Array.isArray(apps) || !apps.length || "app" in base) throw Error("Invalid app list for "+base.id);
  return apps.map(({key,name,app,custom=false})=>{
    if (typeof key!=="string" || !/^[a-z0-9][a-z0-9.-]*$/.test(key) ||
        typeof name!=="string" || !name.trim() || typeof app!=="string" ||
        !/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(app) || targets.has(app.toLowerCase()) ||
        typeof custom!=="boolean")
      throw Error("Invalid or duplicate app in "+base.id);
    targets.add(app.toLowerCase());
    const id=base.id+"."+key,title=base.name+" · "+name;
    if (!custom) return {...base,id,name:title,app};
    const pkg=fromFolder(join(dir,key));
    if(pkg.id!==id || pkg.name!==title || "app" in pkg) throw Error("Invalid custom metadata for "+id);
    return {...pkg,app};
  });
}

export function build(dir=here) {
  const packages=[],seen=new Set();
  function add(p) {
    checkPackage(p,seen);
    if (firstSharedBuild.get(p.id)===p.version) p.version+="+1";
    packages.push(p);
  }
  for (const name of oldSources) {
    const legacy=readJSON(join(dir,"..",name,"repo.json"));
    if (!legacy.packages?.length) throw Error("Empty source "+name);
    for (const p of legacy.packages) add(p);
  }
  for (const name of appProjects) {
    for (const p of appPackages(join(dir,"..",name,"src"))) add(p);
  }
  const root=join(dir,"tweaks");
  for (const entry of readdirSync(root,{withFileTypes:true})) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const folder=join(root,entry.name);
    if (existsSync(join(folder,"package.json"))) add(fromFolder(folder));
  }
  packages.sort((a,b)=>a.id<b.id ? -1 : 1);
  packages.sort((a,b)=>a.name<b.name ? -1 : a.name>b.name ? 1 : 0);
  const source={
    name:"Mason Tweaks",
    description:"JinSB tweaks by silentcloud. Install and update each tweak independently.",
    packages
  };
  const payload=JSON.stringify(source,null,1);
  if (Buffer.byteLength(payload)>64*1024*1024) throw Error("Source exceeds the jinsb index size limit");
  return payload;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  if (args.length>1 || (args.length && args[0]!=="--check")) throw Error("Usage: node jinsb/build.mjs [--check]");
  const file=join(here,"repo.json");
  const data=build();
  if (args.includes("--check")) {
    if (readFileSync(file,"utf8")!==data) throw Error("Stale source. Run node jinsb/build.mjs");
  } else if (!existsSync(file) || readFileSync(file,"utf8")!==data) {
    const temp=file+"."+process.pid+".tmp";
    writeFileSync(temp,data,{flag:"wx"});
    renameSync(temp,file);
  }
  console.log(JSON.parse(data).packages.map(p=>p.name+" "+p.version).join(" · "));
}
