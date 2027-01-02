# Sweep

Close apps with one tap in the iPhone App Switcher. Swipe to center the app you want to keep. Once the glass **×** lights up, tap it to close the other cards, including those off screen, and return to the centered app.

[Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) · [Sweep install page](https://silentcloud.github.io/mason-pages/sweep/) · [Tweak code](source/tweaks/Sweep/tweak.js) · [Settings](source/tweaks/Sweep/package.json)

## Install

Sweep 0.1.3 is a test release for single-screen iPhones using [jinsb 2.6.0](https://github.com/34306/jinsb/releases/tag/2.6.0) on iOS 27. It uses private SpringBoard interfaces. Physical device compatibility still needs verification.

1. Turn on **Log → ⚙︎ → Stay without jinsb**.
2. Open **Sources → +** in jinsb, paste the address below and tap **Add**.
3. Open **Mason Tweaks → Sweep** and tap **GET**. If you already have Mason Tweaks, skip adding the source. Check its switch in **Tweaks** and tap **Inject** if prompted.

```text
https://silentcloud.github.io/mason-pages/jinsb/
```

If Pages is unreachable, use [the raw source](https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json). Add just one address.

**Already installed?** Pull down in **Sources** and tap **UPDATE** on Sweep inside **Mason Tweaks**. Your existing switch setting carries over. Check **Log** for `Sweep 0.1.3 ready` after enabling the update.

## Choose what stays

Open **Settings** on the installed Sweep package page, or open **Tweaks → Sweep**. Changing **Keep Current App** updates the control without reinstalling the tweak.

| Keep Current App | Result of tapping × |
| --- | --- |
| On by default | The other cards close and the centered app comes to the foreground. Open the switcher from Mail, swipe to Calendar and tap × to return to Calendar. |
| Off | All eligible app cards close, including the middle one. Sweep returns to the Home Screen. |

**Save your work first.** There is no confirmation or undo. iOS decides how to handle protected apps and background services. Some cards or processes may remain.

The control dims while you swipe. Lift your finger and wait for the **×** to light up. The control disappears when there is nothing to close. If iOS refuses a removal or you start a new gesture, Sweep leaves you in control of the switcher. VoiceOver announces **Close Others** or **Close All**.

## Changes in 0.1.3

- Sweep asks the switcher which card is centered. On systems without that information, it checks which card receives the center tap and how much of each card is visible. Overlapping cards can now light up the control.
- After the other cards close, Sweep asks iOS to display the selected window full screen. If the switcher stays open, Sweep can request the app directly when there is exactly one verified window.
- Close All requests a transition to the Home Screen. If the empty switcher stays visible, Sweep tries a different way to dismiss it. These extra steps never repeat a close request.

## Device checks

- Try four apps with no unsaved work. Pause on both middle cards and check that **×** lights up. Tap it on one of them. Check that the chosen app fills the screen and responds to a tap. Reopen the switcher and verify that only its card remains.
- Turn off **Keep Current App** and tap **×**. Check that the Home Screen comes into focus without another tap and you can swipe between pages. Turn the setting back on if you want to keep the center card.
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
