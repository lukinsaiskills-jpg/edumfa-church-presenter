# Church presenter

A church presentation website. One control window drives any number of **outputs** (projectors, TVs, OBS). Out of the box there are four: Center wall, Livestream, Screen 3 (left side) and Screen 4 (right side). Rename them, add or remove them, and pick what each one shows and which display it opens on. Each screen can be switched at any time to show:

| Choice | Shows |
|---|---|
| **Presentation** | Colorful backdrop, big Bible verses (two at a time), announcement slides, videos |
| **Livestream** | Church camera (or green screen for OBS) with verses and announcements along the bottom |
| **Backdrop only** | The backdrop, with the verse shown big on it while it is on screen |
| **Stage view** | Clock, countdown, and what is on screen now / next (for the preacher and singers) |
| **Black** | Nothing |

For a see-through livestream overlay, set an output to *Lower thirds only* and add its address (ending in `#out-o2`, for example) to OBS as a Browser source.

## What it does

- **Upload fix:** uploading media can no longer black the screens. Every upload (backdrop picture/video, Media file, Plan picture, slide background picture, logo) is test-opened first; a file this browser cannot show — a phone HEIC photo, an HEVC/.mov video, a corrupt file — is refused with a plain message naming the file, and nothing changes. Audio (MP3, or a video file with no picture track) plays over the backdrop with a small ♪ label instead of covering the screen in black. A colourful gradient always sits under an uploaded backdrop, any layer that fails to decode hides itself, undecodable files saved by older builds are removed on load with an explanation, and oversized phone photos are shrunk once at upload. Use JPG or PNG pictures and MP4 videos for best results. Build stamp: “Build 2026-12-23 · upload fix”.

- **Full-check fixes:** a whole-app check (every feature, 75 screenshots) found and fixed live-operation traps: a too-large imported show now warns plainly instead of silently vanishing after reload (export it as a file to keep it), Plan Next pages through a multi-page verse before moving on, Page Up/Down and B keep working after clicking a button, editing or deleting the slide on screen updates/clears the screens, custom sections are preserved when editing, long Classic songs and all-points slides shrink to fit instead of clipping, all announcement detail lines show (including on the livestream lower-third), clock/timer pills and the alert bar keep clear of slide and verse text, the service-backdrop background is recognisable again, the timer rejects nonsense minutes and has a Reset and a clear paused state, alerts never show on Stage view (an urgent alert still appears during Freeze; the ticker waits), and previews no longer shout ON AIR — red is only for GO LIVE. Build stamp: “Build 2026-12-23 · full-check fixes”.

