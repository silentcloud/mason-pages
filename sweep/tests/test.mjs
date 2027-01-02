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
test("inline source contains exactly one tweak and two persistent switches",()=>{
  const {script,...meta}=pkg;
  assert.deepEqual({...JSON.parse(read("source/source.json")),packages:[pkg]},repo);
  assert.equal(script,read("source/tweaks/Sweep/tweak.js"));
  assert.ok(Buffer.byteLength(script)<0x30000);
  assert.deepEqual(meta,JSON.parse(read("source/tweaks/Sweep/package.json")));
  assert.equal(meta.only,"bar");
  assert.deepEqual(meta.prefs.filter(p=>p.kind!=="note"),
    [{kind:"switch",key:"keepCurrent",title:"Keep Current App",default:true},
     {kind:"switch",key:"editWhitelist",title:"Edit Whitelist",default:false}]);
  assert.doesNotMatch(script,/fetch\(|XMLHttpRequest|UIPasteboard|kill\(|terminateApplication|_deleteAppLayoutsMatchingBundleIdentifier/);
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
test("a late switcher window gets one control as soon as its bounds are usable",()=>{
  for(const mode of ["detached","hidden","fading","zero-size","late visibility"]) {
    const f=phone();f.choose(f.rows[1]);
    if (mode==="detached") f.controller.switcherWindow=()=>null;
    if (mode==="hidden") f.win.hidden=true;
    if (mode==="fading") f.win.opacity=0;
    if (mode==="zero-size") f.win.frame=[0,0,0,0];
    if (mode==="late visibility") f.controller.isMainSwitcherVisible=()=>false;
    f.enter();f.tick(.09);
    assert.equal(f.button(),undefined,mode);
    f.controller.switcherWindow=()=>f.win;f.controller.isMainSwitcherVisible=()=>f.visible;
    f.win.hidden=false;f.win.opacity=1;f.win.frame=[0,0,440,956];
    f.tick(.45);
    assert.ok(f.button()?.enabled,mode);
    assert.equal(f.win.children.length,1,mode);
    assert.equal(f.scans,1,mode);
    f.exit();f.tick(1);assert.equal(f.timers.length,0,mode);
  }
});
test("pending opens expire, and cannot reappear on exit, lock or disable",()=>{
  for (const action of ["expire","exit","lock","disable"]) {
    const f=phone();f.choose(f.rows[0]);f.win.hidden=true;f.enter();
    if(action==="expire") f.tick(1);
    if(action==="exit") f.exit();
    if(action==="lock"){f.locked=true;f.lockChange();}
    if(action==="disable") f.onSwitch(false);
    f.win.hidden=false;f.tick(1);
    assert.equal(f.button(),undefined,action);
    assert.equal(f.timers.length,0);
    assert.equal(f.scans,0);
  }
});
test("the glass control stays dim until its card has stopped moving",()=>{
  const f=phone();const card=f.choose(f.rows[0]);
  f.setVisible(true);f.tick(.06);
  assert.equal(f.button().enabled,false);
  card.frame[0]+=18;f.tick(.045);f.tap();
  assert.equal(f.button().enabled,false);
  assert.equal(f.haptics,0);
  f.tick(.25);assert.equal(f.button().enabled,true);assert.deepEqual(f.calls,[]);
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
test("the offset middle card lights up above overlapping neighbors and reopens",()=>{
  // Portrait stack at the end, middle and opposite end, in display points.
  for (const [frontX,behindX,hit] of [[102,23,true],[109,28,true],[102,23,false],[70,12,true]]) {
    const f=phone();
    f.choose(f.rows[0]);f.enter();
    f.moving=true;f.tick(.14);assert.equal(f.button().enabled,false);
    const middle=f.rows[2],front=f.choose(middle);
    front.frame=[frontX,140,302,656];
    f.card(f.rows[3],[behindX,144,300,648]);
    f.card(f.rows[1],[337,138,303,661]);
    f.hit=hit?Object.assign(Object.create(front),{type:null,superview:()=>front}):null;
    f.moving=false;f.tick(.2);
    assert.equal(f.button()?.enabled,true);
    assert.equal(f.button().parent.alpha(),.92);
    f.tap();f.tick(1);
    assert.deepEqual(f.rows,[middle]);assert.equal(f.selected[0]?.view,front);
    assert.equal(f.home.length,0);
  }
});
test("no guess when a perfectly balanced stack has no visible hit target",()=>{
  const f=phone();f.card(f.rows[0],[39,140,300,655]);f.card(f.rows[1],[101,140,300,655]);
  f.enter();f.tick(.7);assert.ok(!f.button()?.enabled);f.tap();f.tick(.5);
  assert.deepEqual(f.calls,[]);assert.equal(f.home.length,0);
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
    if(mode==="ambiguous") { f.card(f.rows[1],[75,141,300,654]); f.hit=null; }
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
test("a new scene reusing a queued layout is not closed even if the app is unchanged",()=>{
  const f=ready({keep:false,names:["a","b","c","d","e"]});
  const item=f.rows[0].items[0];item.uniqueIdentifier=()=>"old";
  f.tap();assert.equal(f.calls.length,3);
  item.uniqueIdentifier=()=>"new";f.tick(.8);
  assert.deepEqual(names(f),["a"]);assert.equal(f.calls.length,4);
});
test("a different scene in Recents cannot stand in for the chosen scene at tap time",()=>{
  const f=ready(),chosen=f.rows[1],replacement=layout("app.middle");
  chosen.items[0].uniqueIdentifier=()=>"old";
  replacement.items[0].uniqueIdentifier=()=>"new";
  f.rows[1]=replacement;
  f.tap();f.tick(1);
  assert.deepEqual(f.calls,[]);assert.equal(f.selected.length,0);assert.equal(f.haptics,0);
});
test("losing the protected scene stops the remaining removals immediately",()=>{
  for(const mode of ["during","between","reused"]) {
    const f=ready({names:["a","b","c","d","e","f","g","h"]});
    const chosen=f.rows[1];chosen.items[0].uniqueIdentifier=()=>"original";
    const lose=()=>{ f.rows=f.rows.filter(v=>v!==chosen); };
    if (mode==="during") f.afterRemoval=lose;
    f.tap();f.tick(.06);
    if (mode==="between") lose();
    if (mode==="reused") chosen.items[0].uniqueIdentifier=()=>"another";
    f.tick(1.5);
    assert.equal(f.calls.length,mode==="during"?1:3,mode);
    assert.equal(f.selected.length,0,mode);
    assert.ok(f.rows.length>=4,mode);
  }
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

test("0.1.5 describes foreground and Home behavior and keeps the existing switch",()=>{
  assert.equal(pkg.version,"0.1.5");
  assert.ok(pkg.script.includes("Sweep "+pkg.version+" ready"));
  assert.match(pkg.prefs.find(v=>v.kind==="note").title,/foreground/);
  assert.match(pkg.prefs.find(v=>v.kind==="note").title,/Home Screen/);
  assert.match(read("README.md"),/0\.1\.5/);
  assert.match(read("index.html"),/Home Screen/);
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
    assert.equal(f.home.length,ignore?0:1);assert.equal(f.visible,ignore);
  }
});
test("the last removal returns to Home, including the two alternate dismissal paths",()=>{
  for(const [options,expected] of [
    [{},["activate"]],[{noHome:true},["tap"]],[{rejectHome:true},["activate","tap"]],
    [{noHome:true,noBackground:true},["dismiss"]]
  ]) {
    const f=ready({...options,keep:false,names:["a","b","c","d","e"]});
    f.tap();f.tick(.1);assert.equal(f.home.length,0);
    f.tick(1.5);assert.deepEqual(f.home.map(call=>call.path),expected);
    assert.ok(f.home.every(call=>!call.remaining.length));
    assert.equal(f.visible,false);assert.equal(f.selected.length,0);
    assert.equal(f.brought.length,0);assert.equal(f.button(),undefined);
    assert.equal(f.timers.length,0);
  }
});
test("Home waits for removal confirmation and never repeats a close request",()=>{
  const f=ready({keep:false});f.ignore=true;
  f.tap();f.tick(.28);assert.equal(f.home.length,0);
  f.rows=[];f.tick(1);assert.equal(f.home.length,1);assert.equal(f.calls.length,4);
});
test("an acknowledged but stuck Home transition tries each available exit once on the same empty switcher",()=>{
  for (const action of ["stuck","new app","lock","gesture","exit","prefs","disable"]) {
    const f=ready({keep:false,stayVisible:true});
    f.tap();f.tick(.3);
    assert.deepEqual(f.home.map(h=>h.path),["activate"]);
    if(action==="new app") f.rows.push(layout("app.new"));
    if(action==="lock") { f.locked=true;f.lockChange(); }
    if(action==="gesture") f.tracking=true;
    if(action==="exit") { f.exit();f.enter(); }
    if(action==="prefs") f.prefs(true);
    if(action==="disable") f.onSwitch(false);
    f.tick(2);
    assert.deepEqual(f.home.map(h=>h.path),action==="stuck"?["activate","tap","dismiss"]:["activate"],action);
    assert.equal(f.calls.length,4);
  }
});
test("Home is cancelled when the user takes over, leaves or opens something",()=>{
  for (const action of ["gesture","lock","exit","switch","prefs","new card","new window"]) {
    const f=ready({keep:false});f.tap();f.tick(.1);assert.equal(f.rows.length,0);
    if(action==="gesture") f.tracking=true;
    if(action==="lock") { f.locked=true;f.lockChange(); }
    if(action==="exit") { f.exit();f.enter(); }
    if(action==="switch") f.onSwitch(false);
    if(action==="prefs") f.prefs(true);
    if(action==="new card") f.rows.push(layout("app.new"));
    if(action==="new window") f.controller.switcherWindow=()=>null;
    f.tick(2);assert.equal(f.home.length,0,action);assert.equal(f.brought.length,0,action);
  }
});
test("no switcher toggle when all Home operations are unavailable",()=>{
  const f=ready({keep:false,noHome:true,noBackground:true,noDismiss:true});
  f.tap();f.tick(2);
  assert.equal(f.home.length,0);assert.equal(f.selected.length,0);
  assert.ok(f.log.some(s=>s.includes("Home transition unavailable")));
});
test("empty blurred switcher returns Home if iOS drops the last layout too",()=>{
  const f=ready();f.tap();f.tick(.1);
  f.rows=[];f.cards=[];f.hit=null;f.tick(1.5);
  assert.equal(f.home.length,1);assert.equal(f.selected.length,0);assert.equal(f.visible,false);
});
test("a retained layout without a thumbnail can return only to the original scene",()=>{
  for(const mode of ["exact","different","gesture","multiple","veto"]) {
    const f=ready();const chosen=f.rows[1];
    chosen.items[0].uniqueIdentifier=()=>"first";
    f.tap();f.tick(.1);
    if(mode==="veto") f.selectionBlocked=true;
    else { f.cards=[];f.hit=null; }
    if(mode==="different") chosen.items[0].uniqueIdentifier=()=>"second";
    if(mode==="gesture") f.tracking=true;
    if(mode==="multiple") f.rows.push(layout("app.middle"));
    f.tick(1.5);
    assert.deepEqual(f.brought,mode==="exact"?[chosen]:[],mode);
    assert.equal(f.home.length,0,mode);assert.equal(f.selected.length,0,mode);
  }
});
test("a stuck blank view can exit without removing the retained layout or interrupting a new card",()=>{
  for(const action of ["blank","reappeared","changed","lock","gesture"]) {
    const f=ready({stayVisible:true}),chosen=f.rows[1];
    f.tap();f.tick(.1);f.cards=[];f.hit=null;f.tick(.7);
    assert.deepEqual(f.brought,[chosen]);assert.equal(f.home.length,0);
    if (action==="reappeared") f.choose(chosen);
    if (action==="changed") f.rows.push(layout("another.app"));
    if (action==="lock") { f.locked=true;f.lockChange(); }
    if (action==="gesture") f.tracking=true;
    f.tick(2);
    assert.equal(f.home.length,action==="blank"?1:0,action);
    assert.equal(f.calls.length,3);assert.ok(f.rows.includes(chosen));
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
test("a delegate without selection support can defer to the switcher, but a veto wins",()=>{
  for(const blocked of [false,true]) {
    const f=ready();const wanted=f.hit;
    const delegate=Object.assign(Object.create(f.content),{
      didSelectContainer_modifierFlags_:undefined,
      canSelectContainer_numberOfTaps_:()=>!blocked
    });
    wanted.delegate=()=>delegate;
    f.tap();f.tick(1.5);
    assert.equal(f.selected.length,blocked?0:1);
    if(!blocked) assert.equal(f.selected[0].view,wanted);
    assert.equal(f.calls.length,3);
  }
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

test("middle cards light up in the portrait stack even with equal container bounds",()=>{
  for (const method of ["deck","chain","scan","hit","location","exposed"]) {
    const f=phone({nativeExit:true});
    f.win.frame=[0,0,318,691];
    const [a,b,c,d]=f.rows;
    const v=f.card(c,[74,101,218,474]);
    f.card(a,[244,97,221,482]);
    const back=f.card(d,method==="exposed"?[27,105,212,466]:v.frame.slice());
    if (["deck","chain","scan"].includes(method)) {
      f.deck([d,c,a,b],1,method);
      // A container underneath the card can intercept a window hit.
      f.hit=back;
    }
    if (method==="hit") f.hit=v;
    if (method==="location") {
      for(const row of f.rows) row.environment=()=>2;
      f.content.viewIfLoaded=()=>Object.assign(Object.create(f.win),{
        convertPoint_fromView_:(p,win)=>win===f.win ? [p[0]-5,p[1]-10] : null
      });
      f.content._itemContainerAtLocation_environment_=(p,env)=>
        env===2 && p[0]===154 && p[1]===335.5 ? v : null;
    }
    f.enter();f.tick(.18);
    assert.equal(f.button()?.enabled,true,method);
    assert.equal(f.button().parent.alpha(),.92,method);
    if (method==="deck" || method==="chain") assert.equal(f.scans,0);
    f.tap();f.tick(1.7);
    assert.deepEqual(f.rows,[c],method);
    assert.equal(f.requests.length,1,method);
    assert.equal(f.requests[0].layout,c,method);
    assert.deepEqual(f.requests[0].remaining,[c]);
    assert.equal(f.visible,false);
    assert.equal(f.timers.length,0);
  }
});
test("the visible portion can be centered while the covered card has a closer geometric center",()=>{
  const f=phone();
  f.card(f.rows[0],[31,145,300,654]);
  const wanted=f.card(f.rows[2],[110,145,302,654]);
  f.card(f.rows[1],[331,143,303,659]);
  f.enter();f.tick(.2);
  assert.equal(f.button().enabled,true);f.tap();f.tick(1.2);
  assert.equal(f.selected[0]?.view,wanted);
});
test("swiping through a four-card deck arms both middle positions and protects only the tapped card",()=>{
  for (const selected of [1,2]){
    const f=phone({nativeExit:true});
    const order=[f.rows[0],f.rows[2],f.rows[1],f.rows[3]];
    const wanted=order[selected];
    for (const row of order) f.card(row,[0,0,440,956]);
    f.deck(order,0);
    f.scroll.contentOffset=()=>[320*f.index,0];
    f.enter();
    for (const i of [1,2,3,2,1,selected]){
      f.tracking=true;f.tick(.14);assert.equal(f.button().enabled,false);
      f.index=i;f.tick(.09);f.tracking=false;
      f.moving=true; // a stale deceleration flag with an unchanged actual offset
      f.tick(.36);assert.equal(f.button().enabled,true);
    }
    f.tap();f.tick(1.2);
    assert.deepEqual(f.rows,[wanted]);
    assert.equal(f.requests[0]?.layout,wanted);
    assert.equal(f.calls.length,3);assert.equal(f.visible,false);
  }
});
test("an invalid deck index cannot select a row from Recents",()=>{
  for(const index of [-1,NaN,4,0.5,Number.MAX_SAFE_INTEGER+1]){
    const f=phone();f.deck(f.rows,index);f.card(f.rows[0]);f.card(f.rows[1]);
    f.enter();f.tick(.25);assert.equal(f.button().enabled,false);
    f.tap();f.tick(1);assert.deepEqual(f.calls,[]);
  }
});
test("deck identity and the real scroll offset are rechecked at tap time",()=>{
  for(const action of ["offset","index","finger"]) {
    const f=phone({nativeExit:true});
    let x=100;
    f.scroll.contentOffset=()=>[x,0];f.deck(f.rows,1);
    f.card(f.rows[1]);f.card(f.rows[2]);f.enter();f.tap();
    if(action==="offset") x+=3;
    if(action==="index") f.index=2;
    if(action==="finger") f.tracking=true;
    f.tick(.15);assert.deepEqual(f.calls,[]);assert.equal(f.requests.length,0);
  }
});
test("full-screen requests use the retained scene, with or without a live thumbnail",()=>{
  for (const mode of ["visible","gone","offscreen","rebuilt","slow"]) {
    const f=ready({nativeExit:mode==="slow"?"slow":true,launch:true});
    const chosen=f.rows[1];chosen.items[0].uniqueIdentifier=()=>"the-original";
    f.tap();f.tick(.1);
    if(mode==="gone") {f.cards=[];f.hit=null;}
    if(mode==="offscreen") {f.hit.frame[0]=-330;f.hit=null;}
    if(mode==="rebuilt") {
      f.rows=[layout("app.middle")];
      f.rows[0].items[0].uniqueIdentifier=()=>"the-original";
    }
    f.tick(2);
    assert.equal(f.requests.length,1,mode);
    assert.equal(f.requests[0].layout,f.rows[0]);
    assert.deepEqual(f.requests[0].remaining,f.rows);
    assert.deepEqual(f.launched,[]);assert.deepEqual(f.home,[]);
    assert.equal(f.visible,false);assert.equal(f.timers.length,0);
  }
});
test("a failed or cancelled app transition can open only the exact single remaining app",()=>{
  for (const mode of ["stuck","cancelled","error",false]) {
    const f=ready({nativeExit:mode,launch:true});
    f.tap();f.tick(.15);assert.equal(f.launched.length,0);
    f.tick(2);
    assert.equal(f.requests.length,mode?1:0);
    assert.deepEqual(f.launched,["app.middle"]);
    assert.equal(f.calls.length,3);assert.equal(f.visible,false);
    assert.equal(f.selected.length,0);assert.equal(f.home.length,0);
    assert.ok(!f.log.join("").includes("app.middle"));assert.equal(f.timers.length,0);
  }
});
test("no bundle launch for ambiguous scenes or after an intervening action",()=>{
  for (const mode of ["two scenes","replacement","other app","finger","lock","exit","preference","disabled"]) {
    const f=ready({nativeExit:"stuck",launch:true});
    const chosen=f.rows[1];
    chosen.items[0].uniqueIdentifier=()=>"original";
    if(mode==="two scenes") f.rows.push(layout("app.middle"));
    f.tap();f.tick(.36);assert.equal(f.requests.length,1,mode);
    if(mode==="two scenes") f.rows=[chosen];
    if(mode==="replacement") chosen.items[0].uniqueIdentifier=()=>"another";
    if(mode==="other app") f.rows.push(layout("added"));
    if(mode==="finger") f.tracking=true;
    if(mode==="lock") {f.locked=true;f.lockChange();}
    if(mode==="exit") {f.exit();f.enter();}
    if(mode==="preference") f.prefs(false);
    if(mode==="disabled") f.onSwitch(false);
    f.tick(2);
    assert.deepEqual(f.launched,[],mode);assert.deepEqual(f.home,[],mode);
    assert.equal(f.calls.length,3,mode);
  }
});
test("an empty switcher takes a Home transition even during post-removal deceleration",()=>{
  for (const mode of [true,"slow","stuck","cancelled","error"]) {
    const f=ready({nativeExit:mode,homePress:true,keep:false,launch:true});
    f.tap();f.tick(.1);
    f.moving=true;f.hit=null;f.cards=[];f.tick(2);
    assert.equal(f.requests.length,1,mode);
    assert.equal(f.requests[0].layout,null);assert.deepEqual(f.requests[0].remaining,[]);
    assert.deepEqual(f.home.map(h=>h.path),mode===true || mode==="slow"?[]:["press"]);
    assert.equal(f.calls.length,4);assert.equal(f.launched.length,0);
    assert.equal(f.visible,false);assert.equal(f.timers.length,0);
  }
});
test("a layout change at the final removal cannot swallow the pending exit",()=>{
  for(const keep of [false,true]) {
    const f=ready({keep,nativeExit:true});
    const chosen=f.rows[1];
    f.afterRemoval=()=>{
      if(f.rows.length===Number(keep)) f.event("Begin");
    };
    f.tap();f.tick(.36);assert.equal(f.requests.length,0);
    f.event("End");f.tick(1.4);
    assert.equal(f.requests.length,1);
    assert.equal(f.requests[0].layout,keep?chosen:null);
    assert.equal(f.calls.length,keep?3:4);
    assert.equal(f.visible,false);assert.equal(f.timers.length,0);
  }
});
test("a gesture observed between exit attempts cancels even if the user lifts before the next attempt",()=>{
  for(const keep of [false,true]) {
    const f=ready({keep,nativeExit:"stuck",launch:true,homePress:true});
    f.tap();f.tick(.31);assert.equal(f.requests.length,1);
    f.tracking=true;f.tick(.29);f.tracking=false;
    f.tick(1.6);
    assert.deepEqual(f.launched,[]);assert.deepEqual(f.home,[]);
    assert.equal(f.selected.length,0);assert.equal(f.visible,true);
  }
});
test("a removed neighbor's stale thumbnail cannot block the retained layout",()=>{
  for(const mode of ["removed","not selectable","unrelated","veto"]) {
    const f=ready({nativeExit:true,launch:true});
    const chosen=f.rows[1],closing=f.rows[2];
    f.tap();f.tick(.12);
    if(mode==="removed") f.choose(closing);
    if(mode==="not selectable") f.notSelectable=true;
    if(mode==="unrelated") f.choose(layout("app.unrelated"));
    if(mode==="veto") f.selectionBlocked=true;
    f.tick(1.9);
    const allowed=mode==="removed" || mode==="not selectable";
    assert.deepEqual(f.rows,[chosen]);
    assert.equal(f.requests.length,allowed?1:0,mode);
    if(allowed) assert.equal(f.requests[0].layout,chosen);
    assert.deepEqual(f.launched,[]);assert.deepEqual(f.selected,[]);
  }
});

test("whitelist keeps named apps in both modes and opens only the selected destination",()=>{
  for (const keep of [true,false]) {
    const f=ready({keep,nativeExit:true,whitelist:["com.tencent.xin","com.nssurge.inc.surge-ios","ph.telegra.Telegraph"],
      names:["com.tencent.xin","app.selected","app.extra","com.nssurge.inc.surge-ios","ph.telegra.Telegraph"]});
    const chosen=f.rows[1], neighbor=f.rows[0];
    assert.equal(f.button().label,"Close Others");
    f.tap();f.tick(.12);f.choose(neighbor);f.tick(1.6);
    assert.deepEqual(names(f),["com.tencent.xin",...(keep?["app.selected"]:[]),"com.nssurge.inc.surge-ios","ph.telegra.Telegraph"]);
    assert.equal(f.requests.length,1);assert.equal(f.requests[0].layout,keep?chosen:null);
    assert.equal(f.visible,false);
    assert.deepEqual(f.launched,[]);
    assert.doesNotMatch(f.log.join(""),/微信|com.tencent|Surge|telegra/i);
  }
});
test("whitelisted groups and every window survive, including an already protected center",()=>{
  const f=phone({keep:true,whitelist:["app.notes"],nativeExit:true,names:["app.notes","app.notes","app.close"]});
  f.rows[0].items[0].uniqueIdentifier=()=>"A";
  f.rows[1].items[0].uniqueIdentifier=()=>"B";
  const chosen=f.rows[1];
  f.rows.push(layout("app.another","app.notes"),layout("app.another"));
  f.choose(chosen);f.enter();f.tap();f.tick(1.6);
  assert.deepEqual(names(f),["app.notes","app.notes","app.another,app.notes"]);
  assert.equal(f.requests[0].layout,chosen);
});
test("editing an all-protected list refreshes the button and invalidates stale taps",()=>{
  const f=ready({keep:false,names:["app.one","app.two"]}),old=f.button();
  f.toggleEditor();f.tick(.3);const picker=f.picker();picker.row("app.one").fire();picker.row("app.two").fire();picker.save.fire();f.tick(.5);old.fire();f.tick(.6);
  assert.equal(f.button(),undefined);assert.equal(f.calls.length,0);
  f.toggleEditor();f.tick(.3);const again=f.picker();again.row("app.one").fire();again.row("app.two").fire();again.save.fire();f.tick(.3);assert.equal(f.button().label,"Close All");
  f.tap();f.tick(1);assert.deepEqual(f.rows,[]);
});
test("nothing can close until the protected center moves onto a listed card",()=>{
  const f=ready({keep:true,whitelist:["app.one"],names:["app.one","app.two"]});
  assert.equal(f.button(),undefined);
  f.choose(f.rows[0]);f.tick(.8);assert.ok(f.button()?.enabled);
  f.tap();f.tick(1);assert.deepEqual(names(f),["app.one"]);
});
test("changing the whitelist stops work before another removal or exit",()=>{
  for(const action of ["callback","between","during","exit"]) {
    const f=ready({keep:false,nativeExit:true,names:["app.one","app.two","app.three","app.four","app.five"]});
    if(action==="during") f.afterRemoval=()=>{f.edit=true;};
    f.tap();
    if(action==="callback") f.toggleEditor();
    if(action==="between") f.edit=true;
    if(action==="exit") {f.tick(.12);f.toggleEditor();}
    f.tick(1.5);
    assert.equal(f.calls.length,action==="during"?1:action==="exit"?5:3,action);
    assert.equal(f.requests.length,0,action);
  }
});
test("a whitelisted neighbor never becomes the fallback foreground app",()=>{
  const f=ready({keep:true,launch:true,whitelist:["app.recent"]});
  const saved=f.rows[0];
  f.tap();f.tick(.1);f.choose(saved);f.tick(1.7);
  assert.deepEqual(names(f),["app.recent","app.middle"]);
  assert.deepEqual(f.launched,["app.middle"]);
  assert.equal(f.selected.length,0);
});

const pickerApps=[["app.notes","Notes"],["app.mail","Mail"],["app.music","Music"]];
test("both switch directions open the picker, loading the saved flag never opens it",()=>{
  for(const edit of [false,true]) {
    const f=phone({edit,names:[],installed:pickerApps});
    f.tick(.3);f.onPrefs();f.prefs(false);f.tick(.2);
    assert.equal(f.windows.length,0);
    for (let i=0;i<2;i++) {
      f.toggleEditor();f.tick(.2);
      const p=f.picker();
      assert.equal(p.title.text,"Whitelist");
      assert.equal(p.count.text,"0 apps selected");
      assert.equal(p.save.title,"Save");assert.equal(p.cancel.title,"Cancel");
      assert.deepEqual(p.rows().map(b=>b.label),["Mail","Music","Notes"]);
      p.row("Mail").fire();p.row("Notes").fire();
      assert.equal(p.count.text,"2 apps selected");
      assert.equal(p.row("Notes").accessValue,"Selected");
      assert.equal(p.row("Notes").children[2].hidden,false);
      assert.deepEqual(f.saved(),[]);
      if(i===0) p.cancel.fire(); else p.background.fire();
      f.tick(.4);assert.equal(f.picker(),null);assert.deepEqual(f.saved(),[]);
      assert.equal(f.timers.length,0);
    }
  }
});
test("Save persists only chosen bundle IDs across restarts, preserves settings and allows removal",()=>{
  const storage={}, names=pickerApps.map(row=>row[0]);
  const f=phone({names,installed:pickerApps,storage,keep:false});
  f.toggleEditor();f.tick(.3);
  const p=f.picker();p.row("Notes").fire();p.row("Music").fire();p.save.fire();f.tick(.4);
  assert.equal(p.win.hidden,true);assert.equal(p.win.scene,null);
  assert.deepEqual(f.saved(),["app.music","app.notes"]);
  assert.deepEqual(Object.keys(storage),["io.github.silentcloud.sweep.whitelist.v1"]);
  const g=phone({names,installed:pickerApps,storage,edit:true,keep:false,nativeExit:true});
  g.tick(.2);assert.equal(g.windows.length,0);
  g.toggleEditor();g.tick(.3);
  const again=g.picker();
  assert.deepEqual(again.rows().map(b=>b.label),["Music","Notes","Mail"]);
  assert.equal(again.row("Music").accessValue,"Selected");
  again.row("Music").fire();again.save.fire();g.tick(.3);
  assert.deepEqual(g.saved(),["app.notes"]);
  g.enter();g.tap();g.tick(1);
  assert.deepEqual(g.rows.map(x=>x.names),[["app.notes"]]);assert.equal(g.requests[0].layout,null);
  assert.doesNotMatch([...f.log,...g.log].join(""),/app.notes|app.music|Notes|Music/);
});
test("the picker filters internal and hidden apps, distinguishes duplicate titles and deduplicates IDs",()=>{
  const f=phone({names:["app.h","app.h2","app.a"],hidden:["app.h2"],installed:[
    ["app.a","Work"],["app.b","Work"],["app.b","Work"],
    ["com.apple.springboard","Home"],["app.h","Hidden",{hidden:true}],
    ["app.system","Daemon",{internal:true}],["app.removed","Gone",{uninstalled:true}]
  ]});
  f.toggleEditor();f.tick(.4);const p=f.picker();
  assert.deepEqual(p.rows().map(b=>b.label),["Work, app.a","Work, app.b"]);
  p.row("Work, app.b").fire();p.save.fire();assert.deepEqual(f.saved(),["app.b"]);
});
test("large app lists scroll with bounded views and preserve checkmarks offscreen",()=>{
  const installed=Array.from({length:300},(_,i)=>["app."+i,"App "+String(i).padStart(3,"0")]);
  const f=phone({names:[],installed});f.toggleEditor();f.tick(.08);
  const p=f.picker();assert.equal(p.save.enabled,false);f.tick(.8);
  assert.equal(p.save.enabled,true);assert.ok(p.rows().length<25);
  const first=p.row("App 000");first.fire();
  p.scroll.scrollOffset[1]=285*56;f.tick(.3);assert.equal(first.parent,null);
  first.fire();p.row("App 299").fire();assert.ok(p.rows().length<25);
  p.scroll.scrollOffset[1]=0;f.tick(.2);
  assert.equal(p.row("App 000").accessValue,"Selected");
  p.save.fire();f.tick(.4);assert.deepEqual(f.saved(),["app.0","app.299"]);
  assert.equal(f.timers.length,0);
});
test("editor closes safely on lock, disable, transition, screen change or loss of protected data",()=>{
  for(const event of ["lock","disable","switch","scene","data","before"]) {
    const f=phone({names:[],installed:pickerApps,whitelist:["app.notes"]});
    f.toggleEditor();
    if(event==="before") {f.locked=true;f.lockChange();}
    f.tick(.3);
    if(event==="before"){assert.equal(f.windows.length,0);continue;}
    const p=f.picker();p.row("Mail").fire();
    if(event==="lock"){f.locked=true;f.lockChange();}
    if(event==="disable") f.onSwitch(false);
    if(event==="switch") f.event("Begin");
    if(event==="scene") f.scene=null;
    if(event==="data") f.protectedData=false;
    f.tick(.5);p.save.fire();
    assert.equal(f.picker(),null,event);assert.deepEqual(f.saved(),["app.notes"]);
    assert.equal(f.timers.length,0,event);
  }
});
test("a failed save stays in the editor and never replaces the last saved IDs",()=>{
  const f=phone({names:[],installed:pickerApps,whitelist:["app.music"]});
  f.toggleEditor();f.tick(.3);const p=f.picker();p.row("Notes").fire();
  f.failWrite=true;p.save.fire();assert.match(p.count.text,/Could not save/);
  assert.deepEqual(f.saved(),["app.music"]);assert.equal(f.picker().win,p.win);
  f.failWrite=false;p.save.fire();assert.deepEqual(f.saved(),["app.music","app.notes"]);
});
test("no stale callback can save over a new editor or turn unreadable storage into Close All",()=>{
  const f=phone({installed:pickerApps,keep:false});
  f.toggleEditor();f.tick(.3);const old=f.picker();
  old.row("Notes").fire();old.cancel.fire();f.toggleEditor();f.tick(.3);
  old.save.fire();assert.deepEqual(f.saved(),[]);assert.ok(f.picker());
  f.picker().cancel.fire();f.storage["io.github.silentcloud.sweep.whitelist.v1"]="invalid";
  f.enter();assert.equal(f.button(),undefined);assert.deepEqual(f.calls,[]);
});
test("swiping down on the header discards edits and the old gesture cannot dismiss a new sheet",()=>{
  const f=phone({installed:pickerApps});f.toggleEditor();f.tick(.4);
  const p=f.picker();p.row("Mail").fire();
  assert.equal(p.swipe.direction,8);p.swipe.fire();assert.equal(f.picker(),null);
  assert.deepEqual(f.saved(),[]);f.toggleEditor();f.tick(.4);
  p.swipe.fire();assert.ok(f.picker());f.picker().cancel.fire();
});

test("rapid editor commands share a single window, app list and unsaved draft",()=>{
  const installed=Array.from({length:300},(_,i)=>["app."+i,"App "+String(i).padStart(3,"0")]);
  for(const gap of [0,.05,.1,.15,.35]) {
    const f=phone({names:[],installed});
    f.tick(1);
    for(let i=0;i<10;i++) { f.toggleEditor(); f.tick(gap); }
    f.tick(1);
    assert.equal(f.windows.length,1); assert.equal(f.appLists,1);
    const p=f.picker(); assert.ok(p.save.enabled);
    p.row("App 000").fire(); f.toggleEditor(); f.onPrefs(); f.tick(.5);
    assert.equal(f.windows.length,1); assert.equal(f.picker().win,p.win);
    assert.equal(p.row("App 000").accessValue,"Selected");
    p.save.fire(); f.tick(1);
    assert.deepEqual(f.saved(),["app.0"]); assert.equal(f.timers.length,0);
  }
});
test("missing scene gets bounded retries, independent of a settings echo and a late transition end",()=>{
  for(const mode of ["recover","missing","lock","disable"]) {
    const f=phone({names:[],installed:pickerApps}),scene=f.scene;
    f.scene=null;f.toggleEditor();f.onPrefs();f.event("End");f.tick(.17);
    assert.equal(f.windows.length,0);
    if(mode==="lock"){f.locked=true;f.lockChange();f.locked=false;}
    if(mode==="disable"){f.onSwitch(false);f.onSwitch(true);}
    if(mode!=="missing") f.scene=scene;
    f.tick(2);
    if(mode==="recover") {assert.equal(f.picker().save.enabled,true);f.picker().cancel.fire();}
    else {assert.equal(f.windows.length,0);assert.equal(f.appLists,0);}
    f.tick(2); assert.equal(f.timers.length,0);
  }
});
test("loading shell appears before enumeration and cancellation prevents late rows",()=>{
  const f=phone({installed:pickerApps});f.toggleEditor();f.tick(.08);
  assert.equal(f.picker().save.enabled,false);assert.equal(f.appLists,0);
  f.picker().cancel.fire();f.tick(1);assert.equal(f.appLists,0);assert.equal(f.timers.length,0);
  const g=phone({installed:Array.from({length:100},(_,i)=>["app."+i,"App "+i])});
  g.toggleEditor();g.tick(.27);const old=g.picker();
  assert.ok(old.rows().length>0 && old.rows().length<15);
  old.cancel.fire();const count=old.rows().length;g.tick(2);
  assert.equal(old.rows().length,count);assert.equal(g.timers.length,0);
});
test("idle and missing-center checks back off, movement recovers, and no callbacks survive exit",()=>{
  for(const missing of [false,true]) {
    const f=phone();if(!missing)f.choose(f.rows[0]);
    f.enter();f.tick(4);
    const {scans,callbacks,recents}=f;f.tick(60);
    assert.ok(f.scans-scans<=(missing?34:0)); assert.ok(f.recents-recents<=52);
    assert.ok(f.callbacks-callbacks<=305);
    if(missing) {
      assert.equal(f.button().enabled,false);f.tracking=true;f.tick(.25);
      f.choose(f.rows[1]);f.tracking=false;f.tick(.2);
      assert.ok(f.button().enabled);
    }
    f.exit();f.tick(1); assert.equal(f.timers.length,0);
  }
});
test("repeated failed second checks also back off and a later valid hit recovers",()=>{
  const f=phone(),card=f.choose(f.rows[0]);let calls=0;
  f.win.hitTest_withEvent_=()=>++calls%2?card:null;
  f.enter();f.tick(60);assert.ok(f.scans<=40);assert.equal(f.button().enabled,false);
  f.win.hitTest_withEvent_=()=>card;f.tick(2.3);assert.ok(f.button().enabled);
});
test("compatibility timer sleeps on lock or disable and resumes once",()=>{
  const f=phone({noHooks:true});f.tick(1);
  for(const action of ["lock","disable"]) {
    if(action==="lock"){f.locked=true;f.lockChange();}else f.onSwitch(false);
    f.tick(1);assert.equal(f.timers.length,0);const start=f.callbacks;f.tick(60);assert.equal(f.callbacks,start);
    if(action==="lock"){f.locked=false;f.lockChange();}else f.onSwitch(true);
    f.tick(1);assert.equal(f.timers.length,1);
    f.choose(f.rows[0]);f.enter();f.tick(.2);assert.ok(f.button()?.enabled);f.exit();f.tick(1);
  }
});
test("costly removals yield after one item and still respect whitelist and interruption",()=>{
  const f=ready({keep:false,whitelist:["app.middle"]});
  f.afterRemoval=()=>{f.workMs+=8;}; f.tap();assert.equal(f.calls.length,1);
  f.tick(.04);assert.equal(f.calls.length,2);f.exit();f.tick(1);
  assert.ok(names(f).includes("app.middle"));assert.equal(f.calls.length,2);
});
test("scene changes during first draw retry only the current editor, never the cancelled one",()=>{
  const f=phone({installed:pickerApps});f.toggleEditor();f.tick(.08);
  const first=f.picker(),oldScene=f.scene;f.scene=null;f.tick(.04);
  assert.equal(first.win.hidden,true);assert.equal(f.appLists,0);
  f.scene=oldScene;f.toggleEditor();f.tick(.25);
  const next=f.picker();assert.ok(next.save.enabled);assert.notEqual(next.win,first.win);
  assert.equal(f.windows.filter(w=>!w.hidden).length,1);assert.equal(f.appLists,1);
  first.cancel.fire();assert.equal(next.win.hidden,false);
  next.cancel.fire();f.tick(2);assert.equal(f.timers.length,0);
});
test("a fast fling interrupts icon batches and draws just the final viewport",()=>{
  const f=phone({names:[],installed:Array.from({length:150},(_,i)=>["app."+i,"Item "+String(i).padStart(3,"0")])});
  f.toggleEditor();f.tick(.31);
  const p=f.picker();assert.ok(p.rows().length>0 && p.rows().length<=4);
  p.scroll.scrollOffset[1]=130*56;f.tick(.025);p.scroll.scrollOffset[1]=60*56;f.tick(.25);
  assert.ok(p.row("Item 060"));assert.equal(p.row("Item 130"),undefined);
  assert.ok(p.rows().length<25);assert.equal(new Set(p.rows().map(row=>row.label)).size,p.rows().length);
  p.cancel.fire();f.tick(1);assert.equal(f.timers.length,0);
});
