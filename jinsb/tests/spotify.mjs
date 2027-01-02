import {createHash} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const root = new URL("../tweaks/SpotifyLite/",import.meta.url);
const script = readFileSync(new URL("tweak.js",root),"utf8");
const pkg = JSON.parse(readFileSync(new URL("package.json",root)));
const defaults = Object.fromEntries(pkg.prefs.filter(x => x.key).map(x => [x.key,x.default]));
const coverName = "_TtC35NowPlaying_ContentLayerPlatformImpl24AccessibleCollectionView";
const barName = "_TtC23NavigationUI_TabBarImpl10TabBarView";
const cellName = "_TtC12Element_List18CollectionViewCell";
const bgName = "_TtC21NowPlaying_ScrollImpl27NPVBackgroundViewController";
const playerName = "_TtC23NowPlaying_PlatformImpl28StatefulPlayerImplementation";
const setter = "setNowPlayingInfo:";
const elapsed = "MPNowPlayingInfoPropertyElapsedPlaybackTime";
const speed = "MPNowPlayingInfoPropertyPlaybackRate";
const song = (title="Track A",seconds=0,rate=1) => ({
  title,artist:"Test Artist",albumTitle:"Test Album",playbackDuration:181,
  [elapsed]:seconds,[speed]:rate,artwork:{token:"original"}
});
const lrc = (name="Track A") => ({trackName:name,artistName:"Test Artist",duration:181,
  syncedLyrics:"[00:00.00]A1\n[00:04.00]A2\n[00:08.00][00:12.00]A3\n[00:15.00]"});
