# Installing Regency Engine

You need Windows 10 or 11 (64-bit x64), a writable folder and a legally obtained copy of *Birthright: The Gorgon's Alliance* for PC. No development tools or separate runtime installation are needed.

## Install Beta 3 Patch 4

Back up `%LOCALAPPDATA%\RegencyEngine\saves`, including `.previous` files. Different betas share their save slots. For fog of war from turn one, start fresh if upgrading from Patch 2 or earlier. For a manual installation, close the game and [verify the ZIP](#windows-and-file-integrity) before extraction.

| Your installation | Download | What to do |
| --- | --- | --- |
| Patch 1, 2 or 3 | In-game update | Open **Settings → Updates** at the main menu. Choose **Preview**, then **Check for updates** and **Update and restart**. |
| New installation, Beta 2 or earlier, or a fresh copy | [Full 0.9-b3.4 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4.zip) | Extract the whole archive into a new writable folder. Open the `RegencyEngine-0.9-b3.4` folder. Patch 4 is already installed. |
| Any Beta 3 installation, including Patch 1, 2 or 3 | [Cumulative Patch 4 ZIP](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4-patch.zip) | Extract the archive. Copy **everything inside** `RegencyEngine-0.9-b3.4-patch` into your Beta 3 folder beside `RegencyEngine.exe`. Merge folders and replace matching files. Keep `enhancements\HD.pack` in place. |

Each method includes the previous patches and the fixes for Seaward faces and palace icons. Check for **Regency Engine 0.9-b3.4 · HD 0.9-b3.1** under **Settings → System**. The in-game updater manages the `.rgu` file automatically.

1. Run `RegencyEngine.exe`. Before the first import, the welcome screen checks for a newer engine. If one is available, choose **Download update** and then **Restart and install**, or continue with the disc image right away. An existing Beta 3 import takes you to the main menu.
2. For a first import, choose **Select Original Game Files**, select the BIN, CUE or ISO and click **Import & Continue**. If your import is from Beta 2 or earlier, open **Repair game files** first to install the additional expeditions.
3. Choose **Birthright 1.5** and the **Relief** map to see the new realm spell effects. Campaigns from Patch 2 or earlier have no record of previous sightings. The original save files remain on disk until you overwrite their slots.

The extracted application takes about 1 GB. Allow at least 1 GB more on the drive holding your Windows profile for the import, plus room for saves and cache. Budget at least 2 GB of free space before extraction, in addition to the download and your disc image.

## Which image can I use?

Final Beta recognizes the BIRTHV10 layout. Use a raw MODE1/2352 BIN, a CUE for one data track beside its BIN, or a matching ISO with 2048-byte sectors. The ISO check used a conversion of the tested disc. Other editions and multi-track images are unverified. The launcher checks selected original files locally. Once the import succeeds, you can play offline without the image.

## Windows and file integrity

The Windows executable is unsigned. Windows may show an unknown publisher or SmartScreen warning. Check the source of the download before running it. In PowerShell, open the download folder and run the line matching your file.

```powershell
Get-FileHash .\RegencyEngine-0.9-b3.4.zip -Algorithm SHA256
Get-FileHash .\RegencyEngine-0.9-b3.4-patch.zip -Algorithm SHA256
```

Compare every digit with the [full ZIP SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4.zip.sha256) or [patch SHA-256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3.4/RegencyEngine-0.9-b3.4-patch.zip.sha256). If a digest differs, discard that download.

## Later updates

Beta and release candidate builds default to **Preview**. Stable builds default to **Stable**. A saved choice in **Settings → System** takes precedence. Automatic checks are on by default and automatic downloads are off. The launcher checks GitHub for a signed update and verifies the download before installation. Import and play work offline.

Choose **Update and restart** in the main menu, or **Install and restart** if the download is ready. Restoring a previous version, when available, restores the software only. To continue an older campaign, use its matching engine and your backup saves.

## Playing and repairing

- Press **Alt+Enter** or **F11** to toggle fullscreen.
- Saves are in `%LOCALAPPDATA%\RegencyEngine\saves`. Back them up before trying another beta. Settings, cache and imports also live under `%LOCALAPPDATA%\RegencyEngine`.
- **Load game** offers a manual save and an autosave. Each slot can fall back to its own previous generation. If recovery succeeds, check your turn and balances before saving again.
- To clear locally generated terrain, open **Settings → System → Relief map cache → Clear**. The map can redraw those areas when you return.
- For damaged imported files, use **Repair game files** in the menu and select your original image again.
- For an HD.pack error, close the game and restore the entire `enhancements` folder from the full 0.9-b3.4 ZIP. Even Original mode uses the pack’s presentation tables. Reimporting the disc cannot replace it.
