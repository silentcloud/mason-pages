# Mason Tweaks

Use [Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) for every current and future JinSB package in this repository. This directory hosts the installation page and the [package catalog](repo.json). Each package has its own install button, settings and updates.

```text
https://silentcloud.github.io/mason-pages/jinsb/
```

1. In **JinSB → Sources → +**, paste the URL and tap **Add**.
2. Open **Mason Tweaks**. Tap **GET** for each package you want.
3. For [PinFrame](../pinframe/README.md) and [Sweep](../sweep/README.md), enable **Log → ⚙︎ → Stay without jinsb**. Check **Tweaks** and tap **Inject** if prompted.
4. For [EdgeBack](../edgeback/README.md), enable **Stay without jinsb** and choose **EdgeBack · WeChat** or **EdgeBack · X**. Under **Apps**, select the matching app. If switching from **EdgeBack Beta · X**, disable the beta first and restart X. Install the release with **GET**.
5. For [Spotify Lite](tweaks/SpotifyLite/README.md), enable **Stay without jinsb**, launch Spotify, then select **Apps → Spotify → Inject**. The guide covers optional [audio ad muting](tweaks/SpotifyLite/README.md#audio-ads) and [CarPlay lyrics](tweaks/SpotifyLite/README.md#carplay). Both are off on a fresh installation.

If the entry says **Not usable**, pull down to refresh **Sources**. If GitHub Pages is unreachable, use the [raw source](https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json) instead. Use one address for the shared source.

The [source code and tests](https://github.com/silentcloud/jinsb-tweaks) are maintained separately. Existing Mason Tweaks users can keep their current address and refresh **Sources**.

## Move existing installations

Add the new source before removing any older one. Open **Mason Tweaks** in JinSB and tap **UPDATE** for each previously installed package. After those updates, you can remove the old source entries from **Sources**. Leave the installed tweaks in place.

JinSB 2.6.0 [tracks the installation source](https://github.com/34306/jinsb/blob/2.6.0/jinsb/Sources.m) and [enables UPDATE for a newer version](https://github.com/34306/jinsb/blob/2.6.0/jinsb/SourcesUI.m). PinFrame 0.6.1 and Sweep 0.1.1 have a one-time **+1** package revision in this catalog. Their package IDs, scripts, preferences and device filters are unchanged. Later releases use their own version numbers.

## Publish a tweak

Develop and test in [jinsb-tweaks](https://github.com/silentcloud/jinsb-tweaks). Follow the [release instructions](https://github.com/silentcloud/jinsb-tweaks#release) to update the feeds and installation pages in this repository.
