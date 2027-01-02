// Small stand-in for the subset of UIKit, SpringBoard and jinsb used by Sweep.
// The test clock drives delayed callbacks, including stale ones after a switch.
import { readFileSync } from "node:fs";

export const read = p => readFileSync(new URL("../"+p,import.meta.url),"utf8");
export const repo = JSON.parse(read("repo.json"));
export const pkg = repo.packages[0];
export function run(api) {
  const scope=new Proxy(Object.create(null), {
    has:(_,k) => typeof k==="string" && (k in api || !(k in globalThis)),
    get:(_,k) => api[k]
  });
  return new Function("__scope","with (__scope) {"+pkg.script+"\nreturn SweepLogic; }")(scope);
}
const native = methods => Object.assign({
  respondsToSelector_(sel){ return typeof this[sel.replaceAll(":","_")] === "function"; },
  call(sel,...args){ return this[sel.replaceAll(":","_")](...args); },
  isEqual_(v){ return v===this; },
  isKindOfClass_(c){ return this.type===c; }
},methods);
const noop=()=>{};
const stub = names => Object.fromEntries(names.split(" ").map(x=>[x,noop]));
function view(frame) {
  return native({
    frame, children:[], scrollOffset:[0,0],
    setTag_(v){this.id=v;},tag(){return this.id;},setHidden_(v){this.hidden=v;},
    addGestureRecognizer_(gesture){this.gesture=gesture;},
    setText_(v){this.text=v;},setImage_(v){this.image=v;},setAccessibilityValue_(v){this.accessValue=v;},
    setContentSize_(v){this.extent=v;},contentOffset(){return this.scrollOffset.slice();},
    ...stub("setAlwaysBounceVertical_ setTextColor_ setFont_ setTextAlignment_ setWindowLevel_"), parent:null, hidden:false, enabled:true,
    ...stub("setBackgroundColor_ setClipsToBounds_ setUserInteractionEnabled_ setTintColor_ setTitleColor_forState_ setExclusiveTouch_ setAccessibilityIdentifier_ setImage_forState_ setAccessibilityHint_"),
    layer:()=>stub("setCornerRadius_ setShadowOpacity_ setShadowRadius_ setShadowOffset_"),
    titleLabel:()=>stub("setFont_ setAdjustsFontSizeToFitWidth_ setMinimumScaleFactor_"),
    bounds(){ return [0,0,this.frame[2],this.frame[3]]; },
    window(){ return this.isWindow ? this : this.parent?.window() || null; },
    isHidden(){ return this.hidden; }, alpha(){return this.opacity??1;},
    setAlpha_(v){this.opacity=v;},setTransform_(matrix){this.scale=matrix[0];},
    setConfiguration_(config){this.config=config;},
    superview(){ return this.parent; },
    addSubview_(child){ child.removeFromSuperview(); this.children.push(child); child.parent=this; },
    removeFromSuperview(){
      if(this.parent) this.parent.children=this.parent.children.filter(v=>v!==this);
      this.parent=null;
    },
    setFrame_(f){this.frame=f;}, setEnabled_(flag){this.enabled=flag;},
    setTitle_forState_(title){this.title=title.trim();},setAccessibilityLabel_(label){this.label=label;},
    addTarget_action_forControlEvents_(target,sel,events){
      const invoke=()=>target[sel][1](target,noop,this);
      if (events===64) this.fire=invoke;
      if (events&1) this.down=invoke;
      if (events&256) this.up=invoke;
    },
    convertRect_toView_(){ return this.frame.slice(); }
  });
}
export function layout(...names) {
  const row = native({names,allItems(){return this.items;}});
  row.items=names.map(name=>native({row,bundleIdentifier:()=>name}));
  return row;
}