const noop=()=>{};
const obj = fields => ({
  isEqual_(other){return this===other;},
  respondsToSelector_(s){return typeof this[s]==="function";},
  call(s,...args){return this[s](...args);},
  ...fields
});
const anchor = () => ({constraintEqualToAnchor_constant_:noop,constraintEqualToConstant_:noop});
function view(name,id="",children=[]) {
  const v = obj({
    name,id,children:[],taps:[],hidden:false,clipped:false,radius:5,enabled:true,frame:[0,0,320,320],
    class:()=>name,isKindOfClass_:k=>!!k && (k.name===name || (name==="UIButton" && k.name==="UIControl")),
    superview(){return this.parent;},window(){return this.win ?? this.parent?.window() ?? null;},
    subviews(){return this.children;},bounds(){return this.frame;},accessibilityIdentifier(){return this.id;},
    accessibilityLabel(){return this.label || "";},accessibilityTraits:()=>0,
    isUserInteractionEnabled(){return this.enabled;},isEnabled(){return this.enabled;},
    isHidden(){return this.hidden;},alpha:()=>1,layer(){return this;},cornerRadius(){return this.radius;},
    clipsToBounds(){return this.clipped;},setClipsToBounds_(x){this.clipped=x;},
    setCornerRadius_(x){this.radius=x;},setHidden_(x){this.hidden=x;},
    addGestureRecognizer_(x){this.taps.push(x);},removeGestureRecognizer_(x){this.taps=this.taps.filter(t=>t!==x);},
    addSubview_(x){this.children.push(x);x.parent=this;},
    removeFromSuperview(){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null;},
    leadingAnchor:anchor,trailingAnchor:anchor,bottomAnchor:anchor,heightAnchor:anchor,
    setText_(x){this.text=x;},setBackgroundColor_:noop,setUserInteractionEnabled_:noop,
    setAccessibilityIdentifier_(s){this.id=s;},setTranslatesAutoresizingMaskIntoConstraints_:noop,
    setFont_:noop,setTextColor_:noop,setTextAlignment_:noop,setAdjustsFontSizeToFitWidth_:noop,
    setMinimumScaleFactor_:noop,setAutoresizingMask_:noop,convertPoint_toView_:p=>p,
    isDescendantOfView_(x){return this.parent===x;}
  });
  for(const c of children) v.addSubview_(c);
  return v;
}
function host(options={},initial=song(),bundle="com.spotify.client",missing=[]) {
  const prefs={...defaults,...options}, hooks=new Map(), fixed=new Map(), observers=new Set();
  const h={logs:[],timers:[],tasks:[],deferred:[],scans:[],sent:[],now:100,info:initial,
    prefs,hooks,fixed,observers,haptics:0,bindings:0,active:true};
  const win = view("UIWindow"), parent=view("Container"), cv=view(coverName), bar=view(barName);
  win.win=win; win.isKeyWindow=()=>true;win.hitTest_withEvent_=()=>h.hit;
  win.addSubview_(parent);parent.addSubview_(cv);win.addSubview_(bar);
  const premium=view("UIButton","TabBar.Item.Premium");premium.frame=[0,0,68,48];bar.addSubview_(premium);
  const base=view("Background");win.addSubview_(base);
  const vc={viewIfLoaded:()=>base};
  const visible = new Map([[coverName,[cv]],[barName,[bar]],["UIControl",[]]]);
  Object.assign(h,{win,parent,cv,bar,premium,visible,base,vc});
  const center = obj({
    nowPlayingInfo:()=>h.info,
    setNowPlayingInfo_(i) {h.sent.push(i);h.publish(i);}
  });
  const notifications = {
    addObserver_selector_name_object_(_t,_s,n){assert.ok(!observers.has(n));observers.add(n);},
    removeObserver_(){observers.clear();}
  };
  const instance = f => ({alloc:()=>f()});
  const session = {
    dataTaskWithRequest_(r) {
      const task = obj({url:r.url,resume(){this.started=true;},cancel(){this.cancelled=true;},
        response(){return {URL:()=>r.url,statusCode:()=>this.status};}});
      h.tasks.push(task);return task;
    },
    invalidateAndCancel(){h.closed=(h.closed||0)+1;}
  };
  const named = {
    NSBundle:{mainBundle:()=>({bundleIdentifier:()=>bundle})},
    UIApplication:{sharedApplication:()=>({applicationState:()=>0})},
    NSProcessInfo:{processInfo:()=>obj({systemUptime:()=>h.now,isLowPowerModeEnabled:()=>!!h.low,thermalState:()=>h.thermal||0})},
    NSNotificationCenter:{defaultCenter:()=>notifications},
    SKStoreReviewController:{respondsToSelector_:()=>true},FIRAnalytics:{respondsToSelector_:()=>true},
    MPNowPlayingInfoCenter:{defaultCenter:()=>center},
    UIColor:{colorWithWhite_alpha_:noop,colorWithRed_green_blue_alpha_:noop,blackColor:noop},UIFont:{systemFontOfSize_weight_:noop},
    NSLayoutConstraint:{activateConstraints_:noop},
    UIView:instance(()=>({initWithFrame_:()=>view("UIView")})),
    UIImageView:instance(()=>({initWithFrame_:()=>Object.assign(view("UIImageView"),{
      setContentMode_:noop,setImage_(v){this.bitmap=v;}
    })})),
    UIBlurEffect:{effectWithStyle_:noop},UIVisualEffectView:instance(()=>({
      initWithEffect_:()=>Object.assign(view("UIVisualEffectView"),{setFrame_:noop})
    })),
    UILabel:instance(()=>({initWithFrame_:()=>view("UILabel")})),
    UITapGestureRecognizer:instance(()=>({initWithTarget_action_:()=>obj({
      setName_:noop,setNumberOfTapsRequired_(n){this.count=n;},setCancelsTouchesInView_:noop,
      setDelaysTouchesBegan_:noop,setDelaysTouchesEnded_:noop,setDelegate_(v){this.delegate=v;},
      state:()=>3,locationInView_:()=>h.point
    })})),
    UIImpactFeedbackGenerator:instance(()=>({initWithStyle_:()=>({impactOccurred(){h.haptics++;}})})),
    NSTimer:{scheduledTimerWithTimeInterval_target_selector_userInfo_repeats_(delay,_t,_s,_v,repeating) {
      assert.equal(repeating,false);
      const t=obj({delay,selector:_s,valid:true,invalidate(){this.valid=false;}});
      h.timers.push(t);return t;
    }},
    NSURLSessionConfiguration:{ephemeralSessionConfiguration:()=>({
      setHTTPShouldSetCookies_:noop,setHTTPCookieStorage_:noop,setURLCredentialStorage_:noop,
      setURLCache_:noop,setTimeoutIntervalForRequest_:noop,setTimeoutIntervalForResource_:noop
    })},
    NSOperationQueue:{mainQueue:noop},NSURLSession:{sessionWithConfiguration_delegate_delegateQueue_:()=>session},
    NSURL:{URLWithString_:url=>obj({
      absoluteString:()=>url,scheme:()=>new URL(url).protocol.slice(0,-1),host:()=>new URL(url).hostname,
      isKindOfClass_:c=>c.name==="NSURL"
    })},
    NSMutableURLRequest:{requestWithURL_:url=>({url,setValue_forHTTPHeaderField_:noop})},
    NSMutableData:{data:()=>({str:"",length(){return this.str.length;},appendData_(d){this.str+=d.str;}})},
    NSString:instance(()=>({initWithData_encoding_:d=>d.str}))
  };
  const classes=new Map();
  h.cls = name=>{
    if (missing.includes(name)) return null;
    if(!classes.has(name))classes.set(name,obj({name,instancesRespondToSelector_:()=>true,...named[name]}));
    return classes.get(name);
  };
  const env = {
    Date:{now:()=>Math.floor(h.now*1000)},
    cls:h.cls,pref:k=>prefs[k],log:m=>h.logs.push(m),
    hook(c,s,f){const k=c+"/"+s;assert.ok(!hooks.has(k)); hooks.set(k,f);h.bindings++;return true;},
    always(c,s){fixed.set(s,true);return on=>fixed.set(s,on);},
    views(n){h.scans.push(n);return visible.get(n)||[];},
    newClass(_n,_b,methods){h.methods=methods;return instance(()=>({init:()=>obj({})}));},
    after(_s,cb){h.deferred.push(cb);},onSwitch:f=>h.toggle=f,onPrefs:f=>h.changed=f
  };
  h.emit=(s,...args)=>h.methods[s][1](null,null,...args);
  h.flush=()=>{for(const fn of h.deferred.splice(0))fn();};
  h.invoke=(c,s,v,orig=noop,...args)=>hooks.get(c+"/"+s)(v,orig,...args);
  h.configure=opts=>{Object.assign(prefs,opts);h.changed();h.flush();};
  h.notify=name=>h.emit("mslNotice:",{name:()=>name});
  h.publish=i=>{
    const apply=()=>{h.info=i;};
    if(hooks.has("MPNowPlayingInfoCenter/"+setter))h.invoke("MPNowPlayingInfoCenter",setter,center,apply,i);
    else apply();
  };
  h.reply=(t,result,status=200,error=null)=>{
    const str=typeof result==="string"?result:JSON.stringify(result);
    t.status=status;
    h.emit("URLSession:dataTask:didReceiveData:",session,t,{str,length:()=>str.length});
    h.emit("URLSession:task:didCompleteWithError:",session,t,error);
  };
  h.pending=()=>h.timers.filter(t=>t.valid);
  h.beat=()=>{
    assert.equal(h.pending().length,1);
    const t=h.pending()[0];t.valid=false;h.now+=t.delay;h.emit(t.selector,t);
  };
  h.display=()=>parent.children.find(x=>x.id.endsWith(".lyrics"));
  runInNewContext(script,env,{timeout:1000});
  h.flush();
  return h;
}

