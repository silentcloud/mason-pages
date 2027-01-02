# PinFrame user guide

[Installation](../README.md#install) · [Screenshot controls](#screenshot-controls) · [Translation and privacy](#translation-and-privacy) · [Shortcuts](#shortcuts) · [Troubleshooting](#troubleshooting) · [Log codes](#log-codes)

## Screenshot controls

Open **jinsb → Tweaks → PinFrame** to change these settings.

| Goal | Setup |
| --- | --- |
| Select after a button screenshot | Turn on **Select After Screenshot**. Unlock your iPhone and briefly press **Volume Up** and the **Side button** together. |
| Use Back Tap | Turn on **Select After Screenshot** and **Back Tap Support**. In **Settings → Accessibility → Touch → Back Tap**, set **Double Tap** or **Triple Tap** to **Screenshot**. |
| Use only the physical buttons | Turn off **Back Tap Support**. |
| Import an existing image | Turn on **Show Clipboard Button**. Copy an image and tap **Pin** at the edge of the screen. Drag to select or tap **Select All**, then tap **Pin** in the toolbar. |
| Hide the overlay temporarily | Turn on **Temporarily Hide Pins**. This also pauses direct screenshot selection. Turn it off to bring pins back. |
| Return to standard iOS screenshots | Turn off **Select After Screenshot** and pause any screenshot automation you created. |

Back Tap uses the iOS screenshot action. PinFrame responds to that action, so other ways of taking a system screenshot may also open the editor. Direct selection requires no shortcut and leaves your clipboard alone until you tap **Copy** or **Copy Text**.

## Adjust a selection

Drag in any direction to draw a box. Lift your finger, then drag a corner or edge to refine it. The magnifier shows the edge and the selection size in pixels. Drag inside to move the box or outside to start over.

- **Get the toolbar out of the way.** Tap inside the box to hide or show the toolbar. Near the bottom of the screen, the toolbar moves above the box. Tap outside the box to exit.
- **Use the entire screenshot.** Before drawing, tap **OCR All**, **Translate All**, or **Scan QR**. Tap **Stop** or adjust the box to cancel a pending scan.
- **Return to the selection.** Drag down from the top of an OCR or QR result, tap outside the result, or tap **Adjust**. Use **Run OCR** or **Scan QR** in the result header to switch modes.

Direct selection closes after about 25 seconds if you haven't drawn a box. Once you've selected an area, the editor closes after about two minutes of inactivity. Taking another screenshot while selecting closes the current selection and lets iOS handle the new screenshot.

## Work with pins

Finish adjusting your crop before you tap **Pin**. Pinching a pin changes its display size. Drag it to move it or press and hold to open the menu. Tap a screenshot pin to show its tools. Double-tap to fold it into a numbered button, then tap the number to restore it.

You can keep up to three pins. Close a pin before adding a fourth. To remove all pins, toggle **Clear All Pins** once. Your photos and clipboard stay intact.

With **Rotate with Screen** on, PinFrame tries to keep existing pins and folded buttons in view as you rotate the phone. Rotation closes an unfinished selection and cancels its scans. If the crop is sideways or misaligned, turn the setting off and try again in portrait.

## Translation and privacy

Tap **Translate** on a selection or pin to open the iOS translation sheet directly. Close it to return to the same selection or pin. From the long-press menu, choose **Translate Text**.

To translate a sentence, tap **OCR**, select the sentence, then tap **Translate**. With no text selected, PinFrame translates the entire OCR result. **Copy Text** copies the original. Use the system sheet to copy the translation.

| Setting | Options |
| --- | --- |
| **OCR Languages** | Simplified Chinese + English, Traditional Chinese + English, or English alone. |
| **Translate To** | **Chinese ↔ English** suggests English for Chinese text and Simplified Chinese for other text. Choose a fixed target for Simplified Chinese, Traditional Chinese, English, Japanese, or Korean. **System Default** leaves the choice to iOS. |

Upgrading from a Chinese interface preserves the behavior of saved language choices. If jinsb shows no checkmark in a menu, select the corresponding English entry once to update the saved label.

**Offline translation.** With Apple Translate on iOS 27, open **Settings → Apps → Translate → Languages** and download both languages. In Translate settings, set **On-Device Translation** to **Always**. Availability depends on the device and languages. See [Apple's Translate settings](https://support.apple.com/en-us/guide/iphone/iphddb6e7264/27/ios/27).

**Your data.** Vision reads text and QR codes on the device. PinFrame passes recognized text to iOS only when you request translation. The translation service may use the internet. PinFrame does not send an image to the translation service, open QR links, or write recognized text to its logs. Saving a crop uses the iOS share sheet without browsing your photo library.

**Check before sharing.** iOS may save the original screenshot separately. An existing pin may appear in that screenshot if the screen hasn't refreshed in time. Locking the phone or disabling the tweak attempts to clear pins, but leaves Photos and the clipboard untouched. Close sensitive pins yourself when you're done.

## Shortcuts

Skip this section for standard button screenshots and Back Tap. Shortcuts are useful for importing images, using the Action button, or working around a device that can't open the editor directly.

In Shortcuts, search for **jinsb → Change Tweak Setting**. Choose **Toggle** for each of the first three actions. Either switch direction runs the action once. Loading saved settings does not trigger an action.

| Setting | Action |
| --- | --- |
| **Import Screenshot** | Import a newly copied screenshot. Repeated clipboard revisions and the tweak's own copies are skipped. Matching screen proportions open full-size selection. Other images open the manual editor. This action is ignored while direct selection is available. |
| **Select Clipboard Image** | Open the manual editor for a clipboard image, even if you used it before. |
| **Clear All Pins** | Remove all floating pins. |
| **Temporarily Hide Pins** | Choose **Turn On** to hide pins or **Turn Off** to restore them. |

### Import after a screenshot is saved

If Shortcuts offers the **Screenshot** automation trigger, turn off **Select After Screenshot** in PinFrame before setting this up.

1. In **Shortcuts → Automation**, create a **Screenshot** automation. Choose **Photos** as the only save destination.
2. Add **Copy to Clipboard**. For the input, select the **Image** from the trigger. Enable **Local Only** if available. The trigger already supplies the screenshot.
3. Add **Change Tweak Setting → Toggle → PinFrame → Import Screenshot**. Save the automation and try a non-sensitive screenshot. Respond to any iOS paste prompt.

This workflow replaces your clipboard contents. If your trigger runs only when a screenshot is saved to the clipboard, skip step 2. Disable the automation before switching back to direct selection.

### Use the Action button

Create a shortcut with **Take Screenshot → Copy to Clipboard → Change Tweak Setting → Toggle → Select Clipboard Image**, then assign it to the Action button.

To keep previous pins out of the image, add **Turn On → Temporarily Hide Pins** before taking the screenshot and wait about a second. After the screenshot, use **Turn Off** to restore pins. Choose the image from **Take Screenshot** explicitly as the input to **Copy to Clipboard**.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| Sources says `Not usable: not a jinsb source` | Swipe left to remove the failed entry. Use **Copy Source URL** on the [Mason Tweaks page](https://silentcloud.github.io/mason-pages/jinsb/) or add the [shared raw source](https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json). Choose just one address. |
| The previous version is still running | Refresh the original source, tap **UPDATE**, then search **Log** for `PinFrame` and check the loaded version. Follow any restart instructions in jinsb and re-enable the tweak. |
| Only the iOS screenshot appears | Unlock the phone. Check **Stay without jinsb**, **Select After Screenshot**, and the three-pin limit. Turn off **Temporarily Hide Pins** and **Settings → General → Screen Capture → Full-Screen Previews**. Try again on the Home Screen. |
| Buttons work but Back Tap doesn't | Check that iOS has **Screenshot** assigned to Back Tap and that **Back Tap Support** is on. Look for B codes in the log. |
| The screen goes black and returns to the Lock Screen after Back Tap | Turn off **Tweaks → PinFrame → Back Tap Support** and use the buttons. Avoid repeated attempts. Note the time and check **Settings → Privacy & Security → Analytics & Improvements → Analytics Data** for a matching SpringBoard or JetsamEvent report. Redact personal details before sharing. |
| A selection disappears after locking or rotating the phone | PinFrame discards interrupted screenshots. Once the screen is stable and unlocked, take a new screenshot. |
| No button at the screen edge | **Show Clipboard Button** is off by default. Turn it on for manual imports. |
| Translation won't open or uses the wrong language | Try one clear line of text. Check **Translate To** and the available system languages. You can also tap **OCR**, select the text, then use the system menu to translate or copy it. |
| A QR code isn't recognized | Include the whole code and the white border. Keep other codes outside the box. |
| Crop failed or preview only | Try a smaller area on a still portrait screenshot. If cropping fails, PinFrame won't substitute the full image for copying, saving, or recognition. The previous clipboard item may still be there. |
| The crop isn't in Photos | Tap **Save**, then **Save Image**. Closing the share sheet alone doesn't confirm a save. If the option is missing, copy the selection first. |

Static images can be up to 12,000 pixels on either side and 16 megapixels in total. A selection can contain up to 6 megapixels. All pins together share a 12.5-megapixel budget. For large images, reduce the selection or close an older pin.

## Log codes

Search for `PinFrame` in **jinsb → Log**. Some messages appear only once per session. P codes refer to the physical buttons. B codes refer to system screenshots, including Back Tap.

| Code | Meaning |
| --- | --- |
| P0 / B0 | This screenshot route is unavailable. Try the other route or import an image manually. |
| P1 / B1 | The route is ready. Take a screenshot and look for P3 or B3. |
| P2 / B2 | No matching main screen image arrived within about a second. Disconnect external displays and retry in portrait. |
| P3 / B3 | The selection tool opened. Check Full-Screen Previews if you can't see it. |
| R1 / R2 | The crop succeeded. R1 uses UIKit. R2 uses the Core Image fallback with JPEG encoding. |
| R0 | The selection was empty, out of bounds, or interrupted. Draw it again. |
| U0–U3 / C0–C6 | A crop path failed. Include the full pair of codes, such as `U2/C5`, in feedback. |
| S0 | The share sheet didn't open. Try copying the crop. |
| T0 / T2 | Translation was unavailable or the sheet didn't open. The selection remains available for OCR. |
| T3 | The text range was invalid. Select the text again. |

## Device checks and feedback

1. Capture a line of English and adjust a corner after lifting your finger. Tap **Translate**. Verify that the translation sheet opens directly, then dismiss it and copy the same crop. Check the image boundaries.
2. Take a screenshot with Back Tap. Verify that only one editor appears. Try **Translate All** and translate an existing pin.
3. Test **Save → Save Image**, translating selected OCR text, and previewing a QR code. Rotate or lock the phone and check that an old result doesn't reappear.
4. When reporting an issue, include the device model, iOS version, jinsb version, PinFrame version, trigger, and relevant log codes. Redact personal details. An original screenshot is rarely necessary.

## References

[jinsb 2.6.0](https://github.com/34306/jinsb/tree/2.6.0) · [Resident engine](https://github.com/34306/jinsb/blob/2.6.0/jinsb/resident.js) · [Shortcuts integration](https://github.com/34306/jinsb/blob/2.6.0/jinsb/Shortcuts.swift) · [Apple Vision](https://developer.apple.com/documentation/vision/recognizing-text-in-images) · [Shortcuts in iOS 27](https://support.apple.com/en-us/149045)
