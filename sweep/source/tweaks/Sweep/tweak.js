// Sweep 0.1.5 • App Switcher for iPhone • silentcloud
// Window coordinates are in points. Geometry is the fallback for switchers
// that do not expose their own centered card.
const SweepLogic = (() => {
  function pick(cards, w, h, hit) {
    const ranked = [], edges = [];
    for (const card of cards) {
      const [x, y, width, height] = card.frame;
      if (![x,y,width,height].every(Number.isFinite) ||
          width < w * .28 || height < h * .32 ||
          width > w * 1.03 || height > h * 1.03 ||
          y > h / 2 || y + height < h / 2) continue;
      if (x > w / 2) { edges.push(x); continue; }
      if (x + width < w / 2) continue;
      const mid=x+width/2;
      ranked.push({ card, mid, dx:Math.abs(mid-w/2) });
    }
    ranked.sort((a,b) => a.dx - b.dx);
    // A verified hit wins even if two containers have identical bounds.
    if (hit) return ranked.some(r=>r.card===hit && r.dx<=w*.21) ? hit : null;
    if (!ranked.length) return null;
    // In the portrait deck, the next card hides the right edge of the
    // middle one. Measure the exposed strip instead of the full thumbnail.
    const edge=Math.min(w,...edges);
    if (w<h && edge>w*.67 && edge<w*.88) {
      const visible=ranked.filter(({card})=>{
        const [x,,width]=card.frame;
        return width>w*.55 && x+width>edge && Math.abs((x+edge)/2-w/2)<w*.04;
      });
      if (visible.length===1) return visible[0].card;
    }
    const front=ranked[0];
    if (front.dx>w*.21 || ranked.some(r=>r!==front &&
        (Math.abs(r.mid-front.mid)<w*.045 || r.dx-front.dx<w*.02))) return null;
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
  // Optional private interfaces vary by OS release. An unavailable route
  // must not tear down the rest of the switcher.
  function optional(obj,selector,...args) {
    try { return can(obj,selector) ? obj.call(selector,...args) : null; }
    catch (_) { return null; }
  }
  const equal = (a,b) => !!a && !!b && (a === b || (can(a,"isEqual:") && !!a.isEqual_(b)));
  const array = a => Array.isArray(a) ? a : get(a,"allObjects") || get(a,"array");
  const keep = () => ![false,0,"0"].includes(pref("keepCurrent"));
  // JinSB text/choice settings cannot represent a set. The switch is an
  // edge-triggered command. Save only selected IDs in one local defaults key.
  const storeKey="io.github.silentcloud.sweep.whitelist.v1";
  const editFlag=()=>[true,1,"1"].includes(pref("editWhitelist"));
  let lastEdit=editFlag(), picker=null, openingPicker=null;
  const validID=id=>typeof id==="string" && /^[a-z0-9][a-z0-9._-]*$/i.test(id) &&
    id.toLowerCase()!=="com.apple.springboard";
  function defaults() {
    const db=get(cls("NSUserDefaults"),"standardUserDefaults");
    if (!can(db,"objectForKey:") || !can(db,"setObject:forKey:")) throw Error("Preferences unavailable");
    return db;
  }
  function readList() {
    const raw=defaults().objectForKey_(storeKey);
    const ids=raw==null ? [] : JSON.parse(raw);
    if (!Array.isArray(ids) || !ids.every(validID)) throw Error("Unreadable whitelist");
    return new Set(ids);
  }
  function writeList(ids) {
    const db=defaults(), value=JSON.stringify(Array.from(ids).sort());
    db.setObject_forKey_(value,storeKey);
    return db.objectForKey_(storeKey)===value;
  }
  const changedSettings=s=>s.protect!==keep() || s.edit!==editFlag();
  function closePicker() {
    openingPicker=null;
    const p=picker;
    picker=null;
    if (!p) return;
    p.win.setHidden_(true);
    optional(p.win,"setRootViewController:",null);
    optional(p.win,"setWindowScene:",null);
  }
  let enabled = true, session = null, generation = 0;
  const notes = new Set();
  function note(code) {
    if (!notes.has(code)) { notes.add(code); log("Sweep · " + code); }
  }
  function dismiss() {
    ++generation;
    closePicker();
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

  const touching=v=>get(v,"isTracking") || get(v,"isDragging");
  function offset(v) {
    const p=get(v,"contentOffset");
    return Array.isArray(p) && p.length===2 && p.every(Number.isFinite) ? p : null;
  }
  const shifted=(a,b)=>!!a!==!!b || (!!a && a.some((n,i)=>Math.abs(n-b[i])>.5));
  // A programmatic snap can keep isDecelerating set at rest. Compare the
  // actual offset across samples, but never arm under an active finger.
  function moving(v) {
    return touching(v) || (get(v,"isDecelerating") && !offset(v));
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
  // Resolve the index against the deck's own display order. Recents may
  // contain hidden layouts and can be ordered differently.
  function deckLayout(content) {
    const personality=optional(content,"personality");
    const root=optional(personality,"rootModifier") || personality;
    if (!root) return null;
    const selector="_indexOfCurrentCenteredCard";
    let deck=optional(root,"floorModifier");
    if (!can(deck,selector)) deck=optional(root,"multitaskingModifier");
    if (!can(deck,selector)) {
      deck=root;
      for (let i=0;deck && i<16 && !can(deck,selector);i++)
        deck=optional(deck,"nextQueryModifier");
    }
    if (!can(deck,selector)) return null;
    const rows=optional(deck,"appLayouts") || optional(content,"appLayouts");
    if (!Array.isArray(rows) || !rows.length) return null;
    const index=optional(deck,selector);
    return Number.isSafeInteger(index) && index>=0 && index<rows.length ? rows[index] : null;
  }
  function candidate(v,s,b) {
    if (!v || !equal(get(v,"window"),s.win) || v.isHidden() || v.alpha()<.1) return null;
    const r=pageRect(v,s.win);
    return r && {v,frame:[r[0]-b[0],r[1]-b[1],r[2],r[3]]};
  }
  function center(s) {
    const b=bounds(s.win);
    if (!b) return null;
    const [ox,oy,w,h]=b, content=get(s.control,"contentViewController");
    const layout=deckLayout(content), row=record(layout);
    if (layout && !row) return null;
    let card,source;
    if (row) {
      const v=optional(content,"_itemContainerForAppLayoutIfExists:",layout);
      const c=candidate(v,s,b);
      if (c && SweepLogic.pick([c],w,h,c) &&
          matches({...row,scene:sceneKey(row)},record(get(v,"appLayout")))) {
        card=c; source="deck";
      }
    }
    if (!card) {
      const cards=views(CARD).map(v=>candidate(v,s,b)).filter(Boolean);
      const lookup=v=>v && cards.find(c=>equal(c.v,v));
      // Some hosts expose the centered index but no container lookup.
      if (row) {
        const wanted={...row,scene:sceneKey(row)};
        const found=cards.filter(c=>matches(wanted,record(get(c.v,"appLayout"))));
        if (found.length===1) card=SweepLogic.pick(found,w,h,found[0]);
        if (card) source="deck";
      }
      if (!card) {
        const hit=hitCard(s.win,b);
        let front=lookup(hit);
        if (hit && !front) return null;
        if (!front && cards.length) {
          const view=optional(content,"viewIfLoaded");
          const point=optional(view,"convertPoint:fromView:",[ox+w/2,oy+h/2],s.win);
          const env=get(get(cards[0].v,"appLayout"),"environment");
          if (Array.isArray(point) && Number.isSafeInteger(env))
            front=lookup(optional(content,"_itemContainerAtLocation:environment:",point,env));
        }
        card=SweepLogic.pick(cards,w,h,front);
        source=hit ? "hit" : front ? "location" : "geometry";
      }
    }
    if (!card || get(card.v,"isDeceleratingTowardsKillZone")) return null;
    for (let v=card.v,d=0; v && d<24 && !equal(v,s.win); v=get(v,"superview"),d++) {
      if (touching(v) || get(v,"isHidden") || (can(v,"alpha") && v.alpha()<.1)) return null;
    }
    const item=record(get(card.v,"appLayout"));
    return item && {key:item.key,ids:item.ids,layout:item.layout,scene:sceneKey(item),
      frame:card.frame,view:card.v,offset:offset(s.scroll),source};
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
  const Target = newClass("SCSweepActionV015","NSObject",{
    "scListSwipe:":["v24@0:8@16",(_self,_orig,sender)=>safe("Whitelist",()=>{
      if (picker && equal(sender,picker.swipe)) closePicker();
    })],
    "scListAction:":["v24@0:8@16",(_self,_orig,sender)=>safe("Whitelist",()=>pickerAction(sender))],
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
  // This temporary non-key window exists only while editing. Keep the
  // switcher control and its destructive actions out of this view hierarchy.
  function pickerScene() {
    const scene=optional(optional(app,"windowSceneManager"),"activeDisplayWindowScene");
    if (scene) return scene;
    const scenes=array(get(app,"connectedScenes")) || [];
    return scenes.find(x=>x.isKindOfClass_(cls("UIWindowScene")) && x.activationState()===0);
  }
  function part(parent,kind,frame,color,radius=0) {
    const v=cls(kind).alloc().initWithFrame_(frame);
    if (color) v.setBackgroundColor_(color);
    if (radius) { v.setClipsToBounds_(true); v.layer().setCornerRadius_(radius); }
    parent.addSubview_(v);
    return v;
  }
  function textView(parent,frame,value,size,color,bold=false) {
    const l=part(parent,"UILabel",frame);
    const font=cls("UIFont");
    l.setFont_(bold?font.boldSystemFontOfSize_(size):font.systemFontOfSize_(size));
    l.setTextColor_(color); l.setText_(value);
    l.setUserInteractionEnabled_(false);
    return l;
  }
  function pickerButton(parent,frame,title,primary) {
    const b=part(parent,"UIButton",frame,primary?colors.systemBlueColor():colors.secondarySystemGroupedBackgroundColor(),19);
    b.setTitle_forState_(title,0);
    b.setTitleColor_forState_(primary?colors.whiteColor():colors.labelColor(),0);
    b.titleLabel().setFont_(cls("UIFont").systemFontOfSize_(16));
    b.addTarget_action_forControlEvents_(target,"scListAction:",64);
    return b;
  }
  function countLabel(p) {
    const n=p.rows.filter(row=>p.draft.has(row.id)).length;
    p.count.setText_(n+" app"+(n===1?"":"s")+" selected");
  }
  function markRow(p,item) {
    const checked=p.draft.has(item.id);
    item.check.setHidden_(!checked);
    item.button.setAccessibilityLabel_(item.label);
    item.button.setAccessibilityValue_(checked?"Selected":"Not selected");
  }
  function pickerAction(sender) {
    const p=picker;
    if (!p || !equal(get(sender,"window"),p.win)) return;
    if (!unlocked() || equal(sender,p.cancel) || equal(sender,p.background)) { closePicker(); return; }
    if (!p.ready) return;
    if (equal(sender,p.save)) {
      try {
        if (writeList(p.draft)) { reset(); return; }
      } catch (_) {}
      p.count.setText_("Could not save. Try again or cancel.");
      return;
    }
    const item=p.visible.get(sender.tag());
    if (!item || !equal(item.button,sender)) return;
    if (p.draft.has(item.id)) p.draft.delete(item.id); else p.draft.add(item.id);
    markRow(p,item); countLabel(p);
  }
  function drawRows(p) {
    // Only materialize a few rows beyond the viewport. Use stable indexes
    // while editing so a checkmark never moves another row under the finger.
    const y=p.scroll.contentOffset()[1], w=p.width;
    if (p.filling || y===p.lastY) return false;
    p.lastY=y;
    const start=Math.max(0,Math.floor(y/56)-4);
    const end=Math.min(p.rows.length,Math.ceil((y+p.height)/56)+4);
    for (const [i,item] of p.visible) {
      if (i<start || i>=end) { item.button.removeFromSuperview(); p.visible.delete(i); }
    }
    const started=Date.now();
    let added=0;
    for (let i=start;i<end;i++) {
      if (p.visible.has(i)) continue;
      // Bound synchronous icon and view work. Re-read the offset after a
      // yield so a fling cannot leave a queue of offscreen icons to draw.
      if (added>=4 || (added && Date.now()-started>=5)) {
        p.filling=true;
        after(.02,()=>safe("Whitelist",()=>{
          if (!pickerLive(p)) return;
          p.filling=false; p.lastY=null;
          drawRows(p);
        }));
        break;
      }
      added++;
      const {id,name,duplicate}=p.rows[i];
      const button=part(p.list,"UIButton",[0,i*56,w,56]);
      button.setTag_(i);
      button.addTarget_action_forControlEvents_(target,"scListAction:",64);
      const icon=part(button,"UIImageView",[14,10,36,36],null,8);
      const image=optional(cls("UIImage"),"_applicationIconImageForBundleIdentifier:format:scale:",id,0,2);
      icon.setImage_(image || cls("UIImage").systemImageNamed_("app"));
      textView(button,[63,duplicate?3:0,w-109,duplicate?29:56],name,17,colors.labelColor());
      if (duplicate) textView(button,[63,29,w-109,21],id,12,colors.secondaryLabelColor());
      const check=part(button,"UIImageView",[w-36,18,21,20]);
      check.setImage_(cls("UIImage").systemImageNamed_("checkmark"));
      check.setTintColor_(colors.systemBlueColor());
      if (i+1<p.rows.length) part(button,"UIView",[63,55.5,w-63,.5],colors.separatorColor()).setUserInteractionEnabled_(false);
      const item={id,button,check,label:duplicate?name+", "+id:name};
      p.visible.set(i,item);
      markRow(p,item);
    }
    return true;
  }
  function pickerLive(p) {
    if (p!==picker) return false;
    if (unlocked() && !p.win.isHidden() && equal(pickerScene(),p.scene) &&
        p.scene.coordinateSpace().bounds().every((n,i)=>n===p.frame[i])) return true;
    closePicker();
    return false;
  }
  function pickerTick(p) {
    if (!pickerLive(p)) return;
    const scrolled=p.ready && drawRows(p);
    after(!p.ready ? .24 : scrolled ? .08 : .18,()=>safe("Whitelist",()=>pickerTick(p)));
  }
  function loadPicker(p) {
    const controller=get(cls("SBApplicationController"),"sharedInstance");
    const icons=get(cls("SBIconController"),"sharedInstance");
    const hidden=new Set(array(optional(icons,"hiddenAppBundleIdentifiers")) || []);
    const installed=array(optional(controller,"allInstalledApplications")) ||
      array(optional(controller,"allApplications")) || [];
    const names=new Map(), recentIDs=new Set();
    const recent=array(optional(coordinator(),"recentAppLayouts")) || [];
    // Treat installed applications and the Recents fallback alike. All
    // platform lookups share one per-turn budget and one outstanding job.
    const extra=[];
    let i=0,j=0,k=0;
    function collect() {
      if (!pickerLive(p)) return;
      const started=Date.now();
      for (let n=0;n<14 && (!n || Date.now()-started<5);n++) {
        if (i<recent.length) {
          const r=record(recent[i++]);
          if (r) for (const id of r.ids) if (!recentIDs.has(id)) {
            recentIDs.add(id); extra.push(id);
          }
        } else if (j<installed.length) {
          const a=installed[j++], id=optional(a,"bundleIdentifier");
          if (!validID(id) || hidden.has(id)) continue;
          if (optional(a,"hasHiddenTag") || optional(a,"isInternalApplication") ||
              optional(a,"isUninstalled") || optional(a,"isAppClip")) { hidden.add(id); continue; }
          const name=optional(a,"displayName");
          if (typeof name==="string" && name.trim()) names.set(id,name.trim());
        } else if (k<extra.length) {
          const id=extra[k++];
          if (hidden.has(id) || names.has(id)) continue;
          const a=optional(controller,"applicationWithBundleIdentifier:",id);
          if (!optional(a,"hasHiddenTag") && !optional(a,"isInternalApplication")) {
            const name=optional(a,"displayName");
            names.set(id,typeof name==="string" && name.trim() ? name.trim() : id);
          }
        } else break;
      }
      if (i<recent.length || j<installed.length || k<extra.length) {
        after(.02,()=>safe("App list",collect)); return;
      }
      const seen=new Set(), duplicates=new Set();
      for (const [id,name] of names) {
        if (hidden.has(id)) continue;
        if (seen.has(name)) duplicates.add(name);
        seen.add(name); p.rows.push({id,name});
      }
      for (const row of p.rows) row.duplicate=duplicates.has(row.name);
      const rank=r=>p.draft.has(r.id)?0:1;
      p.rows.sort((a,b)=>rank(a)-rank(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      if (!p.rows.length) { p.failed=true; p.count.setText_("No apps available. Cancel and try again."); return; }
      const height=p.rows.length*56;
      p.list=part(p.scroll,"UIView",[0,0,p.width,height],colors.secondarySystemGroupedBackgroundColor(),19);
      p.scroll.setContentSize_([p.width,height+36]);
      countLabel(p); drawRows(p);
      p.ready=true; p.save.setEnabled_(true);
    }
    collect();
  }
  function requestPicker() {
    // The settings host can deliver another change before this window
    // attaches. Keep one pending request and one live draft, in either direction.
    if (openingPicker || (picker && !picker.failed && pickerLive(picker))) return;
    dismiss();
    const ticket=openingPicker={};
    const delays=[.06,.09,.18,.32,.5];
    function attempt(i) {
      after(delays[i],()=>safe("Whitelist",()=>{
        if (ticket!==openingPicker) return;
        if (!unlocked()) { openingPicker=null; return; }
        const scene=pickerScene(), frame=scene && bounds(optional(scene,"coordinateSpace"));
        if (!frame && i+1<delays.length) { attempt(i+1); return; }
        openingPicker=null;
        if (!frame) { note("No display for the whitelist. Toggle Edit Whitelist again."); return; }
        const p=editList(scene,frame);
        // Let the loading shell draw first. A display can disappear between
        // scene lookup and attachment, but a cancelled draft must stay closed.
        after(.04,()=>safe("App list",()=>{
          if (p!==picker) return;
          if (!pickerLive(p)) {
            if (unlocked() && i+1<delays.length) { openingPicker=ticket; attempt(i+1); }
            else note("Whitelist window unavailable. Toggle Edit Whitelist again.");
            return;
          }
          loadPicker(p);
          if (picker===p) pickerTick(p);
        }));
      }));
    }
    attempt(0);
  }
  function editList(scene,frame) {
    const [,,w,h]=frame, top=Math.round(h*(h>w ? .14 : .05));
    const draft=readList();
    const win=cls("UIWindow").alloc().initWithWindowScene_(scene);
    const p=picker={win,scene,frame,rows:[],draft,visible:new Map(),width:w-34,height:h-top-95};
    win.setHidden_(true); win.setFrame_(frame);
    win.setWindowLevel_(1108); win.setBackgroundColor_(colors.clearColor());
    const host=cls("UIViewController").alloc().init();
    win.setRootViewController_(host);
    const root=host.view();
    root.setBackgroundColor_(colors.colorWithRed_green_blue_alpha_(0,0,0,.36));
    p.background=part(root,"UIButton",[0,0,w,top]);
    p.background.setAccessibilityLabel_("Cancel");
    p.background.addTarget_action_forControlEvents_(target,"scListAction:",64);
    const panel=part(root,"UIView",[0,top,w,h-top+36],colors.systemGroupedBackgroundColor(),32);
    const handle=part(panel,"UIView",[0,0,w,62]);
    part(handle,"UIView",[(w-36)/2,8,36,5],colors.systemGray3Color(),2.5);
    const swipe=cls("UISwipeGestureRecognizer");
    if (swipe) {
      p.swipe=swipe.alloc().initWithTarget_action_(target,"scListSwipe:");
      p.swipe.setDirection_(8);
      handle.addGestureRecognizer_(p.swipe);
    }
    textView(panel,[91,19,w-182,41],"Whitelist",18,colors.labelColor(),true).setTextAlignment_(1);
    p.cancel=pickerButton(panel,[14,21,78,38],"Cancel",false);
    p.save=pickerButton(panel,[w-80,21,66,38],"Save",true);
    p.save.setEnabled_(false);
    p.count=textView(panel,[31,64,w-52,28],"Loading apps…",14,colors.secondaryLabelColor());
    p.scroll=part(panel,"UIScrollView",[17,95,p.width,p.height]);
    p.scroll.setAlwaysBounceVertical_(true);
    win.setHidden_(false);
    return p;
  }

  const titleFor = s => s.protect || s.whitelist.size ? "Close Others" : "Close All";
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
    b.setAccessibilityHint_(s.busy ? "" : (s.whitelist.size ? "Keeps whitelisted apps. " : "") +
      (s.protect ? "Closes eligible cards and returns to the centered app." :
        "Closes eligible cards and returns to the Home Screen."));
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
  // Keep checking for movement, but stop walking every window on every tick
  // when iOS cannot identify the center. Changes bypass the backoff.
  function miss(s) {
    dim(s);
    s.misses=Math.min(8,s.misses+1);
    s.skip=s.misses<4 ? 0 : s.misses<6 ? 1 : s.misses<8 ? 3 : 7;
  }
  function stationary(s,focus) {
    const v=focus.view;
    if (shifted(focus.offset,offset(s.scroll)) || !equal(v.window(),s.win) ||
        v.isHidden() || touching(v)) return false;
    const r=pageRect(v,s.win);
    return !!r && r.every((n,i)=>Math.abs(n-focus.absolute[i])<=2);
  }
  function arm(s,focus) {
    // Check the same visible view a second time without scanning every window.
    // The full independent check still runs at tap time.
    tapState(s,"dim");
    later(s,get(s.scroll,"isDecelerating") ? .085 : .035,()=>{
      if (s.busy || !s.ui || s.focus!==focus || !current(s)) return;
      if (moving(s.scroll)) { dim(s); return; }
      if (!stationary(s,focus) ||
          !matches(focus,record(get(focus.view,"appLayout")))) { miss(s); return; }
      if (focus.source==="deck") {
        const row=record(deckLayout(get(s.control,"contentViewController")));
        if (!matches(focus,row)) { miss(s); return; }
      } else if (focus.source==="hit") {
        const b=bounds(s.win);
        if (!b || !equal(hitCard(s.win,b),focus.view)) { miss(s); return; }
      }
      s.misses=s.skip=0;
      tapState(s,"ready");
    });
  }
  function targets(s,layouts,chosen,preview=false) {
    const saved=new Set(s.whitelist);
    if (chosen) for (const id of chosen.ids) saved.add(id);
    const queue=[];
    let found=!chosen;
    if (chosen && !preview) chosen.single=chosen.ids.length===1;
    for (let index=0;index<layouts.length;index++) {
      const row=record(layouts[index]);
      if (!row) continue;
      const isChosen=!found && matches(chosen,row);
      if (isChosen) { chosen.index=index; found=true; }
      const protectedRow=row.ids.some(id=>saved.has(id));
      if (!preview && chosen && row.ids.some(id=>chosen.ids.includes(id)) &&
          (!isChosen || row.items.length!==1)) chosen.single=false;
      if ((s.byLayout || row.items.length===1) && !protectedRow) {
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
    const pos=offset(s.scroll), changed=shifted(s.lastOffset,pos);
    s.lastOffset=pos;
    const inMotion=moving(s.scroll);
    const resized=s.width!==b[2] || s.height!==b[3];
    if (force || inMotion || changed || resized) {
      s.calm=s.skip=s.misses=0;
      s.checkAgain=true;
    }
    if (inMotion || (changed && s.ui)) { dim(s); return; }
    if (s.skip>0) { s.skip--; return; }
    if (s.focus && !stationary(s,s.focus)) { s.calm=0; dim(s); }
    // A cheap movement check runs only while the switcher is visible.
    // Scan card views again only when they change or a tap is being verified.
    if (!s.checkAgain) {
      s.calm=Math.min(8,s.calm+1);
      if (++s.cycle < (s.calm<8 ? 4 : 6)) return;
    }
    s.cycle=0;
    const list=recent(s);
    const frame=SweepLogic.buttonFrame(b[2],b[3],get(s.win,"safeAreaInsets"));
    frame[0]+=b[0]; frame[1]+=b[1];
    const same=s.ui && frame.every((n,i)=>s.ui.frame[i]===n) && equal(s.ui.root.superview(),s.win);
    if (!force && !s.checkAgain && s.count===list.length && same) return;
    s.count=list.length; s.width=b[2]; s.height=b[3]; s.checkAgain=false;
    if (!same && s.ui) { s.ui.root.removeFromSuperview(); s.ui=null; }
    if (list.length <= (s.protect ? 1 : 0)) {
      s.misses=0;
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
      s.misses=0;
      if (s.ui) { s.ui.root.removeFromSuperview(); s.ui=null; }
      return;
    }
    if (!s.ui) mount(s,frame);
    if (!plan) {
      miss(s);
      if (s.misses===8) note(focus ? "The centered window is missing from Recents." :
        "Waiting for an identifiable center card.");
      return;
    }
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
    if (changedSettings(s)) { reset(); return; }
    s.cancelExit=false;
    s.lastRemoval=false;
    s.busy=true;
    tapState(s,"busy");
    if (!s.protect) { plan(s,null); return; }
    const first = center(s);
    if (!first || moving(s.scroll)) { retry(s); return; }
    later(s,.055,() => {
      if (!current(s)) return;
      const second=center(s);
      if (moving(s.scroll) || !sameCard(first,second) || shifted(first.offset,second.offset) ||
          !SweepLogic.steady(first,second)) {
        retry(s); return;
      }
      plan(s,first);
    });
  }
  function plan(s,chosen) {
    if (changedSettings(s) || (!!chosen !== s.protect)) { reset(); return; }
    const action=targets(s,recent(s),chosen);
    if (!action) { retry(s); return; }
    // Freeze the selection before removing the first card. Later movements
    // must never turn another app into the protected app.
    const {saved,queue}=action;
    s.saved=saved;
    if (!queue.length) { showResult(s,"Nothing to Close","checkmark"); return; }
    if (chosen) chosen.closing=[];
    note(chosen ? "Keep Current App · " + chosen.source : titleFor(s));
    feedback();
    caption(s,"Closing…","ellipsis");
    batch(s,queue,saved,chosen);
  }

  function batch(s,queue,saved,chosen) {
    if (!current(s)) return;
    if (changedSettings(s)) { reset(); return; }
    if (touching(s.scroll)) { retry(s); return; }
    // Oldest first. Revalidate the original layouts, never enqueue new ones.
    // Leave a run loop turn for SpringBoard between small groups.
    // Yield sooner on slow devices. Re-read the live list before each
    // removal, even when a previous call changed the stack synchronously.
    const started=Date.now();
    for (let n=0; n<3 && queue.length; n++) {
      if (n && Date.now()-started>=6) break;
      const available=recent(s);
      if (!available.length) { queue.length=0; break; }
      if (chosen && !retained(available,chosen)) { retry(s); return; }
      const row = queue.pop();
      const match=locate(available,row);
      if (!match) continue;
      const checked = record(match);
      if (!matches(row,checked) || checked.ids.some(id => saved.has(id))) continue;
      if (changedSettings(s)) { reset(); return; }
      if (!current(s)) return;
      // The last mutation may synchronously start a layout-only transition.
      // It cannot enqueue more removals, but must still finish navigation.
      s.lastRemoval=queue.length===0;
      if (chosen) chosen.closing.push(row);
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
    s.lastRemoval=false;
    s.finished=true;
    s.focus=null;
    if (s.ui) { s.ui.root.removeFromSuperview(); s.ui=null; }
  }

  // Ask the switcher to change its display state. Moving a layout to the
  // front of Recents alone can leave a small card over a blurred wallpaper.
  function transition(s,content,layout) {
    const perform="switcherContentController:performTransitionWithRequest:gestureInitiated:";
    const delegate=optional(content,"delegate");
    const receiver=can(delegate,perform) ? delegate : s.coordinator;
    if (!content || !can(receiver,perform)) return false;
    const requests=cls("SBSwitcherTransitionRequest");
    const request=layout ? optional(requests,"requestForActivatingAppLayout:",layout) :
      optional(requests,"requestForActivatingHomeScreen");
    if (!request) return false;
    receiver.call(perform,content,request,false);
    return true;
  }
  function allowsSelection(card,content) {
    const test="canSelectContainer:numberOfTaps:", delegate=get(card,"delegate");
    return (!can(delegate,test) || !!delegate.call(test,card,1)) &&
      (equal(content,delegate) || !can(content,test) || !!content.call(test,card,1));
  }
  function destinationFocus(s,chosen) {
    const focus=center(s);
    // Recents updates before the closing animation retires its views. Only
    // ignore a stale thumbnail if it belonged to this exact removal batch.
    if (focus && chosen.closing.some(row=>sameCard(row,focus))) return null;
    // A saved neighbor can move under the center point during removal.
    // Keep the original target and never select that neighbor.
    if (focus && !focus.ids.some(id=>chosen.ids.includes(id)) &&
        focus.ids.some(id=>s.saved.has(id))) return null;
    return focus;
  }
  function leave(s,chosen) {
    complete(s);
    navigate(s,{chosen,step:0,sent:0,waits:0});
  }
  // Every route is one-shot. A successful return value acknowledges a request,
  // not a completed animation. A real exit, lock, new gesture or changed app
  // list cancels the remaining routes. Nothing here removes another card.
  function navigate(s,job) {
    if (!current(s) || s.cancelExit || changedSettings(s) || touching(s.scroll)) return;
    const {chosen}=job, content=get(s.control,"contentViewController");
    if (s.transitioning) {
      if (++job.waits<8) later(s,.1,()=>navigate(s,job));
      return;
    }
    const layouts=recent(s), rows=layouts.map(record).filter(Boolean);
    const target=chosen && rows.find(r=>matches(chosen,r));
    if ((chosen && !target) || rows.some(r=>!r.ids.some(id=>s.saved.has(id)))) return;
    const focus=chosen && destinationFocus(s,chosen);
    if (focus && !sameCard(chosen,focus)) return;
    const card=focus && focus.view;
    if (card && !allowsSelection(card,content)) return;
    const solo=target && chosen.single && target.items.length===1 && layouts.length===rows.length &&
      rows.filter(r=>r.ids.includes(target.ids[0])).length===1;
    const actions=chosen ? ["layout","foreground","select","restore"] :
      ["home","homePress","activate","background","dismiss"];
    while (job.step<actions.length && job.sent<3) {
      const route=actions[job.step++];
      let sent=false;
      try {
        switch (route) {
          case "layout":
          case "home":
            sent=transition(s,content,target && target.layout);
            break;
          case "foreground":
            // Only a single, unchanged, unambiguous app window may use a
            // bundle-level launch. Never substitute another scene.
            if (solo && can(app,"launchApplicationWithIdentifier:suspended:"))
              sent=app.call("launchApplicationWithIdentifier:suspended:",target.ids[0],false)!==false;
            break;
          case "select": {
            if (!card || (can(card,"isSelectable") && !card.isSelectable())) break;
            const select="didSelectContainer:modifierFlags:", delegate=get(card,"delegate");
            const receiver=can(delegate,select) ? delegate : content;
            if (can(receiver,select)) { receiver.call(select,card,0); sent=true; }
            break;
          }
          case "restore": {
            const bring="switcherContentController:bringAppLayoutToFront:";
            if (!card && solo && content && !hitCard(s.win,s.win.bounds()) && can(s.coordinator,bring)) {
              s.coordinator.call(bring,content,target.layout);
              sent=true;
            }
            break;
          }
          case "homePress":
            sent=!!optional(s.control,"handleHomeButtonPress");
            break;
          case "activate":
            sent=!!optional(s.control,"activateHomeScreenWithSource:animated:",0,true);
            break;
          case "background":
            if (can(content,"handleTapOutsideContentToDismissCurrentMode")) {
              content.call("handleTapOutsideContentToDismissCurrentMode"); sent=true;
            }
            break;
          case "dismiss":
            sent=!!optional(s.control,"dismissMainSwitcherWithSource:animated:",0,true);
            break;
        }
      } catch (_) { note("Unavailable exit path · "+route); }
      if (s!==session) return;
      if (sent || s.transitioning) {
        job.sent++;
        note("Exit · "+route);
        later(s,.52,()=>navigate(s,job));
        return;
      }
      if (!current(s) || touching(s.scroll) || changedSettings(s)) return;
    }
    if (chosen && solo && !card && !hitCard(s.win,s.win.bounds()) &&
        !views(CARD).some(v=>equal(v.window(),s.win) && !v.isHidden() && v.alpha()>.1)) {
      // A retained record may have no thumbnail at all. Leave it in Recents.
      // A fresh gesture, another scene or a restored thumbnail cancels this.
      if (!transition(s,content,null) && current(s))
        optional(s.control,"activateHomeScreenWithSource:animated:",0,true);
      return;
    }
    note(chosen ? "App transition unavailable. Tap the retained card." :
      "Home transition unavailable. Tap the switcher background.");
  }

  function finish(s,saved,chosen,attempt) {
    if (!current(s)) return;
    if (changedSettings(s)) { reset(); return; }
    if (touching(s.scroll) || s.cancelExit) { retry(s); return; }
    const wait=()=>later(s,.095,()=>finish(s,saved,chosen,attempt+1));
    if (s.transitioning) {
      if (attempt<8) { wait(); return; }
      complete(s); return;
    }
    const layouts=recent(s), remaining=layouts.map(record).filter(Boolean);
    if (remaining.some(row=>!row.ids.some(id=>saved.has(id)))) {
      if (attempt<2) { wait(); return; }
      showResult(s,"Apps Remain","info.circle");
      return;
    }
    if (!chosen || !remaining.length) {
      if (chosen && attempt<3) { wait(); return; }
      leave(s,null); return;
    }
    if (!remaining.some(row=>matches(chosen,row))) { complete(s); return; }
    const focus=destinationFocus(s,chosen);
    if (focus && !sameCard(chosen,focus)) {
      if (attempt<4) { wait(); return; }
      complete(s); return;
    }
    // Let any dismissal animation settle. The original layout remains a
    // valid destination even if the switcher recycled all its thumbnails.
    if (focus && !allowsSelection(focus.view,get(s.control,"contentViewController"))) {
      if (attempt<4) { wait(); return; }
      note("The switcher declined selection."); complete(s); return;
    }
    if ((!focus || (can(focus.view,"isSelectable") && !focus.view.isSelectable())) &&
        attempt<2) { wait(); return; }
    leave(s,chosen);
  }

  function watch(s) {
    if (s.finished || s.busy) {
      if (!current(s)) return;
      if (touching(s.scroll)) s.cancelExit=true;
    } else render(s);
    if (s!==session) return;
    const delay=s.finished || s.busy ? .38 : s.misses>=4 ? .24 :
      s.checkAgain ? .075 : s.calm>=8 ? .20 : .12;
    later(s,delay,watch);
  }
  function open(control) {
    if (!enabled || session || picker || openingPicker) return;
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
    session = {control:c,coordinator:host,win,scroll,protect:keep(),edit:editFlag(),whitelist:readList(),byLayout,busy:false,
      finished:false,ui:null,focus:null,checkAgain:true,cycle:0,calm:0,misses:0,skip:0};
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
    if (session && (session.finished || (session.busy && session.lastRemoval)) && equal(c,session.control)) {
      session.transitioning=true;
      return;
    }
    if (!session || equal(c,session.control)) dismiss();
  });
  const end = observe("End",c => {
    if (!enabled || get(c,"isOnExtendedDisplay")) return;
    if (session && !live(session)) dismiss();
    if (session && equal(c,session.control)) session.transitioning=false;
    if (!session && !picker && !openingPicker) schedule(c);
  });
  let polling=false,stopPoll=null;
  function syncPolling() {
    if (begin && end) return;
    // Only older switchers need a visibility timer. Lock notifications also
    // cover unlock, so there is no need to keep waking up on the lock screen.
    if (!enabled || !unlocked()) {
      if (typeof stopPoll==="function") {
        stopPoll(); stopPoll=null; polling=false;
      }
      return;
    }
    if (polling) return;
    stopPoll=every(.35,() => {
      if (!enabled || session || picker || openingPicker) return;
      safe("Visibility",() => {
        const host=coordinator();
        if (!can(host,"isAnySwitcherVisible") || host.isAnySwitcherVisible()) open(null);
      });
    });
    polling=true;
  }
  onSwitch(on => safe("Switch",() => { enabled=!!on; lastEdit=editFlag(); reset(); syncPolling(); }));
  onPrefs(()=>safe("Settings",()=>{
    const value=editFlag(), edit=value!==lastEdit;
    lastEdit=value;
    if (!enabled) return;
    if (edit) requestPicker();
    else if (!picker && !openingPicker) reset();
  }));
  onPost("com.apple.springboard.lockstate",() => safe("Lock",()=>{
    reset();
    if (!begin || !end) after(.12,()=>safe("Visibility",syncPolling));
  }));
  safe("Visibility",syncPolling);
  schedule(null);
  log("Sweep 0.1.5 ready · " + (begin && end ? "transitions" : "compatibility mode"));
})();
