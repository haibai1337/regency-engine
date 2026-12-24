# Regency Engine 0.9-b1 · Beta 1

Return to Anuire in Birthright HD. Manage a realm, command a tactical battle or take a party into Ruidewash, Malentor’s Tower or Rose Palace. Choose **Birthright 1.5** for the tactical and adventure options.

## Windows 10/11 x64

Download **RegencyEngine-0.9-b1.zip**. It contains the portable application and HD.pack. The separate `RegencyEngine-0.9-b1.zip.sha256` file lets you verify the download.

Extract the entire ZIP and run `RegencyEngine.exe`. Select your legally obtained BIRTHV10 game image and choose **Import & Continue**. BIN, single-track BIN/CUE and compatible ISO are supported for the tested disc layout. You can play offline after the import.

Allow about 1.6 GB beyond the ZIP and original image, plus space for saves and cache. The application is unsigned. Windows may show a security warning.

## What to expect

All three adventures listed above are playable. Their new HD artwork is still in development. Some graphics and animations remain original. AI, balance, turn times and battle performance can vary. Please report repeatable problems through Issues, with your domain, settings and steps.

Save game compatibility between beta releases is not guaranteed. Stable save game compatibility is planned from version 1.0 onward.

## Source code

Both source archives are separate downloads under **Assets** in this release. Players only need the portable ZIP and their original game image.

- `RegencyEngine-0.9-b1-source.zip` contains the engine, launcher, importer and build scripts under GPL-2.0-or-later. See `BUILDING.md` for instructions.
- `FFmpeg-source-Electron-45.8.2-win32-x64.zip` contains the [FFmpeg](https://ffmpeg.org/) sources for Electron’s `ffmpeg.dll`, including the Electron patches, build settings and [LGPL 2.1 or later](https://opensource.org/license/lgpl-2-1) terms. The DLL is unchanged from the official Windows x64 build of Electron 45.8.2.

Birthright HD is an unofficial, free fan project. Original game materials and HD artwork are outside the engine license.
