# Changes in this fixed copy

Fixes for the top issues in `edumfa-church-presenter-review.md` (2026-12-19).
The original clone was not modified and nothing was pushed to GitHub.
No licence was added — that decision is still the owner's to make (see below).

## Update — Daystar (Build 2026-12-25 · Daystar)

The app is renamed to **Daystar** everywhere the operator
sees it: header brand, browser tab title
("Daystar — Church presenter"), output window titles,
update-ready notice, README, START-HERE and launcher
messages. Deliberately unchanged so nothing saved is
lost: storage keys (`cp.*`), the IndexedDB database name,
the BroadcastChannel name, the exported-show `kind`, the
service-worker scope and the repository/site address
(the share link stays the same). Asset
`20261225-daystar`, service worker cache
`church-presenter-v35` (internal cache prefix kept).

## Update — review fixes (Build 2026-12-25 · review fixes)

Whole-app review (2026-12-25, review only, nothing altered)
followed by "Fix everything including polish". All findings:

- Must: output misconfiguration warning readable in every
  theme (theme-aware solid warning colours, contrast-checked;
  it was pale yellow on cream in Light morning). Plan verse
  item: title-as-reference works (reference box blank,
  whitespace or unreadable), editor refuses a verse with no
  readable reference and warns on title/reference mismatch,
  no stale ready-verse autofill, thumbnail names the verse
  it will show, tapping an invalid verse explains plainly.
- Should: song/sermon-notes slides show on the Center wall
  too (livestream lower-third and Stage view unchanged).
  Media picture refusal points to Plan Picture slide / Looks
  instead of calling a JPG unreadable. Duplicate output
  names warned in-row and in status; new outputs get unique
  names. Stage timer reads "Timer not started" (clean idle
  label) and now/next is sensible before the show (ready
  verse + first plan slide). Sticky mini preview of the
  selected screen at <=820px so previews stay reachable.
- Polish: Ministering-tonight pills bigger; long titles
  wrap evenly, shrink gently title-first, " / " breaks a
  title by hand; recent live announcement/slide/verse
  restored after reload (2-hour limit, validated, file-free;
  blackout/media/ticker/alert/timer never restored; clear
  status either way); ticker placeholder clearly a sample;
  Classic panel refreshed blue & white.
- Saved data/settings preserved. Asset
  `20261225-review-fixes`, service worker cache
  `church-presenter-v34`.

## Update — blue & white slides (Build 2026-12-24 · blue & white slides)

User asked for pre-service slides like the reference images,
in the church's blue and white. Original designs only — no
copied templates, photos, logos or names.

- New designs: Blue & white, White & blue, Ministering
  tonight (speaker photo left with blue blend, huge
  headline, name line, church logo corner), Sermon title
  (huge condensed title). All Plan slide types + Notices,
  background choice unchanged.
- New pre-service templates: Welcome, First time with us?,
  Next steps (4 boxes), Today's message, Ministering
  tonight, Upcoming events, Need prayer?, Ways to give,
  Said "yes" to Jesus today? Existing templates kept.
  Plan editor gains the same template picker.
- Optional speaker photo + QR picture uploads in Notices
  and the Plan editor: test-opened, removable, kept in
  IndexedDB, resolved by id on output windows. Livestream
  lower-third hides photo/QR/logo; stage unchanged.
- Saved data preserved. Asset `20261224-blue-white-slides`,
  service worker cache `church-presenter-v33`.

## Update — recognition fix (Build 2026-12-24 · recognition fix)

User report: saying "Psalm 23" showed "some 23" in the
transcript box, and other scriptures were misheard too.

- Phonetic aliases for common speech-to-text mishearings of
  book names (some/sum/sam -> Psalm, axe -> Acts, romance ->
  Romans, look -> Luke, i say a -> Isaiah, and variants for
  most books), firing only in a reference context: a chapter
  number must follow and the chapter-only guards still apply,
  so "some 23 people came" and "look 3 times" show nothing.
  Ordinal mishearings (won/too/thurd) and "psalm 23 first 1"
  (= verse 1) are handled too. Typed search stays exact.
- The recognizer is asked for up to 5 alternatives; in
  Bible-verses-only mode, if the top transcript has no
  reference, the other hearings are checked before giving up.
- The status line shows the corrected reference ("Heard
  Psalm 23 — recognised from 'some 23'"); the transcript box
  still shows what was actually heard.
- Saved data and settings are preserved. Asset version
  `20261224-recognition-fix`, service worker cache
  `church-presenter-v32`, build stamp
  "Build 2026-12-24 · recognition fix".

## Update — wording fix (Build 2026-12-24 · wording fix)

User report: the welcome slide read "YOU ARE WELCOME /
WELCOME TO REBEKAH Temple" — the kicker repeated the
headline.

- Welcome kicker is now "Good to see you"; Special programme
  ("Mark your calendar") and Prayer ("Seeking God together")
  corrected the same way after auditing every template.
- A guard drops any kicker whose meaningful words already
  appear in the operator's own title (announcements, Plan
  text/notes slides, livestream lower-third), so wording can
  never read doubled. Saved text itself is unchanged.
- Saved data and settings are preserved. Asset version
  `20261224-wording-fix`, service worker cache
  `church-presenter-v31`, build stamp
  "Build 2026-12-24 · wording fix".

## Update — blank customizable plan (Build 2026-12-24 · blank customizable plan)

User clarification: the service plan should not have any
default — everything customizable, with the ability to remove
and add what you don't like in the layout. Their screenshot
also confirmed the output named "Livestream" was set to
"Presentation (backdrop + verses)".

- **No default service plan.** A fresh start (no saved plan)
  opens with an empty Plan: no Opening/Worship/Announcements/
  Scripture/Sermon/Closing sections, no sample Welcome /
  Amazing Grace / Psalm / sermon-notes items. The empty state
  guides: + Section to build your layout, + Add for slides;
  the slide grid empty state says the same. **New blank** is
  truly blank (zero sections, not six empty defaults).
