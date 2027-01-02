// PinFrame 0.3.1 | explicit paste or the result of a user screenshot.
// No polling the pasteboard, taking new screenshots, photo access or network I/O.
const PinFrameMath = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function fit(w, h, box) {
    const [x, y, W, H] = box, k = Math.min(W / w, H / h);
    return [x + (W - w * k) / 2, y + (H - h * k) / 2, w * k, h * k];
  }
  function bound([x, y], [u, v, w, h]) {
    return [clamp(x, u, u + w), clamp(y, v, v + h)];
  }
  function start(pos, area, selection) {
    const p = bound(pos, area);
    if (selection) {
      const [x, y, w, h] = selection;
      const l = p[0] <= x + w / 2, t = p[1] <= y + h / 2;
      const corner = [x + (l ? 0 : w), y + (t ? 0 : h)];
      if (Math.hypot(p[0] - corner[0], p[1] - corner[1]) < 23) {
        return { anchor: [x + (l ? w : 0), y + (t ? h : 0)] };
      }
      if (p[0] >= x && p[0] <= x + w && p[1] >= y && p[1] <= y + h &&
          (w < area[2] - 1 || h < area[3] - 1)) return { move: selection.slice(), from: p };
    }
    return { anchor: p };
  }
  function update(drag, point, area) {
    const [x, y] = bound(point, area);
    if (drag.move) {
      const [a, b, w, h] = drag.move, [u, v, W, H] = area;
      return [clamp(a + x - drag.from[0], u, u + W - w),
              clamp(b + y - drag.from[1], v, v + H - h), w, h];
    }
    const [a, b] = drag.anchor;
    return [Math.min(x, a), Math.min(y, b), Math.abs(x - a), Math.abs(y - b)];
  }
  // A single source of truth for the preview and the bitmap export. Round
  // inwards so that no extra row/column outside the selection is exported.
  function pixels([x, y, w, h], [u, v, W, H], cols, rows) {
    const l = clamp(Math.ceil((x - u) * cols / W - 1e-6), 0, cols);
    const t = clamp(Math.ceil((y - v) * rows / H - 1e-6), 0, rows);
    const r = clamp(Math.floor((x + w - u) * cols / W + 1e-6), 0, cols);
    const b = clamp(Math.floor((y + h - v) * rows / H + 1e-6), 0, rows);
    return [l, t, Math.max(r - l, 0), Math.max(b - t, 0)];
  }
  function coreRect([x, y, w, h], [a, b, W, H]) {
    return [a + x, b + H - y - h, w, h];
  }
  function inside([x,y,w,h], W, H, top, bottom) {
    return [clamp(x, 6, W - w - 6), clamp(y, top, H - bottom - h), w, h];
  }
  function pin(crop, W, H, width, center, top, bottom) {
    const [, , w, h] = crop, spaceH = Math.min(H * 0.62, H - top - bottom - 54);
    const outerW = clamp(width, 188, W - 12);
    const innerH = clamp((outerW - 4) * h / w, 36, spaceH);
    const outerH = innerH + 46;
    const dest = fit(w, h, [2, 2, outerW - 4, innerH]);
    const frame = inside([center[0]-outerW/2, center[1]-outerH/2, outerW, outerH], W, H, top, bottom);
    return { frame, dest };
  }
  // Anchor the picture, not the toolbar, to the rectangle the user drew.
  function floating(crop, W, H, width, center, top, bottom, tools) {
    const [, , w, h] = crop, bar = tools ? 44 : 0;
    const k = Math.min(Math.max(1, width) / w, (W - 16) / w, (H - top - bottom - bar - 4) / h);
    const iw = k*w, ih = k*h, fw = Math.max(tools ? 192 : 44, iw+4), fh = Math.max(44, ih+4);
    const frame = inside([center[0]-fw/2,center[1]-fh/2,fw,fh+bar],W,H,top,bottom);
    return {frame, dest:[(fw-iw)/2,(fh-ih)/2,iw,ih]};
  }
  return {clamp, fit, start, update, pixels, coreRect, inside, pin, floating};
})();

