// PinFrame 0.6.3 | explicit paste or the result of a user screenshot.
// SPDX-License-Identifier: MIT
/*
MIT License

Copyright (c) 2027 silentcloud

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
// Only a validated crop can leave the editor. Saving uses the iOS activity sheet.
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
      // Keep the center grabbable even on narrow strips. An edge only moves on
      // its own axis, and touching near a handle must not make the edge jump.
      const edge = (v,len) => v <= Math.min(16,len/4) ? -1 : v >= len-Math.min(16,len/4) ? 1 : 0;
      const a=p[0]-x,b=p[1]-y;
      if (a>=-20 && b>=-20 && a<=w+20 && b<=h+20) {
        const dx=edge(a,w),dy=edge(b,h);
        if (dx || dy) return {resize:selection.slice(),dx,dy,from:p};
        if (w<area[2]-1 || h<area[3]-1) return {move:selection.slice(),from:p};
      }
    }
    return { anchor: p };
  }
  function update(drag, point, area) {
    const [x, y] = bound(point, area);
    if (drag.resize) {
      const [a,b,w,h]=drag.resize, [u,v,W,H]=area;
      const mx=point[0]-drag.from[0], my=point[1]-drag.from[1];
      const left=drag.dx<0?clamp(a+mx,u,a+w-Math.min(8,w)):a;
      const right=drag.dx>0?clamp(a+w+mx,a+Math.min(8,w),u+W):a+w;
      const upper=drag.dy<0?clamp(b+my,v,b+h-Math.min(8,h)):b;
      const lower=drag.dy>0?clamp(b+h+my,b+Math.min(8,h),v+H):b+h;
      return [left,upper,right-left,lower-upper];
    }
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
  function drawingRect([x,y,w,h],cols,rows) {
    if (![x,y,w,h,cols,rows].every(Number.isSafeInteger) || x<0 || y<0 ||
        w<1 || h<1 || w*h>6000000 || x+w>cols || y+h>rows) return null;
    return [0-x,0-y,cols,rows];
  }
  function margin(W,H) { return W>H?62:6; }
  function inside([x,y,w,h], W, H, top, bottom) {
    const side=margin(W,H);
    return [clamp(x, side, W - w - side), clamp(y, top, H - bottom - h), w, h];
  }
  // Some window scenes stay upright while an app turns. Lay out in the
  // user's coordinates, and rotate only our own views into that scene.
  function physical([x,y,w,h],W,H,turn) {
    if (turn===1) return [H-y-h,x,h,w];
    if (turn===-1) return [y,W-x-w,h,w];
    return [x,y,w,h];
  }
  function delta([x,y],turn) {
    return turn?[turn*y,-turn*x]:[x,y];
  }
  function toolbar([x,y,w,h],W,H,top,bottom) {
    const width=Math.min(W-4,344,Math.max(316,W-20)),height=52,low=H-bottom-height,gap=13;
    const below=y+h+gap, above=y-height-gap;
    // For tall selections leave both horizontal handles unobstructed. A tap
    // inside the crop can also hide this bar to see the covered pixels.
    const pos=below<=low ? below : above>=top ? above : Math.min(low,y+h-height-26);
    const side=Math.min((W-width)/2,Math.max(10,margin(W,H)));
    return [clamp(x+w/2-width/2,side,W-side-width),clamp(pos,top,low),width,height];
  }
  function pin(crop, W, H, width, center, top, bottom) {
    const [, , w, h] = crop, spaceH = Math.min(H * 0.62, H - top - bottom - 54);
    const innerW = clamp(width,188,W-2*margin(W,H))-4, outerW=Math.max(308,innerW+4);
    const innerH = clamp(innerW * h / w, 36, spaceH);
    const outerH = innerH + 46;
    const dest = fit(w, h, [(outerW-innerW)/2, 2, innerW, innerH]);
    const frame = inside([center[0]-outerW/2, center[1]-outerH/2, outerW, outerH], W, H, top, bottom);
    return { frame, dest };
  }
  // Anchor the picture, not the toolbar, to the rectangle the user drew.
  function floating(crop, W, H, width, center, top, bottom, tools) {
    const [, , w, h] = crop, bar = tools ? 44 : 0;
    const k = Math.min(Math.max(1, width) / w, (W-2*margin(W,H)-4) / w, (H - top - bottom - bar - 4) / h);
    const iw = k*w, ih = k*h, fw = Math.max(tools ? 308 : 44, iw+4), fh = Math.max(44, ih+4);
    const frame = inside([center[0]-fw/2,center[1]-fh/2,fw,fh+bar],W,H,top,bottom);
    return {frame, dest:[(fw-iw)/2,(fh-ih)/2,iw,ih]};
  }
  return {clamp,fit,start,update,pixels,coreRect,drawingRect,inside,pin,floating,toolbar,physical,delta,margin};
})();

(function pinFrame() {
  if (typeof newClass !== "function" || typeof onPost !== "function") {
    log("PinFrame · Enable Stay without jinsb in jinsb 2.6.0 to use PinFrame.");
    return;
  }
  const M = PinFrameMath, app = cls("UIApplication").sharedApplication();
  const Color = cls("UIColor"), Font = cls("UIFont"), Image = cls("UIImage");
  const rgba = (r, g, b, a = 1) => Color.colorWithRed_green_blue_alpha_(r, g, b, a);
  const ink = rgba(.06, .09, .14), panel = rgba(.10, .14, .20, .98);
  const accent = rgba(.35, .93, .80), white = Color.whiteColor(), clear = Color.clearColor();
  const dim = rgba(0, 0, 0, .56), quiet = rgba(.72, .78, .84);
  let queue=null, visionQueue=null;
  function serialQueue() {
    const q=cls("NSOperationQueue").alloc().init();
    q.setMaxConcurrentOperationCount_(1);
    return q;
  }
  const LIMIT = 3, PIXEL_BUDGET = 12500000;
  const slots = new Map();
  let active = true, stopped = false, W = 0, H = 0, top = 60, bottom = 38;
  let turn=0, orientation=1;
  let phase = "off", epoch = 0, nextId = 1, editing = null, reading = null, nativePanel = null;
  let edge = null, context = null, currentScene = null, lastShot = null;
  let pending=null, directOK=false, systemOK=false;
  let captureDepth=0, finishingShot=false;
  let shownHint=false;
  const reported=new Set();
  // jinsb persists the displayed choice string. Versions through 0.6.0 used
  // Chinese titles. Read those values without changing any saved preferences.
  const legacyChoices=new Map([
    ["\u7b80\u4e2d + \u82f1\u6587", "Simplified Chinese + English"],
    ["\u7e41\u4e2d + \u82f1\u6587", "Traditional Chinese + English"],
    ["\u82f1\u6587", "English"],
    ["\u4e2d\u82f1\u4e92\u8bd1", "Chinese ↔ English"],
    ["\u7b80\u4f53\u4e2d\u6587", "Simplified Chinese"],
    ["\u7e41\u4f53\u4e2d\u6587", "Traditional Chinese"],
    ["\u65e5\u8bed", "Japanese"],
    ["\u97e9\u8bed", "Korean"],
    ["\u8ddf\u968f\u7cfb\u7edf", "System Default"]
  ]);
  const choiceName=value=>legacyChoices.get(value) || value;
  // Shortcut commands are edge-triggered. Loading saved values must do nothing.
  const flags = () => ({
    shot:!!pref("shot"), trigger:!!pref("trigger"), clear:!!pref("clear"),
    hide:!!pref("hide"), direct:!!pref("direct"), backTap:!!pref("backTap"),
    landscape:!!pref("landscape"), launcher:!!pref("launcher")
  });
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
    if (s) {
      // The active display manager can briefly retain a scene during teardown.
      // Only foreground scenes (active or transitioning) can host our UI.
      if (!supports(s,"activationState")) return s;
      const state=Number(s.activationState());
      return state===0 || state===1 ? s : null;
    }
    return (app.connectedScenes().allObjects() || []).find(x =>
      x.isKindOfClass_(cls("UIWindowScene")) && Number(x.activationState()) === 0);
  }
  function geometry(s) {
    const o=Number(supports(app,"activeInterfaceOrientation") ?
                   app.activeInterfaceOrientation() : s.interfaceOrientation());
    const tracking=!!pref("landscape"), wide=o===3 || o===4;
    if (wide?!tracking:o!==0 && o!==1) return null;
    const space=tracking && supports(s,"coordinateSpace")?s.coordinateSpace():s.screen();
    const [,,w,h]=space.bounds();
    if (!(Math.min(w,h)>=320 && Math.max(w,h)>=520)) return null;
    if (!wide && h<=w) return null;
    const r=wide && w<h?(o===3?-1:1):0;
    return {w:r?h:w,h:r?w:h,r,o:wide?o:1};
  }
  function changed(g,previousDisplay) {
    if (previousDisplay) return previousDisplay.w!==g.w || previousDisplay.h!==g.h ||
      previousDisplay.r!==g.r || previousDisplay.o!==g.o;
    return W!==g.w || H!==g.h || turn!==g.r || orientation!==g.o;
  }
  function adopt(s,g) {
    currentScene=s; W=g.w; H=g.h; turn=g.r; orientation=g.o;
    top=W>H?10:60; bottom=W>H?26:38;
  }
  function rotate(s,g) {
    // Discard in-flight UI and stale results. Only finished pins follow the
    // user into a new orientation, each with its own relative position.
    resetEntry();
    const rel=([x,y])=>[x/W*g.w,y/H*g.h];
    if (edge) edge=rel(edge);
    const cards=[...slots.values()].map(c=>{
      stopScan(c);
      const folded=c.kind==="mini";
      const [x,y,w,h]=c.kind==="card"?c.frame:c.saved;
      const center=rel([x+w/2,y+(h-(c.tools?44:0))/2]);
      c.text=null;
      c.anchor=center; c.tools=false; c.bare=null;
      c.saved=[center[0]-w/2,center[1]-h/2,w,h];
      return [c,folded];
    });
    adopt(s,g);
    for (const [c,folded] of cards) {
      showCard(c);
      if (folded) fold(c);
    }
  }
  // The resident host returns a cancellation function from every(). The
  // default screenshot-only configuration needs no timer until a UI opens.
  let monitoring=false, stopDisplay=null;
  function syncDisplay() {
    const needed=active && !stopped && (phase!=="off" || slots.size>0 ||
      !!pending || !!nativePanel || (previous.launcher && !previous.hide));
    if (needed && !monitoring) {
      stopDisplay=every(1,checkDisplay);
      monitoring=true;
    } else if (!needed && monitoring && typeof stopDisplay==="function") {
      stopDisplay(); stopDisplay=null; monitoring=false;
    }
  }
  function guarded(label, fn) {
    try { return fn(); }
    catch (error) {
      stopped=true;
      try { clearAll(); } catch (_) {}
      const missing=/no method ([a-zA-Z0-9_:]+)/.exec(String(error));
      log("PinFrame · "+label+" failed"+(missing?" (missing "+missing[1]+")":"")+". Turn PinFrame off and back on.");
    } finally { syncDisplay(); }
  }
  function ready() {
    if (!usable()) return false;
    const s=sceneNow(),g=s && geometry(s);
    if (!g) return false;
    if (currentScene && !s.isEqual_(currentScene)) clearAll();
    if (currentScene && changed(g)) {
      if (pref("landscape")) { rotate(s,g); return true; }
      clearAll();
    }
    if (!currentScene) adopt(s,g);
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
    o.root=o.move=o.photo=o.textView=o.buttons=o.touch=o.clip=o.translationHint=null;
    o.feedback++; o.scale=0;
  }
  function resetEntry() {
    dismissPanel();
    cancelJob(entry);
    discardShot();
    epoch++; phase="off";
    if (reading) reading.cancel();
    reading=null;
    if (editing) {
      if (editing.zoom) editing.zoom.setImage_(null);
      editing.source=editing.text=null; editing=null;
      context=null; // Drop the fallback renderer and its caches with the editor.
    }
    entry.menuFor=null;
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
      guarded("Import", () => { if (!usable()) clearAll(); else fn(); });
    });
  }
  function setFrame(o,f) { o.frame=f; o.win.setFrame_(M.physical(f,W,H,turn)); }
  function layoutRoot(o,w,h) {
    if (!turn) { o.root.setFrame_([0,0,w,h]); return; }
    o.root.setBounds_([0,0,w,h]);
    o.root.setCenter_([h/2,w/2]);
    o.root.setTransform_([0,turn,-turn,0,0,0]);
  }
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
    if (turn) layoutRoot(o,f[2],f[3]);
  }
  function showEntry() {
    if (!usable()) { clearAll(); return; }
    entry.win.setHidden_(false);
  }
  function renderCards() {
    const hidden=!!pending || !!pref("hide") || phase==="edit" || phase==="menu" || !usable();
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
  function button(o,rect,caption,action,primary=false,parent=o.root) {
    const b=add(parent,"UIButton",rect,primary?accent:clear,primary?12:0);
    b.setTitle_forState_(caption,0); b.setTitleColor_forState_(primary?ink:white,0);
    const title=b.titleLabel();
    title.setFont_(Font.boldSystemFontOfSize_(15));
    title.setAdjustsFontSizeToFitWidth_(true);
    title.setMinimumScaleFactor_(.72);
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
    const caption=slots.size===LIMIT?"Full":slots.size?"+ Pin":"Pin";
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
  function inspectImage(image,display=null) {
    if (!image || !image.isKindOfClass_(Image)) return null;
    let direction=Number(image.imageOrientation());
    const s=Number(image.scale());
    const wide=display && display.w>display.h && !!pref("landscape");
    if (wide && direction===0 && display.r && image.size()[0]<image.size()[1]) {
      // A portrait backing store can carry a sideways screenshot. Use the
      // same orientation for the UIImage preview and Core Image rendering.
      const cg=image.CGImage();
      if (!cg || !supports(Image,"imageWithCGImage:scale:orientation:")) return null;
      direction=display.r===1?2:3;
      image=Image.imageWithCGImage_scale_orientation_(cg,s,direction);
      if (!image) return null;
    }
    const [w,h]=image.size(), cols=Math.round(w*s), rows=Math.round(h*s);
    if (!(s>0 && cols>0 && rows>0 && cols*rows<=16000000) || cols>12000 || rows>12000)
      return "Try a smaller screenshot.";
    if ((direction!==0 && !(wide && (direction===2 || direction===3))) || (image.images()||[]).length>1)
      return "Use an upright, still screenshot.";
    return {image,cols,rows,crop:null,exif:direction===2?8:direction===3?6:0};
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
    log("PinFrame "+code+" · "+text);
  }
  // A screenshot can enter several methods synchronously. Only hide existing
  // overlays here. Reading a snapshot, rotating or tearing down windows and
  // constructing the editor must wait for the outermost call to unwind.
  function discardShot() {
    if (!pending) return;
    pending.sample=pending.scene=null;
    pending=null;
  }
  function startShot(route) {
    if (finishingShot || nativePanel || !directEnabled() || phase==="wait" || phase==="menu" ||
        (editing && !editing.quick) || (pending && (route==="B" || captureDepth>1)) || !usable(true)) return;
    const scene=sceneNow(), display=scene && geometry(scene);
    if (!display) return;
    const pass=!!editing || !!pending || slots.size>=LIMIT;
    discardShot();
    epoch++; // An old toast or editor hint must not invalidate this request.
    pending={route,scene,display,pass,until:Date.now()+1000,sample:null,scheduled:null};
    if (entry.win && phase!=="off") entry.win.setHidden_(true);
    for (const pin of slots.values()) if (pin.win) pin.win.setHidden_(true);
  }
  function buttonAction(_self,orig) {
    try { if (directOK) startShot("P"); } catch (_) { reportOnce("P0","Selection unavailable. iOS will handle the screenshot."); }
    return orig();
  }
  function systemAction(_self,orig) {
    try {
      if (!pending && systemOK && pref("backTap")) startShot("B");
    } catch (_) { reportOnce("B0","Could not start selection for a system screenshot. iOS will handle it."); }
    return orig();
  }
  function observe(kind) {
    return (_self,orig,image,screen)=>{
      // Bind the result to the request that existed BEFORE calling iOS. A
      // nested call may have cancelled it or created an unrelated request.
      const t=pending;
      const result=orig();
      if (!t || t!==pending || t.pass || t.sample || finishingShot || !result || Date.now()>t.until)
        return result;
      const source=kind==="main"?result:image;
      if (!source || (kind==="snapshot" && !screen)) return result;
      // A lock notification can lag behind a screenshot. Reject a result
      // arriving while locked even if the user unlocks before the timer fires.
      try {
        if (!directEnabled() || !usable(true)) t.pass=true;
        else if (t===pending && !t.sample) t.sample={kind,source,screen};
      } catch (_) { t.pass=true; }
      return result;
    };
  }
  function matchingImage(t) {
    const {kind,source,screen}=t.sample;
    const display=t.scene.screen();
    if (!display) return null;
    if (kind==="snapshot" && !screen.isEqual_(display)) return null;
    if (kind==="description") {
      const screens=cls("UIScreen").screens();
      if (!screens || screens.length!==1 || !screens[0].isEqual_(display)) return null;
    }
    if (source.isKindOfClass_(Image)) return source;
    const Snapshot=cls("SSScreenSnapshot");
    if (!Snapshot || !source.isKindOfClass_(Snapshot) || !supports(source,"image") ||
        !supports(source,"screen") || !source.screen().isEqual_(display)) return null;
    return source.image();
  }
  function finishShot(t) {
    if (pending!==t) return;
    if (!directEnabled() || !usable(true)) { clearAll(); return; }
    stopPinTranslations();
    if (pending!==t) return;
    if (t.pass) { home(); return; }
    const scene=sceneNow(), display=scene && geometry(scene);
    if (pending!==t) return;
    if (!display) { clearAll(); return; }
    if (!scene.isEqual_(t.scene) || changed(display,t.display)) {
      home(); return;
    }
    let src;
    if (t.sample && Date.now()<=t.until) {
      try { src=inspectImage(matchingImage(t),t.display); } catch (_) {}
    }
    // Even a native image getter can trigger a lock, a setting change, or
    // another scene transition. Never reuse the previous scene in that case.
    if (t!==pending) return;
    if (!directEnabled() || !usable(true)) { clearAll(); return; }
    if (t!==pending) return;
    discardShot();
    if (!ready()) { clearAll(); return; }
    if (!src || typeof src==="string" || Date.now()>t.until || !matchesDisplay(src) ||
        !currentScene || !scene.isEqual_(currentScene) || changed(t.display)) {
      home();
      reportOnce(t.route+"2","No matching screenshot. iOS will handle it.");
      return;
    }
    if (!directEnabled() || !usable(true) || !currentScene) { clearAll(); return; }
    edit(src,true);
    reportOnce(t.route+"3",t.route==="B" ? "Opened selection after a system screenshot." : "Opened selection after a button press.");
  }
  function scheduleShot() {
    const t=pending;
    if (!t || captureDepth || finishingShot) return;
    const step=t.pass || t.sample ? "finish" : "timeout";
    if (t.scheduled===step) return;
    t.scheduled=step;
    const delay=t.pass ? .32 : t.sample ? .09 : Math.max(.02,(t.until-Date.now())/1000);
    after(delay,()=>{
      if (pending!==t || t.scheduled!==step) return;
      t.scheduled=null;
      if (captureDepth) return; // Re-arm on exit from a nested run loop.
      finishingShot=true;
      try { guarded("Selection",()=>finishShot(t)); }
      finally { finishingShot=false; }
    });
  }
  function captureCallback(fn) {
    return (...args)=>{
      captureDepth++;
      try { return fn(...args); }
      catch (error) {
        // A result may already be queued when an outer call fails.
        if (pending) { pending.sample=null; pending.pass=true; }
        throw error;
      }
      finally {
        if (--captureDepth===0 && pending) {
          try { scheduleShot(); }
          catch (_) {
            try { guarded("Restore",home); } catch (_) { discardShot(); }
          }
        }
      }
    };
  }
  const installed=new Set();
  function attach(name,selector,fn) {
    const key=name+" "+selector;
    if (installed.has(key)) return true;
    try {
      if (typeof hook!=="function" || !cls(name.replace(/^\+/,"")) || !hook(name,selector,captureCallback(fn))) return false;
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
    const main=action && attach("SSMainScreenSnapshotter","takeScreenshot",observe("main"));
    const snapshot=action && attach("+SSScreenSnapshot","snapshotWithImage:fromScreen:",
      observe("snapshot"));
    const description=action && attach("SSScreenCapturer","_environmentDescriptionFromImage:",
      observe("description"));
    const images=!!(main || snapshot || description);
    directOK=buttons && images;
    systemOK=system && images;
    log(directOK?"PinFrame P1 · Screenshot buttons ready.":
      "PinFrame P0 · Screenshot buttons or image access unavailable.");
    if (pref("backTap")) log(systemOK?"PinFrame B1 · System screenshot support ready.":
      "PinFrame B0 · System screenshots or image access unavailable.");
  }
  function request(shot=false) {
    if (nativePanel || pending || (shot && directEnabled())) return;
    if (!ready()) { clearAll(); return; }
    if (phase==="edit" || phase==="wait" || phase==="menu") return;
    stopPinTranslations();
    if (slots.size>=LIMIT) { message("3 pins open. Close one to add another."); return; }
    message(shot?"Importing screenshot · Tap to cancel":"Pasting image · Tap to cancel",true);
    if (phase!=="wait") return;
    if (shot) later(.28,()=>readImage(true)); else readImage(false);
  }
  function readImage(shot) {
    const pb=cls("UIPasteboard").generalPasteboard();
    if (!pb.hasImages()) { message(shot?"No screenshot. Check your automation.":"Copy an image first."); return; }
    const revision=pb.changeCount();
    if (shot && revision===lastShot) { message("No new screenshot."); return; }
    reading=cls("NSInvocationOperation").alloc().initWithTarget_selector_object_(pb,"image",null);
    if (!queue) queue=serialQueue();
    queue.addOperation_(reading);
    let attempts=150;
    const poll=()=>{
      if (!reading.isFinished()) {
        if (--attempts) later(.16,poll); else message("Image unavailable. Try again.");
        return;
      }
      if (pb.changeCount()!==revision) { message("Clipboard changed. Try again."); return; }
      let image=null;
      try { image=reading.result(); } catch (_) {}
      reading=null;
      const src=inspectImage(image);
      if (!src) { message("Paste denied or image unavailable."); return; }
      if (typeof src==="string") { message(src); return; }
      if (!ready() || phase!=="wait") { clearAll(); return; }
      if (shot) lastShot=revision;
      edit(src,shot && matchesDisplay(src));
    };
    later(.12,poll);
  }
  // The existing display check owns editor expiry. A drag only changes
  // the deadline, so a long session never builds up delayed closures.
  function adjustIdle(seconds=120) {
    if (editing) editing.idle=Date.now()+seconds*1000;
  }
  function editorHidden(e,view,value) {
    if (e.visibility.get(view)===value) return;
    view.setHidden_(value); e.visibility.set(view,value);
  }
  function editNotice(title) {
    if (!editing) return;
    const e=editing, revision=++e.notice;
    e.status.setText_(title); e.lastSize=null;
    if (e.tip) editorHidden(e,e.tip,false);
    later(2.3,()=>{
      if (!editing || revision!==editing.notice) return;
      if (editing.tip) editorHidden(editing,editing.tip,true);
      else updateSelection(editing.selection);
    });
  }
  function actionBar(e) {
    const items=[
      ["Pin","pin","rectangle.on.rectangle"],
      ["Copy","copy","doc.on.doc"],["Save","save","square.and.arrow.down"],
      ["OCR","read","text.viewfinder"],["Translate","translate","translate"],["QR","qr","qrcode.viewfinder"]
    ];
    if (e.quick) items.push(["Cancel","close","xmark"]);
    const [,,width,height]=e.quick?M.toolbar(e.area,W,H,top,bottom):[0,0,Math.min(W-20,336),58];
    const x=(W-width)/2;
    e.bar=add(entry.root,"UIView",[x,H-bottom-height,width,height],panel,e.quick?26:18);
    e.bar.layer().setBorderColor_(rgba(1,1,1,.14).CGColor()); e.bar.layer().setBorderWidth_(.7);
    const unit=(width-8)/items.length;
    e.buttons={};
    items.forEach(([title,key,symbol],i)=>{
      const b=button(entry,[4+i*unit,4,unit,height-8],title,key,key==="pin",e.bar);
      if (key==="pin" && e.quick) b.layer().setCornerRadius_(22);
      e.buttons[key]=b;
      b.titleLabel().setFont_(Font.boldSystemFontOfSize_(key==="translate"?11:13));
      try {
        if (supports(b,"setAccessibilityLabel:"))
          b.setAccessibilityLabel_(({read:"Recognize text",translate:"Translate text in selection",qr:"Scan QR code",save:"Save image to Photos",pin:"Pin selection to screen",copy:"Copy selection"})[key]||title);
        if (!supports(Image,"systemImageNamed:") || !supports(b,"setContentEdgeInsets:")) return;
        const icon=Image.systemImageNamed_(symbol) || (key==="translate" && Image.systemImageNamed_("globe"));
        if (!icon) return;
        const v=add(b,"UIImageView",[(unit-20)/2,e.quick?3:5,20,20],clear);
        v.setContentMode_(1); v.setTintColor_(key==="pin"?ink:white); v.setImage_(icon);
        b.setContentEdgeInsets_([e.quick?20:24,0,0,0]);
        b.titleLabel().setFont_(Font.boldSystemFontOfSize_(11));
      } catch (_) {} // Titles remain usable when a symbol is unavailable.
    });
  }
  function startBar(e) {
    // The full-screen actions are explicit. A normal drag never starts Vision.
    const w=Math.min(W-12,344),unit=(w-64-18)/3;
    e.startBar=add(entry.root,"UIView",[(W-w)/2,H-bottom-57,w,50],panel,25);
    for (const [left,width,title,key] of [[5,unit,"OCR All","fullRead"],[5+unit,unit+18,"Translate All","fullTranslate"],
          [5+2*unit+18,unit,"Scan QR","fullQR"],[w-59,54,"Exit","close"]]) {
      const b=button(entry,[left,2,width,46],title,key,false,e.startBar);
      if (supports(b,"setAccessibilityLabel:"))
        b.setAccessibilityLabel_(({fullRead:"Recognize text on the full screen",fullTranslate:"Translate the full screen",
          fullQR:"Scan the full screen for QR codes",close:"Exit selection"})[key]);
      b.titleLabel().setFont_(Font.boldSystemFontOfSize_(14));
      if (key==="close") b.setTitleColor_forState_(quiet,0);
      if (left>5) add(e.startBar,"UIView",[left,15,.5,20],rgba(1,1,1,.24));
    }
    gesture(entry,e.startBar,"Pan","select");
  }
  function makeLens(e) {
    const lens=e.lens=add(entry.root,"UIView",[0,0,116,92],panel,16);
    lens.setHidden_(true);
    const clip=add(lens,"UIView",[3,3,110,64],ink,13);
    e.zoom=add(clip,"UIImageView",[0,0,1,1],clear);
    e.zoom.setContentMode_(0); e.zoom.setIsAccessibilityElement_(false);
    for (const r of [[44,31,22,2],[54,21,2,22]]) {
      add(clip,"UIView",[r[0]-1,r[1]-1,r[2]+2,r[3]+2],dim,1);
      add(clip,"UIView",r,accent,1);
    }
    e.dimensions=label(lens,[4,66,108,24],"",12,white);
  }
  function lensAt(e,point) {
    if (!e.drag || e.drag.move) {
      if (e.lensVisible) {
        e.lens.setHidden_(true); e.zoom.setImage_(null); e.lensVisible=false;
      }
      return;
    }
    const [u,v,w,h]=e.area,[a,b,c,d]=e.selection, g=e.drag;
    // Show the moving edge, even if the finger is slightly off the handle.
    const x=g.dx ? (g.dx<0?a:a+c) : M.clamp(point[0],u,u+w);
    const y=g.dy ? (g.dy<0?b:b+d) : M.clamp(point[1],v,v+h);
    const finger=M.clamp(point[1],0,H);
    const where=finger-133>=top?finger-133:finger+52;
    e.lens.setFrame_(M.inside([x-58,where,116,92],W,H,top,bottom));
    e.zoom.setFrame_([55-(x-u)*2,32-(y-v)*2,w*2,h*2]);
    const pixels=e.source.crop;
    const size=pixels?pixels[2]+" × "+pixels[3]+" px":"Drag to select";
    if (e.lensSize!==size) { e.dimensions.setText_(size); e.lensSize=size; }
    if (!e.lensVisible) { e.lens.setHidden_(false); e.lensVisible=true; }
  }
  function edit(source,quick=false) {
    resetEntry(); begin(entry,"edit",[0,0,W,H],ink,0);
    renderCards();
    const inset=entry.win.safeAreaInsets();
    if (W<H) { top=Math.max(60,inset[0]+4); bottom=Math.max(38,inset[2]+4); }
    const side=M.margin(W,H);
    const area=quick ? [0,0,W,H] : M.fit(source.cols,source.rows,[side+4,top+48,W-2*side-8,H-top-bottom-142]);
    const surface=entry.root;
    if (!quick) {
      button(entry,[side,top,68,44],"Cancel","close");
      label(surface,[76,top,W-152,44],"Drag to select  ·  "+(slots.size+1)+"/3",17,white);
      button(entry,[W-side-68,top,68,44],"Select All","all");
    }
    entry.photo=add(surface,"UIImageView",area,clear);
    entry.photo.setImage_(source.image); entry.photo.setContentMode_(0);
    const shades=[1,2,3,4].map(()=>add(surface,"UIView",[0,0,0,0],dim));
    const rim=add(surface,"UIView",[0,0,0,0],clear);
    rim.layer().setBorderWidth_(1); rim.layer().setBorderColor_(rgba(1,1,1,.8).CGColor());
    const handles=Array.from({length:12},()=>add(surface,"UIView",[0,0,0,0],white,1.8));
    const e={source,area,shades,rim,handles,quick,selection:null,drag:null,idle:0,notice:0,muted:false,
             frames:new Map(),visibility:new Map()};
    if (quick) {
      e.edge=add(surface,"UIView",area,clear,12);
      e.edge.layer().setBorderColor_(accent.CGColor()); e.edge.layer().setBorderWidth_(1.5);
      const width=Math.min(W-32,280);
      e.tip=add(surface,"UIView",[(W-width)/2,top+4,width,38],panel,19);
      e.tip.setHidden_(true);
      e.status=label(e.tip,[8,0,width-16,38],"",14,accent);
    } else e.status=label(surface,[12,H-bottom-92,W-24,32],"",14,quiet);
    makeLens(e);
    // The hit surface sits behind the action buttons. Dragging a handle cannot
    // send a tap to a button that appears at the end of the same gesture.
    const hit=add(surface,"UIView",quick?area:[0,top+44,W,H-top-bottom-130],clear);
    gesture(entry,hit,"Pan","select");
    if (quick) gesture(entry,hit,"Tap","background");
    actionBar(e);
    if (quick) startBar(e);
    editing=e;
    updateSelection(null); showEntry(); adjustIdle(quick?25:120);
    if (quick && !shownHint) {
      shownHint=true;
      editNotice("Drag to select, then adjust the edges.");
    }
  }
  function updateSelection(box) {
    const e=editing;
    // UIKit calls cross the resident bridge. When a single edge moves, leave
    // every stationary grip and shade alone, including its visibility.
    function place(view,rect) {
      const old=e.frames.get(view);
      if (old && old.every((v,i)=>v===rect[i])) return;
      view.setFrame_(rect); e.frames.set(view,rect);
    }
    const hide=(view,value)=>editorHidden(e,view,value);
    e.selection=box;
    const [u,v,W0,H0]=e.area,[x,y,w,h]=box||e.area;
    const valid=!!box && w>=Math.min(8,W0) && h>=Math.min(8,H0);
    const rects=[[u,v,W0,y-v],[u,y,x-u,h],[x+w,y,u+W0-x-w,h],[u,y+h,W0,v+H0-y-h]];
    if (!box && e.quick) rects[0]=e.area;
    e.shades.forEach((shade,i)=>{
      const [a,b,c,d]=rects[i];
      place(shade,[a,b,Math.max(0,c),Math.max(0,d)]);
    });
    hide(e.rim,!box);
    if (e.edge) hide(e.edge,!!box);
    if (box) place(e.rim,box);
    const cw=Math.min(15,w/2),ch=Math.min(15,h/2);
    const grips=[];
    for (const right of [false,true]) for (const lower of [false,true]) {
      const a=right?x+w:x,b=lower?y+h:y;
      grips.push([a-(right?cw:0)-1.5,b-2,cw+3,4],[a-2,b-(lower?ch:0)-1.5,4,ch+3]);
    }
    grips.push([x+w/2-10,y-2,20,4],[x+w/2-10,y+h-2,20,4],
               [x-2,y+h/2-10,4,20],[x+w-2,y+h/2-10,4,20]);
    e.handles.forEach((handle,i)=>{
      const show=!!box && (i<8 || (i<10?w:h)>=68);
      hide(handle,!show);
      if (show) place(handle,grips[i]);
    });
    const px=valid?M.pixels(box,e.area,e.source.cols,e.source.rows):null;
    e.source.crop=px && px[2]>0 && px[3]>0?px:null;
    if (e.quick) {
      hide(e.startBar,!!box || !!e.drag);
      const show=!!e.source.crop && !e.drag && !e.muted && !e.preview;
      hide(e.bar,!show);
      if (show) place(e.bar,M.toolbar(box,W,H,top,bottom));
      if (box) hide(e.tip,true);
    } else {
      const enabled=!!e.source.crop;
      const size=enabled?px[2]+" × "+px[3]+" px":"Drag from one corner to the other.";
      if (e.lastSize!==size) { e.status.setText_(size); e.lastSize=size; }
      if (e.actionsEnabled!==enabled) {
        for (const b of Object.values(e.buttons)) {
          b.setEnabled_(enabled); b.setAlpha_(enabled?1:.38);
        }
        e.actionsEnabled=enabled;
      }
    }
  }
  function fullScan(mode) {
    const e=editing;
    if (!e || !e.quick || e.preview || e.selection || e.drag || nativePanel) return;
    e.muted=false;
    updateSelection(e.area.slice());
    recognize(entry,mode);
  }
  function background(g) {
    const e=editing;
    if (!e || e.preview || nativePanel || e.drag) return;
    if (e.selection && g) {
      const [x,y,w,h]=e.selection,[a,b]=g.locationInView_(entry.root);
      if (a>=x-20 && a<=x+w+20 && b>=y-20 && b<=y+h+20) {
        e.muted=!e.muted; editorHidden(e,e.bar,e.muted); adjustIdle(); return;
      }
    }
    home();
  }
  function select(g) {
    if (!editing || editing.preview || nativePanel) return;
    const e=editing,state=Number(g.state()),p=g.locationInView_(entry.root);
    if (state===1) {
      stopEditorScan();
      e.muted=false; e.notice++;
      const d=g.translationInView_(entry.root);
      e.before=e.selection;
      e.drag=M.start([p[0]-d[0],p[1]-d[1]],e.area,e.selection);
      if (!e.drag.move) e.zoom.setImage_(e.source.image);
    }
    if (!e.drag) return;
    if (state===4 || state===5) {
      e.drag=null; lensAt(e,p); updateSelection(e.before); adjustIdle(); return;
    }
    const box=M.update(e.drag,p,e.area);
    if (state===3) e.drag=null;
    updateSelection(box);
    lensAt(e,p);
    if (state===3) {
      adjustIdle();
      if (!e.source.crop) updateSelection(e.before);
    }
  }
  // Draw the selected pixels into an independent UIImage. The resident engine
  // holds each callback for the life of the plugin. Register it once, and hold
  // the source only during UIGraphicsImageRenderer's synchronous draw.
  let drawAction=null, drawJob=null;
  function drawSelectedPixels() {
    const job=drawJob;
    if (!job || job.drew || !active || stopped || job.token!==epoch) return;
    try {
      job.image.drawInRect_(job.rect);
      job.drew=true;
    } catch (_) { job.drew=false; }
  }
  function checkedImage(out,source) {
    if (!out || out===source.image) return null;
    const [,,w,h]=source.crop, [ow,oh]=out.size(), scale=Number(out.scale());
    if (scale!==1 || ow!==w || oh!==h || Number(out.imageOrientation())!==0) return null;
    return {image:out,cols:w,rows:h,crop:[0,0,w,h],exportable:true};
  }
  function drawCrop(source,rect,why) {
    if (typeof callback!=="function" || drawJob) return null;
    const Renderer=cls("UIGraphicsImageRenderer"),Format=cls("UIGraphicsImageRendererFormat");
    if (!Renderer || !Format) return null;
    if (!drawAction) drawAction=callback(drawSelectedPixels);
    if (!drawAction) return null;
    why.ui="U1";
    const [,,w,h]=source.crop;
    const format=Format.alloc().init();
    // All coordinates are pixels, including the offset on a 2x or 3x phone.
    format.setScale_(1);
    if (Number(format.scale())!==1) return null;
    const renderer=Renderer.alloc().initWithSize_format_([w,h],format);
    if (!renderer) return null;
    const job={image:source.image,rect,drew:false,token:epoch};
    why.ui="U2";
    let out;
    drawJob=job;
    try { out=renderer.imageWithActions_(drawAction); }
    finally { drawJob=null; job.image=null; }
    if (!job.drew || job.token!==epoch) return null;
    why.ui="U3";
    return checkedImage(out,source);
  }
  // Compatibility path for hosts without a synchronous drawing callback.
  // An input color space may be absent or incompatible with JPEG. Request
  // sRGB for the output independently of the screenshot's original gamut.
  function coreCrop(source,why) {
    const {image,cols,rows,crop}=source;
    const CI=cls("CIImage"),Context=cls("CIContext");
    if (!CI || !Context) return null;
    why.ci="C1";
    let original=null;
    try {
      const cg=image.CGImage();
      if (cg) original=CI.imageWithCGImage_(cg);
    } catch (_) {}
    if (!original) {
      try { if (supports(image,"CIImage")) original=image.CIImage(); } catch (_) {}
    }
    if (!original && !source.exif) original=CI.alloc().initWithImage_(image);
    if (!original) return null;
    why.ci="C2";
    const src=source.exif?original.imageByApplyingOrientation_(source.exif):original;
    const extent=src.extent();
    if (!extent.every(Number.isFinite) || extent[2]!==cols || extent[3]!==rows) return null;
    why.ci="C3";
    const region=src.imageByCroppingToRect_(M.coreRect(crop,extent));
    if (!region) return null;
    if (!context) context=Context.contextWithOptions_(null);
    if (!context) return null;
    why.ci="C4";
    let rgb=null,space=null;
    try {
      rgb=cls("CIColor").alloc().initWithRed_green_blue_alpha_(0,0,0,1);
      space=rgb.colorSpace();
    } catch (_) {}
    if (!space) space=src.colorSpace();
    if (!space) return null;
    why.ci="C5";
    const data=context.JPEGRepresentationOfImage_colorSpace_options_(region,space,{});
    if (!data) return null;
    why.ci="C6";
    return checkedImage(Image.imageWithData_(data),source);
  }
  function raster(source) {
    const rect=M.drawingRect(source.crop,source.cols,source.rows);
    if (!rect) return {error:"R0"};
    const why={ui:"U0",ci:"C0"}, token=epoch;
    let output;
    try { output=drawCrop(source,rect,why); } catch (_) {}
    if (!active || stopped || token!==epoch) return {error:"R0"};
    if (output) {
      reportOnce("R1","Cropped with UIKit.");
      return {output};
    }
    try { output=coreCrop(source,why); } catch (_) {}
    if (!active || stopped || token!==epoch) return {error:"R0"};
    if (output) {
      reportOnce("R2","Cropped with Core Image ("+why.ui+").");
      return {output};
    }
    const error=why.ui+"/"+why.ci;
    reportOnce(error,"Crop failed. The original image was not exported.");
    return {error};
  }
  function selectionCrop() {
    const e=editing;
    if (!e || e.preview || e.drag || !e.source.crop || nativePanel) return null;
    stopEditorScan(); adjustIdle();
    if (e.source.crop[2]*e.source.crop[3]>6000000) {
      editNotice("Select a smaller area."); return null;
    }
    const {output,error}=raster(e.source);
    if (editing!==e) return null;
    if (!output) editNotice("Crop failed · "+error);
    return output || null;
  }
  function commit() {
    if (!editing || editing.preview || !editing.source.crop || slots.size>=LIMIT) return;
    stopEditorScan();
    const src=editing.source;
    const used=[...slots.values()].reduce((n,c)=>n+c.source.cols*c.source.rows,0);
    const area=src.crop[2]*src.crop[3];
    if (area>6000000 || used+area>PIXEL_BUDGET) {
      editNotice("Select a smaller area."); return;
    }
    const {output:cropped,error}=raster(src);
    if (!editing || editing.source!==src) return;
    if (!cropped && used+src.cols*src.rows>PIXEL_BUDGET) {
      editNotice("Low memory. Close a pin first."); return;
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
    if (!cropped) message("Preview only · "+error);
  }
  function layoutCard(c,{frame:f,dest}) {
    const [,,w,h]=f, [x,y,cw]=c.source.crop;
    setFrame(c,f); layoutRoot(c,w,h); c.clip.setFrame_(dest);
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
      b.setFrame_([i*w/c.buttons.length,h-44,w/c.buttons.length,44]);
    });
  }
  function pictureCenter(c) {
    const [x,y,w,h]=c.frame;
    return [x+w/2,y+(h-(c.tools?44:0))/2];
  }
  function toggleTools(c) {
    if (c.kind!=="card" || !c.quick) return;
    const center=pictureCenter(c);
    if (c.tools) {
      c.tools=false;
      const base=c.bare || {center,width:c.width}; c.bare=null;
      layoutCard(c,M.floating(c.source.crop,W,H,base.width,base.center,top,bottom,false));
    } else {
      // Expanding a small pin near a screen edge may nudge it. Tucking its
      // controls away should restore the exact original size and location.
      c.bare={center,width:c.width}; c.tools=true;
      layoutCard(c,M.floating(c.source.crop,W,H,c.width,center,top,bottom,true));
    }
    raise(c);
  }
  function showCard(c) {
    const f=c.saved, i=c.seat;
    const center=f?[f[0]+f[2]/2,f[1]+f[3]/2]:[W*[.42,.57,.43][i],H*[.29,.54,.76][i]];
    const width=f?(c.nominal||f[2]):W*.6;
    if (!c.quick) c.nominal=M.clamp(width,188,W-12);
    const layout=c.quick ? M.floating(c.source.crop,W,H,c.width,c.anchor,top,bottom,c.tools)
                         : M.pin(c.source.crop,W,H,width,center,top,bottom);
    begin(c,"card",layout.frame,panel,c.quick?5:14);
    c.clip=add(c.root,"UIView",layout.dest,clear); c.clip.setClipsToBounds_(true);
    c.photo=add(c.clip,"UIImageView",[0,0,1,1],clear);
    c.photo.setContentMode_(0); c.photo.setImage_(c.source.image);
    c.photo.setIsAccessibilityElement_(false);
    c.touch=add(c.root,"UIView",[0,0,1,1],clear);
    gesture(c,c.touch,"Pan","move"); gesture(c,c.touch,"Pinch","scale");
    gesture(c,c.touch,"LongPress","menu");
    const twice=gesture(c,c.touch,"Tap","fold",2);
    if (c.quick) {
      c.clip.layer().setCornerRadius_(7);
      c.clip.layer().setBorderWidth_(1); c.clip.layer().setBorderColor_(rgba(.3,.36,.42,.42).CGColor());
      gesture(c,c.touch,"Tap","tools").requireGestureRecognizerToFail_(twice);
    }
    c.buttons=[["Copy","copy"],["Save","save"],["OCR","read"],["Translate","translate"],["QR","qr"],["Fold","fold"],["Close","close"]]
      .map(([caption,action])=>{
        const b=button(c,[0,0,1,1],caption,action);
        b.titleLabel().setFont_(Font.boldSystemFontOfSize_(action==="translate"?11:13));
        return b;
      });
    for (const i of [2,3,4]) c.buttons[i].setTitleColor_forState_(accent,0);
    layoutCard(c,layout); raise(c); renderCards();
  }
  function cardMenu(c,g) {
    if (Number(g.state())!==1 || c.kind!=="card" || phase==="menu" || pending || nativePanel) return;
    stopPinTranslations(); stopScan(c); resetEntry();
    begin(entry,"menu",[0,0,W,H],dim,0);
    entry.menuFor=c.id; renderCards();
    const outside=add(entry.root,"UIView",[0,0,W,H],clear);
    gesture(entry,outside,"Tap","close");
    const items=[["Copy Image","copy"],["Save to Photos","save"],["Recognize Text (OCR)","read"],
      ["Translate Text","translate"],["Scan QR Code","qr"],["Fold Pin","fold"],["Remove Pin","close"]];
    const cols=W>H?2:1;
    const width=cols===2?Math.min(W-132,404):Math.min(W-46,284),row=47,panelH=Math.ceil(items.length/cols)*row;
    const [cx,cy]=pictureCenter(c),room=H-top-bottom;
    const x=M.clamp(cx-width/2,M.margin(W,H),W-width-M.margin(W,H));
    const [a,b,w,h]=c.source.crop;
    const [dx,,dw,dh]=M.fit(w,h,[x,0,width,Math.min(176,room-panelH-64)]);
    const y=M.clamp(cy-dh/2,top,H-bottom-panelH-56-dh);
    const clip=add(entry.root,"UIView",[dx,y,dw,dh],ink,12);
    const k=dw/w;
    entry.photo=add(clip,"UIImageView",[-a*k,-b*k,c.source.cols*k,c.source.rows*k],clear);
    entry.photo.setImage_(c.source.image); entry.photo.setContentMode_(0);
    entry.photo.setIsAccessibilityElement_(false);
    const menu=add(entry.root,"UIView",[x,y+dh+12,width,panelH],panel,17);
    items.forEach(([caption,action],i)=>{
      const xx=i%cols*width/cols, yy=Math.floor(i/cols)*row;
      const cell=i===items.length-1?width:width/cols;
      const b=button(c,[xx,yy,cell,row],caption,action,false,menu);
      if (i===items.length-1) b.setTitleColor_forState_(rgba(1,.42,.40),0);
      if (yy) add(menu,"UIView",[xx+12,yy,cell-24,.5],rgba(1,1,1,.14));
    });
    button(entry,[x,y+dh+12+panelH,width,44],"Cancel","close");
    showEntry(); later(45,home);
  }
  function fold(c) {
    if (c.kind!=="card") return;
    if (c.quick) c.anchor=pictureCenter(c);
    cancelJob(c); c.saved=c.frame.slice();
    const x=c.frame[0]+c.frame[2]/2>=W/2?W-64:6;
    const spot=M.inside([x,top+(c.seat+1)*55,58,44],W,H,top,bottom);
    begin(c,"mini",spot,panel,15);
    label(c.root,[0,0,58,44],"Pin "+(c.seat+1),15,accent);
    gesture(c,c.root,"Tap","restore"); gesture(c,c.root,"Pan","move");
    raise(c); renderCards();
  }
  function move(o,g) {
    if (!o.frame || !["card","launcher","mini","text"].includes(o.kind)) return;
    const state=Number(g.state());
    if (state===1) { if (o!==entry) raise(o); o.move=o.frame.slice(); }
    if (!o.move) return;
    if (state===4 || state===5) { setFrame(o,o.move); o.move=null; return; }
    const [dx,dy]=M.delta(g.translationInView_(null),turn), [x,y,w,h]=o.move;
    setFrame(o,M.inside([x+dx,y+dy,w,h],W,H,top,bottom));
    if (state===3) {
      if (o===entry) edge=o.frame.slice(0,2);
      if (o.tools) o.bare=null;
      o.move=null;
    }
  }
  function resize(c,g) {
    if (c.kind!=="card") return;
    const state=Number(g.state());
    if (state===1) { c.scale=c.quick?c.width:c.nominal; c.bare=null; raise(c); }
    if (!c.scale) return;
    const f=c.frame,center=[f[0]+f[2]/2,f[1]+f[3]/2];
    const factor=state>=4?1:Number(g.scale());
    if (Number.isFinite(factor) && factor>0) {
      if (c.quick) {
        const w=Math.max(Math.min(40,c.scale),c.scale*factor);
        layoutCard(c,M.floating(c.source.crop,W,H,w,pictureCenter(c),top,bottom,c.tools));
      } else {
        c.nominal=M.clamp(c.scale*factor,188,W-12);
        layoutCard(c,M.pin(c.source.crop,W,H,c.nominal,center,top,bottom));
      }
    }
    if (state>=3) c.scale=0;
  }
  function hint(c,index,title) {
    const id=++c.feedback, b=c.buttons[index];
    b.setTitle_forState_(title,0);
    after(1.6,()=>{
      if (!active || stopped || !slots.has(c.id) || id!==c.feedback || !c.buttons) return;
      guarded("Button",()=>b.setTitle_forState_(c.kind==="text"?"Copy Text":"Copy",0));
    });
  }
  function copy(c) {
    if (!usable()) { clearAll(); return; }
    const fromEditor=c===entry, textMode=fromEditor?!!editing?.preview:c.kind==="text";
    if ((fromEditor && !editing) || (!fromEditor && !textMode && c.kind!=="card")) return;
    const text=textMode?(fromEditor?editing.text:c.text):null;
    const src=textMode?null:fromEditor?selectionCrop():c.source;
    if (textMode && !text) return;
    if (!textMode && (!src || !src.exportable)) {
      if (!fromEditor) message("Preview only. Nothing copied.");
      return;
    }
    let ok=false;
    try {
      const pb=cls("UIPasteboard").generalPasteboard();
      if (textMode) pb.setString_(text); else pb.setImage_(src.image);
      lastShot=pb.changeCount(); ok=true;
    } catch (_) {}
    if (!fromEditor) {
      if (!textMode && c.quick && !c.tools) message(ok?"Pin copied.":"Copy failed");
      else hint(c,0,ok?"Copied":"Failed");
      return;
    }
    if (textMode) {
      const b=editing.copyResult;
      b.setTitle_forState_(ok?"Copied":"Failed",0);
      later(1.6,()=>{ if (editing && editing.copyResult===b) b.setTitle_forState_("Copy Text",0); });
    } else if (ok) message("Selection copied.");
    else editNotice("Copy failed. Try again.");
  }
  // One short-lived host for an iOS sheet. No clipboard handoff. Dismissal
  // tells us only that the panel closed, never that the operation succeeded.
  function dismissPanel() {
    const s=nativePanel;
    if (!s) return;
    nativePanel=null;
    try { s.win.setHidden_(true); } catch (_) {}
    try { s.host.dismissViewControllerAnimated_completion_(false,null); } catch (_) {}
    try { s.win.setRootViewController_(null); } catch (_) {}
    s.host=s.win=s.sheet=null;
  }
  function save(c) {
    if (nativePanel || !usable()) return;
    const inEditor=c===entry;
    const src=inEditor?selectionCrop():c.kind==="card"?c.source:null;
    if (!src || !src.exportable) {
      if (!inEditor) message("Preview only. Nothing saved.");
      return;
    }
    presentPanel(()=>cls("UIActivityViewController").alloc()
      .initWithActivityItems_applicationActivities_([src.image],null),
      "Choose Save Image to save the selection.",()=>{
        const reason="Save unavailable. Try Copy instead.";
        if (inEditor && editing) editNotice(reason); else message(reason);
        log("PinFrame S0 · Could not open the share sheet.");
      });
  }
  function presentPanel(create,title,failedToOpen) {
    if (nativePanel || pending || !usable()) return;
    stopPinTranslations();
    if (phase==="toast") home();
    const s={win:null,host:null,sheet:null,shown:false,checks:0};
    nativePanel=s;
    function finish(failed) {
      if (nativePanel!==s) return;
      dismissPanel();
      if (editing) { adjustIdle(); if (!editing.preview) updateSelection(editing.selection); }
      if (failed) failedToOpen();
    }
    function check() {
      if (nativePanel!==s) return;
      try {
        if (!usable() || !ready()) { clearAll(); return; }
        if (nativePanel!==s) return;
        if (s.host.presentedViewController()) s.shown=true;
        else if (s.shown || ++s.checks>=10) { finish(!s.shown); return; }
        after(.2,check);
      } catch (_) { finish(true); }
    }
    try {
      s.sheet=create();
      if (!s.sheet) { finish(true); return; }
      s.host=cls("UIViewController").alloc().init();
      s.win=cls("UIWindow").alloc().initWithWindowScene_(currentScene);
      if (!s.sheet || !s.host || !s.win) throw Error("No sheet");
      s.win.setHidden_(true);
      const screen=M.physical([0,0,W,H],W,H,turn);
      s.win.setFrame_(screen); s.win.setWindowLevel_(1112);
      s.win.setBackgroundColor_(clear); s.win.setRootViewController_(s.host);
      const view=s.host.view();
      view.setBackgroundColor_(dim);
      if (title) label(view,[15,turn?60:top,screen[2]-30,44],title,16,white);
      const pop=s.sheet.popoverPresentationController();
      if (pop) { pop.setSourceView_(view); pop.setSourceRect_([screen[2]/2,screen[3]-bottom-2,1,1]); }
      s.win.setHidden_(false);
      after(.05,()=>{
        if (nativePanel!==s) return;
        try {
          if (!usable() || !ready()) { clearAll(); return; }
          if (nativePanel!==s) return;
          s.host.presentViewController_animated_completion_(s.sheet,true,null);
          after(.2,check);
        } catch (_) { finish(true); }
      });
    } catch (_) { finish(true); }
  }
  // Present over whichever view the user started from. A direct translation
  // must not create a text preview or change an image pin into a text card.
  function translationTarget(text) {
    const choice=choiceName(pref("translateTo")) || "Chinese ↔ English";
    if (choice!=="Chinese ↔ English") return ({"Simplified Chinese":"zh-Hans-CN","Traditional Chinese":"zh-Hant-TW",
      "English":"en-US","Japanese":"ja-JP","Korean":"ko-KR"})[choice] || null;
    try {
      const tagger=cls("NSLinguisticTagger");
      if (supports(tagger,"dominantLanguageForString:")) {
        const lang=String(tagger.dominantLanguageForString_(text)||"");
        if (lang && lang!=="und") return /^zh(?:[-_]|$)/i.test(lang)?"en-US":"zh-Hans-CN";
      }
    } catch (_) {}
    const han=(text.match(/[\u3400-\u9fff]/g)||[]).length;
    const latin=(text.match(/[a-z]/gi)||[]).length;
    return han && 2*han>=latin && !/[\u3040-\u30ff\uac00-\ud7af]/.test(text)?"en-US":"zh-Hans-CN";
  }
  function translationController(text) {
    // Keep iOS in charge of language availability, downloads and consent.
    const name="LTUITranslationViewController";
    let Controller=cls(name);
    if (!Controller) {
      const bundle=cls("NSBundle").bundleWithPath_("/System/Library/PrivateFrameworks/TranslationUIServices.framework");
      if (bundle) bundle.load();
      Controller=cls(name);
    }
    if (!Controller || (supports(Controller,"isAvailable") && !Controller.isAvailable())) return null;
    const sheet=Controller.alloc().init();
    if (!supports(sheet,"setText:")) return null;
    const original=cls("NSAttributedString").alloc().initWithString_(text);
    if (!original) return null;
    sheet.setText_(original);
    // Language preselection is optional. A missing setter should not prevent
    // opening the system language picker.
    try {
      const code=translationTarget(text);
      if (code && supports(sheet,"setTargetLocale:")) {
        const locale=cls("NSLocale").localeWithLocaleIdentifier_(code);
        if (locale) sheet.setTargetLocale_(locale);
      }
    } catch (_) {}
    return sheet;
  }
  function translationMessage(c,code) {
    if (!c.textView) {
      const reason=code+" · Translation unavailable. Try OCR.";
      if (c===entry) editNotice(reason);
      else if (slots.has(c.id)) message(reason);
      reportOnce(code,"Could not open the translation sheet.");
      return;
    }
    if (c.translationHint) c.translationHint.setHidden_(false);
    else {
      const [x,y,w,h]=c.textView.frame();
      c.textView.setFrame_([x,y+26,w,h-26]);
      c.translationHint=label(c===entry?editing.dialog:c.root,[x,y,w,26],"",13,accent);
    }
    c.translationHint.setText_(code==="T3"?"Select the text again.":code+" · Select text to translate or copy.");
    reportOnce(code,code==="T3"?"Invalid text selection.":"Could not open the translation sheet. The original text is still available.");
  }
  function translateResult(c) {
    // Only the translation button inside an existing OCR result reads a range.
    const data=c===entry?editing:c;
    if (!c.textView || !data || data.isQR || !data.text || (c===entry?!data.preview:c.kind!=="text")) return;
    let value=data.text;
    try {
      // NSRange and string.slice both count UTF-16 code units. Never expand
      // an invalid or whitespace-only selection into the whole document.
      const [start,count]=c.textView.selectedRange();
      if (count!==0) {
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(count) || start<0 ||
            count<0 || start+count>value.length) { translationMessage(c,"T3"); return; }
        value=value.slice(start,start+count);
      }
    } catch (_) { translationMessage(c,"T3"); return; }
    showTranslation(c,value);
  }
  function showTranslation(c,value) {
    if (nativePanel || pending || !usable() || pref("hide")) return;
    if (c===entry?!editing:(!slots.has(c.id) || !["launcher","off","toast"].includes(phase))) return;
    value=value.trim();
    if (!value) { translationMessage(c,"T3"); return; }
    if (c===entry) adjustIdle();
    if (c.translationHint) c.translationHint.setHidden_(true);
    let code="T0";
    presentPanel(()=>{
      const sheet=translationController(value);
      if (sheet) code="T2";
      return sheet;
    },"",()=>translationMessage(c,code));
  }
  function closeResult() {
    const e=editing;
    if (!e || !e.preview) return;
    if (entry.textView) entry.textView.setText_("");
    e.preview.removeFromSuperview();
    entry.translationHint=entry.textView=e.preview=e.dialog=e.text=e.copyResult=e.rest=null;
    e.muted=false; editorHidden(e,e.bar,false);
    updateSelection(e.selection); adjustIdle();
  }
  function slideResult(g) {
    const e=editing;
    if (!e || !e.preview || !e.rest) return;
    const state=Number(g.state()),dy=Math.max(0,g.translationInView_(entry.root)[1]);
    if (state===3 && dy>=Math.min(78,e.rest[3]*.2)) { closeResult(); return; }
    const [x,y,w,h]=e.rest;
    e.dialog.setFrame_([x,y+(state<3?dy:0),w,h]);
    if (state>=3) adjustIdle();
  }
  function switchResult() {
    if (!editing || !editing.preview) return;
    const qr=!editing.isQR;
    closeResult();
    recognize(entry,qr?"qr":"read");
  }
  function previewResult(text,qr) {
    if (!editing || editing.preview || nativePanel) return;
    const e=editing;
    e.preview=add(entry.root,"UIView",[0,0,W,H],rgba(0,0,0,.27));
    editorHidden(e,e.bar,true);
    e.text=text; e.isQR=qr;
    const outside=add(e.preview,"UIView",[0,0,W,H],clear);
    gesture(entry,outside,"Tap","back");
    // Keep the selection visible above short results. Scroll the text, and
    // reserve the header for pulling the sheet down without losing the crop.
    const w=Math.min(W-16,500), yMax=H-bottom;
    const room=yMax-e.selection[1]-e.selection[3]-14;
    const h=Math.min(yMax-top-8,Math.max(240,Math.min(H*.48,room)));
    e.rest=[(W-w)/2,yMax-h,w,h];
    const dialog=e.dialog=add(e.preview,"UIView",e.rest,panel,24);
    const header=add(dialog,"UIView",[0,0,w,58],clear);
    add(header,"UIView",[w/2-18,8,36,4],quiet,2);
    label(header,[86,14,w-172,42],qr?"QR Code":"OCR Text",16,white);
    gesture(entry,header,"Pan","slide");
    if (!qr) {
      const translate=button(entry,[6,12,78,44],"Translate","translateText",false,dialog);
      translate.setTitleColor_forState_(accent,0);
    }
    const change=button(entry,[w-84,12,78,44],qr?"Run OCR":"Scan QR","swap",false,dialog);
    change.titleLabel().setFont_(Font.boldSystemFontOfSize_(14));
    change.setTitleColor_forState_(accent,0);
    if (supports(change,"setAccessibilityLabel:")) change.setAccessibilityLabel_(qr?"Switch to text recognition":"Switch to QR scanning");
    const view=add(dialog,"UITextView",[12,58,w-24,h-124],ink,12);
    view.setEditable_(false); view.setSelectable_(true); view.setScrollEnabled_(true);
    view.setFont_(Font.systemFontOfSize_(17)); view.setTextColor_(white);
    if (supports(view,"setDataDetectorTypes:")) view.setDataDetectorTypes_(0);
    view.setText_(text); entry.textView=view;
    const unit=(w-20)/3;
    button(entry,[10,h-56,unit,46],"Adjust","back",false,dialog);
    e.copyResult=button(entry,[10+unit,h-56,unit,46],"Copy Text","copy",true,dialog);
    button(entry,[10+unit*2,h-56,unit,46],"Close","close",false,dialog);
    adjustIdle();
  }
  function displayText(c,text,qr) {
    if (c.quick) c.anchor=pictureCenter(c);
    c.saved=c.frame.slice(); c.text=text; c.isQR=qr;
    const w=Math.min(352,W-24), h=Math.min(338,H-top-bottom-12);
    const r=M.inside([c.frame[0]+c.frame[2]/2-w/2,c.frame[1],w,h],W,H,top,bottom);
    begin(c,"text",r,panel,16);
    const grip=add(c.root,"UIView",[0,0,w,43],clear);
    label(grip,[84,0,w-168,43],"Pin "+(c.seat+1)+(qr?"  ·  QR Code":"  ·  OCR Text"),15,white);
    gesture(c,grip,"Pan","move");
    if (!qr) {
      const translate=button(c,[w-82,0,78,44],"Translate","translateText");
      translate.setTitleColor_forState_(accent,0);
    }
    const view=add(c.root,"UITextView",[10,43,w-20,h-100],ink,9);
    view.setEditable_(false); view.setSelectable_(true); view.setScrollEnabled_(true);
    if (supports(view,"setDataDetectorTypes:")) view.setDataDetectorTypes_(0);
    view.setFont_(Font.systemFontOfSize_(16)); view.setTextColor_(white);
    view.setText_(text); c.textView=view;
    c.buttons=[
      button(c,[10,h-52,w*.43,43],"Copy Text","copy",true),
      button(c,[w*.46,h-52,w*.28,43],"Back","back"),
      button(c,[w*.74,h-52,w*.25,43],"Close","close")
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
  function isQR(symbology) {
    return /^(?:VNBarcodeSymbology|org\.iso\.)?(?:Micro)?QR(?:Code)?$/i.test(String(symbology));
  }
  function makeVisionRequest(source,qr) {
    const kind=qr?"VNDetectBarcodesRequest":"VNRecognizeTextRequest";
    if (!cls(kind)) {
      const framework=cls("NSBundle").bundleWithPath_("/System/Library/Frameworks/Vision.framework");
      if (framework) framework.load();
    }
    const Request=cls(kind),Handler=cls("VNImageRequestHandler");
    if (!Request || !Handler) throw Error("Vision unavailable");
    const req=Request.alloc().init();
    if (qr) {
      if (supports(req,"symbologies") && supports(req,"setSymbologies:")) {
        const types=(req.symbologies()||[]).filter(isQR);
        if (types.length) req.setSymbologies_(types);
      }
    } else {
      req.setRecognitionLevel_(0);
      const language=choiceName(pref("language"));
      const preferred=language==="English"?["en-US"]:language==="Traditional Chinese + English"?["zh-Hant","en-US"]:["zh-Hans","en-US"];
      req.setRecognitionLanguages_(preferred);
      req.setUsesLanguageCorrection_(true);
    }
    const {image,cols,rows}=source;
    let scan=image;
    const k=Math.min(1,2400/Math.max(cols,rows));
    if (!qr && k<1 && supports(image,"imageByPreparingThumbnailOfSize:")) {
      scan=image.imageByPreparingThumbnailOfSize_([Math.max(1,Math.round(cols*k)),Math.max(1,Math.round(rows*k))]) || image;
    }
    const cg=scan.CGImage();
    if (!cg) throw Error("Vision requires a bitmap");
    const handler=Handler.alloc().initWithCGImage_options_(cg,{});
    if (!handler) throw Error("Vision handler");
    const task=visionTask(handler,req);
    if (!task) throw Error("Vision operation");
    return {task,req,scan,qr};
  }
  const scanTitles={read:"OCR",translate:"Translate",qr:"QR"};
  function scanButton(c,mode) {
    if (c===entry) return editing && editing.buttons[mode];
    return c.kind==="card" && c.buttons && c.buttons[({read:2,translate:3,qr:4})[mode]];
  }
  function stopScan(c) {
    const job=c.job;
    if (!job) return;
    cancelJob(c);
    const button=scanButton(c,job.mode);
    if (button) button.setTitle_forState_(scanTitles[job.mode],0);
  }
  function stopPinTranslations() {
    for (const pin of slots.values()) if (pin.job && pin.job.mode==="translate") stopScan(pin);
  }
  function stopEditorScan() { stopScan(entry); }
  function recognize(c,mode="read") {
    const inEditor=c===entry,qr=mode==="qr";
    if (inEditor?(!editing || editing.preview || editing.drag):c.kind!=="card") return;
    if (c.job) {
      const same=c.job.mode===mode;
      stopScan(c);
      if (same) return;
    }
    stopPinTranslations();
    const source=inEditor?selectionCrop():c.source;
    if (!source || !source.exportable) {
      if (!inEditor) message("Scan skipped. Could not crop image.");
      return;
    }
    if (!inEditor) raise(c);
    function error(text) {
      stopScan(c);
      if (inEditor && editing) editNotice(text);
      else if (!nativePanel && !pending && ["launcher","off","toast"].includes(phase)) message(text);
      log("PinFrame · "+text);
    }
    try {
      const job=makeVisionRequest(source,qr);
      job.mode=mode;
      c.job=job;
      if (!visionQueue) visionQueue=serialQueue();
      visionQueue.addOperation_(job.task);
      scanButton(c,mode).setTitle_forState_("Stop",0);
      let tries=160;
      function poll() {
        if (!active || stopped || c.job!==job || (inEditor?(!editing || pending):!slots.has(c.id))) return;
        if (!usable()) { clearAll(); return; }
        if (mode==="translate" && (nativePanel || pending || pref("hide") ||
            (!inEditor && !["off","launcher","toast"].includes(phase)))) { stopScan(c); return; }
        try {
          if (!job.task.isFinished()) {
            if (--tries>0) after(.15,poll); else error("Scan timed out. Try a smaller area.");
            return;
          }
          const results=job.req.results()||[], lines=[];
          for (const obs of results) {
            if (qr) {
              if (!isQR(obs.symbology())) continue;
              const value=obs.payloadStringValue();
              if (value && !lines.includes(String(value))) lines.push(String(value));
            } else {
              const first=(obs.topCandidates_(1)||[])[0];
              const line=first?String(first.string()||"").trim():"";
              if (line) lines.push(line);
            }
          }
          if (!lines.length) { error(qr?"No readable QR code found.":"No text found."); return; }
          const content=lines.join(qr?"\n\n":"\n");
          c.job=null;
          scanButton(c,mode).setTitle_forState_(scanTitles[mode],0);
          if (mode==="translate") showTranslation(c,content);
          else if (inEditor) previewResult(content,qr);
          else displayText(c,content,qr);
        } catch (_) { error("Could not read scan results."); }
      }
      after(.15,poll);
    } catch (_) { error("Vision is unavailable on this device."); }
  }
  // These gestures belong to PinFrame views only.
  const actions={
    open: o=>{ if (o===entry && phase==="launcher") request(false); },
    close: o=>{ if (o!==entry) remove(o); home(); },
    all: ()=>{ if (editing && !editing.preview) { stopEditorScan(); updateSelection(editing.area.slice()); adjustIdle(); } },
    background: (_,g)=>background(g),
    select: (_,g)=>select(g),
    pin: ()=>commit(),
    fullRead: ()=>fullScan("read"),
    fullTranslate: ()=>fullScan("translate"),
    fullQR: ()=>fullScan("qr"),
    read: o=>recognize(o),
    translate: o=>recognize(o,"translate"),
    translateText: o=>translateResult(o),
    qr: o=>recognize(o,"qr"),
    save: o=>save(o),
    move: (o,g)=>move(o,g),
    scale: (o,g)=>resize(o,g),
    copy: o=>copy(o),
    tools: o=>toggleTools(o),
    slide: (_,g)=>slideResult(g),
    swap: ()=>switchResult(),
    menu: (o,g)=>cardMenu(o,g),
    fold: o=>fold(o),
    restore: o=>{ if (o.kind==="mini") showCard(o); },
    back: o=>{ if (o===entry) closeResult(); else if (o.kind==="text") { o.text=null; showCard(o); } }
  };
  const methods={};
  for (const key of Object.keys(actions)) {
    methods["pf2_"+key+":"]=["v24@0:8@16",(self,_orig,sender)=>{
      if (!active || stopped || nativePanel || pending) return;
      guarded(key,()=>{
        if (!usable()) { clearAll(); return; }
        const id=Number(self.tag()), o=id===0?entry:slots.get(id);
        if (!o || !o.root || (id && (phase==="edit" || pref("hide")))) return;
        if (!id && editing && editing.preview && !["slide","swap","copy","back","close","translateText"].includes(key)) return;
        if (id && phase==="menu") {
          if (entry.menuFor!==id || !["copy","save","read","qr","translate","fold","close"].includes(key)) return;
          home();
          if (!slots.has(id) || !o.root) return;
        }
        actions[key](o,sender);
      });
    }];
  }
  const Target=newClass("PFLocalPinFrameTargetV063","UIView",methods);
  const entry=object(0,"off");
  function start() {
    configureDirect();
    home();
    if (pref("direct") && !directOK && !systemOK && !pref("launcher") && !pref("hide"))
      message("Can't select. Turn on Show Clipboard Button.");
  }
  onPrefs(()=>guarded("Settings",()=>{
    const a=previous,b=flags(); previous=b;
    if (!active || stopped) return;
    if (a.direct!==b.direct || a.backTap!==b.backTap) {
      configureDirect();
      home();
      if (!b.hide) {
        if (b.direct && !directOK && !systemOK) message("Screenshot buttons unavailable.");
        else if (b.direct && b.backTap && !systemOK) message("Back Tap screenshots unavailable.");
        else if (a.backTap!==b.backTap && b.backTap && !b.direct) message("Turn on Select After Screenshot too.");
      }
      return;
    }
    if (a.clear!==b.clear) { clearAll(); home(); return; }
    if (a.landscape!==b.landscape) { home(); return; }
    if (a.shot!==b.shot || a.trigger!==b.trigger) { request(a.shot!==b.shot); return; }
    if (a.hide!==b.hide && b.hide) { stopPinTranslations(); resetEntry(); renderCards(); return; }
    if (phase==="launcher" || phase==="off") home();
  }));
  onSwitch(on=>guarded("Toggle",()=>{
    active=!!on; stopped=false; previous=flags(); clearAll();
    if (active) start();
  }));
  onPost("com.apple.springboard.lockstate",()=>guarded("Lock",clearAll));
  function checkDisplay() {
    if (!active || stopped) return;
    guarded("Display",()=>{
      if (pending) {
        if (!usable(true)) clearAll();
        return;
      }
      if (phase==="off" && !slots.size) {
        if (pref("launcher") && !pref("hide") && usable()) home();
        return;
      }
      if (!usable()) { clearAll(); return; }
      const scene=sceneNow(),g=scene && geometry(scene);
      if (!g || !currentScene || !scene.isEqual_(currentScene)) { clearAll(); return; }
      if (changed(g)) { home(); return; }
      if (editing && editing.idle) {
        const left=editing.idle-Date.now();
        if (left<=0 || left>120000) {
          if (nativePanel || editing.drag || entry.job) adjustIdle(30);
          else home();
        }
      }
    });
  }
  guarded("Startup",start);
  if (!stopped) log("PinFrame 0.6.3 loaded.");
})();
