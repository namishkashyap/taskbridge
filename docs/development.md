# Development

## Prerequisites

| Tool | Version | For |
|---|---|---|
| Python | 3.8+ | Running the hub and its tests |
| Node.js | 18+ | Parser tests and the end-to-end test |
| Playwright + Chromium | see `package.json` | End-to-end test only |

No build step: the hub is one Python file, and the app is plain HTML, CSS and JavaScript (no framework, no bundler).

## Run from source

```bash
git clone <your-repo-url> taskbridge
cd taskbridge
python3 hub/server.py --open
```

The hub serves `web/` directly, so edit a file and reload the page. The service worker caches the app shell; after editing on a phone, reload twice or bump `CACHE` in `web/sw.js`.

To keep your real tasks separate while developing, use another data folder and ports:

```bash
mkdir -p /tmp/tb-dev && echo '{"httpPort": 9765, "httpsPort": 9766, "openOnSignIn": "never"}' > /tmp/tb-dev/config.json
TASKBRIDGE_DATA=/tmp/tb-dev python3 hub/server.py
```

## Repository layout

```
hub/server.py                 hub (sync API, static files, HTTPS + certificate authority, auto-open, brief)
web/
  index.html, style.css       app shell and styles (light/dark)
  app.js                      state, rendering, sync engine, voice input, settings
  parser.js                   natural-language task parser (browser + Node)
  sw.js                       service worker (offline cache)
  phone.html, phone.js        phone setup page
  icons/                      app icons (SVG source + PNG/ICO renders)
  vendor/qrcode.js            QR code generator (MIT, third party)
scripts/
  windows/install.ps1         auto-start, unlock/wake task, shortcuts
  windows/uninstall.ps1
  macos/install.sh            LaunchAgent
  linux/install.sh            XDG autostart + menu entry
  build/build_release.py      builds the download zips into dist/
tests/
  parser.test.js              parser cases (Node, no dependencies)
  test_hub.py                 hub unit/integration tests (unittest, no dependencies)
  e2e/sync.e2e.js             PC + phone browsers syncing through a real hub (Playwright)
docs/                         documentation
.github/                      CI workflow, issue and PR templates
```

## Tests

```bash
npm test                                   # parser + hub tests (same as the two lines below)
node tests/parser.test.js
python3 -m unittest discover -s tests -v

npm install                                # once: installs Playwright
npx playwright install chromium            # once, if no Chromium is installed
npm run test:e2e                           # end-to-end
```

| Suite | Covers |
|---|---|
| `parser.test.js` | 40 phrases: dates, times, parts of day, priority, "starting now", filler removal, false positives ("Movie night", "Log in") |
| `test_hub.py` | Auth and ping, last-writer-wins, incremental pull, deterministic tie-break, epoch change, input cleaning, `/api/pairinfo` local-only + DNS-rebinding check, static files and path traversal, manifest pairing, config validation, rate limiting, brief text, backup restore |
| `e2e/sync.e2e.js` | Starts a hub on free ports with a temporary data folder, then: PC auto-pairs; natural-language add; wrong code is refused and sees nothing; phone pairs via link; phone → PC; done on PC → phone; phone offline queue and catch-up; hub's final state |

The end-to-end test uses `127.0.0.2` as the phone's address, which works on Linux and Windows. CI runs all three suites on every push and pull request (`.github/workflows/ci.yml`).

Manual checks still worth doing before a release: the Windows installer on a real PC (sign-in, unlock, wake), the macOS LaunchAgent, certificate install on a real Android phone and iPhone, and voice input on both.

## Building a release

```bash
python3 scripts/build/build_release.py              # both zips
python3 scripts/build/build_release.py --no-windows # only the cross-platform zip
```

| Output | Contents |
|---|---|
| `dist/TaskBridge-<version>.zip` | App, scripts, docs. Needs Python 3.8+ installed. |
| `dist/TaskBridge-<version>-Windows.zip` | The same plus `python/`: the official Windows Python from the NuGet `python` package (published by the Python Software Foundation), trimmed of pip, headers and import libraries. |

The Python package's SHA-256 is pinned in `build_release.py`; a different download is refused. To move to a newer Python, download the new `.nupkg`, verify it, and add its version and hash to `PINNED_PYTHON`.

The bundled `python/` folder and `dist/` are not committed to git (see `.gitignore`).

### Release checklist

1. Update `VERSION` in `hub/server.py` and `CACHE` in `web/sw.js` if the app shell changed.
2. Add a section to `CHANGELOG.md`.
3. Run all tests.
4. `python3 scripts/build/build_release.py`.
5. Tag the commit (`git tag v1.0.0 && git push --tags`) and attach the zips from `dist/` to a GitHub release.

## Coding guidelines

- **Hub:** Python standard library only, compatible with Python 3.8. Keep it one file so it can be copied anywhere.
- **App:** plain ES2017+ JavaScript, no dependencies, no build step. All text shown in the UI goes through `esc()`.
- **Sync changes:** anything that changes the task format or sync rules needs a test in `tests/test_hub.py` and an update to [sync-protocol.md](sync-protocol.md).
- **Parser changes:** add cases to `tests/parser.test.js`, including phrases that must *not* be read as dates or times.
- **Docs:** user-visible changes go in `CHANGELOG.md` and the relevant page in `docs/`.
- Formatting follows `.editorconfig` (4 spaces for Python and PowerShell, 2 for JS/HTML/CSS, CRLF for `.bat` files).

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the pull-request process.