test("the release contains the exact Spotify-only script with networking off",()=>{
  assert.equal(pkg.app,"com.spotify.client");
  assert.equal(defaults.source,"Off");
  assert.equal(defaults.system,"Off");
  const data=JSON.parse(readFileSync(new URL("../repo.json",import.meta.url)));
  assert.deepEqual(data.packages.find(p=>p.id===pkg.id),{...pkg,script});
  const h=host({},song(),"com.apple.springboard");
  assert.equal(h.bindings,0);assert.equal(h.tasks.length,0);assert.equal(h.methods,undefined);
  const logs=[];
  runInNewContext(script,{log:v=>logs.push(v)});
  assert.match(logs[0],/Stay without jinsb/);
});

test("idle operation has no recurring work and target views restore on disable",()=>{
  const h=host({diagnostics:true,black:true});
  assert.equal(h.premium.hidden,true);
  assert.equal(h.cv.taps[0].count,2);assert.equal(h.cv.radius,18);
  h.invoke(bgName,"viewDidAppear:",h.vc);
  assert.equal(h.base.children.length,1);
  assert.deepEqual([...h.fixed.values()],[true,true]);
  assert.equal(h.deferred.length+h.timers.length+h.tasks.length,0);
  assert.ok(!h.logs.some(m=>m.includes("unavailable")));
  h.configure({ratings:false,premium:false,black:false,rounded:false,gesture:"Off"});
  assert.equal(h.cv.radius,5);assert.equal(h.cv.clipped,false);
  assert.ok(!h.premium.hidden);assert.equal(h.base.children.length+h.cv.taps.length,0);
  assert.deepEqual([...h.fixed.values()],[false,false]);
  h.toggle(false);assert.equal(h.observers.size,0);
});

test("rapid switches, reinjection and stale callbacks never stack handlers",()=>{
  const h=host(),n=h.bindings;
  for(let i=0;i<40;i++){
    h.toggle(false);h.toggle(true);h.toggle(true);
    h.notify("UIApplicationDidBecomeActiveNotification");
  }
  h.flush();
  assert.equal(h.cv.taps.length,1);assert.equal(h.observers.size,7);
  assert.equal(h.bindings,n);assert.equal(h.hooks.size,n);
  assert.equal(h.timers.length+h.tasks.length,0);
  h.toggle(false);h.flush();
  assert.equal(h.cv.taps.length+h.observers.size,0);assert.ok(!h.premium.hidden);
  assert.equal(h.cv.radius,5);
});

