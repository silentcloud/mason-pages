# Spotify Lite · 0.2.0

An independent [JinSB](https://github.com/34306/jinsb) app tweak for Spotify on iPhone. Hide selected cards, double-tap the artwork, mute recognized ad breaks, show timed lyrics on a connected display or skip marked podcast segments.

**Preview.** The compatibility target is App Store Spotify 9.2.10 (`com.spotify.client`) with JinSB 2.6.0 in resident mode. The tests use simulated UIKit, playback, audio sessions, car connections and network responses. Ad recognition, real-world timing, provider availability, CarPlay display and battery use need device testing.

[Install from Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) · [Settings](https://github.com/silentcloud/jinsb-tweaks/blob/main/jinsb/tweaks/SpotifyLite/package.json) · [Script](https://github.com/silentcloud/jinsb-tweaks/blob/main/jinsb/tweaks/SpotifyLite/tweak.js) · [Tests](https://github.com/silentcloud/jinsb-tweaks/blob/main/jinsb/tests/spotify.mjs)

## Get started

1. Enable **Log → ⚙︎ → Stay without jinsb** in JinSB. Tap **Inject** on the Log tab if prompted.
2. Refresh **Sources → Mason Tweaks** or add the source below once.
3. Tap **GET** or **UPDATE** beside **Spotify Lite**. When upgrading, quit Spotify first to unload the previous version. Open Spotify, return to **JinSB → Apps → Spotify** and tap **Inject**. Reopen Now Playing if it was already visible.
4. Double-tap the left or right half of the full-size cover for the previous or next track. Use the package settings to change this behavior. After Spotify quits, open it and inject the app again.

```text
https://silentcloud.github.io/mason-pages/jinsb/
```

The default settings hide recognized Home promos, the Premium tab, several extra player cards and App Store review prompts. Cover rounding, gesture feedback and share-link cleanup are on. Ad muting, online lyrics, system text changes, podcast skipping, blur and analytics filtering are off. Spotify keeps control of subscriptions, playback permissions, ad delivery, downloads and audio quality.

## Audio ads

Set **Mute audio ads** to **Foreground** for a first test with Spotify open. Choose **While playing** to include background and locked playback. **Off** leaves the audio session alone. A muted ad still takes its normal time. This feature uses the local [AVAudioSession output mute](https://developer.apple.com/documentation/avfaudio/avaudiosession/setoutputmuted(_:)) and leaves the device volume alone. Playback on a separate Spotify Connect device is outside its scope.

- The script looks for a Spotify ad URI or an explicit player or Now Playing ad flag. A recognized music, episode, local file or chapter URI takes priority over conflicting markers in that update.
- **Recognize short localized ad labels** also accepts a small set of exact labels including “Advertisement” and its Chinese equivalent on items up to 65 seconds long. A title match requires an empty or Spotify artist field. Enter another exact localized label in **Extra exact ad label**. If a short track is misidentified, turn off label matching.
- The script checks for a readable, initially unmuted session. If the audio API is missing or rejects the write, playback continues. Changing tracks, pausing, receiving an interruption, switching audio routes or disabling the tweak requests restoration. Manual unmute takes precedence. A missed transition can leave a short gap before the next check. Continuous muting has a 65-second safety limit while the script is running.
- Spotify can omit ad metadata or publish it outside JinSB's main-thread callbacks. Some ads may stay audible. If playback stays muted after a break, turn off the feature and restart Spotify to reset its session. Avoid combining multiple audio muting tweaks.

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

Changing these fields can affect accessory displays and scrobblers. Disable other tweaks that write Now Playing text first. Spotify or iOS can overwrite the fields. Pausing or disabling the feature restores the original fields only if they still belong to this tweak. If timing is off after injection, pause and resume once.

### CarPlay

Configure and test while parked. For **car-only lyrics**, choose **NetEase + LRCLIB**, turn off **Lyrics on cover**, set **System lyrics → Off** and **CarPlay lyrics → Artist line**. The script waits for a car connection before looking up lyrics. Disconnecting cancels pending lyrics and restores the song's metadata. If you also want lyrics on the phone, turn on **Lyrics on cover** or set a **System lyrics** mode.

| CarPlay lyrics | While connected |
| --- | --- |
| Follow system | Keep the standard System lyrics setting and timing. No additional car detection runs. |
| Off | Use the original Now Playing text in the car, even when system lyrics are on elsewhere. |
| Artist line | Keep the song title and use the artist field for the current line. |
| Title line | Use the title for the current line and keep the original artist. Try this if the display hides the artist. |
| Both lines | Show the current line with the translation or next line. |

Detection uses a car audio route or an active or transitioning CarPlay scene. An optional **Car Bluetooth name** matches an exact stereo Bluetooth output name, ignoring case. Leave it blank to ignore ordinary Bluetooth audio. The name stays on the phone. If lines appear late, try **Extra car lead** at +500 ms. It adds to **Lyrics lead** and uses one shared clock for the car and any visible cover.

The [CarPlay Now Playing template](https://developer.apple.com/documentation/carplay/cpnowplayingtemplate) uses system media information. This tweak changes the shared title and artist fields while connected. The phone's Lock Screen and Control Center can show those changes too. There is no separate scrolling CarPlay page. Some head units cache or truncate the text. This setting requires a working playback connection and cannot add CarPlay access to an app.

**Network and privacy.** NetEase receives the title and artist for a search and then a matching public song ID for timed text. LRCLIB receives title, artist, album and duration. Providers see your IP address. No Spotify credentials, cookies or audio are sent by the tweak. There is no music download, translation upload, account login or persistent lyrics database. The in-memory cache holds up to 12 results and is cleared on provider changes, memory warnings and disable. These third-party endpoints can change or be unavailable by region.

## Podcasts

**Skip podcast sponsors** enables community data from [SponsorBlock](https://sponsor.ajay.app). Additional switches cover self-promotion and interaction reminders, intros and recaps, and outros. A lookup sends the first five hex characters of the episode ID's SHA-256 digest, the Spotify service name and chosen categories. This reduces disclosure but does not guarantee anonymity. No account, votes or segment submissions are involved.

Only recognized Spotify episodes with a matching response and usable player controls qualify. The plugin checks the episode and playhead again before acting. Rewinding into a marked segment lets it play. Skip decisions can be inaccurate if the community markers or the episode cut differ. Turn the feature off to stop pending skips.

## Performance and troubleshooting

- Only the Spotify process is targeted. Default settings start no playback timers or provider requests. Lyrics and podcast skipping use one-shot timers at the next line or segment boundary. Car detection uses route and scene events with checks during playback updates. During an owned mute a short-lived timer checks for missed playback changes at most 1.5 seconds apart while the process can run. The script retries a failed restore twice. There is no idle audio poll.
- Cover blur reuses an image already displayed by Spotify. It never follows scrolling frame by frame. Low Power Mode normally pauses blur, online lyrics and podcast skipping. Serious thermal pressure pauses them regardless of the power preference. Reopen the player or resume playback if an effect is slow to return.
- If scrolling feels slower, first switch off the Home and player card filters and reopen Spotify. Those filters run when Spotify measures cells. They have a short time budget and may leave cards visible during a burst.
- For diagnosis enable **Log feature status** briefly. The script logs fixed feature messages, without track names, links, episode IDs or response bodies. To revert, turn off Spotify Lite. Restart Spotify without injecting it for a clean session.
- Test cover controls, playback when locked, manual seeking, repeated switches, Low Power Mode and independent audio controls on the device. A desktop simulation cannot confirm any particular build's native behavior.

## Development

Find the [source, tests and build instructions](https://github.com/silentcloud/jinsb-tweaks/tree/main/jinsb/tweaks/SpotifyLite) in [jinsb-tweaks](https://github.com/silentcloud/jinsb-tweaks).

The implementation uses the [JinSB script API](https://github.com/34306/jinsb/tree/2.6.0/source_template). References for Spotify's UI names and behavior include [EeveeSpotifyReincarnated 7.6.0](https://github.com/SideloadLabs/EeveeSpotifyReincarnated/tree/7.6.0), [NoAds for Spotify](https://github.com/yedhu-afk/noads-for-reddit/tree/main/source/tweaks/NoAdsForSpotify), [Spotipi](https://github.com/SK-sep/sk-jinsbrepo), [ByteValley](https://github.com/ByteValley/jinsb-repo) and [LockLyrics](https://github.com/Cla33ic/jinsb-tweaks). Timed text comes from [NetEase Cloud Music](https://music.163.com/) or [LRCLIB](https://lrclib.net/docs). No native tweak binaries, third-party scripts, bundled lyrics or audio are included. This project is independent of Spotify and the providers.
