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
  const settings = {...defaults, diagnostics:false, ...options.settings};
  let methods, target, switched, changed, clock = 1000, queue = [];
  const observers = new Map();
  const state = {
    events: [], logs: [], badges: new Set(), clicks: 0, scenes: [], keyboard: false, active: true,
    observers, settings
  };
  function invoke(selector, ...arg) {
    if (!methods || !methods[selector]) throw Error('Unknown method ' + selector);
    return methods[selector][1](target, () => {}, ...arg);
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
    delegate: () => state.delegate || null,
    sendAction_to_from_forEvent_(selector,responder,command,event) {
      assert.equal(selector,'handleKeyCommand:');
      assert.equal(event,null);
      assert.equal(responder,state.delegate.nextResponder());
      assert.equal(command,state.latestEscape);
      state.events.push('escape');
      return !state.decline;
    },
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
      alpha:()=>1, isUserInteractionEnabled:()=>true, subviews:()=>[], isEditable:()=>true,
      isAccessibilityElement:()=>false, accessibilityLabel:()=>null, accessibilityTraits:()=>0,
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
      hitTest_withEvent_(xy) {
        this.lastHit = xy;
        if (xy[0] < 80 && xy[1] < 110) return this.header ? this.header(xy) : this;
        return this.hit;
      },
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
  state.view = view;
  state.button = (label='Back', events=null) => {
    const b = view(state.top.view,null,events===null?'CustomHeader':'UIControl');
    b.accessibilityLabel = () => label;
    b.bounds = () => [0,0,44,44];
    b.isAccessibilityElement = () => true;
    b.isEnabled = () => true;
    b.accessibilityTraits = () => 1;
    b.allControlEvents = () => events;
    b.sendActionsForControlEvents_ = mask => state.events.push(['control',mask]);
    b.accessibilityActivate = () => {state.events.push('button'); return true;};
    win.header = () => b;
    return b;
  };
  state.top = state.nav.topViewController();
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
      ...obj('UIPanGestureRecognizer'),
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
        if(!invoke('gestureRecognizer:shouldReceiveTouch:',this,{locationInView_:()=>[this.x,this.y]}))return false;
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
      addSubview_(v) { if (v.setText_) this.caption = v; else this.arrow = v; v.parent = this; },
      removeFromSuperview() { this.parent = null; state.badges.delete(this); },
      setBackgroundColor_(v) { this.color = v; }, setCenter_(p) { this.center = p; }, setAlpha_(a) { this.alpha = a; }
    };
  }
  const classes = {
    UIApplication: {sharedApplication: () => App}, NSNotificationCenter: {defaultCenter: () => Center},
    UIPanGestureRecognizer: {alloc: gesture},
    UIView: {alloc: badge},
    UILabel: {alloc: () => ({...badge(),setTextAlignment_() {},setTextColor_() {},setFont_() {},
      setText_(str) {this.text = str;}})},
    UIFont: {systemFontOfSize_: size => size},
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
  assert.equal(g.edges, undefined);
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
  ['disabled native gesture with stack fallback off', s => {
    s.nav.native.isEnabled = () => false; s.prefs({directStack:false});
  }],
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
  ['small pager', s => {const v=s.scroll();v.isPagingEnabled=()=>true;v.bounds=()=>[0,0,430,180];}],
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
function packaged(key) {
  const repo = JSON.parse(fs.readFileSync(path.join(rootDir,key,'repo.json')));
  assert.equal(repo.packages.length,1);
  const p=repo.packages[0];
  assert.equal(p.id,'local.edgeback.beta.'+key);
  assert.equal(p.app,key==='telegram'?'ph.telegra.Telegraph':'com.atebits.Tweetie2');
  assert.deepEqual(p.prefs,config.map(row=>row.key==='directStack'?{...row,default:key==='x'}:row));
  assert.equal(p.version,key==='x'?meta.version:'0.3.2');
  if(key==='x')assert.equal(p.script,source);
  return model({script:p.script, settings:Object.fromEntries(p.prefs.filter(r=>r.key).map(r=>[r.key,r.default]))});
}
test('X outer pager and noneditable text permit a right-edge pan',()=>{
  const s=packaged('x');
  s.scroll().isPagingEnabled=()=>true;
  s.hit('UITextView').isEditable=()=>false;
  assert(!s.g().begin({x:401})); assert(s.g().swipe());
  assert.equal(s.events.length,1); s.verify();
});
for(const key of ['telegram','x']) test(key+' diagnostics never arm on root',()=>{
  const s=packaged(key); s.nav.stack.shift();
  const g=s.g(); assert(g.begin()); g.send(2,-140);
  assert.equal([...s.badges][0].color,'surface');
  assert(s.logs.some(v=>v.includes('blocked root')));
  g.send(3,-140); assert.equal(s.events.length,0); assert.equal(s.clicks,0); s.verify();
});
test('Telegram uses the visible back action even without native pop',()=>{
  const s=packaged('telegram');s.nav.native.isEnabled=()=>false;s.button();
  assert(s.g().swipe()); assert.deepEqual(s.events,['button']); s.verify();
});
test('Telegram follow animation moves right and commits via the button once',()=>{
  const s=packaged('telegram');s.pages();s.button();
  const g=s.g();assert(g.begin());g.send(2,-112);assert.equal(s.front.affine[4],112);
  g.send(3,-112);s.frame(300);clean(s);assert.deepEqual(s.events,['button']);s.verify();
});
for(const mode of ['missing','ambiguous','replaced','hidden','declined','editing','cancel'])test('Telegram back protection '+mode,()=>{
  const s=packaged('telegram');const b=s.button();
  if(mode==='missing')s.win.header=null;
  if(mode==='hidden')b.isHidden=()=>true;
  if(mode==='ambiguous') {
    const other=s.button();
    s.win.header=([x])=>x<40?b:other;
  }
  if(mode==='declined')b.accessibilityActivate=()=>false;
  if(mode==='editing')s.top.isEditing=()=>true;
  const g=s.g();assert(g.begin());g.send(2,-125);
  if(mode==='replaced')s.button();
  g.send(3,mode==='cancel'?-16:-125);assert.deepEqual(s.events,[]);s.verify();
});

function caption(s) { return [...s.badges][0].caption.text; }
test('X disabled native gesture uses a verified button, never a direct pop',()=>{
  const s=packaged('x'), g=s.g();
  s.nav.native.isEnabled=()=>false;
  s.button('Go Back',64|8192);
  assert(g.begin());g.send(2,-32);
  assert.equal(caption(s),'X · 32/64 pt');
  g.send(2,-105);assert.equal(caption(s),'X · button');
  g.send(3,-105);g.send(3,-130);
  assert.deepEqual(s.events,[['control',64]]);
  assert.equal(s.nav.stack.length,2);
  s.verify();
});
test('custom TG header with an inaccessible child and Chinese accessibility action',()=>{
  const s=packaged('telegram');
  const back=s.button('返回');
  const child=s.view(back,null);
  s.win.header=()=>child;
  s.top.view.subviews=()=>{throw Error('do not traverse chat');};
  assert(s.g().swipe());assert.deepEqual(s.events,['button']);s.verify();
});
test('X Back in visible navigation bar can be a sibling of the page',()=>{
  const s=packaged('x');
  s.nav.native.isEnabled=()=>false;
  const bar=s.view(s.nav.view,null,'UINavigationBar');
  s.nav.navigationBar=()=>bar;
  s.button('返回上一頁',8192).parent=bar;
  assert(s.g().swipe());assert.deepEqual(s.events,[['control',8192]]);s.verify();
});
for(const key of ['telegram','x']) {
  test(key+' custom history on a single page uses the actual control only',()=>{
    const s=packaged(key);
    s.nav.stack.shift();s.button('Back',64);
    assert(s.g().swipe());assert.deepEqual(s.events,[['control',64]]);
    assert.equal(s.nav.stack.length,1);s.verify();
  });
  test(key+' custom controller outside a navigation stack',()=>{
    const s=packaged(key);
    s.win.root=s.top;s.top.nav=null;s.top.view.parent=s.win;
    s.button('返回');
    assert(s.g().swipe());assert.deepEqual(s.events,['button']);s.verify();
  });
}
const unreliableHeaders = [
  ['profile',(_,b)=>b.accessibilityLabel=()=>'Back to profile'],
  ['disabled',(_,b)=>b.isEnabled=()=>false],
  ['disabled trait',(_,b)=>b.accessibilityTraits=()=>257],
  ['outside page',(s,b)=>b.parent=s.nav.view],
  ['different tab',(s,b)=>b.parent=s.view(s.win,null)],
  ['in a scroll cell',(s,b)=>b.parent=s.view(s.top.view,null,'UIScrollView')],
  ['in a web view',(s,b)=>b.parent=s.view(s.top.view,null,'WKWebView')],
  ['oversize',(_,b)=>b.bounds=()=>[0,0,420,80]],
  ['different bar',(s,b)=>{
    b.parent=s.view(s.nav.view,null,'UINavigationBar');
    s.nav.navigationBar=()=>s.view(s.nav.view,null,'UINavigationBar');
  }]
];
for(const [title,modify] of [
  ['close',(_,b)=>b.accessibilityLabel=()=>'Close'],
  ['cancel',(_,b)=>b.accessibilityLabel=()=>'取消'],
  ['covered by a sheet',s=>s.top.presentedViewController=()=>({})],
  ['active system transition',s=>s.nav.native.state=()=>2]
]) test('X declines '+title+' in the leading header area',()=>{
  const s=packaged('x');
  s.nav.native.isEnabled=()=>false;
  const b=s.button('Back',64);modify(s,b);
  assert(s.g().swipe());assert.deepEqual(s.events,[]);assert.equal(s.clicks,0);s.verify();
});
for (const [title,modify] of unreliableHeaders) {
  test('X skips '+title+' button and pops one verified level',()=>{
    const s=packaged('x'),g=s.g();s.nav.native.isEnabled=()=>false;
    const b=s.button('Back',64);modify(s,b);
    s.nav.stack.unshift({});
    assert(g.begin());g.send(2,-104);
    assert.equal(caption(s),'X · stack');assert.equal(s.clicks,1);
    assert.equal(s.events.length,0);g.send(3,-104);g.send(3,-104);
    assert.deepEqual(s.events,[['pop',s.win]]);assert.equal(s.nav.stack.length,2);s.verify();
  });
  test('X skips '+title+' button and respects disabled stack fallback',()=>{
    const s=packaged('x');s.prefs({directStack:false});s.nav.native.isEnabled=()=>false;
    const b=s.button('Back',64);modify(s,b);
    assert(s.g().swipe());assert.deepEqual(s.events,[]);assert.equal(s.clicks,0);s.verify();
  });
}
for(const [title,change] of [
  ['label',(_,b)=>b.accessibilityLabel=()=>'Delete'],
  ['target event',(_,b)=>b.allControlEvents=()=>8192],
  ['keyboard',s=>s.note('UIKeyboardWillShow')],
  ['button visibility',(_,b)=>b.isHidden=()=>true],
  ['sheet',s=>s.top.presentedViewController=()=>({})],
  ['native availability',s=>s.nav.native.isEnabled=()=>true]
])test('X rechecks '+title+' on release',()=>{
  const s=packaged('x'),g=s.g();
  s.nav.native.isEnabled=()=>false;
  const b=s.button('Back',64);
  assert(g.begin());g.send(2,-110);assert.equal(s.clicks,1);
  change(s,b);g.send(3,-110);assert.deepEqual(s.events,[]);s.verify();
});
for (const [key,code,change] of [
  ['telegram','bar-locked',s=>s.button('Close')],
  ['telegram','no-esc',()=>{}],
  ['telegram','editing',s=>s.top.isEditing=()=>true],
  ['x','native-off',s=>{s.nav.native.isEnabled=()=>false;s.prefs({directStack:false});}],
  ['x','carousel',s=>s.scroll().contentSize=()=>[880,900]],
  ['x','sheet',s=>s.top.presentedViewController=()=>({})]
])test('on-screen reason '+code,()=>{
  const s=packaged(key),g=s.g();change(s);
  assert(g.begin());g.send(2,-155);
  assert.equal(caption(s),(key==='x'?'X':'TG')+' · '+code);
  assert(s.logs.some(l=>l.endsWith('blocked '+code)));
  g.send(3,-155);
  assert.equal(s.badges.size,0);assert.equal(s.clicks,0);assert.equal(s.events.length,0);
  assert(!s.logs.join(' ').includes('Close'));s.verify();
});
test('X vertical timeline with horizontal bounce and no horizontal range',()=>{
  const s=packaged('x');
  s.scroll().alwaysBounceHorizontal=()=>true;
  assert(s.g().swipe());assert.equal(s.events.length,1);s.verify();
});
test('diagnostics off still allows a verified Back, without captions',()=>{
  const s=packaged('telegram'),g=s.g();s.prefs({diagnostics:false});s.button('返回');
  assert(g.begin());g.send(2,-85);assert.equal([...s.badges][0].caption,undefined);
  g.send(3,-85);assert.deepEqual(s.events,['button']);s.verify();
});

// Reproduce the detail pages that previously stopped at native-off and no-tg-back.
function telegramShortcuts(s,input='UIKeyInputEscape') {
  const handler = {
    isEqual_(other) { return this === other; },
    respondsToSelector_:sel=>['handleKeyCommand:','keyCommands'].includes(sel),
    keyCommands:()=>{
      s.latestEscape={input:()=>input, modifierFlags:()=>0};
      return [
        {input:()=>'W',modifierFlags:()=>1048576},
        {input:()=>'\r',modifierFlags:()=>0},
        s.latestEscape
      ];
    },
    canPerformAction_withSender_:(sel,sender)=>sel==='handleKeyCommand:'&&sender===s.latestEscape
  };
  s.delegate={respondsToSelector_:sel=>sel==='nextResponder',nextResponder:()=>handler};
  return handler;
}
test('X native-off detail pops exactly one level with default settings',()=>{
  const s=packaged('x'),g=s.g();
  s.nav.native.isEnabled=()=>false;
  s.nav.stack.unshift({});
  assert(g.begin());g.send(2,-105);assert.equal(caption(s),'X · stack');
  assert.equal(s.events.length,0);assert.equal(s.clicks,1);
  g.send(3,-105);g.send(3,-105);
  assert.equal(s.events.length,1);assert.equal(s.nav.stack.length,2);
  assert.equal(g.swipe(),false);s.verify();
});
for (const input of ['UIKeyInputEscape','\u001b'])test('Telegram resolves registered Escape '+JSON.stringify(input),()=>{
  const s=packaged('telegram'),g=s.g();telegramShortcuts(s,input);
  assert(g.begin());const first=s.latestEscape;g.send(2,-110);
  assert.equal(caption(s),'TG · esc');assert.equal(s.events.length,0);
  g.send(3,-110);g.send(3,-110);assert.notEqual(first,s.latestEscape);
  assert.deepEqual(s.events,['escape']);s.verify();
});
test('Telegram app declining Escape never triggers a second action',()=>{
  const s=packaged('telegram');telegramShortcuts(s);s.decline=true;
  s.prefs({directStack:true});assert(s.g().swipe());s.advance(900);
  assert.deepEqual(s.events,['escape']);s.verify();
});
test('Telegram button has priority over Escape and stack',()=>{
  const s=packaged('telegram');s.prefs({directStack:true});telegramShortcuts(s);s.button();
  assert(s.g().swipe());assert.deepEqual(s.events,['button']);s.verify();
});
test('Telegram direct fallback requires explicit opt-in without Escape',()=>{
  const s=packaged('telegram');assert(s.g().swipe());assert.equal(s.events.length,0);
  s.prefs({directStack:true});assert(s.g().swipe());assert.equal(s.events.length,1);
  assert.equal(s.nav.stack.length,1);s.advance();assert(s.g().swipe());
  assert.equal(s.events.length,1);s.verify();
});
for (const [reason,modify] of [
  ['no command',h=>h.keyCommands=()=>[]],
  ['return key only',h=>h.keyCommands=()=>[{input:()=>'\r',modifierFlags:()=>0}]],
  ['modified Escape',h=>h.keyCommands=()=>[{input:()=>'UIKeyInputEscape',modifierFlags:()=>1048576}]],
  ['multiple Escapes',h=>h.keyCommands=()=>[1,2].map(()=>({input:()=>'UIKeyInputEscape',modifierFlags:()=>0}))],
  ['disabled action',h=>h.canPerformAction_withSender_=()=>false],
  ['different responder',h=>h.respondsToSelector_=()=>false]
]) test('Telegram ignores '+reason,()=>{
  const s=packaged('telegram');modify(telegramShortcuts(s));assert(s.g().swipe());
  assert.equal(s.events.length,0);assert.equal(s.clicks,0);s.verify();
});
for (const mode of ['x','esc','direct']) {
  function detail(){
    const s=packaged(mode==='x'?'x':'telegram');
    if(mode==='x')s.nav.native.isEnabled=()=>false;
    if(mode==='esc')telegramShortcuts(s);
    if(mode==='direct')s.prefs({directStack:true});
    return s;
  }
  test(mode+' follow moves right and commits once',()=>{
    const s=detail();s.pages();const g=s.g();
    assert(g.begin());g.send(2,-95);assert.equal(s.front.affine[4],95);
    g.send(3,-95);assert.equal(s.events.length,0);s.frame(300);s.frame(500);
    clean(s);assert.deepEqual(s.events,mode==='esc'?['escape']:[['pop',false]]);s.verify();
  });
  for (const [reason,modify] of [
    ['previous changes',s=>s.nav.stack[0]={}],
    ['stack depth changes',s=>s.nav.stack.unshift({})],
    ['input starts',s=>s.note('UIKeyboardWillShow')],
    ['sheet appears',s=>s.top.presentedViewController=()=>({})],
    ['edit begins',s=>s.top.isEditing=()=>true],
    ['cancel button appears',s=>s.button('取消')],
    ['transition begins',s=>s.nav.transitionCoordinator=()=>({})],
    ['drag reverses',(s,g)=>g.send(3,-20)]
  ])test(mode+' cancels when '+reason,()=>{
    const s=detail(),g=s.g();assert(g.begin());g.send(2,-112);
    assert.equal(s.clicks,1);modify(s,g);g.send(3,-112);
    assert.deepEqual(s.events,[]);s.verify();
  });
  test(mode+' root never pops or opens search',()=>{
    const s=detail();s.nav.stack.shift();s.g().swipe();
    assert.equal(s.events.length,0);assert.equal(s.clicks,0);s.verify();
  });
}
test('Telegram handler replacement invalidates the pending command',()=>{
  const s=packaged('telegram');telegramShortcuts(s);
  const g=s.g();assert(g.begin());g.send(2,-100);telegramShortcuts(s);
  g.send(3,-100);assert.deepEqual(s.events,[]);s.verify();
});
test('Telegram missing Escape at release never falls through to direct pop',()=>{
  const s=packaged('telegram');telegramShortcuts(s);s.prefs({directStack:true});
  const g=s.g();assert(g.begin());g.send(2,-100);s.delegate=null;
  g.send(3,-100);assert.deepEqual(s.events,[]);s.verify();
});

function xCustomHeader() {
  const s=packaged('x');s.nav.native.isEnabled=()=>false;
  const back=s.button('Back',64),wrapper=s.view(s.top.view,null,'UIControl');
  wrapper.isEnabled=()=>false;
  back.parent=wrapper;
  return s;
}
test('X disabled wrapper does not block follow or invoke the wrapped control',()=>{
  const s=xCustomHeader(),g=s.g();s.pages();
  assert(g.begin());g.send(2,-109);assert.equal(s.front.affine[4],109);
  g.send(3,-109);s.frame(310);s.frame(700);
  assert.deepEqual(s.events,[['pop',false]]);clean(s);s.verify();
});
for(const [name,change] of [
  ['modal',s=>s.top.presentedViewController=()=>({})],
  ['alert action',s=>s.button('Close',64)],
  ['edit',s=>s.top.isEditing=()=>true],
  ['keyboard',s=>s.note('UIKeyboardWillShow')],
  ['stack update',s=>s.nav.stack[0]={}],
  ['tab switch',s=>s.nav.visibleViewController=()=>s.nav.stack[0]],
  ['transition',s=>s.nav.transitionCoordinator=()=>({})],
  ['rightward reversal',(_,g)=>g.send(3,-10)]
])test('X custom header still cancels on '+name,()=>{
  const s=xCustomHeader(),g=s.g();
  assert(g.begin());g.send(2,-106);assert.equal(caption(s),'X · stack');
  change(s,g);g.send(3,-106);assert.deepEqual(s.events,[]);s.verify();
});
test('X custom header on the root page cannot initiate a pop',()=>{
  const s=xCustomHeader();s.nav.stack.shift();
  assert(s.g().swipe());assert.equal(s.clicks,0);assert.deepEqual(s.events,[]);s.verify();
});
test('X disabled Cancel still blocks both button and stack paths',()=>{
  const s=packaged('x');s.nav.native.isEnabled=()=>false;
  s.button('Cancel',64).isEnabled=()=>false;
  const g=s.g();assert(g.begin());g.send(2,-90);assert.equal(caption(s),'X · bar-action');
  g.send(3,-90);assert.deepEqual(s.events,[]);s.verify();
});