test("double-tap uses the scroll offset and only the requested, visible enabled button",()=>{
  const h=host(), actions=[];
  h.cv.frame=[650,0,300,300];
  const button=id=>{
    const b=view("UIButton","SPTNowPlaying"+id+"TrackButton");
    b.allControlEvents=()=>64;b.sendActionsForControlEvents_=x=>actions.push([id,x]);
    h.win.addSubview_(b);return b;
  };
  const prev=button("Previous"),next=button("Next");
  h.visible.set("UIControl",[prev,next]);
  const tap=h.cv.taps[0], receive="gestureRecognizer:shouldReceiveTouch:";
  assert.ok(h.emit(receive,tap,{view:()=>h.cv}));
  assert.equal(h.emit(receive,tap,{view:()=>prev}),false);
  h.point=[670,100];h.hit=prev;h.emit("mslTap:",tap);
  h.point=[870,100];h.hit=next;h.emit("mslTap:",tap);
  next.enabled=false;h.emit("mslTap:",tap);
  next.enabled=true;h.hit=prev;h.emit("mslTap:",tap);
  h.notify("UIApplicationWillResignActiveNotification");h.hit=next;h.emit("mslTap:",tap);
  assert.deepEqual(actions,[["Previous",64],["Next",64]]);
  assert.equal(h.haptics,2);
});

test("seeks clamp to the song and obey the player's disabled state",()=>{
  const h=host({gesture:"Seek",haptic:false}),moves=[];
  const player=obj({position:()=>6,duration:()=>100,disallowSeeking:()=>false,
    "seekRelativeToCurrentPositionBy:":noop,seekRelativeToCurrentPositionBy_:x=>moves.push(x)});
  h.invoke(playerName,"player:stateDidChange:",player);
  h.point=[10,100];h.emit("mslTap:",h.cv.taps[0]);
  h.point=[250,100];h.emit("mslTap:",h.cv.taps[0]);
  player.disallowSeeking=()=>true;h.emit("mslTap:",h.cv.taps[0]);
  assert.deepEqual(moves,[-6,10]);assert.equal(h.haptics,0);
});

test("only matching cards collapse, without changing the attributes of reused cells",()=>{
  const h=host(), content=view("Container"),cell={contentView:()=>content};
  const fit=(...markers)=>{
    content.children=markers.map(n=>view(n));
    const original={size:()=>[320,80],copy:()=>({setSize_(v){this.height=v[1];},setHidden_(x){this.hidden=x;}})};
    let called=0;
    const result=h.invoke(cellName,"preferredLayoutAttributesFittingAttributes:",cell,()=>{called++;return original;});
    assert.equal(called,1);assert.equal(original.hidden,undefined);
    return result!==original && result.height===0 && result.hidden;
  };
  assert.ok(fit("Home_EvoPageImpl","Discovery_PromoElement"));
  assert.ok(!fit("Home_EvoPageImpl","FullEpisodeElementUI"));
  h.configure({episodes:true});
  assert.ok(fit("Home_EvoPageImpl","FullEpisodeElementUI"));
  assert.ok(!fit("Home_EvoPageImpl","FullEpisodeElementUI","Home_AnchorsAndShortcutsKit"));
  assert.ok(!fit("Library","FullEpisodeElementUI"));
  assert.ok(fit("NowPlaying_ScrollAPI","ArtistAbout"));
  assert.ok(!fit("NowPlaying_ScrollAPI","ArtistAbout","PlaybackControls"));
  assert.ok(!fit("NowPlaying_ScrollAPI","Lyrics_CardElementImpl"));
  assert.ok(!fit("MusicRecommendations"));
  h.configure({promos:false,cards:false,episodes:false});
  assert.ok(!fit("NowPlaying_ScrollAPI","ArtistAbout"));
});

test("link cleanup uses an allowlist, retains timestamps, and ignores plain text and other sites",()=>{
  const h=host();
  const write=(x,s="setString:")=>{
    let count=0;
    const out=h.invoke("UIPasteboard",s,null,(value=x)=>{count++;return value;},x);
    assert.equal(count,1);return out;
  };
  const a="https://open.spotify.com/intl-en/episode/E7?si=abc&t=43&utm_medium=share#test";
  const b="https://open.spotify.com/intl-en/episode/E7?t=43#test";
  assert.equal(write(a),b);
  for(const s of ["note "+a,a.replace(".com/",".com.other/"),a.replace("episode","login"),"plain text"])
    assert.equal(write(s),s);
  const url=h.cls("NSURL").URLWithString_(a);
  const items=[{"public.url":url,"public.text":a,token:1}];
  const result=write(items,"setItems:options:");
  assert.equal(result[0]["public.url"].absoluteString(),b);
  assert.equal(result[0]["public.text"],b);assert.equal(result[0].token,1);
  assert.equal(items[0]["public.text"],a);
  h.configure({links:false});assert.equal(write(a),a);
});

