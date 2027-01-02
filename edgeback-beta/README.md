# EdgeBack Beta 0.3.0

Separate JinSB test feeds for [Telegram](telegram/repo.json) and [X](x/repo.json). Neither is part of Mason Tweaks. Disable the earlier EdgeBack package for that app before testing. Enable Stay without jinsb and inject the selected app from Apps. Reinject after quitting the app.

Open a normal Telegram chat or an X post detail. With the keyboard closed, start in the rightmost 28 points around mid-height and drag left. The page moves right if the previous view is already loaded and detached. Otherwise an arrow shows progress. Release past 64 points to request back, or drag back to cancel. A gray arrow that never turns blue means the threshold or route check failed. The app can still decline.

Telegram looks for a single visible [back control](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/TelegramUI/Components/NavigationBarComponent/Sources/NavigationBarBackButtonView.swift) on the top page and invokes its accessibility action. Builds with different view hierarchies may show no-tg-back. X requires a standard, idle navigation stack. Full-screen pagers are allowed, smaller carousels are protected. Embedded web views use only their own history.

Diagnostics log stages and short reason codes, without message text or URLs. Look for EB TG or EB X, followed by bound, touch, route or blocked, then began. Disable diagnostics to ignore unsupported routes entirely.

Run `node build.mjs`, `node build.mjs --check` and `node --test tests/beta.test.js` here. These tests model UIKit in JavaScript. Real app versions and gesture competition require device testing.