- **Presentation bundle (Plan tab):** a **Slide grid** shows every slide in the show as a thumbnail (grouped by item, current slide highlighted) — tap any slide to put it on the screens. The **Song library** saves songs once: paste lyrics, leave a blank line between verses, and label parts `[Verse 1]`, `[Chorus]`, `[Bridge]` (labels guide the operator and stage view, never the congregation); search by title or words, then tap a song to add it to the show. Songs can be edited (the copy in the show updates too), duplicated and deleted. **Shows** are named service plans (“Sunday morning”): save, load, duplicate, rename, delete, start blank, and export/import a show as a JSON file. Drag plan items or whole sections to reorder them, or use the ↑ ↓ buttons. No lyrics are bundled or fetched online — the library starts empty and holds only what you type or paste.
- **Timer overlay (Looks):** while the sermon timer is running, the countdown shows by itself as a pill over the backdrop on the Presentation and Center wall screens — no clock time, no “On screen” text, and the backdrop and verse stay visible underneath. It is on by default; in Looks you can switch it off, pick which of those two backdrop displays it shows on, choose its corner and size. Pausing or resetting the timer hides it, overtime turns red (same as stage view), and it never appears on the livestream, the see-through lower thirds or stage view (stage view keeps its own clock, timer and now/next). Blackout still blacks out.
- **Overlays (Looks):** finishing touches over the backdrop, under the verse/slide text — **Vignette** (darkened edges), **Clock** with optional date (corner and size choices), **Bottom shade** and **Top shade** scrims for readability, and a **Soft glow**, each with a strength slider. Choose which screens they show on (presentation and center wall by default; livestream and stage view optional — stage view already has its own clock, so the clock overlay is not repeated there). The finishing touches are off by default (the timer overlay above is the exception), overlays never appear on the see-through lower-thirds output (OBS transparency stays clean), and blackout still blacks out. Settings persist and sync to outputs.
- **Interface fixes (visual review):** the Bottom shade now shades the bottom (soft gradient, no hard edge), song/text slides sit on a readable panel over light or photo backdrops, the clock overlay rides on its own pill above the verse panel, Outputs rows are two clear lines (nothing clipped), list titles never overlap their details, plan items are tidy rows with type labels and empty-section hints, slide thumbnails show the label and first lines, the header fits one row (accent/listening-mode now sit with the Transcript, ticker/alert share one toggle row), Shows folds away once a show is loaded (Export/Import in its header), overlay sliders grey out when off with % values, preview tabs use short names (Center/Stream/Left/Right), the Bible tab shows what is on screen plus recent verses, Media transport disables until a file is loaded, the Settings look preview always shows a sample verse (preview only), the stage timer reads --:-- until started, Black/Logo/Freeze/Following show their pressed state, and damaged saved sermon points are repaired instead of showing "undefined".
- **Slide designs (Notices + Plan):** every slide is a full-screen designed slide, like a church flyer — announcements, Plan text, songs and sermon notes (lyrics/points on a readable panel over the design), and Plan verses (design background behind the verse panel; paging, size and position unchanged). Six designs: **Blue worship**, **Fire & glory**, **Royal gold**, **Midnight**, **Fresh teal** and **Celebration purple**, plus **Classic panel** (the old centred box). Pick a design from the visual swatches in Notices or in the Plan item editor (every item type except picture slides, which stay full-picture); **Apply this design + background to all slides in this show** sets the whole show at once. Each slide also chooses its **background**: the design's own artwork, the **service backdrop** from Looks (slides follow it live, moving video included), or an **uploaded picture** kept on this computer. Designs fill the presentation, center wall (announcements/text/verses) and side screens; the livestream keeps a readable lower-third in the design's accent colours so the camera is never covered. Stage view and timer overlay are unchanged, and slide-grid thumbnails show the design and background.
- **Announcement templates (Notices):** ready-made wording — Welcome, Offering, Prayer, Bible study, Youth service, Thanksgiving, Special programme, Birthday/celebration, plus blank/classic. Tap one to fill the announcement form with starting words and its slide design, edit, then Show or Save; saved announcements remember their design and background picture (old ones get a fitting design automatically), and **Save as my template** keeps your own design + wording in the grid.
- **Themes (Settings):** Original dark, Light morning, Midnight blue, Royal purple and Warm gold. One tap recolours the control window and the screens together and pairs itself with a matching backdrop (change the backdrop any time in Looks); your own verse text/box/title colours still win over the theme, and the livestream verse stays high-contrast.
- **Look of the screens (Settings):** fonts for verses and titles, bold, italic, all capitals, text and title colors, shadow or outline, verse box color, see-through, corners, alignment, line spacing and blur, with a live preview.
- **Big scripture, two verses at a time:** on the center and presentation screens verses show large in a wide panel (position adjustable, see below) so the congregation can read them; the livestream keeps its smaller verse. A range like Romans 2:3-6 is split into pages of at most two verses (3–4, then 5–6, with the reference and a small 1/2 indicator updating per page). While listening, the page advances by itself as the preacher reads to the end of the verses on screen, and the backdrop only returns after the final page. By hand: the **Verses ◀ ▶** buttons under the previews, Page Up / Page Down, the arrow keys (which page through the range first), clicking the verse in the big preview, or saying “next verse”.
- **Scripture size and position (Settings):** a 60–200% scripture size slider plus left/middle/right, top/middle/bottom and fine move sliders for the center/presentation verse panel, with live preview and a reset button. These multiply with the overall A− / A+ text size and each output's own Aa size, and do not affect the livestream verse.
- **Text size:** A− / A+ under the previews changes the text on every output (including the livestream); each output in the Outputs list also has its own size.
- **GO LIVE button:** one click opens every output, starts listening and, if OBS is set up (Stream tab), starts the OBS stream to YouTube or Facebook. Click again to end.
- **Sermon points:** say “my topic today is…”, “my first point is…”, “secondly…”, “point number three…” and each point goes on screen as it is said. “In summary” or “let me recap” shows all the points. Works without AI or internet; you can also type or edit points.
- **Your own backdrops (Looks):** add pictures or looping videos as backdrops (JPG/PNG pictures and MP4 videos work best; a file the browser cannot show is refused and the screens do not change); they are kept on this computer for next time, including which one was on screen. Each of your tiles has **⇄** to replace it with another picture/video (same place in the grid; if it is on screen, the screens update straight away) and **✕** to delete it (deleting the one on screen asks first, then falls back to a preset backdrop). Preset backdrops cannot be deleted.
- **Videos and audio:** add, play and remove them (MP4 video / MP3 audio work best; audio plays over the backdrop). The list is kept on this computer for next time.
- **Bible versions:** KJV, New Heart English Bible (NHEB), ASV, Bible in Basic English (BBE) and Young's Literal (YLT), all public domain. Switch from the menu or by voice ("read it in the ASV"), or show two side by side. Copyrighted versions such as NIV, NKJV and ESV cannot be bundled.
- **Livestream verses that never cover the preacher:** the camera shrinks to the left and the verse appears beside it (or along the bottom, if you prefer).
- **Hears Bible references.** Press *Start listening*. When the preacher says "Psalm 1 verse 6" or "John chapter three, sixteen", the verse appears on screen (King James Version, built in).
- **Goes back to the backdrop by itself** once the final page of the verse has been read aloud, or after a set time if nobody reads it (an unread page moves on to the next page instead of clearing mid-range).
- **Announcement slides.** Type them, save them for next week, or switch the listening mode to *announcements* and AI (Claude) writes the slide from what the clerk says. This needs a Claude API key, entered under *AI and settings* and kept only in that browser (see “Keys and passwords” below).
- **Movies and videos** from the computer, on any of the screens.
- **Live captions** of what is being said, for the livestream or the hall.

