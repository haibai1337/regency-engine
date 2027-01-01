# Regency Engine 0.9-b3.4 — Beta 3 Patch 4

All **17 realm spells** in Birthright 1.5 now come to life on the **Relief map**. Watch Warding trace a province border, Raze tear down a castle wall and Alchemy turn molten metal into gold.

**Back up your saves before updating.** Copy `%LOCALAPPDATA%\RegencyEngine\saves`, including `.previous` files. For campaigns from Patch 2 or earlier, start fresh to track sightings from turn one. Keep your existing Beta 3 disc import.

## How to get Patch 4 on Windows 10 and 11 x64

- **Playing Patch 1, 2 or 3?** At the main menu choose **Settings → Updates → Preview → Check for updates**, then **Update and restart**. If the download is ready, choose **Install and restart**. Automatic downloads are off by default.
- **New installation or Beta 2 and earlier** · [Full Windows x64 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4.zip.sha256). Extract into a fresh writable folder and run `RegencyEngine.exe`. Includes all four patches, the Windows runtime and HD artwork.
- **Original or fixed Beta 3, or installing manually over Patch 1, 2 or 3** · [Cumulative Patch 4 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4-patch.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4-patch.zip.sha256). Close the game and copy everything **inside** `RegencyEngine-0.9-b3.4-patch` beside `RegencyEngine.exe`. Merge folders and replace matching files. Keep `enhancements\HD.pack`.

Choose one method. The `.rgu` file is for the in-game updater. A new installation requires your own BIRTHV10 disc image. For data imported in Beta 2 or earlier, choose **Repair game files** and reimport. See [installation and recovery](https://github.com/haibai1337/regency-engine/blob/0.9-b3.4/INSTALLATION.md).

## Realm spell effects

Choose **Relief** in a Birthright 1.5 campaign and cast a realm spell. Bless Army follows the troops as they march. Stronghold builds at the selected site. Transport shows the departure and arrival. Move the map yourself to take back control of the camera.

Honest Dealing balances a pair of scales above the province. A seal stays behind until the effect expires or a Dispel breaks it. Loading a save restores active enchantments without replaying the cast. Switching to Original hides the new effects. Spell costs and outcomes are unchanged.

## More changes since Patch 3

- **Adventure News.** After the opening Council, read the Wizard’s original reports for discovered sites. Open Adventure News from the Council or follow the link in the Wizard’s briefing. The newest story opens first. Adventures must be enabled.
- **Regency bidding.** On 13 Court actions, you can respond to opposition by raising your bid or choosing **Roll Anyway**. A higher bid gives other domains another chance to respond. You can save and resume a pending exchange.
- **Engaged armies.** When two eligible armies of your domain meet in a contested province, you can merge them before battle or keep them separate. An isolated officer can join a friendly force.
- **Options.** Campaign setup, rules, events, map, audio and system settings now share one panel. From the main menu, open **Settings → System** to manage updates or clear the Relief map cache.

This cumulative update includes fog of war, spy reports, terrain caching, Kiergard, the opening Council fixes for Kiergard and Mieres, blood abilities, Adventure spells and music, and the previous battle improvements. See the [full changelog](https://github.com/haibai1337/regency-engine/blob/0.9-b3.4/CHANGELOG.md).

**Versions.** Settings → System shows **Regency Engine 0.9-b3.4** and **HD 0.9-b3.1**. The HD version tracks the artwork and presentation files together. The HD files are unchanged since Patch 1. The first visit to an area can take longer while the map draws terrain locally. Both original and fixed Beta 3 packs work with the included supplements.

The Windows executable is unsigned. Clean Windows 10 and 11 qualification is pending. Large battles and late turns can be slow. When [reporting a problem](https://github.com/haibai1337/regency-engine/issues), include both version numbers, your settings and steps to reproduce it. Keep game files and personal information private.

## Source code

- [RegencyEngine-0.9-b3.4-source.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4-source.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4-source.zip.sha256). Corresponding engine, launcher and updater source under GPL-2.0-or-later.
- [FFmpeg-source-Electron-45.8.2-win32-x64.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip.sha256) (LGPL 2.1 or later, unchanged DLL and sources)

The engine license excludes game data, trademarks and HD artwork. See BUILDING.md and THIRD_PARTY_NOTICES.md in the source ZIP. This free, unofficial project has no affiliation with the original rights holders.
