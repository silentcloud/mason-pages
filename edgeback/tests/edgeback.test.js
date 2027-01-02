// Behavioural tests for the shipping script, using a small model of the
// UIKit objects exposed to a resident JinSB tweak. No device is required.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const rootDir = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(rootDir, 'src/tweak.js'), 'utf8');
const meta = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/package.json')));
const config = meta.prefs;
const defaults = Object.fromEntries(config.filter(r => r.key).map(r => [r.key, r.default]));

function model(options = {}) {
  const settings = {...defaults, ...options.settings};
  let methods, target, switched, changed, clock = 1000, queue = [];
  const observers = new Map();
  const state = {
    events: [], logs: [], badges: new Set(), clicks: 0, scenes: [], keyboard: false, active: true,
    observers, settings
  };
  function invoke(selector, ...args) {
    if (!methods || !methods[selector]) throw Error('Unknown method ' + selector);
    return methods[selector][1](target, () => {}, ...args);
  }
  state.advance = (dt = 750) => {
    clock += dt;
    const old = queue;
    queue = [];
    for (const [time, fn] of old) time <= clock ? fn() : queue.push([time, fn]);
  };
  state.note = name => {
    const entry = observers.get(name + 'Notification');
    if (entry) invoke(entry, {name: () => name + 'Notification'});
  };
  const Center = {
    addObserver_selector_name_object_(who, sel, name) {
      assert.equal(who, target); assert(!observers.has(name)); observers.set(name, sel);
    },
    removeObserver_(who) { assert.equal(who, target); observers.clear(); }
  };
  const App = {
    connectedScenes: () => ({allObjects: () => state.scenes}),
    applicationState: () => state.active ? 0 : 2
  };
  const obj = (...kinds) => ({
    isEqual_(other) { return this === other; },
    isKindOfClass_: k => kinds.includes(k.type)
  });
  function view(parent, owner, ...kinds) {
    return {
      ...obj('UIView', ...kinds), parent, owner,
      affine: [1, 0, 0, 1, 0, 0],
      frame: () => [0, 0, 430, 932],
      transform() { return this.affine; },
      setTransform_(t) { this.affine = [...t]; },
      removeFromSuperview() { this.parent = null; },
      insertSubview_belowSubview_(item, above) {
        if (above.parent !== this) throw Error('Invalid parent');
        item.parent = this; state.host = item;
      },
      window() { return this.parent ? this.parent.window() : null; },
      isHidden: () => false,
      nextResponder() { return this.owner || this.parent; },
      superview() { return this.parent; },
      isDescendantOfView_(other) {
        for (let p = this.parent; p; p = p.parent) if (p === other) return true;
        return false;
      }
    };
  }
  function vc(nav, ...kinds) {
    return {
      ...obj('UIViewController', ...kinds), nav,
      isBeingPresented: () => false, isBeingDismissed: () => false,
      isMovingFromParentViewController: () => false, isMovingToParentViewController: () => false,
      isEditing: () => false, isModalInPresentation: () => false,
      navigationController() { return this.nav; },
      presentedViewController: () => null, transitionCoordinator: () => null,
      navigationItem: () => ({hidesBackButton: () => false}),
      viewIfLoaded() { return this.view; }
    };
  }
  state.createWindow = () => {
    const scene = {...obj('UIWindowScene'), activationState: () => 0, keyWindow() { return this.win; }};
    const win = {
      ...obj('UIWindow', 'UIView'), gestures: [], key: true, rect: [0, 0, 430, 932],
      windowScene: () => scene, isKeyWindow() { return this.key; },
      window() { return this; }, alpha: () => 1, isHidden: () => false,
      rootViewController() { return this.root; }, windowLevel: () => 0,
      bounds() { return this.rect; }, safeAreaInsets: () => [59, 0, 34, 0],
      hitTest_withEvent_(xy) { this.lastHit = xy; return xy[0]<80 && xy[1]<115 ? this.header || this : this.hit; },
      addSubview_(v) { state.badges.add(v); },
      addGestureRecognizer_(g) { this.gestures.push(g); g.host = this; },
      removeGestureRecognizer_(g) { this.gestures = this.gestures.filter(x => x !== g); g.host = null; }
    };
    const nav = vc(null, 'UINavigationController');
    const detail = vc(nav);
    win.root = nav;
    nav.view = view(win, nav);
    detail.view = view(nav.view, detail);
    win.hit = view(detail.view, null);
    nav.stack = [vc(nav), detail];
    nav.native = {isEnabled: () => true, state: () => 0};
    nav.viewControllers = () => [...nav.stack];
    nav.topViewController = () => nav.stack.at(-1);
    nav.visibleViewController = nav.topViewController;
    nav.interactivePopGestureRecognizer = () => nav.native;
    nav.popViewControllerAnimated_ = animated => {
      assert.equal(animated, true); state.events.push(['pop', win]); return nav.stack.pop();
    };
    scene.win = win;
    state.scenes.push(scene);
    return win;
  };
  const win = state.win = state.createWindow();
  state.nav = win.root;
  state.top = state.nav.topViewController();
  state.customHeader = (label,enabled=true) => {
    const b=win.header=view(state.top.view,null,'UIControl','UIButton');
    b.isUserInteractionEnabled=()=>true;b.isEnabled=()=>enabled;b.alpha=()=>1;
    b.accessibilityLabel=()=>label;b.accessibilityTraits=()=>1;
    b.bounds=()=>[0,0,44,44];b.allControlEvents=()=>64;
    b.sendActionsForControlEvents_=()=>state.events.push('button');
  };
  state.pages = () => {
    const prev = state.nav.stack[0];
    state.back = prev.view = view(null, prev);
    state.front = state.top.view;
    state.nav.popViewControllerAnimated_ = animated => {
      state.events.push(['pop', animated]); return state.nav.stack.pop();
    };
  };
  state.frame = (ms) => {
    state.advance(ms);
    const l = state.link;
    if (l && !l.stopped) invoke(l.action, l);
  };
  state.g = (window = win) => window.gestures[0];
  state.hit = (...kinds) => (win.hit = view(win.hit, null, ...kinds));
  state.web = () => {
    const web = state.hit('WKWebView');
    web.item = obj('WKBackForwardListItem');
    web.isLoading = () => false;
    web.canGoBack = () => true;
    web.backForwardList = () => ({currentItem: () => web.item});
    web.goBack = () => state.events.push(['web', win]);
    state.hit('WKContentView');
    return web;
  };
  state.scroll = () => {
    const s = state.hit('UIScrollView');
    s.isScrollEnabled = () => true;
    s.isPagingEnabled = s.alwaysBounceHorizontal = () => false;
    s.adjustedContentInset = () => [0, 8, 0, 8];
    s.contentSize = () => [414, 1600]; s.bounds = () => [0, 0, 430, 900];
    return s;
  };
  function gesture() {
    return {
      ...obj('UIScreenEdgePanGestureRecognizer'),
      initWithTarget_action_(t, sel) { assert.equal(t, target); this.action = sel; return this; },
      setEdges_(v) { this.edges = v; }, setName_(v) { this.name = v; },
      setDelegate_(v) { this.delegate = v; }, setEnabled_(v) { this.enabled = v; },
      setMinimumNumberOfTouches_(v) { this.min = v; }, setMaximumNumberOfTouches_(v) { this.max = v; },
      setDelaysTouchesEnded_(v) { this.delaysEnd = v; },
      setDelaysTouchesBegan_(v) { this.delay = v; }, setCancelsTouchesInView_(v) { this.cancel = v; },
      view() { return this.host; }, state() { return this.phase; },
      locationInView_() { return [this.x + this.dx, this.y + this.dy]; },
      translationInView_() { return [this.dx, this.dy]; }, velocityInView_() { return [this.vx, this.vy]; },
      begin(args = {}) {
        Object.assign(this, {x: 425, y: 320, dx: -12, dy: 1, vx: -83, vy: 0, phase: 0}, args);
        assert.equal(this.delegate, target);
        const receive='gestureRecognizer:shouldReceiveTouch:';
        if (methods[receive] && !invoke(receive,this,{locationInView_:()=>[this.x,this.y]})) return false;
        const accepted = invoke('gestureRecognizerShouldBegin:', this);
        if (accepted && !args.noCallback) this.send(1, this.dx, this.dy, this.vx);
        return accepted;
      },
      send(phase, dx, dy = 0, vx = 0) {
        Object.assign(this, {phase, dx, dy, vx}); invoke(this.action, this);
      },
      swipe(dx = -80) { if (!this.begin()) return false; this.send(2, dx); this.send(3, dx); return true; }
    };
  }
  function badge() {
    return {
      ...view(null, null),
      setBounds_(b) { this.rect = b; }, bounds() { return this.rect; }, setClipsToBounds_() {},
      initWithFrame_() { return this; }, setUserInteractionEnabled_(v) { this.interactive = v; },
      setAccessibilityElementsHidden_(v) { this.hiddenFromAX = v; },
      layer: () => ({setCornerRadius_() {}, setShadowOpacity_() {}, setShadowRadius_() {}, setShadowOffset_() {}}),
      addSubview_(v) { this.arrow = v; v.parent = this; }, removeFromSuperview() { this.parent = null; state.badges.delete(this); },
      setBackgroundColor_(v) { this.color = v; }, setCenter_(p) { this.center = p; }, setAlpha_(a) { this.alpha = a; }
    };
  }
  const classes = {
    UIApplication: {sharedApplication: () => App}, NSNotificationCenter: {defaultCenter: () => Center},
    UIScreenEdgePanGestureRecognizer: {alloc: gesture},
    UIPanGestureRecognizer: {alloc: gesture},
    UIView: {alloc: badge},
    NSRunLoop: {mainRunLoop: () => 'main'},
    CADisplayLink: {displayLinkWithTarget_selector_(t, action) {
      if (t !== target) throw Error('Wrong display link target');
      return state.link = {
        ...obj('CADisplayLink'), action,
        addToRunLoop_forMode_(loop, mode) { this.loop = loop; this.mode = mode; },
        invalidate() { this.stopped = true; }
      };
    }},
    UIImage: {systemImageNamed_: x => x},
    UIImageView: {alloc: () => ({initWithImage_() { return this; }, setFrame_() {}, setContentMode_() {}, setTintColor_() {}})},
    UIColor: {systemBackgroundColor: () => 'white', blackColor: () => 'black',
              systemBlueColor: () => 'blue', secondarySystemBackgroundColor: () => 'surface',
              whiteColor: () => 'white', labelColor: () => 'label'},
    UIImpactFeedbackGenerator: {alloc: () => ({
      initWithStyle_() { return this; }, prepare() {}, impactOccurred() { state.clicks++; }
    })}
  };
  const api = {
    cls: name => ({type: name, ...classes[name]}), log: msg => state.logs.push(msg),
    after: (seconds, fn) => queue.push([clock + seconds * 1000, fn]),
    pref: k => settings[k], onSwitch: f => { switched = f; }, onPrefs: f => { changed = f; },
    newClass: (_name, base, defs) => {
      assert.equal(base, 'NSObject'); methods = defs;
      return {alloc: () => ({init: () => (target = obj(base))})};
    }, Date: {now: () => clock}
  };
  if (options.offline) delete api.newClass;
  if (options.inactive) state.active = false;
  vm.runInNewContext(options.script || source, api, {timeout: 1000});
  state.toggle = on => switched(on);
  state.prefs = update => { Object.assign(settings, update); changed(); };
  state.verify = () => assert.deepEqual(state.logs.filter(x => x.includes('could not')), []);
  return state;
}

