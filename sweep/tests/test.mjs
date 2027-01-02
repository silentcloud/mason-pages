import test from "node:test";
import assert from "node:assert/strict";
import {phone,layout,pkg,read,repo,run} from "./host.mjs";

const names=f=>f.rows.map(r=>r.names.join(","));
function ready(opts) {
  const f=phone(opts);
  f.choose(f.rows[1]||f.rows[0]);
  f.enter();
  return f;
}
test("inline source contains exactly one tweak and one persistent switch",()=>{
  const {script,...meta}=pkg;
  assert.deepEqual({...JSON.parse(read("source/source.json")),packages:[pkg]},repo);
  assert.equal(script,read("source/tweaks/Sweep/tweak.js"));
  assert.ok(Buffer.byteLength(script)<0x30000);
  assert.deepEqual(meta,JSON.parse(read("source/tweaks/Sweep/package.json")));
  assert.equal(meta.only,"bar");
  assert.deepEqual(meta.prefs.filter(p=>p.kind!=="note"),
    [{kind:"switch",key:"keepCurrent",title:"Keep Current App",default:true}]);
  assert.doesNotMatch(script,/fetch\(|XMLHttpRequest|UIPasteboard|NSUserDefaults|kill\(|terminateApplication|_deleteAppLayoutsMatchingBundleIdentifier/);
});
test("does nothing outside the resident host, on iPad or on dual displays",()=>{
  const logs=[];
  run({log:m=>logs.push(m),cls:()=>assert.fail("should not touch UIKit")});
  assert.match(logs[0],/Stay without jinsb/);
  for(const opts of [{pad:true},{duo:true}]) {
    const f=ready(opts);
    assert.equal(f.button(),undefined);assert.equal(f.timers.length,0);
  }
});
test("one control only inside the switcher, offscreen work stops on exit",()=>{
  const f=phone();f.tick(1);
  assert.equal(f.scans,0);assert.equal(f.button(),undefined);
  f.choose(f.rows[0]);f.enter();f.event("End");f.tick(1);
  assert.equal(f.win.children.length,1);
  assert.equal(f.scans,1);
  const old=f.button();f.exit();f.tick(2);old.fire();
  assert.equal(f.button(),undefined);assert.equal(f.calls.length,0);
  assert.equal(f.timers.length,0);assert.equal(f.original,5);
});
test("46 pt glass glyph fits between the card and the handoff banner",()=>{
  const f=ready(),b=f.button(),v=b.parent;
  assert.deepEqual(v.frame,[197,822,46,46]);
  assert.equal(b.config.image,"xmark");
  assert.equal(b.label,"Close Others");
  assert.equal(b.title,undefined);
  assert.ok(v.frame[1]>795 && v.frame[1]+46<895);
  assert.equal(v.alpha(),.92);b.down();
  assert.equal(v.scale,.94);assert.equal(v.alpha(),1);
  b.up();assert.equal(v.scale,1);assert.equal(v.alpha(),.92);assert.deepEqual(f.calls,[]);
  const fallback=ready({blur:true});assert.equal(fallback.button().parent.children.length,2);
});
test("common display sizes keep a square hit area outside system gestures",()=>{
  const logic=run({log(){}});
  for (const [w,h] of [[320,568],[375,667],[390,844],[402,874],[440,956],[956,440]]) {
    const [x,y,a,b]=logic.buttonFrame(w,h,[48,0,h<=667?0:34,0]);
    assert.ok(a>=44 && b===a && x>=0 && x+a<=w && y>=48 && y+b<=h-30);
    if(w<h) assert.ok(Math.abs(x+a/2-w/2)<=.5);
  }
});
test("swiping changes the protected app, independent of recency and initial selection",()=>{
  const f=ready();
  f.moving=true;f.tick(.14);assert.equal(f.button().enabled,false);
  assert.ok(f.button().parent.alpha()<.5);f.tap();assert.deepEqual(f.calls,[]);
  f.choose(f.rows[2]);f.card(f.rows[0],[-124,146,280,642]);
  f.moving=false;f.tick(.15);
  assert.equal(f.button().enabled,true);
  f.tap();f.tick(.8);
  assert.deepEqual(names(f),["app.older"]);
  assert.equal(f.calls.length,3);assert.ok(f.calls.flat().includes("app.hiddenOffscreen"));
  assert.equal(f.button(),undefined);assert.equal(f.haptics,1);
});
test("settings take effect immediately and a stale control cannot trigger a clear",()=>{
  const f=ready();const old=f.button();f.prefs(false);f.tick();
  assert.equal(f.button().label,"Close All");
  old.fire();f.tick(.2);assert.equal(f.calls.length,0);
  f.prefs(true);f.tick();assert.equal(f.button().label,"Close Others");
  f.prefs(0);f.tick();f.tap();f.tick(1);assert.deepEqual(names(f),[]);
});
test("single card hides the cross unless Close All is enabled",()=>{
  const f=ready({names:["app.only"]});assert.equal(f.button(),undefined);
  f.prefs(false);f.tick();assert.equal(f.button().enabled,true);f.tap();f.tick(.6);
  assert.deepEqual(names(f),[]);assert.equal(f.button(),undefined);
});
test("no targets or an unreadable protected card never becomes Close All",()=>{
  for (const mode of ["empty","opaque","missing","other-window","no-list-match","ambiguous","hit-conflict","malformed"]) {
    const f=phone();const v=f.choose(f.rows[0]);
    if(mode==="empty") f.rows=[];
    if(mode==="opaque") v.hidden=true;
    if(mode==="missing") f.cards=[];
    if(mode==="other-window") v.window=()=>null;
    if(mode==="no-list-match") f.choose(layout("app.unknown"));
    if(mode==="ambiguous") f.card(f.rows[1],[75,141,300,654]);
    if(mode==="hit-conflict") f.hit=f.card(f.rows[1],[-132,160,290,620]);
    if(mode==="malformed") v.appLayout=()=>layout("app.recent",null);
    f.enter();assert.ok(!f.button()?.enabled,mode);f.button()?.fire();f.tick(.5);
    assert.deepEqual(f.calls,[],mode);
  }
});
test("a moving card or a change in identity during the second reading aborts",()=>{
  for(const mode of ["position","identity","decelerating","missing"]) {
    const f=ready();f.tap();
    if(mode==="position") f.hit.frame[0]+=12;
    if(mode==="identity") f.choose(f.rows[0]);
    if(mode==="decelerating") f.moving=true;
    if(mode==="missing") f.cards=[];
    f.tick(.1);assert.deepEqual(f.calls,[]);assert.equal(f.haptics,0);
    f.moving=false;f.choose(f.rows[0]);f.tick(1);
    assert.ok(f.button()?.enabled);f.tap();f.tick(.6);
    assert.deepEqual(names(f),["app.recent"]);
  }
});
test("all scenes of the centered app and any group containing it survive",()=>{
  const f=phone();
  const extra=layout("app.edit","app.middle"), keep=layout("app.middle","app.viewer");
  f.rows.push(extra,layout("app.viewer"),keep);
  f.choose(keep);f.enter();f.tap();f.tick(1);
  assert.deepEqual(names(f),["app.middle","app.edit,app.middle","app.viewer","app.middle,app.viewer"]);
});
test("home, unreadable, hidden and App Library layouts are excluded",()=>{
  const f=phone({keep:false});
  const sys=layout("com.apple.springboard"),unknown=layout(null);
  const home=layout("app.home");home.items[0].isHomeScreenDisplayItem=()=>true;
  const lib=layout("app.lib");lib.isAppLibrary=()=>true;
  const hidden=layout("app.hidden");hidden.isHidden=()=>true;
  f.rows.push(sys,unknown,home,lib,hidden);f.enter();f.tap();f.tick(1);
  assert.deepEqual(f.rows,[sys,unknown,home,lib,hidden]);
  assert.ok(!f.log.join("").includes("app.hidden"));
});
test("the tap snapshot stays fixed as cards shift, repeated taps do not start new work",()=>{
  const f=ready({names:Array.from({length:28},(_,i)=>"org.test."+i)});
  const button=f.button();
  f.afterRemoval=()=>{
    f.afterRemoval=null;f.choose(f.rows[0]);f.rows.push(layout("app.added"));
  };
  f.tap();button.fire();f.tick(.08);button.fire();f.tick(2);
  assert.deepEqual(names(f),["org.test.1","app.added"]);
  assert.equal(f.calls.length,27);assert.equal(f.haptics,1);
  assert.equal(new Set(f.calls.flat()).size,27);
});
test("a recycled layout is skipped if its identity changes before its turn",()=>{
  const f=ready({keep:false,names:["a","b","c","d","e"]});
  f.tap();assert.equal(f.calls.length,3);
  f.rows[0].items[0].bundleIdentifier=()=>"new";f.tick(.6);
  assert.deepEqual(names(f),["a"]);
});
for(const scenario of ["lock","exit","disable","preference","protectedData","window"]) {
  test(scenario+" stops a batch, including all queued timers",()=>{
    const f=ready({keep:false,names:["a","b","c","d","e","f","g","h"]});
    f.tap();assert.equal(f.calls.length,3);
    if(scenario==="lock"){f.locked=true;f.lockChange();}
    if(scenario==="exit")f.exit();
    if(scenario==="disable") f.onSwitch(false);
    if(scenario==="preference") f.prefs(true);
    if(scenario==="protectedData") f.protectedData=false;
    if(scenario==="window")f.win.hidden=true;
    f.tick(2);assert.equal(f.calls.length,3);
    if(scenario!=="preference")assert.equal(f.button(),undefined);
  });
}
test("no action in peek, extended or locked states",()=>{
  for (const key of ["peek","external","locked"]) {
    const f=phone({keep:false});f[key]=true;f.enter();
    assert.equal(f.button(),undefined);assert.equal(f.scans,0);
  }
});
test("visibility fallback and single-item removal fallback",()=>{
  const f=ready({noHooks:true,itemOnly:true});f.tap();f.tick(.5);
  assert.deepEqual(names(f),["app.middle"]);f.exit();f.tick(1);
  assert.equal(f.button(),undefined);
});
test("unsupported methods, failed calls and iOS refusals do not trigger retries",()=>{
  const a=ready({noRemoval:true});assert.equal(a.button(),undefined);
  assert.ok(a.log.some(m=>m.includes("unavailable")));
  const b=ready();b.raise=true;b.tap();b.tick(2);assert.equal(b.button(),undefined);
  assert.ok(b.log.some(m=>m.includes("failed")));
  const c=ready();c.ignore=true;c.tap();c.tick(.5);
  assert.equal(c.button().label,"Apps Remain");c.tick(2);assert.equal(c.calls.length,3);
});
test("card geometry comes from the page view, with a nonzero window origin",()=>{
  const f=phone();f.win.bounds=()=>[5,12,440,956];
  const front=f.choose(f.rows[2]);front.frame=[0,0,440,956];
  const back=f.card(f.rows[0],[0,0,440,956]);
  front._pageView=()=>Object.assign(Object.create(front),{frame:[75,153,300,654]});
  back._pageView=()=>Object.assign(Object.create(back),{frame:[-133,155,300,650]});
  f.enter();assert.deepEqual(f.button().parent.frame,[202,834,46,46]);
  f.tap();f.tick(1);assert.deepEqual(names(f),["app.older"]);
});
test("rechecks the selected app in every position of the recent list",()=>{
  for(let count=2;count<=12;count++) for(let i=0;i<count;i++) {
    const apps=Array.from({length:count},(_,k)=>"app.position"+k);
    const f=phone({names:apps});f.choose(f.rows[i]);f.enter();f.tap();f.tick(1);
    assert.deepEqual(names(f),[apps[i]]);
    assert.equal(f.calls.length,count-1);
  }
});
test("the installer copies the actual source and has a manual fallback and a reversible demo",async()=>{
  const html=read("index.html");
  const url="https://silentcloud.github.io/mason-pages/jinsb/";
  const address=html.match(/<code id="address">([^<]+)<\/code>/)[1];
  assert.equal(address,url);
  assert.ok(read("README.md").includes(address));
  const shared=JSON.parse(read("../jinsb/repo.json"));
  const version=shared.packages.find(p=>p.id===pkg.id).version;
  assert.match(html,/Mason Tweaks → Sweep/);
  assert.ok(read("README.md").includes("Keep Current App"));
  const js=html.split("<script>")[1].split("</script>")[0];
  const install=new Function("document","window","navigator","fetch","setTimeout",js.replace(/verify\(\);\s*$/,"return verify();"));
  for(const online of [true,false]) {
    const timers=[];
    let copied,selected,scene;
    const nodes=Object.fromEntries(["address","status","hint","preview","demo","copy"].map(id=>[id,{
      dataset:{},addEventListener(name,fn){this[name]=fn;},
      classList:{add:k=>scene=k,remove:()=>scene=null}
    }]));
    nodes.address.textContent=address;
    const doc={getElementById:k=>nodes[k],createRange:()=>({selectNodeContents:v=>selected=v})};
    const win={getSelection:()=>({removeAllRanges(){},addRange(){}})};
    const nav=online?{clipboard:{writeText:async v=>copied=v}}:{};
    await install(doc,win,nav,async path=>{
      assert.equal(path,url+"repo.json");return {ok:online,json:async()=>shared};
    },fn=>timers.push(fn));
    assert.equal(nodes.status.textContent,online?"jinsb · v"+version:"Try the raw source");
    await nodes.copy.click();
    if (online) assert.equal(copied,address); else assert.equal(selected,nodes.address);
    nodes.demo.click();assert.equal(scene,"cleared");timers.forEach(fn=>fn());
    assert.equal(scene,null);assert.equal(nodes.demo.disabled,false);
  }
});

test("0.1.1 describes the foreground behavior and keeps the existing switch",()=>{
  assert.equal(pkg.version,"0.1.1");
  assert.ok(pkg.script.includes("Sweep "+pkg.version+" ready"));
  assert.match(pkg.prefs.find(v=>v.kind==="note").title,/foreground/);
  assert.match(read("README.md"),/0\.1\.1/);
  assert.match(read("index.html"),/foreground/);
});
test("selects the card centered at tap time once, after the last offscreen batch",()=>{
  const f=ready({names:Array.from({length:30},(_,i)=>"test.a"+i)});
  const wanted=f.rows[16],v=f.choose(wanted),button=f.button();
  button.fire();button.fire();f.tick(.2);
  assert.equal(f.selected.length,0);assert.ok(f.rows.length>1);
  f.tick(.24);
  assert.deepEqual(f.rows,[wanted]);assert.equal(f.selected.length,0);
  f.tick(1);button.fire();f.tick(1);
  assert.equal(f.selected.length,1);
  assert.equal(f.selected[0].view,v);
  assert.equal(f.selected[0].row,wanted);
  assert.deepEqual(f.selected[0].remaining,[wanted]);
  assert.equal(f.calls.length,29);assert.equal(f.visible,false);
  assert.equal(f.timers.length,0);
});
test("Close All never activates an app even when iOS leaves a card",()=>{
  for(const ignore of [true,false]){
    const f=ready({keep:false});f.ignore=ignore;
    f.tap();f.tick(2);
    assert.equal(f.selected.length,0);assert.equal(f.rows.length,ignore?4:0);
  }
});
test("same app in two scenes returns to the chosen scene via a fresh card view",()=>{
  const f=phone();const a=layout("app.notes"),b=layout("app.notes");
  a.items[0].uniqueIdentifier=()=>"notes-a";b.items[0].uniqueIdentifier=()=>"notes-b";
  f.rows.push(a,b);f.choose(b);f.enter();f.tap();f.tick(.1);
  const rebuilt=layout("app.notes");
  rebuilt.items[0].uniqueIdentifier=()=>"notes-b";
  const live=f.choose(rebuilt);
  f.tick(1);
  assert.deepEqual(f.rows,[a,b]);assert.equal(f.selected.length,1);
  assert.equal(f.selected[0].view,live);
});
test("another scene of the same app never substitutes for the original one",()=>{
  for(const time of [.02,.1]){
    const f=ready();const wanted=f.rows[1];
    wanted.items[0].uniqueIdentifier=()=>"scene-1";
    f.tap();f.tick(time);
    const substitute=layout(wanted.names[0]);
    substitute.items[0].uniqueIdentifier=()=>"scene-2";
    f.choose(substitute);f.tick(1);
    assert.equal(f.selected.length,0);
    if(time<.055) assert.equal(f.calls.length,0);
  }
});
test("settling animation can delay selection without resending close requests",()=>{
  const f=ready({noDelegate:true,stayVisible:true});
  f.tap();f.tick(.1);f.notSelectable=true;f.tick(.22);
  assert.equal(f.selected.length,0);
  f.notSelectable=false;f.selectionBlocked=true;f.tick(.1);
  assert.equal(f.selected.length,0);
  f.selectionBlocked=false;f.tick(.12);
  assert.equal(f.selected.length,1);f.tick(2);
  assert.equal(f.selected.length,1);assert.equal(f.calls.length,3);
});
test("missing selection support or rejected removal leaves the switcher open",()=>{
  for(const opt of ["noSelection","notSelectable","ignore","selectionBlocked"]) {
    const f=ready({noSelection:opt==="noSelection"});f[opt]=true;f.tap();f.tick(2);
    assert.equal(f.calls.length,3);assert.equal(f.selected.length,0);
    assert.equal(f.visible,true);assert.ok(!f.log.join("").includes("app.middle"));
  }
});
for (const action of ["exit and reenter","lock and unlock","preference","disable","new gesture","lost card","window changed","another app appeared"]) {
  test(action+" cancels the pending foreground action after all removals",()=>{
    const f=ready();
    f.tap();f.tick(.1);
    assert.equal(f.rows.length,1);
    assert.equal(f.selected.length,0);
    if (action==="exit and reenter") {f.exit();f.enter();}
    if (action==="lock and unlock") {f.locked=true;f.lockChange();f.locked=false;f.lockChange();}
    if (action==="preference") f.prefs(false);
    if (action==="disable") f.onSwitch(false);
    if (action==="new gesture") f.tracking=true;
    if (action==="lost card") f.rows=[];
    if (action==="window changed") f.controller.switcherWindow=()=>null;
    if (action==="another app appeared") f.rows.push(layout("app.new"));
    f.tick(2);assert.equal(f.selected.length,0);
    assert.equal(f.calls.length,3);
  });
}
