# Church presenter

A church presentation website. One control window drives two screens, the **twin screen** (shown on both side displays) and the **main screen**, plus a livestream window for OBS. Each screen can be switched at any time to show:

| Choice | Shows |
|---|---|
| **Presentation** | Colorful backdrop, Bible verses on the left, announcement slides, videos |
| **Livestream** | Church camera (or green screen for OBS) with verses and announcements along the bottom |
| **Backdrop only** | The backdrop, with the verse as a strip across the top while it is on screen |
| **Black** | Nothing |

The default is presentation on the twin screen and backdrop on the main screen. *Swap twin and main* flips them.

## What it does

- **Bible versions:** KJV, New Heart English Bible (NHEB), ASV, Bible in Basic English (BBE) and Young's Literal (YLT), all public domain. Switch from the menu or by voice ("read it in the ASV"), or show two side by side. Copyrighted versions such as NIV, NKJV and ESV cannot be bundled.
- **Livestream verses that never cover the preacher:** the camera shrinks to the left and the verse appears beside it (or along the bottom, if you prefer).
- **Hears Bible references.** Press *Start listening*. When the preacher says "Psalm 1 verse 6" or "John chapter three, sixteen", the verse appears on screen (King James Version, built in).
- **Goes back to the backdrop by itself** once the verse has been read aloud, or after a set time if nobody reads it.
- **Announcement slides.** Type them, save them for next week, or switch the listening mode to *announcements* and AI (Claude) writes the slide from what the clerk says. This needs a Claude API key, entered under *AI and settings* and kept only in that browser.
- **Movies and videos** from the computer, on any of the screens.
- **Live captions** of what is being said, for the livestream or the hall.

## Running it

Open the website in **Google Chrome or Microsoft Edge** (speech recognition needs one of them and an internet connection). Allow the microphone, and pop-ups so the screen windows can open.

1. Under the twin screen click **Open side 1**, drag that window to the left projector or TV and click it once for full screen. Click **Open side 2** and do the same on the right display. Both show the same thing.
2. Do the same for the **main** screen. Use the menu under each preview to change what it shows.
3. Click **Open livestream for OBS**. In OBS Studio add a *Window Capture* of it, then stream to YouTube or Facebook as usual. If you choose *Green screen*, add a *Chroma Key* filter in OBS and put your camera behind it.

Sound from videos plays from the control window, so send this computer's audio to the sound desk and to OBS.

## Files

- `index.html`, `css/app.css`, `js/app.js`: the app
- `js/parser.js`: turns spoken words into Bible references
- `data/kjv.json`: King James Version (public domain)
- `vendor/anthropic-sdk.mjs`: the Anthropic JavaScript SDK (v1.17.0), bundled so the site has no build step