test("lyrics are opt-in, timed by line, cached in memory and separate from Now Playing by default",()=>{
  const h=host({source:"LRCLIB",diagnostics:true});
  assert.equal(h.tasks.length,1);
  assert.ok(h.tasks[0].url.absoluteString().startsWith("https://lrclib.net/api/get?"));
  h.reply(h.tasks[0],lrc());
  const panel=h.display();
  assert.ok(panel && !panel.hidden);
  assert.equal(panel.children[0].text,"A1");assert.equal(panel.children[1].text,"A2");
  assert.equal(h.pending()[0].delay,4);h.beat();
  assert.equal(panel.children[0].text,"A2");
  h.publish(song("Track A",8.5,0));assert.equal(h.pending().length,0);
  h.publish(song("Track A",12.5));assert.equal(panel.children[0].text,"A3");
  h.beat();assert.equal(panel.hidden,true);
  assert.equal(h.sent.length,0);
  h.notify("UIApplicationWillResignActiveNotification");
  assert.equal(h.pending().length,0);
  h.notify("UIApplicationDidBecomeActiveNotification");h.flush();
  assert.equal(h.tasks.length,1);
  assert.equal(h.logs.some(x=>/Track A|Artist|Album|https|unavailable/.test(x)),false);
  h.toggle(false);assert.equal(h.display(),undefined);assert.equal(h.pending().length,0);
});

test("NetEase checks artist, version and length, then aligns translations by timestamp",()=>{
  const h=host({source:"NetEase"});
  const candidate={id:81,name:"Track A",duration:181100,artists:[{name:"Test Artist"}]};
  h.reply(h.tasks[0],{result:{songs:[
    {...candidate,id:71,name:"Track A (Live)"},{...candidate,id:72,artists:[{name:"Someone else"}]},
    {...candidate,id:73,duration:193000},candidate
  ]}});
  assert.match(h.tasks[1].url.absoluteString(),/lyric\?id=81&/);
  h.reply(h.tasks[1],{lrc:{lyric:lrc().syncedLyrics},tlyric:{lyric:"[00:04.08]B2\n[00:08.01]B3"}});
  assert.equal(h.display().children[1].text,"A2");
  h.beat();assert.equal(h.display().children[1].text,"B2");
  h.configure({translation:false});assert.equal(h.display().children[1].text,"A3");
  assert.equal(h.tasks.length,2);
});

test("stale results, oversized replies, HTTP errors and nonmusic do not leak into the next track",()=>{
  const h=host({source:"NetEase + LRCLIB",system:"Both lines"});
  const old=h.tasks[0];h.publish(song("Track B"));
  assert.ok(old.cancelled);h.reply(old,{result:{songs:[]}});
  assert.equal(h.tasks.length,2);
  h.reply(h.tasks[1],{} ,429);assert.equal(h.tasks.length,3);
  h.reply(h.tasks[2],"x".repeat(400000));
  assert.equal(h.timers.length+h.sent.length,0);
  h.publish({...song(),MPNowPlayingInfoPropertyExternalContentIdentifier:"spotify:episode:1"});
  h.publish({...song(),MPNowPlayingInfoPropertyIsLiveStream:true});
  h.publish({...song(),mediaType:4});
  assert.equal(h.tasks.length,3);
  h.publish(song("Track C"));
  assert.equal(h.tasks.length,4);
  assert.match(h.tasks[3].url.absoluteString(),/^https:\/\/lrclib.net/);
  h.configure({source:"Off"});assert.ok(h.tasks[3].cancelled);
  h.reply(h.tasks[3],lrc("Track C"));
  assert.equal(h.timers.length+h.sent.length,0);
});

test("system lyrics preserve timing and artwork, restore the original, and never overwrite a later item",()=>{
  const h=host({source:"LRCLIB",system:"Artist line",overlay:false});
  const original=h.info;
  h.reply(h.tasks[0],lrc());
  assert.equal(h.info.artist,"A1");assert.equal(h.info.title,original.title);
  assert.equal(h.info.artwork,original.artwork);
  h.beat();assert.equal(h.info.artist,"A2");assert.equal(h.info[elapsed],4);
  h.now+=1;h.configure({system:"Off"});
  assert.equal(h.info.artist,original.artist);assert.equal(h.info[elapsed],5);
  assert.equal(h.pending().length,0);
  h.configure({system:"Both lines"});assert.equal(h.tasks.length,1);
  assert.equal(h.info.title,"A2");assert.equal(h.info.artist,"A3");
  h.info=song("Another track",3);
  h.toggle(false);
  assert.equal(h.info.title,"Another track");assert.equal(h.info[elapsed],3);
  assert.equal(h.pending().length,0);
});