(function pinFrame() {
  if (typeof newClass !== "function" || typeof onPost !== "function") {
    log("PinFrame: 缺少驻留脚本接口，请检查 jinsb 2.6.0 的 Stay without jinsb。");
    return;
  }
  const M = PinFrameMath, app = cls("UIApplication").sharedApplication();
  const Color = cls("UIColor"), Font = cls("UIFont"), Image = cls("UIImage");
  const rgba = (r, g, b, a = 1) => Color.colorWithRed_green_blue_alpha_(r, g, b, a);
  const ink = rgba(.06, .09, .14), panel = rgba(.10, .14, .20, .98);
  const accent = rgba(.35, .93, .80), white = Color.whiteColor(), clear = Color.clearColor();
  const dim = rgba(0, 0, 0, .56), quiet = rgba(.72, .78, .84);
  const queue = cls("NSOperationQueue").alloc().init();
  queue.setMaxConcurrentOperationCount_(1);
  const visionQueue = cls("NSOperationQueue").alloc().init();
  visionQueue.setMaxConcurrentOperationCount_(1);
  const LIMIT = 3, PIXEL_BUDGET = 12500000;
  const slots = new Map();
  let active = true, stopped = false, W = 0, H = 0, top = 60, bottom = 38;
  let phase = "off", epoch = 0, nextId = 1, editing = null, reading = null;
  let edge = null, context = null, currentScene = null, lastShot = null;
  let pending=null, directOK=false, systemOK=false;
  const reported=new Set();
  const flags = () => ["shot","trigger","hide","clear","launcher","direct","backTap"].map(k => !!pref(k));
  let previous = flags();
  const supports = (obj, sel) => !!obj && !!obj.respondsToSelector_(sel);
  function usable(requireLockState=false) {
    if (!active || stopped || !app.isProtectedDataAvailable()) return false;
    const locks = cls("SBLockScreenManager");
    if (supports(locks, "sharedInstance")) {
      const lock = locks.sharedInstance();
      if (supports(lock, "isUILocked")) return !lock.isUILocked();
    }
    return !requireLockState;
  }
  function sceneNow() {
    let s;
    if (supports(app, "windowSceneManager")) {
      const manager = app.windowSceneManager();
      if (supports(manager, "activeDisplayWindowScene")) s = manager.activeDisplayWindowScene();
    }
    if (s) return s;
    return (app.connectedScenes().allObjects() || []).find(x =>
      x.isKindOfClass_(cls("UIWindowScene")) && Number(x.activationState()) === 0);
  }
  function upright(s) {
    const o = Number(supports(app, "activeInterfaceOrientation") ?
                     app.activeInterfaceOrientation() : s.interfaceOrientation());
    const b = s.screen().bounds();
    return (o === 0 || o === 1) && b[3] > b[2] && b[2] >= 320 && b[3] >= 520;
  }
  function guarded(label, fn) {
    try { return fn(); }
    catch (error) {
      stopped=true;
      try { clearAll(); } catch (_) {}
      const missing=/no method ([a-zA-Z0-9_:]+)/.exec(String(error));
      log("PinFrame: "+label+"失败"+(missing?"，缺少 "+missing[1]:"")+"。请关闭再开启插件。");
    }
  }
  function ready() {
    if (!usable()) return false;
    const s = sceneNow();
    if (!s || !upright(s)) return false;
    const b = s.screen().bounds();
    if (currentScene && (!s.isEqual_(currentScene) || W !== b[2] || H !== b[3])) clearAll();
    currentScene = s; W = b[2]; H = b[3];
    return true;
  }
  function object(id, kind) {
    const target = Target.alloc().initWithFrame_([0,0,1,1]);
    target.setTag_(id);
    return {id,kind,target,win:null,root:null,frame:null,move:null,scale:0,feedback:0,job:null};
  }
  function detach(o) {
    if (o.win) o.win.setHidden_(true);
    if (o.photo) o.photo.setImage_(null);
    if (o.textView) o.textView.setText_("");
    if (o.root) o.root.removeFromSuperview();
    o.root=o.move=o.photo=o.textView=o.buttons=o.touch=o.clip=null;
    o.feedback++; o.scale=0;
  }
  function resetEntry() {
    if (pending) pending.image=null;
    pending=null;
    epoch++; phase="off";
    if (reading) reading.cancel();
    reading=null;
    if (editing) { editing.source=null; editing=null; }
    detach(entry);
  }
  function cancelJob(c) {
    const job=c.job; c.job=null;
    if (!job) return;
    try { job.task.cancel(); job.req.cancel(); } catch (_) {}
  }
  function remove(c) {
    cancelJob(c);
    detach(c); c.win=null; c.source=null; c.text=null;
    slots.delete(c.id);
  }
  function clearAll() {
    if (entry.win) entry.win.setHidden_(true);
    for (const c of slots.values()) if (c.win) c.win.setHidden_(true);
    resetEntry();
    for (const c of [...slots.values()]) remove(c);
    entry.win=null; currentScene=null; context=null;
  }
  function later(seconds, fn) {
    const token=epoch;
    after(seconds, () => {
      if (!active || stopped || token!==epoch) return;
      guarded("导入", () => { if (!usable()) clearAll(); else fn(); });
    });
  }
  function setFrame(o, f) { o.frame=f; o.win.setFrame_(f); }
  function begin(o, kind, f, bg, radius) {
    detach(o); o.kind=kind;
    if (!o.win) {
      o.win=cls("UIWindow").alloc().initWithWindowScene_(currentScene);
      o.win.setHidden_(true); o.win.setBackgroundColor_(clear);
      o.win.setClipsToBounds_(true); o.win.setTag_(0x504640 + o.id);
    }
    if (o===entry) { phase=kind; o.win.setWindowLevel_(kind==="edit"?1110:1108); }
    else o.win.setWindowLevel_(1101);
    setFrame(o,f);
    o.root=add(o.win,"UIView",[0,0,f[2],f[3]],bg,radius);
  }
  function showEntry() {
    if (!usable()) { clearAll(); return; }
    entry.win.setHidden_(false);
  }
  function renderCards() {
    const hidden=!!pending || !!pref("hide") || phase==="edit" || !usable();
    for (const c of slots.values()) if (c.win) c.win.setHidden_(hidden);
  }
  function raise(c) {
    if (!c.id || !slots.has(c.id)) return;
    slots.delete(c.id); slots.set(c.id,c);
    let level=1101;
    for (const other of slots.values()) other.win.setWindowLevel_(level++);
  }
  function add(parent, kind, rect, color, radius = 0) {
    const v=cls(kind).alloc().initWithFrame_(rect);
    v.setBackgroundColor_(color);
    if (radius) { v.layer().setCornerRadius_(radius); v.setClipsToBounds_(true); }
    parent.addSubview_(v);
    return v;
  }
  function label(parent,rect,text,size,color) {
    const l=add(parent,"UILabel",rect,clear);
    l.setText_(text); l.setTextColor_(color); l.setTextAlignment_(1);
    l.setFont_(Font.systemFontOfSize_(size)); l.setAdjustsFontSizeToFitWidth_(true);
    l.setMinimumScaleFactor_(.72); return l;
  }
  function button(o,rect,caption,action,primary=false) {
    const b=add(o.root,"UIButton",rect,primary?accent:clear,primary?12:0);
    b.setTitle_forState_(caption,0); b.setTitleColor_forState_(primary?ink:white,0);
    b.titleLabel().setFont_(Font.boldSystemFontOfSize_(15));
    b.addTarget_action_forControlEvents_(o.target,"pf2_"+action+":",64);
    return b;
  }
  function gesture(o,v,type,action,count) {
    const g=cls("UI"+type+"GestureRecognizer").alloc().initWithTarget_action_(o.target,"pf2_"+action+":");
    if (type==="Pan") g.setMaximumNumberOfTouches_(1);
    if (type==="Tap") g.setNumberOfTapsRequired_(count||1);
    v.addGestureRecognizer_(g);
    return g;
  }
  function home() {
    resetEntry();
    if (!ready()) { clearAll(); return; }
    renderCards();
    if (!pref("launcher") || pref("hide")) return;
    const at=edge || [W-62,H*.64];
    begin(entry,"launcher",M.inside([...at,56,44],W,H,top,bottom),panel,15);
    const caption=slots.size===LIMIT?"已满":slots.size?"+ 贴图":"贴图";
    label(entry.root,[0,0,56,44],caption,15,accent);
    gesture(entry,entry.root,"Pan","move"); gesture(entry,entry.root,"Tap","open");
    showEntry();
  }
  function message(text, waiting=false) {
    resetEntry();
    if (!currentScene || !usable()) { clearAll(); return; }
    renderCards();
    const w=Math.min(W-24,280);
    begin(entry,waiting?"wait":"toast",[(W-w)/2,H-bottom-68,w,48],panel,14);
    label(entry.root,[8,0,w-16,48],text,15,white);
    gesture(entry,entry.root,"Tap","close"); showEntry();
    if (!waiting) later(2,home);
  }
  function inspectImage(image) {
    if (!image || !image.isKindOfClass_(Image)) return null;
    const [w,h]=image.size(), s=Number(image.scale()), cols=Math.round(w*s), rows=Math.round(h*s);
    if (!(s>0 && cols>0 && rows>0 && cols*rows<=16000000) || cols>12000 || rows>12000)
      return "请使用尺寸较小的截图";
    if (Number(image.imageOrientation())!==0 || (image.images()||[]).length>1)
      return "请用系统截屏生成静态正向图片";
    return {image,cols,rows,crop:null};
  }
  const matchesDisplay = src => Math.abs(src.cols*H/src.rows-W)<=1;

  // Pair one main-screen result with a recent, user-initiated screenshot action.
  // The optional system route includes Back Tap. We never initiate a capture,
  // change its result, suppress iOS processing, or accept an image on its own.
  function directEnabled() {
    return active && !stopped && !!pref("direct") && !pref("hide") &&
           (directOK || (systemOK && !!pref("backTap")));
  }
  function reportOnce(code,text) {
    if (reported.has(code)) return;
    reported.add(code);
    log("PinFrame "+code+"："+text);
  }
  function finishShot(t) {
    if (pending!==t) return;
    if (!directEnabled() || !usable(true) || !ready()) { clearAll(); return; }
    if (pending!==t) return;
    if (t.pass) { home(); return; }
    let src;
    try { src=inspectImage(t.image); } catch (_) {}
    if (!src || typeof src==="string" || !matchesDisplay(src) || Date.now()>t.until) {
      home();
      reportOnce(t.route+"2",t.route==="B" ? "收到系统截屏请求，未收到可用的主屏图片。"
                                          : "收到了组合键，未收到可用的主屏图片。系统截屏照常处理。");
      return;
    }
    edit(src,true);
    reportOnce(t.route+"3",t.route==="B" ? "系统截屏已进入原尺寸框选。" : "组合键已进入原尺寸框选。");
  }
  function startShot(route) {
    if (!directEnabled() || phase==="wait" || (editing && !editing.quick) ||
        !usable(true) || !ready()) return;
    // A new gesture while selecting dismisses the chooser and passes through.
    const pass=!!editing || !!pending || slots.size>=LIMIT;
    resetEntry();
    const ticket={until:Date.now()+1000,pass,image:null,route};
    pending=ticket;
    after(pass ? .32 : 1,()=>guarded("恢复",()=>finishShot(ticket)));
    renderCards();
  }
  function buttonAction(_self,orig) {
    try { if (directOK) startShot("P"); } catch (_) { reportOnce("P0","无法准备框选，保留系统截屏。"); }
    return orig();
  }
  function systemAction(_self,orig) {
    // A physical button request normally proceeds through these methods, too.
    // Do not replace a pending capture, a finished image, or a pass-through.
    try {
      if (!pending && systemOK && pref("backTap")) startShot("B");
    } catch (_) { reportOnce("B0","无法准备系统截屏框选，保留系统截屏。"); }
    return orig();
  }
  function received(result,source,screen) {
    const t=pending;
    if (!t || t.pass || t.image || !result || !directEnabled() || Date.now()>t.until) return;
    if (!usable(true) || !currentScene) return;
    if (screen && !screen.isEqual_(currentScene.screen())) return;
    let image=source;
    if (!image) return;
    if (!image.isKindOfClass_(Image)) {
      const Snapshot=cls("SSScreenSnapshot");
      if (!Snapshot || !image.isKindOfClass_(Snapshot) || !supports(image,"image")) return;
      if (!supports(image,"screen") || !image.screen().isEqual_(currentScene.screen())) return;
      image=image.image();
    }
    if (!image || !image.isKindOfClass_(Image)) return;
    t.image=image;
    // Return from the OS callback before touching any UI.
    after(.07,()=>guarded("框选",()=>finishShot(t)));
  }
  function observe(read) {
    return (_self,orig,...args)=>{
      const result=orig();
      if (pending && !pending.pass && !pending.image) {
        try { read(result,...args); } catch (_) {}
      }
      return result;
    };
  }
  const installed=new Set();
  function attach(name,selector,fn) {
    const key=name+" "+selector;
    if (installed.has(key)) return true;
    try {
      if (typeof hook!=="function" || !cls(name.replace(/^\+/,"")) || !hook(name,selector,fn)) return false;
      installed.add(key); return true;
    } catch (_) { return false; }
  }
  function configureDirect() {
    directOK=systemOK=false;
    reported.clear();
    if (!active || !pref("direct")) return;
    const buttons=attach("SBCombinationHardwareButtonActions","performTakeScreenshotAction",buttonAction)
      || attach("SBCombinationHardwareButton","screenshotGesture:",(_self,orig,g)=>{
        try { if (directOK && g && Number(g.state())===3) startShot("P"); } catch (_) {}
        return orig();
      });
    // Different iOS versions may enter the screenshot UI at different stages.
    // All installed routes share one ticket, including nested calls.
    const system=!!pref("backTap") && [
      attach("SpringBoard","takeScreenshot",systemAction),
      attach("SpringBoard","_takeScreenshotWithPresentationMode:",systemAction),
      attach("SSScreenCapturer","takeScreenshotWithOptionsCollection:presentationOptions:",systemAction)
    ].some(Boolean);
    const action=buttons || system;
    const main=action && attach("SSMainScreenSnapshotter","takeScreenshot",observe(r=>received(r,r)));
    const snapshot=action && attach("+SSScreenSnapshot","snapshotWithImage:fromScreen:",
      observe((r,image,screen)=>{ if (screen) received(r,image,screen); }));
    const description=action && attach("SSScreenCapturer","_environmentDescriptionFromImage:",
      observe((r,image)=>{
        const screens=cls("UIScreen").screens();
        if (screens && screens.length===1) received(r,image,screens[0]);
      }));
    const images=!!(main || snapshot || description);
    directOK=buttons && images;
    systemOK=system && images;
    log(directOK?"PinFrame P1：组合键入口已就绪，请在解锁竖屏下试截一张。":
      "PinFrame P0：缺少组合键或截图接口。");
    if (pref("backTap")) log(systemOK?"PinFrame B1：系统截屏入口已就绪，请用轻点背面测试。":
      "PinFrame B0：缺少系统截屏入口或截图接口。");
  }
  function request(shot=false) {
    if (pending || (shot && directEnabled())) return;
    if (!ready()) { clearAll(); return; }
    if (phase==="edit" || phase==="wait") return;
    if (slots.size>=LIMIT) { message("最多 3 张，请先关闭一张"); return; }
    message(shot?"正在接收截屏 · 轻点取消":"正在粘贴图片 · 轻点取消",true);
    if (phase!=="wait") return;
    if (shot) later(.28,()=>readImage(true)); else readImage(false);
  }
  function readImage(shot) {
    const pb=cls("UIPasteboard").generalPasteboard();
    if (!pb.hasImages()) { message(shot?"没有收到截屏，请检查自动化":"请先复制一张截图"); return; }
    const revision=pb.changeCount();
    if (shot && revision===lastShot) { message("未收到新的截屏"); return; }
    reading=cls("NSInvocationOperation").alloc().initWithTarget_selector_object_(pb,"image",null);
    queue.addOperation_(reading);
    let attempts=150;
    const poll=()=>{
      if (!reading.isFinished()) {
        if (--attempts) later(.16,poll); else message("未取到图片，请重试");
        return;
      }
      if (pb.changeCount()!==revision) { message("剪贴板已变化，请重试"); return; }
      let image=null;
      try { image=reading.result(); } catch (_) {}
      reading=null;
      const src=inspectImage(image);
      if (!src) { message("粘贴未获允许或没有图片"); return; }
      if (typeof src==="string") { message(src); return; }
      if (!ready() || phase!=="wait") { clearAll(); return; }
      if (shot) lastShot=revision;
      edit(src,shot && !!pref("quickShot") && matchesDisplay(src));
    };
    later(.12,poll);
  }
  function edit(source,quick=false) {
    resetEntry(); begin(entry,"edit",[0,0,W,H],ink,0);
    renderCards();
    const inset=entry.win.safeAreaInsets();
    top=Math.max(60,inset[0]+4); bottom=Math.max(38,inset[2]+4);
    const area=quick ? [0,0,W,H] : M.fit(source.cols,source.rows,[10,top+54,W-20,H-top-bottom-120]);
    const surface=entry.root;
    if (!quick) {
      button(entry,[6,top,68,44],"取消","close");
      label(surface,[76,top,W-152,44],"拖动框选  ·  "+(slots.size+1)+"/3",17,white);
      button(entry,[W-74,top,68,44],"整张","all");
    }
    entry.photo=add(surface,"UIImageView",area,clear);
    entry.photo.setImage_(source.image); entry.photo.setContentMode_(0);
    const shades=[1,2,3,4].map(()=>add(surface,"UIView",[0,0,0,0],dim));
    const rim=add(surface,"UIView",[0,0,0,0],clear);
    rim.layer().setBorderWidth_(1.5); rim.layer().setBorderColor_(accent.CGColor());
    const corners=[1,2,3,4].map(()=>add(surface,"UIView",[0,0,10,10],accent,5));
    const e={source,area,shades,rim,corners,quick,selection:null,drag:null};
    if (quick) {
      const width=Math.min(W-32,244);
      const tip=add(surface,"UIView",[(W-width)/2,top+4,width,38],panel,19);
      e.tip=tip;
      e.status=label(tip,[8,0,width-16,38],"拖动框选，松手贴图 · 轻点取消",14,accent);
      const edge=add(surface,"UIView",area,clear,12);
      edge.layer().setBorderColor_(accent.CGColor()); edge.layer().setBorderWidth_(2.5);
      const hit=add(surface,"UIView",area,clear);
      gesture(entry,hit,"Pan","select"); gesture(entry,hit,"Tap","close");
      later(2,()=>{ if (editing && editing.tip) editing.tip.setHidden_(true); });
    } else {
      const hit=add(surface,"UIView",[0,top+48,W,H-top-bottom-108],clear);
      gesture(entry,hit,"Pan","select");
      const y=H-bottom-50;
      e.status=label(surface,[10,y,W-208,46],"",14,quiet);
      e.ocr=button(entry,[W-194,y,70,46],"提字","read");
      e.commit=button(entry,[W-122,y,110,46],"贴到屏幕","pin",true);
    }
    editing=e;
    updateSelection(null); showEntry(); later(quick?25:90,home);
  }
  function updateSelection(box) {
    const e = editing;
    e.selection = box;
    const [u,v,W0,H0] = e.area, [x,y,w,h] = box || e.area;
    const valid = !!box && w >= Math.min(8,W0) && h >= Math.min(8,H0);
    const rects = [[u,v,W0,y-v], [u,y,x-u,h], [x+w,y,u+W0-x-w,h], [u,y+h,W0,v+H0-y-h]];
    const points = [[x,y],[x+w,y],[x,y+h],[x+w,y+h]];
    e.shades.forEach((shade,i) => {
      const [a,b,c,d] = rects[i];
      shade.setFrame_([a,b,Math.max(0,c),Math.max(0,d)]);
      e.corners[i].setCenter_(points[i]); e.corners[i].setHidden_(!box);
    });
    e.rim.setHidden_(!box);
    if (box) e.rim.setFrame_(box);
    const px = valid ? M.pixels(box, e.area, e.source.cols, e.source.rows) : null;
    e.source.crop = px && px[2] > 0 && px[3] > 0 ? px : null;
    if (e.quick) {
      if (box) e.tip.setHidden_(true);
      return;
    }
    e.ocr.setEnabled_(!!e.source.crop); e.ocr.setAlpha_(e.source.crop ? 1 : .35);
    e.commit.setEnabled_(!!e.source.crop); e.commit.setAlpha_(e.source.crop ? 1 : .35);
    e.status.setText_(e.source.crop ? px[2]+" × "+px[3]+" px" : "按住图片，拖到对角");
  }
  function select(g) {
    if (!editing) return;
    const e = editing, state = Number(g.state()), p = g.locationInView_(entry.root);
    if (state === 1) {
      const d = g.translationInView_(entry.root);
      e.before = e.selection;
      e.drag = M.start([p[0]-d[0],p[1]-d[1]], e.area, e.selection);
    }
    if (!e.drag) return;
    if (state === 4 || state === 5) { e.drag = null; updateSelection(e.before); return; }
    updateSelection(M.update(e.drag,p,e.area));
    if (state === 3) {
      e.drag = null;
      if (!e.source.crop) updateSelection(e.before);
      else if (e.quick) commit(false);
    }
  }
  // Keep only a raster of the selected pixels when Core Image is available.
  // If rendering fails, retain a clipped view and disable both export paths.
  function raster(source) {
    const {image,cols,rows,crop}=source, [, , w,h]=crop;
    if (w*h>6000000) return null;
    try {
      const CI=cls("CIImage"), Context=cls("CIContext"), cg=image.CGImage();
      if (!cg || !CI || !Context) return null;
      const src=CI.imageWithCGImage_(cg), extent=src.extent(), space=src.colorSpace();
      if (!space || extent[2]!==cols || extent[3]!==rows) return null;
      const region=src.imageByCroppingToRect_(M.coreRect(crop,extent));
      if (!context) context=Context.contextWithOptions_(null);
      const data=context.JPEGRepresentationOfImage_colorSpace_options_(region,space,{});
      const out=data && Image.imageWithData_(data);
      if (!out) return null;
      const [ow,oh]=out.size(), scale=out.scale();
      if (Math.round(ow*scale)!==w || Math.round(oh*scale)!==h) return null;
      return {image:out,cols:w,rows:h,crop:[0,0,w,h],exportable:true};
    } catch (_) { return null; }
  }
  function commit(ocr) {
    if (!editing || !editing.source.crop || slots.size>=LIMIT) return;
    function tooLarge(title) {
      if (editing.quick) {
        updateSelection(null);
        editing.tip.setHidden_(false);
      }
      editing.status.setText_(title);
    }
    const src=editing.source;
    const used=[...slots.values()].reduce((n,c)=>n+c.source.cols*c.source.rows,0);
    const area=src.crop[2]*src.crop[3];
    if (area>6000000 || used+area>PIXEL_BUDGET) {
      tooLarge("选区太大，请缩小"); return;
    }
    const cropped=raster(src);
    if (!cropped && used+src.cols*src.rows>PIXEL_BUDGET) {
      tooLarge("内存不足，请关闭旧图"); return;
    }
    const c=object(nextId++,"card");
    c.source=cropped || src; c.saved=null;
    c.quick=editing.quick;
    if (c.quick) {
      const [x,y,w,h]=editing.selection;
      c.anchor=[x+w/2,y+h/2]; c.width=w; c.tools=false;
    }
    const usedSeats=[...slots.values()].map(p=>p.seat);
    c.seat=[0,1,2].find(x=>!usedSeats.includes(x));
    slots.set(c.id,c);
    resetEntry(); showCard(c); home();
    if (!cropped) message("当前仅可查看，无法导出或提字");
    else if (ocr && slots.has(c.id)) recognize(c);
  }
  function layoutCard(c,{frame:f,dest}) {
    const [,,w,h]=f, [x,y,cw]=c.source.crop;
    setFrame(c,f); c.root.setFrame_([0,0,w,h]); c.clip.setFrame_(dest);
    const k=dest[2]/cw;
    c.photo.setFrame_([-x*k,-y*k,c.source.cols*k,c.source.rows*k]);
    const bare=c.quick && !c.tools;
    if (c.quick) {
      c.width=dest[2];
      c.root.setBackgroundColor_(bare?clear:panel);
    }
    c.touch.setFrame_([0,0,w,bare?h:h-44]);
    c.buttons.forEach((b,i)=>{
      b.setHidden_(bare);
      b.setFrame_([i*w/4,h-44,w/4,44]);
    });
  }
  function pictureCenter(c) {
    const [x,y,w,h]=c.frame;
    return [x+w/2,y+(h-(c.tools?44:0))/2];
  }
  function toggleTools(c) {
    if (c.kind!=="card" || !c.quick) return;
    const center=pictureCenter(c);
    c.tools=!c.tools;
    layoutCard(c,M.floating(c.source.crop,W,H,c.width,center,top,bottom,c.tools));
    raise(c);
  }
  function showCard(c) {
    const f=c.saved, i=c.seat;
    const center=f?[f[0]+f[2]/2,f[1]+f[3]/2]:[W*[.42,.57,.43][i],H*[.29,.54,.76][i]];
    const width=f?f[2]:W*(Number(pref("width"))||60)/100;
    const layout=c.quick ? M.floating(c.source.crop,W,H,c.width,c.anchor,top,bottom,c.tools)
                         : M.pin(c.source.crop,W,H,width,center,top,bottom);
    begin(c,"card",layout.frame,panel,c.quick?5:14);
    c.clip=add(c.root,"UIView",layout.dest,clear); c.clip.setClipsToBounds_(true);
    c.photo=add(c.clip,"UIImageView",[0,0,1,1],clear);
    c.photo.setContentMode_(0); c.photo.setImage_(c.source.image);
    c.photo.setIsAccessibilityElement_(false);
    c.touch=add(c.root,"UIView",[0,0,1,1],clear);
    gesture(c,c.touch,"Pan","move"); gesture(c,c.touch,"Pinch","scale");
    const twice=gesture(c,c.touch,"Tap","fold",2);
    if (c.quick) {
      c.clip.layer().setCornerRadius_(4);
      c.clip.layer().setBorderWidth_(1); c.clip.layer().setBorderColor_(accent.CGColor());
      gesture(c,c.touch,"Tap","tools").requireGestureRecognizerToFail_(twice);
    }
    c.buttons=[["复制","copy"],["提字","read"],["收起","fold"],["关闭","close"]]
      .map(([caption,action])=>button(c,[0,0,1,1],caption,action));
    c.buttons[1].setTitleColor_forState_(accent,0);
    layoutCard(c,layout); raise(c); renderCards();
  }
  function fold(c) {
    if (c.kind!=="card") return;
    if (c.quick) c.anchor=pictureCenter(c);
    cancelJob(c); c.saved=c.frame.slice();
    const x=c.frame[0]+c.frame[2]/2>=W/2?W-64:6;
    const spot=M.inside([x,top+(c.seat+1)*55,58,44],W,H,top,bottom);
    begin(c,"mini",spot,panel,15);
    label(c.root,[0,0,58,44],"图 "+(c.seat+1),15,accent);
    gesture(c,c.root,"Tap","restore"); gesture(c,c.root,"Pan","move");
    raise(c); renderCards();
  }
  function move(o,g) {
    if (!o.frame || !["card","launcher","mini","text"].includes(o.kind)) return;
    const state=Number(g.state());
    if (state===1) { if (o!==entry) raise(o); o.move=o.frame.slice(); }
    if (!o.move) return;
    if (state===4 || state===5) { setFrame(o,o.move); o.move=null; return; }
    const [dx,dy]=g.translationInView_(null), [x,y,w,h]=o.move;
    setFrame(o,M.inside([x+dx,y+dy,w,h],W,H,top,bottom));
    if (state===3) {
      if (o===entry) edge=o.frame.slice(0,2);
      o.move=null;
    }
  }
  function resize(c,g) {
    if (c.kind!=="card") return;
    const state=Number(g.state());
    if (state===1) { c.scale=c.quick?c.width:c.frame[2]; raise(c); }
    if (!c.scale) return;
    const f=c.frame,center=[f[0]+f[2]/2,f[1]+f[3]/2];
    const factor=state>=4?1:Number(g.scale());
    if (Number.isFinite(factor) && factor>0) {
      if (c.quick) {
        const w=Math.max(Math.min(40,c.scale),c.scale*factor);
        layoutCard(c,M.floating(c.source.crop,W,H,w,pictureCenter(c),top,bottom,c.tools));
      } else layoutCard(c,M.pin(c.source.crop,W,H,c.scale*factor,center,top,bottom));
    }
    if (state>=3) c.scale=0;
  }
  function hint(c,index,title) {
    const id=++c.feedback, b=c.buttons[index];
    b.setTitle_forState_(title,0);
    after(1.6,()=>{
      if (!active || stopped || !slots.has(c.id) || id!==c.feedback || !c.buttons) return;
      guarded("按钮",()=>b.setTitle_forState_(c.kind==="text"?"复制文字":"复制",0));
    });
  }
  function copy(c) {
    if (!usable()) { clearAll(); return; }
    if (!c.source.exportable) { message("当前为预览，未复制任何图片"); return; }
    const textMode=c.kind==="text";
    if (!textMode && c.kind!=="card") return;
    try {
      const pb=cls("UIPasteboard").generalPasteboard();
      if (textMode) { if (!c.text) return; pb.setString_(c.text); }
      else pb.setImage_(c.source.image);
      lastShot=pb.changeCount();
      hint(c,0,"已复制");
    } catch (_) { hint(c,0,"未复制"); }
  }
  function displayText(c,text) {
    if (c.quick) c.anchor=pictureCenter(c);
    c.saved=c.frame.slice(); c.text=text;
    const w=Math.min(352,W-24), h=Math.min(338,H-top-bottom-12);
    const r=M.inside([c.frame[0]+c.frame[2]/2-w/2,c.frame[1],w,h],W,H,top,bottom);
    begin(c,"text",r,panel,16);
    const grip=add(c.root,"UIView",[0,0,w,43],clear);
    label(grip,[12,0,w-24,43],"图 "+(c.seat+1)+"  ·  识别结果",15,white);
    gesture(c,grip,"Pan","move");
    const view=add(c.root,"UITextView",[10,43,w-20,h-100],ink,9);
    view.setEditable_(false); view.setSelectable_(false); view.setScrollEnabled_(true);
    view.setFont_(Font.systemFontOfSize_(16)); view.setTextColor_(white);
    view.setText_(text); c.textView=view;
    c.buttons=[
      button(c,[10,h-52,w*.43,43],"复制文字","copy",true),
      button(c,[w*.46,h-52,w*.28,43],"返回","back"),
      button(c,[w*.74,h-52,w*.25,43],"关闭","close")
    ];
    raise(c); renderCards();
  }
  // Vision's performRequests:error: is synchronous and takes two arguments.
  // Construct a Foundation invocation before enqueuing it. Keep the array alive
  // with an ordinary one-argument invocation. Only the Vision call is enqueued.
  // Use zero-filled, Foundation-owned, pointer-sized storage on 64-bit iOS.
  function visionTask(handler,request) {
    const Op=cls("NSInvocationOperation"), sel="performRequests:error:";
    const sig=handler.methodSignatureForSelector_(sel);
    if (!sig || sig.numberOfArguments()!==4) throw Error("Vision signature");
    const inv=cls("NSInvocation").invocationWithMethodSignature_(sig);
    inv.setTarget_(handler); inv.setSelector_(sel);
    const carrier=Op.alloc().initWithTarget_selector_object_(cls("NSArray"),"arrayWithArray:",[request]);
    const arg=cls("NSMutableData").dataWithLength_(8);
    const bytes=arg.mutableBytes();
    if (!carrier || !bytes) throw Error("Invocation buffer");
    inv.setArgument_atIndex_(bytes,3); // nil NSError **
    const args=carrier.invocation();
    args.retainArguments();
    args.getArgument_atIndex_(bytes,2);
    inv.setArgument_atIndex_(bytes,2);
    inv.retainArguments();
    return Op.alloc().initWithInvocation_(inv);
  }
  function makeVisionRequest(c) {
    if (!cls("VNRecognizeTextRequest")) {
      const framework=cls("NSBundle").bundleWithPath_("/System/Library/Frameworks/Vision.framework");
      if (framework) framework.load();
    }
    const Request=cls("VNRecognizeTextRequest"),Handler=cls("VNImageRequestHandler");
    if (!Request || !Handler) throw Error("Vision unavailable");
    const req=Request.alloc().init();
    req.setRecognitionLevel_(0);
    const language=pref("language");
    const preferred=language==="英文"?["en-US"]:language==="繁中 + 英文"?["zh-Hant","en-US"]:["zh-Hans","en-US"];
    req.setRecognitionLanguages_(preferred);
    req.setUsesLanguageCorrection_(true);
    const {image,cols,rows}=c.source;
    let scan=image;
    const k=Math.min(1,2400/Math.max(cols,rows));
    if (k<1 && supports(image,"imageByPreparingThumbnailOfSize:")) {
      scan=image.imageByPreparingThumbnailOfSize_([Math.max(1,Math.round(cols*k)),Math.max(1,Math.round(rows*k))]) || image;
    }
    const cg=scan.CGImage();
    if (!cg) throw Error("Vision requires a bitmap");
    const handler=Handler.alloc().initWithCGImage_options_(cg,{});
    if (!handler) throw Error("Vision handler");
    const task=visionTask(handler,req);
    if (!task) throw Error("Vision operation");
    return {task,req,scan};
  }
  function recognize(c) {
    if (c.kind!=="card") return;
    if (!c.source.exportable) { message("未能裁出独立图片，已跳过识别"); return; }
    if (c.job) { cancelJob(c); c.buttons[1].setTitle_forState_("提字",0); return; }
    raise(c);
    function error(text) {
      cancelJob(c);
      if (c.kind==="card" && c.buttons) c.buttons[1].setTitle_forState_("提字",0);
      if (phase==="launcher" || phase==="off" || phase==="toast") message(text);
      log("PinFrame: "+text);
    }
    try {
      c.job=makeVisionRequest(c);
      const job=c.job;
      visionQueue.addOperation_(job.task); c.buttons[1].setTitle_forState_("取消",0);
      let tries=160;
      function poll() {
        if (!active || stopped || !slots.has(c.id) || c.job!==job) return;
        if (!usable()) { clearAll(); return; }
        try {
          if (!job.task.isFinished()) {
            if (--tries>0) after(.15,poll); else error("识别超时，可缩小选区再试");
            return;
          }
          const results=job.req.results();
          if (!results) { error("识别未完成，可换语言重试"); return; }
          const lines=[];
          for (const obs of results) {
            const first=(obs.topCandidates_(1)||[])[0];
            const line=first?String(first.string()||"").trim():"";
            if (line) lines.push(line);
          }
          if (!lines.length) { error("没有识别到文字"); return; }
          c.job=null; displayText(c,lines.join("\n"));
        } catch (_) { error("无法读取识别结果"); }
      }
      after(.15,poll);
    } catch (_) { error("设备上的 Vision 暂不可用"); }
  }

  // These gestures belong to PinFrame views only.
  const actions={
    open: o=>{ if (o===entry && phase==="launcher") request(false); },
    close: o=>{ if (o!==entry) remove(o); home(); },
    all: ()=>{ if (editing) updateSelection(editing.area.slice()); },
    select: (_,g)=>select(g),
    pin: ()=>commit(false),
    read: o=>{ if (o===entry) commit(true); else recognize(o); },
    move: (o,g)=>move(o,g),
    scale: (o,g)=>resize(o,g),
    copy: o=>copy(o),
    tools: o=>toggleTools(o),
    fold: o=>fold(o),
    restore: o=>{ if (o.kind==="mini") showCard(o); },
    back: o=>{ if (o.kind==="text") { o.text=null; showCard(o); } }
  };
  const methods={};
  for (const key of Object.keys(actions)) {
    methods["pf2_"+key+":"]=["v24@0:8@16",(self,_orig,sender)=>{
      if (!active || stopped) return;
      guarded(key,()=>{
        if (!usable()) { clearAll(); return; }
        const id=Number(self.tag()), o=id===0?entry:slots.get(id);
        if (!o || !o.root || (id && (phase==="edit" || pref("hide")))) return;
        actions[key](o,sender);
      });
    }];
  }
  const Target=newClass("PFLocalPinFrameTargetV03","UIView",methods);
  const entry=object(0,"off");
  onPrefs(()=>guarded("设置",()=>{
    const a=previous,b=flags(); previous=b;
    if (!active || stopped) return;
    if (a[5]!==b[5] || a[6]!==b[6]) {
      configureDirect();
      home();
      if (!pref("hide")) {
        if (b[5] && b[6] && !systemOK) message("暂未找到轻点背面截屏入口");
        else if (b[5] && !directOK && !systemOK) message("当前系统不支持组合键框选");
        else if (a[6]!==b[6] && b[6] && !b[5]) message("请同时开启「组合键直接框选」");
      }
      return;
    }
    if (a[3]!==b[3]) { clearAll(); home(); return; }
    if (a[0]!==b[0] || a[1]!==b[1]) { request(a[0]!==b[0]); return; }
    if (a[2]!==b[2] && b[2]) { resetEntry(); renderCards(); return; }
    if (phase==="launcher" || phase==="off") home();
  }));
  onSwitch(on=>guarded("开关",()=>{
    active=!!on; stopped=false; previous=flags(); clearAll();
    if (active) { configureDirect(); home(); }
  }));
  onPost("com.apple.springboard.lockstate",()=>guarded("锁屏",clearAll));
  every(1,()=>{
    if (!active || stopped) return;
    guarded("屏幕",()=>{
      if (pending) {
        if (!usable(true) || !ready()) clearAll();
        return;
      }
      if (phase==="off" && !slots.size) {
        if (pref("launcher") && !pref("hide") && usable()) home();
        return;
      }
      if (!usable()) { clearAll(); return; }
      const scene=sceneNow();
      if (!scene || !currentScene || !scene.isEqual_(currentScene) || !upright(scene)) { clearAll(); return; }
      const b=scene.screen().bounds();
      if (b[2]!==W || b[3]!==H) clearAll();
    });
  });
  guarded("启动",()=>{ configureDirect(); home(); });
  if (!stopped) log("PinFrame 0.3.1 已加载。竖屏使用，最多 3 张。");
})();
