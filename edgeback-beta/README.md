# EdgeBack Beta 0.3.1

The [Telegram](telegram/repo.json) and [X](x/repo.json) test feeds are separate from Mason Tweaks. Refresh your existing test feeds and update the packages in place. Keep earlier versions for the same app disabled.

## Try a swipe

Open a regular Telegram chat or an X post detail. Close the keyboard. Start in the rightmost 28 points around mid-height and drag left horizontally. The page moves right if the previous view is already loaded and detached. Otherwise an arrow shows progress. Release past the threshold (64 points by default) to request back. Slide back to cancel.

## Read the indicator

With diagnostics and the fallback arrow enabled, hold the swipe to read the short code. Only the app tag and code are needed for a bug report. The initial log may say “waiting for foreground window” when the app starts in the background. A visible arrow confirms the gesture subsequently began.

| Indicator | Meaning |
| --- | --- |
| 32/64 pt or diagonal | Drag farther or more horizontally. |
| Blue with button, nav or web | An action is available. Release to request it. The app can still decline. |
| no-tg-back, native-off or no-back | No matching Back button was available for this page. |
| root or no-nav | No previous UIKit page or verified custom Back action was found. |
| carousel, input or web | A nested control or embedded browser has priority. |
| sheet, modal-lock, editing or transition | A presentation, edit or transition blocks the swipe. |
| multi-back or page-mismatch | The action or current page could not be identified unambiguously. |

Telegram uses a visible Back action, including its [custom accessibility button](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/TelegramUI/Components/NavigationBarComponent/Sources/NavigationBarBackButtonView.swift). X prefers a standard navigation stack and can use a visible Back action if its native pan is disabled. The fallback checks button semantics and a limited set of English and Chinese Back labels in the top-left header. It never taps by position. Close and Cancel do not qualify. The action is checked again on release. Labels and page contents are never logged.

## Development

Run `node build.mjs`, `node build.mjs --check` and `node --test tests/beta.test.js` here. These tests model UIKit in JavaScript. Real app builds, languages and gesture competition require device testing.