## Running it

**From a downloaded copy — full app locally (recommended):** unzip the whole folder first (do not open anything from inside the zip), then double-click the launcher for your computer: `START-WINDOWS.bat` (Windows), `START-MAC.command` (Mac) or `START-LINUX.sh` (Linux). It serves the folder only to this computer at `http://localhost:8765` and opens it in your browser — microphone listening, output windows that follow the control window, camera, OBS control and AI help all work there. Nothing is installed (Windows uses Python if present, otherwise the bundled `server.ps1` PowerShell server; Mac/Linux use `python3`). Keep the launcher window open while you use the app; close it when you are finished. See `START-HERE.txt`.

**From a downloaded copy — quick core use:** double-click `index.html`. Verses, versions, announcements, the service plan, backdrops, videos and previews work from the local folder with no internet, and output windows try to follow the control window through browser storage (best effort — browsers do not guarantee it for local files). The microphone does not work from a local file; use the launcher above.

**Settings are per address:** the browser remembers settings, announcements, plan, keys and passwords separately for `http://localhost:8765`, for the double-clicked file, and for the website. Pick one way of running it and stick to it.

**From the website (also the full app):** open it in **Google Chrome or Microsoft Edge** (speech recognition needs one of them and an internet connection). Allow the microphone, and pop-ups so the screen windows can open.

**Updates:** the control window shows its build (for example “Build 2026-12-23 · upload fix”) next to the title and at the bottom of Settings, so you can confirm the latest version loaded. The app checks for a new version on load and shows an “update ready — refresh” notice instead of reloading mid-service. If a feature still looks missing, press **Ctrl+Shift+R** once to reload past the browser's saved copy.

1. Click **Find displays**, choose a display for each output, and press **Open** next to that output.
2. Click each window once for full screen. Use the menu under each preview to change what it shows.
3. For the livestream, press **Open** next to the Livestream output, then in OBS Studio add a *Window Capture* of that window and stream to YouTube or Facebook as usual. If you choose *Green screen*, add a *Chroma Key* filter in OBS and put your camera behind it. For a see-through overlay instead, set an output to *Lower thirds only* and add its address (ending in `#out-o2`, for example) to OBS as a Browser source.

Sound from videos plays from the control window, so send this computer's audio to the sound desk and to OBS.

## Offline use

On the website, after the app has opened once with internet, the app itself and the King James Version are saved on the computer and keep working offline. A downloaded copy opened from its folder already works offline for the core features above. The other Bible versions are large, so each one is saved only after you open it once while online — open every version you plan to use before the service if the venue connection is unreliable. AI announcement slides and caption translation always need internet.

## Keys and passwords

There is no server or account behind this app, so the Claude API key and the OBS WebSocket password are saved in the browser's local storage on the computer running the control window. They are never in the website code, but they are **not encrypted**: anyone who can use that browser profile could extract them, and the AI features call Anthropic directly from the browser. On a shared church computer:

- use a separate, low-spend Claude API key that you can revoke if needed;
- use a dedicated OBS WebSocket password, and keep the OBS address as `ws://localhost:4455` unless OBS runs on another machine you trust;
- host the app on its own site/subdomain rather than a shared domain, since other pages on the same origin could read the saved key;
- clear the key and password fields when the computer changes hands.

## Files

- `START-HERE.txt`: plain-language instructions for the downloaded copy
- `START-WINDOWS.bat`, `START-MAC.command`, `START-LINUX.sh`: one-click local launchers (serve the folder at `http://localhost:8765`, localhost only, and open the browser)
- `server.ps1`: bundled PowerShell static-file server used by the Windows launcher when Python is not installed (HttpListener on localhost, with a TcpListener fallback)
- `index.html`, `css/app.css`, `js/app.js`: the app (loaded as a classic script, not a module, so it also runs from a local folder)
- `js/parser.js`: turns spoken words into Bible references
- `sw.js`: saves the app and the KJV for offline use; other versions are saved after first use online
- `data/kjv.js`, `data/nheb.js`, `data/asv.js`, `data/bbe.js`, `data/ylt.js`: the five Bible versions (public domain). They are `.js` files assigning the text to `window.CP_BIBLE_DATA`, loaded with plain script tags, because browsers block `fetch()` of `.json` files when the app is opened from a local folder. Keeping only the `.js` copies avoids doubling the download size.
- `vendor/anthropic-sdk.mjs`: the Anthropic JavaScript SDK (v1.17.0), bundled so the site has no build step
- `tests/run-tests.mjs`: dependency-free checks (`node tests/run-tests.mjs`)

## Licence

No licence has been chosen yet. Until one is added, other churches should ask before reusing or redistributing the code.