test("unavailable Spotify views and optional frameworks fail independently",()=>{
  const h=host({source:"LRCLIB"},song(),"com.spotify.client",
    [coverName,cellName,barName,"MPNowPlayingInfoCenter","SKStoreReviewController"]);
  assert.equal(h.timers.length+h.tasks.length+h.cv.taps.length,0);
  assert.ok(h.hooks.has("UIPasteboard/setString:"));
  h.toggle(false);h.flush();assert.equal(h.observers.size,0);
});

test("a worker-thread track change during a lookup cannot draw the previous song",()=>{
  const h=host({source:"LRCLIB",system:"Both lines"});
  h.info=song("Track B");
  h.reply(h.tasks[0],lrc());
  assert.equal(h.display().hidden,true);assert.equal(h.sent.length,0);
  assert.equal(h.tasks.length,2);
  h.reply(h.tasks[1],lrc("Track B"));
  assert.equal(h.display().children[0].text,"A1");
  assert.equal(h.pending().length,1);
  h.publish(song("Track B",6,0));
  assert.equal(h.info.title,"Track B");assert.equal(h.info.artist,"Test Artist");
  assert.equal(h.pending().length,0);assert.equal(h.display().children[0].text,"A2");
  h.publish(song("Track B",6,2));
  assert.equal(h.pending()[0].delay,1);
  h.beat();assert.equal(h.info.title,"A3");assert.equal(h.info[speed],2);
  h.toggle(false);assert.equal(h.info.title,"Track B");assert.equal(h.info[elapsed],8);
});

test("line offset, background cancellation and late timer deliveries are bounded",()=>{
  const h=host({source:"LRCLIB",offset:700});
  h.reply(h.tasks[0],lrc());
  assert.equal(h.pending()[0].delay,3.3);
  const stale=h.pending()[0];
  h.notify("UIApplicationWillResignActiveNotification");
  h.emit("mslBeat:",stale);
  assert.equal(h.pending().length,0);
  h.notify("UIApplicationDidBecomeActiveNotification");h.flush();
  assert.equal(h.pending().length,1);
  h.publish(song("Other track"));
  h.notify("UIApplicationWillResignActiveNotification");
  assert.ok(h.tasks[1].cancelled);
  h.reply(h.tasks[1],lrc("Other track"));
  assert.equal(h.pending().length,0);
});

test("multiple player notifications share one reconciliation and leave an unchanged timer alone",()=>{
  const h=host({source:"LRCLIB"});
  h.reply(h.tasks[0],lrc());
  for(let i=0;i<100;i++) h.invoke(playerName,"player:stateDidChange:",{});
  assert.equal(h.deferred.length,1);h.flush();
  assert.equal(h.timers.length,1);assert.equal(h.tasks.length,1);
  h.now+=1;
  h.info=song("Track B");
  h.invoke(playerName,"player:stateDidChange:",{});h.flush();
  assert.equal(h.tasks.length,2);assert.equal(h.pending().length,0);
});

test("exhausting a sizing budget passes the remaining cells through for that frame",()=>{
  const h=host();
  const content=view("Home_EvoPageImpl","",[view("Home_EvoPageImpl"),view("Discovery_PromoElement")]);
  const cell={contentView(){h.now+=0.005;return content;}};
  const attrs={copy:()=>({setHidden_:noop,setSize_:noop}),size:()=>[360,100]};
  const invoke=()=>h.invoke(cellName,"preferredLayoutAttributesFittingAttributes:",cell,()=>attrs);
  assert.notEqual(invoke(),attrs);assert.equal(invoke(),attrs);
  h.now+=0.02;assert.notEqual(invoke(),attrs);
});

const episodeID="testEpisode12345678901";
function podcast(h,id=episodeID) {
  let paused=false, start=h.now, pos=0, content=id, restricted=false;
  const moves=[];
  const state=obj({track:()=>obj({URI:()=> "spotify:episode:"+content,isAd:()=>false}),
    duration:()=>1200,isPaused:()=>paused,playbackSpeed:()=>1,
    disallowSeeking:()=>restricted,position:()=>pos+(paused?0:h.now-start)});
  const source=obj({state:()=>state,"seekTo:":noop,seekTo_:s=>{moves.push(s);set(s);}});
  const update=()=>h.invoke(playerName,"player:stateDidChange:",{},noop,source,state);
  function set(s,playing=true){pos=s;paused=!playing;start=h.now;update();}
  update();
  return {moves,update,set,replace:()=>{content="b".repeat(22);},block:()=>{restricted=true;}};
}
const markers=(id=episodeID)=>[{videoID:id,segments:[
  {actionType:"skip",category:"sponsor",segment:[10,24],videoDuration:1200},
  {actionType:"skip",category:"sponsor",segment:[23,29]},
  {actionType:"skip",category:"intro",segment:[35,39]},
  {actionType:"mute",category:"sponsor",segment:[45,50]},
  {actionType:"skip",category:"sponsor",segment:[51,1100]},
  {actionType:"skip",category:"sponsor",segment:[52,65],videoDuration:1300},
  {actionType:"skip",category:"sponsor",segment:[75,89]}
]}];

