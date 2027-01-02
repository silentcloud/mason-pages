# EdgeBack

Swipe **left from the right edge** to go back. With **Move page with swipe** on, the current page slides **right** and reveals the previous page on the left. Release after the light tap to go back one level. Drag back toward the right edge before releasing to cancel.

[Install from Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) · [Gesture code](src/tweak.js) · [Settings](src/package.json) · [Supported bundle IDs](src/apps.json)

## Install

EdgeBack 0.2.0 is a preview for [JinSB 2.6.0](https://github.com/34306/jinsb/releases/tag/2.6.0). Each app has its own package. The five targets are WeChat, Surge, Telegram, X and ChatGPT. The script has been tested in a simulated UIKit environment. Device testing is still needed, including WeChat chat screens.

1. Enable **Log → ⚙︎ → Stay without jinsb**. Tap **Inject** on the Log tab if prompted.
2. If you already have **Mason Tweaks**, pull down in **Sources** to refresh it. Otherwise add the following address under **Sources → +**.

   ```text
   https://silentcloud.github.io/mason-pages/jinsb/
   ```

3. Open **Mason Tweaks**, find **EdgeBack · WeChat** or another target, and tap **GET**. If upgrading from the local 0.1.0 preview, use **UPDATE** from the shared source. Package IDs and existing preference keys are unchanged.
4. Open **Apps → WeChat** or your chosen app. Tap the EdgeBack row to check settings, enable the switch, then tap **Inject** for that app. Repeat this last step if iOS ends the app. If an older script is still active, save your work and restart the target app before injecting again.

JinSB 2.6.0 has three app engine slots per run. If the limit is reached, follow the restart instructions in JinSB. If Pages is unreachable, the [raw source](https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json) is an alternative address for the same catalog.

## What to expect

- The default distance is 64 pt. The switch **Move page with swipe** enables the sliding effect. Switch it off to use the optional arrow on all eligible screens. While using the arrow, release when it turns blue.
- On supported navigation stacks, the gesture temporarily displays the already loaded, detached previous view below the current one. The previous page starts a quarter of a screen to the left and brightens as it comes into view. The app keeps its own navigation bar. No screenshots are taken or saved.
- The real pop happens once after the animation and a final check that both pages still match. Custom layouts, unloaded previous pages and embedded WebKit history use the arrow when possible. An embedded browser with empty history stays on its page.
- Root pages, detected keyboards, alerts, editing screens and active transitions are skipped. Horizontal scrolling is protected by default. Some custom navigation stacks can ignore the gesture or draw their own bars differently. Use the app's own controls for unsaved edits or important confirmations, since a programmatic pop can skip custom button logic.
- To stop, disable EdgeBack in that app's JinSB settings. To uninstall, swipe left on the package row in **Apps** and tap **Remove**.

## Device checks

Start on an ordinary detail page with no unsaved work. Try moving a third of the way, dragging back and releasing. The same page should remain in place. Swipe again and release beyond the threshold. Check that you return one level. Repeat after switching apps and with the animation switched off. Report the iOS and app versions, the screen type, and whether you saw page motion or the arrow. Leave out private screenshots and conversation contents.

## Build

The project lives in this directory. Its only public package index is [the shared catalog](../jinsb/repo.json). Edit [apps.json](src/apps.json) to add a target with a unique key, display name and bundle ID. Bump the shared version in [package.json](src/package.json). From the repository root, run the following with Node.js 24.

```sh
node jinsb/build.mjs
node jinsb/build.mjs --check
node --test edgeback/tests/edgeback.test.js jinsb/tests/*.mjs
```
