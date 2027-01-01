# Regency Engine 0.9-b3.3 — Beta 3 Patch 3

**Back up your saves before updating.** Copy `%LOCALAPPDATA%\RegencyEngine\saves`, including `.previous` files. Start a new Birthright 1.5 campaign for fog of war from the opening turn. Keep your existing Beta 3 disc import.

## How to get Patch 3 on Windows 10 and 11 x64

- **Playing Patch 1 or Patch 2?** At the main menu choose **Settings → Updates → Preview → Check for updates**, then **Update and restart**. If the download is ready, choose **Install and restart**. Automatic downloads are off by default.
- **New installation or Beta 2 and earlier** · [Full Windows x64 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.3/RegencyEngine-0.9-b3.3.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.3/RegencyEngine-0.9-b3.3.zip.sha256). Extract into a fresh writable folder and run `RegencyEngine.exe`. Includes all three patches, the Windows runtime and HD artwork.
- **Original or fixed Beta 3, or installing manually over Patch 1 or Patch 2** · [Cumulative Patch 3 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.3/RegencyEngine-0.9-b3.3-patch.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.3/RegencyEngine-0.9-b3.3-patch.zip.sha256). Close the game and copy everything **inside** `RegencyEngine-0.9-b3.3-patch` beside `RegencyEngine.exe`. Merge folders and replace matching files. Keep `enhancements\HD.pack`.

Choose one method. The `.rgu` file is for the in-game updater. A new installation requires your own BIRTHV10 disc image. For data imported in Beta 2 or earlier, choose **Repair game files** and reimport. See [installation and recovery](https://github.com/haibai1337/regency-engine/blob/0.9-b3.3/INSTALLATION.md).

## What changed since Patch 2

- **Fog of war in Birthright 1.5.** You can see the starting armies. A new army can stay hidden, even in a province where you know another force. Reinforcements joining a known army become visible and stay identified after a split.
- **Scouting and espionage.** Scouts can spot forces across land borders. A successful **Spy on Units** mission also records the province ruler’s treasury, regency and projected net income. Check the season and round on the report. Those figures can change.
- **Relief map.** The map loads visible terrain first, anticipates your next view and fills in finer detail when you stop moving. It reuses terrain across sessions. Clear it under **Game & Audio → Relief map cache** without touching your saves.
- **Developer options.** In **Campaign Access**, turn on **Show all units** to inspect the map. This setting stays on your device. It leaves hidden units undiscovered and ineligible for targeting.
- **Orders and AI.** Each realm’s knowledge guides its threat estimates. Assassination and spells targeting individual units require a discovered target. Hidden troops still fight and draw pay.

This cumulative update includes Kiergard, the opening Council fixes for Kiergard and Mieres, blood abilities, Adventure spells and music, and the previous battle improvements. See the [full changelog](https://github.com/haibai1337/regency-engine/blob/0.9-b3.3/CHANGELOG.md).

**Versions.** Settings → Updates shows **Regency Engine 0.9-b3.3** and **HD 0.9-b3.1**. The HD version tracks the artwork and presentation files together. The HD files are unchanged since Patch 1. The first visit to an area can take longer while the map draws terrain locally. Both original and fixed Beta 3 packs work with the included supplements.

The Windows executable is unsigned. Clean Windows 10 and 11 qualification is pending. Large battles and late turns can be slow. When [reporting a problem](https://github.com/haibai1337/regency-engine/issues), include both version numbers, your settings and steps to reproduce it. Keep game files and personal information private.

## Source code

- [RegencyEngine-0.9-b3.3-source.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.3/RegencyEngine-0.9-b3.3-source.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.3/RegencyEngine-0.9-b3.3-source.zip.sha256). Corresponding engine, launcher and updater source under GPL-2.0-or-later.
- [FFmpeg-source-Electron-45.8.2-win32-x64.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip.sha256) (LGPL 2.1 or later, unchanged DLL and sources)

The engine license excludes game data, trademarks and HD artwork. See BUILDING.md and THIRD_PARTY_NOTICES.md in the source ZIP. This free, unofficial project has no affiliation with the original rights holders.
