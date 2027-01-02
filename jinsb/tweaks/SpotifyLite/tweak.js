// Spotify Lite for JinSB • App Store Spotify only
(function spotifyLite() {
  "use strict";
  if (typeof newClass !== "function") {
    log("Spotify Lite needs Stay without jinsb. Enable it and inject Spotify again.");
    return;
  }
  if (cls("NSBundle").mainBundle().bundleIdentifier() !== "com.spotify.client") return;

  const Cover = "_TtC35NowPlaying_ContentLayerPlatformImpl24AccessibleCollectionView";
  const TabBar = "_TtC23NavigationUI_TabBarImpl10TabBarView";
  const Backdrop = "_TtC21NowPlaying_ScrollImpl27NPVBackgroundViewController";
  const Cell = "_TtC12Element_List18CollectionViewCell";
  const Player = "_TtC23NowPlaying_PlatformImpl28StatefulPlayerImplementation";
  const Controls = "_TtC20NowPlaying_ModesImpl28PlaybackControlsElementsUnit";
  const Mini = "_TtC18NowPlaying_BarImpl27NowPlayingBarViewController";
  const Footer = "_TtC20NowPlaying_ModesImpl18FooterElementsUnit";
  const Artist = "_TtC35CreativeWorkPlatform_ImageHeaderKit15ImageHeaderView";
  const Playlist = "_TtC28EncoreConsumerMobile_BaseKit19HeaderContentLayout";
  const App = cls("UIApplication").sharedApplication();
  const Notices = cls("NSNotificationCenter").defaultCenter();
  const Process = cls("NSProcessInfo").processInfo();
  const UIView = cls("UIView"), Control = cls("UIControl"), Color = cls("UIColor");
  const key = "io.github.silentcloud.spotifylite";
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const string = s => typeof s === "string" ? s.trim() : "";
  const mono = () => Process.systemUptime();
  const same = (x,y) => x === y || !!(x && y && x.isEqual_(y));
  const is = (x,c) => !!(x && c && x.isKindOfClass_(c));
  const can = (x,s) => !!(x && x.respondsToSelector_(s));
  const get = (x,s) => can(x,s) ? x.call(s) : null;
  const live = (v) => !!(v && v.window());
  const flag = (k,fallback) => pref(k) == null ? fallback : !!pref(k);
  const choice = (k,values,fallback) => values.includes(pref(k)) ? pref(k) : fallback;
  const seen = new Set(), installed = new Set();
  let active = false, cfg, target, foreground = false, revision = 0, limited = false;
  const extraSwitches = ["previews","dj","dna","credits","connect","mini","share","queue",
    "shuffle","repeat","artistStats","verified","description","creator","blur","middle",
    "analytics","sponsor","selfpromo","intro","outro"];
  function config() {
    return {
      ...Object.fromEntries(extraSwitches.map(k => [k,flag(k,false)])),
      events:flag("events",true), lowPower:flag("lowPower",true),
      font:choice("font",["Small","Large"],"Medium"),
      color:choice("color",["Amber","Sky","Mint"],"White"),
      alignment:choice("alignment",["Left","Right"],"Center"),
      step:parseInt(choice("step",["5s","10s","15s","30s"],"10s"),10),
      promos:flag("promos",true), episodes:flag("episodes",false),
      premium:flag("premium",true), cards:flag("cards",true),
      black:flag("black",false), rounded:flag("rounded",true),
      gesture:choice("gesture",["Off","Previous / next","Seek"],"Previous / next"),
      haptic:flag("haptic",true), links:flag("links",true), ratings:flag("ratings",true),
      source:choice("source",["NetEase","LRCLIB","NetEase + LRCLIB"],"Off"),
      overlay:flag("overlay",true), translation:flag("translation",true),
      muteAds:choice("muteAds",["Foreground","While playing"],"Off"),
      adLabels:flag("adLabels",true), adLabel:string(pref("adLabel")).toLowerCase().slice(0,80),
      carplay:choice("carplay",["Off","Artist line","Title line","Both lines"],"Follow system"),
      carBluetooth:string(pref("carBluetooth")).toLowerCase().slice(0,120),
      carLead:clamp(Number(pref("carLead")) || 0,-3000,3000)/1000,
      system:choice("system",["Artist line","Both lines"],"Off"),
      offset:clamp(Number(pref("offset")) || 0,-3000,3000)/1000,
      diagnostics:flag("diagnostics",false)
    };
  }
  // Never put clipboard contents, request URLs, track data or exceptions in the log.
  function note(stage) {
    if (cfg.diagnostics && !seen.has(stage) && seen.size < 40) {
      seen.add(stage);
      log("Spotify Lite · " + stage);
    }
  }
  function guard(stage,fn,fallback) {
    try { return fn(); } catch (_) { note(stage + " unavailable"); return fallback; }
  }
  function bind(name,selector,fn) {
    const id = name + "/" + selector;
    if (installed.has(id)) return;
    guard("binding", () => {
      const meta = name[0] === "+";
      const c = cls(meta ? name.slice(1) : name);
      if (c && (meta ? can(c,selector) : c.instancesRespondToSelector_(selector)) &&
          hook(name,selector,fn)) installed.add(id);
    });
  }
  function afterOriginal(name,selector,fn) {
    bind(name,selector,(self,orig,...args) => {
      const out = orig();
      if (active) guard(selector, () => fn(self,...args));
      return out;
    });
  }

  // Only clean links being written or shared. No pasteboard reads, URL expansion
  // or changes to arbitrary text, redirect URLs and playback time arguments.
  function cleanText(s) {
    if (typeof s !== "string" || s.length > 4096 ||
        !/^https:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:track|album|artist|episode|show|playlist|audiobook)\/[a-z0-9]+\?[^\s]+$/i.test(s)) return s;
    const hash = s.indexOf("#"), body = hash < 0 ? s : s.slice(0,hash);
    const q = body.indexOf("?"), query = body.slice(q+1).split("&");
    const keep = query.filter(p => !/^(?:si|utm_[\w-]+|fbclid|gclid)=/i.test(p));
    if (keep.length === query.length) return s;
    return body.slice(0,q) + (keep.length ? "?" + keep.join("&") : "") + (hash < 0 ? "" : s.slice(hash));
  }
  function cleanOne(v) {
    if (typeof v === "string") return cleanText(v);
    if (v && typeof v === "object" && !Array.isArray(v) &&
        typeof v.isKindOfClass_ === "function" && is(v,cls("NSURL"))) {
      const s = v.absoluteString(), next = cleanText(s);
      if (s !== next) return cls("NSURL").URLWithString_(next) || v;
    }
    return v;
  }
  function cleanItem(item) {
    if (!item || typeof item !== "object") return item;
    let out = item;
    for (const k of ["public.url","public.utf8-plain-text","public.plain-text","public.text"]) {
      if (!Object.prototype.hasOwnProperty.call(item,k)) continue;
      const clean = cleanOne(item[k]);
      if (clean !== item[k]) {
        if (out === item) out = {...item};
        out[k] = clean;
      }
    }
    return out;
  }
  function writes(name,sel,convert) {
    bind(name,sel,(_self,orig,first) => {
      if (!active || !cfg.links) return orig();
      const value = guard("share links",() => convert(first),first);
      return value === first ? orig() : orig(value);
    });
  }
  function cleanList(values,convert) {
    if (!Array.isArray(values) || values.length > 24) return values;
    const next = values.map(convert);
    return next.some((v,i) => v !== values[i]) ? next : values;
  }
  const reviews = new Map();
  function privacy() {
    if (cfg.links) {
      writes("UIPasteboard","setString:",cleanText);
      writes("UIPasteboard","setURL:",cleanOne);
      for (const sel of ["setItems:","setItems:options:"])
        writes("UIPasteboard",sel,v => cleanList(v,cleanItem));
      writes("UIActivityViewController","initWithActivityItems:applicationActivities:",v => cleanList(v,cleanOne));
    }
    const analytics = ["logEventWithName:parameters:","setUserPropertyString:forName:","setUserID:"];
    for (const [clsName,selectors,enabled] of [
      ["SKStoreReviewController",["requestReview","requestReviewInScene:"],cfg.ratings],
      ["FIRAnalytics",analytics,cfg.analytics]
    ]) for (const sel of selectors) {
      guard("privacy",() => {
        if (!reviews.has(sel) && enabled && can(cls(clsName),sel))
          reviews.set(sel,always("+"+clsName,sel,0));
        const on = reviews.get(sel);
        if (on) on(enabled);
      });
    }
  }

  // A limited search within one component. Never walk the app's window on a scroll.
  function visit(root,max,fn) {
    const queue = [root];
    for (let i=0; i<queue.length; i++) {
      const v = queue[i];
      if (fn(v)) return v;
      if (queue.length < max) {
        for (const sub of v.subviews() || []) {
          queue.push(sub);
          if (queue.length >= max) break;
        }
      }
    }
    return null;
  }
  const classNames = new Map();
  function type(v) {
    const c = v.class();
    let n = classNames.get(c);
    if (n === undefined) {
      n = String(c);
      if (classNames.size < 256) classNames.set(c,n);
    }
    return n;
  }
  const mediaCard = /FullEpisodeElementUI|EpisodeStatusOverMediaPillElementUI|VideoPreviewCarousel|VerticalVideoCardElementUI|VideoRowElementUI/;
  const extraCard = /ArtistAbout|CreatorBiography|VideoRecommendations|RelatedContentRecommendations/;
  const homeKeys = ["promos","episodes","previews","dj"];
  const cardKeys = ["cards","events","credits","dna"];
  const listKeys = homeKeys.concat(cardKeys);
  const any = keys => keys.some(k => cfg[k]);
  const keepPlayer = /NowPlaying_(?:Modes|Header|CoverArt|PlayerImpl)|Lyrics_CardElement|PlaybackControls|TrackInfo|SliderNowPlaying/;
  function collapse(cell) {
    const roots = cell.contentView().subviews();
    if (!roots || !roots.length) return false;
    let home = false, player = false, promoted = false, media = false, card = false, keep = false;
    const inspect = v => {
      const n = type(v);
      if (/Home_AnchorsAndShortcutsKit/.test(n) || keepPlayer.test(n)) return keep = true;
      home = home || n.includes("Home_EvoPageImpl");
      player = player || n.includes("NowPlaying_ScrollAPI");
      promoted = promoted || (cfg.promos && n.includes("Discovery_PromoElement")) ||
        (cfg.previews && n.includes("Discovery_PreviewElement")) || (cfg.dj && n.includes("Discovery_DJElement"));
      media = media || mediaCard.test(n);
      card = card || (cfg.cards && extraCard.test(n)) || (cfg.dna && n.includes("SongDNA")) ||
        (cfg.events && /LiveEvents_|OnTourEventCard|Merch_/.test(n)) ||
        (cfg.credits && /Creator_Credits|AgentRowElementKit/.test(n));
      return false;
    };
    // Probe just the container first. Album tracks, search results and library
    // rows usually exit here. Never classify by song title or translated text.
    for (let i=0; i<Math.min(roots.length,3); i++) inspect(roots[i]);
    if (!keep && !home && !player) {
      for (const sub of (roots[0].subviews() || []).slice(0,4)) inspect(sub);
    }
    if (keep || (!home && !player)) return false;
    if ((home && !any(homeKeys)) || (player && !any(cardKeys))) return false;
    visit(cell.contentView(),36,inspect);
    if (keep || home === player) return false;
    return home ? promoted || (cfg.episodes && media) : card;
  }
  // Keep a burst of list sizing from occupying a whole animation frame.
  // On a busy frame, prefer a visible card over stalling Spotify's layout.
  let budgetAt = 0, spent = 0, collapsed = false;
  function installShelves() {
    if (!any(listKeys)) return;
    bind(Cell,"preferredLayoutAttributesFittingAttributes:",(cell,orig) => {
      const result = orig();
      if (!active || !result || !(any(listKeys))) return result;
      const start = Date.now();
      if (start-budgetAt >= 16 || start < budgetAt) { budgetAt=start; spent=0; }
      if (spent >= 3) return result;
      try {
        return guard("card layout",() => {
          if (!collapse(cell)) return result;
          const copy = result.copy();
          if (!copy || copy === result) return result;
          copy.setSize_([result.size()[0],0]);
          copy.setHidden_(true);
          collapsed = true;
          note("card collapsed");
          return copy;
        },result);
      } finally { spent += Math.max(0,Date.now()-start); }
    });
  }
  function invalidateShelves() {
    const layouts = [];
    for (const cell of (views(Cell) || []).slice(0,40)) {
      let parent = cell.superview();
      for (let i=0; parent && i<5; i++, parent = parent.superview()) {
        if (!is(parent,cls("UICollectionView"))) continue;
        const layout = parent.collectionViewLayout();
        if (layout && !layouts.some(v => same(v,layout))) layouts.push(layout);
        break;
      }
    }
    for (const layout of layouts) layout.invalidateLayout();
  }

  // A tab may expose its identifier on a content child. Hide only the
  // corresponding button, never the tab container or its controller array.
  let tab = null, backdrop = null, cover = null, controls = null;
  let findTab = true, findCover = true, backgroundController = null;
  function restoreTab() {
    const old = tab;
    tab = null;
    if (old) guard("tab cleanup",() => old.item.setHidden_(false));
  }
  function tabIn(bar) {
    if (tab && same(tab.bar,bar) && !live(bar)) restoreTab();
    if (!cfg.premium || !live(bar)) return;
    const label = visit(bar,78,v => {
      const id = string(v.accessibilityIdentifier());
      if (/^TabBar\.Item\.(?:premium|upgrade|upsell)$/i.test(id)) return true;
      return (!id || /^TabBar\.Item\./.test(id)) &&
        /^(?:Spotify )?Premium$/i.test(string(v.accessibilityLabel()));
    });
    if (!label || same(label,bar)) return;
    let item = label;
    for (let v=label, i=0; v && !same(v,bar) && i<6; v=v.superview(), i++) {
      if (is(v,Control) || /TabBar(ItemView|Button)/.test(type(v))) { item = v; break; }
    }
    if (tab && !same(tab.item,item)) restoreTab();
    if (item.isHidden() || item.bounds()[2] > bar.bounds()[2]*0.48) return;
    tab = {bar,item};
    item.setHidden_(true);
  }
  // Secondary controls are inspected only when a matching screen opens.
  // Track the original views so closing a page or changing a switch undoes it.
  const groups = new Map();
  const specs = [
    [Controls, ["shuffle","repeat"], true], [Footer, ["share","queue","connect"], true],
    [Mini, ["mini"], true], [Artist, ["artistStats","verified"], false],
    [Playlist, ["description","creator"], false]
  ];
  const byID = new Map([
    ["Components.UI.ShuffleButton","shuffle"],["Nowplaying-RepeatButton","repeat"],
    ["ShareButtonNowPlayingView","share"],["QueueButtonNowPlaying","queue"],
    ["Components.ConnectButtonOutputSwitcher","connect"],
    ["ImageHeaderView.VerifiedBadge","verified"],["Components.Header.UI.Metadata","artistStats"]
  ]);
  function inScope(v,id,fragment) {
    for (let i=0; v && i<20; v=v.superview(),i++) {
      if (id && v.accessibilityIdentifier()===id) return true;
      if (fragment && type(v).includes(fragment)) return true;
    }
    return false;
  }
  function undoGroup(name,root) {
    const x = groups.get(name);
    if (!x || (root && !same(root,x.root))) return;
    groups.delete(name);
    for (const v of x.hidden) guard("button cleanup",() => v.setHidden_(false));
  }
  function simplify(name,root,keys) {
    undoGroup(name);
    if (!active || !any(keys) || !live(root)) return;
    if (name === Playlist && !inScope(root,"PL.Header")) return;
    if (name === Artist && !inScope(root,"creator-page")) return;
    const hidden = [];
    groups.set(name,{root,hidden});
    visit(root,76,v => {
      if (same(root,v) || v.isHidden()) return false;
      let option = byID.get(v.accessibilityIdentifier());
      if (name === Mini && /Connect(Button|State)View/.test(type(v)) && !inScope(v,null,"InformationContainer"))
        option = "mini";
      if (name === Playlist) {
        if (/HeaderDescriptionTextView|ExpandableTextView/.test(type(v))) option = "description";
        if (type(v).includes("FacepileView")) option = "creator";
      }
      if (option && keys.includes(option) && cfg[option]) {
        hidden.push(v);
        v.setHidden_(true);
      }
      return false;
    });
  }
  function extraUI() {
    for (const [name,keys,vc] of specs) {
      if (!any(keys)) continue;
      if (vc) {
        if (name === Controls) continue; // handled together with player buttons
        afterOriginal(name,"viewDidAppear:",c => simplify(name,c.viewIfLoaded(),keys));
        afterOriginal(name,"viewDidDisappear:",c => undoGroup(name,c.viewIfLoaded()));
      } else {
        afterOriginal(name,"didMoveToWindow",v => {
          if (live(v)) simplify(name,v,keys);
          else undoGroup(name,v);
        });
      }
    }
  }
  function restyle(old) {
    for (const [name,keys] of specs) {
      const group=groups.get(name);
      if (group && keys.some(k => old[k]!==cfg[k])) simplify(name,group.root,keys);
    }
  }

  // Reuse artwork already visible in Spotify. Only a track change or opening
  // the player schedules a sample. Never fetch artwork or follow scroll frames.
  let artTicket = 0, artKey = null;
  function updateArtwork() {
    if (!cfg.blur || limited || !backdrop || !cover || !foreground || !active) return;
    const ticket = ++artTicket;
    function sample(retry) {
      if (ticket !== artTicket || !active || limited || !foreground || !cover || !backdrop) return;
      const host = cover.host;
      if (!live(host) || !live(backdrop.host)) return;
      const [x,y,w,h]=host.bounds();
      const path = can(host,"indexPathForItemAtPoint:") && host.indexPathForItemAtPoint_([x+w/2,y+h/2]);
      const cell = path && host.cellForItemAtIndexPath_(path);
      if (!cell) return;
      const imageView = cls("UIImageView");
      const img = visit(cell,44,v => {
        if (!is(v,imageView) || v.isHidden() || !v.image()) return false;
        const size=v.bounds();
        return size[2]>=w*0.5 && size[3]>=h*0.5;
      });
      if (!img) {
        if (!retry) after(0.85,() => guard("delayed cover",() => sample(true)));
        return;
      }
      if (!backdrop.image) {
        const parent=backdrop.shade;
        const view = imageView.alloc().initWithFrame_(parent.bounds());
        view.setContentMode_(2);
        view.setClipsToBounds_(true);
        view.setAutoresizingMask_(18);
        const effect = cls("UIBlurEffect").effectWithStyle_(2);
        const blur = cls("UIVisualEffectView").alloc().initWithEffect_(effect);
        blur.setFrame_(parent.bounds());
        blur.setAutoresizingMask_(18);
        parent.addSubview_(view);
        parent.addSubview_(blur);
        backdrop.image = view;
      }
      backdrop.image.setImage_(img.image());
    }
    after(0.35,() => guard("cover image",() => sample(false)));
  }
  function metadataArtwork(info) {
    if (!cfg.blur || !backdrop || !foreground || limited) return;
    const base = plain(info);
    const id = base && [base.title,base.artist,base.albumTitle].join("\n");
    if (id === artKey) return;
    artKey = id;
    if (backdrop.image) backdrop.image.setImage_(null);
    updateArtwork();
  }
  function resetBackdrop() {
    artTicket++;
    artKey = null;
    const old = backdrop;
    backdrop = null;
    if (old) guard("background cleanup",() => old.shade.removeFromSuperview());
  }
  function shade(controller) {
    backgroundController = controller;
    const host = controller.viewIfLoaded();
    if (!host || !(cfg.black || (cfg.blur && !limited)) || !live(host)) return;
    if (backdrop && same(backdrop.host,host)) return;
    resetBackdrop();
    const view = UIView.alloc().initWithFrame_(host.bounds());
    view.setBackgroundColor_(Color.blackColor());
    view.setUserInteractionEnabled_(false);
    view.setAutoresizingMask_(18); // flexible width and height
    backdrop = {host,shade:view};
    host.addSubview_(view);
    updateArtwork();
  }
  function caption(host) {
    const parent = host.superview();
    if (!parent) return null;
    const panel = UIView.alloc().initWithFrame_([0,0,280,62]);
    panel.setAccessibilityIdentifier_(key+".lyrics");
    panel.setTranslatesAutoresizingMaskIntoConstraints_(false);
    panel.setUserInteractionEnabled_(false);
    panel.setHidden_(true);
    panel.setBackgroundColor_(Color.colorWithWhite_alpha_(0,0.73));
    panel.layer().setCornerRadius_(14);
    const tint = {White:[1,1,1],Mint:[0.55,1,0.76],Sky:[0.65,0.86,1],Amber:[1,0.83,0.46]}[cfg.color];
    const shift = cfg.font === "Large" ? 2 : cfg.font === "Small" ? -2 : 0;
    const line = (y,size,weight,opacity) => {
      const v = cls("UILabel").alloc().initWithFrame_([12,y,256,22]);
      v.setFont_(cls("UIFont").systemFontOfSize_weight_(size+shift,weight));
      v.setTextColor_(opacity === 1 && cfg.color !== "White" ?
        Color.colorWithRed_green_blue_alpha_(...tint,1) : Color.colorWithWhite_alpha_(1,opacity));
      v.setTextAlignment_({Left:0,Center:1,Right:2}[cfg.alignment]);
      v.setAdjustsFontSizeToFitWidth_(true);
      v.setMinimumScaleFactor_(0.78);
      v.setAutoresizingMask_(2);
      panel.addSubview_(v);
      return v;
    };
    const top = line(8,16,0.3,1), bottom = line(31,14,0,0.78);
    parent.addSubview_(panel);
    try {
      cls("NSLayoutConstraint").activateConstraints_([
        panel.leadingAnchor().constraintEqualToAnchor_constant_(host.leadingAnchor(),14),
        panel.trailingAnchor().constraintEqualToAnchor_constant_(host.trailingAnchor(),-14),
        panel.bottomAnchor().constraintEqualToAnchor_constant_(host.bottomAnchor(),-14),
        panel.heightAnchor().constraintEqualToConstant_(62)
      ]);
      return {panel,top,bottom};
    } catch (err) { panel.removeFromSuperview(); throw err; }
  }
  function showLines(top,bottom) {
    const display = cover && cover.display;
    if (!display) return;
    if (!top) { display.panel.setHidden_(true); return; }
    display.top.setText_(top);
    display.bottom.setText_(bottom || "");
    display.panel.setHidden_(false);
  }
  function unbindCover() {
    const old = cover;
    cover = null;
    if (!old) return;
    if (old.tap) guard("tap cleanup",() => {
      old.tap.setDelegate_(null);
      old.host.removeGestureRecognizer_(old.tap);
    });
    if (old.display) guard("lyrics cleanup",() => old.display.panel.removeFromSuperview());
    if (old.radius != null) guard("cover cleanup",() => {
      if (old.host.layer().cornerRadius() === 18) old.host.layer().setCornerRadius_(old.radius);
      if (!old.clipped) old.host.setClipsToBounds_(false);
    });
  }
  function coverIn(host) {
    if (!live(host)) {
      if (cover && same(host,cover.host)) { unbindCover(); refreshMedia(); }
      return;
    }
    if (cover && same(host,cover.host)) return;
    unbindCover();
    cover = {host};
    if (cfg.rounded) guard("cover style",() => {
      cover.clipped = host.clipsToBounds();
      cover.radius = host.layer().cornerRadius();
      host.layer().setCornerRadius_(18);
      host.setClipsToBounds_(true);
    });
    if (cfg.gesture !== "Off") guard("double tap",() => {
      const tap = cls("UITapGestureRecognizer").alloc().initWithTarget_action_(target,"mslTap:");
      tap.setName_(key+".double");
      tap.setNumberOfTapsRequired_(2);
      tap.setCancelsTouchesInView_(false);
      tap.setDelaysTouchesBegan_(false);
      tap.setDelaysTouchesEnded_(false);
      tap.setDelegate_(target);
      cover.tap = tap;
      host.addGestureRecognizer_(tap);
    });
    if (cfg.overlay && cfg.source !== "Off") cover.display = guard("lyrics panel",() => caption(host),null);
    updateArtwork();
    note("cover attached");
    refreshMedia();
  }
  function allowTouch(tap,touch) {
    if (!active || !foreground || !cover || !same(tap,cover.tap)) return false;
    for (let v=touch.view(),i=0; v && i<20; v=v.superview(),i++) {
      if (same(v,cover.host)) return true;
      if (is(v,Control)) return false;
    }
    return false;
  }
  function visible(v,win) {
    for (let i=0; v && i<36; i++, v=v.superview()) {
      if (v.isHidden() || v.alpha() < 0.05 || !v.isUserInteractionEnabled()) return false;
      if (same(v,win)) return true;
    }
    return false;
  }
  function trigger(v,win) {
    if (!v || !visible(v,win)) return false;
    const [x,y,w,h] = v.bounds();
    if (!(w>0 && h>0)) return false;
    const point = v.convertPoint_toView_([x+w/2,y+h/2],win);
    const hit = win.hitTest_withEvent_(point,null);
    if (!hit || !(same(hit,v) || hit.isDescendantOfView_(v))) return false;
    if (is(v,Control)) {
      if (!v.isEnabled()) return false;
      const actions = v.allControlEvents();
      const event = (actions & 64) || (actions & 8192);
      if (event) { v.sendActionsForControlEvents_(event); return true; }
    }
    if (v.accessibilityTraits() & 256) return false;
    return !!v.accessibilityActivate();
  }
  function press(action,win) {
    const id = "SPTNowPlaying"+action+"Button";
    const match = v => v.accessibilityIdentifier() === id;
    if (controls && same(controls.window(),win)) {
      const item = visit(controls,100,match);
      if (item) return trigger(item,win);
    }
    // Injection while the player is already open can miss viewDidAppear.
    // This fallback runs only on a deliberate double tap.
    const candidates = (views("UIControl") || []).filter(v => match(v) && visible(v,win));
    return candidates.length === 1 && trigger(candidates[0],win);
  }
  let player = null;
  function seek(right) {
    if (!player || !can(player,"disallowSeeking") || player.disallowSeeking() ||
        !can(player,"seekRelativeToCurrentPositionBy:")) return false;
    const duration = Number(get(player,"duration")), position = get(player,"position");
    if (!(duration>0) || !Number.isFinite(position) || position<0 || position>duration) return false;
    const delta = clamp(position+(right?cfg.step:-cfg.step),0,Math.max(0,duration-0.1))-position;
    if (Math.abs(delta)<0.1) return false;
    player.seekRelativeToCurrentPositionBy_(delta);
    return true;
  }
  function tapped(tap) {
    if (!active || !foreground || !cover || !same(cover.tap,tap) || !live(cover.host) ||
        cfg.gesture === "Off" || tap.state() !== 3) return;
    const host = cover.host, win = host.window();
    const [x,y,w,h] = host.bounds(), point = tap.locationInView_(host);
    if (!win.isKeyWindow() || w<110 || h<110 || point[0]<x || point[0]>x+w ||
        point[1]<y || point[1]>y+h) return;
    const right = point[0]-x >= w/2;
    const middle = cfg.middle && Math.abs(point[0]-x-w/2) < w/6;
    const ok = middle ? press("Play",win) : cfg.gesture === "Seek" ?
      seek(right) : press(right ? "NextTrack" : "PreviousTrack",win);
    if (!ok) { note("no available playback control"); return; }
    if (cfg.haptic) cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(0).impactOccurred();
  }

  // Timed text only. Parse LRC, including multiple timestamps per line, and
  // align paired lines by time so gaps in translation do not shift the song.
  function parseLRC(input) {
    if (typeof input !== "string" || input.length > 120000) return [];
    const adjust = /\[offset:([+-]?\d{1,6})\]/i.exec(input);
    const shift = adjust ? clamp(Number(adjust[1]),-12000,12000)/1000 : 0;
    const stamps = /\[(\d{1,3}):(\d\d)(?:[.:](\d{1,3}))?\]/g;
    const rows = [];
    for (const line of input.split(/\r?\n/).slice(0,1600)) {
      if (line.length > 1600) continue;
      const text = line.replace(stamps,"").replace(/<\d+:\d+(?:\.\d+)?>/g,"")
        .replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g," ").trim().slice(0,180);
      stamps.lastIndex = 0;
      let m;
      while ((m = stamps.exec(line)) && rows.length < 1800) {
        if (+m[2] >= 60) continue;
        const t = Number(m[1])*60+Number(m[2])+Number("0."+(m[3]||"0"))+shift;
        rows.push({t:Math.max(0,t),text});
      }
    }
    rows.sort((a,b) => a.t-b.t);
    const out = [];
    for (const row of rows) {
      const last = out[out.length-1];
      if (!last || last.t !== row.t) out.push(row);
      else if (!last.text) last.text = row.text;
      else if (row.text && row.text !== last.text && !last.alt) last.alt = row.text;
    }
    return out;
  }
  function timed(primary,translation) {
    const rows = parseLRC(primary), paired = parseLRC(translation);
    if (!rows.some(r => r.text)) return [];
    let at = 0;
    for (const row of rows) {
      if (!row.text) continue;
      while (at < paired.length && paired[at].t < row.t-0.36) at++;
      if (at >= paired.length) break;
      while (at+1 < paired.length && Math.abs(paired[at+1].t-row.t) < Math.abs(paired[at].t-row.t)) at++;
      const match = paired[at];
      if (Math.abs(match.t-row.t) <= 0.36) {
        if (match.text && match.text !== row.text) row.alt = match.text;
        at++;
      }
    }
    return rows;
  }
  const norm = s => string(s).normalize("NFKC").toLowerCase().replace(/[\s.,‘’'"\-·_，。、]+/g,"");
  function matches(song,title,artist,duration) {
    if (!norm(song.title) || norm(song.title) !== norm(title)) return false;
    if (!Number.isFinite(duration) || Math.abs(duration-song.duration)>3) return false;
    const a = norm(song.artist), b = norm(artist);
    return !!a && !!b && (a===b || song.artist.split(/[,、，;]| feat\.? | & /i).some(p => norm(p) === b));
  }
  function pickSong(list,song) {
    if (!Array.isArray(list)) return null;
    let chosen = null, score = Infinity;
    for (const x of list.slice(0,8)) {
      if (!x || !/^\d{1,15}$/.test(String(x.id))) continue;
      const length = Number(x.duration || x.dt)/1000, artists = x.artists || x.ar;
      if (!Array.isArray(artists) || !artists.some(a => a && matches(song,x.name,a.name,length))) continue;
      const album = (x.album || x.al || {}).name;
      const diff = Math.abs(length-song.duration) + (song.album && norm(album) !== norm(song.album) ? 4 : 0);
      if (diff<score) { chosen=x.id; score=diff; }
    }
    return chosen;
  }

  // Native URLSession delivers data on the main operation queue. There is
  // exactly one current request. Late data from a cancelled task is ignored.
  const maxReply = 384*1024;
  const net = "https://music.163.com/api/", lrc = "https://lrclib.net/api/get?";
  let session = null, request = null;
  const memory = new Map(), cooldown = new Map();
  function cancelRequest(kind="lyrics") {
    if (request && request.kind !== kind) return;
    const old = request;
    request = null;
    if (old) guard("cancel lookup",() => old.task.cancel());
  }
  function closeNetwork() {
    cancelRequest();
    if (request) return;
    if (session) guard("session close",() => session.invalidateAndCancel());
    session = null;
  }
  function readJSON(url,done,kind="lyrics") {
    const host = url.startsWith(net) ? "music.163.com" : url.startsWith(lrc) ? "lrclib.net" :
      url.startsWith(sponsorURL) && kind==="podcast" ? "sponsor.ajay.app" : null;
    if (!host || limited || request || (cooldown.get(host)||0)>mono()) {
      done(null); return;
    }
    try {
      if (!session) {
        const c = cls("NSURLSessionConfiguration").ephemeralSessionConfiguration();
        c.setHTTPShouldSetCookies_(false);
        c.setHTTPCookieStorage_(null);
        c.setURLCredentialStorage_(null);
        c.setURLCache_(null);
        c.setTimeoutIntervalForRequest_(7);
        c.setTimeoutIntervalForResource_(11);
        session = cls("NSURLSession").sessionWithConfiguration_delegate_delegateQueue_(
          c,target,cls("NSOperationQueue").mainQueue());
      }
      const u = cls("NSURL").URLWithString_(url);
      const req = cls("NSMutableURLRequest").requestWithURL_(u);
      req.setValue_forHTTPHeaderField_("application/json","Accept");
      req.setValue_forHTTPHeaderField_("Mason-SpotifyLite/0.2.0 (https://github.com/silentcloud/mason-pages)","User-Agent");
      const task = session.dataTaskWithRequest_(req);
      request = {task,host,done,kind,bytes:cls("NSMutableData").data()};
      task.resume();
    } catch (_) {
      cancelRequest(kind);
      note("lookup unavailable");
      done(null);
    }
  }
  function received(task,data) {
    const r = request;
    if (!active || !r || !same(task,r.task)) return;
    if (r.bytes.length()+data.length()>maxReply) {
      cancelRequest(r.kind);
      r.done(null);
    } else r.bytes.appendData_(data);
  }
  function complete(task,error) {
    const r = request;
    if (!active || !r || !same(task,r.task)) return;
    request = null;
    const result = guard("lyrics response",() => {
      if (error) return null;
      const res = task.response();
      if (!res || res.URL().scheme() !== "https" || res.URL().host() !== r.host) return null;
      const code = res.statusCode();
      if (code === 429) cooldown.set(r.host,mono()+120);
      if (code !== 200 || !r.bytes.length()) return null;
      const raw = cls("NSString").alloc().initWithData_encoding_(r.bytes,4);
      return typeof raw === "string" ? JSON.parse(raw) : null;
    },null);
    r.done(result);
  }
  function lookup(song,done) {
    const enc = encodeURIComponent;
    const cacheKey = JSON.stringify([cfg.source,song.id]);
    const cached = memory.get(cacheKey);
    if (cached && cached.until>mono()) { done(cached.rows); return; }
    const finish = rows => {
      if (!active || current !== song) return;
      memory.delete(cacheKey);
      memory.set(cacheKey,{rows,until:mono()+(rows.length ? 1800 : 90)});
      if (memory.size>12) memory.delete(memory.keys().next().value);
      note(rows.length ? "synced text ready" : "no matching timed text");
      done(rows);
    };
    function fallback() {
      if (!active || current !== song) return;
      if (cfg.source === "NetEase") { finish([]); return; }
      const query = "track_name="+enc(song.title)+"&artist_name="+enc(song.artist)+
        "&album_name="+enc(song.album)+"&duration="+Math.round(song.duration);
      readJSON(lrc+query,r => {
        const good = r && !r.instrumental && matches(song,r.trackName,r.artistName,Number(r.duration));
        finish(good ? timed(r.syncedLyrics) : []);
      });
    }
    if (cfg.source === "LRCLIB") { fallback(); return; }
    const query = "search/get/web?type=1&limit=8&offset=0&s="+enc(song.title+" "+song.artist);
    readJSON(net+query,r => {
      if (current !== song) return;
      const id = pickSong(r && r.result && r.result.songs,song);
      if (!id) { fallback(); return; }
      readJSON(net+"song/lyric?id="+id+"&lv=-1&tv=-1",v => {
        const rows = timed(v && v.lrc && v.lrc.lyric,v && v.tlyric && v.tlyric.lyric);
        if (rows.length) finish(rows);
        else fallback();
      });
    });
  }

  // SponsorBlock's Spotify lookup uses the first five hex digits of the
  // SHA-256 of a 22-character episode ID. JavaScriptCore has no Web Crypto.
  // This implementation accepts one ASCII episode ID and nothing else.
  function episodePrefix(id) {
    if (!/^[a-zA-Z0-9]{22}$/.test(id)) return null;
    const k = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    const words = new Uint32Array(64);
    for (let i=0;i<22;i++) words[i>>2] |= id.charCodeAt(i) << (24-8*(i&3));
    words[5] |= 0x8000;
    words[15] = 176;
    const r = (v,n) => (v>>>n) | (v<<(32-n));
    let a=0x6a09e667,b=0xbb67ae85,c=0x3c6ef372,d=0xa54ff53a;
    let e=0x510e527f,f=0x9b05688c,g=0x1f83d9ab,h=0x5be0cd19;
    for (let i=0;i<64;i++) {
      if (i>=16) {
        const x=words[i-15], y=words[i-2];
        words[i]=words[i-16]+(r(x,7)^r(x,18)^(x>>>3))+words[i-7]+(r(y,17)^r(y,19)^(y>>>10));
      }
      const t=h+(r(e,6)^r(e,11)^r(e,25))+((e&f)^(~e&g))+k[i]+words[i];
      const u=(r(a,2)^r(a,13)^r(a,22))+((a&b)^(a&c)^(b&c));
      h=g;g=f;f=e;e=(d+t)|0;d=c;c=b;b=a;a=(t+u)|0;
    }
    return ((a+0x6a09e667)>>>0).toString(16).padStart(8,"0").slice(0,5);
  }
  const sponsorURL = "https://sponsor.ajay.app/api/skipSegments/";
  const podKeys = ["sponsor","selfpromo","intro","outro"];
  let episode = null, segmentTimer = null;
  function clearSegmentTimer() {
    if (segmentTimer) guard("skip timer",() => segmentTimer.invalidate());
    segmentTimer = null;
  }
  function clearEpisode() {
    clearSegmentTimer();
    cancelRequest("podcast");
    episode = null;
  }
  function podcastId(state) {
    const track = get(state,"track");
    if (!track || get(track,"isAd")) return null;
    const uri = get(track,"URI");
    const value = typeof uri === "string" ? uri : get(uri,"absoluteString");
    const m = /^(?:spotify:episode:|https:\/\/open\.spotify\.com\/episode\/)([A-Za-z0-9]{22})(?:[?#].*)?$/.exec(value || "");
    return m ? m[1] : null;
  }
  function podcastSpeed(state) {
    if (get(state,"isPaused") || no(get(state,"isPlaying"))) return 0;
    const value = get(state,"playbackSpeed");
    return value == null ? 1 : clamp(Number(value)||0,0,4);
  }
  function segments(data,ep,categories) {
    const match=Array.isArray(data) && data.find(v => v && v.videoID===ep.id);
    if (!match || !Array.isArray(match.segments)) return [];
    const list=[];
    for (const row of match.segments.slice(0,150)) {
      if (!row || row.actionType!=="skip" || !categories.includes(row.category) ||
          !Array.isArray(row.segment) || row.segment.length!==2) continue;
      const [a,b]=row.segment;
      if (!Number.isFinite(a) || !Number.isFinite(b) || a<0 || b>ep.duration+1 ||
          b-a<1 || b-a>Math.min(ep.duration*0.45,900)) continue;
      if (row.videoDuration && (!Number.isFinite(row.videoDuration) || Math.abs(row.videoDuration-ep.duration)>3)) continue;
      list.push({a,b:Math.min(b,ep.duration-0.12)});
    }
    list.sort((x,y) => x.a-y.a);
    const out=[];
    for (const item of list) {
      const prev=out[out.length-1];
      if (prev && item.a <= prev.b+0.05) {
        if (item.b-prev.a<=Math.min(ep.duration*0.45,900)) prev.b=Math.max(prev.b,item.b);
      } else out.push(item);
    }
    return out;
  }
  function planSegment() {
    clearSegmentTimer();
    const ep=episode;
    if (!ep || !active || limited || !cfg.sponsor || !ep.speed || !ep.list) return;
    const at=ep.pos+(mono()-ep.stamp)*ep.speed;
    for (const part of ep.list) {
      if (part.done || part.b<=at+0.12) continue;
      if (at>=part.a-0.03) {
        // Never loop, even when Spotify declines a seek. A manual jump into
        // a marked interval is respected for the rest of this episode.
        part.done=true;
        if (at>part.a+1.5) continue;
        const state=get(ep.source,"state");
        if (!state || podcastId(state)!==ep.id || !podcastSpeed(state) ||
            get(state,"disallowSeeking") || get(ep.source,"disallowSeeking")) return;
        const actual=get(state,"position")/ep.unit;
        if (!Number.isFinite(actual) || Math.abs(actual-at)>1.5 || actual<part.a-0.25 ||
            actual>=part.b-0.15) continue;
        if (can(ep.source,"seekTo:")) ep.source.seekTo_(part.b);
        else if (can(ep.source,"seekToPosition:")) ep.source.seekToPosition_(part.b);
        else if (can(ep.source,"seekToMs:")) ep.source.seekToMs_(Math.round(part.b*1000));
        else { note("episode seek unavailable"); continue; }
        note("podcast segment skipped");
        // Wait for Spotify to confirm the new position before scheduling again.
        return;
      }
      segmentTimer=cls("NSTimer").scheduledTimerWithTimeInterval_target_selector_userInfo_repeats_(
        Math.max(0.1,(part.a-at)/ep.speed),target,"mslSegment:",null,false);
      break;
    }
  }
  function observeEpisode(source,state) {
    if (!cfg.sponsor || limited || !state) return;
    const id=podcastId(state);
    if (!id) { if (episode) clearEpisode(); return; }
    const raw = get(state,"duration"), unit = raw>100000 ? 1000 : 1;
    const value = get(state,"position"), speed=podcastSpeed(state);
    if (!Number.isFinite(value) || !Number.isFinite(raw) || raw/unit<20 || raw/unit>43200 ||
        value<0 || value>raw) { clearEpisode(); return; }
    const pos=value/unit;
    if (!episode || episode.id!==id) {
      clearEpisode();
      releaseSong();
      episode = {id,source,duration:raw/unit,unit,list:null};
    }
    const ep=episode, now=mono();
    const jumped = ep.stamp != null && Math.abs(pos-ep.pos-(now-ep.stamp)*ep.speed)>1.6;
    const changed = jumped || ep.speed!==speed || !segmentTimer;
    Object.assign(ep,{pos,stamp:now,speed,source});
    if (jumped && ep.list) for (const part of ep.list) if (part.a<=pos && pos<part.b) part.done=true;
    if (!speed) { clearSegmentTimer(); return; }
    if (ep.list) { if (changed) planSegment(); return; }
    if (request) return;
    const categories=["sponsor"];
    if (cfg.selfpromo) categories.push("selfpromo","interaction");
    if (cfg.intro) categories.push("intro","preview");
    if (cfg.outro) categories.push("outro");
    readJSON(sponsorURL+episodePrefix(id)+"?service=Spotify&categories="+
      encodeURIComponent(JSON.stringify(categories)), data => {
      if (episode!==ep || !active || limited || !cfg.sponsor) return;
      ep.list = segments(data,ep,categories);
      planSegment();
    },"podcast");
  }

  // Use the actual route and connected CarPlay scenes, never a guess based
  // on a Bluetooth manufacturer. Keep a single clock across phone and car.
  let inCar = false;
  const carEnabled = () => cfg.source !== "Off" && cfg.carplay !== "Follow system";
  const mode = () => inCar ? cfg.carplay : cfg.system;
  const audioSession = () => get(cls("AVAudioSession"),"sharedInstance");
  function carRoute() {
    const outputs = get(get(audioSession(),"currentRoute"),"outputs");
    return Array.isArray(outputs) && outputs.some(port => {
      const type = get(port,"portType");
      if (type === "CarAudio" || type === "AVAudioSessionPortCarAudio") return true;
      return cfg.carBluetooth && (type === "BluetoothA2DPOutput" || type === "BluetoothA2DP") &&
        string(get(port,"portName")).toLowerCase() === cfg.carBluetooth;
    });
  }
  function carScene() {
    const set = get(App,"connectedScenes");
    const scenes = Array.isArray(set) ? set : get(set,"allObjects");
    const type = cls("CPTemplateApplicationScene");
    return Array.isArray(scenes) && scenes.some(scene => {
      const state = get(scene,"activationState");
      if (state !== 0 && state !== 1) return false;
      return is(scene,type) || get(get(scene,"session"),"role") === "CPTemplateApplicationSceneSessionRoleApplication";
    });
  }
  function updateCar() {
    const next = carEnabled() && (guard("car route",carRoute,false) || guard("car scene",carScene,false));
    if (next === inCar) return false;
    inCar = next;
    note(inCar ? "car display connected" : "phone display restored");
    return true;
  }

  // Only touch Spotify's session output. Never write the device volume,
  // invent a playback event, or intercept an ad request.
  const adWords = new Set(["advertisement","spotify advertisement","广告","廣告","spotify 广告",
    "spotify 廣告","publicité","anuncio","publicidad","werbung","pubblicità","anúncio","広告","광고"]);
  const enabledMute = () => cfg.muteAds !== "Off";
  const mayMute = () => active && enabledMute() && (foreground || cfg.muteAds === "While playing");
  const yes = v => v === true || v === 1;
  const no = v => v === false || v === 0;
  const contentURI = /^(?:spotify:|https:\/\/open\.spotify\.com\/)(?:track|episode|chapter|local|audiobook)[:/]/i;
  const adURI = /^spotify:ad:[a-z0-9_-]+$/i;
  function label(value) {
    if (typeof value !== "string" || value.length > 128) return false;
    const s = string(value).toLowerCase().replace(/\s*[·•-]\s*\d+\s*(?:of|\/)\s*\d+$/,"").trim();
    return adWords.has(s) || (cfg.adLabel.length >= 2 && s === cfg.adLabel);
  }
  const adTag = v => v && [v[external],v.contentIdentifier,v.uri,v.URI,v.MPNowPlayingInfoPropertyContentItemIdentifier]
    .map(string).find(id => adURI.test(id));
  function adInfo(info) {
    if (!info || typeof info !== "object") return false;
    const ids = [info[external],info.contentIdentifier,info.uri,info.URI,info.MPNowPlayingInfoPropertyContentItemIdentifier,
      info.MPNowPlayingInfoPropertyAssetURL].map(string);
    if (ids.some(id => contentURI.test(id)) || info.MPNowPlayingInfoPropertyIsLiveStream ||
        (Number(info.mediaType) & 14)) return false;
    if (yes(info.isAdvertisement) || yes(info.isAd) || yes(info.MPNowPlayingInfoPropertyIsAdvertisement) ||
        ids.some(id => adURI.test(id))) return true;
    const duration = Number(info.playbackDuration ?? info.MPMediaItemPropertyPlaybackDuration);
    if (!cfg.adLabels || !(duration > 0 && duration <= 65)) return false;
    const artist = string(info.artist || info.MPMediaItemPropertyArtist);
    const title = string(info.title || info.MPMediaItemPropertyTitle);
    return label(artist) || (label(title) && (!artist || /^spotify(?: free)?$/i.test(artist)));
  }
  function playerAd(state) {
    const track = get(state,"track");
    if (!track) return null;
    const item = get(track,"URI") || get(track,"uri");
    const uri = string(typeof item === "string" ? item : get(item,"absoluteString"));
    if (contentURI.test(uri)) return false;
    if (adURI.test(uri)) return true;
    const mark = get(track,"isAd") ?? get(track,"isAdvertisement") ?? get(state,"isAd");
    return yes(mark) ? true : no(mark) ? false : null;
  }
  let ad = null, ownedAudio = null, audioTimer = null, changingAudio = false, restoreTries = 0;
  function cancelAudioTimer() {
    if (audioTimer) guard("audio timer",() => audioTimer.invalidate());
    audioTimer = null;
  }
  function scheduleAudio(seconds) {
    if (!active || audioTimer) return;
    audioTimer = cls("NSTimer").scheduledTimerWithTimeInterval_target_selector_userInfo_repeats_(
      Math.max(0.1,seconds),target,"mslAudio:",null,false);
  }
  function setMuted(session,value) {
    changingAudio = true;
    try { return session.call("setOutputMuted:error:",value,null); }
    finally { changingAudio = false; }
  }
  function restoreAudio() {
    cancelAudioTimer();
    if (!ownedAudio) return;
    const s = ownedAudio;
    const restored = guard("session restore",() => {
      if (!no(get(s,"isOutputMuted"))) setMuted(s,false);
      return no(get(s,"isOutputMuted"));
    },false);
    if (restored) {
      ownedAudio = null;
      restoreTries = 0;
      note("Spotify audio restored");
    } else if (active && ++restoreTries <= 2) {
      scheduleAudio(0.4*restoreTries);
    } else {
      note("could not restore audio · restart Spotify");
    }
  }
  function finishAd() {
    ad = null;
    restoreAudio();
  }
  function holdAd(timedOut=false) {
    if (ad) { ad.hold = true; ad.timedOut = timedOut; }
    restoreAudio();
  }
  function checkAudio() {
    if (!ownedAudio) return;
    if (!ad || ad.hold || !mayMute()) { restoreAudio(); return; }
    if (!yes(get(ownedAudio,"isOutputMuted"))) { holdAd(); return; }
    // A background setter may not enter JS. Only check for lost callbacks
    // while actually muted, and never extend the original stop time.
    const raw = center && plain(center.nowPlayingInfo());
    const now = adInfo(raw);
    if (now && adTag(raw) !== ad.tag) updateDeadline(raw);
    const changed = !now && (ad.fromInfo || signature(raw) !== ad.previous);
    const state = ad.player && get(ad.player,"state");
    if (changed || (state && (playerAd(state) === false || !podcastSpeed(state))) ||
        (now && raw[rate] === 0)) {
      finishAd();
      if (wantsText()) refreshMedia();
      return;
    }
    if (mono() >= ad.until) { holdAd(true); return; }
    scheduleAudio(Math.min(1.5,ad.until-mono()));
  }
  const signature = info => info && JSON.stringify([info[external],info.title,info.artist,info.playbackDuration]);
  function updateDeadline(info) {
    const tag = adTag(info);
    if (tag && ad.tag && tag !== ad.tag) {
      // A second clip can follow the first without a song in between.
      // Keep the original 65-second cap and respect any manual opt-out.
      ad.until = ad.limit;
      if (ad.timedOut && mono() < ad.limit) ad.hold = ad.timedOut = false;
      ad.player = null;
    }
    if (tag) ad.tag = tag;
    ad.fromInfo = true;
    const duration = Number(info.playbackDuration), pos = Number(info[elapsed] ?? 0);
    if (duration > 0 && duration <= 65 && pos >= 0 && pos <= duration && info[rate] > 0)
      ad.until = Math.min(ad.until,mono()+(duration-pos)/info[rate]+0.15);
  }
  function onAd(info,source,paused) {
    if (!ad) {
      sample = null;
      if (episode) clearEpisode();
      if (current || painted || clock) releaseSong();
      const limit = mono()+65;
      ad = {limit,until:limit,hold:false,fromInfo:false,previous:signature(center && plain(center.nowPlayingInfo()))};
    }
    if (info) updateDeadline(info);
    if (source) ad.player = source;
    if (ad.hold) return;
    if (paused || !mayMute()) { restoreAudio(); return; }
    if (mono() >= ad.until) { holdAd(true); return; }
    if (ownedAudio) {
      if (!yes(get(ownedAudio,"isOutputMuted"))) holdAd();
      return;
    }
    const s = audioSession();
    if (!can(s,"setOutputMuted:error:") || !no(get(s,"isOutputMuted"))) {
      ad.hold = true;
      note("session mute unavailable or already muted");
      return;
    }
    // Install the safety timer before changing anything. A rejected write
    // never grants permission to unmute audio someone else muted.
    scheduleAudio(Math.min(1.5,ad.until-mono()));
    if (!audioTimer) { ad.hold = true; return; }
    const accepted = guard("session mute",() => setMuted(s,true),false);
    if (yes(accepted)) ownedAudio = s;
    const muted = guard("session state",() => get(s,"isOutputMuted"),null);
    if (yes(muted) && !no(accepted)) {
      ownedAudio = s;
      restoreTries = 0;
      note("Spotify ad muted");
    } else {
      holdAd();
      note("session mute not confirmed");
    }
  }
  function readAdInfo() {
    if (!enabledMute() || !center) return;
    const info = plain(center.nowPlayingInfo());
    if (adInfo(info)) onAd(info,null,info[rate] === 0);
    else if (ad || ownedAudio) finishAd();
  }
  function readAdPlayer(source,state) {
    if (!enabledMute()) return;
    let marked = state && playerAd(state);
    if (marked == null && source) {
      const latest = get(source,"state");
      if (latest) { state = latest; marked = playerAd(latest); }
    }
    if (marked) onAd(null,source,!podcastSpeed(state));
    else if (marked === false && (ad || ownedAudio)) finishAd();
    else if (ad && state && !podcastSpeed(state)) restoreAudio();
    else if (marked == null && !ad && mayMute()) scheduleMedia(true);
  }

  const routeName = "AVAudioSessionRouteChangeNotification";
  const muteChanged = "AVAudioSessionOutputMuteStateChangeNotification";
  const resetName = "AVAudioSessionMediaServicesWereResetNotification";
  const muteEvents = [routeName,muteChanged,"AVAudioSessionUserIntentToUnmuteOutputNotification",
    "AVAudioSessionInterruptionNotification","AVAudioSessionMediaServicesWereLostNotification",resetName];
  const carEvents = [routeName,resetName,"UISceneDidActivateNotification","UISceneDidDisconnectNotification",
    "UISceneDidEnterBackgroundNotification","UISceneWillEnterForegroundNotification"];
  const audioObservers = new Map(), audioBlocks = new Map();
  function audioEvent(name) {
    if (!active || !audioObservers.has(name)) return;
    if (name === muteChanged) {
      if (!changingAudio && ownedAudio && !yes(get(ownedAudio,"isOutputMuted"))) holdAd();
      return;
    }
    if (muteEvents.includes(name) && (ad || ownedAudio)) holdAd();
    if (carEvents.includes(name) && updateCar()) refreshMedia();
  }
  function watchAudio() {
    const events = new Set();
    if (active && enabledMute()) for (const name of muteEvents) events.add(name);
    if (active && carEnabled()) for (const name of carEvents) events.add(name);
    for (const [name,token] of audioObservers) {
      if (events.has(name)) continue;
      guard("remove audio observer",() => {
        if (token) Notices.removeObserver_(token);
        else Notices.removeObserver_name_object_(target,name,null);
      });
      audioObservers.delete(name);
    }
    for (const name of events) {
      if (audioObservers.has(name)) continue;
      // Audio notifications may arrive on a worker thread. The resident
      // bridge only executes JS on main. Reuse each block across toggles.
      const token = guard("main queue observer",() => {
        if (typeof callback !== "function") return null;
        if (!audioBlocks.has(name)) audioBlocks.set(name,callback(() => guard("audio event",() => audioEvent(name))));
        return Notices.addObserverForName_object_queue_usingBlock_(
          name,null,cls("NSOperationQueue").mainQueue(),audioBlocks.get(name));
      },null);
      if (!token) Notices.addObserver_selector_name_object_(target,"mslNotice:",name,null);
      audioObservers.set(name,token);
    }
  }
  function syncAudio() {
    watchAudio();
    updateCar();
    if (enabledMute()) guard("current ad",readAdInfo);
    if (!wantsText()) rememberSample();
  }

  // Playback clock. A single one-shot timer is set for the next line boundary.
  // The normal configuration never starts a session or a playback timer.
  const elapsed = "MPNowPlayingInfoPropertyElapsedPlaybackTime";
  const rate = "MPNowPlayingInfoPropertyPlaybackRate";
  const external = "MPNowPlayingInfoPropertyExternalContentIdentifier";
  let center = null, current = null, clock = null, painted = null, publishing = false;
  const wantsText = () => active && !limited && !episode && !ad && cfg.source !== "Off" &&
    (mode() !== "Off" || !!(cfg.overlay && foreground && cover && cover.display));
  const identity = v => JSON.stringify([v[external],v.albumTitle,v.playbackDuration,
    v.MPNowPlayingInfoPropertyPlaybackQueueIndex,v.persistentID]);
  function owns(v) {
    return !!(v && painted && v.title === painted.line && v.artist === painted.detail &&
      identity(v) === painted.identity);
  }
  function plain(v) {
    return owns(v) ? {...v,title:painted.title,artist:painted.artist} : v;
  }
  function metadata(v) {
    if (!v || v.MPNowPlayingInfoPropertyIsLiveStream || adInfo(v)) return null;
    if (/^spotify:(?!track:)/i.test(string(v[external])) || (Number(v.mediaType) & 14)) return null;
    const title = string(v.title), artist = string(v.artist), album = string(v.albumTitle);
    const duration = Number(v.playbackDuration);
    if (!title || !artist || title.length>240 || artist.length>240 || album.length>240 ||
        !(duration>=15 && duration<=1200) || !Number.isFinite(v[elapsed]) ||
        !Number.isFinite(v[rate]) || v[rate]<0 || v[rate]>4) return null;
    return {title,artist,album,duration,id:JSON.stringify([title,artist,album,duration])};
  }
  function position(song) {
    return clamp(song.base+Math.max(0,mono()-song.stamp)*song.speed,0,song.duration);
  }
  function send(info) {
    publishing = true;
    try { center.setNowPlayingInfo_(info); } finally { publishing = false; }
  }
  function restoreText() {
    if (!painted || !center) return;
    guard("system text cleanup",() => {
      const info = center.nowPlayingInfo();
      if (!owns(info)) return;
      const clean = plain(info);
      if (current && clean[elapsed] === painted.at && clean[rate] === current.speed)
        clean[elapsed] = position(current);
      send(clean);
    });
    painted = null;
  }
  function putText(row,lower) {
    if (!center || !current || mode() === "Off" || !row || !current.speed) {
      restoreText(); return;
    }
    const info = center.nowPlayingInfo(), base = plain(info), song = metadata(base);
    if (!song || song.id !== current.id || !info[rate]) { painted = null; return; }
    const layout = mode();
    const line = layout === "Artist line" ? song.title : row;
    const detail = layout === "Both lines" ? (lower || song.artist) :
      layout === "Title line" ? song.artist : row;
    if (info.title === line && info.artist === detail) return;
    const at = position(current);
    send({...info,title:line,artist:detail,[elapsed]:at});
    painted = {title:base.title,artist:base.artist,line,detail,identity:identity(info),at};
  }
  function unarm() {
    if (clock) guard("clock cleanup",() => clock.invalidate());
    clock = null;
  }
  function arm(seconds) {
    unarm();
    clock = cls("NSTimer").scheduledTimerWithTimeInterval_target_selector_userInfo_repeats_(
      Math.max(0.28,seconds),target,"mslBeat:",null,false);
  }
  function render() {
    unarm();
    const s = current;
    if (!s || !s.rows || !s.rows.length || !wantsText()) return;
    const pos = position(s), time = pos+cfg.offset+(inCar && mode() !== "Off" ? cfg.carLead : 0);
    if (pos>=s.duration) { showLines("",""); restoreText(); return; }
    let lo=0, hi=s.rows.length;
    while (lo<hi) {
      const m=(lo+hi)>>1;
      if (s.rows[m].t <= time+0.015) lo=m+1;
      else hi=m;
    }
    const row=s.rows[lo-1], next=s.rows[lo], top=row && row.text || "";
    const lower=top && ((cfg.translation && row.alt) || (next && next.text) || "");
    if (foreground) guard("cover lines",() => showLines(top,lower));
    guard("system text",() => putText(top,lower));
    if (s.speed>0) {
      const delay = next ? next.t-time : s.duration-pos;
      arm(Math.min(delay,s.duration-pos)/s.speed);
    }
  }
  // Some versions update Now Playing off the main thread. Verify identity
  // again on completion, even if a change notification never reached JS.
  function acceptRows(song,rows) {
    if (!wantsText() || current !== song) return;
    const info = plain(center.nowPlayingInfo());
    song.rows = rows;
    if (metadata(info)?.id !== song.id || info[rate] !== song.speed || info[elapsed] !== song.base) {
      refreshMedia();
      return;
    }
    render();
  }
  function releaseSong() {
    unarm();
    cancelRequest();
    restoreText();
    current = null;
    guard("clear lines",() => showLines("",""));
  }
  // While waiting for a vehicle, keep one inert timestamp. Spotify can
  // leave elapsedPlaybackTime unchanged between playback events. Joining
  // a song midway should not restart the text at its last published time.
  let sample = null;
  function rememberSample(event) {
    if (!center || !carEnabled() || limited || ad || episode || !active) { sample=null; return; }
    const info = plain(center.nowPlayingInfo()), song = metadata(info);
    if (!song || !info[rate]) { sample = null; return; }
    if (!event && sample && sample.id === song.id && sample.at === info[elapsed] &&
        sample.speed === info[rate]) return;
    sample = {id:song.id,at:info[elapsed],speed:info[rate],stamp:mono()};
  }
  function refreshMedia(event) {
    if (!wantsText() || !center) { releaseSong(); rememberSample(event); return; }
    const raw = center.nowPlayingInfo(), mine = owns(raw);
    const info = plain(raw), song = metadata(info);
    if (!mine) painted = null;
    if (!song) { sample = null; releaseSong(); return; }
    const restart = !current || song.id !== current.id;
    if (restart) {
      releaseSong();
      current = song;
    }
    const s = current;
    const written = mine && painted && info[elapsed] === painted.at;
    // Avoid re-anchoring at a stale sample on every line or foreground change.
    if (restart || s.speed !== info[rate] || (!written && (event || info[elapsed] !== s.base))) {
      s.base = written && !restart ? position(s) : clamp(info[elapsed],0,s.duration);
      s.speed = info[rate];
      s.stamp = !event && restart && sample && sample.id === s.id && sample.at === info[elapsed] &&
        sample.speed === s.speed ? sample.stamp : mono();
    }
    sample = null;
    if (!s.speed) { unarm(); cancelRequest(); restoreText(); render(); return; }
    if (s.rows) { render(); return; }
    if (!request) lookup(s,rows => acceptRows(s,rows));
  }
  function installPlayback() {
    if (cfg.sponsor || enabledMute()) afterOriginal("SPTEsperantoPlayer","globalPlayerSubscription:gotStateUpdate:",
      (self,_sub,state) => {
        if (enabledMute()) guard("player ad",() => readAdPlayer(self,state));
        if (!ad && cfg.sponsor && !limited) observeEpisode(self,state);
      });
    if (cfg.gesture === "Seek" || cfg.source !== "Off" || cfg.sponsor || enabledMute()) {
      afterOriginal(Player,"player:stateDidChange:",(self,from,state) => {
        if (cfg.gesture === "Seek") player = self;
        if (enabledMute()) guard("player ad",() => readAdPlayer(from,state));
        if (!ad && cfg.sponsor && !limited && from) observeEpisode(from,state);
        // Spotify may deliver a remote change off the main thread; use its
        // next main-thread player notification to reconcile the current song.
        if (wantsText()) scheduleMedia();
      });
    }
    if (cfg.source === "Off" && !cfg.blur && !enabledMute()) return;
    center = guard("Now Playing",() => cls("MPNowPlayingInfoCenter").defaultCenter(),null);
    if (!center) return;
    afterOriginal("MPNowPlayingInfoCenter","setNowPlayingInfo:",self => {
      if (publishing || !same(self,center)) return;
      if (enabledMute()) guard("ad status",readAdInfo);
      if (cfg.blur && !limited) metadataArtwork(center.nowPlayingInfo());
      const changed = carEnabled() && updateCar();
      if (changed || wantsText()) refreshMedia(true);
      else if (carEnabled()) rememberSample(true);
    });
  }
  let pendingMedia = false, lastCheck = -Infinity;
  function scheduleMedia(checkAd=false) {
    if (pendingMedia || !(checkAd || wantsText())) return;
    const now = mono();
    if (now-lastCheck < 0.75 && (checkAd || current && current.speed)) return;
    lastCheck = now;
    const rev = revision;
    pendingMedia = true;
    after(0.12,() => {
      if (rev !== revision || !active) return;
      pendingMedia = false;
      guard("player sync",() => {
        if (checkAd && !ad && mayMute()) readAdInfo();
        if (!wantsText()) return;
        if (current && center) {
          const raw = center.nowPlayingInfo(), info = plain(raw);
          if (info && metadata(info)?.id === current.id && info[rate] === current.speed &&
              (owns(raw) || info[elapsed] === current.base)) return;
        }
        refreshMedia();
      });
    });
  }

  function bindComponents() {
    if (cfg.premium) afterOriginal(TabBar,"didMoveToWindow",bar => {
      tabIn(bar);
      if (live(bar) && !tab) { findTab = true; scheduleUI(); }
    });
    if (cfg.black || cfg.blur) {
      afterOriginal(Backdrop,"viewDidAppear:",shade);
      afterOriginal(Backdrop,"viewDidDisappear:",vc => {
        if (same(backgroundController,vc)) backgroundController = null;
        if (backdrop && same(backdrop.host,vc.viewIfLoaded())) resetBackdrop();
      });
    }
    afterOriginal(Cover,"didMoveToWindow",coverIn);
    extraUI();
    if (cfg.gesture === "Previous / next" || cfg.middle || cfg.shuffle || cfg.repeat) {
      afterOriginal(Controls,"viewDidAppear:",vc => {
        controls = vc.viewIfLoaded();
        simplify(Controls,controls,["shuffle","repeat"]);
      });
      afterOriginal(Controls,"viewDidDisappear:",vc => {
        undoGroup(Controls,vc.viewIfLoaded());
        if (same(controls,vc.viewIfLoaded())) controls = null;
      });
    }
    if (!cls(Cover)) note("unsupported cover class");
    if (!cls(Cell)) note("unsupported card class");
    if (!cls(TabBar)) note("unsupported tab class");
    installShelves();
    installPlayback();
    privacy();
  }
  let pendingUI = false, invalidate = false;
  function scheduleUI() {
    if (!active || pendingUI || !foreground) return;
    const rev = revision;
    pendingUI = true;
    after(0.18,() => {
      if (rev !== revision || !active) return;
      pendingUI = false;
      if (!foreground) return;
      if (findTab && cfg.premium && !tab && cls(TabBar)) guard("tab",() => {
        findTab = false;
        for (const bar of views(TabBar) || []) { tabIn(bar); if (tab) break; }
      });
      if (findCover && !cover && cls(Cover)) guard("current cover",() => {
        findCover = false;
        const v = (views(Cover) || []).find(v => live(v) && !v.isHidden());
        if (v) coverIn(v);
      });
      if (backgroundController && !backdrop) guard("current background",() => shade(backgroundController));
      if (invalidate && cls(Cell)) {
        invalidate = false;
        guard("refresh cards",invalidateShelves);
      }
      guard("sync lyrics",() => refreshMedia());
    });
  }
  function powerState() {
    const next = guard("power state",() =>
      (cfg.lowPower && !!get(Process,"isLowPowerModeEnabled")) || Number(get(Process,"thermalState"))>=2,false);
    if (next === limited) return;
    limited = next;
    if (limited) {
      clearEpisode();
      releaseSong();
      closeNetwork();
      if (backdrop && cfg.blur) resetBackdrop();
      note("reduced work for power or temperature");
    } else {
      scheduleUI();
      guard("resume media",() => refreshMedia());
    }
  }
  const energyNotices = ["NSProcessInfoPowerStateDidChangeNotification","NSProcessInfoThermalStateDidChangeNotification",
    "NSProcessInfoPowerStateDidChange","NSProcessInfoThermalStateDidChange"];
  function notification(n) {
    if (!active) return;
    const name = n.name();
    if (audioObservers.has(name)) { audioEvent(name); return; }
    if (name === "UIApplicationDidBecomeActiveNotification") {
      foreground = true;
      powerState();
      bindComponents();
      syncAudio();
      updateArtwork();
      scheduleUI();
    } else if (name === "UIApplicationWillResignActiveNotification") {
      foreground = false;
      if (backdrop && backdrop.image) backdrop.image.setImage_(null);
      if (cfg.muteAds === "Foreground") finishAd();
      if (mode() === "Off") { releaseSong(); closeNetwork(); rememberSample(); }
    } else if (energyNotices.includes(name)) powerState();
    else if (name === "UIApplicationDidReceiveMemoryWarningNotification") {
      memory.clear();
    }
  }
  function configure() {
    const old = cfg;
    cfg = config();
    if (cfg.diagnostics && !old.diagnostics) seen.clear();
    if (podKeys.some(k => cfg[k] !== old[k])) clearEpisode();
    if (!enabledMute() || !mayMute()) finishAd();
    powerState();
    const mediaChanged = cfg.source !== old.source || cfg.system !== old.system ||
      cfg.overlay !== old.overlay || cfg.carplay !== old.carplay || cfg.carBluetooth !== old.carBluetooth;
    if (mediaChanged) { releaseSong(); closeNetwork(); }
    if (cfg.source !== old.source) memory.clear();
    if (cfg.gesture !== old.gesture || cfg.rounded !== old.rounded || mediaChanged ||
        cfg.color !== old.color || cfg.alignment !== old.alignment || cfg.font !== old.font) {
      unbindCover();
      findCover = true;
    }
    if (cfg.premium !== old.premium) findTab = true;
    if (!cfg.premium) restoreTab();
    restyle(old);
    if ((!cfg.black && !cfg.blur) || cfg.blur !== old.blur) resetBackdrop();
    if (cfg.gesture !== "Seek") player = null;
    if (cfg.gesture !== "Previous / next" && !cfg.middle) controls = null;
    if (listKeys.some(k => cfg[k] !== old[k])) invalidate = true;
    bindComponents();
    syncAudio();
    scheduleUI();
    if (mode() !== "Off") guard("system lyrics",() => refreshMedia());
  }
  function start() {
    if (active) return;
    cfg = config();
    foreground = App.applicationState() === 0;
    active = true;
    findTab = findCover = true;
    revision++;
    powerState();
    for (const n of [...energyNotices,"UIApplicationDidBecomeActiveNotification","UIApplicationWillResignActiveNotification",
      "UIApplicationDidReceiveMemoryWarningNotification"])
      Notices.addObserver_selector_name_object_(target,"mslNotice:",n,null);
    bindComponents();
    syncAudio();
    invalidate = any(listKeys);
    scheduleUI();
    if (mode() !== "Off") guard("system lyrics",() => refreshMedia());
    note("0.2.0 ready");
  }
  function stop() {
    if (!active) return;
    active = false;
    revision++;
    pendingMedia = false;
    pendingUI = false;
    guard("audio cleanup",watchAudio);
    finishAd();
    inCar = false;
    sample = null;
    guard("notifications cleanup",() => Notices.removeObserver_(target));
    clearEpisode();
    releaseSong();
    closeNetwork();
    memory.clear();
    unbindCover();
    restoreTab();
    resetBackdrop();
    if (foreground && collapsed && cls(Cell))
      guard("restore layout",invalidateShelves);
    collapsed = false;
    lastCheck = -Infinity;
    for (const reset of reviews.values()) guard("rating cleanup",() => reset(false));
    for (const name of [...groups.keys()]) undoGroup(name);
    controls = player = center = backgroundController = null;
    seen.clear();
  }
  const Target = newClass("MSLSpotifyLiteTargetV020","NSObject",{
    "mslTap:":["v24@0:8@16",(_s,_o,g) => guard("cover action",() => tapped(g))],
    "gestureRecognizer:shouldReceiveTouch:":["B32@0:8@16@24",(_s,_o,g,t) =>
      guard("touch",() => allowTouch(g,t),false)],
    "mslNotice:":["v24@0:8@16",(_s,_o,n) => guard("app state",() => notification(n))],
    "mslAudio:":["v24@0:8@16",(_s,_o,t) => {
      if (active && same(audioTimer,t)) {
        audioTimer = null;
        try { checkAudio(); } catch (_) { holdAd(); note("audio check unavailable"); }
      }
    }],
    "mslSegment:":["v24@0:8@16",(_s,_o,t) => {
      if (active && same(segmentTimer,t)) {
        segmentTimer=null;
        guard("podcast timing",planSegment);
      }
    }],
    "mslBeat:":["v24@0:8@16",(_s,_o,t) => {
      if (active && same(clock,t)) {
        clock = null;
        guard("line update",() => {
          if (carEnabled()) updateCar();
          if (enabledMute()) readAdInfo();
          refreshMedia();
        });
      }
    }],
    "URLSession:dataTask:didReceiveData:":["v40@0:8@16@24@32",(_s,_o,_session,t,d) =>
      guard("lyrics data",() => received(t,d))],
    "URLSession:task:didCompleteWithError:":["v40@0:8@16@24@32",(_s,_o,_session,t,e) =>
      guard("lyrics completion",() => complete(t,e))]
  });
  target = Target.alloc().init();
  onPrefs(() => { if (active) guard("preferences",configure); });
  onSwitch(on => { if (on) start(); else stop(); });
  start();
})();
