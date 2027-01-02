# EdgeBack Beta

[Telegram 0.3.2](telegram/repo.json) and [X 0.3.3](x/repo.json) have separate test feeds. They are independent of Mason Tweaks. Refresh the existing test feeds and update in place. Keep earlier EdgeBack packages for the same app disabled.

## Try a swipe

Open a regular Telegram chat or an X post detail. Close the keyboard. Drag left horizontally from the rightmost 28 points around mid-height. The page moves right when the previous view is loaded, detached and suitable for preview. Otherwise an arrow shows progress. Release past the threshold (64 points by default) to request back. Slide back to cancel.

## How back works

- X can return one level when its native edge gesture is disabled. It tries a verified Back button first. If a custom header, unusual size or disabled wrapper prevents using the button, X 0.3.3 can still return through the current navigation stack. Direct stack fallback is on by default for X. Explicit Close, Cancel and editing actions still block this fallback.
- Telegram looks for Back, then the app's own registered [Escape command](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/Display/Source/KeyShortcutsController.swift). In a normal chat, [Telegram decides how to handle Escape](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/ChatListUI/Sources/ChatListEscapeAction.swift). It can present a confirmation or decline. EdgeBack never retries with a second action.
- **Direct stack fallback** is off by default for Telegram. If you see `no-esc`, you can enable it to test a normal chat without pending edits or recordings. Direct navigation can skip app-specific confirmations. Keep this option off in either app when working with unsaved content.
- The new Escape and stack paths require a previous page. The current page, previous page, stack depth and selected action are checked again before returning. Embedded web pages use their own history.

## Read the indicator

With diagnostics and the fallback arrow enabled, hold the swipe to read the short code. Only the app tag and code are needed for a bug report. The initial log may say “waiting for foreground window” during background startup. A visible arrow confirms the gesture subsequently began.

| Indicator | Meaning |
| --- | --- |
| 32/64 pt or diagonal | Drag farther or more horizontally. |
| Blue with button, nav, stack, esc or web | Release to request the indicated action. |
| no-esc | Telegram has no matching Back button or usable Escape shortcut, and direct fallback is off. |
| native-off | X's native gesture and direct fallback are both off. |
| root or no-nav | No previous UIKit page or verified custom Back action was found. |
| carousel, input or web | A nested control or embedded browser has priority. |
| sheet, modal-lock, editing or transition | A presentation, edit or transition blocks the swipe. |
| bar-action (X) | A non-navigation action such as Close or Cancel was detected. |
| bar-locked (Telegram), multi-back or page-mismatch | A header or page safety check failed. |

The header probe checks button semantics and a limited set of English and Chinese labels. It never taps by position. Labels and page contents are never logged.

## Development

Run `node build.mjs`, `node build.mjs --check` and `node --test tests/beta.test.js` here. Tests model UIKit in JavaScript. App versions, languages and gesture competition require device testing.

This X-only release pins Telegram's [last published build](https://github.com/silentcloud/mason-pages/tree/c323a21081149a4182bca235260913b12c255e95/edgeback-beta). The builder checks the pinned feed byte for byte and the tests run its actual script. Remove the Telegram pin and update its version assertion when releasing Telegram from the shared source again.