function check(name, fn, options) {
  test(name, () => { const s = model(options); fn(s, s.g()); s.verify(); });
}

check('right edge only, no permanent overlay or delayed taps', (s, g) => {
  assert.equal(s.win.gestures.length, 1);
  assert.equal(g.edges, 8);
  assert.equal(g.min, 1); assert.equal(g.max, 1);
  assert.equal(g.delay, false); assert.equal(g.delaysEnd, false); assert.equal(s.badges.size, 0);
  assert.equal(s.events.length, 0);
});
check('one native pop at release, never twice', (s, g) => {
  assert(g.begin());
  assert.deepEqual([...s.win.lastHit], [425, 320]);
  g.send(2, -70); g.send(2, -90);
  assert.equal(s.events.length, 0); assert.equal(s.clicks, 1);
  g.send(3, -80); g.send(3, -100);
  assert.deepEqual(s.events, [['pop', s.win]]); assert.equal(s.badges.size, 0);
});
check('noninteractive indicator follows the finger and retracts', (s, g) => {
  assert(g.begin());
  const b = [...s.badges][0]; const initial = b.center[0];
  assert.equal(b.interactive, false); assert.equal(b.hiddenFromAX, true); assert.equal(b.color, 'surface');
  g.send(2, -64); assert.equal(b.color, 'blue'); assert(b.center[0] < initial);
  g.send(2, -22); assert.equal(b.color, 'surface');
  g.send(2, -72); g.send(3, -20);
  assert.equal(s.events.length, 0); assert.equal(s.clicks, 1); assert.equal(s.badges.size, 0);
});
for (const [label, phase, dx, dy, vx] of [
  ['short swipe', 3, -63, 0, -900], ['reversal', 3, -70, 1, 300],
  ['diagonal release', 3, -65, 59, 0], ['cancelled', 4, -100, 0, 0],
  ['failed', 5, -100, 0, 0], ['nonfinite', 3, NaN, 0, 0]
]) check(label, (s, g) => {
  assert(g.begin()); g.send(phase, dx, dy, vx);
  assert.equal(s.events.length, 0); assert.equal(s.badges.size, 0);
});
for (const [label, args] of [
  ['vertical', {dy: 54}], ['wrong direction', {dx: 25, vx: 90}],
  ['zero velocity and translation', {dx: 0, vx: 0}],
  ['middle of screen', {x: 220}], ['invalid input', {dy: NaN}],
  ['top inset', {y: 35}], ['bottom inset', {y: 910}]
]) check('reject ' + label, (s, g) => {
  assert.equal(g.begin(args), false); assert.equal(s.badges.size, 0); assert.equal(s.clicks, 0);
});
check('edge began with velocity but zero translation', (s, g) => {
  assert(g.begin({dx: 0, dy: 0, vx: -200})); g.send(3, -64); assert.equal(s.events.length, 1);
});
for (const [label, modify] of [
  ['root page', s => s.nav.stack.shift()],
  ['alert or modal', s => s.nav.presentedViewController = () => ({})],
  ['editing', s => s.top.isEditing = () => true],
  ['modal lock', s => s.top.isModalInPresentation = () => true],
  ['transition', s => s.nav.transitionCoordinator = () => ({})],
  ['disabled native gesture', s => s.nav.native.isEnabled = () => false],
  ['native transition in progress', s => s.nav.native.state = () => 2],
  ['detached page', s => s.top.view = null],
  ['hit outside the page', s => s.win.hit = s.nav.view],
  ['hidden page', s => s.top.view.isHidden = () => true],
  ['covered page', s => s.nav.visibleViewController = () => s.nav.stack[0]],
  ['non-key window', s => s.win.key = false],
  ['overlay window', s => s.win.windowLevel = () => 1500],
  ['background', s => s.active = false],
  ['keyboard', s => s.note('UIKeyboardWillShow')],
  ['slider', s => s.hit('UIControl', 'UISlider')], ['text view', s => s.hit('UITextView')],
  ['input field', s => s.hit('UIControl', 'UITextField')], ['picker', s => s.hit('UIPickerView')],
  ['horizontal carousel', s => s.scroll().contentSize = () => [950, 300]],
  ['pager', s => s.scroll().isPagingEnabled = () => true],
  ['web with no prior page', s => s.web().canGoBack = () => false],
  ['loading browser', s => s.web().isLoading = () => true],
  ['web setting off', s => { s.web(); s.prefs({web: false}); }]
]) check('does not take a swipe on ' + label, (s, g) => {
  modify(s); assert.equal(g.swipe(), false); assert.equal(s.events.length, 0);
  assert.equal(s.badges.size, 0); assert.equal(s.clicks, 0);
});
check('normal vertical list permits back', (s, g) => {
  s.scroll(); assert(g.swipe()); assert.equal(s.events[0][0], 'pop');
});
check('web history wins and never falls through to native pop', (s, g) => {
  s.web(); assert(g.swipe()); assert.deepEqual(s.events, [['web', s.win]]); assert.equal(s.nav.stack.length, 2);
});
check('web with history works on a native root page', (s, g) => {
  s.nav.stack.shift(); s.web(); assert(g.swipe()); assert.equal(s.events[0][0], 'web');
});
for (const [label, change] of [
  ['rotation', s => { s.win.rect = [0, 0, 932, 430]; }],
  ['keyboard appeared', s => s.note('UIKeyboardDidShow')],
  ['previous page changed', s => { s.nav.stack[0] = {}; }],
  ['another detail pushed', s => { s.nav.stack.push(s.nav.stack[0]); }],
  ['modal appeared', s => { s.nav.presentedViewController = () => ({}); }],
  ['app deactivated', s => s.note('UIApplicationWillResignActive')],
  ['preferences changed', s => s.prefs({distance: 72})],
  ['window no longer key', s => { s.win.key = false; }]
]) check('cancel mid-drag if ' + label, (s, g) => {
  assert(g.begin()); g.send(2, -100); change(s); g.send(3, -100);
  assert.equal(s.events.length, 0); assert.equal(s.badges.size, 0);
});
check('web history changes before release', (s, g) => {
  const web = s.web(); assert(g.begin()); web.item = {}; g.send(3, -100);
  assert.equal(s.events.length, 0);
});
check('quiet mode and longer distance', (s, g) => {
  s.prefs({distance: 80, indicator: false, haptics: false});
  assert(g.begin()); g.send(2, -72); assert.equal(s.badges.size, 0); g.send(3, -72);
  assert.equal(s.events.length, 0); assert(g.swipe(-80)); assert.equal(s.events.length, 1); assert.equal(s.clicks, 0);
});
check('restrict to middle section, optional scroll override', (s, g) => {
  s.prefs({middle: true, avoidScroll: false}); assert.equal(g.begin({y: 110}), false);
  s.scroll().isPagingEnabled = () => true; assert(g.swipe()); assert.equal(s.events.length, 1);
});
check('avoids two rapid pops on three pages', (s, g) => {
  s.nav.stack.unshift(s.nav.stack[0]); s.nav.popViewControllerAnimated_ = () => s.events.push('pop');
  assert(g.swipe()); assert.equal(g.swipe(), false); s.advance(400);
  assert(g.swipe()); assert.equal(s.events.length, 2);
});
check('recognizer competition does not leave stale state', (s, g) => {
  assert(g.begin({noCallback: true})); s.advance(200); assert(g.swipe()); assert.equal(s.events.length, 1);
});
check('no duplicate gestures on key window changes', (s, g) => {
  const other = s.createWindow(); s.note('UIWindowDidBecomeKey'); s.note('UISceneDidActivate'); s.advance();
  assert.equal(other.gestures.length, 1); assert.equal(s.win.gestures.length, 1);
  assert(s.g(other).swipe()); assert.deepEqual(s.events, [['pop', other]]);
  other.key = false; s.note('UIWindowDidResignKey'); s.advance(); assert.equal(other.gestures.length, 0);
});
check('disable removes the arrow, recognizer and observers, enable once', (s, g) => {
  assert(g.begin()); s.toggle(false); s.advance(); assert.equal(s.win.gestures.length, 0);
  assert.equal(s.badges.size, 0); assert.equal(s.observers.size, 0); assert.equal(g.delegate, null);
  s.toggle(true); s.toggle(true); s.advance(); assert.equal(s.win.gestures.length, 1);
  assert(s.g().swipe()); assert.equal(s.events.length, 1);
});
check('start inactive, attach on activation', (s) => {
  assert.equal(s.win.gestures.length, 0); s.active = true; s.note('UIApplicationDidBecomeActive'); s.advance();
  assert(s.g().swipe()); assert.equal(s.events.length, 1);
}, {inactive: true});
check('without the resident API the tweak does nothing', (s) => {
  assert.equal(s.win.gestures.length, 0); assert.match(s.logs[0], /Stay without jinsb/);
}, {offline: true});
test('every installable package contains exactly the tested script and settings', () => {
  const repo = JSON.parse(fs.readFileSync(path.join(rootDir, '../jinsb/repo.json'), 'utf8'));
  const packages = repo.packages.filter(p => p.id.startsWith(meta.id + '.'));
  const records = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/apps.json'), 'utf8'));
  assert.equal(packages.length, records.length);
  const ids = new Set();
  for (const p of packages) {
    const target = records.find(a => p.app === a.app && p.id === 'local.edgeback.' + a.key && p.name === 'EdgeBack · ' + a.name);
    assert(target);
    const folder = path.join(rootDir,'src',target.custom ? target.key : '');
    const spec = JSON.parse(fs.readFileSync(path.join(folder,'package.json'),'utf8'));
    assert.equal(p.section, 'Apps'); assert.equal(p.script, fs.readFileSync(path.join(folder,'tweak.js'),'utf8'));
    assert.deepEqual(p.prefs, spec.prefs); assert.equal(p.version,spec.version);
    assert(!ids.has(p.id)); ids.add(p.id);
    const s = model({script: p.script}); assert(s.g().swipe()); assert.equal(s.events.length, 1); s.verify();
  }
});
function xDetail() {
  const repo=JSON.parse(fs.readFileSync(path.join(rootDir,'../jinsb/repo.json'),'utf8'));
  const p=repo.packages.find(item=>item.id==='local.edgeback.x');
  const settings=Object.fromEntries(p.prefs.filter(row=>row.key).map(row=>[row.key,row.default]));
  const s=model({script:p.script,settings});
  s.nav.native.isEnabled=()=>false;
  return s;
}
test('release X returns once on custom headers without beta diagnostics',()=>{
  const s=xDetail(),g=s.g();s.customHeader('Back to timeline');
  assert.equal(g.begin({x:395}),false);
  assert(g.begin());g.send(2,-112);assert.equal(s.clicks,1);assert.equal(s.badges.size,1);
  assert.deepEqual(s.logs,[]);g.send(3,-112);g.send(3,-112);
  assert.deepEqual(s.events,[['pop',s.win]]);assert.equal(s.g().swipe(),false);s.verify();
});
test('release X respects direct stack preference and disabled wrapper',()=>{
  const s=xDetail();s.customHeader('Back',false);s.prefs({directStack:false});
  assert.equal(s.g().swipe(),false);s.prefs({directStack:true});
  assert(s.g().swipe());assert.deepEqual(s.events,[['pop',s.win]]);s.verify();
});
test('release X uses the verified Back action without a second pop',()=>{
  const s=xDetail();s.customHeader('返回');assert(s.g().swipe());
  assert.deepEqual(s.events,['button']);s.verify();
});
test('release X follows rightwards and cancels on reversal',()=>{
  const s=xDetail(),g=s.g();s.pages();s.customHeader('Back to timeline');
  assert(g.begin());g.send(2,-165);assert.equal(s.front.affine[4],165);
  g.send(3,-15);s.frame(300);clean(s);assert.deepEqual(s.events,[]);s.verify();
});
for(const [label,change] of [
  ['keyboard',s=>s.note('UIKeyboardWillShow')],['modal',s=>s.top.presentedViewController=()=>({})],
  ['cancel',s=>s.customHeader('Cancel')],['editing',s=>s.top.isEditing=()=>true],
  ['changed stack',s=>s.nav.stack[0]={}]
]) test('release X aborts on '+label,()=>{
  const s=xDetail(),g=s.g();s.customHeader('Back',false);
  assert(g.begin());g.send(2,-120);change(s);g.send(3,-120);assert.deepEqual(s.events,[]);s.verify();
});