- **Existing saved plans/shows are not wiped.** They load
  exactly as saved. A new **Clear plan** button removes the
  whole layout on screen in one tap — it confirms first
  (section/item counts), clears any live plan slide, offers
  Undo (plan, live position and show link restored), and
  never changes saved shows.
- **Everything customizable:** add/rename/delete/reorder
  sections, add/duplicate/delete/reorder items, zero-section
  plan works in the editor, slide grid, shows save/load,
  export/import, apply-to-all (plain "no slides yet" message)
  and Next/Prev (plain empty-plan guidance, no errors).
  Adding a song from the library goes to your first section —
  no assumed "Worship" section.
- **Livestream warning is unmissable:** an output named
  "Livestream" set to a full-screen show now carries a
  persistent warning inside its Outputs row (not just a
  passing status line), updating live when the name or Shows
  choice changes. The livestream lower-third hard guard and
  "Bible verses only" recognition from the previous build
  are unchanged.
- Saved data and settings are preserved. Asset version
  `20261224-blank-customizable-plan`, service worker cache
  `church-presenter-v30`, build stamp
  "Build 2026-12-24 · blank customizable plan".

## Update — livestream + plan + recognition fixes (Build 2026-12-24 · livestream + plan + recognition fixes)

User report: the Livestream preview showed a full-screen welcome
slide filling the whole frame; the Plan side should let the
operator remove and customize what they don't need; and voice
recognition should pick only Bible scriptures.

- **Livestream hard guard.** A livestream (or see-through overlay)
  stage can never show a full-screen designed slide over the
  camera, whatever classes a slide carries: announcements, Plan
  text, songs and sermon notes are forced into the readable
  lower-third (detail lines included, auto-fit), the design
  background layer is hidden there, and a picture slide shows as
  a contained thumbnail with its title in the lower-third instead
  of covering the stream or silently vanishing. Verse
  side-by-side/lower behaviour is unchanged, and presentation,
  center and side screens keep their full-screen designs. If an
  output named "Livestream" is set to a full-screen show in the
  Outputs list, the app now warns plainly instead of letting it
  happen by accident.
- **Plan customize/remove.** Add your own sections (+ Section),
  rename any section (✎), delete any section (✕, confirms with
  the item count when it has items), and duplicate (⧉) or delete
  (✕) items straight from their plan row. Default/empty sections
  are removable too, and a plan with zero sections loads, saves
  and shows a clear empty state (+ Section / + Add guidance).
  Destructive edits offer Undo in the status line; deleting the
  slide or section on screen clears the screens. Drag reorder,
  the editor's actual-section picker, shows save/load and
  export/import all keep working with custom/zero sections.
