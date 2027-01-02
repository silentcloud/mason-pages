// Sweep 0.1.2 • App Switcher for iPhone • silentcloud
// Geometry uses window coordinates in points. More than one card can overlap
// the middle of the display, so require a clear winner and a stationary card.
const SweepLogic = (() => {
  function pick(cards, w, h, hit) {
    const ranked = [];
    for (const card of cards) {
      const [x, y, width, height] = card.frame;
      if (![x,y,width,height].every(Number.isFinite) ||
          width < w * .28 || height < h * .32 ||
          width > w * 1.03 || height > h * 1.03 ||
          x > w / 2 || x + width < w / 2 || y > h / 2 || y + height < h / 2) continue;
      const mid=x+width/2;
      ranked.push({ card, mid, dx:Math.abs(mid-w/2) });
    }
    ranked.sort((a,b) => a.dx - b.dx);
    // In the middle of the stack the front card sits slightly to the right.
    // An older card underneath it may be just as close to the midline.
    const front=hit ? ranked.find(r=>r.card===hit) : ranked[0];
    if (!front || front.dx>w*.21) return null;
    if (ranked.some(r=>r!==front && Math.abs(r.mid-front.mid)<w*.045)) return null;
    if (!hit && ranked.length>1 && ranked[1].dx-front.dx<w*.02) return null;
    return front.card;
  }

  function steady(first, second) {
    return !!first && !!second && first.key === second.key &&
      first.frame.every((n,i) => Math.abs(n - second.frame[i]) <= 2);
  }

  function buttonFrame(w, h, insets) {
    const [top, left, bottom, right] = insets || [0,0,0,0];
    const side = 46;
    // On a 440 × 956 display the card ends near y=795 and Handoff starts
    // near y=895. Leave the bottom strip and the home gesture alone.
    if (w <= h) {
      const y = Math.min(h * .884 - side/2, h - Math.max(bottom+31,58) - side);
      return [Math.round((w-side)/2), Math.round(y), side, side];
    }
    // A landscape card leaves little room underneath it. Use the right rail.
    const gap = Math.max(right,12);
    const x = Math.max(left + 6, w - gap - 50);
    return [Math.round(x),Math.round((top+h-bottom-side)/2),side,side];
  }
  return {pick,steady,buttonFrame};
})();