function clean(s) {
  assert.equal(s.back.superview(), null);
  assert.equal(s.host.superview(), null);
  assert.equal(s.front.transform()[4], 0);
  assert.equal(s.badges.size, 0);
  if (s.link) assert(s.link.stopped);
}
check('right-edge leftward swipe moves the front page RIGHT and reveals the prior page at left', (s,g) => {
  s.pages(); assert(g.begin()); g.send(2, -135);
  assert.equal(s.front.transform()[4], 135);
  assert.equal(s.host.transform()[4], -(430 - 135) / 4);
  assert.equal(s.back.superview(), s.host);
  assert.equal(s.host.interactive, false); assert.equal(s.host.hiddenFromAX, true);
  assert.equal(s.events.length, 0); assert.equal(s.badges.size, 0); assert.equal(s.clicks, 1);
  g.send(3, -135); assert.equal(s.events.length, 0); s.frame(70);
  assert(s.front.transform()[4] > 135 && s.front.transform()[4] < 430);
  assert.equal(s.link.loop, 'main'); assert.equal(s.link.mode, 'kCFRunLoopCommonModes');
  s.frame(200); s.frame(400); clean(s);
  assert.deepEqual(s.events, [['pop',false]]);
});
check('reversing the gesture restores the exact position, with no pop', (s,g) => {
  s.pages(); assert(g.begin()); g.send(2,-165); g.send(2,-35); g.send(3,-35);
  s.frame(45); assert(s.front.transform()[4] > 0 && s.front.transform()[4] < 35);
  s.frame(180); clean(s); assert.equal(s.events.length,0);
  assert(g.swipe()); s.frame(255); clean(s); assert.equal(s.events.length,1);
});
for(const [reason,change] of [
  ['system cancellation', (s,g) => g.send(4, -110)],
  ['keyboard opens', s => s.note('UIKeyboardWillShow')],
  ['screen rotates', (s,g) => { s.win.rect = [0,0,932,430]; g.send(3,-100); }],
  ['plugin disabled', s => s.toggle(false)],
  ['app backgrounds', s => s.note('UIApplicationWillResignActive')],
  ['top controller changes', (s,g) => { s.nav.stack.pop(); g.send(3,-160); }],
  ['app animation starts', (s,g) => { s.nav.transitionCoordinator = () => ({}); g.send(3,-150); }],
  ['alert opens', (s,g) => { g.send(3,-160); s.top.presentedViewController = () => ({}); }],
  ['settings changed during completion', (s,g) => { g.send(3,-130); s.prefs({follow:false}); }],
  ['display link timeout', (s,g) => { g.send(3,-130); s.advance(800); }],
  ['replacement previous page', (s,g) => { g.send(3,-130); s.nav.stack[0]={}; }]
]) check('follow mode cancels when '+reason, (s,g) => {
  s.pages(); assert(g.begin()); g.send(2,-145); change(s,g); s.frame(290);
  assert.equal(s.events.length,0); clean(s);
});
for(const [reason,change] of [
  ['turned off',s => s.prefs({follow:false})],
  ['already visible',s => s.back.parent=s.nav.view],
  ['different width',s => s.back.frame=()=>[0,0,320,600]],
  ['custom transform',s => s.front.affine[4]=10],
  ['insertion unavailable',s => s.nav.view.insertSubview_belowSubview_=()=>{throw Error('skip');}]
]) check('use arrow fallback when '+reason, (s,g) => {
  s.pages(); change(s);
  const parent=s.back.parent, pos=s.front.affine[4];
  assert(g.begin()); g.send(2,-125); assert.equal(s.badges.size,1); assert.equal(s.back.parent,parent);
  g.send(3,-125); assert.deepEqual(s.events,[['pop',true]]); assert.equal(s.front.affine[4],pos);
});
check('web history stays in web view even with both navigation views available', (s,g) => {
  s.pages(); s.web(); assert(g.swipe()); assert.equal(s.host,undefined); assert.equal(s.events[0][0],'web');
});
check('the app can reclaim a page or start its own transform without being overwritten', (s,g) => {
  s.pages(); assert(g.begin()); g.send(2,-135);
  s.back.parent=s.nav.view; s.front.affine[4]=70;
  g.send(3,-150); assert.equal(s.events.length,0); assert.equal(s.back.parent,s.nav.view);
  assert.equal(s.front.affine[4],70); assert.equal(s.host.parent,null);
});

