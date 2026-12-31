# Installing Regency Engine

You need Windows 10 or 11 (64-bit x64), a writable folder and a legally obtained copy of *Birthright: The Gorgon's Alliance* for PC. No development tools or separate runtime installation are needed.

**Already on the original 0.9-b3?** Close the game. Download the [small artwork update](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/RegencyEngine-0.9-b3-hotfix.zip), extract it and copy both `enhancements` and `resources` into the folder containing `RegencyEngine.exe`. Merge folders and replace `resources/app/main.mjs`. Leave `HD.pack` in place. This restores the Seaward faces and palace icon without a fresh import. The fixed full ZIP already includes both images.

**Upgrading from Beta 2 or earlier?** Close the game and copy the entire `%LOCALAPPDATA%\RegencyEngine\saves` folder somewhere safe, including any `.previous` files. Use a fresh application folder, **reimport BIRTHV10** to install the 24 additional expeditions and start a new campaign. Keep your earlier installation and backup until you have checked the new game. Save compatibility between betas is not guaranteed. The builds share a Windows profile and can replace each other's slots.

1. Download [RegencyEngine-0.9-b3-fixed.zip](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/RegencyEngine-0.9-b3-fixed.zip) from the [Final Beta release](https://github.com/haibai1337/regency-engine/releases/tag/0.9-b3).
2. Extract **all** files. Keep the `RegencyEngine-0.9-b3` folder together.
3. Run `RegencyEngine.exe` from the extracted folder.
4. An older import may trigger a repair message. If the menu opens on an earlier installation, choose **Repair game files**. Click **Select Original Game Files** and select your BIN, CUE or ISO.
5. Click **Import & Continue** and wait for the local import to finish.
6. Start playing. Choose **Birthright 1.5** for tactical battles and adventures.

The extracted application takes about 1 GB. Allow at least 1 GB more on the drive holding your Windows profile for the import, plus room for saves and cache. Budget at least 2 GB of free space before extraction, in addition to the download and your disc image.

## Which image can I use?

Final Beta recognizes the BIRTHV10 layout. Use a raw MODE1/2352 BIN, a CUE for one data track beside its BIN, or a matching ISO with 2048-byte sectors. The ISO check used a conversion of the tested disc. Other editions and multi-track images are unverified. The launcher checks selected original files locally. Once the import succeeds, you can play offline without the image.

## Windows and file integrity

This beta is unsigned. Windows may show an unknown publisher or SmartScreen warning. Check the source of the download before running it. To verify the ZIP, open PowerShell in the download folder and run

```powershell
Get-FileHash .\RegencyEngine-0.9-b3-fixed.zip -Algorithm SHA256
```

Compare every digit with [RegencyEngine-0.9-b3-fixed.zip.sha256](https://github.com/haibai1337/regency-engine/releases/download/0.9-b3/RegencyEngine-0.9-b3-fixed.zip.sha256). If it differs, discard the download.

## Playing and repairing

- Press **Alt+Enter** or **F11** to toggle fullscreen.
- Saves are in `%LOCALAPPDATA%\RegencyEngine\saves`. Back them up before trying another beta. Settings, cache and imports also live under `%LOCALAPPDATA%\RegencyEngine`.
- **Load game** offers a manual save and an autosave. Each slot can fall back to its own previous generation. If recovery succeeds, check your turn and balances before saving again.
- For damaged imported files, use **Repair game files** in the menu and select your original image again.
- For an HD.pack error, close the game and restore `enhancements\HD.pack` from the matching ZIP. Even Original mode uses the pack’s presentation tables. Reimporting the disc cannot replace it.