test("podcast lookup sends just the expected hash prefix and categories, filters and merges segments",()=>{
  const h=host({sponsor:true}), p=podcast(h);
  assert.equal(h.tasks.length,1);
  const u=new URL(h.tasks[0].url.absoluteString());
  assert.equal(u.hostname,"sponsor.ajay.app");
  assert.equal(u.pathname,"/api/skipSegments/"+createHash("sha256").update(episodeID).digest("hex").slice(0,5));
  assert.ok(!u.href.includes(episodeID));
  assert.equal(u.searchParams.get("service"),"Spotify");
  assert.deepEqual(JSON.parse(u.searchParams.get("categories")),["sponsor"]);
  h.reply(h.tasks[0],markers());
  assert.equal(h.pending()[0].delay,10);
  for(let i=0;i<100;i++)p.update();
  assert.equal(h.timers.length,1);assert.equal(h.tasks.length,1);
  h.beat();assert.deepEqual(p.moves,[29]);
  assert.equal(h.pending()[0].delay,46);
  h.beat();assert.deepEqual(p.moves,[29,89]);assert.equal(h.pending().length,0);
  p.set(9);assert.equal(h.pending().length,0);
});

test("manual scrubbing, pauses and disabling podcast skipping cancel scheduled work",()=>{
  const h=host({sponsor:true,intro:true}),p=podcast(h);
  h.reply(h.tasks[0],markers());
  p.set(14);
  assert.deepEqual(p.moves,[]);
  assert.equal(h.pending()[0].delay,21);
  p.set(15,false);assert.equal(h.pending().length,0);
  p.set(15);h.beat();assert.deepEqual(p.moves,[39]);
  const old=h.pending()[0];
  h.configure({sponsor:false});
  assert.equal(h.pending().length,0);
  h.emit("mslSegment:",old);assert.deepEqual(p.moves,[39]);
});

test("wrong episode, unsupported identifiers, unexpected duration and disabled controls never seek",()=>{
  for(const mode of ["replace","block","invalid","other","disabled"]) {
    const h=host({sponsor:mode!=="disabled"});
    if (mode==="disabled") {
      assert.equal(h.hooks.has(playerName+"/player:stateDidChange:"),false);
      assert.equal(h.hooks.has("SPTEsperantoPlayer/globalPlayerSubscription:gotStateUpdate:"),false);
      assert.equal(h.tasks.length,0);
      continue;
    }
    const p=podcast(h,mode==="invalid"?"bad/id":episodeID);
    if (mode==="invalid") {assert.equal(h.tasks.length,0);continue;}
    h.reply(h.tasks[0],markers(mode==="other"?"unrelated":episodeID));
    if (mode==="other") {assert.equal(h.pending().length,0);continue;}
    p[mode]();h.beat();assert.deepEqual(p.moves,[]);
  }
});

test("low power and serious thermal states stop network activity, restore metadata and cancel timers",()=>{
  const h=host({source:"LRCLIB",system:"Both lines",sponsor:true});
  h.reply(h.tasks[0],lrc());
  assert.equal(h.info.title,"A1");assert.equal(h.pending().length,1);
  h.low=true;h.notify("NSProcessInfoPowerStateDidChangeNotification");
  assert.equal(h.pending().length,0);assert.equal(h.info.title,"Track A");
  h.publish(song("Track B"));assert.equal(h.tasks.length,1);
  h.configure({lowPower:false});assert.equal(h.tasks.length,2);
  h.thermal=2;h.notify("NSProcessInfoThermalStateDidChangeNotification");
  assert.ok(h.tasks[1].cancelled);
  const p=podcast(h);
  assert.equal(h.tasks.length,2);
  h.thermal=0;h.notify("UIApplicationDidBecomeActiveNotification");
  p.update();assert.ok(h.tasks.at(-1).url.absoluteString().includes("sponsor.ajay.app"));
  h.toggle(false);assert.ok(h.tasks.at(-1).cancelled);
  assert.equal(h.pending().length+h.observers.size,0);
});