- **Recognition picks only Bible scriptures** in the default
  "Bible verses only" listening mode: scripture references,
  "verse 7" follow-ups in the chapter on screen, "next verse"
  navigation and read-aloud paging act; sermon topic/points,
  song/notes following and announcement AI never trigger from
  that mode. They live in their own "Sermon points" and
  "Announcements (AI)" modes, chosen on purpose. Chapter-only
  references no longer fire mid-sentence ("we sang psalm 23
  today" is a song, not a reading), and a false-positive/true-
  reference corpus is covered in the test suite.
- Saved data and settings are preserved. Asset version
  `20261224-livestream-plan-recognition`, service worker cache
  `church-presenter-v29`, build stamp
  "Build 2026-12-24 · livestream + plan + recognition fixes".

## Update — screen sync fix (Build 2026-12-23 · screen sync fix)

Bug report: the presenting screen did not match the control centre —
it showed Psalm 23:1–2 (page 1/2) over a plain gradient while the
control preview showed Psalm 23:3 (page 2/2) over the uploaded
backdrop picture. Root cause: state reaches output windows on two
paths (BroadcastChannel and a localStorage copy), and the two can
deliver out of order. With no sequence check, an older stored copy
could overwrite a newer update; the stored copy also stripped the
uploaded backdrop file, so it fell back to a preset gradient. And
because the control window only re-sent state when a screen first
appeared, a screen that missed an update stayed wrong until the next
change.

- **Every state send carries a sequence number.** Output windows
  ignore older copies arriving late on either path; the rich
  BroadcastChannel copy still upgrades the stored copy of the same
  update. A reloaded control window takes over cleanly.
- **Screens report what they last applied** in their hello (every few
  seconds, and when the window regains focus), and the control
  window re-sends whenever a screen is behind — a missed update
  heals within seconds. Freeze still holds the screens.
- **Uploaded files resolve by identity on the storage path:** the
  stored state now names the exact backdrop/media/logo/slide picture
  kept in IndexedDB, and output windows load that same file
  (retrying while a just-uploaded file is still being saved) instead
  of silently showing a different background.
- Saved data and settings are preserved. After updating, refresh
  each output window once so it loads the new build too.
- Asset version `20261223-screen-sync-fix`, service worker cache
  `church-presenter-v28`, build stamp
  "Build 2026-12-23 · screen sync fix".

## Update — upload fix (Build 2026-12-23 · upload fix)

Bug report: “the screen goes black when i try uploading a media from my
pc”. Reproduced in a real browser on every upload path. Root cause: no
upload was ever test-opened, so a file the browser cannot decode (an
iPhone HEIC photo, an HEVC/.mov video, a corrupt file) was applied
straight away — its picture/video layer rendered opaque black over the
backdrop, was saved, and came back black after every reload. Playing an
audio file (MP3, or a video file with no picture track) also covered
the screens with a black video layer.

- **Every upload is test-opened first** (backdrop add/replace, Media
  add, Plan picture slide, Plan/Notices background picture,
  apply-to-all picture, logo). Only a file that really opens is applied
  or kept. A refused file changes nothing on the screens and gets a
  plain message naming the file: use a JPG or PNG picture, or an MP4
  video.
- **Audio plays over the backdrop** with a small ♪ label — never a
  black screen. The media list marks audio files ♪, including
  audio-only video files.
- **Screens can no longer sit black because of one file:** a colourful
  gradient always sits under an uploaded backdrop, and any
  picture/video layer that fails to decode hides itself so the
  backdrop/design underneath shows. Picture-slide letterboxing shows
  the backdrop instead of black bars.
- **Files saved by older builds are cleaned up on load:** undecodable
  backdrops/media/logo are removed with a plain explanation and the
  screens fall back to a preset backdrop.
- **Oversized phone photos are shrunk once at upload** (max 2560px) so
  they cannot exhaust a projector PC's memory or browser storage.
- Format guidance added to the Media and Looks hints. Saved data and
  settings are preserved.
- Asset version `20261223-upload-fix`, service worker cache
  `church-presenter-v27`, build stamp "Build 2026-12-23 · upload fix".

## Update — full-check fixes (Build 2026-12-23 · full-check fixes)

A full check of the whole app (every feature exercised in a real browser,
75 screenshots at desktop/laptop/tablet widths plus outputs) found the
issues below; all are fixed, including polish. Saved data and settings
are preserved; defaults only changed where the old behaviour was broken.

Must-fix:
- **Honest saves:** `store.set` now reports failure and every save that
  promises the operator something (plan, shows, import, announcements)
  checks it. A very large imported show that cannot persist now warns in
  plain words — it is on screen but will be gone after reload; export it
  as a file — instead of claiming success and vanishing. Quiet settings
  saves warn (throttled) instead of swallowing quota errors.
- **Plan Next/Prev/Space page within a multi-page verse item first**
  (Romans 2:3–6: page 1 → page 2 → next item), with a regression check.
- **Keyboard shortcuts survive button focus:** Page Up/Down and B work
  after clicking Next/a thumbnail; Space/Enter still activate the focused
  button; typing in fields stays safe; Esc clears and blurs from the
  verse search box.
- **Live edit/delete:** editing the slide on screen refreshes the
  screens; deleting it clears them with a status message. Song-library
  edits refresh a live copy too.
- **Custom sections preserved:** the Plan editor lists the plan's actual
  sections (by index), so editing an imported/custom-section item no
  longer silently moves it to Opening.
- **No clipped text:** every slide kind auto-fits — long Classic song
  slides and the all-points sermon slide shrink to fit at 16:9; a very
  long song verse warns that a blank line splits it.
- **Announcement details:** all detail lines show (up to 12, with a
  warning past that), auto-fit, including on the livestream lower-third.
- **Pill safe area:** clock/timer pills and the alert bar reserve space
  so they never cover slide/verse text (checked at 200% scripture and
  dual version); pills drop below the alert bar and stack in one corner.
- **Service backdrop recognisable:** much lighter scrim and no design
  rays over service-backdrop/uploaded backgrounds; readability comes
  from the text panel and headline shadow.

Should-fix and polish:
- Slide thumbnails drop the repeated song title and clamp cleanly;
  preview badges no longer say ON AIR (red is only for GO LIVE).
- Timer validates minutes (1–600, plain message), has an explicit
  Reset, and paused looks paused (Resume timer + gold state).
- Alerts never show on Stage view, matching the hint; Freeze behaviour
  is labelled (urgent alert appears during Freeze, ticker waits).
- Logo button stays on the current tab and offers a “Choose logo”
  action instead of jumping to Settings mid-service.
- Apply-to-all only refreshes a live slide that belongs to the show.
- Media files are type-checked on add; playback errors are explained
  plainly. The output-window tip is shorter and dismisses on full
  screen or first content. The dual-version footer names both versions;
  the control bar labels an unshown verse “Ready: …”.
- Backdrop tile labels wrap at tablet width; small buttons raised to a
  comfortable tap size; livestream lower-third padding clears the edge.
- Asset version `20261223-full-check-fixes`, service worker cache
  `church-presenter-v26`, build stamp "Build 2026-12-23 · full-check
  fixes".

## Update — designs for all slides (Build 2026-12-23 · designs for all slides)

Operator feedback: designs should not affect only one Plan item — they
should go for all slides including sermons, with the option to use the
service backdrop, the design's default background, or an uploaded one.

- **Designs on every Plan slide kind:** text, song and sermon-notes
  slides get the full-screen design (lyrics/points on a translucent
  readable panel, verse/chorus labels still hidden from the
  congregation, auto-following unchanged); Plan verse items get the
  design background behind the verse panel with 2-verses-per-page
  paging, scripture size/position and livestream behaviour exactly as
  set. Picture slides stay full-picture; sermon points from listening
  are unchanged. Design picker in the Plan editor for every item type
  except pictures.
- **Background source per slide** (Notices + Plan editor, plain
  language): *Design background* (the design's artwork), *Service
  backdrop* (the backdrop chosen in Looks — slides follow it live,
  including user-added picture/video backdrops, with a readability
  scrim), or *Upload picture* (own full-bleed picture in IndexedDB,
  removable). Old saves with a picture keep showing it.
- **Apply to all:** "Apply this design + background to all slides in
  this show" in the Plan editor sets every non-picture item at once
  (asks first when slides have their own designs); individual slides
  can still be changed afterwards.
- One shared design-background layer renders all of the above, so
  announcements, slides and verses behave the same; livestream
  lower-third, stage view, timer overlay and blackout unchanged.
  Slide-grid thumbnails reflect design + background source.

## Update — slide designs (Build 2026-12-23 · slide designs)

Requested from screenshots: announcement/text slides showed as a small
dark panel centred on a plain backdrop; the operator wants full-screen
designed slides like church flyers / pre-service template slides.
Original CSS artwork inspired by that style — no copied flyer, template,
text, logo or photo.

- **Full-screen slide designs** for announcement slides (Notices) and
  Plan text/announcement items: layered gradient/glow backgrounds,
  huge headline typography with the last word picked out in an accent
  serif-italic treatment, kicker line, supporting lines and a details
  row. Six designs — Blue worship, Fire & glory, Royal gold, Midnight,
  Fresh teal, Celebration purple — plus Classic panel (the old centred
  box). Long titles auto-shrink; nothing clips at 16:9.
- **Templates bring a design:** Welcome→Blue worship, Offering→Royal
  gold, Prayer→Celebration purple, Bible study→Midnight, Youth→Fresh
  teal, Thanksgiving→Fire & glory, Special programme/Birthday→
  Celebration purple, Blank/classic→Classic panel. The operator can
  switch design per announcement/item from visual swatches in Notices
  and in the Plan item editor. Saved announcements, custom templates
  and plan items remember their design; old saved items without one
  get a fitting design from their template/title automatically.
- **Your own picture** can sit behind an announcement or text slide
  (full-bleed, darkened for readability), chosen in Notices or the Plan
  editor and kept in IndexedDB on this computer; output windows load
  it by id when the storage sync path cannot carry the file.
- **Where it applies:** presentation, center wall and side screens get
  the full-screen design (announcements and text slides now show on
  the center wall too). The livestream keeps a readable lower-third in
  the design's accent colours; verse slides, song/notes slides, stage
  view, timer overlay and blackout are unchanged. Slide-grid
  thumbnails show the design full-bleed with the slide title.
- Asset version `20261223-slide-designs`, service worker cache
  `church-presenter-v24`, build stamp "Build 2026-12-23 · slide
  designs".

## Update — timer overlay (Build 2026-12-23 · timer overlay)

Requested from screenshots of Stage view: when the timer comes on, the
clock time and the "On screen" text should not show — only the timer,
as an overlay on the backdrop display.

- **Countdown pill over the backdrop:** while the sermon timer is
  running, the countdown shows by itself in a corner pill over the
  Presentation and Center wall screens. The backdrop (and any verse or
  slide on it) stays visible underneath; no clock time and no
  "On screen" / now-next text appears on those displays.
- **Controls (Looks → Overlays):** "Timer overlay" toggle, on by
  default so it works as soon as the timer starts; Presentation /
  Center wall checkboxes (both on by default); corner choice (top
  right by default); size slider (60–200%). Settings persist
  (`cp.overlays`) and sync to outputs like the other overlays, over
  BroadcastChannel and the storage fallback, on the website, localhost
  and the double-clicked file.
- **Timer semantics respected:** pausing, stopping or resetting
  (changing the minutes) hides the pill; resuming brings it back;
  overtime shows as +m:ss in red, exactly like stage view. Stage view
  is unchanged (clock + timer + now/next). The livestream and the
  see-through lower thirds never get the countdown, and blackout
  still blacks out (the pill sits below the blackout layer).
- Saved overlay settings from older builds gain the timer defaults
  (on, both backdrop displays); malformed saved/synced timer and
  overlay values are repaired on load (`cleanOverlays`, `cleanTimer`)
  so they can never render as NaN or a stuck countdown.
- Asset version `20261223-timer-overlay`, service worker cache
  `church-presenter-v23`, build stamp "Build 2026-12-23 · timer
  overlay".

## Update — interface fixes (Build 2026-12-19 · interface fixes)

All 24 findings from the visual interface review (30 screenshots, desktop/
laptop/tablet + output windows) fixed; saved data, settings and behaviour
preserved — the default look only changes where it was broken.

- **Must-fix:** Bottom shade anchored to the bottom with a soft gradient
  (was shading the top with a hard edge; top shade checked too); song/text/
  notes slides get a translucent panel (verse-box colour, so themes and
  custom colours apply) so lyrics read on light/photo backdrops, with
  picture slides and the livestream lower-third unchanged; Outputs list is
  two-line rows (name/status/Open, then Shows/Display/Text size) with
  nothing truncated; list meta no longer overlaps titles (title shrinks
  with ellipsis, full name in tooltip); `[hidden]{display:none!important}`
  so "Choose a picture" only appears for picture slides; clock overlay on
  a soft pill above the verse panel, readable on bright backdrops.
- **Should-fix:** plan items are full-width left-aligned rows with a type
  chip, clear drag handle and "No items yet — tap + Add" placeholders
  (768px shrink-wrap fixed); slide thumbnails drop the repeated title and
  clamp lines with a fade, badges clear of text; header fits one row at
  desktop width (accent + listening-mode moved to the Transcript column,
  Start listening stays in the header) and ticker/alert share one toggle
  row; tab switches scroll the pane to the top; Shows collapses once a
  show is loaded (header names it, Export/Import are small header
  buttons) and the song library collapses too; shows/songs rows are
  fixed-height with 40px icon buttons; overlay sliders grey out when off
  with % value labels and a labelled clock-size slider, each overlay in a
  bordered row; preview tabs use short names (Center/Stream/Left/Right,
  full names in captions), verse controls + status pin to the centre
  column bottom on wide screens; one name per screen everywhere ("Center
  wall"), "Save show" wording aligned, short Bible version labels;
  livestream camera errors are plain words that auto-hide, and the camera
  picker is labelled "Camera".
- **Polish:** transcript box follows the theme and stage view stays dark;
  Bible tab shows "Now showing …" plus recent verses; Show announcement
  is the primary button with Save/template/New grouped smaller; Media
  Play/Stop disabled until media is loaded with a dashed "No video yet"
  placeholder; Settings option labels shortened, colour inputs are
  swatch-sized, and the look preview always shows a sample verse
  (preview only, never on the real screens); stage timer reads --:--
  until started; show-name placeholder fits; Black/Logo/Freeze/Following
  (and GO LIVE) show pressed states with `aria-pressed`; saved sermon
  points are validated on load (`cleanPoints`) so malformed data can
  never render "undefined"; small tap targets raised to at least 36px.
- Asset version `20261219-interface-fixes`, service worker cache
  `church-presenter-v22`, build stamp "Build 2026-12-19 · interface
  fixes".

## Update — overlays + announcement templates (Build 2026-12-19 · overlays + templates)

FreeShow-inspired features chosen by the user. Default behaviour is
unchanged: every overlay starts off and announcements without a design
render exactly as before.

- **Overlays (Looks tab):** Vignette, Clock (optional date, corner and
  size choices), Bottom shade, Top shade and Soft glow, each toggleable
  with a strength slider, drawn above the backdrop/media but below
  verse/slide text (pointer-events none, so previews stay clickable).
  Screen choices: presentation + center wall by default, livestream and
  stage view optional; the clock is not duplicated on stage view. The
  see-through lower-thirds output never gets overlays, and blackout
  still blacks out. Persisted (`cp.overlays`) and synced to outputs via
  BroadcastChannel + storage fallback; works from file:// and localhost.
- **Announcement templates (Notices tab):** Welcome, Offering, Prayer,
  Bible study, Youth service, Thanksgiving, Special programme,
  Birthday/celebration and blank/classic designs. Tapping one fills the
  form and selects the design (accent bar, glow, kicker, meta pills);
  saved announcements remember their design (`tpl`), AI announcements
  keep the selected design, plan announcement items can carry one, and
  slide-grid thumbnails show the template accent. **Save as my
  template** stores the operator's own design + wording
  (`cp.annTemplates`, deletable from the grid). Accents checked for
  contrast against the announcement panel in every theme.
- Asset version `20261219-overlays-templates`, service worker cache
  `church-presenter-v21`, build stamp "Build 2026-12-19 · overlays +
  templates".

## Update — presentation bundle (Build 2026-12-19 · presentation bundle)

User chose the full FreeShow-inspired presentation bundle: visual slide
grid, song library, and drag-and-drop service shows. Built on the existing
service plan; saved plans/settings migrate (plan data is validated/repaired
on load, item ids filled in) and verse paging, themes, media
delete/replace, launchers and output sync are unchanged.

- **Slide grid (Plan tab):** every slide of every item as a thumbnail,
  grouped and labelled by section/item, rendered over the current
  backdrop/theme (picture slides show their picture, verse slides show the
  reference and first verses). Tap a thumbnail to show that slide
  immediately; the current slide is outlined and marked `aria-current`;
  Prev/Next and Page Up/Down keep working; the grid redraws whenever the
  plan changes.
- **Song library (Plan tab):** save songs once (title + pasted lyrics),
  auto-split into slides by blank lines and `[Verse]`/`[Chorus]`/`[Bridge]`
  style labels (labels shown to the operator and on stage view, never as
  lyric text to the congregation). Search by title or lyric, tap to add to
  the show (Worship section), edit (copies already in the show update too),
  duplicate, delete with confirm. Persisted in localStorage; starts empty —
  no copyrighted lyrics bundled and nothing fetched online. Song slides
  page and auto-follow exactly like existing song items.
- **Drag-and-drop shows:** drag plan items between sections or whole
  sections to reorder, with ↑ ↓ buttons as the touch/keyboard fallback;
  the current slide stays current, order persists. Multiple named shows:
  save the current plan as a show, load/duplicate/rename/delete, new blank
  show, unsaved-changes confirmation before load/new/import, and
  export/import a show as a validated JSON file (picture-slide images stay
  in IndexedDB on the original computer and may need re-choosing elsewhere).
- Asset version `20261219-presentation-bundle`, service worker cache
  `church-presenter-v20`, build stamp "Build 2026-12-19 · presentation
  bundle".

## Update — Timer only screen removed (Build 2026-12-19 · media controls (2))

The "Timer only" screen mode and "Show timer on" picker added earlier
the same day were removed again at the user's request ("take it out,
we will circle back on it later"). A screen left set to Timer only
migrates back to what it showed before (or its default), so no screen
breaks. Asset version `20261219-media-controls-2`, service worker
cache `church-presenter-v19` — new values, not a revert, so browsers
that loaded the timer build actually receive the removal.

## Update — backdrop media delete/replace (Build 2026-12-19 · media controls)

User request (screenshot of the Looks tab, arrow on their added
"The secret place.jpg" tile): when media is added, be able to remove
or delete it at will, or replace it.

- **Controls on every user-added backdrop tile** (picture or looping
  video): always-visible **⇄ Replace** and **✕ Delete** buttons
  (top-right of the tile, touch-sized, keyboard accessible, labelled
  with the file name). Preset gradient tiles get no such controls,
  and the buttons never trigger backdrop selection.
- **Delete** removes the tile, its IndexedDB file and its saved-list
  entry, and revokes its object URL. Deleting the backdrop currently
  on screen asks for confirmation first, then falls back to a preset
  backdrop and syncs that to the outputs; deleting any other tile is
  immediate with a status message.
- **Replace** opens a picture/video picker and swaps the file in the
  same grid slot (same saved id, revision bumped so screens refresh
  even for a same-name file); if it was on screen, outputs update
  immediately. Cancelling changes nothing; a non-picture/video file
  is rejected with a status message (Add now validates the same way
  and reports skipped/too-big files like the media playlist does).
- **Persistence fixed along the way:** user backdrops were previously
  in-memory only and vanished on reload. They are now kept on the
  computer like the media playlist (IndexedDB `bg:<id>` + localStorage
  list), restored on load, and the backdrop that was on screen comes
  back too — so delete/replace genuinely stick across reloads.
- Media-tab playlist remove (✕) verified working and persistent; no
  change needed there.
- Asset version `20261219-media-controls`, service worker cache
  `church-presenter-v17`, build stamp "Build 2026-12-19 · media
  controls".

## Update — reliable updates (cache fix) + themes (Build 2026-12-19 · themes)

User report: the latest features were not showing on the published site
even though `main` contained them and Pages served the new `index.html` —
the browser/service-worker/HTTP caches were serving the previous build.
Also requested: a theme setting.

- **Updates show reliably:** asset URLs in `index.html` and Bible-data
  loads carry a `?v=20261219-themes` cache-busting version; the service
  worker cache is bumped to `church-presenter-v16` with a matching
  versioned precache list, precaches with `cache:'reload'` (never stores
  HTTP-cached stale files), and revalidates app files with
  `cache:'no-cache'` instead of trusting the host's `max-age=600`.
  The page registers the worker with `updateViaCache:'none'`, checks
  for updates on load, on tab-visible and hourly; `skipWaiting` +
  `clients.claim` (already present) activate it promptly. On takeover
  the control window shows an "update ready — Refresh now / Later"
  notice (output windows get a tip) — deliberately no forced reload,
  so screens never black out mid-service; a pure
  `updateNoticeDecision()` guard prevents first-install noise and
  repeat notices/reload loops. Offline behaviour is unchanged.
- **Build stamp:** "Build 2026-12-19 · themes" next to the title and at
  the bottom of Settings, so the operator can confirm the latest build.
- **Themes (Settings → Theme):** Original dark (default, unchanged
  look), Light morning, Midnight blue, Royal purple, Warm gold —
  swatch buttons with `aria-pressed`, live preview. Implemented with
  CSS variables (`<html data-theme>`) for the control window plus
  theme accent/verse-box/verse-text defaults and a matching backdrop
  preset for the screens (four presets appended, existing indices
  stable). The operator's own verse text/box/title colours still win;
  the livestream verse panel uses the theme box/text colours, which
  stay high-contrast (light theme: dark text on a near-white panel).
  Persisted (`cp.theme`), synced to outputs via BroadcastChannel +
  storage fallback, works from `file://` and localhost. "Reset to the
  original look" also resets the theme.

## Update — bigger scripture, verse-by-verse paging, size/position controls

User request: verses bigger and readable on the center and other screens
(except the livestream); a range like Romans 2:3-6 should show verse by
verse (at most 2 on screen) advancing as the preacher reads, instead of
squeezing all verses on at once; controls to increase/reduce scripture
size and to position the scripture.

- **Paging:** every range is split into pages of at most 2 verses
  (`versePageOf`, page references precomputed in `makeVerse` so output
  windows need no Bible data). The on-screen reference shows the verses
  currently displayed (e.g. "Romans 2:3–4" then "Romans 2:5–6") with a
  discreet "1 / 2" indicator; the control bar shows the same plus
  **Verses ◀ ▶** buttons. New references and history items start at
  page 1; dual-version side-by-side pages both versions together and
  "(not in the ASV)" labelling is kept per page.
- **Advancing:** while listening, the reading tracker now works per page
  with tolerant matching (stemming, thee/thou/hath synonyms, one-letter
  recognition slips, progress-to-end-of-page), so reaching the end of a
  page advances to the next after a short pause; unrelated speech does
  not advance, and the backdrop only returns after the final page is
  read. The "go back after" timer likewise moves an unread page on
  instead of clearing mid-range. Manual control needs no mic/internet:
  Verses buttons, Page Up/Page Down, arrow keys (page through the range
  first, then neighbouring verses), clicking the verse in the big
  preview, and the spoken "next verse"/"go back" commands. No
  timer-based page advance by default.
- **Bigger text:** center/presentation scripture now uses a wide panel
  (86% of screen width when centred, 92% dual-version) with a much
  larger base size (11.5% of screen height vs 8.5% before, before
  auto-fit), shrinking only as far as a long verse needs — a wrap
  simulation at 1920×1080 estimates ~116px for John 3:16 (was ~73px),
  ~83px for Romans 2:3-4 (was ~50px) and ~58px even for Esther 8:9,
  the longest verse (was ~36px). The center screen shows the verse in
  the same big panel instead of the old top strip (the backdrop-screen
  toggle still controls whether it shows there). Livestream/overlay
  sizing and placement are unchanged. Stage view verse text is bigger
  and shows the current page.
- **Size/position controls (Settings → "Scripture size and
  position"):** 60–200% scripture size slider, left/middle/right,
  top/middle/bottom, fine move left/right and up/down sliders, and a
  reset button — plain-language labels, keyboard accessible, live
  preview, persisted (`cp.scripture`) and synced to outputs via
  BroadcastChannel and the storage fallback. They multiply with the
  overall A−/A+ size and each output's Aa size (stated in the UI) and
  never affect the livestream. The old left/right/bottom verse-position
  setting is migrated into the new controls; the old position dropdown
  in the control bar is replaced by the verse-page controls.
- Service worker cache bumped to `church-presenter-v15`. Docs updated
  (`START-HERE.txt`, README).
- Tests: `node tests/run-tests.mjs` **132 passed, 0 failed** (new paging/
  settings unit checks using the real functions from app.js). Functional
  jsdom tests: **39 passed, 0 failed** — Romans 2:3-6 paging/labels/
  indicator, manual buttons, PageUp/PageDown, arrows paging then
  neighbouring verse, 5 verses = 3 pages, single verse, reset on new
  reference, simulated reading auto-advancing page 1→2 (unrelated
  speech does not), final page returning to backdrop, size/position
  persistence + CSS vars/classes + synced state, livestream `--vts`
  unchanged, reset, dual-version paging with honest ASV labelling, and
  an output window receiving page 2 + position via storage sync.
  Layout itself cannot be visually verified here (jsdom has no layout);
  computed classes/CSS variables and the wrap simulation above are the
  evidence for size/fit — worth a look on the real projector.

## Update — microphone and output sync work locally (launchers + storage sync)

Goal: run the full app on the church computer without depending on the
published website.

- **One-click local launchers** serve the folder at `http://localhost:8765`
  (localhost only, never the network) and open the browser, where microphone
  listening, output-window sync, camera, OBS and AI all work:
  `START-WINDOWS.bat` (Python if installed — avoiding the Microsoft Store
  stub — otherwise the bundled `server.ps1`), `START-MAC.command` and
  `START-LINUX.sh` (both `python3`, executable bit set). Port 8765 is checked
  first; if it is already in use the launcher says so plainly and suggests
  opening the address in case another copy is already running. The console
  window stays open with instructions to close it when finished.
- **`server.ps1`** is a bundled PowerShell static-file server: `HttpListener`
  bound to `http://localhost:8765/` only, correct MIME types
  (html/css/js/mjs/json/txt/images/video/audio/fonts), path-traversal
  protection, no directory listing (folders map to `index.html`), and a
  `TcpListener` fallback on 127.0.0.1 if http.sys refuses (some Windows
  setups need an admin URL reservation for HttpListener). The `.bat` invokes
  it with `-ExecutionPolicy Bypass` for that one run only.
- **Output sync fallback:** besides BroadcastChannel (still primary on
  https/localhost, and the only path that can carry video/background/logo
  Files), the control window now also writes a JSON copy of the shared state
  to `localStorage` (`cp.sync.state`) and output windows apply it on
  `storage` events; output hellos/presence likewise go through
  `cp.sync.hello`. This gives output windows opened from the same local
  folder the best chance of following the control window on `file://`.
  The stored copy drops File/Blob objects (preset backdrop, no media/logo/
  slide picture), a per-send nonce stops it overwriting the richer
  BroadcastChannel state, stored state older than 2 minutes is ignored on
  load (hello fetches a fresh copy), and all storage access is guarded.
- **Microphone UX:** pressing Start listening on `file://` now explains
  plainly and names the launcher instead of failing cryptically;
  `not-allowed`/`service-not-allowed`, `network` and `audio-capture`
  errors each get a clear, actionable message, and listening stops instead
  of restart-looping. The `file://` status note, output-window tip, GO LIVE
  note and AI error all point to the launcher by name.
- **Docs:** `START-HERE.txt` rewritten around three ways to run it
  (launcher = full local app, double-click `index.html` = core,
  https = full), with a clear warning that settings/keys/plan are
  remembered **per address** (localhost vs file vs website). README updated
  to match.
- Tests: syntax checks pass; `node tests/run-tests.mjs` **110 passed,
  0 failed** (new static checks for sync fallback, mic messages and
  launchers). Functional jsdom tests with two windows sharing storage
  events and BroadcastChannel removed: **16 passed, 0 failed** — file://
  boot + launcher status, mic-on-file message without starting recognition,
  output picking up stored state, hello/presence via storage, live verse
  and blackout changes following via storage events, no echo loop, stale
  state ignored, and localhost mic start with mocked `network` /
  `not-allowed` errors. The Linux launcher was run for real: browser-open
  invoked, index/app.js/kjv.js/css served 200 with correct MIME types,
  bound to 127.0.0.1 only (LAN address refused), `../../etc/passwd`
  returns 404, and a second instance exits with the plain port-in-use
  message. `server.ps1` could not be executed here (no PowerShell in this
  environment); it was carefully reviewed instead — see limitations.

## Update — works when double-clicked from a local folder (file://)

The first fixed zip still left every button dead if `index.html` was opened
from the unzipped folder: browsers block module scripts and `fetch()` on
`file://` pages, so `js/app.js` never ran and the Bible JSON never loaded.
Fixed without breaking the https version:

- `index.html` now loads `js/parser.js` and `js/app.js` as classic deferred
  scripts (app.js had no module-only syntax; the dynamic `import()` of the
  Anthropic SDK remains and is handled — see below).
- Bible data moved from `data/<version>.json` to `data/<version>.js`, each
  assigning the same text to `window.CP_BIBLE_DATA.<VERSION>`, loaded on
  demand with a plain script tag (`loadBibleData()`), which works identically
  from a local folder and from https. The `.json` files were removed rather
  than duplicated, so the download stays the same size (~21 MB / ~6 MB zip)
  instead of doubling. Service worker cache bumped to `church-presenter-v14`,
  precaching `data/kjv.js`; other versions still runtime-cache after first
  online use on the website.
- If the Bible text fails to load, init no longer returns early: every button
  is wired, verse actions explain the problem in the status line (on
  `file://`: keep the unzipped folder together), and switching to a version
  that does load recovers verse search.
- `file://` limits are stated in the app instead of failing silently: a
  status note on open, output windows warn they may not follow the control
  window (each local file is an opaque origin, so BroadcastChannel sync is
  not guaranteed), AI features explain they need https/localhost (the SDK is
  a module and cannot load from `file://`), microphone/camera errors point
  to the website, and OBS auth fails with a clear message if
  `crypto.subtle` is unavailable. Service workers cannot register on
  `file://` at all (the local copy does not need one — the files are
  already on disk). Settings storage on `file://` is browser-dependent
  (Chrome/Edge keep it per file path; moving the folder can reset it).
- New `START-HERE.txt`: unzip first, double-click `index.html` for core use,
  what still needs the https site, and brief optional local-server
  instructions for Windows/Mac. README updated to match.

Tests for this update: `node --check` on `js/app.js`, `js/parser.js`,
`sw.js`, `data/kjv.js`, `data/asv.js` — pass. `node tests/run-tests.mjs` —
**92 passed, 0 failed** (data integrity from the new `.js` wrappers, no
duplicate `.json`, parser, service-worker simulation with `.js` data files,
classic-script/file:// static checks). Functional DOM tests (jsdom 24,
`file://` URL, subresources served from disk, `fetch` blocked, no module
execution): **32 passed, 0 failed, zero page errors** — file:// boot with
limits status, tab buttons, "2nd Timothy 3:16" / John 3:16 / word search,
ASV switch with "(not in the ASV)", announcement + inert XSS, output
add/rename/delete, text-size setting, Black button; missing-KJV scenario
(buttons still wired, clear status, announcement works, version switch
recovers search); file:// output window renders with sync warning; and an
http-served regression run (search, YLT switch, settings persistence).
Not tested in a real browser: actual Chrome/Edge `file://` behaviour
(localStorage per file path, microphone/camera permissions, BroadcastChannel
between local-file windows) is browser-dependent as noted above; jsdom
blocks localStorage on `file://`, so persistence was asserted on http.

## Fixes

### M2 — Ordinal numbered books misparsed (`js/parser.js`)
- `normalize()` now strips `1st/2nd/3rd` ordinals **before** splitting digit/letter,
  so "2nd Timothy" and "3rd John" keep their number in both spoken and typed paths
  (previously spoken detected nothing and typed silently showed the wrong book,
  e.g. 1 Timothy).
- "first/second/third" now also work before common abbreviations
  (e.g. "second Tim", "third Jn").
- A number before a non-numbered book ("2nd Genesis", "3rd Timothy") no longer
  guesses: it produces no reference instead of the wrong book.

### M3 — Empty verses silently replaced with KJV (`js/app.js`)
- Verses genuinely absent from ASV/BBE/NHEB now display `(not in the ASV)`
  (etc.) under that version's label, in both single and side-by-side modes.
  No other version's words are substituted.

### M4 — Offline / service worker (`sw.js`, `js/app.js`, `index.html`, `README.md`)
- Cache bumped to `church-presenter-v13` (later v14, see update above); install caches files individually so one
  missing file cannot kill the whole install.
- Offline fallback to `index.html` now applies only to page navigations. An
  uncached data file returns a clear 503 instead of HTML that failed JSON parsing.
- Other Bible versions are still not precached (they are ~4 MB each), but are
  runtime-cached the first time they are opened online, as before.
- `loadVersion()` checks HTTP status and data shape, and the error message is
  accurate: offline it says the version is not saved on this computer yet and to
  open it once while online; the on-screen version is named as still showing.
- The in-app offline hint and README now state this honestly (app + KJV offline;
  each other version after first online use; AI features need internet).
- `loadBible()` checks `r.ok`, uses the real content length for progress, and
  falls back if streaming reads are unavailable.

### M1 — Secrets / test hooks (`js/app.js`, `index.html`, `README.md`)
- Removed all production `window.__cp`, `window.__cpVer` and `window.__cpHooks`
  hooks; internal callers now call `versionRequest` / `follow` /
  `translateCaption` directly.
- Storage keys are unchanged, so existing saved settings, API key and OBS
  password carry over with no migration.
- In-app hints and a new README "Keys and passwords" section document the
  residual risk plainly: key/password are in unencrypted browser local storage,
  AI calls go directly from the browser, so use a restricted low-spend key and a
  dedicated OBS password on shared computers, keep OBS on localhost, and host on
  a dedicated origin.
- Stored output IDs are sanitised on load (they are interpolated into HTML
  attributes/element IDs), repairing anything unexpected from storage.

### M5 — AI announcement robustness (`js/app.js`)
- If an AI update is requested while one is in flight, it is rescheduled and run
  afterwards (forced, if new words arrived) instead of being dropped.
- SDK-load failure is caught in both announcement slides and caption translation
  and shown as a user-visible status instead of an unhandled rejection.
- Model and beta names are centralised in `CLAUDE_MODEL` / `CLAUDE_BETAS`
  constants (one place to update if Anthropic renames them).
- Announcement transcript buffer is capped (last 8,000 characters).

### Low fixes (`js/app.js`, `index.html`, `README.md`)
- Sermon points preserve the speaker's capitalisation ("Trust God", not
  "Trust god"); God/Jesus/Christ/Bible are capitalised even if recognition
  lowercases them.
- `/` shortcut switches to the Bible tab before focusing the search box.
- OBS WebSocket messages are parsed defensively (bad JSON/shape ignored, auth
  fields type-checked), request timeouts clean up their waiter, and the OBS
  address must be a `ws:`/`wss:` URL.
- Output-window click-to-fullscreen no longer fires when clicking the camera
  picker or other controls.
- Accessibility: library tabs and output picker have `role="tab"` /
  `aria-selected` with tabpanel wiring; verse search, previous/next, and
  output Open/full-screen/remove buttons have labels.
- README: fixed the stale "Open livestream for OBS" step, completed the file
  list, added offline and keys/passwords sections, and noted that no licence
  has been chosen yet.

## Files changed
- `js/parser.js`, `js/app.js`, `sw.js`, `index.html`, `README.md` (edited)
- `tests/run-tests.mjs` (new, dependency-free), `CHANGES.md` (new)
- Bible data, CSS and the vendored SDK are untouched.

## Tests run
- `node --check` on `js/app.js`, `js/parser.js`, `sw.js` — pass.
- `node tests/run-tests.mjs` — **74 passed, 0 failed**: Bible data integrity for
  all five versions (66 books / 1,189 chapters, known empty-verse counts, spot
  checks), 29 parser cases (ordinal books spoken+typed, wrong-book guards,
  ordinary references, everyday-speech false positives), a service-worker
  simulation (precache contents, runtime caching, offline 503 for uncached
  version JSON, navigation fallback, offline KJV), and static regression checks
  (no `__cp` hooks, single model constant, honest verse labelling, ARIA, docs).
- Functional DOM tests (jsdom, app injected as a classic script, fetch served
  from disk, simulated SpeechRecognition): **25 passed, 0 failed, zero page
  errors** — console load, typed "2nd Timothy"/"3rd John", John 3:16, `/`
  shortcut tab switching, ASV switch with "(not in the ASV)" and no KJV text,
  announcement display with inert XSS payload, output add/rename/delete,
  settings persistence across a simulated reload, sermon-point capitalisation
  from simulated speech, spoken "2nd Timothy chapter 3 verse 16", and an
  output window rendering.

## Remaining known limitations
- **Secrets storage:** with no backend, the Claude API key and OBS password
  remain in unencrypted browser local storage and AI calls are made directly
  from the browser. This is documented, not eliminated; a backend proxy would
  be needed to remove the risk.
- **Licence:** none added, deliberately. The owner should choose one before
  other churches reuse/fork the code.
- **Not tested live:** real microphone speech recognition, multi-display
  placement, real camera, real OBS/YouTube/Facebook, and real AI calls (no real
  keys/accounts used). Layout/painting could not be visually verified in this
  environment (jsdom does not lay out); CSS was not changed.
- Other review lows were left alone to avoid large refactors: re-render churn /
  object-URL and ResizeObserver leaks, 21 MB repo weight and web fonts,
  BroadcastChannel same-origin trust, and NHEB's extra verses (3 John 15,
  Revelation 12:18) remaining unreachable via the KJV-bounded parser.
