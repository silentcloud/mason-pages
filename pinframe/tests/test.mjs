// Node-only contract tests. No Apple frameworks, phone or clipboard are accessed.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read = p => readFileSync(new URL("../"+p, import.meta.url),"utf8");
const pkg = JSON.parse(read("repo.json")).packages[0];
function run(api) {
  return new Function("__scope","with (__scope) {"+pkg.script+"\nreturn PinFrameMath; }")(api);
}
const M = run({log(){}});
test("inline source matches exact JavaScript, metadata and resident size", () => {
  const {script,...manifest} = pkg;
  assert.equal(script, read("source/tweaks/PinFrame/tweak.js"));
  assert.deepEqual(manifest, JSON.parse(read("source/tweaks/PinFrame/package.json")));
  assert.ok(Buffer.byteLength(script) < 0x30000);
  assert.equal(manifest.app, undefined);
  assert.equal(manifest.only, "bar");
});
test("no unsupported native call if resident-only interfaces are missing", () => {
  const logs = [];
  run({log: m=>logs.push(m), cls:()=>assert.fail("should not touch UIKit")});
  assert.match(logs[0], /Stay without jinsb/);
});
test("start in each corner, clamp to bounds, move, resize and flip Y", () => {
  const a=[10,20,100,200];
  const r=(u,v,s=null)=>M.update(M.start(u,a,s),v,a);
  assert.deepEqual(r([110,220],[10,20]),a);
  assert.deepEqual(r([5,10],[200,300]),a);
  assert.deepEqual(r([110,20],[10,220]),a);
  assert.deepEqual(r([10,220],[110,20]),a);
  assert.deepEqual(r([50,80],[300,300],[20,30,60,100]), [50,120,60,100]);
  assert.deepEqual(r([20,30],[10,20],[20,30,60,100]), [10,20,70,110]);
  assert.deepEqual(M.pixels([20,30,60,100],a,300,600), [30,30,180,300]);
  assert.deepEqual(M.coreRect([30,30,180,300],[3,4,300,600]),[33,274,180,300]);
  assert.deepEqual(M.pixels([0.1,1.4,3.9,4.95],[0,0,10,10],100,100),[1,14,39,49]);
});
test("10,000 deterministic selections, aspect ratios and off-screen drags", () => {
  let seed=100210;
  const rand=()=> (seed= Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  for(let i=0;i<10000;i++){
    const W=320+rand()*150,H=565+rand()*450,cols=1+Math.floor(rand()*3000),rows=1+Math.floor(rand()*4800);
    const a=M.fit(cols,rows,[10,108,W-20,H-210]);
    assert.deepEqual(M.pixels(a,a,cols,rows), [0,0,cols,rows]);
    const pt=()=>[W*(rand()*1.3-.15), H*(rand()*1.3-.15)];
    const rect=M.update(M.start(pt(),a,null),pt(),a);
    const pix=M.pixels(rect,a,cols,rows);
    const [x,y,w,h]=M.coreRect(pix,[0,0,cols,rows]);
    assert.ok(x>=0 && y>=0 && x+w<=cols && y+h<=rows);
    if (!w || !h) continue;
    const {frame:f,dest:d}=M.pin(pix,W,H,1000*rand(),pt(),60,38);
    assert.ok(f[0]>=5.99 && f[1]>=59.99 && f[0]+f[2]<=W-5.99 && f[1]+f[3]<=H-37.99);
    assert.ok(d[0]>=1.99 && d[1]>=1.99 && d[0]+d[2]<=f[2]-1.99 && d[1]+d[3]<=f[3]-43.99);
    assert.ok(Math.abs(d[2]/d[3]-w/h)<.00001);
  }
});

// These stand-ins check the control flow, not UIKit behaviour or selector availability.
function phone() {
  const p={reads:0,writes:[],log:[],rev:7,allowed:true,lock:false,ok:true,done:true,orientation:1,delays:[],views:[],
    windows:[],lines:["晚上好","Hello, world!"],scans:[],visionDone:true,
    prefs:Object.fromEntries(pkg.prefs.filter(v=>v.key).map(v=>[v.key,v.default]))};
  function node(type){
    const o={type,children:[],gestures:[],title:"",hidden:false,
      initWithFrame_(r){o.rect=r;return o;},initWithWindowScene_(s){p.windows.push(o);o.scene=s;return o;},
      windowScene:()=>o.scene,safeAreaInsets:()=>[56,0,34,0],layer:()=>o,titleLabel:()=>o,
      setTag_(t){o.t=t;},tag:()=>o.t,setWindowLevel_(n){o.level=n;},
      setFrame_(r){o.rect=r;},setHidden_(v){o.hidden=v;},setText_(t){o.title=t;},
      setTitle_forState_(t){o.title=t;},setImage_(v){o.image=v;},
      addSubview_(v){o.children.push(v);v.parent=o;},removeFromSuperview(){o.parent.children=o.parent.children.filter(v=>v!==o);},
      setEnabled_(v){o.enabled=v;},addTarget_action_forControlEvents_(t,s,n){assert.equal(n,64);o.sel=s;o.target=t;},
      initWithTarget_action_(t,s){o.sel=s;o.target=t;return o;},addGestureRecognizer_(g){o.gestures.push(g);}};
    for(const k of ["BackgroundColor","CornerRadius","ClipsToBounds","Font","TextAlignment","MinimumScaleFactor","Alpha","ContentMode","BorderColor","BorderWidth","Center","MaximumNumberOfTouches","NumberOfTapsRequired","AdjustsFontSizeToFitWidth","TextColor","TitleColor_forState","IsAccessibilityElement","Editable","Selectable","ScrollEnabled"])o["set"+k+"_"]=()=>{};
    p.views.push(o);return o;
  }
  const view=t=>({alloc:()=>node(t)});
  const scene={isEqual_:s=>s===scene,screen:()=>({bounds:()=>[0,0,400,900]})};
  const app={respondsToSelector_:()=>true,isProtectedDataAvailable:()=>p.allowed,activeInterfaceOrientation:()=>p.orientation,
    windowSceneManager:()=>({respondsToSelector_:()=>true,activeDisplayWindowScene:()=>scene})};
  const color=()=>({CGColor:()=>1});
  const shot={isKindOfClass_:()=>true,size:()=>p.size||[400,900],scale:()=>3,imageOrientation:()=>0,images:()=>null,CGImage:()=>({full:true})};
  const board={hasImages:()=>p.ok,changeCount:()=>p.rev,setImage_:img=>{p.writes.push(img);p.rev++;},setString_:s=>{p.writes.push(s);p.rev++;}};
  const map={
    UIApplication:{sharedApplication:()=>app},
    SBLockScreenManager:{respondsToSelector_:()=>true,sharedInstance:()=>({respondsToSelector_:()=>true,isUILocked:()=>p.lock})},
    UIColor:{colorWithRed_green_blue_alpha_:color,whiteColor:color,clearColor:color},
    UIFont:{boldSystemFontOfSize_:()=>1,systemFontOfSize_:()=>1},
    UIImage:{imageWithData_:data=>({size:()=>p.badSize?[1200,2700]:data.slice(2),scale:()=>1,CGImage:()=>({selected:data}),respondsToSelector_:()=>false})},
    NSOperationQueue:{alloc:()=>({init:()=>({setMaxConcurrentOperationCount_(){},addOperation_(op){
      if (op.vision) p.scans.push(op.vision);
      else {assert.ok(op.paste);p.reads++;}
    }})})},
    NSInvocationOperation:{alloc:()=>({
      initWithTarget_selector_object_:(b,sel,v)=>{
        if (sel==="arrayWithArray:") return {invocation:()=>({retainArguments(){},getArgument_atIndex_(buf,i){assert.equal(i,2);buf.value=v;}})};
        assert.equal(sel,"image");assert.equal(b,board);assert.equal(v,null);
        return {paste:true,cancel(){p.cancelled=true;},isFinished:()=>p.done,result:()=>p.deny?null:shot};
      },
      initWithInvocation_:inv=>({vision:inv,isFinished:()=>p.visionDone,cancel(){p.jobCancelled=true;}})
    })},
    UIPasteboard:{generalPasteboard:()=>board},
    CIImage:{imageWithCGImage_:()=>({extent:()=>[0,0,1200,2700],colorSpace:()=>1,imageByCroppingToRect_:r=>(p.exported=r)})},
    CIContext:{contextWithOptions_:()=>({JPEGRepresentationOfImage_colorSpace_options_:img=>img})},
    VNRecognizeTextRequest:{alloc:()=>({init:()=>({
      setRecognitionLevel_(n){this.level=n;},setRecognitionLanguages_(langs){this.langs=langs;},
      setUsesLanguageCorrection_(v){this.correct=v;},cancel(){p.requestCancelled=true;},
      results:()=>p.lines?.map(line=>({topCandidates_:()=>[{string:()=>line}]}))
    })})},
    VNImageRequestHandler:{alloc:()=>({initWithCGImage_options_:img=>({img,methodSignatureForSelector_:()=>({numberOfArguments:()=>4})})})},
    NSInvocation:{invocationWithMethodSignature_:()=>({
      setTarget_(o){this.handler=o;},setSelector_(s){this.selector=s;},
      setArgument_atIndex_(v,i){this[i]=v.value;},retainArguments(){this.held=true;}
    })},
    NSMutableData:{dataWithLength_:n=>({mutableBytes:()=>({value:null,size:n})})},
    NSBundle:{bundleWithPath_:()=>null}
  };
  const api={cls:n=>p.noVision && n.startsWith("VN")?null:map[n]||view(n),pref:k=>p.prefs[k],log:m=>p.log.push(m),
    newClass:(name,base,defs)=>{p.defs=defs;return view(name);},
    onSwitch:f=>p.toggle=f,onPrefs:f=>p.changed=f,onPost:(name,f)=>p.lockEvent=f,every:(s,f)=>p.tick=f,
    after:(s,f)=>p.delays.push([s,f])};
  p.elapse=(seconds=1)=>{const list=p.delays;p.delays=[];for(const [s,f] of list)if(s<=seconds)f();else p.delays.push([s-seconds,f]);};
  p.findWin=id=>p.windows.find(w=>w.t===0x504640+id&&!w.hidden);
  p.all=(id=0)=>{const tree=n=>[n,...n.children.flatMap(tree)];const w=p.findWin(id);return w?tree(w):[];};
  p.get=(text,id=0)=>p.all(id).find(n=>n.title===text);
  p.tap=(text,id=0)=>{
    const n=p.get(text,id);assert.ok(n,"missing "+text+" on "+id+" "+p.log.join(" / "));
    assert.notEqual(n.enabled,false);
    const owner=n.sel?n:n.parent.gestures.find(g=>g.type==="UITapGestureRecognizer");
    p.defs[owner.sel][1](owner.target,null,n);
  };
  p.gesture=(id,action,sender)=>{
    const found=p.all(id).flatMap(n=>n.gestures).find(g=>g.sel==="pf2_"+action+":");
    assert.ok(found);p.defs[found.sel][1](found.target,null,sender);
  };
  p.flip=name=>{p.prefs[name]=!p.prefs[name];p.changed();};
  p.crop=()=>{
    const [x,y,w,h]=p.all().find(n=>n.type==="UIImageView").rect;
    for(const [i,s] of [[.02,1],[.1,2],[.25,3]])p.gesture(0,"select",{state:()=>s,
      locationInView_:()=>[x+w*(.25+i),y+h*(.1+i)],translationInView_:()=>[w*i,h*i]});
  };
  p.pin=(action="贴到屏幕")=>{p.tap(p.get("贴图")?"贴图":"+ 贴图");p.elapse();p.crop();p.tap(action);};
  run(api);return p;
}
test("only an explicit event imports and dragging stays within the screen",()=>{
  const p=phone();
  p.tick();p.changed();assert.equal(p.reads,0);p.tap("贴图");p.elapse();
  assert.equal(p.reads,1);assert.equal(p.findWin(0).rect[2],400);
  assert.equal(p.get("贴到屏幕").enabled,false);
  p.crop();assert.ok(p.get("300 × 675 px"));p.tap("贴到屏幕");
  assert.equal(p.findWin(1).rect[2],240);assert.ok(p.findWin(1).rect[3]<900);
  for(const n of [1,2,3])p.gesture(1,"move",{state:()=>n,translationInView_:()=>[-800,-800]});
  assert.deepEqual(p.findWin(1).rect.slice(0,2),[6,60]);
  for(const n of [1,2,3])p.gesture(1,"scale",{state:()=>n,scale:()=>1.3});
  assert.equal(p.findWin(1).rect[2],312);
  p.tap("收起",1);assert.equal(p.findWin(1).rect[2],58);p.tap("图 1",1);
  assert.equal(p.findWin(1).rect[2],312);p.tap("复制",1);assert.deepEqual(p.exported,[300,1755,300,675]);
  assert.deepEqual(p.writes[0].size(),[300,675]);p.tap("关闭",1);
  assert.ok(p.get("贴图"));assert.ok(p.views.filter(v=>v.type==="UIImageView").every(v=>!v.image));
});
test("three independent pins, cancel fourth, close middle, reuse its seat",()=>{
  const p=phone();p.pin();p.pin();p.pin();
  assert.ok(p.get("已满"));assert.deepEqual([1,2,3].map(id=>p.findWin(id).level),[1101,1102,1103]);
  p.tap("已满");assert.equal(p.reads,3);p.elapse(3);
  p.tap("收起",1);p.tap("收起",3);assert.ok(p.get("图 1",1));assert.ok(p.get("图 3",3));
  p.tap("关闭",2);assert.ok(!p.findWin(2));p.pin();p.tap("收起",4);
  assert.ok(p.get("图 2",4));assert.ok(p.get("图 3",3));
  p.flip("clear");assert.ok(p.get("贴图"));assert.equal(p.windows.filter(w=>!w.hidden).length,1);
});
test("cancelled editor restores existing pins and leaves their pixels intact",()=>{
  const p=phone();p.pin();p.tap("+ 贴图");p.elapse();assert.ok(!p.findWin(1));
  p.tap("取消");p.tap("复制",1);assert.deepEqual(p.writes[0].size(),[300,675]);
});
test("raster mismatch never exports the original and never runs OCR",()=>{
  const p=phone();p.badSize=true;p.pin();p.elapse(3);
  p.tap("复制",1);p.tap("提字",1);assert.equal(p.writes.length,0);assert.equal(p.scans.length,0);
});
test("switching off, locking and rotating discard pending reads and every pin",()=>{
  const p=phone();p.tap("贴图");p.lock=true;p.lockEvent();p.elapse();p.tick();
  assert.ok(!p.findWin(0));p.lock=false;p.tick();assert.ok(p.get("贴图"));assert.equal(p.reads,1);
  p.tap("贴图");p.toggle(false);p.elapse();assert.ok(!p.findWin(0));p.toggle(true);
  p.pin();p.pin();p.orientation=3;p.tick();assert.ok(p.windows.every(w=>w.hidden));
  p.orientation=1;p.tick();assert.ok(p.get("贴图"));assert.equal(p.reads,4);
  p.allowed=false;p.tick();p.flip("shot");assert.equal(p.reads,4);assert.ok(!p.findWin(0));
});
test("empty, denied and changed clipboard, cancellation and editor timeout",()=>{
  const p=phone();p.ok=false;p.tap("贴图");assert.equal(p.reads,0);p.elapse(3);
  p.ok=true;p.deny=true;p.tap("贴图");p.elapse();assert.ok(p.get("粘贴未获允许或没有图片"));p.elapse(3);
  p.deny=false;p.tap("贴图");p.rev++;p.elapse();assert.ok(p.get("剪贴板已变化，请重试"));p.elapse(3);
  p.done=false;p.tap("贴图");p.elapse();p.tap("正在粘贴图片 · 轻点取消");p.done=true;p.elapse();
  assert.ok(p.cancelled);assert.ok(p.get("贴图"));p.tap("贴图");p.elapse();
  assert.ok(p.get("取消"));p.elapse(91);assert.ok(p.get("贴图"));
});
test("system screenshot toggle deduplicates revisions and ignores our own copied image",()=>{
  const p=phone();p.flip("launcher");p.tick();assert.ok(!p.findWin(0));assert.equal(p.reads,0);
  p.flip("shot");p.elapse();p.elapse();p.tap("取消");
  p.flip("shot");p.elapse();assert.equal(p.reads,1);assert.ok(p.get("未收到新的截屏"));p.elapse(3);
  p.rev++;p.flip("shot");p.elapse();p.elapse();p.crop();p.tap("贴到屏幕");p.tap("复制",1);
  p.flip("shot");p.elapse();assert.equal(p.reads,2);assert.ok(p.get("未收到新的截屏"));
  p.flip("trigger");p.elapse();p.tap("取消");p.flip("trigger");p.elapse();
  assert.ok(p.get("取消"));assert.equal(p.reads,4);
});
test("hide and restore all, settings without triggers do not import",()=>{
  const p=phone();p.pin();p.pin();p.flip("hide");assert.ok(p.windows.every(w=>w.hidden));p.tick();
  p.flip("hide");assert.ok(p.get("复制",1)&&p.get("复制",2));assert.ok(p.get("+ 贴图"));
  p.prefs.width=80;p.changed();p.elapse();assert.equal(p.reads,2);
});
test("Vision receives just the crop, displays bilingual results, copy is explicit",()=>{
  const p=phone();p.pin("提字");assert.equal(p.scans.length,1);
  const v=p.scans[0]; assert.equal(v.selector,"performRequests:error:");assert.equal(v[3],null);
  assert.deepEqual(v[2][0].langs,["zh-Hans","en-US"]);assert.equal(v[2][0].level,0);
  assert.deepEqual(v.handler.img.selected,[300,1755,300,675]);assert.equal(v.handler.img.full,undefined);
  p.elapse();assert.equal(p.writes.length,0);assert.ok(p.get("晚上好\nHello, world!",1));
  p.tap("复制文字",1);assert.deepEqual(p.writes,["晚上好\nHello, world!"]);p.tap("返回",1);
  assert.ok(p.get("复制",1));assert.ok(!p.log.join("").includes("晚上好"));
  p.prefs.language="繁中 + 英文";p.changed();p.tap("提字",1);
  assert.deepEqual(p.scans[1][2][0].langs,["zh-Hant","en-US"]);p.elapse();
  p.tap("关闭",1);assert.ok(p.views.filter(v=>v.type==="UITextView").every(v=>!v.title));
});
test("no Vision, empty results and repeated cancellations preserve the pin",()=>{
  const p=phone();p.noVision=true;p.pin("提字");assert.ok(p.get("设备上的 Vision 暂不可用"));
  p.noVision=false;p.lines=[];p.tap("提字",1);p.elapse();assert.ok(p.get("没有识别到文字"));
  p.visionDone=false;p.tap("提字",1);p.tap("取消",1);p.visionDone=true;p.elapse();
  assert.ok(p.jobCancelled && p.requestCancelled);assert.ok(p.get("复制",1));
  assert.equal(p.writes.length,0);
});
test("a late OCR job cannot revive a closed, replaced, or locked pin",()=>{
  const p=phone();p.visionDone=false;p.pin("提字");p.tap("关闭",1);p.pin("提字");
  p.lock=true;p.lockEvent();p.visionDone=true;p.elapse();assert.ok(p.windows.every(w=>w.hidden));
  assert.equal(p.writes.length,0);assert.equal(p.views.filter(v=>v.type==="UITextView").length,0);
});
