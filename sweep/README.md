# Sweep

Close apps with one tap in the iPhone App Switcher. Swipe to center the app you want to keep. Once the glass **×** lights up, tap it to close the other eligible cards, including those off screen, and return to the centered app.

[Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) · [Sweep install page](https://silentcloud.github.io/mason-pages/sweep/) · [Tweak code](source/tweaks/Sweep/tweak.js) · [Settings](source/tweaks/Sweep/package.json)

## Install

Sweep 0.1.5 is a test release for single-screen iPhones using [jinsb 2.6.0](https://github.com/34306/jinsb/releases/tag/2.6.0) on iOS 27. It uses private SpringBoard interfaces. Physical device compatibility still needs verification.

1. Turn on **Log → ⚙︎ → Stay without jinsb**.
2. Open **Sources → +** in jinsb, paste the address below and tap **Add**.
3. Open **Mason Tweaks → Sweep** and tap **GET**. If you already have Mason Tweaks, skip adding the source. Check its switch in **Tweaks** and tap **Inject** if prompted.

```text
https://silentcloud.github.io/mason-pages/jinsb/
```

If Pages is unreachable, use [the raw source](https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json). Add just one address.

**Already installed?** Pull down in **Sources** and tap **UPDATE** on Sweep inside **Mason Tweaks**. Your existing switch setting carries over. Check **Log** for `Sweep 0.1.5 ready` after enabling the update.

## Choose what stays

Open **Sweep → Settings** with Sweep enabled and running. Flip **Edit Whitelist** in either direction to open the app list. Tap as many apps as you like, then tap **Save**. While the list loads, repeated switches keep the same draft. The switch position has no effect on saved choices.

Selected apps appear first the next time you edit the list. Tap a checked app to remove it. **Cancel** or tapping outside the sheet discards your edits. If iOS cannot supply the installed list, Sweep offers apps from Recents.

| Keep Current App | What stays open | After tapping × |
| --- | --- | --- |
| On by default | Whitelisted apps and the centered app | The centered app comes to the foreground. |
| Off | Whitelisted apps only | Sweep returns to the Home Screen. |

For example, select WeChat and Surge, then center Mail. With **Keep Current App** on, all three stay open and Mail comes forward. With it off, only WeChat and Surge stay open.

**Save your work first.** There is no confirmation or undo. iOS decides how to handle protected apps and background services. Some cards or processes may remain.

The control dims while you swipe. Lift your finger and wait for the **×** to light up. The control disappears when there is nothing to close. If iOS refuses a removal or you start a new gesture, Sweep leaves you in control of the switcher. VoiceOver announces **Close Others** or **Close All**.

## Changes in 0.1.5

- The whitelist opens one window per edit. It retries briefly if the display is unavailable. App names and icons load in small batches after the panel appears. Canceling or locking the phone stops pending work.
- A stationary switcher checks Recents less often. After repeated misses, Sweep waits longer between card scans and resumes promptly on movement. Compatibility polling pauses on lock.
- Slow card removals yield sooner. The live card, protected app and whitelist checks still run before each removal.

## Changes in 0.1.4

- Added a scrollable whitelist with app icons, multiple checkmarks and a selection count. Apps with the same name show their bundle IDs.
- Sweep protects every window of each selected app, including grouped cards. If nothing can close, the × disappears.
- Save writes only selected bundle IDs to a local preference under `io.github.silentcloud.sweep.whitelist.v1`. To clear the list before removing Sweep, uncheck the selected apps and tap **Save**.

## Device checks

- Switch **Edit Whitelist** once. The sheet should show a loading message and then app names and icons. Scroll quickly, select an app, and tap **Cancel**. Reopen it to check that your saved list stayed unchanged. If the sheet cannot attach, check **Log** for a whitelist display message and try once more after unlocking.
- With an empty whitelist, try four apps with no unsaved work. Pause on both middle cards and check that **×** lights up. Tap it on one of them. Check that the chosen app fills the screen and responds to a tap. Reopen the switcher and verify that only its card remains.
- With the whitelist still empty, turn off **Keep Current App** and tap **×**. Check that the Home Screen comes into focus without another tap and you can swipe between pages. Turn the setting back on if you want to keep the center card.
- Save two apps in **Edit Whitelist**, open the list again and confirm their checks. Uncheck one and tap **Cancel**. Both should still be checked. Repeat the clear test in both modes and confirm the selected apps remain.
- If Sweep gets stuck, look for lines starting with `Sweep ·` in **Log**. They identify the selection and exit methods without listing your apps.
- Check the Handoff banner, normal card swipes and long presses. Leave the switcher or lock the phone during a large batch to stop the remaining requests.
- If the control never appears, check that at least two apps are open, the tweak is enabled and the **Sweep** startup line appears in **Log**. Check **Stay without jinsb** and inject again. If problems persist, disable Sweep under **Tweaks**. A SpringBoard restart clears the running script.

## How it works

Sweep adds a 46-point circular control to the switcher window. It checks the center card twice at tap time, remembers the selected scene and protects all windows of that app. Closing the switcher, locking the phone or changing the setting cancels pending work. The script skips hidden or unreadable layouts and sends no process signals. It makes no network requests and logs no app identifiers.

Run the build and simulated host tests with Node.js 24 from this directory.

```sh
node build.mjs
node ../jinsb/build.mjs
node --test tests/test.mjs ../jinsb/tests/*.mjs
```

Edit the files under [source](source/), rebuild, and commit both [the compatibility source](repo.json) and [Mason Tweaks](../jinsb/repo.json) with the changes. The package is compatible with the inline output of [make_source.py from jinsb 2.6.0](https://github.com/34306/jinsb/blob/2.6.0/tools/make_source.py).
