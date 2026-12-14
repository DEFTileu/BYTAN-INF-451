# Final demo script

A prepared script for the final presentation (week 15). No run of it is recorded yet.

## Before the demo

- Open `https://bytan.javazhan.tech` and sign in with SDU **ten minutes early**. The first open
  after a long pause can wait about a minute for SDU data (known limitation 1).
- Keep a phone signed in too, for step 7.
- **Fallback with no SDU access:**
  - run the app locally with `BYTAN_ASSISTANT_V2=true` on the server and `VITE_PLANNER_V2=true`
    in the frontend, and sign in with an email account;
  - email accounts plan on the demo curriculum (`server/bytan/data/demo_v2.json`);
  - setup: `README.md` and `HANDOFF.md` §3.

## Steps (about 6 minutes)

1. **Brief.** Start a new chat.
   - The assistant sums up the semester: credits against the guide and the 41 bar, and the
     electives still open.
   - Point at the pane: the same plan.
2. **Elective.** Tap “Choose an elective: Technical elective”.
   - Pick an option in the question card and press Continue.
   - Show the “What changed in the plan” chips and the new row in the pane.
3. **Locked course.** Ask “Why can’t I take <a locked course>?” or open it in the pane.
   - The facts panel names the missing prerequisite.
   - Say: the rules engine decided this, the model only explained it.
4. **Wish and timetable.** Write “I want Friday free”.
   - The preference appears as a chip, and the timetable is rebuilt.
   - Open the other variants.
5. **Undo.** Remove a required course with ×.
   - It moves to “Removed” with the tag “required course removed”; Undo brings it back.
6. **Done.** Leave the humanities elective unchosen and press “Done: checklist”.
   - The Done bar counts that warning; confirm it in the sheet.
   - Show the checklist: fewest seats first, a backup group for each section, “Refresh seats”.
7. **Image.**
   - On the laptop, press “Save image” and switch between 4:5 and 16:9.
   - On the phone, press Share and show the system share menu.
8. **Close.** Repeat the rule: BYTAN never registers for you.

## What to say if something fails

| Failure | What to say |
|---|---|
| SDU slow or down | The plan needs live SDU data. Switch to the local demo account |
| Model slow | The plan pane works without the chat: every step above has a button |
