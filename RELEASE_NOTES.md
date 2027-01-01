# Regency Engine 0.9-b3.2 — Beta 3 Patch 2

**Back up your saves and start a new Birthright 1.5 campaign, even if you played Patch 1.** The new starting blood abilities change campaign data. All betas share `%LOCALAPPDATA%\RegencyEngine\saves`. Copy the whole folder, including `.previous` files, before updating. Keep your existing Beta 3 disc import.

## How to get Patch 2 on Windows 10 and 11 x64

- **Playing 0.9-b3.1?** At the main menu choose **Settings → Updates → Preview → Check for updates**, then **Update and restart**. If the download is ready, choose **Install and restart**. Automatic downloads are off by default.
- **New installation or Beta 2 and earlier** · [Full Windows x64 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.2/RegencyEngine-0.9-b3.2.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.2/RegencyEngine-0.9-b3.2.zip.sha256). Extract into a fresh writable folder and run `RegencyEngine.exe`. Includes both patches, the Windows runtime and HD artwork.
- **Original or fixed Beta 3, or installing manually over Patch 1** · [Cumulative Patch 2 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.2/RegencyEngine-0.9-b3.2-patch.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.2/RegencyEngine-0.9-b3.2-patch.zip.sha256). Close the game and copy everything **inside** `RegencyEngine-0.9-b3.2-patch` beside `RegencyEngine.exe`. Merge folders and replace matching files. Keep `enhancements\HD.pack`.

Choose one method. The `.rgu` file is for the in-game updater. A new installation requires your own BIRTHV10 disc image. For data imported in Beta 2 or earlier, choose **Repair game files** and reimport. See [installation and recovery](https://github.com/haibai1337/regency-engine/blob/0.9-b3.2/INSTALLATION.md).

## What changed since Patch 1

- **Opening Council.** As Kiergard or Mieres, you can now choose **Done** to reach the strategic map with Adventures enabled.
- **Blood abilities.** Battlewise helps the army a commander leads. Bloodmark gives an envoy a better reception. Detect Illusion reveals hidden edges of explored rooms. The nine characters from Mieres and Kiergard now have individual starting powers.
- **Adventure magic and equipment.** The game now handles all 59 original Adventure spell records and accounts for 132 magic item records across adventures, battles and the campaign. Find the objective with Locate Object, manage wand charges and study eligible tomes. With a hero who has Travel, press **M** twice and choose **Travel** to move the party to a safe spot you have visited on that floor.
- **Adventure music.** Locations now use the music selected by the original game data. Combat temporarily switches to battle music. After a fight the current map’s music starts again, and leaving the adventure resumes the campaign track where it paused. Spider’s Lair stays quiet outside combat.
- **Officer survival.** Losing an Auto duel can leave an officer wounded or allow an escape. Level, health, troop support and control of the field affect the outcome. Wounds carry back to the campaign. A blocked retreat can still be fatal. Reports distinguish deaths in a duel from deaths during retreat.
- **Succession and AI.** When an independent AI realm loses its ruler and has no eligible lieutenant, the land can choose a blooded successor. Without one, the court falls into interregnum. New rulers reassess alliances and military plans. The AI weighs the risks of sending a wounded or unsupported ruler into battle.
- **Strategic map.** Realm names and frontiers stay easier to read as you zoom. Crossed swords mark wars between neighbors, a raised fist marks rebellion and a pennant shows the occupying realm.
- **Tactical battles and options.** Campaign battles default to HD figures. Deployment loads visible poses first and reuses artwork when you resume. Officers can return to the campaign with the correct item charges even if you never opened their inventory. You can switch **Adventures** and **Tactical Battles** independently under **Game & Audio**. Both start enabled in Birthright 1.5.

**Versions.** Settings → Updates shows **Regency Engine 0.9-b3.2** and **HD 0.9-b3.1**. The HD version tracks the artwork and presentation files together. Patch 2 uses the same HD files as Patch 1. Both original and fixed Beta 3 packs work with the included supplements.

The Windows executable is unsigned. Clean Windows 10 and 11 qualification is pending. Large battles and late turns can be slow. When [reporting a problem](https://github.com/haibai1337/regency-engine/issues), include both version numbers, your settings and steps to reproduce it. Keep game files and personal information private.

## Source code

- [RegencyEngine-0.9-b3.2-source.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.2/RegencyEngine-0.9-b3.2-source.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.2/RegencyEngine-0.9-b3.2-source.zip.sha256). Corresponding engine, launcher and updater source under GPL-2.0-or-later.
- [FFmpeg-source-Electron-45.8.2-win32-x64.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip) · [SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/FFmpeg-source-Electron-45.8.2-win32-x64.zip.sha256) (LGPL 2.1 or later, unchanged DLL and sources)

The engine license excludes game data, trademarks and HD artwork. See BUILDING.md and THIRD_PARTY_NOTICES.md in the source ZIP. This free, unofficial project has no affiliation with the original rights holders.
