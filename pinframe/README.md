# PinFrame

Pin part of an iPhone screenshot above other apps. Take a screenshot, drag over the part you need, then lift your finger to fine-tune the selection. Keep a reference on screen while you switch apps, copy a crop, save it to Photos, extract text, translate a passage, or scan a QR code.

[Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) · [PinFrame install page](https://silentcloud.github.io/mason-pages/pinframe/) · [User guide and troubleshooting](docs/guide.md) · [Source code](source/tweaks/PinFrame/tweak.js) · [MIT license](LICENSE)

## Install

PinFrame is a tweak for single-screen iPhones running [jinsb 2.6.0](https://github.com/34306/jinsb/releases/tag/2.6.0). Install jinsb directly and enable **Log → ⚙︎ → Stay without jinsb**. GitHub hosts the package and updates, so you can install it from your phone.

1. Open the [install page](https://silentcloud.github.io/mason-pages/pinframe/) and tap **Copy Source URL**, or copy the address below.
2. In **jinsb → Sources → +**, paste the URL and tap **Add**. Open **Mason Tweaks → PinFrame** and tap **GET**. If you already have Mason Tweaks, skip adding the source.
3. Check that PinFrame is on under **Tweaks**. If the tweak is inactive, tap **Inject** when prompted by jinsb.

```text
https://silentcloud.github.io/mason-pages/jinsb/
```

**Already installed?** To move from the old source, tap **UPDATE** on PinFrame inside **Mason Tweaks**. Keep your existing installation. Future updates appear in the shared source. If Pages is unavailable, add the [shared raw source](https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json) instead.

If you previously set up a screenshot automation, pause it before using direct selection so it won't overwrite your clipboard.

## Try it

With your iPhone unlocked, briefly press **Volume Up** and the **Side button** together. When the screen dims, drag a rectangle around a line of text.

- Drag a corner to resize in two directions, or drag an edge to change just one dimension.
- Drag inside to move the selection. Drag outside to draw a new one.
- Tap **Translate** to open the iOS translation sheet directly. Dismiss it to return to the same selection. To translate just one sentence, tap **OCR** first, select the sentence, then tap **Translate**.

If the iOS preview covers the selection, turn off **Settings → General → Screen Capture → Full-Screen Previews**. For [Back Tap](docs/guide.md#screenshot-controls), assign **Screenshot** to a double or triple tap in iOS.

| Tool | What it does |
| --- | --- |
| **Pin** | Keep up to three crops on screen. Drag to move, pinch to resize, double-tap to fold, or press and hold for more actions. |
| **Copy** | Copy the selected image and exit the editor. |
| **Save** | Open the share sheet. Choose **Save Image** to add the crop to Photos. |
| **OCR** | Read, select, or copy text. Swipe down on the result to keep editing. |
| **Translate** | Translate the selected area or an existing pin. Before drawing a box, use **Translate All** for the whole screen. |
| **QR** | Read a QR code and preview the contents. Links stay closed until you choose what to do with them. |

## Settings and upgrades

Version **0.6.3** waits for iOS to finish handling a Back Tap or button press before reading the screenshot or opening the editor. If the phone locks, the display rotates, or the screenshot request fails, PinFrame drops the interrupted selection. Take a new screenshot once the screen is ready.

Version **0.6.2** stops the display timer when the editor and pins are closed and the clipboard button is off. Dragging a selection updates one timeout. Clipboard and recognition queues start on first use. Image resolution and the three-pin limit stay the same.

Version **0.6.1** switched PinFrame's interface, settings, and messages to English. The text you capture keeps its original language. PinFrame still understands language choices saved by earlier versions. If a language menu has no checkmark after updating, choose the same option once in English.

Find these defaults in **Tweaks → PinFrame**. Previously saved switches keep their values.

- **Select After Screenshot**, **Back Tap Support**, and **Rotate with Screen** are on. Turn off **Back Tap Support** to use only the physical buttons.
- **OCR Languages** defaults to **Simplified Chinese + English**. **Translate To** defaults to **Chinese ↔ English**. The system translation sheet controls which languages are available.
- **Show Clipboard Button** is off. Turn it on to import an image you've already copied. The [Shortcuts actions](docs/guide.md#shortcuts) are optional.

## Privacy and compatibility

**iOS may still save the full screenshot.** Canceling a selection leaves that original in Photos. PinFrame does not monitor the clipboard or upload screenshots. Vision recognizes text and QR codes on the device. When you tap **Translate**, iOS receives the recognized text and may use the internet. See [Translation and privacy](docs/guide.md#translation-and-privacy) for offline settings.

PinFrame runs in SpringBoard and depends on internal iOS interfaces that can change between releases. An error may restart SpringBoard. Version 0.6.3 has passed simulated tests and still needs verification on a physical iPhone running iOS 27. Try a non-sensitive screenshot first.

## Development

Run these commands from `pinframe/` with Node.js 24. No additional packages are required.

```sh
node build.mjs
node ../jinsb/build.mjs
node --test tests/test.mjs ../jinsb/tests/*.mjs
```

Edit the [script](source/tweaks/PinFrame/tweak.js), [package settings](source/tweaks/PinFrame/package.json), or [source metadata](source/source.json). Rebuild and commit both [the compatibility source](repo.json) and [Mason Tweaks](../jinsb/repo.json) with your changes. The [tests](tests/test.mjs) simulate the host and iOS interfaces. See the [device checklist](docs/guide.md#device-checks-and-feedback) before releasing an update.

## License

Copyright © 2027 silentcloud. The [MIT license](LICENSE) covers the `pinframe/` directory only. Keep the copyright and license notice when redistributing PinFrame. The host and other external projects retain their own licenses.
