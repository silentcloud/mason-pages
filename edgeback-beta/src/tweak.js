// EdgeBack • a right-edge gesture in the selected app's own UIKit window.
// The header probe never synthesizes touches. It checks button accessibility
// labels locally, without logging labels or reading chat / post text.
(function edgeBack() {
  "use strict";
  if (typeof newClass !== "function") {
    log("EdgeBack needs Stay without jinsb. Enable it in Log settings and inject this app again.");
    return;
  }

  const App = cls("UIApplication").sharedApplication();
  const Center = cls("NSNotificationCenter").defaultCenter();
  const telegram = false;
  const Edge = cls("UIPanGestureRecognizer");
  const edgeWidth = 28;
  const appTag = telegram ? "TG" : "X";
  const trace = text => {
    if (settings && settings.diagnostics) log("EB " + appTag + " " + text);
  };
  const gestureName = "EdgeBack.Beta.3";
  const same = (a, b) => a === b || !!(a && b && a.isEqual_(b));
  const is = (object, kind) => !!(object && kind && object.isKindOfClass_(kind));
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  const flag = (key, fallback) => {
    const value = pref(key);
    return value == null ? fallback : !!value;
  };
  const WindowScene = cls("UIWindowScene");
  const Nav = cls("UINavigationController");
  const Controller = cls("UIViewController");
  const Scroll = cls("UIScrollView");
  const Bar = cls("UINavigationBar");
  const Button = cls("UIButton");
  const Control = cls("UIControl"), TextView = cls("UITextView"), Picker = cls("UIPickerView");
  const controls = ["UISlider", "UISwitch", "UITextField", "UIDatePicker",
    "UISegmentedControl"].map(k => cls(k)).filter(Boolean);
  let enabled = false, keyboard = false, pending = false, idleUntil = 0;
  let settings, target, active = null, bound = [], errorCount = 0;

  function configure() {
    settings = {
      distance: clamp(Number(pref("distance")) || 64, 40, 120),
      follow: flag("follow", true),
      indicator: flag("indicator", true),
      haptics: flag("haptics", true),
      web: flag("web", true),
      avoidScroll: flag("avoidScroll", true),
      directStack: flag("directStack", !telegram),
      diagnostics: flag("diagnostics", true),
      band: flag("middle", false)
    };
  }

  function attempt(stage, fn, fallback) {
    try { return fn(); }
    catch (_) {
      // Diagnostics deliberately contain no controller descriptions, text or URLs.
      if (errorCount++ < 3) log("EdgeBack could not complete " + stage + ".");
      return fallback;
    }
  }

  function ready(win) {
    if (!win || !win.isKeyWindow() || win.isHidden() || win.alpha() < 0.95 ||
        Math.abs(win.windowLevel()) > 0.01 || !win.rootViewController()) return false;
    const scene = win.windowScene();
    return !!scene && scene.activationState() === 0 && App.applicationState() === 0;
  }

  function windows() {
    const out = [];
    const scenes = App.connectedScenes().allObjects() || [];
    for (const scene of scenes) {
      if (!is(scene, WindowScene) || scene.activationState() !== 0) continue;
      const win = scene.keyWindow();
      if (ready(win)) out.push(win);
    }
    return out;
  }

  let reason;
  function reject(code) { reason = code; return null; }
  function blocked(vc) {
    if (vc.presentedViewController()) return "sheet";
    if (vc.transitionCoordinator() || vc.isBeingPresented() || vc.isBeingDismissed() ||
        vc.isMovingFromParentViewController() || vc.isMovingToParentViewController()) return "transition";
    if (vc.isEditing()) return "editing";
    if (vc.isModalInPresentation()) return "modal-lock";
    return null;
  }

  const within = (v, parent) => !!parent && (same(v, parent) || v.isDescendantOfView_(parent));
  const backName = /^(?:back|go back|返回|返回上一[页頁级級]|上一[页頁]|后退|後退|回上頁)$/i;
  const otherAction = /^(?:close|cancel|done|discard|delete|save|clear all|关闭|關閉|取消|完成|放弃|放棄|删除|刪除|保存|儲存|清空)$/i;
  // Probe the top-leading header, never the full feed or chat hierarchy.
  // Position alone is never actionable. Both apps can put Close, Cancel,
  // a profile icon or a menu in exactly the same place as Back.
  function headerBack(win, page, nav, Web) {
    const [top, left] = win.safeAreaInsets();
    const seen = [];
    let result = null, skipButton = false;
    for (const [x,y] of [[32,24], [52,26], [20,22], [38,38]]) {
      const hit = win.hitTest_withEvent_([left+x, top+y], null);
      if (!hit || same(hit, win) || seen.some(v => same(v, hit))) continue;
      seen.push(hit);
      let candidate = null, bar = null;
      for (let v = hit, i = 0; v && !same(v, win) && i < 32; ++i, v = v.superview()) {
        if (is(v, Web) || is(v, Scroll) || is(v, TextView) || is(v, Picker)) {
          if (candidate) skipButton = true;
          candidate = null;
          break;
        }
        if (is(v, Bar)) bar = v;
        if (same(v, page) || bar) break;
        if (v.isHidden() || v.alpha() < 0.1 || !v.isUserInteractionEnabled()) {
          candidate = null;
          break;
        }
        const control = is(v, Control);
        if (!control && !v.isAccessibilityElement()) continue;
        const traits = v.accessibilityTraits();
        const disabled = (control && !v.isEnabled()) || (traits & 256);
        if (disabled) skipButton = true;
        if (!(traits & 1) && !is(v, Button)) continue; // button
        const label = v.accessibilityLabel();
        if (typeof label !== "string") continue;
        // An explicit non-navigation action is a reason to stop. A disabled
        // wrapper or a custom label only disqualifies the control itself.
        if (otherAction.test(label.trim())) return reject("bar-action");
        if (/^back to .+/i.test(label.trim())) { skipButton = true; continue; }
        if (candidate || disabled || !backName.test(label.trim())) continue;
        const [, , width, height] = v.bounds();
        if (!(width >= 16 && width <= 164 && height >= 16 && height <= 80)) { skipButton = true; continue; }
        const events = control ? v.allControlEvents() : 0;
        // Dispatch only one registered action. A custom accessibility button
        // (including Telegram's glass back control) handles its own activation.
        const event = (events & 64) || (events & 8192); // touchUpInside, primaryActionTriggered
        candidate = {button:v, event};
      }
      if (!candidate) continue;
      if (!same(candidate.button.window(), win) || (!within(candidate.button, page) &&
          !(bar && nav && within(bar, nav.viewIfLoaded()) && same(nav.navigationBar(), bar)))) {
        skipButton = true;
        continue;
      }
      if (result && !same(result.button, candidate.button)) return reject("multi-back");
      result = candidate;
    }
    return skipButton ? reject("bar-skipped") : result;
  }

  // Telegram's app delegate exposes its KeyShortcutsController as the next
  // responder. Use only its currently registered, unmodified Escape command.
  // Fetch it again on release: Telegram rebuilds command objects on each query.
  function telegramEscape() {
    const delegate = App.delegate();
    if (!delegate || !delegate.respondsToSelector_("nextResponder")) return null;
    const responder = delegate.nextResponder();
    if (!responder || !responder.respondsToSelector_("handleKeyCommand:") ||
        !responder.respondsToSelector_("keyCommands")) return null;
    const commands = responder.keyCommands() || [];
    let escape = null;
    for (const command of commands) {
      if (command.modifierFlags() !== 0) continue;
      const input = command.input();
      if (input !== "UIKeyInputEscape" && input !== "\u001b") continue;
      if (escape) return null;
      escape = command;
    }
    if (!escape || !responder.canPerformAction_withSender_("handleKeyCommand:", escape)) return null;
    return {responder, command:escape};
  }

  function horizontal(view) {
    if (!settings.avoidScroll || !is(view, Scroll) || !view.isScrollEnabled()) return false;
    // An outer screen-sized pager should not exclude every detail inside it.
    const b = view.bounds(), w = view.window().bounds();
    const outer = b[2] >= w[2] - 2 && b[3] >= w[3] * 0.75;
    if (outer && view.isPagingEnabled()) return false;
    const pad = view.adjustedContentInset();
    return view.isPagingEnabled() || (!outer && view.alwaysBounceHorizontal()) ||
      view.contentSize()[0] + pad[1] + pad[3] > view.bounds()[2] + 2;
  }

  // Identify the visible route under the starting point. Never walk through
  // a sheet, use a different tab, or activate an arbitrary leading item.
  function route(win, origin) {
    reason = "window-error";
    if (!enabled || keyboard || !ready(win)) return reject("inactive");
    const root = win.rootViewController();
    const rootBlock = blocked(root);
    if (rootBlock) return reject(rootBlock);
    reason = "hit-error";
    const hit = win.hitTest_withEvent_(origin, null);
    if (!hit || same(hit, win)) return reject("no-hit");
    const Web = cls("WKWebView"); // WebKit may load well after startup.
    let web = null, nav = null, ownerPage = null, reached = false;
    for (let v = hit, i = 0; v && i < 64; ++i, v = v.superview()) {
      if (same(v, win)) { reached = true; break; }
      if ((is(v, TextView) && v.isEditable()) || is(v, Picker) ||
          (is(v, Control) && controls.some(c => is(v, c)))) return reject("input");
      if (horizontal(v)) return reject("carousel");
      if (is(v, Web)) web = v;
      const owner = v.nextResponder();
      if (is(owner, Controller)) {
        const ownerBlock = !same(owner, root) && blocked(owner);
        if (ownerBlock) return reject(ownerBlock);
        if (!ownerPage) ownerPage = owner;
        if (!nav) nav = is(owner, Nav) ? owner : owner.navigationController();
      }
    }
    if (!reached) return reject("detached");

    if (web) {
      // An embedded browser is its own route. Never pop the enclosing page
      // when history is empty or when a navigation fails.
      if (!settings.web || web.isLoading() || !web.canGoBack() || !same(web.window(), win)) return reject("web");
      const current = web.backForwardList().currentItem();
      if (!current) return reject("web");
      return { type: "web", view: web, page: current };
    }

    reason = "nav-error";
    if (!nav && is(root, Nav)) nav = root;
    if (!is(nav, Nav)) nav = null;
    const navBlock = nav && !same(nav, root) && blocked(nav);
    if (navBlock) return reject(navBlock);
    const stack = nav && nav.viewControllers();
    const top = nav ? nav.topViewController() : ownerPage;
    if (!top) return reject(nav ? "root" : "no-nav");
    if (nav && (!stack || !same(top, stack[stack.length - 1]))) return reject("stack-change");
    const topBlock = blocked(top);
    if (topBlock) return reject(topBlock);
    const shown = !telegram && nav && nav.visibleViewController();
    if (shown && !same(shown, top)) return reject("covered");
    const pageView = top.viewIfLoaded();
    if (!pageView || !same(pageView.window(), win) || pageView.isHidden() ||
        !within(hit, pageView)) return reject("page-mismatch");
    const previous = stack && stack.length > 1 ? stack[stack.length - 2] : null;
    const nativePop = !telegram && nav && nav.interactivePopGestureRecognizer();
    if (nativePop && (nativePop.state() === 1 || nativePop.state() === 2)) return reject("busy");
    if (!telegram && previous && (nativePop ? nativePop.isEnabled() : !top.navigationItem().hidesBackButton())) {
      return {type:"nav", view:nav, page:top, previous};
    }
    // A custom stack may live inside a single UIKit page. Only use a
    // verified Back action there, never pop a root controller.
    reason = "bar-error";
    const action = headerBack(win, pageView, nav, Web);
    if (action) return {type:"button", view:nav || top, page:top, previous, ...action};
    if (reason === "multi-back" || reason === "bar-action") return null;
    if (reason === "bar-skipped" && telegram) return null;
    if (!nav) return reject("no-nav");
    if (!previous) return reject("root");
    if (same(top, previous) || stack.length < 2) return reject("stack-change");
    const detail = {view:nav, page:top, previous, depth:stack.length};
    if (telegram) {
      const shortcut = attempt("Telegram Escape", telegramEscape, null);
      if (shortcut) return {type:"esc", ...detail, ...shortcut};
      if (!settings.directStack) return reject("no-esc");
    } else {
      if (!nativePop) return reject("no-back");
      if (!settings.directStack) return reject("native-off");
      // Ignore unreliable header metadata, never send an action to it.
      // The foreground page and its predecessor must still be the ones
      // the gesture started on. unchanged() checks them again on release.
      if (reason === "bar-skipped") trace("header skipped, using stack");
    }
    // A disabled edge gesture on X does not imply an empty navigation stack.
    // Telegram's direct pop can skip its Back confirmation, so it is opt-in.
    return {type:"stack", ...detail};
  }

  function unchanged(a, b) {
    return !!(a && b && a.type === b.type && same(a.view, b.view) &&
      same(a.button, b.button) && a.event === b.event && same(a.page, b.page) &&
      same(a.previous, b.previous) && a.depth === b.depth && same(a.responder, b.responder));
  }

  // Filter at touch-down, before a normal pan can compete with a list.
  function edgeTouch(g, touch) {
    const w = g.view();
    if (!enabled || keyboard || !ready(w)) return false;
    const x = touch.locationInView_(w)[0], width = w.bounds()[2];
    if (!(x >= width - edgeWidth && x <= width)) return false;
    trace("touch");
    return true;
  }

  function accepts(g) {
    if (!enabled || active || keyboard || Date.now() < idleUntil ||
        !bound.some(item => same(item.g, g))) return false;
    const win = g.view();
    if (!ready(win)) return false;
    const [x, y] = g.locationInView_(win);
    const [dx, dy] = g.translationInView_(win);
    const [vx, vy] = g.velocityInView_(win);
    const [, , width, height] = win.bounds();
    const [top, , bottom] = win.safeAreaInsets();
    const origin = [clamp(x - dx, 0, width - 1), y - dy];
    const inset = settings.band ? height * 0.20 : 0;
    if (![x, y, dx, dy, vx, vy, width, height].every(Number.isFinite) ||
        x - dx < width - edgeWidth || width < 200 || height < 240 || origin[1] < Math.max(top + 10, inset) ||
        origin[1] > height - Math.max(bottom + 18, inset)) return false;
    // The touch delegate checks the edge. Direction is checked again
    // on release. A stationary .began may have velocity but zero translation.
    if (dx > 0 || vx > 0 || (dx < -2 ? -dx < Math.abs(dy) * 1.45 : -vx <= Math.abs(vy) * 1.45)) return false;
    reason = "lookup-error";
    const path = attempt("route", () => route(win, origin), null);
    trace(path ? "route " + path.type : "blocked " + reason);
    if (!path && !settings.diagnostics) return false;
    active = { g, win, origin, width, height, path, reason, armed: false, started: false };
    const ticket = active;
    // A competing recognizer can win before UIKit sends .began.
    after(0.18, () => { if (active === ticket && !ticket.started) clear(); });
    return true;
  }

  // Borrow a detached, already loaded page only for this gesture. UIKit keeps
  // ownership of the stack and navigation bar. No screenshots or app delegate
  // replacement. A missing or attached previous view keeps the arrow path.
  const shift = x => [1, 0, 0, 1, x, 0];
  function atShift(view, x) {
    const t = view.transform(), expected = shift(x);
    return t && t.length === 6 && t.every((n, i) => Math.abs(n - expected[i]) < 0.01);
  }

  function beginSlide(s) {
    if (!settings.follow || !s.path || !s.path.previous || s.path.type === "web") return;
    const {previous, page, view: nav} = s.path;
    const front = page.viewIfLoaded(), back = previous && previous.viewIfLoaded();
    if (!front || !back || same(front, back) || back.superview() || back.window() ||
        back.isHidden() || blocked(previous) || !same(previous.navigationController(), nav) ||
        !atShift(front, 0) || !atShift(back, 0)) return;
    const parent = front.superview(), a = front.frame(), b = back.frame();
    if (!parent || !same(parent.window(), s.win) || !a.every(Number.isFinite) || !b.every(Number.isFinite) ||
        Math.abs(a[2] - s.width) > 2 || Math.abs(b[2] - a[2]) > 2 ||
        a[3] < s.height * 0.55 || Math.abs(b[3] - a[3]) > 110) return;
    const View = cls("UIView"), Color = cls("UIColor");
    const host = View.alloc().initWithFrame_(a);
    host.setBounds_([b[0], b[1], a[2], a[3]]);
    host.setBackgroundColor_(Color.systemBackgroundColor());
    host.setUserInteractionEnabled_(false);
    host.setAccessibilityElementsHidden_(true);
    host.setClipsToBounds_(true);
    const shade = View.alloc().initWithFrame_(host.bounds());
    shade.setBackgroundColor_(Color.blackColor());
    shade.setUserInteractionEnabled_(false);
    const slide = {front, back, host, shade, parent, x: 0, moved: false};
    s.slide = slide;
    try {
      host.addSubview_(back);
      if (s !== active || s.slide !== slide) return;
      host.addSubview_(shade);
      parent.insertSubview_belowSubview_(host, front);
      if (s !== active || !same(back.superview(), host) || !same(host.superview(), parent)) {
        removeSlide(s);
      }
    } catch (_) {
      removeSlide(s);
    }
  }

  function removeSlide(s) {
    const v = s.slide;
    if (!v) return;
    s.slide = null;
    if (v.link) attempt("display link cleanup", () => v.link.invalidate());
    attempt("page position", () => {
      if (v.moved && atShift(v.front, v.x)) v.front.setTransform_(shift(0));
    });
    attempt("previous page cleanup", () => {
      if (same(v.back.superview(), v.host)) v.back.removeFromSuperview();
    });
    attempt("page container cleanup", () => v.host.removeFromSuperview());
  }

  function validSlide(s) {
    const v = s.slide;
    if (!v || !enabled || keyboard || !ready(s.win)) return false;
    const bounds = s.win.bounds();
    return bounds[2] === s.width && bounds[3] === s.height &&
      same(v.front.superview(), v.parent) && same(v.host.superview(), v.parent) &&
      same(v.back.superview(), v.host) && same(v.front.window(), s.win) &&
      same(s.path.view.topViewController(), s.path.page) && !s.path.view.transitionCoordinator() &&
      !s.win.rootViewController().presentedViewController() && !s.path.page.presentedViewController() &&
      atShift(v.front, v.x);
  }

  function moveSlide(s, x) {
    const v = s.slide, d = clamp(x, 0, s.width);
    v.host.setTransform_(shift(-0.25 * (s.width - d)));
    v.shade.setAlpha_(0.13 * (1 - d / s.width));
    v.front.setTransform_(shift(d));
    v.moved = true;
    v.x = d;
  }

  function commitPath(path, animated) {
    if (path.type === "esc") {
      // Telegram may show a confirmation or decline. Never follow this with a pop.
      const sent = App.sendAction_to_from_forEvent_("handleKeyCommand:", path.responder, path.command, null);
      trace(sent ? "escape sent" : "escape declined");
    } else if (path.type === "button") {
      if (path.event) {
        path.button.sendActionsForControlEvents_(path.event);
        trace("back action sent");
      } else {
        const handled = path.button.accessibilityActivate();
        trace(handled ? "button handled" : "button declined");
      }
    } else if (path.type === "web") path.view.goBack();
    else path.view.popViewControllerAnimated_(animated);
  }

  function releaseSlide(s) {
    const commit = s.slide.commit;
    clear();
    // Re-hit-test the original point after both views have been restored.
    // An interrupted gesture must never pop whatever replaced the old page.
    if (commit && same(s.g.view(), s.win)) {
      const next = route(s.win, s.origin);
      if (unchanged(s.path, next)) {
        idleUntil = Date.now() + 380;
        commitPath(next, false);
      }
    }
  }

  function frame(link) {
    const s = active, v = s && s.slide;
    if (!v || !same(v.link, link)) { link.invalidate(); return; }
    if (!validSlide(s)) { clear(); return; }
    const p = clamp((Date.now() - v.time) / v.duration, 0, 1);
    if (p >= 1) { releaseSlide(s); return; }
    moveSlide(s, v.start + (v.end - v.start) * (1 - Math.pow(1 - p, 3)));
  }

  function settle(s, commit) {
    const v = s.slide;
    v.commit = commit;
    v.start = v.x;
    v.end = commit ? s.width : 0;
    v.time = Date.now();
    v.duration = 100 + 145 * Math.abs(v.end - v.start) / s.width;
    const Link = cls("CADisplayLink");
    if (!Link || Math.abs(v.end - v.start) < 2) { releaseSlide(s); return; }
    v.link = Link.displayLinkWithTarget_selector_(target, "ebFrame:");
    if (!v.link) { releaseSlide(s); return; }
    v.link.addToRunLoop_forMode_(cls("NSRunLoop").mainRunLoop(), "kCFRunLoopCommonModes");
    after(0.6, () => { if (active === s && s.slide === v) clear(); });
  }

  // A temporary noninteractive indicator appears above the user's finger.
  function makeBadge(s) {
    const color = cls("UIColor");
    const badge = cls("UIView").alloc().initWithFrame_([0, 0, 40, 40]);
    badge.setUserInteractionEnabled_(false);
    badge.setAccessibilityElementsHidden_(true);
    const layer = badge.layer();
    layer.setCornerRadius_(20);
    layer.setShadowOpacity_(0.16);
    layer.setShadowRadius_(6);
    layer.setShadowOffset_([0, 2]);
    const image = cls("UIImage").systemImageNamed_("chevron.left");
    const arrow = cls("UIImageView").alloc().initWithImage_(image);
    arrow.setContentMode_(1); // scaleAspectFit
    arrow.setFrame_([9, 9, 20, 22]);
    badge.addSubview_(arrow);
    s.badge = badge;
    s.arrow = arrow;
    s.color = color;
    s.win.addSubview_(badge);
    if (settings.diagnostics) attempt("status label", () => {
      const label = cls("UILabel").alloc().initWithFrame_([-140, 6, 134, 28]);
      label.setTextAlignment_(1);
      label.setFont_(cls("UIFont").systemFontOfSize_(13));
      label.setTextColor_(color.labelColor());
      label.setBackgroundColor_(color.secondarySystemBackgroundColor());
      label.setUserInteractionEnabled_(false);
      label.setClipsToBounds_(true);
      label.layer().setCornerRadius_(14);
      badge.addSubview_(label);
      s.label = label;
    });
  }

  function display(s, dx, dy, armed) {
    if (!s.badge) makeBadge(s);
    const progress = clamp(-dx / settings.distance, 0, 1);
    const x = s.width - 9 - 37 * progress - Math.min(32, Math.max(0, -dx - settings.distance) * 0.3);
    const y = clamp(s.origin[1] + dy - 52, 46, s.height - 46);
    if (s.painted !== armed) {
      s.badge.setBackgroundColor_(armed ? s.color.systemBlueColor() : s.color.secondarySystemBackgroundColor());
      s.arrow.setTintColor_(armed ? s.color.whiteColor() : s.color.labelColor());
      s.painted = armed;
    }
    s.badge.setCenter_([x, y]);
    s.badge.setAlpha_(0.54 + progress * 0.42);
    if (s.label) {
      const message = !s.path ? s.reason : armed ? s.path.type :
        -dx >= settings.distance ? "diagonal" : Math.max(0, Math.floor(-dx)) + "/" + settings.distance + " pt";
      if (message !== s.caption) {
        s.caption = message;
        s.label.setText_(appTag + " · " + message);
      }
    }
  }

  function clear() {
    const s = active;
    active = null;
    if (s && s.slide) removeSlide(s);
    if (s && s.badge) attempt("indicator cleanup", () => s.badge.removeFromSuperview());
  }

  function onPan(g) {
    const s = active;
    if (!s || !same(s.g, g) || (s.slide && s.slide.link)) return;
    const state = g.state();
    if (!enabled || keyboard || ![1, 2, 3].includes(state)) { clear(); return; }
    const [dx, dy] = g.translationInView_(s.win);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) { clear(); return; }
    if (!s.started) {
      s.started = true;
      trace("began");
      if (state !== 3) {
        try { beginSlide(s); } catch (_) { removeSlide(s); }
      }
      if (s !== active) return;
      if (settings.haptics) attempt("haptics", () => {
        s.buzz = cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(0);
        s.buzz.prepare();
      });
    }
    const armed = !!s.path && -dx >= settings.distance && -dx >= Math.abs(dy) * 1.35;
    if (armed && !s.armed && !s.vibrated && s.buzz) {
      s.vibrated = true;
      attempt("haptics", () => s.buzz.impactOccurred());
    }
    s.armed = armed;
    if (s.slide) {
      if (!validSlide(s)) { clear(); return; }
      moveSlide(s, -dx);
      if (state === 3) settle(s, armed && g.velocityInView_(s.win)[0] <= 220);
      return;
    }
    if (state !== 3) {
      if (settings.indicator && !s.skipBadge) {
        s.skipBadge = !attempt("indicator", () => { display(s, dx, dy, armed); return true; }, false);
      }
      return;
    }

    clear();
    if (!armed || g.velocityInView_(s.win)[0] > 220 || !same(g.view(), s.win)) return;
    const now = s.win.bounds();
    if (now[2] !== s.width || now[3] !== s.height) return;
    const next = route(s.win, s.origin);
    if (!unchanged(s.path, next)) return;
    idleUntil = Date.now() + 380;
    commitPath(next, true);
  }

  function attach(win) {
    const g = Edge.alloc().initWithTarget_action_(target, "ebPan:");
    trace("attach");
    g.setName_(gestureName);
    g.setMinimumNumberOfTouches_(1);
    g.setMaximumNumberOfTouches_(1);
    g.setDelaysTouchesBegan_(false);
    g.setDelaysTouchesEnded_(false);
    g.setCancelsTouchesInView_(false);
    g.setDelegate_(target);
    win.addGestureRecognizer_(g);
    bound.push({ win, g });
    trace("bound");
  }

  function detach(item) {
    if (active && same(item.g, active.g)) clear();
    attempt("gesture cleanup", () => {
      item.g.setEnabled_(false);
      item.g.setDelegate_(null);
      item.win.removeGestureRecognizer_(item.g);
    });
  }

  function sync() {
    if (!enabled) return;
    const live = windows();
    bound = bound.filter(item => {
      if (live.some(win => same(win, item.win))) return true;
      detach(item);
      return false;
    });
    for (const win of live) {
      if (!bound.some(item => same(win, item.win))) attach(win);
    }
  }

  function schedule() {
    if (pending || !enabled) return;
    pending = true;
    after(0.04, () => { pending = false; attempt("window update", sync); });
  }

  function notification(note) {
    if (!enabled) return;
    const name = note.name();
    if (name === "UIKeyboardWillShowNotification" || name === "UIKeyboardDidShowNotification") {
      keyboard = true;
      clear();
      return;
    }
    if (name === "UIKeyboardDidHideNotification") { keyboard = false; return; }
    if (name === "UIApplicationWillResignActiveNotification") {
      clear();
      bound.forEach(detach);
      bound = [];
      return;
    }
    if (name === "UIWindowDidResignKeyNotification" || name === "UISceneWillDeactivateNotification" ||
        name === "UIWindowDidBecomeHiddenNotification" || name === "UISceneDidDisconnectNotification") clear();
    schedule();
  }

  function start() {
    if (enabled) return;
    configure();
    enabled = true;
    for (const name of ["UIApplicationDidBecomeActiveNotification", "UIApplicationWillResignActiveNotification",
      "UISceneDidActivateNotification", "UISceneWillDeactivateNotification", "UISceneDidDisconnectNotification",
      "UIWindowDidBecomeKeyNotification", "UIWindowDidResignKeyNotification",
      "UIWindowDidBecomeVisibleNotification", "UIWindowDidBecomeHiddenNotification",
      "UIKeyboardWillShowNotification", "UIKeyboardDidShowNotification", "UIKeyboardDidHideNotification"]) {
      Center.addObserver_selector_name_object_(target, "ebObserve:", name, null);
    }
    attempt("window binding", sync);
    // A window may still be coming on screen when the plugin is started.
    schedule();
    after(0.65, () => attempt("window update", sync));
  }

  function stop() {
    enabled = false;
    pending = false;
    keyboard = false;
    clear();
    attempt("notifications cleanup", () => Center.removeObserver_(target));
    bound.forEach(detach);
    bound = [];
  }

  if (!Edge || !App || !Center || !Nav) return;
  const Target = newClass("EdgeBackBetaTargetV033", "NSObject", {
    "gestureRecognizer:shouldReceiveTouch:": ["B32@0:8@16@24", (_self, _orig, g, touch) =>
      attempt("edge", () => edgeTouch(g, touch), false)],
    "gestureRecognizer:shouldRecognizeSimultaneouslyWithGestureRecognizer:": ["B32@0:8@16@24", (_self, _orig, g) =>
      !!(active && !active.path && same(active.g, g))],
    "gestureRecognizerShouldBegin:": ["B24@0:8@16", (_self, _orig, g) =>
      attempt("gesture check", () => accepts(g), false)],
    "ebPan:": ["v24@0:8@16", (_self, _orig, g) => {
      if (!attempt("gesture", () => { onPan(g); return true; }, false)) clear();
    }],
    "ebFrame:": ["v24@0:8@16", (_self, _orig, link) => {
      if (!attempt("page animation", () => { frame(link); return true; }, false)) clear();
    }],
    "ebObserve:": ["v24@0:8@16", (_self, _orig, n) => attempt("window event", () => notification(n))]
  });
  target = Target.alloc().init();
  onPrefs(() => { clear(); configure(); });
  onSwitch(on => { if (on) start(); else stop(); });
  start();
  trace(bound.length ? "0.3.3 ready" : "0.3.3 waiting for foreground window");
})();