test("optional navigation, artist and playlist changes are scoped and reversible",()=>{
  const h=host({shuffle:true,verified:true,artistStats:true,creator:true,description:true,mini:true,analytics:true});
  const shuffle=view("UIButton","Components.UI.ShuffleButton");
  const keep=view("UIButton","SPTNowPlayingPlayButton");
  const controls=view("Controls","",[shuffle,keep]);h.win.addSubview_(controls);
  const vc={viewIfLoaded:()=>controls},c="_TtC20NowPlaying_ModesImpl28PlaybackControlsElementsUnit";
  h.invoke(c,"viewDidAppear:",vc);
  assert.ok(shuffle.hidden);assert.ok(!keep.hidden);
  h.invoke(c,"viewDidDisappear:",vc);assert.ok(!shuffle.hidden);
  const creator=view("FacepileView"),artist=view("Badge","ImageHeaderView.VerifiedBadge");
  const playlistName="_TtC28EncoreConsumerMobile_BaseKit19HeaderContentLayout";
  const artistName="_TtC35CreativeWorkPlatform_ImageHeaderKit15ImageHeaderView";
  for(const [name,child,id] of [[playlistName,creator,"PL.Header"],[artistName,artist,"creator-page"]]){
    const group=view(name,"",[child]);h.win.addSubview_(group);
    h.invoke(name,"didMoveToWindow",group);
    assert.equal(child.hidden,false);
    group.id=id;h.invoke(name,"didMoveToWindow",group);
    assert.equal(child.hidden,true);
  }
  assert.equal(h.fixed.get("logEventWithName:parameters:"),true);
  h.configure({verified:false,creator:false,analytics:false});
  assert.equal(h.fixed.get("logEventWithName:parameters:"),false);
  assert.equal(artist.hidden,false);assert.equal(creator.hidden,false);
});

test("center action only operates the visible play button, with no seek fallback",()=>{
  const h=host({middle:true}),b=view("UIButton","SPTNowPlayingPlayButton");
  let count=0;
  b.allControlEvents=()=>8192;b.sendActionsForControlEvents_=()=>count++;
  h.win.addSubview_(b);h.visible.set("UIControl",[b]);h.hit=b;
  h.point=[160,120];h.emit("mslTap:",h.cv.taps[0]);assert.equal(count,1);
  h.configure({middle:false});h.emit("mslTap:",h.cv.taps[0]);assert.equal(count,1);
});

test("optional blur reuses visible artwork and releases the effect on power changes",()=>{
  const h=host({blur:true,diagnostics:true});
  const image=view("UIImageView"),bitmap={sample:"cover"};
  image.image=()=>bitmap;
  h.cv["indexPathForItemAtPoint:"]=noop;h.cv.indexPathForItemAtPoint_=()=>({index:1});
  h.cv.cellForItemAtIndexPath_=()=>view("Cell","",[image]);
  h.invoke(bgName,"viewDidAppear:",h.vc);h.flush();
  const shade=h.base.children[0];
  assert.equal(shade.children[0].bitmap,bitmap);
  assert.equal(shade.children[1].name,"UIVisualEffectView");
  h.low=true;h.notify("NSProcessInfoPowerStateDidChangeNotification");
  assert.equal(h.base.children.length,0);
  h.low=false;h.notify("NSProcessInfoPowerStateDidChangeNotification");h.flush();h.flush();
  assert.equal(h.base.children.length,1);
  assert.equal(h.base.children[0].children[0].bitmap,bitmap);
  h.toggle(false);assert.equal(h.base.children.length,0);
  assert.equal(h.tasks.length+h.timers.length,0);
});

test("text styling and harmless activations reuse cached data, mounted controls and the single observer set",()=>{
  const h=host({source:"LRCLIB"});
  h.reply(h.tasks[0],lrc());
  h.configure({color:"Mint",alignment:"Right",font:"Large"});
  assert.equal(h.display().children[0].text,"A1");
  const n=h.scans.length;
  for (let i=0;i<10;i++) {
    h.notify("UIApplicationWillResignActiveNotification");
    h.notify("UIApplicationDidBecomeActiveNotification");h.flush();
  }
  assert.equal(h.scans.length,n);
  assert.equal(h.cv.taps.length,1);assert.equal(h.pending().length,1);
  assert.equal(h.tasks.length,1);
});

test("inactive song and podcast work cannot survive rapid switch changes",()=>{
  const h=host({source:"LRCLIB",system:"Both lines",sponsor:true});
  const old=h.tasks.at(-1);
  podcast(h);assert.ok(old.cancelled);
  const pod=h.tasks.at(-1);assert.notEqual(old,pod);
  h.reply(old,lrc());assert.equal(h.sent.length,0);
  h.toggle(false);h.reply(pod,markers());
  assert.ok(pod.cancelled);
  assert.equal(h.pending().length+h.observers.size+h.cv.taps.length,0);
});