(function sweep() {
  if (typeof newClass !== "function" || typeof onPost !== "function" ||
      typeof hook !== "function" || typeof views !== "function") {
    log("Sweep · Enable Stay without jinsb and inject again.");
    return;
  }
  const CARD = "SBFluidSwitcherItemContainer";
  const Coord = cls("SBMainSwitcherControllerCoordinator");
  const app = cls("UIApplication").sharedApplication();
  const locks = cls("SBLockScreenManager");
  const can = (obj, method) => !!obj && typeof obj.respondsToSelector_ === "function" &&
    !!obj.respondsToSelector_(method);
  const get = (obj, method) => can(obj,method) ? obj.call(method) : null;
  const equal = (a,b) => !!a && !!b && (a === b || (can(a,"isEqual:") && !!a.isEqual_(b)));
  const array = a => Array.isArray(a) ? a : get(a,"allObjects") || get(a,"array");
  const keep = () => ![false,0,"0"].includes(pref("keepCurrent"));
  let enabled = true, session = null, generation = 0;
  const notes = new Set();
  function note(code) {
    if (!notes.has(code)) { notes.add(code); log("Sweep · " + code); }
  }
  function dismiss() {
    ++generation;
    const s = session;
    session = null;
    if (s && s.ui) {
      s.ui.button.setEnabled_(false);
      s.ui.root.removeFromSuperview();
      s.ui = null;
    }
  }
  function safe(where, fn) {
    try { fn(); } catch (_) {
      try { dismiss(); } catch (_) {}
      note(where + " failed. Reopen the App Switcher.");
    }
  }
  function later(s, delay, fn) {
    after(delay, () => {
      if (enabled && s === session) safe("Update", () => fn(s));
    });
  }

  function unlocked() {
    if (!enabled || !app.isProtectedDataAvailable()) return false;
    const lock = get(locks,"sharedInstance");
    return can(lock,"isUILocked") && !lock.isUILocked();
  }
  function coordinator() {
    return get(Coord,"sharedInstanceIfExists") || get(Coord,"sharedInstance");
  }
  function visible(control) {
    return !!get(control,"isMainSwitcherVisible") && !get(control,"isInAnyPeekState") &&
      !get(control,"isOnExtendedDisplay") && unlocked();
  }
  function windowFor(control) {
    return get(control,"switcherWindow") ||
      get(get(get(control,"switcherViewController"),"viewIfLoaded"),"window");
  }
  function live(s) {
    if (s !== session || !visible(s.control) || s.win.isHidden() || s.win.alpha() < .1) return false;
    return equal(s.win,windowFor(s.control));
  }
  function current(s) {
    if (!live(s)) {
      if (s === session) dismiss();
      return false;
    }
    return true;
  }
  function bounds(win) {
    const b = win.bounds();
    return Array.isArray(b) && b[2] > 0 && b[3] > 0 ? b : null;
  }
  function recent(s) {
    const rows = array(get(s.coordinator,"recentAppLayouts"));
    if (!Array.isArray(rows)) throw Error("No recent list");
    return rows;
  }

  // Match every item in a layout. Do not make up identities from a title,
  // an array index, the last foreground app, or a partially readable group.
  function record(layout) {
    if (!layout || get(layout,"isHidden") || get(layout,"isAppLibrary")) return null;
    const items = array(get(layout,"allItems"));
    if (!Array.isArray(items) || !items.length) return null;
    const ids = new Set();
    for (const item of items) {
      if (get(item,"isHomeScreenDisplayItem") || get(item,"isAppLibraryDisplayItem")) return null;
      const id = get(item,"bundleIdentifier");
      if (typeof id !== "string" || !/^[a-z0-9][a-z0-9._-]*$/i.test(id) ||
          id.toLowerCase() === "com.apple.springboard") return null;
      ids.add(id);
    }
    const list = Array.from(ids).sort();
    return {layout,items,ids:list,key:JSON.stringify(list)};
  }

  function moving(v) {
    return get(v,"isTracking") || get(v,"isDragging") || get(v,"isDecelerating");
  }
  // Bundle IDs protect every window of an app. For activation, also match
  // the specific scene that was in the middle when the user tapped.
  function sceneKey(row) {
    const ids=row.items.map(item=>get(item,"uniqueIdentifier"));
    return ids.every(id=>typeof id==="string" && id.length) ? JSON.stringify(ids.sort()) : null;
  }
  function sameCard(a,b) {
    if (!a || !b || a.key!==b.key) return false;
    const ax=a.scene, bx=b.scene;
    return ax || bx ? ax===bx : equal(a.layout,b.layout);
  }
  function matches(card,row) {
    return !!row && row.key===card.key &&
      sameCard(card,{key:row.key,layout:row.layout,scene:sceneKey(row)});
  }
  function locate(list,row) {
    // Removing oldest first usually leaves the lower indices unchanged.
    if (equal(list[row.index],row.layout)) return list[row.index];
    return list.find(v=>equal(v,row.layout));
  }
  function retained(list,chosen) {
    const layout=locate(list,chosen);
    if (layout && matches(chosen,record(layout))) return true;
    return !!chosen.scene && list.some(v=>v!==layout && matches(chosen,record(v)));
  }
  function location(v,win) {
    const b = bounds(v);
    return b && v.convertRect_toView_(b,win);
  }
  function pageRect(v,win) {
    const page=get(v,"_pageView");
    return (page && equal(page.window(),win) && location(page,win)) || location(v,win);
  }
  function hitCard(win,bounds) {
    if (!can(win,"hitTest:withEvent:")) return null;
    const [x,y,w,h]=bounds;
    let hit=win.hitTest_withEvent_([x+w/2,y+h/2],null);
    const kind=cls(CARD);
    for (let d=0; hit && d<36; d++,hit=get(hit,"superview")) {
      if (hit.isKindOfClass_(kind)) return hit;
    }
    return null;
  }
  function center(s) {
    const b = bounds(s.win);
    if (!b) return null;
    const [ox,oy,w,h] = b;
    const candidates = [];
    for (const v of views(CARD)) {
      if (!equal(v.window(),s.win) || v.isHidden() || v.alpha() < .1) continue;
      const r=pageRect(v,s.win);
      if (r) candidates.push({v,frame:[r[0]-ox,r[1]-oy,r[2],r[3]]});
    }
    const hit=hitCard(s.win,b);
    const front=hit && candidates.find(c=>equal(c.v,hit));
    if (hit && !front) return null;
    const card = SweepLogic.pick(candidates,w,h,front);
    if (!card || get(card.v,"isDeceleratingTowardsKillZone")) return null;
    for (let v=card.v,d=0; v && d<24 && !equal(v,s.win); v=get(v,"superview"),d++) {
      if (moving(v) || get(v,"isHidden") || (can(v,"alpha") && v.alpha()<.1)) return null;
    }
    const item = record(get(card.v,"appLayout"));
    return item && {key:item.key, ids:item.ids, layout:item.layout, scene:sceneKey(item),
      frame:card.frame, view:card.v};
  }

  function tapState(s, mode) {
    if (!s.ui) return;
    const ui=s.ui, enabled=mode==="ready" || mode==="press", down=mode==="press";
    if (mode===ui.mode) return;
    ui.mode=mode;
    const k=down ? .94 : 1;
    ui.root.setTransform_([k,0,0,k,0,0]);
    ui.root.setAlpha_(down ? 1 : enabled ? .92 : mode==="busy" ? .72 : .46);
    if (!!ui.enabled !== enabled || ui.enabled===undefined) {
      ui.enabled=enabled;
      ui.button.setEnabled_(enabled);
      ui.root.setUserInteractionEnabled_(enabled);
    }
  }
  function press(sender,down) {
    const s=session;
    if (s && s.ui && s.ui.enabled && !s.busy && equal(s.ui.button,sender))
      tapState(s,down ? "press" : "ready");
  }
  const Target = newClass("SCSweepActionV012","NSObject",{
    "scSweepDown:":["v24@0:8@16",(_self,_orig,sender) => safe("Press",()=>press(sender,true))],
    "scSweepUp:":["v24@0:8@16",(_self,_orig,sender) => safe("Release",()=>press(sender,false))],
    "scSweepTap:":["v24@0:8@16",(_self,_orig,sender) => {
      safe("Tap",() => {
        const s=session;
        if (!s || !s.ui || !s.ui.enabled || s.busy || !equal(s.ui.button,sender) || !current(s)) return;
        press(sender,false);
        if (moving(s.scroll)) { dim(s); return; }
        start(s);
      });
    }]
  });
  const target = Target.alloc().init();
  const colors = cls("UIColor");
  const titleFor = s => s.protect ? "Close Others" : "Close All";
  function caption(s,title,icon) {
    const ui=s.ui, b=ui.button;
    if (ui.title===title && ui.icon===icon) return;
    const image=cls("UIImage"), symbol=cls("UIImageSymbolConfiguration");
    const style=can(symbol,"configurationWithPointSize:weight:") ?
      symbol.configurationWithPointSize_weight_(18,6) : null;
    const glyph=style && can(image,"systemImageNamed:withConfiguration:") ?
      image.systemImageNamed_withConfiguration_(icon,style) : image.systemImageNamed_(icon);
    if (ui.glass) {
      ui.glass.setImage_(glyph);
      b.setConfiguration_(ui.glass);
    } else {
      b.setImage_forState_(glyph,0);
    }
    b.setAccessibilityLabel_(title);
    b.setAccessibilityHint_(s.busy ? "" : s.protect ?
      "Closes the other cards and returns to the centered app." :
      "Closes all app cards, including the centered one.");
    ui.title=title;
    ui.icon=icon;
  }
  function mount(s,frame) {
    const [, ,w,h]=frame, box=[0,0,w,h];
    const root=cls("UIView").alloc().initWithFrame_(frame);
    const button=cls("UIButton").alloc().initWithFrame_(box);
    const config=cls("UIButtonConfiguration");
    let glass=null;
    // UIKit supplies the highlight, contrast and glass refraction. A material
    // blur keeps the same footprint on hosts without the glass configuration.
    if (can(config,"glassButtonConfiguration") && can(button,"setConfiguration:")) {
      try {
        glass=config.glassButtonConfiguration();
        glass.setBaseForegroundColor_(colors.labelColor());
        glass.setContentInsets_([0,0,0,0]);
        glass.setCornerStyle_(4);
      } catch (_) { glass=null; }
    }
    if (!glass) {
      const blur=cls("UIBlurEffect").effectWithStyle_(12);
      const backdrop=cls("UIVisualEffectView").alloc().initWithEffect_(blur);
      backdrop.setFrame_(box);
      backdrop.setClipsToBounds_(true);
      backdrop.layer().setCornerRadius_(h/2);
      backdrop.setUserInteractionEnabled_(false);
      root.addSubview_(backdrop);
    }
    button.setExclusiveTouch_(true);
    button.setTintColor_(colors.labelColor());
    button.setAccessibilityIdentifier_("io.github.silentcloud.sweep.action");
    button.addTarget_action_forControlEvents_(target,"scSweepDown:",1|16);
    button.addTarget_action_forControlEvents_(target,"scSweepUp:",32|128|256);
    button.addTarget_action_forControlEvents_(target,"scSweepTap:",64);
    root.addSubview_(button);
    s.ui={root,button,glass,frame};
    tapState(s,"dim");
    caption(s,titleFor(s),"xmark");
    s.win.addSubview_(root);
  }
  function dim(s) {
    s.checkAgain=true;
    s.focus=null;
    tapState(s,"dim");
  }
  function stationary(s,focus) {
    const v=focus.view;
    if (!equal(v.window(),s.win) || v.isHidden() || moving(v)) return false;
    const r=pageRect(v,s.win);
    return !!r && r.every((n,i)=>Math.abs(n-focus.absolute[i])<=2);
  }
  function arm(s,focus) {
    // Check the same visible view a second time without scanning every window.
    // The full independent check still runs at tap time.
    tapState(s,"dim");
    later(s,.035,()=>{
      if (s.busy || !s.ui || s.focus!==focus || !current(s)) return;
      if (moving(s.scroll) || !stationary(s,focus) ||
          !matches(focus,record(get(focus.view,"appLayout")))) { dim(s); return; }
      const b=bounds(s.win),hit=b && hitCard(s.win,b);
      if (!b || (hit && !equal(hit,focus.view))) { dim(s); return; }
      tapState(s,"ready");
    });
  }
  function targets(s,layouts,chosen,preview=false) {
    const saved=new Set(chosen ? chosen.ids : []);
    const queue=[];
    let found=!chosen;
    for (let index=0;index<layouts.length;index++) {
      const row=record(layouts[index]);
      if (!row) continue;
      if (!found && matches(chosen,row)) { chosen.index=index; found=true; }
      if ((s.byLayout || row.items.length===1) && !row.ids.some(id=>saved.has(id))) {
        if (!preview) { row.index=index; row.scene=sceneKey(row); }
        queue.push(row);
      }
      // To light the button we only need proof that at least one card can close.
      if (preview && found && queue.length) break;
    }
    return found ? {saved,queue} : null;
  }
  function render(s,force=false) {
    if (s.busy || !current(s)) return;
    const b=bounds(s.win);
    if (!b) { dismiss(); return; }
    if (moving(s.scroll)) { dim(s); return; }
    if (s.focus && !stationary(s,s.focus)) dim(s);
    // A cheap movement check runs only while the switcher is visible.
    // Scan card views again only when they change or a tap is being verified.
    if (!force && !s.checkAgain && s.width===b[2] && s.height===b[3] && ++s.cycle<4) return;
    s.cycle=0;
    const list=recent(s);
    const frame=SweepLogic.buttonFrame(b[2],b[3],get(s.win,"safeAreaInsets"));
    frame[0]+=b[0]; frame[1]+=b[1];
    const same=s.ui && frame.every((n,i)=>s.ui.frame[i]===n) && equal(s.ui.root.superview(),s.win);
    if (!force && !s.checkAgain && s.count===list.length && same) return;
    s.count=list.length; s.width=b[2]; s.height=b[3]; s.checkAgain=false;
    if (!same && s.ui) { s.ui.root.removeFromSuperview(); s.ui=null; }
    if (list.length <= (s.protect ? 1 : 0)) {
      if (s.ui) { s.ui.root.removeFromSuperview(); s.ui=null; }
      s.focus=null;
      return;
    }
    const focus=s.protect ? center(s) : null;
    if (focus) {
      focus.absolute=focus.frame.slice();
      focus.absolute[0]+=b[0]; focus.absolute[1]+=b[1];
    }
    s.focus=focus;
    const plan=s.protect && !focus ? null : targets(s,list,focus,true);
    if (plan && !plan.queue.length) {
      if (s.ui) { s.ui.root.removeFromSuperview(); s.ui=null; }
      return;
    }
    if (!s.ui) mount(s,frame);
    if (!plan) {
      dim(s);
      s.deferScan=++s.misses>3;
      if (s.misses===8) note(focus ? "The centered window is missing from Recents." :
        "Waiting for an identifiable center card.");
      return;
    }
    s.misses=0;
    if (focus) arm(s,focus);
    else if (s.ui.mode!=="press") tapState(s,"ready");
  }
  function showResult(s,title,icon) {
    if (!current(s)) return;
    caption(s,title,icon);
    later(s,.8,() => {
      if (!current(s)) return;
      s.busy=false;
      dim(s);
      caption(s,titleFor(s),"xmark");
      render(s,true);
    });
  }
  function retry(s) {
    showResult(s,"Try Again","arrow.clockwise");
  }
  function feedback() {
    try {
      const haptic = cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(0);
      haptic.impactOccurred();
    } catch (_) {}
  }
  function start(s) {
    if (keep() !== s.protect) { reset(); return; }
    s.busy=true;
    tapState(s,"busy");
    if (!s.protect) { plan(s,null); return; }
    const first = center(s);
    if (!first || moving(s.scroll)) { retry(s); return; }
    later(s,.055,() => {
      if (!current(s)) return;
      const second=center(s);
      if (moving(s.scroll) || !sameCard(first,second) || !SweepLogic.steady(first,second)) {
        retry(s); return;
      }
      plan(s,first);
    });
  }
  function plan(s,chosen) {
    if (s.protect !== keep() || (!!chosen !== s.protect)) { reset(); return; }
    const action=targets(s,recent(s),chosen);
    if (!action) { retry(s); return; }
    // Freeze the selection before removing the first card. Later movements
    // must never turn another app into the protected app.
    const {saved,queue}=action;
    if (!queue.length) { showResult(s,"Nothing to Close","checkmark"); return; }
    feedback();
    caption(s,"Closing…","ellipsis");
    batch(s,queue,saved,chosen);
  }

  function batch(s,queue,saved,chosen) {
    if (!current(s)) return;
    if (s.protect !== keep()) { reset(); return; }
    if (get(s.scroll,"isTracking") || get(s.scroll,"isDragging")) { retry(s); return; }
    // Oldest first. Revalidate the original layouts, never enqueue new ones.
    // Leave a run loop turn for SpringBoard between small groups.
    for (let n=0; n<3 && queue.length; n++) {
      const available=recent(s);
      if (!available.length) { queue.length=0; break; }
      if (chosen && !retained(available,chosen)) { retry(s); return; }
      const row = queue.pop();
      const match=locate(available,row);
      if (!match) continue;
      const checked = record(match);
      if (!matches(row,checked) || checked.ids.some(id => saved.has(id))) continue;
      if (!current(s)) return;
      if (s.byLayout) {
        s.coordinator.call("_removeAppLayout:forReason:",match,1);
      } else if (checked.items.length === 1) {
        s.coordinator.call("deleteAppLayoutForDisplayItem:",checked.items[0]);
      }
      if (s !== session) return;
    }
    if (queue.length) { later(s,.035,() => batch(s,queue,saved,chosen)); return; }
    later(s,.24,() => finish(s,saved,chosen,0));
  }

  function complete(s) {
    s.busy=false;
    s.finished=true;
    s.focus=null;
    if (s.ui) { s.ui.root.removeFromSuperview(); s.ui=null; }
  }

  // A Home request can be accepted while the empty switcher stays on screen.
  // Only the same, still empty switcher can receive one background dismissal.
  function dismissEmpty(s) {
    if (!current(s) || moving(s.scroll) || keep()!==s.protect || recent(s).some(record)) return;
    const host=s.control,content=get(host,"contentViewController");
    const tap="handleTapOutsideContentToDismissCurrentMode";
    if (can(content,tap)) {
      try { content.call(tap); return; } catch (_) {}
    }
    if (!current(s)) return;
    const close="dismissMainSwitcherWithSource:animated:";
    if (can(host,close) && host.call(close,0,true)) return;
    note("Home transition unavailable. Tap the switcher background to exit.");
  }

  function goHome(s) {
    if (!current(s) || keep()!==s.protect || moving(s.scroll)) return;
    complete(s);
    const home="activateHomeScreenWithSource:animated:";
    if (can(s.control,home)) {
      try {
        if (s.control.call(home,0,true)) {
          if (s===session) later(s,.55,()=>dismissEmpty(s));
          return;
        }
      } catch (_) {}
    }
    dismissEmpty(s);
  }

  function canSelect(receiver,card) {
    const test="canSelectContainer:numberOfTaps:";
    return !can(receiver,test) || !!receiver.call(test,card,1);
  }

  // A lone entry can survive in Recents after its entire view disappeared.
  // If the switcher cannot restore it, escape the blank screen without
  // removing that entry. A visible card or a different session cancels this.
  function recoverBlank(s,chosen) {
    if (!current(s) || !keep() || moving(s.scroll)) return;
    const list=recent(s);
    if (list.length && (list.length!==1 || !retained(list,chosen))) return;
    if (hitCard(s.win,s.win.bounds())) return;
    if (views(CARD).some(v=>equal(v.window(),s.win) && !v.isHidden() && v.alpha()>.1)) return;
    note("No card returned. Leaving the empty switcher.");
    goHome(s);
  }

  // The last removal can finish before the switcher has rebuilt its views.
  // Recheck briefly, without repeating any removal or selection request.
  function finish(s,saved,chosen,attempt) {
    if (!current(s)) return;
    if (s.protect !== keep()) { reset(); return; }
    if (get(s.scroll,"isTracking") || get(s.scroll,"isDragging")) { retry(s); return; }
    const wait = () => later(s,.095,() => finish(s,saved,chosen,attempt+1));
    const layouts=recent(s), remaining=layouts.map(record).filter(Boolean);
    if (remaining.some(row=>!row.ids.some(id=>saved.has(id)))) {
      if (attempt<2) { wait(); return; }
      showResult(s,"Apps Remain","info.circle");
      return;
    }
    if (!chosen || !layouts.length) {
      if ((chosen || moving(s.scroll)) && attempt<3) { wait(); return; }
      if (moving(s.scroll)) { complete(s); return; }
      goHome(s); return;
    }
    const retainedRow=remaining.find(row=>matches(chosen,row));
    if (!retainedRow) {
      complete(s); return;
    }
    const focus=moving(s.scroll) ? null : center(s);
    if (focus && !sameCard(chosen,focus)) { complete(s); return; }
    const card=focus && focus.view;
    const delegate=get(card,"delegate"), content=get(s.control,"contentViewController");
    const select="didSelectContainer:modifierFlags:";
    const receiver=can(delegate,select) ? delegate : content;
    if (!card || !can(receiver,select) ||
        (can(card,"isSelectable") && !card.isSelectable()) || !canSelect(delegate,card) ||
        (receiver!==delegate && !canSelect(receiver,card))) {
      if (attempt<4) { wait(); return; }
      // Sometimes the last thumbnail disappears while its layout remains.
      // Only the one exact retained layout may be brought back, never a
      // different scene, a refused selection, or an app looked up by name.
      const bring="switcherContentController:bringAppLayoutToFront:";
      if (!card && layouts.length===1 && !moving(s.scroll) && current(s) && keep() &&
          !hitCard(s.win,s.win.bounds()) && retained(recent(s),chosen)) {
        complete(s);
        if (content && can(s.coordinator,bring)) {
          try { s.coordinator.call(bring,content,retainedRow.layout); } catch (_) {}
        }
        if (s===session) later(s,.45,()=>recoverBlank(s,chosen));
        return;
      }
      note("Card selection unavailable. Tap the retained card to return.");
      complete(s); return;
    }
    // Use the normal tap path on the live card. It may synchronously dismiss
    // the switcher. Never open an app by bundle ID after the user leaves.
    if (!current(s) || !keep()) return;
    complete(s);
    receiver.call(select,card,0);
  }

  function watch(s) {
    if (s.finished || s.busy) {
      if (!current(s)) return;
    } else render(s);
    if (s!==session) return;
    const delay=s.finished || s.busy || s.deferScan ? .38 : s.checkAgain ? .075 : .12;
    s.deferScan=false;
    later(s,delay,watch);
  }
  function open(control) {
    if (!enabled || session) return;
    const host = coordinator();
    if (!host) return;
    const c = control || get(host,"_defaultSwitcherController") ||
      get(app,"_switcherController") || get(host,"_activeDisplaySwitcherController");
    if (!visible(c)) return !!control && !get(c,"isOnExtendedDisplay") && unlocked();
    const win = windowFor(c);
    if (!win || win.isHidden() || win.alpha()<.1 || !bounds(win)) return true;
    const byLayout = can(host,"_removeAppLayout:forReason:");
    if (!can(host,"recentAppLayouts") || (!byLayout && !can(host,"deleteAppLayoutForDisplayItem:"))) {
      note("Card removal unavailable on this version of iOS.");
      return;
    }
    const content=get(c,"contentViewController");
    const scroll=get(content,"switcherScrollView") || get(content,"scrollView");
    session = {control:c,coordinator:host,win,scroll,protect:keep(),byLayout,busy:false,
      finished:false,ui:null,focus:null,checkAgain:true,cycle:0,misses:0};
    watch(session);
  }
  function schedule(control) {
    const ticket=++generation;
    // The transition can finish before its window attaches or fades in.
    // A new transition or lock invalidates all pending attempts.
    function check(attempt) {
      if (!enabled || ticket!==generation || session) return;
      safe("Open",()=>{
        if (open(control) && attempt<3) after(.08*(attempt+1),()=>check(attempt+1));
      });
    }
    after(.055,()=>check(0));
  }
  function reset() {
    dismiss();
    if (enabled) schedule(null);
  }

  if (!Coord || !cls(CARD) || (typeof device !== "undefined" && device.duo) ||
      get(get(cls("UIDevice"),"currentDevice"),"userInterfaceIdiom") === 1) {
    note("Requires a single-screen iPhone and the main App Switcher.");
    return;
  }
  // Use the real switcher window. No transparent full-screen window and no
  // gesture recognizers on cards. Normal swipes and long presses stay intact.
  const controllerClass="SBSwitcherController";
  function observe(event,fn) {
    const sel="layoutStateTransitionCoordinator:transitionDid"+event+"WithTransitionContext:";
    const c=cls(controllerClass);
    if (!can(c,"instancesRespondToSelector:") || !c.instancesRespondToSelector_(sel)) return false;
    try {
      return !!hook(controllerClass,sel,(self,orig) => {
        if (event==="Begin") safe("Transition",()=>fn(self));
        const value=orig();
        if (event==="End") safe("Transition",()=>fn(self));
        return value;
      });
    } catch (_) { return false; }
  }
  const begin = observe("Begin",c => {
    if (!session || equal(c,session.control)) dismiss();
  });
  const end = observe("End",c => {
    if (!enabled || get(c,"isOnExtendedDisplay")) return;
    if (session && !live(session)) dismiss();
    if (!session) schedule(c);
  });
  if (!begin || !end) {
    // Compatibility path only. No hierarchy scans while idle.
    every(.35,() => {
      if (!enabled || session) return;
      safe("Visibility",() => {
        const host=coordinator();
        if (!can(host,"isAnySwitcherVisible") || host.isAnySwitcherVisible()) open(null);
      });
    });
  }
  onSwitch(on => safe("Switch",() => { enabled=!!on; reset(); }));
  onPrefs(() => safe("Settings",reset));
  onPost("com.apple.springboard.lockstate",() => safe("Lock",reset));
  schedule(null);
  log("Sweep 0.1.2 ready · " + (begin && end ? "transitions" : "compatibility mode"));
})();
