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
  assert.equal(manifest.id, "local.pinframe.ios");
  assert.ok(script.includes("PinFrame "+manifest.version+" loaded"));
  assert.ok(script.includes(read("LICENSE").trim()), "include the license in standalone installs");
  const {packages,...source}=JSON.parse(read("repo.json"));
  assert.equal(packages.length,1);
  assert.deepEqual(source,JSON.parse(read("source/source.json")));
});
test("English package, settings and installation pages agree",()=>{
  const source=JSON.parse(read("repo.json"));
  const docs=read("README.md")+"\n"+read("docs/guide.md");
  const page=read("index.html");
  assert.equal(source.name,"PinFrame");assert.equal(pkg.name,source.name);
  assert.match(page,/<html lang="en">/);
  assert.match(page,/Copy Source URL/);
  for(const row of pkg.prefs.filter(r=>r.key)) assert.ok(docs.includes("**"+row.title+"**"),row.title);
  for(const s of [source.name,source.description,pkg.description,JSON.stringify(pkg.prefs),docs,page])
    assert.doesNotMatch(s,/\p{Script=Han}/u);
  const p=phone();p.snap();p.crop();p.tap("Pin");p.gesture(1,"tools");p.gesture(1,"menu",{state:()=>1});
  for(const text of [...p.log,...p.views.flatMap(v=>[v.title,v.accessibilityLabel])])
    if(text) assert.doesNotMatch(text,/\p{Script=Han}/u);
});
test("no unsupported native call if resident-only interfaces are missing", () => {
  const logs = [];
  run({log: m=>logs.push(m), cls:()=>assert.fail("should not touch UIKit")});
  assert.match(logs[0], /Stay without jinsb/);
});
test("installer checks this package, copies the exact source, and supports manual selection",async()=>{
  const html=read("index.html");
  const url="https://silentcloud.github.io/mason-pages/jinsb/";
  const address=html.match(/id="address"[^>]*>([^<]+)</)[1];
  assert.equal(address,url);
  const code=html.split("<script>")[1].split("</script>")[0].trim();
  const runPage=new Function("document","window","navigator","fetch",code.replace(/verify\(\);$/,"return verify();"));
  const shared=JSON.parse(read("../jinsb/repo.json"));
  const version=shared.packages.find(p=>p.id===pkg.id).version;
  assert.match(html,/Mason Tweaks → PinFrame/);
  for(const [status,data,expected] of [[200,shared,"Available · v"+version],
                                    [200,{packages:shared.packages.filter(p=>p.id!==pkg.id)},"Source unavailable"],
                                    [200,{packages:[]},"Source unavailable"],[404,{},"HTTP 404"]]){
    let click,copied,selected,requested;
    const nodes={address:{textContent:address},check:{dataset:{}},hint:{},
      copy:{addEventListener:(name,fn)=>{assert.equal(name,"click");click=fn;}}};
    const document={getElementById:id=>nodes[id],
      createRange:()=>({selectNodeContents(n){this.value=n.textContent;}})};
    const window={getSelection:()=>({removeAllRanges(){},addRange:r=>{selected=r.value;}})};
    const navigator={clipboard:{writeText:async s=>{copied=s;}}};
    await runPage(document,window,navigator,async u=>{requested=u;return {status,json:async()=>data};});
    assert.equal(requested,url+"repo.json");assert.equal(nodes.check.textContent,expected);
    assert.equal(copied,undefined);
    await click();assert.equal(copied,url);assert.equal(nodes.copy.textContent,"Copied");
    navigator.clipboard=undefined;
    await click();assert.equal(selected,url);assert.match(nodes.hint.textContent,/Touch and hold/);
  }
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
const chord="SBCombinationHardwareButtonActions performTakeScreenshotAction";
const gesture="SBCombinationHardwareButton screenshotGesture:";
const sbShot="SpringBoard takeScreenshot";
const sbMode="SpringBoard _takeScreenshotWithPresentationMode:";
const uiShot="SSScreenCapturer takeScreenshotWithOptionsCollection:presentationOptions:";
const main="SSMainScreenSnapshotter takeScreenshot";
const snapshot="+SSScreenSnapshot snapshotWithImage:fromScreen:";
const description="SSScreenCapturer _environmentDescriptionFromImage:";
function phone(opts={}) {
  const p={reads:0,writes:[],log:[],rev:7,allowed:true,lock:false,ok:true,done:true,orientation:1,delays:[],views:[],
    windows:[],lines:["晚上好","Hello, world!"],codes:[],sheets:[],scans:[],visionDone:true,hooks:new Map(),attempts:[],
    callbacks:[],draws:[],encodes:[],sourceCGReads:0,translations:[],
    prefs:Object.fromEntries(pkg.prefs.filter(v=>v.key).map(v=>[v.key,v.default]))};
  Object.assign(p.prefs,opts.prefs);
  function node(type){
    const o={type,children:[],gestures:[],title:"",hidden:false,
      respondsToSelector_:s=>["setAccessibilityLabel:","setContentEdgeInsets:","setDataDetectorTypes:"].includes(s),
      setContentEdgeInsets_(v){o.insets=v;},setAccessibilityLabel_(v){o.accessibilityLabel=v;},
      setTintColor_(v){o.tint=v;},setDataDetectorTypes_(v){o.links=v;},setRootViewController_(v){o.controller=v;},
      setBounds_(b){o.bounds=b;},setTransform_(tr){o.transform=tr;},
      initWithFrame_(r){o.rect=r;return o;},initWithWindowScene_(s){p.windows.push(o);o.scene=s;return o;},
      windowScene:()=>o.scene,safeAreaInsets:()=>[56,0,34,0],layer:()=>o,titleLabel:()=>o,
      setTag_(t){o.t=t;},tag:()=>o.t,setWindowLevel_(n){o.level=n;},
      setFrame_(r){o.rect=r;},frame:()=>o.rect,selectedRange:()=>p.range||[0,0],
      setHidden_(v){o.hidden=v;},setText_(t){o.title=t;},
      setTitle_forState_(t){o.title=t;},setImage_(v){o.image=v;},
      addSubview_(v){o.children.push(v);v.parent=o;},removeFromSuperview(){o.parent.children=o.parent.children.filter(v=>v!==o);},
      setEnabled_(v){o.enabled=v;},addTarget_action_forControlEvents_(t,s,n){assert.equal(n,64);o.sel=s;o.target=t;},
      initWithTarget_action_(t,s){o.sel=s;o.target=t;return o;},addGestureRecognizer_(g){o.gestures.push(g);},
      requireGestureRecognizerToFail_(g){o.requires=g;}};
    for(const k of ["BackgroundColor","CornerRadius","ClipsToBounds","Font","TextAlignment","MinimumScaleFactor","Alpha","ContentMode","BorderColor","BorderWidth","Center","MaximumNumberOfTouches","NumberOfTapsRequired","AdjustsFontSizeToFitWidth","TextColor","TitleColor_forState","IsAccessibilityElement","Editable","Selectable","ScrollEnabled"])o["set"+k+"_"]=()=>{};
    p.views.push(o);return o;
  }
  const view=t=>({alloc:()=>node(t)});
  p.screen={bounds:()=>[0,0,400,900],isEqual_:s=>s===p.screen};
  const scene={isEqual_:s=>s===scene,screen:()=>p.screen,respondsToSelector_:s=>s==="coordinateSpace" || s==="activationState",
    activationState:()=>p.sceneState??0,
    coordinateSpace:()=>({bounds:()=>p.bounds||p.screen.bounds()})};
  const app={respondsToSelector_:()=>true,isProtectedDataAvailable:()=>p.allowed,activeInterfaceOrientation:()=>p.orientation,
    windowSceneManager:()=>({respondsToSelector_:()=>true,activeDisplayWindowScene:()=>p.otherScene||scene})};
  const color=()=>({CGColor:()=>1});
  const shot=p.shot={
    isKindOfClass_:c=>c===map.UIImage,size:()=>p.size||[400,900],scale:()=>opts.scale||3,
    imageOrientation:()=>0,images:()=>null,respondsToSelector_:s=>s==="CIImage" && !!opts.ciBacked,
    CGImage(){p.sourceCGReads++;return opts.noCG?null:{full:true};},
    CIImage(){return opts.ciBacked?map.CIImage.imageWithCGImage_({}):null;},
    drawInRect_(rect){
      if (p.drawError || !p.canvas) throw Error("do not print image details");
      const [x,y,cols,rows]=rect,[w,h]=p.canvas;
      p.draws.push({rect,size:p.canvas});
      p.exported=[0-x,rows+y-h,w,h];
      if (this.imageOrientation()) p.exif=this.imageOrientation()===2?8:6;
    }
  };
  const bitmap=(data,ui=false)=>({
    size:()=>p.badSize || (ui && p.drawBadSize)?[1200,2700]:data.slice(2),
    scale:()=>ui && p.drawBadScale?3:1,imageOrientation:()=>ui && p.drawRotated?3:0,
    CGImage:()=>({selected:data}),respondsToSelector_:()=>false
  });
  const board={hasImages:()=>p.ok,changeCount:()=>p.rev,setImage_:img=>{p.writes.push(img);p.rev++;},setString_:s=>{p.writes.push(s);p.rev++;}};
  const map={
    UIApplication:{sharedApplication:()=>app},
    UIScreen:{screens:()=>p.screens||[p.screen]},
    SSScreenSnapshot:{},
    SBLockScreenManager:{respondsToSelector_:()=>true,sharedInstance:()=>({respondsToSelector_:()=>true,isUILocked:()=>p.lock})},
    UIColor:{colorWithRed_green_blue_alpha_:color,whiteColor:color,clearColor:color},
    UIFont:{boldSystemFontOfSize_:()=>1,systemFontOfSize_:()=>1},
    UIImage:{respondsToSelector_:s=>s==="imageWithCGImage:scale:orientation:" || s==="systemImageNamed:" && !!opts.icons,
      systemImageNamed_:symbol=>({symbol}),
      imageWithCGImage_scale_orientation_:(cg,s,o)=>({...shot,size:()=>[900,400],imageOrientation:()=>o}),
      imageWithData_:data=>bitmap(data)},
    UIGraphicsImageRendererFormat:{alloc:()=>({init:()=>({
      ratio:3,setScale_(v){if(!p.fixedScale)this.ratio=v;},scale(){return this.ratio;}
    })})},
    UIGraphicsImageRenderer:{alloc:()=>({initWithSize_format_:(size,format)=>({
      imageWithActions_(action) {
        if (format.scale()!==1) throw Error("renderer would rescale pixels");
        p.canvas=size;
        try {
          if (!p.skipDraw) action();
          if (p.renderError) throw Error("renderer failed");
          if (p.returnOriginal) return p.shot;
          return bitmap(p.exported||[0,0,...size],true);
        } finally { p.canvas=null; }
      }
    })})},
    UIActivityViewController:{alloc:()=>({
      initWithActivityItems_applicationActivities_:(items,activities)=>({items,activities,popoverPresentationController:()=>null})
    })},
    NSAttributedString:{alloc:()=>({initWithString_:string=>({string})})},
    NSLocale:{localeWithLocaleIdentifier_:identifier=>({identifier})},
    NSLinguisticTagger:{respondsToSelector_:s=>s==="dominantLanguageForString:",dominantLanguageForString_:()=>p.dominant},
    LTUITranslationViewController:{
      respondsToSelector_:s=>s==="isAvailable",isAvailable:()=>!p.unavailable,
      alloc:()=>({init:()=>({
        kind:"translate",popoverPresentationController:()=>null,
        respondsToSelector_:s=>s==="setText:" || (!opts.noTarget && s==="setTargetLocale:"),
        setText_(attr){this.attr=attr;p.translations.push(attr.string);},
        setTargetLocale_(locale){this.target=locale.identifier;}
      })})
    },
    UIViewController:{alloc:()=>({init:()=>({
      view:()=>node("UIView"),
      presentViewController_animated_completion_(sheet,animate,done){
        if(p.sheetFails)throw Error("no sheet");
        if(!p.sheetIgnored){p.presented=sheet;p.sheets.push(sheet);}
      },
      presentedViewController:()=>p.presented,
      dismissViewControllerAnimated_completion_(){p.presented=null;}
    })})},
    NSOperationQueue:{alloc:()=>({init:()=>({setMaxConcurrentOperationCount_(n){assert.equal(n,1);p.queues++;},addOperation_(op){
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
    CIImage:{alloc:()=>({initWithImage_:img=>opts.ciFromImage && img===shot?map.CIImage.imageWithCGImage_({}):null}),
      imageWithCGImage_:()=>({extent:()=>p.extent||[0,0,1200,2700],colorSpace:()=>p.noColor?null:1,
      imageByApplyingOrientation_:exif=>({extent:()=>[0,0,2700,1200],colorSpace:()=>1,
        imageByCroppingToRect_:r=>{p.exif=exif;p.exported=r;return r;}}),
      imageByCroppingToRect_:r=>(p.exported=r)})},
    CIColor:{alloc:()=>({initWithRed_green_blue_alpha_:()=>({colorSpace:()=>p.noRGB?null:"sRGB"})})},
    CIContext:{contextWithOptions_:()=>({JPEGRepresentationOfImage_colorSpace_options_:(img,space)=>{
      p.encodes.push({img,space});return p.noJPEG?null:img;
    }})},
    VNDetectBarcodesRequest:{alloc:()=>({init:()=>({
      respondsToSelector_:()=>true,symbologies:()=>["VNBarcodeSymbologyQR","VNBarcodeSymbologyMicroQR","VNBarcodeSymbologyEAN8"],
      setSymbologies_(types){this.types=types;},cancel(){p.requestCancelled=true;},
      results:()=>p.codes.map(([kind,data])=>({symbology:()=>kind,payloadStringValue:()=>data}))
    })})},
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
  p.now=10000;p.intervals=new Set();p.displayChecks=0;p.queues=0;
  const api={cls:n=>(p.noVision && n.startsWith("VN"))||opts.noClass===n?null:map[n]||view(n),pref:k=>p.prefs[k],log:m=>p.log.push(m),
    Date:{now:()=>p.now},
    hook:(c,s,f)=>{
      const k=c+" "+s; p.attempts.push(k);
      if (opts.throws) throw Error("unsupported");
      if (opts.only && !opts.only.includes(k)) return false;
      p.hooks.set(k,f);return true;
    },
    newClass:(name,base,defs)=>{p.defs=defs;return view(name);},
    onSwitch:f=>p.toggle=f,onPrefs:f=>p.changed=f,onPost:(name,f)=>p.lockEvent=f,every:(s,f)=>{
      assert.equal(s,1);const id={f}; p.intervals.add(id);
      return ()=>p.intervals.delete(id);
    },
    after:(s,f)=>p.delays.push([s,f])};
  p.tick=()=>{for(const {f} of [...p.intervals]){p.displayChecks++;f();}};
  p.elapse=(seconds=1)=>{
    p.now+=Math.round(seconds*1000);
    const list=p.delays;p.delays=[];
    for(const [s,f] of list)if(s<=seconds)f();else p.delays.push([s-seconds,f]);
    if(seconds>=1)p.tick();
  };
  p.findWin=id=>p.windows.find(w=>w.t===0x504640+id&&!w.hidden);
  p.all=(id=0)=>{const tree=n=>[n,...n.children.flatMap(tree)];const w=p.findWin(id);return w?tree(w):[];};
  p.get=(text,id=0)=>p.all(id).find(n=>n.title===text);
  const visible=n=>!n.hidden && (!n.parent||visible(n.parent));
  p.visible=(text,id=0)=>p.all(id).find(n=>n.title===text && visible(n));
  p.tap=(text,id=0)=>{
    const n=p.visible(text,id);assert.ok(n,"missing "+text+" on "+id+" "+p.log.join(" / "));
    assert.notEqual(n.enabled,false);
    const owner=n.sel?n:n.parent.gestures.find(g=>g.type==="UITapGestureRecognizer");
    p.defs[owner.sel][1](owner.target,null,n);
  };
  p.gesture=(id,action,sender)=>{
    const found=p.all(id).flatMap(n=>n.gestures).find(g=>g.sel==="pf2_"+action+":");
    assert.ok(found);p.defs[found.sel][1](found.target,null,sender);
  };
  p.flip=name=>{p.prefs[name]=!p.prefs[name];p.changed();};
  p.invoke=(name,fn,...args)=>{
    const method=p.hooks.get(name);assert.ok(method,"hook missing "+name);
    let calls=0,result;
    const returned=method({},(...passed)=>{
      assert.deepEqual(passed,[]);calls++;result=fn();return result;
    },...args);
    assert.equal(calls,1);assert.equal(returned,result,"original result is preserved");
    return returned;
  };
  p.result=(image=shot)=>p.invoke(main,()=>image);
  p.press=(capture=()=>p.result())=>p.invoke(chord,()=>{capture();});
  p.system=(capture=()=>p.result())=>p.invoke(sbShot,()=>{
    p.invoke(sbMode,()=>{p.invoke(uiShot,()=>{capture();},{},{});},0);
  });
  p.redraw=()=>p.all().find(n=>n.type==="UIImageView");
  p.snap=()=>{p.press();p.elapse(.1);};
  p.container=()=>({isKindOfClass_:c=>c===map.SSScreenSnapshot,respondsToSelector_:()=>true,screen:()=>p.screen,image:()=>shot});
  p.crop=()=>{
    const [x,y,w,h]=p.all().find(n=>n.type==="UIImageView").rect;
    for(const [i,s] of [[.02,1],[.1,2],[.25,3]])p.gesture(0,"select",{state:()=>s,
      locationInView_:()=>[x+w*(.25+i),y+h*(.1+i)],translationInView_:()=>[w*i,h*i]});
  };
  p.pin=()=>{p.tap(p.get("Pin")?"Pin":"+ Pin");p.elapse();p.crop();p.tap("Pin");};
  p.drag=(from,to,finish=3)=>{
    for(const [state,progress] of [[1,.2],[2,.65],[finish,1]]){
      const d=to.map((v,i)=>(v-from[i])*progress);
      p.gesture(0,"select",{state:()=>state,locationInView_:()=>from.map((v,i)=>v+d[i]),translationInView_:()=>d});
    }
  };
  p.here=(x,y)=>p.gesture(0,"background",{locationInView_:()=>[x,y]});
  if (opts.renderer ?? (process.env.PINFRAME_NO_RENDERER!=="1")) {
    api.callback=fn=>{p.callbacks.push(fn);return fn;};
  }
  if (opts.noHook) delete api.hook;
  run(api);return p;
}
test("fresh installs are ready for screenshots with no floating button or background import",()=>{
  const p=phone();
  assert.deepEqual(p.prefs,{
    direct:true,backTap:true,landscape:true,language:"Simplified Chinese + English",translateTo:"Chinese ↔ English",
    launcher:false,hide:false,shot:false,trigger:false,clear:false
  });
  const rows=pkg.prefs.filter(r=>r.key);
  assert.equal(rows.length,new Set(rows.map(r=>r.key)).size);
  for(const row of rows) {
    if(row.kind==="choice") assert.ok(row.options.includes(row.default));
    else assert.equal(typeof row.default,"boolean");
  }
  assert.ok(pkg.prefs.every(r=>!/experimental|legacy|testing/i.test(r.title)));
  p.changed();p.tick();p.elapse();
  assert.ok(!p.findWin(0));assert.equal(p.reads+p.writes.length+p.scans.length,0);
  p.snap();p.crop();assert.ok(p.visible("Translate") && p.visible("OCR") && !p.findWin(1));
  p.tap("Cancel");p.system();p.elapse(.1);assert.ok(p.visible("Translate All"));
  p.tap("Exit");assert.ok(!p.findWin(0));assert.equal(p.reads+p.writes.length+p.scans.length,0);
});
test("saved shortcut switches do nothing on reload or a language change",()=>{
  const p=phone({prefs:{direct:false,trigger:true,shot:true,clear:true,launcher:true}});
  p.toggle(false);p.toggle(true);p.changed();p.tick();p.elapse();
  assert.equal(p.reads+p.writes.length,0);assert.ok(p.visible("Pin"));
  p.pin();p.prefs.language="English";p.changed();p.elapse();
  assert.equal(p.reads,1);assert.ok(p.findWin(1));
  p.flip("clear");assert.ok(!p.findWin(1));
  p.flip("trigger");p.elapse();assert.ok(p.visible("Pin") && p.visible("Select All"));
});
test("when the device lacks both capture routes a one-time hint offers manual import",()=>{
  const p=phone({only:[]});
  assert.ok(p.visible("Can't select. Turn on Show Clipboard Button."));
  p.elapse(3);p.tick();assert.equal(p.reads,0);assert.ok(!p.findWin(0));
  p.flip("launcher");assert.ok(p.visible("Pin"));
  p.pin();assert.equal(p.reads,1);assert.ok(p.findWin(1));
});
test("only an explicit event imports and dragging stays within the screen",()=>{
  const p=phone({prefs:{launcher:true}});
  p.tick();p.changed();assert.equal(p.reads,0);p.tap("Pin");p.elapse();
  assert.equal(p.reads,1);assert.equal(p.findWin(0).rect[2],400);
  assert.equal(p.get("Pin").enabled,false);
  p.crop();assert.ok(p.get("300 × 675 px"));p.tap("Pin");
  assert.equal(p.findWin(1).rect[2],308);assert.ok(p.findWin(1).rect[3]<900);
  for(const n of [1,2,3])p.gesture(1,"move",{state:()=>n,translationInView_:()=>[-800,-800]});
  assert.deepEqual(p.findWin(1).rect.slice(0,2),[6,60]);
  for(const n of [1,2,3])p.gesture(1,"scale",{state:()=>n,scale:()=>1.3});
  assert.equal(p.findWin(1).rect[2],312);
  p.tap("Fold",1);assert.equal(p.findWin(1).rect[2],58);p.tap("Pin 1",1);
  assert.equal(p.findWin(1).rect[2],312);p.tap("Copy",1);assert.deepEqual(p.exported,[300,1755,300,675]);
  assert.deepEqual(p.writes[0].size(),[300,675]);p.tap("Close",1);
  assert.ok(p.get("Pin"));assert.ok(p.views.filter(v=>v.type==="UIImageView").every(v=>!v.image));
});
test("three independent pins, cancel fourth, close middle, reuse its seat",()=>{
  const p=phone({prefs:{launcher:true}});p.pin();p.pin();p.pin();
  assert.ok(p.get("Full"));assert.deepEqual([1,2,3].map(id=>p.findWin(id).level),[1101,1102,1103]);
  p.tap("Full");assert.equal(p.reads,3);p.elapse(3);
  p.tap("Fold",1);p.tap("Fold",3);assert.ok(p.get("Pin 1",1));assert.ok(p.get("Pin 3",3));
  p.tap("Close",2);assert.ok(!p.findWin(2));p.pin();p.tap("Fold",4);
  assert.ok(p.get("Pin 2",4));assert.ok(p.get("Pin 3",3));
  p.flip("clear");assert.ok(p.get("Pin"));assert.equal(p.windows.filter(w=>!w.hidden).length,1);
});
test("cancelled editor restores existing pins and leaves their pixels intact",()=>{
  const p=phone({prefs:{launcher:true}});p.pin();p.tap("+ Pin");p.elapse();assert.ok(!p.findWin(1));
  p.tap("Cancel");p.tap("Copy",1);assert.deepEqual(p.writes[0].size(),[300,675]);
});
test("raster mismatch never exports the original and never runs OCR",()=>{
  const p=phone({prefs:{launcher:true}});p.badSize=true;p.pin();p.elapse(3);
  p.tap("Copy",1);p.tap("OCR",1);assert.equal(p.writes.length,0);assert.equal(p.scans.length,0);
});
test("switching off, locking and rotating discard pending reads and every pin",()=>{
  const p=phone({prefs:{launcher:true,landscape:false}});p.tap("Pin");p.lock=true;p.lockEvent();p.elapse();p.tick();
  assert.ok(!p.findWin(0));p.lock=false;p.tick();assert.ok(p.get("Pin"));assert.equal(p.reads,1);
  p.tap("Pin");p.toggle(false);p.elapse();assert.ok(!p.findWin(0));p.toggle(true);
  p.pin();p.pin();p.orientation=3;p.tick();assert.ok(p.windows.every(w=>w.hidden));
  p.orientation=1;p.tick();assert.ok(p.get("Pin"));assert.equal(p.reads,4);
  p.allowed=false;p.tick();p.flip("shot");assert.equal(p.reads,4);assert.ok(!p.findWin(0));
});
test("empty, denied and changed clipboard, cancellation and editor timeout",()=>{
  const p=phone({prefs:{launcher:true}});p.ok=false;p.tap("Pin");assert.equal(p.reads,0);p.elapse(3);
  p.ok=true;p.deny=true;p.tap("Pin");p.elapse();assert.ok(p.get("Paste denied or image unavailable."));p.elapse(3);
  p.deny=false;p.tap("Pin");p.rev++;p.elapse();assert.ok(p.get("Clipboard changed. Try again."));p.elapse(3);
  p.done=false;p.tap("Pin");p.elapse();p.tap("Pasting image · Tap to cancel");p.done=true;p.elapse();
  assert.ok(p.cancelled);assert.ok(p.get("Pin"));p.tap("Pin");p.elapse();
  assert.ok(p.get("Cancel"));p.elapse(121);assert.ok(p.get("Pin"));
});
test("system screenshot toggle deduplicates revisions and ignores our own copied image",()=>{
  const p=phone({prefs:{direct:false}});p.tick();assert.ok(!p.findWin(0));assert.equal(p.reads,0);
  p.flip("shot");p.elapse();p.elapse();p.tap("Exit");
  p.flip("shot");p.elapse();assert.equal(p.reads,1);assert.ok(p.get("No new screenshot."));p.elapse(3);
  p.rev++;p.flip("shot");p.elapse();p.elapse();p.crop();p.tap("Pin");p.gesture(1,"tools");p.tap("Copy",1);
  p.flip("shot");p.elapse();assert.equal(p.reads,2);assert.ok(p.get("No new screenshot."));
  p.flip("trigger");p.elapse();p.tap("Cancel");p.flip("trigger");p.elapse();
  assert.ok(p.get("Cancel"));assert.equal(p.reads,4);
});
test("hide and restore all, settings without triggers do not import",()=>{
  const p=phone({prefs:{launcher:true}});p.pin();p.pin();p.flip("hide");assert.ok(p.windows.every(w=>w.hidden));p.tick();
  p.flip("hide");assert.ok(p.get("Copy",1)&&p.get("Copy",2));assert.ok(p.get("+ Pin"));
  p.prefs.translateTo="English";p.changed();p.elapse();assert.equal(p.reads,2);
});
test("Vision receives just the crop, displays bilingual results, copy is explicit",()=>{
  const p=phone({prefs:{launcher:true}});p.pin();p.tap("OCR",1);assert.equal(p.scans.length,1);
  const v=p.scans[0]; assert.equal(v.selector,"performRequests:error:");assert.equal(v[3],null);
  assert.deepEqual(v[2][0].langs,["zh-Hans","en-US"]);assert.equal(v[2][0].level,0);
  assert.deepEqual(v.handler.img.selected,[300,1755,300,675]);assert.equal(v.handler.img.full,undefined);
  p.elapse();assert.equal(p.writes.length,0);assert.ok(p.get("晚上好\nHello, world!",1));
  p.tap("Copy Text",1);assert.deepEqual(p.writes,["晚上好\nHello, world!"]);p.tap("Back",1);
  assert.ok(p.get("Copy",1));assert.ok(!p.log.join("").includes("晚上好"));
  p.prefs.language="Traditional Chinese + English";p.changed();p.tap("OCR",1);
  assert.deepEqual(p.scans[1][2][0].langs,["zh-Hant","en-US"]);p.elapse();
  p.tap("Close",1);assert.ok(p.views.filter(v=>v.type==="UITextView").every(v=>!v.title));
});
test("no Vision, empty results and repeated cancellations preserve the pin",()=>{
  const p=phone({prefs:{launcher:true}});p.noVision=true;p.pin();p.tap("OCR",1);assert.ok(p.get("Vision is unavailable on this device."));
  p.noVision=false;p.lines=[];p.tap("OCR",1);p.elapse();assert.ok(p.get("No text found."));
  p.visionDone=false;p.tap("OCR",1);p.tap("Stop",1);p.visionDone=true;p.elapse();
  assert.ok(p.jobCancelled && p.requestCancelled);assert.ok(p.get("Copy",1));
  assert.equal(p.writes.length,0);
});
test("a late OCR job cannot revive a closed, replaced, or locked pin",()=>{
  const p=phone({prefs:{launcher:true}});p.visionDone=false;p.pin();p.tap("OCR",1);p.tap("Close",1);p.pin();p.tap("OCR",2);
  p.lock=true;p.lockEvent();p.visionDone=true;p.elapse();assert.ok(p.windows.every(w=>w.hidden));
  assert.equal(p.writes.length,0);assert.equal(p.views.filter(v=>v.type==="UITextView").length,0);
});
test("saved opt-outs persist, no duplicate registration, turning off is pass-through",()=>{
  const p=phone({prefs:{direct:false,launcher:true}});
  assert.equal(p.hooks.size,0);
  p.flip("direct");assert.ok(p.hooks.has(chord)&&p.hooks.has(main));
  const n=p.attempts.length;
  p.flip("direct");p.snap();assert.ok(!p.redraw() && p.get("Pin"));
  p.flip("direct");p.toggle(false);p.toggle(true);assert.equal(p.attempts.length,n);
  p.snap();assert.ok(p.redraw());
  p.flip("direct");assert.ok(!p.redraw());p.snap();assert.equal(p.reads,0);
  assert.ok(p.get("Pin"));
});
test("a stored Back Tap opt-out retains button-only behavior",()=>{
  const p=phone({prefs:{backTap:false}});
  assert.equal(p.prefs.backTap,false);
  for (const method of [sbShot,sbMode,uiShot]) assert.ok(!p.hooks.has(method));
  p.result();p.elapse();assert.ok(!p.redraw());
  p.flip("backTap");
  assert.match(p.log.join(" "),/B1/);
  const count=p.attempts.length;
  p.flip("backTap");p.system();p.elapse();assert.ok(!p.redraw());
  p.snap();assert.ok(p.redraw());p.here(10,10);
  p.flip("backTap");p.toggle(false);p.toggle(true);
  assert.equal(p.attempts.length,count);
  p.system();p.elapse(.1);assert.ok(p.redraw());
  p.flip("direct");p.system();p.elapse();assert.ok(!p.redraw());
});
test("system screenshot without a button opens one adjustable selection, then pins on tap",()=>{
  const p=phone();
  p.result();p.elapse();assert.ok(!p.redraw());
  p.system(()=>{p.result();p.result({});});
  p.flip("shot");p.elapse(.1);
  assert.equal(p.redraw().image,p.shot);
  assert.deepEqual(p.redraw().rect,[0,0,400,900]);
  assert.equal(p.log.filter(s=>s.includes("B3")).length,1);
  assert.ok(!p.log.some(s=>s.includes("P3")));
  p.crop();assert.ok(p.redraw() && !p.findWin(1));p.tap("Pin");p.elapse(1.1);
  assert.deepEqual(p.findWin(1).rect,[98,88,104,229]);
  assert.ok(!p.findWin(2)&&!p.redraw());
  assert.equal(p.reads,0);assert.equal(p.writes.length,0);
});
test("the button, SpringBoard and screenshot UI form one request, second press still cancels",()=>{
  const p=phone();
  p.press(()=>p.system());p.elapse(.1);
  assert.equal(p.redraw().image,p.shot);
  assert.ok(p.log.some(s=>s.includes("P3"))&&!p.log.some(s=>s.includes("B3")));
  p.press(()=>p.system());p.elapse(.5);assert.ok(!p.redraw());
  p.system();p.elapse(.1);assert.ok(p.redraw());
  p.system();p.elapse(.5);assert.ok(!p.redraw());
  p.elapse(2);assert.ok(!p.findWin(0));
  assert.equal(p.log.filter(s=>s.includes("B3")).length,1);
  assert.equal(p.writes.length+p.reads,0);
});
test("each supported system entry can independently pair with an asynchronous image",()=>{
  for (const method of [sbShot,sbMode,uiShot]) {
    const p=phone({only:[method,main],prefs:{direct:true,backTap:true}});
    p.invoke(method,()=>{});p.elapse(.2);p.result();p.elapse(.1);
    assert.equal(p.redraw().image,p.shot);
    assert.match(p.log.join(" "),/B3/);
  }
});
test("Back Tap defers snapshot reads and UI until the outer system call returns",()=>{
  const p=phone(),snap=p.container();
  let onStack=true,readsOnStack=0,windowsOnStack=0;
  snap.image=()=>{ if(onStack) readsOnStack++;return p.shot; };
  p.system(()=>{
    p.result(snap);
    // A system transition can pump the main run loop before returning.
    p.elapse(.25);
    windowsOnStack=p.windows.length;
  });
  onStack=false;
  assert.deepEqual([readsOnStack,windowsOnStack],[0,0]);
  p.elapse(.25);assert.equal(p.redraw()?.image,p.shot);
  assert.equal(p.windows.length,1);assert.equal(p.reads,0);
});
test("a failed system call drops an already delivered image and leaves the next capture usable",()=>{
  const p=phone(),failure=Error("simulated interruption");
  let calls=0;
  assert.throws(()=>p.system(()=>{calls++;p.result();throw failure;}),err=>err===failure);
  p.elapse(.5);p.elapse(1);
  assert.equal(calls,1);assert.equal(p.windows.length,0);assert.equal(p.intervals.size,0);
  p.system();p.elapse(.2);assert.ok(p.visible("Exit"));
});
test("a result already in progress cannot be reassigned to a newer Back Tap",()=>{
  const p=phone();
  const stale={...p.shot};
  p.invoke(main,()=>{p.system(()=>{});return stale;});
  p.elapse(.25);
  assert.ok(!p.redraw(),"a screenshot that began before this request must be ignored");
  p.result();p.elapse(.25);assert.equal(p.redraw()?.image,p.shot);
});
test("lock during image validation never builds a window with a cleared scene",()=>{
  const p=phone();
  p.system(()=>p.result({...p.shot,size(){
    p.lock=true;p.lockEvent();return p.shot.size();
  }}));
  p.elapse(.25);p.elapse(2);
  assert.equal(p.windows.length,0);
  assert.equal(p.intervals.size,0);
  assert.ok(!p.log.some(l=>l.includes("B3")));
});
test("turning off Back Tap while inspecting the image invalidates the old result",()=>{
  const p=phone();
  p.system(()=>p.result({...p.shot,size(){
    p.flip("backTap");return p.shot.size();
  }}));
  p.elapse(.25);p.elapse(2);
  assert.ok(!p.redraw());assert.equal(p.intervals.size,0);
  p.snap();assert.ok(p.redraw(),"the button route must remain usable");
});
test("an interrupted editor is hidden, never torn down inside a system screenshot",()=>{
  const p=phone();p.snap();p.crop();
  const photo=p.redraw();
  let visible,detached;
  p.system(()=>{
    visible=!!p.findWin(0);
    detached=!photo.image || !photo.parent.parent;
    p.result();
  });
  assert.deepEqual({visible,detached},{visible:false,detached:false});
  p.elapse(.5);assert.ok(!photo.image && !p.redraw());
  assert.equal(p.intervals.size,0);
});
test("expired, background, replaced or rotated scenes drop a shot before reading its pixels",()=>{
  for (const change of [
    p=>{p.sceneState=-1;},p=>{p.sceneState=2;},p=>{p.orientation=3;},
    p=>{p.otherScene={isEqual_:s=>s===p.otherScene,screen:()=>p.screen,respondsToSelector_:()=>false};},
    p=>{p.now+=1500;}
  ]) {
    const p=phone(),snap=p.container();let reads=0;
    snap.image=()=>{reads++;return p.shot;};
    p.system(()=>p.result(snap));change(p);p.elapse(.25);p.elapse(2);
    assert.equal(reads,0);assert.equal(p.windows.length,0);assert.equal(p.intervals.size,0);
    p.sceneState=0;p.orientation=1;p.otherScene=null;p.system();p.elapse(.2);
    assert.ok(p.visible("Exit"));
  }
});
test("a result delivered while locked is rejected even if unlock beats the timer",()=>{
  const p=phone();
  p.system(()=>{});p.lock=true;p.result();p.lock=false;p.elapse(.25);p.elapse(1);
  assert.equal(p.windows.length,0);assert.equal(p.intervals.size,0);
  p.system();p.elapse(.2);assert.ok(p.visible("Exit"));
});
test("a burst of interleaved screenshot callbacks keeps a single pending editor and timer",()=>{
  const p=phone(),hooks=p.attempts.length;
  for(let i=0;i<120;i++) {
    const shot={...p.shot};
    const deliver=()=>p.system(()=>{p.result(shot);p.result();});
    if(i%2) p.press(deliver);else deliver();
    p.system();
    assert.ok(p.delays.length<=2);
    p.elapse(.15);assert.equal(p.redraw()?.image,shot);
    assert.equal(p.intervals.size,1);assert.equal(p.windows.length,1);
    if(i%3===0) {p.system();p.elapse(.4);} else p.tap("Exit");
    assert.ok(!p.findWin(0));assert.equal(p.intervals.size,0);
  }
  p.elapse(3);
  assert.equal(p.delays.length,0);assert.equal(p.reads+p.writes.length,0);
  assert.equal(p.attempts.length,hooks);
  assert.ok(p.views.filter(n=>n.type==="UIImageView").every(n=>!n.image));
});
test("system route uses all existing image callbacks and keeps the hardware path when unavailable",()=>{
  for(const method of [snapshot,description]){
    const p=phone({prefs:{direct:true,backTap:true},only:[chord,sbShot,method]});
    p.invoke(sbShot,()=>{p.invoke(method,()=>({}),p.shot,p.screen);});
    p.elapse(.1);assert.equal(p.redraw().image,p.shot);
  }
  const q=phone({prefs:{direct:true,backTap:true},only:[chord,main]});
  assert.match(q.log.join(" "),/B0/);q.snap();assert.ok(q.redraw());
});
test("stale images cannot reopen after timeout, lock, disable or changing Back Tap settings",()=>{
  const prefs={landscape:false};
  const p=phone({prefs});p.snap();p.here(10,10);
  p.system(()=>{});p.elapse(1.1);p.result();p.elapse();
  assert.match(p.log.join(" "),/B2/);assert.ok(!p.redraw());
  for(const stop of [q=>q.flip("backTap"),q=>q.flip("direct"),q=>q.toggle(false),
                    q=>{q.lock=true;q.lockEvent();},q=>{q.orientation=3;},q=>q.flip("hide")]){
    const q=phone({prefs});q.system();stop(q);q.elapse(.1);q.elapse(1.1);
    assert.ok(!q.redraw() && !q.findWin(1));assert.equal(q.reads+q.writes.length,0);
  }
  for(const state of [{lock:true},{orientation:3},{allowed:false}]){
    const q=phone({prefs});Object.assign(q,state);q.system();q.elapse(.1);q.elapse(1.1);
    assert.ok(!q.redraw());assert.equal(q.reads+q.writes.length,0);
  }
});
test("a stale instant setting cannot skip adjustment or pin before confirmation",()=>{
  const p=phone({prefs:{direct:true,launcher:false,instant:true}});
  assert.match(p.log.join(" "),/P1/);
  p.result();p.elapse();assert.ok(!p.redraw()); // no button request
  p.press(()=>{
    p.result();p.result({});p.tick();assert.ok(!p.redraw());
  });
  p.elapse(.1);
  assert.deepEqual(p.redraw().rect,[0,0,400,900]);assert.equal(p.redraw().image,p.shot);
  assert.ok(!p.get("Select All"));assert.match(p.log.join(" "),/P3/);
  p.crop();assert.ok(p.redraw() && !p.findWin(1));p.tap("Pin");
  assert.ok(!p.redraw());assert.equal(p.reads,0);assert.equal(p.writes.length,0);
  assert.deepEqual(p.exported,[300,1755,300,675]);
  const card=p.findWin(1);assert.deepEqual(card.rect,[98,88,104,229]);
  assert.ok(p.get("Copy",1).hidden);
  const tap=p.all(1).flatMap(n=>n.gestures).find(g=>g.sel==="pf2_tools:");
  assert.equal(tap.requires.sel,"pf2_fold:");
  p.gesture(1,"tools");assert.equal(p.get("Copy",1).hidden,false);
  assert.deepEqual(card.rect,[6,88,308,273]);
  p.tap("Copy",1);assert.deepEqual(p.writes[0].size(),[300,675]);
  p.gesture(1,"tools");assert.deepEqual(card.rect,[98,88,104,229]);
  for(const n of [1,3])p.gesture(1,"scale",{state:()=>n,scale:()=>1.2});
  assert.equal(card.rect[2],124);
  for(const n of [1,3])p.gesture(1,"move",{state:()=>n,translationInView_:()=>[44,120]});
  const saved=card.rect.slice();
  p.gesture(1,"fold");p.tap("Pin 1",1);assert.deepEqual(card.rect,saved);
  p.gesture(1,"tools");p.tap("OCR",1);p.elapse();assert.ok(p.get("Copy Text",1));
  p.tap("Back",1);p.tap("Close",1);assert.ok(!p.findWin(1));
  assert.ok(p.views.filter(v=>v.type==="UIImageView").every(v=>!v.image));
});
test("native callbacks pass through when absent, unavailable, hidden, locked or rotated",()=>{
  for(const opts of [{only:[]},{throws:true},{noHook:true},{only:[chord]}]) {
    const p=phone({...opts,prefs:{direct:false}});p.flip("direct");
    assert.match(p.log.join(" "),/P0/);assert.ok(p.get("Screenshot buttons unavailable."));
    p.flip("shot");p.elapse();p.elapse();assert.ok(p.visible("Exit") && p.redraw());
  }
  for(const state of [{allowed:false},{lock:true},{orientation:3},{missing:true},{hide:true}]) {
    const p=phone({prefs:{landscape:false},noClass:state.missing?"SBLockScreenManager":null});
    if (state.hide) p.flip("hide");
    Object.assign(p,state);
    p.snap();assert.ok(!p.redraw());assert.equal(p.reads,0);assert.equal(p.writes.length,0);
  }
});
test("late or invalid results and aborted selection never create cards",()=>{
  const p=phone({prefs:{launcher:true}});
  p.press(()=>{});p.elapse(1.1);p.result();p.elapse();
  assert.match(p.log.join(" "),/P2/);assert.ok(p.get("Pin"));
  for(const img of [null,{}, {isKindOfClass_:()=>{throw Error();}}, {...p.shot,size:()=>[20,90]},
    {...p.shot,imageOrientation:()=>3},{...p.shot,images:()=>[1,2]},{...p.shot,size:()=>[8000,18000]}]){
    p.press(()=>p.result(img));p.elapse(1.1);assert.ok(p.get("Pin"));assert.ok(!p.redraw());
  }
  p.snap();
  for(const n of [1,4,3])p.gesture(0,"select",{state:()=>n,locationInView_:()=>[180,250],translationInView_:()=>[40,50]});
  assert.ok(p.redraw() && !p.findWin(1));p.here(10,10);assert.ok(p.get("Pin"));
  p.snap();p.elapse(26);assert.ok(p.get("Pin") && !p.findWin(1));
  assert.equal(p.reads,0);
});
test("legacy action fallback, alternate matched screen and main snapshot container",()=>{
  const f=phone({only:[gesture,snapshot],prefs:{direct:true}});
  const from=screen=>f.invoke(snapshot,()=>({}),f.shot,screen);
  const action=(n,screen)=>f.invoke(gesture,()=>{from(screen);},{state:()=>n});
  action(1,f.screen);f.elapse();assert.ok(!f.redraw());
  action(3,{isEqual_:()=>false});f.elapse();assert.ok(!f.redraw());
  action(3,f.screen);f.elapse(.1);assert.equal(f.redraw().image,f.shot);
  const p=phone({only:[chord,description],prefs:{direct:true}});
  const desc=()=>p.invoke(description,()=>({}),p.shot);
  p.screens=[p.screen,{}];p.press(desc);p.elapse(1);assert.ok(!p.redraw());
  p.screens=[p.screen];p.press(desc);p.elapse(.1);assert.equal(p.redraw().image,p.shot);
  const q=phone();
  q.press(()=>q.result(q.container()));q.elapse(.1);assert.equal(q.redraw().image,q.shot);
});
test("second press and old automation do not re-open or import, hiding is temporary",()=>{
  const p=phone();
  p.snap();p.crop();p.tap("Pin");p.press(()=>{assert.equal(p.findWin(1),undefined);p.result();});
  p.elapse(.12);assert.ok(p.redraw());p.press();p.elapse(.5);
  assert.ok(!p.redraw() && p.findWin(1));p.flip("shot");p.elapse();p.elapse();
  assert.equal(p.reads,0);assert.ok(!p.redraw());
  p.press();p.press();p.elapse(1.1);assert.ok(p.findWin(1));assert.ok(!p.redraw());
  p.flip("trigger");p.elapse();assert.ok(p.visible("Select All"));assert.equal(p.reads,1);
});
test("no stale overlay after a lock, disable, rotate, clear or hide during handoff",()=>{
  for(const interrupt of [p=>{p.lock=true;p.lockEvent();},p=>p.toggle(false),
    p=>p.flip("direct"),p=>p.flip("hide"),p=>p.flip("clear"),p=>{p.orientation=3;}]){
    const p=phone();
    p.press();interrupt(p);p.elapse(.15);p.elapse(2);p.tick();
    assert.ok(!p.redraw() && !p.findWin(1));assert.equal(p.reads,0);
    assert.ok(!p.log.some(l=>l.includes("failed")));
  }
});
test("third card limit restores all windows after a fourth press",()=>{
  const p=phone({prefs:{launcher:true}});
  for (let i=1;i<=3;i++){p.snap();p.crop();p.tap("Pin");assert.ok(p.findWin(i));}
  p.press();p.elapse(.4);assert.ok(!p.redraw());assert.ok(p.get("Full"));
  for (let i=1;i<=3;i++) assert.ok(p.findWin(i));
});
test("automation auto-fits matching screenshots, manual and mismatched imports use the editor",()=>{
  const p=phone({prefs:{direct:false,quickShot:false}});
  p.flip("shot");p.elapse();p.elapse();assert.ok(p.visible("Translate All"));
  p.crop();p.tap("Pin");assert.ok(p.findWin(1));
  p.flip("trigger");p.elapse();assert.ok(p.visible("Select All"));p.tap("Cancel");
  p.rev++;p.size=[200,800];p.flip("shot");p.elapse();p.elapse();
  assert.ok(p.visible("Select All"));assert.equal(p.reads,3);
});
test("floating picture and optional toolbar fit the safe area for extreme shapes",()=>{
  for (const W of [320,390,440]) for(const H of [569,844,956]) for(const tools of [false,true]){
    for(const [w,h] of [[8,800],[300,10],[50,50],[300,600]])for(const width of [10,78,800]){
      const crop=[0,0,w,h], [x,y]=[998,-20];
      const {frame:[u,v,a,b],dest:[i,j,c,d]}=M.floating(crop,W,H,width,[x,y],60,38,tools);
      assert.ok(u>=5.99 && v>=59.99 && u+a<=W-5.99 && v+b<=H-37.99);
      assert.ok(i>=1.99 && j>=1.99 && i+c<=a-1.99 && j+d<=b-(tools?44:0)-1.99);
      assert.ok(a>=(tools?308:44) && b>=44 && Math.abs(c/d-w/h)<1e-6);
    }
  }
});

function drawing(opts={}) {
  const p=phone(opts);
  p.snap();
  p.drag([80,180],[260,360]);
  assert.ok(p.redraw() && !p.findWin(1));
  assert.ok(p.get("Copy").parent.hidden===false);
  return p;
}
test("eight independent resize handles, narrow-center movement, clamp and re-selection",()=>{
  const area=[0,0,400,900],old=[80,180,180,180];
  const drag=(from,to,b=old)=>M.update(M.start(from,area,b),to,area);
  for(const [pt,end,want] of [
    [[80,180],[60,160],[60,160,200,200]], [[260,180],[280,160],[80,160,200,200]],
    [[80,360],[60,380],[60,180,200,200]], [[260,360],[280,380],[80,180,200,200]],
    [[80,270],[60,400],[60,180,200,180]], [[260,270],[310,510],[80,180,230,180]],
    [[170,180],[350,100],[80,100,180,260]], [[170,360],[10,420],[80,180,180,240]],
    [[267,270],[277,190],[80,180,190,180]], [[80,180],[300,400],[252,352,8,8]],
    [[160,250],[800,1000],[220,720,180,180]], [[50,480],[300,700],[50,480,250,220]]
  ])assert.deepEqual(drag(pt,end),want);
  assert.deepEqual(drag([103,204],[203,304],[99,200,8,8]),[199,300,8,8]);
});
test("bar stays in the safe area, sits outside when possible and can be hidden",()=>{
  const p=drawing({icons:true});
  const bar=p.get("Copy").parent;
  assert.deepEqual(bar.rect,[10,373,344,52]);
  assert.deepEqual(bar.children.map(b=>b.title),["Pin","Copy","Save","OCR","Translate","QR","Cancel"]);
  for(const b of bar.children){assert.ok(b.rect[2]>=44 && b.rect[3]>=44);assert.ok(b.accessibilityLabel);}
  assert.equal(p.get("QR").children[0].image.symbol,"qrcode.viewfinder");
  p.here(125,210);assert.ok(bar.hidden);
  p.here(125,210);assert.ok(!bar.hidden);
  p.drag([48,640],[390,852]);assert.equal(bar.rect[1],575);
  p.drag([50,500],[200,400],4);assert.equal(bar.rect[1],575);
  p.here(30,390);assert.ok(!p.redraw());
  for(const W of [320,375,440])for(const H of [568,844,956]) {
    for(let i=0;i<121;i++){
      const y=H*(i%11)/11,h=(H-y)*Math.floor(i/11)/10;
      const [a,b,c,d]=M.toolbar([W-60,y,55,h],W,H,60,38);
      const side=Math.min(10,(W-316)/2);
      assert.ok(a>=side && a+c<=W-side && b>=60 && b+d<=H-38);
      assert.ok((c-8)/7>=44);
      if(y+h+65<=H-38 || y>=125) assert.ok(b>=y+h || b+d<=y);
    }
  }
});
test("precise resize shows a temporary lens and copies only the final moved pixels",()=>{
  const p=drawing();
  const drag=state=>p.gesture(0,"select",{state:()=>state,locationInView_:()=>[300,275],translationInView_:()=>[40,5]});
  drag(1);
  const views=()=>p.all().filter(o=>o.image===p.shot);
  assert.equal(views().length,2);assert.ok(p.get("660 × 540 px"));assert.ok(p.get("Copy").parent.hidden);
  drag(3);assert.equal(views().length,1);
  p.drag([150,240],[180,260]);
  p.drag([115,285],[140,300],4);
  p.elapse(26);assert.ok(p.redraw());assert.equal(p.exported,undefined);
  p.tap("Copy");
  assert.deepEqual(p.exported,[330,1560,660,540]);
  assert.deepEqual(p.writes[0].size(),[660,540]);assert.notEqual(p.writes[0],p.shot);
  assert.ok(!p.redraw() && !p.findWin(1) && p.get("Selection copied."));
});
test("editor OCR preview stays editable afterwards and never consumes a pin slot",()=>{
  const p=drawing();p.tap("OCR");p.elapse();
  assert.deepEqual(p.scans[0].handler.img.selected,[240,1620,540,540]);
  assert.ok(p.get("OCR Text") && !p.findWin(1));
  assert.equal(p.writes.length,0);p.tap("Copy Text");
  assert.deepEqual(p.writes,["晚上好\nHello, world!"]);p.tap("Adjust");
  assert.ok(p.redraw());p.drag([260,360],[310,380]);p.tap("Pin");
  assert.deepEqual(p.exported,[240,1560,690,600]);
  assert.deepEqual(p.findWin(1).rect,[78,178,234,204]);assert.ok(!p.findWin(2));
});
test("QR text stays local, filtered, deduplicated and unmodified until copied",()=>{
  const p=drawing();
  const url="https://example.org/?a=123",raw="  sample\n测试  ";
  p.codes=[["VNBarcodeSymbologyQR",url],["QR",url],["VNBarcodeSymbologyEAN8","skipped"],
           ["VNBarcodeSymbologyMicroQR",raw],["QR",null]];
  p.tap("QR");p.elapse();
  assert.deepEqual(p.scans[0].handler.img.selected,[240,1620,540,540]);
  assert.deepEqual(p.scans[0][2][0].types,["VNBarcodeSymbologyQR","VNBarcodeSymbologyMicroQR"]);
  const result=url+"\n\n"+raw;
  assert.equal(p.get(result).links,0);
  assert.equal(p.writes.length,0);assert.ok(!p.log.join(" ").includes(url));
  p.tap("Copy Text");assert.deepEqual(p.writes,[result]);
  p.tap("Adjust");p.tap("Pin");p.gesture(1,"tools");p.tap("QR",1);p.elapse();
  assert.ok(p.get(result,1));p.tap("Close",1);assert.ok(!p.findWin(1));
});
test("empty QR, interrupted recognition and switching requests preserve the editor",()=>{
  const p=drawing();p.tap("QR");p.elapse();
  assert.ok(p.get("No readable QR code found."));assert.ok(!p.findWin(1));
  p.visionDone=false;p.tap("OCR");p.drag([260,260],[315,260]);
  assert.ok(p.jobCancelled && p.requestCancelled);
  p.visionDone=true;p.elapse();assert.ok(!p.get("Copy Text"));
  p.tap("QR");p.tap("Stop");p.elapse();assert.ok(!p.get("Copy Text"));
  p.tap("QR");p.tap("OCR");p.elapse();assert.ok(p.get("OCR Text"));
  p.tap("Adjust");p.tap("OCR");p.lock=true;p.lockEvent();p.elapse();
  assert.ok(!p.redraw());assert.ok(p.views.filter(o=>o.type==="UITextView").every(o=>!o.title));
  assert.equal(p.writes.length,0);
});
test("activity sheet receives a single cropped image, restores editable selection on cancel",()=>{
  const p=drawing();p.tap("Save");p.tap("Save");p.elapse(.1);p.elapse(.2);
  assert.equal(p.sheets.length,1);assert.ok(p.presented);
  assert.equal(p.presented.items.length,1);assert.deepEqual(p.presented.items[0].size(),[540,540]);
  assert.deepEqual(p.presented.items[0].CGImage().selected,[240,1620,540,540]);
  assert.notEqual(p.presented.items[0],p.shot);assert.equal(p.writes.length,0);
  p.presented=null;p.elapse(.3);
  assert.ok(p.redraw() && !p.get("Saved"));
  p.drag([80,180],[60,120]);p.tap("Save");p.elapse(.1);assert.equal(p.sheets.length,2);
  assert.deepEqual(p.presented.items[0].size(),[600,720]);
  p.lock=true;p.lockEvent();p.elapse();assert.ok(!p.presented && p.windows.every(w=>w.hidden));
});
test("failed system sheet and invalid crop never revert to the original image",()=>{
  for(const key of ["sheetFails","sheetIgnored"]){
    const p=drawing();p[key]=true;p.tap("Save");for(let i=0;i<14;i++)p.elapse(.2);
    assert.ok(p.redraw() && p.log.join(" ").includes("S0"));
    assert.ok(!p.sheets.length && p.windows.filter(o=>!o.hidden).length===1);
    p.tap("Copy");assert.deepEqual(p.writes[0].size(),[540,540]);
  }
  const p=drawing();p.badSize=true;
  for (const title of ["Copy","Save","OCR","QR"]) {p.tap(title);p.elapse(.3);assert.ok(p.redraw());}
  assert.equal(p.writes.length+p.sheets.length+p.scans.length,0);
});
test("long press menu acts on the right card, restores on cancel and saves only its crop",()=>{
  const p=drawing();p.tap("Pin");
  const menu=()=>p.gesture(1,"menu",{state:()=>1});
  menu();assert.ok(!p.findWin(1));assert.ok(p.get("Save to Photos"));p.tap("Cancel");
  assert.ok(p.findWin(1));menu();p.tap("Copy Image");assert.deepEqual(p.writes[0].size(),[540,540]);
  menu();p.tap("Save to Photos");p.elapse(.1);p.elapse(.2);
  assert.equal(p.presented.items[0],p.writes[0]);p.presented=null;p.elapse(.3);
  menu();p.tap("Fold Pin");p.tap("Pin 1",1);menu();p.tap("Remove Pin");
  assert.ok(!p.findWin(1));assert.ok(!p.findWin(0));
});
test("a nearly full-screen crop leaves room for both handles and its bar can be tucked away",()=>{
  const p=drawing();
  p.drag([8,80],[395,845]);
  const bar=p.get("Copy").parent;
  assert.ok(bar.rect[1]>=80+24 && bar.rect[1]+bar.rect[3]<=845-24);
  p.here(100,200);assert.ok(bar.hidden);
  p.drag([390,300],[420,320]);assert.ok(!bar.hidden);
  p.tap("Copy");assert.deepEqual(p.writes[0].size(),[1176,2295]);
});
test("lens avoids the finger, stays in the safe area and releases the original on interruption",()=>{
  const p=phone();p.snap();
  for(const [a,b] of [[1,1],[399,899],[200,193],[397,190],[200,400]]){
    p.gesture(0,"select",{state:()=>1,locationInView_:()=>[a,b],translationInView_:()=>[a-190,b-240]});
    const lens=p.all().filter(o=>o.image===p.shot)[1].parent.parent;
    const [x,y,w,h]=lens.rect;
    assert.ok(y+h<=b-40 || y>=b+40);
    assert.ok(x>=6 && x+w<=394 && y>=60 && y+h<=862);
    p.gesture(0,"select",{state:()=>4,locationInView_:()=>[a,b]});
    assert.ok(lens.hidden);
  }
  p.gesture(0,"select",{state:()=>1,locationInView_:()=>[240,600],translationInView_:()=>[40,50]});
  p.lock=true;p.lockEvent();
  assert.ok(p.views.every(o=>o.image!==p.shot));
});

test("a short first drag and a second top-right adjustment never pin before confirmation",()=>{
  const p=phone();p.snap();
  assert.equal(p.prefs.instant,undefined);
  assert.ok(!p.get("OCR All").parent.hidden && p.get("Pin").parent.hidden);
  assert.ok(p.all().some(v=>v.type==="UIView" && !v.hidden && v.rect?.join(",")==="0,0,400,900" && !v.children.length && !v.gestures.length));
  p.drag([8,108],[246,243]);
  assert.ok(!p.get("Pin").parent.hidden && p.get("Scan QR").parent.hidden);
  const from=[246,108],end=[265,88];
  const adjust=n=>p.gesture(0,"select",{state:()=>n,locationInView_:()=>end,translationInView_:()=>end.map((v,i)=>v-from[i])});
  adjust(1);assert.ok(p.get("Copy").parent.hidden);
  adjust(3);assert.ok(!p.get("Copy").parent.hidden);
  assert.equal(p.scans.length+p.sheets.length+p.writes.length,0);assert.ok(!p.findWin(1));
  p.tap("Pin");assert.deepEqual(p.exported,[24,1971,771,465]);
  assert.deepEqual(p.findWin(1).rect,[6,86,261,159]);
});
test("a single explicit full screen action scans, changing OCR to QR retains the area",()=>{
  const p=phone();p.snap();
  p.elapse(3);assert.ok(!p.scans.length);
  p.tap("OCR All");p.elapse();
  assert.equal(p.scans.length,1);assert.deepEqual(p.scans[0].handler.img.selected,[0,0,1200,2700]);
  assert.ok(p.get("OCR Text"));p.codes=[["QR","样本"]];p.tap("Scan QR");p.elapse();
  assert.equal(p.scans.length,2);assert.deepEqual(p.scans[1].handler.img.selected,[0,0,1200,2700]);
  assert.ok(p.get("样本"));assert.equal(p.writes.length,0);
  p.tap("Run OCR");p.elapse();p.tap("Close");assert.ok(!p.redraw());
  p.snap();p.tap("Scan QR");p.elapse();p.tap("Adjust");
  p.drag([400,900],[310,615]);p.tap("Copy");assert.deepEqual(p.writes[0].size(),[930,1845]);
});
test("bottom sheet slides with a finger, springs back on cancel and dismisses to same selection",()=>{
  const p=drawing();p.tap("OCR");p.elapse();
  const dialog=p.get("Adjust").parent,start=dialog.rect.slice();
  assert.equal(start[1]+start[3],862);assert.ok(start[1]>360);
  const pan=(state,dy)=>p.gesture(0,"slide",{state:()=>state,translationInView_:()=>[10,dy]});
  pan(1,21);pan(2,55);assert.equal(dialog.rect[1],start[1]+55);pan(4,55);assert.deepEqual(dialog.rect,start);
  pan(1,9);pan(3,16);assert.deepEqual(dialog.rect,start);
  pan(1,29);pan(3,160);assert.ok(!p.get("Copy Text"));assert.ok(!p.get("Save").parent.hidden);
  assert.ok(!p.writes.length && p.redraw());p.tap("Copy");assert.deepEqual(p.exported,[240,1620,540,540]);
});
test("manual OCR dismissal restores tools, and opening tools never displaces a small edge pin",()=>{
  const p=phone({prefs:{launcher:true}});p.tap("Pin");p.elapse();p.crop();p.tap("OCR");p.elapse();
  assert.ok(p.get("Copy").parent.hidden);p.tap("Adjust");assert.ok(!p.get("Copy").parent.hidden);
  p.tap("Copy");assert.deepEqual(p.writes[0].size(),[300,675]);
  const q=phone();q.snap();q.drag([300,750],[396,865]);q.tap("Pin");
  const before=q.findWin(1).rect;
  q.gesture(1,"tools");q.gesture(1,"tools");assert.deepEqual(q.findWin(1).rect,before);
  q.gesture(1,"menu",{state:()=>1});q.tap("Copy Image");assert.ok(q.get("Pin copied."));
});

test("landscape turns use matching window, preview and raster orientations",()=>{
  for(const [o,q,exif] of [[3,-1,6],[4,1,8]]) {
    const p=phone();
    p.orientation=o;p.snap();
    assert.deepEqual(p.redraw().rect,[0,0,900,400]);assert.equal(p.redraw().image.imageOrientation(),q===1?2:3);
    assert.deepEqual(p.redraw().parent.transform,[0,q,-q,0,0,0]);
    p.drag([200,30],[480,220]);p.tap("Pin");
    assert.deepEqual(p.exported,[600,540,840,570]);assert.equal(p.exif,exif);
    const card=p.findWin(1);
    assert.deepEqual(card.rect,q===1?[178,198,194,284]:[28,418,194,284]);
    const [x,y]=card.rect;
    for(const n of [1,3])p.gesture(1,"move",{state:()=>n,translationInView_:()=>[5,-21]});
    assert.deepEqual(card.rect,[x+5,y-21,194,284]);
    p.gesture(1,"menu",{state:()=>1});assert.ok(p.get("Remove Pin"));
    const rect=p.get("Cancel").rect;
    assert.ok(rect[1]+rect[3]<=400-26);
    p.tap("Save to Photos");p.elapse(.1);p.elapse(.2);
    assert.deepEqual(p.presented.items[0].size(),[840,570]);
    p.presented=null;p.elapse(.2);
    p.orientation=1;p.tick();assert.ok(p.findWin(1));
    assert.ok(!p.get("Copy",1).parent.transform);p.gesture(1,"tools");p.tap("Copy",1);
    assert.deepEqual(p.writes[0].size(),[840,570]);p.toggle(false);assert.ok(p.windows.every(w=>w.hidden));
  }
});
test("a naturally wide window scene and a wide image are not rotated twice",()=>{
  const p=phone();
  p.orientation=4;p.bounds=[0,0,900,400];p.size=[900,400];p.extent=[0,0,2700,1200];p.snap();
  assert.deepEqual(p.findWin(0).rect,[0,0,900,400]);assert.equal(p.redraw().parent.transform,undefined);
  assert.equal(p.redraw().image,p.shot);
  p.drag([40,70],[340,260]);p.tap("OCR");p.elapse();
  assert.deepEqual(p.scans[0].handler.img.selected,[120,420,900,570]);assert.equal(p.exif,undefined);
  assert.ok(p.get("Copy Text"));p.tap("Adjust");p.tap("Save");p.elapse(.1);p.elapse(.2);
  assert.deepEqual(p.presented.items[0].size(),[900,570]);
  p.orientation=1;p.bounds=null;p.tick();assert.ok(!p.presented && !p.redraw());
});
test("rotation cancels a live selection and stale recognition but keeps finished cards and folded pins",()=>{
  const p=drawing({prefs:{landscape:true}});
  p.tap("Pin");p.gesture(1,"fold");p.snap();p.drag([60,320],[320,510]);p.tap("Pin");
  p.snap();p.drag([80,100],[280,280]);p.visionDone=false;p.tap("OCR");
  p.orientation=3;p.tick();p.visionDone=true;p.elapse();
  assert.ok(p.requestCancelled && !p.redraw() && !p.get("Copy Text"));
  assert.ok(p.get("Pin 1",1) && p.findWin(2));
  p.tap("Pin 1",1);p.orientation=1;p.tick();
  for (const id of [1,2]) {assert.ok(p.findWin(id));p.gesture(id,"tools");p.tap("Copy",id);}
  assert.deepEqual(p.writes.map(x=>x.size()),[[540,540],[780,570]]);
  p.lock=true;p.lockEvent();p.orientation=4;p.tick();assert.ok(p.windows.every(w=>w.hidden));
});
test("geometry of rotated overlays stays in bounds at both display edges",()=>{
  for (const [W,H] of [[568,320],[844,390],[956,440]]) for (const turn of [-1,1]) {
    for(const center of [[5,5],[W,H],[W/2,0],[0,H]]) {
      const box=[center[0],center[1],180,104],img=[0,0,800,1200];
      for(const logical of [M.toolbar(box,W,H,10,26),M.floating(img,W,H,900,center,10,26,true).frame,
                            M.pin(img,W,H,777,center,10,26).frame]){
        const [x,y,w,h]=M.physical(logical,W,H,turn);
        const [near,far]=turn===1?[26,10]:[10,26];
        assert.ok(x>=near-.01 && y>=61.99 && x+w<=H-far+.01 && y+h<=W-61.99);
      }
    }
  }
});

test("a displayable screenshot with no CGImage can be copied, saved, scanned and pinned",()=>{
  const p=drawing({renderer:true,noCG:true,noClass:"CIImage"});
  p.noColor=p.noJPEG=true;
  const target=[240,1620,540,540];
  p.tap("Save");p.elapse(.1);p.elapse(.2);
  assert.deepEqual(p.presented.items[0].CGImage().selected,target);
  assert.notEqual(p.presented.items[0],p.shot);
  p.presented=null;p.elapse(.3);
  p.codes=[["QR","sample"]];
  for(const caption of ["OCR","QR"]) {
    p.tap(caption);p.elapse();
    assert.deepEqual(p.scans.at(-1).handler.img.selected,target);
    p.tap("Adjust");
  }
  p.tap("Pin");p.gesture(1,"tools");p.tap("Copy",1);
  assert.deepEqual(p.writes[0].CGImage().selected,target);
  p.snap();p.drag([25,120],[290,321]);p.tap("Copy");
  assert.deepEqual(p.writes[1].CGImage().selected,[75,1737,795,603]);
  assert.equal(p.sourceCGReads,0);
  assert.equal(p.callbacks.length,1);assert.equal(p.draws.length,5);assert.equal(p.encodes.length,0);
  assert.deepEqual(p.draws[0],{rect:[-240,-540,1200,2700],size:[540,540]});
  assert.deepEqual(p.draws[4],{rect:[-75,-360,1200,2700],size:[795,603]});
  assert.ok(p.log.some(l=>l.includes("PinFrame R1")));
  p.callbacks[0]();assert.equal(p.draws.length,5);
});
test("1x, 2x and 3x inputs match the selected top-left and bottom-right pixels exactly",()=>{
  for(const k of [1,2,3]) for (const [a,b] of [[[0,0],[27,37]],[[400,900],[332,872]],[[135.1,299.1],[181.9,313.9]]]){
    const p=phone({renderer:true,scale:k,noCG:true,prefs:{direct:true,launcher:false}});
    p.snap();p.drag(a,b);p.tap("Copy");
    const x0=Math.ceil(Math.min(a[0],b[0])*k),x1=Math.floor(Math.max(a[0],b[0])*k);
    const y0=Math.ceil(Math.min(a[1],b[1])*k),y1=Math.floor(Math.max(a[1],b[1])*k);
    const {rect:[x,y,W,H],size:[w,h]}=p.draws[0];
    assert.deepEqual([W,H],[400*k,900*k]);assert.deepEqual(p.writes[0].size(),[x1-x0,y1-y0]);
    assert.deepEqual([0-x,0-y,w-1-x,h-1-y],[x0,y0,x1-1,y1-1]);
    assert.equal(p.writes[0].scale(),1);assert.equal(p.encodes.length,0);
  }
});
test("negative, fractional, oversized, nonfinite or out-of-bounds rectangles cannot be drawn",()=>{
  for (const r of [[-1,25,2,3],[0,-1,4,5],[0,0,1,0],[8,10,0,3],[.5,1,80,3],
                   [23,12,NaN,20],[5,4,20,Infinity],[20,60,381,200],[0,220,1,681]]) {
    assert.equal(M.drawingRect(r,400,900),null);
  }
  assert.equal(M.drawingRect([0,0,3001,2000],4000,3000),null);
  assert.deepEqual(M.drawingRect([0,0,3000,2000],4000,3000),[0,0,4000,3000]);
});
test("when the renderer is unavailable, CI-backed inputs without color metadata use sRGB",()=>{
  const p=drawing({renderer:false,noCG:true,ciBacked:true});
  p.noColor=true;p.tap("Copy");
  assert.deepEqual(p.encodes,[{space:"sRGB",img:[240,1620,540,540]}]);
  assert.deepEqual(p.writes[0].size(),[540,540]);assert.ok(p.log.some(l=>l.includes("PinFrame R2")));
  const q=drawing({renderer:false});q.noRGB=true;q.tap("Copy");
  assert.equal(q.encodes[0].space,1);assert.deepEqual(q.writes[0].size(),[540,540]);
  const r=drawing({renderer:false,noCG:true,ciFromImage:true});r.tap("Copy");
  assert.deepEqual(r.writes[0].CGImage().selected,[240,1620,540,540]);
});
test("skip, draw exception, format, identity and size errors switch to the validated backup",()=>{
  for(const key of ["fixedScale","drawError","skipDraw","renderError","returnOriginal","drawRotated","drawBadSize","drawBadScale"]){
    const p=drawing({renderer:true});p[key]=true;p.tap("Copy");
    assert.equal(p.encodes.length,1,key);assert.ok(p.log.some(l=>l.includes("PinFrame R2")));
    assert.notEqual(p.writes[0],p.shot);assert.deepEqual(p.writes[0].CGImage().selected,[240,1620,540,540]);
    assert.ok(!p.log.join(" ").includes("image details"));
  }
});
test("failure codes preserve the selection and never send an original or a blank crop to any action",()=>{
  for(const [flags,code,options] of [
    [{drawError:true},"U2/C1",{noCG:true}],
    [{drawBadScale:true,extent:[0,0,300,300]},"U3/C2",{}],
    [{fixedScale:true,noRGB:true,noColor:true},"U1/C4",{}],
    [{skipDraw:true,noJPEG:true},"U2/C5",{}],
    [{badSize:true},"U3/C6",{}]
  ]){
    const p=drawing({renderer:true,...options});Object.assign(p,flags);
    for (const t of ["Copy","Save","OCR","QR"]){
      p.tap(t);p.elapse(.35);
      assert.ok(p.redraw() && p.get("Crop failed · "+code),code);
      assert.equal(p.writes.length+p.sheets.length+p.scans.length,0);
    }
    assert.equal(p.log.filter(l=>l.includes(code)).length,1);
    assert.ok(!p.log.join(" ").includes("image details"));
    for(const key of Object.keys(flags))p[key]=false;
    p.drag([260,360],[285,380]);p.tap("Copy");assert.deepEqual(p.writes[0].size(),[615,600]);
  }
});

function openTranslation(p,action="Translate",id=0){
  p.tap(action,id);
  for(const delay of [.16,.08,.25])p.elapse(delay);
  assert.equal(p.presented?.kind,"translate",p.log.join(" / "));
  return p.presented;
}
function closeSheet(p){ p.presented=null;p.elapse(.25); }
function assertNoTextPreview(p){
  // Keep track of every allocated view, even ones removed within the same tap.
  assert.equal(p.views.filter(v=>v.type==="UITextView").length,0);
  assert.ok(!p.get("OCR Text") && !p.get("Copy Text") && !p.get("Adjust"));
}
test("direct translation passes only text to iOS and returns to the same editable crop without an OCR flash",()=>{
  const p=drawing({icons:true});
  assert.equal(p.prefs.translateTo,"Chinese ↔ English");
  assert.ok(p.visible("Translate").accessibilityLabel);
  p.lines=["Hello, world!","The next line."];
  const text=p.lines.join("\n");
  const sheet=openTranslation(p);
  assert.equal(p.scans.length,1);assert.deepEqual(p.scans[0].handler.img.selected,[240,1620,540,540]);
  assert.deepEqual(p.translations,[text]);assert.equal(sheet.target,"zh-Hans-CN");
  assert.equal(sheet.attr.string,text);assert.equal(sheet.items,undefined);
  assert.ok(!p.writes.length && !p.reads && !p.findWin(1));
  assert.ok(!p.log.join(" ").includes(text));assert.ok(!p.get(text));
  assertNoTextPreview(p);
  p.tap("Translate");p.tap("Copy");p.elapse(.3);
  assert.equal(p.sheets.length,1);assert.equal(p.writes.length,0);
  closeSheet(p);assertNoTextPreview(p);assert.ok(p.visible("Save") && p.visible("Translate"));
  p.drag([260,360],[275,375]);p.tap("Copy");
  assert.deepEqual(p.writes[0].size(),[585,585]);
});
test("selecting a sentence after OCR translates exactly the selection and never rescans",()=>{
  const p=drawing();
  p.lines=["☕️ Hello 🌏","请只翻译这一句","Keep this private."];
  p.tap("OCR");p.elapse();assert.equal(p.translations.length,0);
  p.range=[p.lines[0].length+1,p.lines[1].length];
  const s=openTranslation(p);
  assert.deepEqual(p.translations,[p.lines[1]]);assert.equal(s.target,"en-US");
  assert.equal(p.scans.length,1);closeSheet(p);
  p.range=[0,500];p.tap("Translate");assert.equal(p.translations.length,1);
  assert.ok(p.visible("Select the text again."));
  p.range=[p.lines[0].length,1];p.tap("Translate");assert.equal(p.translations.length,1);
  p.range=[0,0];openTranslation(p);assert.equal(p.translations[1],p.lines.join("\n"));
  assert.equal(p.scans.length,1);assert.equal(p.writes.length,0);
});
test("translation target preferences, default Chinese detection and missing optional locale setter",()=>{
  for(const [choice,target] of [["Simplified Chinese","zh-Hans-CN"],["Traditional Chinese","zh-Hant-TW"],["English","en-US"],
                               ["Japanese","ja-JP"],["Korean","ko-KR"],["System Default",undefined]]) {
    const p=drawing({prefs:{translateTo:choice}});
    assert.equal(openTranslation(p).target,target);
  }
  const p=drawing({noTarget:true});assert.equal(openTranslation(p).target,undefined);
  const q=drawing();q.dominant="zh-Hant";q.lines=["使用 PinFrame 進行 OCR"];assert.equal(openTranslation(q).target,"en-US");
  const r=drawing();r.dominant="ja";r.lines=["新年"];assert.equal(openTranslation(r).target,"zh-Hans-CN");
});
test("saved language choices from 0.6.0 still work and can be changed in English",()=>{
  const cases=[
    ["简中 + 英文","Simplified Chinese + English",["zh-Hans","en-US"]],
    ["繁中 + 英文","Traditional Chinese + English",["zh-Hant","en-US"]],
    ["英文","English",["en-US"]]
  ];
  for(const [oldName,newName,langs] of cases) {
    for(const language of [oldName,newName]) {
      const p=drawing({prefs:{language}});
      p.tap("OCR");p.elapse();
      assert.deepEqual(p.scans[0][2][0].langs,langs);
      assert.equal(p.prefs.language,language);
      assert.ok(p.visible("Copy Text"));
    }
  }
  for(const [translateTo,target] of [["中英互译","en-US"],["简体中文","zh-Hans-CN"],
      ["繁体中文","zh-Hant-TW"],["英文","en-US"],["日语","ja-JP"],["韩语","ko-KR"],["跟随系统",undefined]]) {
    const p=drawing({prefs:{translateTo}});
    p.lines=["你好"];p.dominant="zh-Hans";
    assert.equal(openTranslation(p).target,target);
    closeSheet(p);assertNoTextPreview(p);
    p.prefs.translateTo="Japanese";p.changed();
    assert.equal(openTranslation(p).target,"ja-JP");
    assert.equal(p.writes.length+p.reads,0);
  }
});
test("English actions fit narrow screens and have distinct hit areas",()=>{
  for (const [w,h] of [[320,568],[375,812],[430,932]]) {
    const p=phone({icons:true});
    p.bounds=[0,0,w,h];p.size=[w,h];p.extent=[0,0,w*3,h*3];
    const check=(buttons,parentWidth)=>{
      let right=0;
      for(const b of buttons){
        const [x,,width,height]=b.rect;
        assert.ok(x+.001>=right && width>=44 && height>=44,b.title);
        assert.ok(x+width<=parentWidth+.001);right=x+width;
      }
    };
    p.snap();p.elapse(2);
    const full=["OCR All","Translate All","Scan QR","Exit"].map(t=>p.visible(t));
    check(full,full[0].parent.rect[2]);
    assert.ok(full[1].rect[2]>=92 && full[1].accessibilityLabel);
    p.drag([34,105],[201,229]);
    const bar=p.visible("Translate").parent;
    check(bar.children,bar.rect[2]);
    p.tap("OCR");p.elapse();
    const [left,center,right]=["Translate","OCR Text","Scan QR"].map(t=>p.visible(t).rect);
    assert.ok(left[0]+left[2]<=center[0] && center[0]+center[2]<=right[0]);
    p.tap("Adjust");p.tap("Pin");p.gesture(1,"tools");
    check(["Copy","Save","OCR","Translate","QR","Fold","Close"].map(t=>p.visible(t,1)),p.findWin(1).rect[2]);
  }
});
test("whole-screen, clipboard, compact card and long-press actions route to the requested source",()=>{
  const p=phone();p.snap();p.elapse(2);
  assert.equal(p.translations.length,0);openTranslation(p,"Translate All");
  assert.deepEqual(p.scans[0].handler.img.selected,[0,0,1200,2700]);
  closeSheet(p);assertNoTextPreview(p);p.drag([40,105],[130,280]);p.tap("Pin");p.gesture(1,"tools");
  assert.ok(p.visible("Translate",1).rect[2]>=44);
  const frame=p.findWin(1).rect.slice();
  p.lines=["Pinned one"];openTranslation(p,"Translate",1);
  assert.deepEqual(p.scans.at(-1).handler.img.selected,[120,1860,270,525]);
  closeSheet(p);assertNoTextPreview(p);assert.deepEqual(p.findWin(1).rect,frame);
  p.gesture(1,"menu",{state:()=>1});openTranslation(p,"Translate Text");
  assert.deepEqual(p.translations.slice(-2),["Pinned one","Pinned one"]);
  closeSheet(p);assertNoTextPreview(p);assert.deepEqual(p.findWin(1).rect,frame);
  p.tap("OCR",1);p.elapse();p.range=[0,6];openTranslation(p,"Translate",1);assert.equal(p.translations.at(-1),"Pinned");
  closeSheet(p);p.tap("Close",1);assert.ok(!p.findWin(1));
  const q=phone({prefs:{launcher:true}});q.tap("Pin");q.elapse();q.crop();openTranslation(q);
  assert.deepEqual(q.scans[0].handler.img.selected,[300,1755,300,675]);assert.equal(q.writes.length,0);
  closeSheet(q);assertNoTextPreview(q);assert.ok(q.visible("Pin"));
});
test("no automatic translation of QR codes, failed crops, empty OCR or canceled work",()=>{
  const p=drawing();p.codes=[["QR","secret QR payload"]];p.tap("QR");p.elapse();
  assert.ok(!p.visible("Translate"));p.tap("Adjust");p.lines=[];p.tap("Translate");p.elapse();
  assert.ok(p.get("No text found."));p.lines=["secret"];
  p.badSize=true;p.tap("Translate");p.elapse();p.badSize=false;
  p.visionDone=false;p.tap("Translate");p.tap("Stop");assert.ok(p.visible("Translate"));
  p.tap("Translate");p.drag([260,360],[290,420]);p.visionDone=true;p.elapse();
  assert.equal(p.translations.length+p.writes.length+p.sheets.length,0);
  p.tap("Translate");p.tap("OCR");p.elapse();assert.equal(p.translations.length,0);
  assert.ok(p.visible("OCR Text"));assert.ok(!p.log.join(" ").includes("secret"));
});
test("a missing, disabled or failed translation sheet keeps the crop usable and OCR opt-in",()=>{
  for(const key of ["missing","unavailable","sheetFails","sheetIgnored"]){
    const p=drawing(key==="missing"?{noClass:"LTUITranslationViewController"}:{});
    p[key]=true;p.tap("Translate");for(let n=0;n<15;n++)p.elapse(.25);
    const code=key.startsWith("sheet")?"T2":"T0";
    assert.ok(p.log.some(line=>line.includes(code)),p.log.join(" / "));
    if(code==="T0") assert.equal(p.translations.length,0);
    assertNoTextPreview(p);assert.ok(p.visible("Translate") && p.visible("OCR") && !p.presented);
    assert.equal(p.windows.filter(w=>!w.hidden).length,1);assert.equal(p.writes.length,0);
    p.tap("OCR");p.elapse();assert.ok(p.visible("OCR Text"));
    p.tap("Translate");for(let n=0;n<15;n++)p.elapse(.25);
    assert.ok(p.visible("OCR Text") && p.visible("Copy Text") && !p.presented);
    p.tap("Copy Text");assert.equal(p.writes[0],p.lines.join("\n"));
    p.tap("Adjust");assert.ok(p.visible("Copy"));p.tap("Copy");assert.deepEqual(p.writes[1].size(),[540,540]);
  }
});
test("a pending or open translation cannot survive lock, rotation, disable or hide",()=>{
  for (const stop of [p=>{p.lock=true;p.lockEvent();},p=>p.toggle(false),p=>p.flip("hide"),
                      p=>{p.orientation=4;p.tick();},p=>p.flip("clear")]){
    const p=drawing();p.visionDone=false;p.tap("Translate");stop(p);p.visionDone=true;p.elapse();p.elapse();
    assert.ok(!p.translations.length && !p.sheets.length);
    const q=drawing();openTranslation(q);stop(q);q.elapse();q.elapse();
    assert.ok(!q.presented && q.windows.every(w=>w.hidden));
    assert.ok(q.views.filter(o=>o.type==="UITextView").every(o=>!o.title));assert.equal(q.writes.length,0);
  }
});
test("starting another capture cancels an older pinned translation",()=>{
  const p=drawing();p.tap("Pin");p.gesture(1,"tools");p.visionDone=false;p.tap("Translate",1);
  p.snap();assert.ok(p.requestCancelled);p.visionDone=true;p.elapse();
  assert.ok(!p.translations.length && !p.sheets.length && p.redraw());p.here(60,60);
  assert.ok(p.visible("Translate",1));
});

test("screenshot-only mode runs no display polls or queues at rest and releases the last pin",()=>{
  const p=phone();
  for(let i=0;i<60;i++)p.elapse();
  assert.equal(p.intervals.size,0);assert.equal(p.displayChecks,0);
  assert.equal(p.queues,0);assert.equal(p.reads,0);assert.equal(p.scans.length,0);
  p.snap();assert.equal(p.intervals.size,1);
  p.crop();p.tap("Pin");p.gesture(1,"tools");assert.equal(p.intervals.size,1);
  p.tap("Close",1);p.elapse(4);
  assert.equal(p.queues,0);assert.equal(p.intervals.size,0);
  const checks=p.displayChecks;
  for(let i=0;i<60;i++)p.tick();
  assert.equal(p.displayChecks,checks);
});
test("one watchdog handles repeated edits, timeouts and lock without per-drag jobs",()=>{
  const p=phone();p.snap();p.crop();p.elapse(4);
  for(let i=0;i<50;i++) {p.drag([110,170],[210,330]);p.elapse(.5);}
  assert.equal(p.delays.length,0);assert.equal(p.intervals.size,1);
  p.elapse(115);assert.ok(p.redraw());
  p.drag([110,170],[210,330]);p.elapse(10);assert.ok(p.redraw());
  p.elapse(111);assert.ok(!p.redraw());assert.equal(p.intervals.size,0);
  p.snap();p.lock=true;p.lockEvent();
  assert.equal(p.intervals.size,0);p.elapse(130);assert.ok(!p.redraw());
});
test("multiple launcher toggles use one timer and shared queues are created on demand",()=>{
  const p=phone();
  for(let i=0;i<10;i++){
    p.flip("launcher");p.changed();assert.equal(p.intervals.size,1);
    p.flip("launcher");assert.equal(p.intervals.size,0);
  }
  assert.equal(p.queues,0);
  p.flip("trigger");p.elapse();p.crop();assert.equal(p.queues,1);
  p.tap("OCR");p.elapse();assert.equal(p.queues,2);
  p.flip("clear");assert.equal(p.intervals.size,0);
  p.flip("trigger");p.elapse();p.crop();p.tap("OCR");assert.equal(p.queues,2);
  p.toggle(false);p.elapse(5);assert.equal(p.intervals.size,0);
  p.toggle(true);assert.equal(p.intervals.size,0);
});
