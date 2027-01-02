# Sweep

Close apps with one tap in the iPhone App Switcher. Swipe to center the app you want to keep. Once the glass **×** lights up, tap it to close the other cards, including those off screen, and return to the centered app.

[Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) · [Sweep install page](https://silentcloud.github.io/mason-pages/sweep/) · [Tweak code](source/tweaks/Sweep/tweak.js) · [Settings](source/tweaks/Sweep/package.json)

## Install

Sweep 0.1.1 is a test release for single-screen iPhones using [jinsb 2.6.0](https://github.com/34306/jinsb/releases/tag/2.6.0) on iOS 27. It uses private SpringBoard interfaces. The simulated tests pass. Physical device compatibility still needs verification.

1. Turn on **Log → ⚙︎ → Stay without jinsb**.
2. Open **Sources → +** in jinsb, paste the address below and tap **Add**.
3. Open **Mason Tweaks → Sweep** and tap **GET**. If you already have Mason Tweaks, skip adding the source. Check its switch in **Tweaks** and tap **Inject** if prompted.

```text
https://silentcloud.github.io/mason-pages/jinsb/
```

If Pages is unreachable, use [the raw source](https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json). Add just one address.

**Already installed?** To move from the old source, tap **UPDATE** on Sweep inside **Mason Tweaks**. The existing switch setting carries over. Future updates appear in the shared source.

## Choose what stays

Open **Settings** on the installed Sweep package page, or open **Tweaks → Sweep**. Changing **Keep Current App** updates the control without reinstalling the tweak.

| Keep Current App | Result of tapping × |
| --- | --- |
| On by default | The other cards close and the centered app comes to the foreground. Open the switcher from Mail, swipe to Calendar and tap × to return to Calendar. |
| Off | All eligible app cards close, including the middle one. Sweep does not reopen an app. |

**Save your work first.** There is no confirmation or undo. iOS decides how to handle protected apps and background services. Some cards or processes may remain.

The control dims during scrolling. If the center is ambiguous or still moving, wait for the cards to settle and tap again. The control disappears when there is nothing to close. If a card is still closing, Sweep briefly waits for the animation to finish. If another app remains, the selection changes or the original card is unavailable, Sweep leaves the switcher open for you. VoiceOver announces **Close Others** or **Close All**.

## Device checks

- Try three apps with no unsaved work. Center one that was not last used. Check that the chosen app opens automatically. Reopen the switcher and verify that only its card remains. Repeat from the Home Screen.
- Turn off **Keep Current App** and check that the last card can close. Turn it back on if you want to keep the center card.
- Check the Handoff banner, normal card swipes and long presses. Leave the switcher or lock the phone during a large batch to stop the remaining requests.
- If the control never appears, check that at least two apps are open, the tweak is enabled and the **Sweep** startup line appears in **Log**. Check **Stay without jinsb** and inject again. If problems persist, disable Sweep under **Tweaks**. A SpringBoard restart clears the running script.

## How it works

Sweep adds a 46-point circular control to the switcher window. It checks the center card twice at tap time and holds its bundle identifiers for the whole action. The app that opened the switcher and the order of the recent list do not determine what stays. A layout containing any protected identifier is skipped. For automatic return, the selected scene must still match the live card. Sweep uses the switcher’s own card selection action once. Closing the switcher, locking the phone or changing the switch cancels pending work. The script skips hidden or unreadable layouts and does not issue process signals. It makes no network requests and does not log app identifiers.

Run the build and simulated host tests with Node.js 24 from this directory.

```sh
node build.mjs
node ../jinsb/build.mjs
node --test tests/test.mjs ../jinsb/tests/*.mjs
```

Edit the files under [source](source/), rebuild, and commit both [the compatibility source](repo.json) and [Mason Tweaks](../jinsb/repo.json) with the changes. The package is compatible with the inline output of [make_source.py from jinsb 2.6.0](https://github.com/34306/jinsb/blob/2.6.0/tools/make_source.py).