test('X filters ordinary touches before reading the active window and root controller', () => {
  const s=xDetail(), g=s.g();
  const probes={};
  for (const key of ['bounds','isKeyWindow','windowLevel','windowScene','rootViewController']) {
    const orig=s.win[key];probes[key]=0;
    s.win[key]=function(...args){probes[key]++;return orig.apply(this,args);};
  }
  for(let i=0;i<1000;i++) assert.equal(g.begin({x:i%402}),false);
  assert.deepEqual(probes,{bounds:1000,isKeyWindow:0,windowLevel:0,windowScene:0,rootViewController:0});
  assert.equal(s.win.lastHit,undefined);
  s.win.key=false;assert.equal(g.begin({x:425}),false);s.win.key=true;
  s.win.rect=[0,0,932,430];assert.equal(g.begin({x:425}),false);
  assert.equal(g.begin({x:912,y:205}),true);
  g.send(4,-12);assert.equal(s.events.length,0);s.verify();
});
for (const [name,make] of [['WeChat',model],['X',xDetail]]) {
  test(name+' avoids redundant page writes but revalidates unchanged drags', () => {
    const s=make();s.pages();const g=s.g();assert(g.begin());
    let writes=0;
    const move=s.front.setTransform_;
    s.front.setTransform_=function(t){writes++;return move.call(this,t);};
    g.send(2,-95);assert.equal(s.front.affine[4],95);
    for(let n=0;n<40;n++) g.send(2,-95);
    assert.equal(writes,1);assert.equal(s.clicks,1);
    s.top.presentedViewController=()=>({});
    g.send(2,-95);g.send(3,-95);s.frame(300);
    assert.equal(writes,2);assert.equal(s.front.affine[4],0);
    assert.deepEqual(s.events,[]);s.verify();
  });
  test(name+' avoids repainting a stationary fallback arrow', () => {
    const s=make(),g=s.g();assert(g.begin());
    const b=[...s.badges][0];let position=0,opacity=0;
    b.setCenter_=()=>{position++;};b.setAlpha_=()=>{opacity++;};
    g.send(2,-90);g.send(2,-91);g.send(2,-91);g.send(2,-91,8);
    assert.equal(position,3);assert.equal(opacity,1);
    g.send(3,-13);assert.equal(s.badges.size,0);assert.deepEqual(s.events,[]);s.verify();
  });
}
