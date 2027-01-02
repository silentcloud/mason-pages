# Spotify Lite · 0.1.0

An independent [JinSB](https://github.com/34306/jinsb) app tweak for Spotify on iPhone. Hide selected Home and player cards, double-tap the artwork, and optionally display timed lyrics or skip marked podcast segments.

**Preview.** The compatibility target is App Store Spotify 9.2.10 (`com.spotify.client`) with JinSB 2.6.0 in resident mode. The JavaScript tests use simulated UIKit, playback and network objects. Device compatibility, provider availability, CarPlay display and battery use still need verification.

[Install from Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) · [Settings](package.json) · [Script](tweak.js) · [Tests](../../tests/spotify.mjs)

## Get started

1. Enable **Log → ⚙︎ → Stay without jinsb** in JinSB. Tap **Inject** on the Log tab if prompted.
2. Refresh **Sources → Mason Tweaks** or add the source below once.
3. Tap **GET** beside **Spotify Lite**. Open Spotify, return to **JinSB → Apps → Spotify** and tap **Inject**. Reopen Now Playing if it was already visible.
4. Double-tap the left or right half of the full-size cover for the previous or next track. Use the package settings to change this behavior. After Spotify quits, open it and inject the app again.

```text
https://silentcloud.github.io/mason-pages/jinsb/
```

The default settings hide recognized Home promos, the Premium tab, several extra player cards and App Store review prompts. Cover rounding, gesture feedback and share-link cleanup are on. Lyrics, changing system text, podcast skipping, blur and analytics filtering are off. Spotify keeps control of subscriptions, playback permissions, music ads, downloads and audio quality.

## Customize

| Area | Options |
| --- | --- |
| Home | Promotions, podcast and video suggestions, previews, DJ, Premium tab |
| Now Playing | Artist and related cards, events and merch, credits, SongDNA, shuffle, repeat, device, share and queue buttons |
| Other screens | Mini player device button, artist badge and monthly listeners, playlist description and creator |
| Artwork | Rounded corners, black background, or a blurred copy of visible artwork. Blur takes priority over black. |
| Gestures | Previous / next, or seek 5, 10, 15 or 30 seconds. Add a central third for play / pause. The haptic follows an accepted gesture action. |
| Sharing and privacy | Strip tracking parameters from recognized outgoing Spotify links while preserving playback timestamps. Suppress StoreKit rating prompts. Optionally suppress three Firebase Analytics event and user calls where present. |
| Timed text | Select a provider, adjust text size, alignment, accent, translation preference and timing. Positive milliseconds show a line earlier. |

Home filtering looks for component types inside Home sections. It leaves song titles alone. The player keeps its core controls and Spotify's own lyrics card. Reopen a page after changing its settings. A custom layout, missing identifier or busy frame can leave an item visible. Some layouts reserve space for a hidden control.

## Lyrics and connected displays

**Online lyrics** starts at **Off**. Try **NetEase + LRCLIB** for translated lines when available. NetEase is tried first. The script looks for matching title, artist and duration, then displays a timed line with its translation or the next line. Instrumentals, unavailable providers and unmatched recordings can leave the panel empty.

| System lyrics | Effect on Now Playing |
| --- | --- |
| Off | Keep the real track and artist. Use this with **Lyrics on cover** for Spotify-only lyrics. |
| Artist line | Keep the title and put the current line in the artist field. |
| Both lines | Use the title and artist fields for the current and secondary lines. |

The last two modes may affect accessory displays, scrobblers and CarPlay. No special car interface is installed. Disable other tweaks that write Now Playing text first. Spotify or iOS can overwrite these fields. Pausing or disabling the feature restores the original fields only if they still belong to this tweak. If timing is off after injection, pause and resume once.

**Network and privacy.** NetEase receives the title and artist for a search and then a matching public song ID for timed text. LRCLIB receives title, artist, album and duration. Providers see your IP address. No Spotify credentials, cookies or audio are sent by the tweak. There is no music download, translation upload, account login or persistent lyrics database. The in-memory cache holds up to 12 results and is cleared on provider changes, memory warnings and disable. These third-party endpoints can change or be unavailable by region.

## Podcasts

**Skip podcast sponsors** enables community data from [SponsorBlock](https://sponsor.ajay.app). Additional switches cover self-promotion and interaction reminders, intros and recaps, and outros. A lookup sends the first five hex characters of the episode ID's SHA-256 digest, the Spotify service name and chosen categories. This reduces disclosure but does not guarantee anonymity. No account, votes or segment submissions are involved.

Only recognized Spotify episodes with a matching response and usable player controls qualify. The plugin checks the episode and playhead again before acting. Rewinding into a marked segment lets it play. Skip decisions can be inaccurate if the community markers or the episode cut differ. Turn the feature off to stop pending skips.

## Performance and troubleshooting

- Only the Spotify process is targeted. The script has no recurring polling loop. It listens for app and playback changes, then arms one-shot timers for the next lyric or podcast boundary. With both online features off there are no playback timers or provider requests.
- Cover blur reuses an image already displayed by Spotify. It never follows scrolling frame by frame. Low Power Mode normally pauses blur, online lyrics and podcast skipping. Serious thermal pressure pauses them regardless of the power preference. Reopen the player or resume playback if an effect is slow to return.
- If scrolling feels slower, first switch off the Home and player card filters and reopen Spotify. Those filters run when Spotify measures cells. They have a short time budget and may leave cards visible during a burst.
- For diagnosis enable **Log feature status** briefly. The script logs fixed feature messages, without track names, links, episode IDs or response bodies. To revert, turn off Spotify Lite. Restart Spotify without injecting it for a clean session.
- Test cover controls, playback when locked, manual seeking, repeated switches, Low Power Mode and independent audio controls on the device. A desktop simulation cannot confirm any particular build's native behavior.

## Development

From the repository root, run the following with Node.js 24.

```sh
node jinsb/build.mjs
node jinsb/build.mjs --check
node --test jinsb/tests/*.mjs edgeback/tests/edgeback.test.js pinframe/tests/test.mjs sweep/tests/test.mjs
```

The implementation uses the [JinSB script API](https://github.com/34306/jinsb/tree/2.6.0/source_template). References for Spotify's UI names and behavior include [EeveeSpotifyReincarnated 7.6.0](https://github.com/SideloadLabs/EeveeSpotifyReincarnated/tree/7.6.0), [Spotipi](https://github.com/SK-sep/sk-jinsbrepo), [ByteValley](https://github.com/ByteValley/jinsb-repo) and [LockLyrics](https://github.com/Cla33ic/jinsb-tweaks). Timed text comes from [NetEase Cloud Music](https://music.163.com/) or [LRCLIB](https://lrclib.net/docs). No native tweak binaries, third-party scripts, bundled lyrics or audio are included. This project is independent of Spotify and the providers.
