# Installing Regency Engine

You need Windows 10 or 11 (64-bit x64), a writable folder and a legally obtained copy of *Birthright: The Gorgon's Alliance* for PC. No development tools or separate runtime installation are needed.

1. Download `RegencyEngine-0.9-b1.zip` from the latest matching release. Choose the portable package, not the automatic source archive.
2. Extract **all** files. Keep the `RegencyEngine-0.9-b1` folder together.
3. Run `RegencyEngine.exe` from the extracted folder.
4. Click **Select Original Game Files** and select your BIN, CUE or ISO.
5. Click **Import & Continue** and wait for the local import to finish.
6. Start playing. Choose **Birthright 1.5** for tactical battles and adventures.

The extracted application takes about 916 MB. Allow at least 650 MB more on the drive holding your Windows profile for the import, plus room for saves and cache. Budget about 1.6 GB of free space before extraction, in addition to the download and your disc image.

## Which image can I use?

Beta 1 recognizes the BIRTHV10 layout. Use a raw MODE1/2352 BIN, a CUE for one data track beside its BIN, or a matching ISO with 2048-byte sectors. The ISO check used a conversion of the tested disc. Other editions and multi-track images are unverified. The launcher checks selected original files locally. Once the import succeeds, you can play offline without the image.

## Windows and file integrity

This beta is unsigned. Windows may show an unknown publisher or SmartScreen warning. Check the source of the download before running it. To verify the ZIP, open PowerShell in the download folder and run

```powershell
Get-FileHash .\RegencyEngine-0.9-b1.zip -Algorithm SHA256
```

Compare every digit with the release checksum. If it differs, discard the download.

## Playing and repairing

- Press **Alt+Enter** or **F11** to toggle fullscreen.
- Saves are in `%LOCALAPPDATA%\RegencyEngine\saves`. Back them up before trying another beta. Settings, cache and imports also live under `%LOCALAPPDATA%\RegencyEngine`.
- For damaged imported files, use **Repair game files** in the menu and select your original image again.
- For an HD.pack error, close the game and restore `enhancements\HD.pack` from the matching ZIP. Even Original mode uses the pack’s presentation tables. Reimporting the disc cannot replace it.
