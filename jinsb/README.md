# Mason Tweaks

Use [Mason Tweaks](https://silentcloud.github.io/mason-pages/jinsb/) for every current and future JinSB package in this repository. One source lists all the tweaks. Each package has its own install button, settings and updates.

```text
https://silentcloud.github.io/mason-pages/jinsb/
```

1. In **JinSB → Sources → +**, paste the URL and tap **Add**.
2. Open **Mason Tweaks**. Tap **GET** for each package you want.
3. For [PinFrame](../pinframe/README.md) and [Sweep](../sweep/README.md), enable **Log → ⚙︎ → Stay without jinsb**. Check **Tweaks** and tap **Inject** if prompted.
4. For [EdgeBack](../edgeback/README.md), enable **Stay without jinsb** and choose **EdgeBack · WeChat** or **EdgeBack · X**. Under **Apps**, select the matching app. If switching from **EdgeBack Beta · X**, disable the beta first and restart X. Install the release with **GET**.
5. For [Spotify Lite](tweaks/SpotifyLite/README.md), enable **Stay without jinsb**, launch Spotify, then select **Apps → Spotify → Inject**. The guide covers optional [audio ad muting](tweaks/SpotifyLite/README.md#audio-ads) and [CarPlay lyrics](tweaks/SpotifyLite/README.md#carplay). Both are off on a fresh installation.

If the entry says **Not usable**, pull down to refresh **Sources**. If GitHub Pages is unreachable, use the [raw source](https://raw.githubusercontent.com/silentcloud/mason-pages/main/jinsb/repo.json) instead. Use one address for the shared source.

## Move existing installations

Add the new source before removing any older one. Open **Mason Tweaks** in JinSB and tap **UPDATE** for each previously installed package. After those updates, you can remove the old source entries from **Sources**. Leave the installed tweaks in place.

JinSB 2.6.0 [tracks the installation source](https://github.com/34306/jinsb/blob/2.6.0/jinsb/Sources.m) and [enables UPDATE for a newer version](https://github.com/34306/jinsb/blob/2.6.0/jinsb/SourcesUI.m). PinFrame 0.6.1 and Sweep 0.1.1 have a one-time **+1** package revision in this catalog. Their package IDs, scripts, preferences and device filters are unchanged. Later releases use their own version numbers.

## Publish a tweak

New packages live under `jinsb/tweaks/<Name>/`. Give each one a stable, unique ID. Use the [JinSB source template](https://github.com/34306/jinsb/tree/2.6.0/source_template) for the manifest and JS API.

| File | Contents |
| --- | --- |
| `package.json` | Package ID, name, version, optional metadata and preferences |
| `tweak.js` | Installed JavaScript |
| `icon.png` | Optional icon, embedded at build time |

Keep the original PinFrame and Sweep projects in their current locations. When changing either, run its own build first. The shared builder reads their inline package files, scans new tweak folders and checks for ID collisions and invalid scripts. The install page reads its package list directly from the generated source.

EdgeBack lives under [edgeback/src](../edgeback/src). The shared build creates a package for each entry in `apps.json`. WeChat uses the default files. A target with `"custom": true` uses its own folder under `src`, such as [X](../edgeback/src/x). Keep target keys stable. Test feeds are separate from the public build.

From the repository root, use Node.js 24 with no extra dependencies.

```sh
node jinsb/build.mjs
node jinsb/build.mjs --check
node --test jinsb/tests/*.mjs edgeback/tests/edgeback.test.js pinframe/tests/test.mjs sweep/tests/test.mjs
```

Include [jinsb/repo.json](repo.json) in the release commit with the source changes. Bump each changed package’s version when releasing it. GitHub Pages publishes that commit. Verify the package and version on the [install page](https://silentcloud.github.io/mason-pages/jinsb/). Existing users can refresh **Sources** to see it at the same URL.
