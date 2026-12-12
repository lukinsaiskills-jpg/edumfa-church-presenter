# Church presenter

A church presentation website. One control window drives three screens:

| Screen | Shows |
|---|---|
| **Presentation** | Colorful backdrop, Bible verses on the left, announcement slides, videos |
| **Livestream** | Church camera (or green screen for OBS) with verses and announcements along the bottom |
| **Middle screen** | The backdrop only, plus videos if you choose |

## What it does

- **Hears Bible references.** Press *Start listening*. When the preacher says "Psalm 1 verse 6" or "John chapter three, sixteen", the verse appears on screen (King James Version, built in).
- **Goes back to the backdrop by itself** once the verse has been read aloud, or after a set time if nobody reads it.
- **Announcement slides.** Type them, save them for next week, or switch the listening mode to *announcements* and AI (Claude) writes the slide from what the clerk says. This needs a Claude API key, entered under *AI and settings* and kept only in that browser.
- **Movies and videos** from the computer, on any of the screens.
- **Live captions** of what is being said, for the livestream or the hall.

## Running it

Open the website in **Google Chrome or Microsoft Edge** (speech recognition needs one of them and an internet connection). Allow the microphone, and pop-ups so the screen windows can open.

1. Click **Open presentation screen**, drag that window to the projector, and click it once for full screen.
2. Do the same for the **middle screen**.
3. Click **Open livestream screen**. In OBS Studio add a *Window Capture* of it, then stream to YouTube or Facebook as usual. If you choose *Green screen*, add a *Chroma Key* filter in OBS and put your camera behind it.

Sound from videos plays from the control window, so send this computer's audio to the sound desk and to OBS.

## Files

- `index.html`, `css/app.css`, `js/app.js`: the app
- `js/parser.js`: turns spoken words into Bible references
- `data/kjv.json`: King James Version (public domain)
- `vendor/anthropic-sdk.mjs`: the Anthropic JavaScript SDK (v1.17.0), bundled so the site has no build step