export function phone(options={}) {
  const f={log:[],calls:[],selected:[],home:[],brought:[],requests:[],launched:[],
    timers:[],hooks:{},cards:[],locked:false,visible:!!options.visible,
    callbacks:0,appLists:0,recents:0,workMs:0,
    protectedData:true,keep:options.keep??true,edit:!!options.edit,storage:options.storage||{},windows:[],time:0,scans:0,original:0,haptics:0,
    rows:(options.names||["app.recent","app.middle","app.older","app.hiddenOffscreen"]).map(v=>layout(v))};
  f.win=Object.assign(view([0,0,440,956]),{isWindow:true,safeAreaInsets:()=>[62,0,34,0],
    hitTest_withEvent_:()=>f.hit||null});
  f.scroll=Object.assign(view([0,0,440,956]),{isDecelerating:()=>!!f.moving,isTracking:()=>!!f.tracking});
  delete f.scroll.contentOffset;
  f.scroll.parent=f.win;
  f.content=native({switcherScrollView:()=>f.scroll,canSelectContainer_numberOfTaps_:(card,taps)=>
    taps===1 && !f.selectionBlocked && f.cards.includes(card)});
  if(!options.noSelection) f.content.didSelectContainer_modifierFlags_=(v,flags)=>{
    if(flags!==0 || !f.visible || f.locked || !v.isSelectable() || !f.cards.includes(v))
      throw Error("invalid switcher selection");
    f.selected.push({view:v,row:v.appLayout(),remaining:f.rows.slice(),at:f.time});
    if (!options.stayVisible) f.setVisible(false);
  };
  f.controller=native({isMainSwitcherVisible:()=>f.visible,switcherWindow:()=>f.win,
    contentViewController:()=>f.content,isInAnyPeekState:()=>!!f.peek,isOnExtendedDisplay:()=>!!f.external});
  function home(path,source,animated) {
    if (!f.visible || f.locked || source!==0 || !animated) throw Error("invalid Home transition");
    f.home.push({path,at:f.time,remaining:f.rows.slice()});
    if (path==="activate" && options.rejectHome) return false;
    if (!options.stayVisible) f.setVisible(false);
    return true;
  }
  if(!options.noHome) f.controller.activateHomeScreenWithSource_animated_=(source,animated)=>home("activate",source,animated);
  if(options.homePress) f.controller.handleHomeButtonPress=()=>home("press",0,true);
  if(!options.noBackground) f.content.handleTapOutsideContentToDismissCurrentMode=()=>home("tap",0,true);
  if(!options.noDismiss) f.controller.dismissMainSwitcherWithSource_animated_=(source,animated)=>home("dismiss",source,animated);
  function remove(row) {
    if (f.raise) throw Error("simulated native error");
    f.calls.push(row.names);
    if (!f.ignore) f.rows=f.rows.filter(x=>x!==row);
    if (f.afterRemoval) f.afterRemoval(row);
  }
  const coord=native({_defaultSwitcherController:()=>f.controller,isAnySwitcherVisible:()=>f.visible,
    recentAppLayouts:()=>{f.recents++;return f.rows.slice();}});
  const app=native({isProtectedDataAvailable:()=>f.protectedData});
  if (options.launch) app.launchApplicationWithIdentifier_suspended_=(id,suspended)=>{
    if (!f.visible || f.locked || suspended!==false || !f.rows.some(r=>r.names.includes(id)))
      throw Error("invalid foreground request");
    f.launched.push(id);
    if (!options.stayVisible) f.setVisible(false);
    return true;
  };
  if (options.nativeExit) {
    f.content.delegate=()=>coord;
    coord.switcherContentController_performTransitionWithRequest_gestureInitiated_=(content,request,gesture)=>{
      if (content!==f.content || !f.visible || f.locked || gesture!==false ||
          (request.layout && !f.rows.includes(request.layout))) throw Error("invalid transition");
      f.requests.push({layout:request.layout,remaining:f.rows.slice(),at:f.time});
      if (options.nativeExit==="error") throw Error("unsupported request");
      if (options.nativeExit==="stuck") return;
      if (options.nativeExit==="cancelled") { f.event("Begin"); f.event("End"); return; }
      if (options.nativeExit==="slow") {
        f.event("Begin");
        after(.72,()=>{f.visible=false;f.event("End");});
        return;
      }
      if (!options.stayVisible) f.setVisible(false);
    };
  }
  coord.switcherContentController_bringAppLayoutToFront_=(content,row)=>{
    if (content!==f.content || !f.visible || f.locked || !f.rows.includes(row)) throw Error("invalid layout");
    f.brought.push(row);
    if (!options.stayVisible) f.setVisible(false);
  };
  if(!options.noRemoval) {
    if(options.itemOnly) coord.deleteAppLayoutForDisplayItem_=i=>remove(i.row);
    else coord._removeAppLayout_forReason_=(v,n)=>{
      if(n!==1 || !f.rows.includes(v)) throw Error("wrong app or reason");
      remove(v);
    };
  }
  const cardClass=native({});
  const factory={alloc:()=>({initWithFrame_:view})};
  const storageKey="io.github.silentcloud.sweep.whitelist.v1";
  if(options.whitelist) f.storage[storageKey]=JSON.stringify(options.whitelist);
  f.saved=()=>JSON.parse(f.storage[storageKey]??"[]");
  const db=native({
    objectForKey_:k=>f.storage[k]??null,
    setObject_forKey_:(value,key)=>{
      if(key!==storageKey || f.failWrite) throw Error("write failed");
      f.storage[key]=value;
    }
  });
  const screen=view([0,0,440,956]);
  f.scene=native({coordinateSpace:()=>screen});
  app.windowSceneManager=()=>native({activeDisplayWindowScene:()=>f.scene});
  const installed=(options.installed||[]).map(([id,name,flags={}])=>native({
    bundleIdentifier:()=>id,displayName:()=>name,hasHiddenTag:()=>!!flags.hidden,
    isInternalApplication:()=>!!flags.internal,isUninstalled:()=>!!flags.uninstalled
  }));
  const classes={
    UISwipeGestureRecognizer:{alloc:()=>({initWithTarget_action_:(target,action)=>native({
      setDirection_(n){this.direction=n;},fire(){target[action][1](target,noop,this);}
    })})},
    NSUserDefaults:native({standardUserDefaults:()=>db}),
    UIWindow:{alloc:()=>({initWithWindowScene_:scene=>{
      const win=Object.assign(view([0,0,440,956]),{isWindow:true,scene,
        setRootViewController_(controller){ this.controller=controller;if(controller)this.addSubview_(controller.view()); },
        setWindowScene_(s){this.scene=s;}
      });
      f.windows.push(win);return win;
    }})},
    UIViewController:{alloc:()=>({init:()=>{const root=view([0,0,440,956]);return {view:()=>root};}})},
    UILabel:factory,UIImageView:factory,UIScrollView:factory,
    SBIconController:native({sharedInstance:()=>native({hiddenAppBundleIdentifiers:()=>options.hidden||[]})}),
    SBApplicationController:native({sharedInstance:()=>native({
      allInstalledApplications:()=>{f.appLists++;return installed;},
      applicationWithBundleIdentifier_:id=>native({displayName:()=>options.labels?.[id]})
    })}),
    SBMainSwitcherControllerCoordinator:native({sharedInstanceIfExists:()=>coord}),
    SBFluidSwitcherItemContainer:cardClass,
    SBSwitcherController:native({instancesRespondToSelector_:()=>!options.noHooks}),
    SBLockScreenManager:native({sharedInstance:()=>native({isUILocked:()=>f.locked})}),
    UIApplication:{sharedApplication:()=>app},
    SBSwitcherTransitionRequest:options.nativeExit ? native({
      requestForActivatingAppLayout_:layout=>({layout}),
      requestForActivatingHomeScreen:()=>({layout:null})
    }) : null,
    UIDevice:native({currentDevice:()=>native({userInterfaceIdiom:()=>options.pad?1:0})}),
    UIView:factory,UIButton:factory,
    UIButtonConfiguration:options.blur?null:native({glassButtonConfiguration:()=>({
      setImage_(i){this.image=i;}, setCornerStyle_(s){this.style=s;},
      setBaseForegroundColor_:noop,setContentInsets_:noop
    })}),
    UIColor:{clearColor:()=>0,systemBlueColor:()=>1,systemGroupedBackgroundColor:()=>1,secondarySystemGroupedBackgroundColor:()=>1,secondaryLabelColor:()=>1,systemGray3Color:()=>1,separatorColor:()=>1,labelColor:()=>1,whiteColor:()=>1,colorWithRed_green_blue_alpha_:()=>2},
    UIVisualEffectView:{alloc:()=>({initWithEffect_:()=>view([0,0,0,0])})},
    UIImpactFeedbackGenerator:{alloc:()=>({initWithStyle_:()=>({impactOccurred:()=>f.haptics++})})},
    UIBlurEffect:{effectWithStyle_:()=>1},UIImage:native({systemImageNamed_:id=>id}),
    UIFont:{systemFontOfSize_:()=>1,boldSystemFontOfSize_:()=>1,systemFontOfSize_weight_:()=>1}
  };
  f.card=(row,rect=[70,141,300,654])=>{
    const v=Object.assign(view(rect),{type:cardClass,parent:f.scroll,appLayout:()=>row,
      delegate:()=>options.noDelegate?null:f.content,isSelectable:()=>!f.notSelectable});
    f.cards.push(v); return v;
  };
  f.choose=row=>{ f.cards=[]; f.hit=f.card(row); return f.hit; };
  f.deck=(order,index,mode="floor")=>{
    f.order=order;f.index=index;
    const deck=native({_indexOfCurrentCenteredCard:()=>f.index,appLayouts:()=>f.order});
    const root=native(mode==="chain" ? {nextQueryModifier:()=>native({nextQueryModifier:()=>deck})} :
      {floorModifier:()=>deck});
    f.content.personality=()=>native({rootModifier:()=>root});
    if (mode!=="scan") f.content._itemContainerForAppLayoutIfExists_=row=>f.cards.find(c=>c.appLayout()===row);
  };
  f.button=()=>f.win.children[0]?.children.at(-1);
  f.tap=()=>{ const b=f.button(); if(!b) throw Error("no button"); b.fire(); };
  function after(t,fn){ f.timers.push({at:f.time+t,fn}); }
  f.tick=(t=.1)=>{
    const end=f.time+t;
    for(let n=0;n<5000;n++) {
      f.timers.sort((a,b)=>a.at-b.at);
      if(!f.timers.length || f.timers[0].at>end){ f.time=end;return; }
      const next=f.timers.shift(); f.time=next.at; f.callbacks++; next.fn();
    }
    throw Error("timer loop");
  };
  f.event=(ev)=>f.hooks[ev]?.(f.controller,()=>{f.original++;},null,null);
  f.setVisible=on=>{ f.event("Begin"); f.visible=on; f.event("End"); };
  f.enter=()=>{f.setVisible(true);f.tick(options.noHooks ? .4 : .1);};
  f.exit=()=>{f.setVisible(false);f.tick(.06);};
  f.prefs=keep=>{f.keep=keep;f.onPrefs();};
  f.toggleEditor=()=>{f.edit=!f.edit;f.onPrefs();};
  f.picker=()=>{
    const win=f.windows.at(-1);
    if(!win || win.hidden) return null;
    const root=win.controller.view(), panel=root.children.at(-1);
    const [bar,title,cancel,save,count,scroll]=panel.children;
    return {win,cancel,save,count,scroll,title,swipe:bar.gesture,background:root.children[0],
      rows:()=>scroll.children[0]?.children||[],
      row:name=>scroll.children[0]?.children.find(b=>b.label===name)};
  };
  f.logic=run({
    log:m=>f.log.push(m),device:{duo:!!options.duo},cls:name=>classes[name]||null,
    pref:k=>k==="keepCurrent"?f.keep:k==="editWhitelist"?f.edit:null,onSwitch:fn=>f.onSwitch=fn,onPrefs:fn=>f.onPrefs=fn,
    Date:{now:()=>Math.round(f.time*1000)+f.workMs},
    onPost:(key,fn)=>f.lockChange=fn,after,every:(d,fn)=>{
      let active=true;
      function repeat(){fn();if(active)after(d,repeat);}
      after(d,repeat);
      return ()=>{active=false; f.timers=f.timers.filter(t=>t.fn!==repeat);};
    },
    newClass:(_n,_c,methods)=>({alloc:()=>({init:()=>methods})}),
    views:kind=>{if(kind!=="SBFluidSwitcherItemContainer")throw Error(kind);f.scans++;return f.cards.slice();},
    hook:(name,selector,fn)=>{
      if(name!=="SBSwitcherController" || !/^layoutStateTransitionCoordinator:transitionDid(Begin|End)WithTransitionContext:$/.test(selector))return false;
      f.hooks[selector.includes("Begin")?"Begin":"End"]=fn;
      return true;
    }
  });
  return f;
}
