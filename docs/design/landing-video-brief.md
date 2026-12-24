# BYTAN landing page: design and motion reference

One file with everything needed to make motion videos, ads and demo clips that look like the
landing page at https://bytan.javazhan.tech. Sections 1 to 9 describe what is actually built
(values copied from the code, merged in PR #156). Section 10 is a set of suggestions for video and
is marked as such.

Source of every value: `frontend/src/index.css`, `frontend/src/features/landing/`,
`frontend/src/features/boot-intro/`, `frontend/src/features/auth/AuthPage.tsx`.

---

## 1. The idea in one line

**"Registration week, untangled."** A tangled line straightens out and ends in a check mark. The
same picture is the logo (a loop that resolves into a check), the hero headline (letters fall into
place, a coil unwinds into a straight line with a check) and the product story (a messy week with a
clash and a locked course becomes a clean week).

Everything in a video should repeat this move: **mess → one sentence to the assistant → order**.

Tone of voice: short, plain, factual. No exclamation marks, no hype words. The assistant speaks in
the first person and says exactly what it did.

## 2. What may and may not be claimed

These are product facts. A video that contradicts them is wrong, not just off-brand.

| Say | Never say or show |
|---|---|
| BYTAN reads your SDU record (profile, study plan, transcript), read-only | BYTAN registers you, enrolls you, or submits anything to the SDU portal |
| It explains why a course is locked | The AI "decides" eligibility |
| It builds a timetable with no clashes | Guaranteed seats, guaranteed registration |
| You register in the SDU portal yourself | Any SDU logo, or wording that implies SDU made or endorses it |
| Fixed rules decide, the assistant explains | Real student names, IDs or grades |
| It speaks English, Russian and Kazakh | |

Required small print when the sample week is on screen: **"Sample data"**.
Footer lines used on the site: "Intelligent Course Registration Assistant, INF 451 course project,
team BYTAN" and "Not affiliated with the SDU registration portal".

## 3. Colour

### Brand (dark scenes: intro, hero, closing, sign-in panel)

| Role | Hex | Token |
|---|---|---|
| Brand background | `#18042F` | `--color-brand`, `--color-intro-bg` |
| Logo purple, primary button | `#773AE2` | `--color-intro-mark`, `--color-accent` |
| Logo cyan (the check) | `#26C2FA` | `--color-intro-check` |
| Glow purple, button hover | `#8839EF` | `--color-intro-glow` |
| Text on dark | `#F6F3FC` | `--color-intro-fg` |
| Secondary text on dark, grid lines | `#C7BBE2` | `--color-intro-line` |
| Coil line in the headline | `#B78CFF` | `--color-intro-tip-mid` |
| Brightest highlight | `#F1E9FF` | `--color-intro-tip` |

### Product (light scenes: plan card, story, playground, FAQ)

| Role | Hex |
|---|---|
| Page background | `#F6F6F9` |
| Card surface | `#FFFFFF` |
| Muted fill (chat bubble, locked block) | `#F1F0F5` |
| Hairlines | `#E4E2EC`, lighter `#EEEDF3`, stronger `#DCDAE5` |
| Text | `#17141F` |
| Secondary text | `#4A4657` |
| Muted text | `#5F5B6B` |
| Faint text (time labels, thinking dots) | `#9A96A8` |
| Accent | `#773AE2`, hover `#5B24C2` |
| Success | text `#2F7D3A` on `#EBF6E7` |
| Danger (clash) | border `#B42318`, text `#8C1D13` on `#FDECEC` |

### Course colours (fill / stripe / text)

| Tone | Course in the sample week | Fill | Stripe | Text |
|---|---|---|---|---|
| c1 purple | INF 351 Software Engineering | `#EFE7FD` | `#773AE2` | `#3B1A78` |
| c2 blue | INF 264 Databases | `#E3F6FE` | `#1593C6` | `#0B4A66` |
| c3 amber | MAT 271 Probability | `#FDF1DE` | `#C77A0A` | `#6B3F00` |
| c4 green | INF 372 Computer Networks | `#E6F4EA` | `#2F7D3A` | `#1C4D24` |
| c5 grey | INF 395 Machine Learning (locked) | `#F1F0F5` | `#6B6778` | `#17141F` |

Proportions on a dark scene: roughly 80 % `#18042F`, 15 % light text, 5 % purple and cyan. Cyan is
only ever the check mark and the focus ring. Do not use it for text or large areas.

## 4. Type

| Use | Font | Settings |
|---|---|---|
| Headlines on public pages | **Unbounded** (variable, 200 to 900) | weight 600 for the hero and closing, 500 for section titles; letter-spacing −0.04em (hero) / −0.03em (sections); line-height 1.0 to 1.18 |
| Wordmark "BYTAN" | **Fraunces** (variable) | weight 400, letter-spacing 0.14em, optical size 18, line-height 1, all caps |
| Body, UI, chat | **Inter** | 400 / 500 / 600; body 15 to 19px, line-height 1.6 |
| Numbers | Inter with tabular figures | times are always `08:30`, `10:30` |

Sizes on a 1440px desktop: hero headline 88px (`clamp(3.5rem, 7.1vw, 5.5rem)`), closing headline
48px, section titles 30px, hero paragraph 19px, body 17px, card text 11 to 13px.

Files: `frontend/public/fonts/unbounded-latin-var.woff2`, `frontend/public/fonts/fraunces-latin-var.woff2`.
Both fonts and Inter are under the SIL Open Font License, so they can be used in video. The bundled
Unbounded file is the Latin subset only: for Russian or Kazakh titles download the full family from
Google Fonts (it has Cyrillic). Fraunces has no Cyrillic, which is fine because it is used only for
the word "BYTAN".

## 5. Logo

- Files: `frontend/public/brand/bytan-mark.svg` (mark only, transparent, viewBox `240 395 544 232`)
  and `frontend/public/brand/bytan-logo.svg` (1024×1024 app icon on `#18042F`).
- The mark: a purple `#773AE2` loop that runs into a wave and ends in a cyan `#26C2FA` check.
- Lockup: mark, then the word "BYTAN" in Fraunces to its right. In the nav the mark is 22px high and
  the word is 20px; the gap is 10px. Keep that ratio (mark height ≈ 1.1 × the word's font size).
- Never recolour the mark, never put it on a busy photo, never stretch it. It works on `#18042F`
  and on white.

For a draw-on animation the mark is split into three shapes (viewBox `248 405 525 210`), exactly as
the boot intro and the closing scene use them. They are in
`frontend/src/features/boot-intro/markPaths.ts` as `LOOP_PATH`, `WAVE_PATH` (both purple) and
`CHECK_PATH` (cyan). Draw order: loop, wave, then the check pops.

## 6. Motion language

### Easings

| Name | Curve | Used for |
|---|---|---|
| out | `cubic-bezier(0.23, 1, 0.32, 1)` | anything appearing: rises, pops, words |
| move | `cubic-bezier(0.77, 0, 0.175, 1)` | things travelling: timetable blocks, the coil drawing |
| intro draw | `cubic-bezier(0.62, 0.02, 0.22, 1)` | the logo drawing itself |
| intro fluid | `cubic-bezier(0.32, 0.72, 0, 1)` | the logo flying to the nav |

### Building blocks

| Move | What happens | Duration |
|---|---|---|
| rise | fade in + 8px up | 250ms, out |
| rise-far (hero) | fade in + 28px up | 800ms, out |
| untangle (hero letters) | each letter starts shifted up to ±16px / ±22px, rotated up to ±30°, blurred 6px, transparent, and settles | 900ms, out, 45ms stagger |
| draw | a line draws from start to end (stroke dash) | 1700ms, move (hero coil) |
| pop | scale 0.4 → 1 + fade | 400ms, out |
| word | one word fades in from a 2px blur | 180ms, out |
| swap | text changes: scale 0.8 → 1, blur 4px → 0 | 180ms, out |
| land (blocks appear) | scale 0.96 → 1 + fade, 60ms stagger | 200ms, out |
| glide (blocks move) | block slides to its new slot, 35ms stagger | 700ms, move |
| colour change | clash red ↔ course colour, status bar | 500ms |
| caret | 2px wide purple bar, blinks | 1s, hard steps |
| thinking dots | three 6px dots bob 4px, 160ms apart | 1.6s loop |
| glow drift | background glow moves 3 % / −4 % and scales to 1.08, back and forth | 16s, ease-in-out |
| press | button scales to 0.97 | 150ms |

Rules: one strong entrance per scene, everything else supports it. Nothing bounces or overshoots.
Things appear fast (≤ 250ms) and travel slower (700ms). Blur is used only on entering text.

## 7. The page, scene by scene

### 7.1 Boot intro (first visit, about 3 seconds)

Full-screen `#18042F`. A faint 64px grid fades to the edges, a soft purple glow sits in the centre,
a thin network of lines and dots draws behind. The mark is 400px wide in the centre; the word
"BYTAN" (60px Fraunces) sits 36px under it.

Design timeline in ms (the first-visit version plays 1.5× slower, so multiply by 1.5):

| ms | Event |
|---|---|
| 100 to 600 | glow fades in |
| 150 to 800 | the purple line draws (loop, then wave), a bright tip leads it |
| 350 to 850 | background network lines and cells draw |
| 700 to 900 | the two arms of the check draw |
| 880 to 1180 | the check pops in cyan, a ring expands from it (900 to 1200) |
| 950 to 1170 | a light pulse runs along the line |
| 1000 to 1420 | the word "BYTAN" appears |
| 950 to 1400 | the network fades out |
| 1450 | handoff: the mark and the word fly to their place in the nav (560ms, fluid), the overlay fades (≈ 230ms) |

On a first visit that is: handoff at about 2.2s, landing at about 3.0s. Then the hero starts.

### 7.2 Nav

A floating pill, 12px from the top, centred. Background `#18042F`, 1px border of `#C7BBE2` at 15 %,
soft shadow `0 8px 32px` in the brand colour at 60 %. Left: mark + "BYTAN". Middle: "How it works",
"Try it", "FAQ" (14px, `#C7BBE2`; the current section gets a 10 % white pill and white text). Right:
a 40px-high purple pill button "Start planning".

### 7.3 Hero

Full viewport, `#18042F`. Two background layers: the drifting glow (purple at top-left 18 % / 22 %,
cyan at bottom-right 88 % / 78 %, cyan at 26 % strength) and a 72px grid in `#C7BBE2` at 10 %,
masked to an ellipse so it fades out.

Copy:

> **Registration week,**
> **untangled.** ⟿✓
>
> BYTAN reads your SDU record, explains why a course is locked and builds a timetable with no
> clashes. You register in the SDU portal yourself.
>
> [ Start planning → ]   See how it works ⌄
>
> Sign in with your SDU Platform account

The headline runs across the full width. After "untangled." a line continues on the same baseline:
it starts as a tight coil and unwinds into a straight line that ends in a cyan check. The line is
8px thick, `#B78CFF`, with a 10px purple glow. Its shape: `x = a·θ − b·sin θ`, `y = −b·cos θ`, nine
turns, with the radius `b` falling from 38 to 0 over the first 80 % of the length.

Right side: the plan card (7.4), tilted in 3D (`perspective 1400px, rotateY −10°, rotateX 4°`) with a
purple glow behind it (`#8839EF` at 35 %, heavily blurred) and a shadow `0 24px 64px` at 18 %.

Hero timeline, counted from the moment the intro lands:

| ms | Event |
|---|---|
| 0 | "Registration week," rises (800ms) |
| 350 to 1655 | the ten letters of "untangled." fall into place, 45ms apart, 900ms each |
| 450 | paragraph rises |
| 550 | buttons rise |
| 600 | plan card rises |
| 650 | "Sign in with your SDU Platform account" rises |
| 700 to 2400 | the coil draws and unwinds |
| 2300 | the cyan check pops (400ms) |

When the visitor scrolls, the hero text drifts up 32px and fades to 15 %, the card loses its tilt
and glow over 700ms and becomes flat: the product takes over from the poster.

### 7.4 The plan card and the week

White card, 16px radius, 1px `#E4E2EC` border, 20px padding. Header: **"Fall semester"** left,
"Sample data" right. Then the week grid, then a status bar (36px high, 8px radius, icon + text).

Week grid: columns Mon to Fri, rows `08:30 09:30 10:30 11:30 12:30 13:30 14:30` (one row per hour,
36 to 46px high). Hairline grid in `#EEEDF3`. A class block fills one column and one or two rows,
6px radius, with the course code in semibold and, on desktop, the title under it.

- **Lecture** (2 rows): filled with the course fill colour, 3px stripe on the left.
- **Practice** (1 row): white with a 1.5px outline and the 3px stripe.
- **Clash**: 1.5px `#B42318` border, `#FDECEC` fill, label "⚠ Clash".
- **Locked**: dashed `#DCDAE5` border, `#F1F0F5` fill, grey text, label "🔒 Locked".
- **Free day**: the whole column becomes a dashed green panel with the word "Free" (fades in 450ms
  after the classes leave).

The six states of the week (day and start time; lectures last two hours, practices one):

| Block | 1. By hand | 2. Swapped | 3. No clash | 4. Both wishes |
|---|---|---|---|---|
| INF 351 SE lecture | Mon 08:30 | Mon 08:30 | Mon 08:30 | Mon 10:30 |
| INF 351 SE practice | Wed 12:30 | Wed 12:30 | Wed 12:30 | Wed 12:30 |
| INF 264 DB lecture | **Tue 09:30** | **Tue 09:30** | Tue 09:30 | Tue 10:30 |
| INF 264 DB practice | Fri 13:30 | Fri 13:30 | Fri 13:30 | Tue 12:30 |
| INF 372 Networks lecture | **Tue 10:30** | **Tue 10:30** | Thu 11:30 | Thu 12:30 |
| INF 372 Networks practice | Fri 08:30 | Fri 08:30 | Fri 08:30 | Mon 12:30 |
| INF 395 ML lecture (locked) | Thu 09:30 | removed | | |
| MAT 271 Probability lecture | | Thu 09:30 | Thu 09:30 | Thu 10:30 |
| MAT 271 Probability practice | | Wed 09:30 | Wed 09:30 | Wed 10:30 |

Bold = the clash (both lectures cover Tuesday 10:30 to 11:30). In state 4 Friday is empty and
nothing starts before 10:30. Two more states exist for the playground: "Friday free only"
(Networks practice Mon 10:30, DB practice Tue 11:30, the rest as state 3) and "late start only"
(as state 4 but DB practice Fri 11:30 and Networks practice Fri 10:30).

### 7.5 The scroll story ("How it works")

Left: a chat that plays by itself. Right: the plan card, pinned. Each step plays in a fixed order:
**the question types → the assistant thinks → the answer streams word by word → only then the week
changes and the status bar updates.** That order is the core of every product demo.

Playback speed: one character per 24ms, thinking pause 576ms (three bobbing dots), one word per
48ms, then a 240ms hold before the week moves (blocks glide for 700ms).

The user bubble is right-aligned, `#F1F0F5`, radius 14px with a 4px bottom-right corner. The
assistant's row has a 28px `#18042F` rounded square with the mark in it, then plain text.

| # | Title (Unbounded, 30px) | Student types | BYTAN answers | Week after | Status bar | Length |
|---|---|---|---|---|---|---|
| 1 | Registration week, done by hand | (no chat) Body: "You pick sections one by one. Two of them land on the same Tuesday slot, and one course is a grey row with no reason given." | | state 1 | red: "One clash, one locked course" | |
| 2 | Ask why a course is locked | Why can’t I take Machine Learning? | INF 395 needs MAT 271 Probability, and it is not in your transcript yet. | state 1 | red, lock icon: "INF 395 is locked: MAT 271 is missing" | 2.3s |
| 3 | Change the plan in a sentence | Swap it for Probability then. | Done. MAT 271 takes its place: the lecture on Thursday, the practice on Wednesday. | state 2 | red: "One clash left on Tuesday" | 2.2s |
| 4 | Let it find the clashes | Build me a timetable without clashes. | Databases and Computer Networks both sat on Tuesday at 10:30. I moved the Networks lecture to Thursday. Nothing overlaps now. | state 3 | green: "No clashes" | 2.7s |
| 5 | Say what kind of week you want | Keep Friday free. Nothing before 10:30. | Done. Friday is empty and every day starts at 10:30 or later. | state 4 | green: "No clashes, Friday free, first class 10:30" | 2.3s |
| 6 | Save it, then register yourself | Save this one. | Saved. You enroll in the SDU portal yourself; I never do it for you. | state 4 | purple: "Saved. You enroll in SDU yourself." | 1.8s |

Step 2 also shows a small table under the answer: `MAT 271 Probability — Missing` (red) and
`INF 251 Data Structures — Passed, B` (green). After step 6 the "Start planning" button appears.

"Length" is chat only; add 0.7s for the blocks to move. The whole story at reading speed is about
25 to 30 seconds.

### 7.6 Playground ("Try it")

Background `#F6F6F9`. Title **"Now you try"**. Text: "Switch a wish on and the same eight classes
find new slots. In BYTAN you type a wish or tap it, and every variant it offers is free of clashes."
Two switches: **"Keep Friday free"** and **"Nothing before 10:30"** (off = outlined, on = purple
with a check). Three big numbers in Unbounded that swap when a switch flips:

| Wishes on | days on campus | first class | free periods between classes |
|---|---|---|---|
| none | 5 | 08:30 | 6 |
| Friday free | 4 | 08:30 | 2 |
| Nothing before 10:30 | 5 | 10:30 | 1 |
| both | 4 | 10:30 | 1 |

### 7.7 Trust section

Title **"Fixed rules decide. The assistant explains."** Text: "Whether you can take a course and
whether two sections clash is computed by rules you can check. A language model never guesses it,
and BYTAN never submits a registration for you." Three green checks:

- No automatic registration
- The same rules give the same answer every time
- No personal data in AI prompts

### 7.8 FAQ

| Question | Answer |
|---|---|
| Does BYTAN register me for courses? | No. It builds and saves a plan. You enroll in the SDU portal yourself. |
| Where does my data come from? | From your own SDU account. You sign in with SDU Platform and BYTAN reads your study plan and transcript. |
| Can the AI get eligibility wrong? | Eligibility, prerequisites and conflicts are computed by fixed rules. The assistant explains the result; it does not decide it. |
| Which languages does it speak? | English, Russian and Kazakh. |

### 7.9 Closing scene

Back to `#18042F`, centred. The logo draws itself as the section scrolls into view (the purple
loop and wave wipe in from left to right, then the cyan check pops). Under it, Unbounded 48px:
**"Ready for registration week?"**, the "Start planning →" button with its purple glow, and "Sign in
with your SDU Platform account".

### 7.10 Sign-in page

Split screen. Left (a little wider): the brand panel with the same glow and grid, the lockup at the
top, the headline **"Your semester, without the clashes."** (Unbounded 40px) and the plan card
cycling through states 1 → 2 → 3 → 4 → 4 (saved), one every 2.8s. Small print: "The week above is
sample data. Yours comes from your SDU record." Right: white, "Sign in to BYTAN", "Use your SDU
Platform account. BYTAN builds your plan from your own record.", a purple button **"Continue with
SDU Platform"** (52px high, 12px radius, graduation cap icon, purple glow), and three facts:

- You enter your password on SDU Platform. BYTAN never sees it.
- Access is read-only: your profile, study plan and transcript.
- Nothing is ever submitted to the registration portal for you.

The three facts are shown only when SDU is the single sign-in method. Production currently also
allows email accounts, so the live page shows an email form and "Create account / Sign in" tabs
under the SDU button instead. For a video, the SDU-only version above is the cleaner one to draw.

## 8. Components at a glance

| Component | Spec |
|---|---|
| Primary button | pill, 52px high, 28px side padding, `#773AE2`, white Inter 500, arrow icon on the right; on dark it has a glow `0 0 40px -8px #8839EF` and turns `#8839EF` on hover |
| Compact button (nav) | pill, 40px high, 16px padding, 15px text, no icon |
| Card | white, 16px radius, 1px `#E4E2EC` border, 20px padding |
| Status bar | 36px high, 8px radius, 13px Inter 500, icon 15px |
| Icons | thin line icons, 1.6px stroke on a 24px grid, rounded caps |
| Page width | content max 1200px, two columns 1 : 1.05 with a 56px gap |

## 9. How it is built

- React 19 + TypeScript + Tailwind CSS v4, no animation library. Every colour and easing is a CSS
  token in `frontend/src/index.css`.
- The hero entrance is plain CSS keyframes, held paused until the boot intro finishes.
- The story is driven by which step marker crosses a line in the viewport (IntersectionObserver),
  and a small tick-based player (`usePlayback.ts`, `storySteps.ts`): it always plays steps in order
  and speeds up if the visitor scrolls fast, so a step is never skipped.
- The week is one grid; blocks are absolutely positioned and moved with `transform`, which is why
  they glide instead of jumping.
- The closing logo and the hero fade-out use CSS scroll-driven animations where the browser
  supports them.
- With "reduce motion" switched on, everything appears in its final state.

To capture real footage instead of rebuilding it: open https://bytan.javazhan.tech in a fresh
private window at 1440×900 (the intro plays in full only on the first visit of a session) and
record the screen. The story can be scrolled at any speed; it plays at its own pace.

## 10. Suggestions for video (not part of the site)

These are proposals built from the beats above. Durations are a starting point.

**Formats.** 16:9 (1920×1080) for the presentation and YouTube: use the desktop layout, text left
and card right. 9:16 (1080×1920) for Reels, TikTok and Stories: stack it, headline on top, card in
the middle, chat under it, and keep 250px clear at the top and bottom for the app's own interface.
1:1 only if a platform demands it.

**15-second ad (hook → proof → call).**

| Time | Picture | Text on screen |
|---|---|---|
| 0 to 2s | dark, the tangled coil alone | "Registration week?" |
| 2 to 4s | week state 1: red clash, locked course | "One clash. One locked course." |
| 4 to 9s | student types "Build me a timetable without clashes." Dots. Blocks glide, red turns to colour, bar turns green | "No clashes" |
| 9 to 12s | "Keep Friday free." Friday becomes "Free" | "Friday free" |
| 12 to 15s | coil unwinds into the check, logo lockup | "Registration week, untangled." + bytan.javazhan.tech |

**30-second version.** Add step 2 (why is it locked, with the small transcript table) before the
clash fix, and end on the trust line "You register in the SDU portal yourself."

**60-second product demo.** Boot intro (3s) → hero (5s) → all six story steps at real speed (30s) →
playground with both switches and the numbers changing (8s) → "Fixed rules decide. The assistant
explains." with the three checks (7s) → closing scene (7s).

**Sound.** No voice is needed: the chat carries the story. If there is music, keep it calm and let
three sounds mark the beats: soft key clicks while typing, a low swish when blocks move, one clear
tone on the check.

**Checklist before export.**

- "Sample data" is visible whenever the week is on screen.
- Nothing shows or implies automatic registration (section 2).
- The mark keeps its two colours; cyan appears nowhere else.
- Headlines are Unbounded, the word "BYTAN" is Fraunces, everything else is Inter.
- The order inside a chat beat is always: question, dots, answer, then the week moves.
