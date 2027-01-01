# Third-party notices

TaskBridge includes or redistributes the following third-party software.

## QR Code Generator for JavaScript

- File: `web/vendor/qrcode.js` (version 2.0.4, unmodified)
- Copyright (c) 2009 Kazuhiko Arase
- License: MIT, <https://opensource.org/licenses/MIT>
- Source: <https://github.com/kazuhikoarase/qrcode-generator>

The word "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.

## Lexend

- Files: `web/fonts/lexend.woff2` (version 1.007, Latin letters only), and the outlined names in `brand/`
- Copyright 2019 The Lexend Project Authors, <https://github.com/googlefonts/lexend>
- License: SIL Open Font License 1.1, full text in `web/fonts/OFL.txt`

## TinyASR (Android app only)

- Files: `assets/web/voice/` in the APK (`asr.wasm`, `asr-relaxed.wasm`, `model.bin`; not in this repository, downloaded by `scripts/build/build_android.py`)
- Speech recognition engine and the model for English, Spanish, Italian and Portuguese, from <https://github.com/dkaraush/tinyasr>, commit `c2e03f26442ab2e4b9e14c3919a85eede2f86d84`
- License: Apache License 2.0, full text in `assets/web/voice/LICENSE.txt` in the APK
- Changes: files renamed; contents not modified

## Silero VAD (Android app only)

- File: `assets/web/voice/vad.bin` in the APK, as shipped with TinyASR. It notices when somebody speaks.
- Copyright (c) 2020-present Silero Team, <https://github.com/snakers4/silero-vad>
- License: MIT

## Python (Windows installer and Windows zip only)

- Folder: `python/` in `TaskBridge-Setup-<version>.exe` and `TaskBridge-<version>-Windows.zip` (not in this repository)
- Python 3.14, from the official NuGet package `python`, published by the Python Software Foundation
- Copyright (c) 2001 Python Software Foundation; All Rights Reserved
- License: Python Software Foundation License Version 2, full text in `python/LICENSE.txt` (includes the licenses of the components Python bundles, such as OpenSSL, libffi, SQLite and zlib)
- Changes: unused parts removed (pip, C headers, import libraries, `ensurepip`, `pydoc_data`); no files modified

## .NET (Windows and Mac apps only)

- .NET 10 runtime, and ASP.NET Core in the Mac app; Copyright (c) .NET Foundation and Contributors
- License: MIT, <https://github.com/dotnet/runtime/blob/main/LICENSE.TXT>

## Windows App SDK and Windows Community Toolkit (Windows app only)

- Windows App SDK (WinUI 3), Copyright (c) Microsoft Corporation; Microsoft Software License Terms, in the NuGet package `Microsoft.WindowsAppSDK.WinUI`
- Settings controls of the Windows Community Toolkit, Copyright (c) .NET Foundation and Contributors; License: MIT

## Avalonia, SkiaSharp, HarfBuzzSharp and Inter (Mac app only)

- Avalonia, Copyright (c) AvaloniaUI OÜ; License: MIT, <https://github.com/AvaloniaUI/Avalonia>
- SkiaSharp and HarfBuzzSharp, Copyright (c) Microsoft Corporation and Xamarin, Inc.; License: MIT. They contain Skia (BSD 3-Clause, Google) and HarfBuzz (MIT-style)
- Inter typeface, Copyright (c) The Inter Project Authors; License: SIL Open Font License 1.1

## NSIS (Windows installer only)

- The installer and uninstaller in `TaskBridge-Setup-<version>.exe` are built with NSIS 3 (Nullsoft Scriptable Install System), including its Modern UI, `nsExec` plug-in and installer stub code
- Copyright (C) 1999-2023 Nullsoft and Contributors
- License: zlib/libpng license, <https://nsis.sourceforge.io/License>; the LZMA compression code is under the Common Public License / LZMA SDK terms described there

## MinGW-w64 runtime (Windows launcher only)

- `TaskBridge.exe` is compiled with MinGW-w64 GCC and contains its C runtime start-up code
- License: the mingw-w64 runtime is in the public domain or under permissive licenses (ZPL / MIT-style), <https://www.mingw-w64.org/>

## Used for testing only (not distributed)

- **org.json** (JSON-java, version 20240303, public domain): downloaded by `scripts/build/build_android.py --test` to run the Android app's logic tests on a desktop JVM. The Android app itself uses the `org.json` copy built into Android.
- **Playwright** (Apache-2.0): end-to-end tests.
