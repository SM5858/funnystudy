# Semester Project Part 6 — Iteration 5: Validate and prepare the final demonstration

**Application:** Crackd / The Humor Study (Next.js + Supabase)
**Deployed application (Vercel):** https://funnystudy-beta.vercel.app

**Sign-in:** Google OAuth. Any Google account works; you are taken through the
notification and demographic questions once, then land on the study list.

**How to see this iteration:** open a study, like a few captions, scroll to the
end and press **End Study**. The screen that used to be five labelled numbers
now opens with the participant's **humor profile** — a name, the counts it was
read from, how fast they decided, and a meter of how much of the set landed —
and offers **Save your card**, which draws that profile as an image they can
keep or send. Leaving a study part-way and coming back still resumes where they
stopped; the bars on the way now grow into place rather than appearing filled.

---

## 1. User persona

**The returning participant.** A Columbia student who joined the humor study on
their phone, got through part of it between classes, closed the tab, and comes
back a day or two later. They are not a power user, nobody walks them through
the interface, and they will not read instructions.

Iterations 1–3 answered their two questions on the way in — *did it remember
me?* and *how much is left?* Iteration 4 answered the two at the exit — *what
happens if I press this?* and *what do these numbers mean?*

This iteration answers the question that comes after all of them, and the only
one the app had never even tried to answer: **so what did I just do?** That
person spent twenty minutes judging cartoons on a phone. What they got back was
a grid of five measurements, behind a sign-in, on a screen they could not show
anyone. Finishing was legible but it was not worth anything to them — and a
participant who gets nothing out of finishing has no reason to tell the next
person to start.

---

## 2. The original user problem (unchanged since Part 1)

`Continue Study` did not continue. Every page load reshuffled the whole caption
list and the counter went back to `1`, so a participant who came back re-judged
captions they had already judged, and the saved completion stats described only
their last sitting.

That problem is fixed and has stayed fixed through this iteration: the resume
queue, the counter offset, the home-card progress and the cross-session stats
are all still covered by `npm run test:resume`, which grew from 17 checks to 20
this round and passes.

---

## 3. Fifth Product Manager review

**What was demonstrated.** The Iteration 4 build: the end of the study end to
end — the last step that now says what it is about to save and that ending is
final, the `Back to captions` button, and the stats screen written in seconds
instead of milliseconds.

**Feedback received.** The review did not name a defect in what was shown. It
set the standard the final submission is held to, and it was blunt about it:

1. **Production level, not coursework level.** The final version needs a design
   that does not read as machine-generated filler, and it has to contain
   something that did not exist before — not only refinements of what the
   application already did.
2. **Differentiated interaction.** A few interactions should be distinctive
   enough to be the reason someone remembers this version, with attention to
   creativity, novelty and immersion.
3. **Impact.** Think about how the work reaches more people than the person
   using it right now.
4. **Reasoning has to be visible and owned.** The final presentation must argue
   from evidence and from my own judgement — *I considered this and concluded
   X* — never *I was told to change it*. The same applies to the write-up.
5. **The video is part of the deliverable.** Shot as the user persona
   throughout, not switching between myself and the persona; show the original
   Crackd behaviour and then the upgraded behaviour as a before/after; state
   what it used to do and what it does now; clean audio, no AI voice, no noisy
   room.
6. **No extension, and the final submission may not be re-graded.**

**How I read it.** Points 1–3 are the ones that change code, and they rule out
the remaining items on my Part 5 plan as the centrepiece of this round: a
tick-mark on a progress bar and a copy change on a study card are refinements,
not something new. So I asked what the application still does not do at all,
and the answer was sitting at the exit. The study ends with a measurement
screen and nothing leaves with the participant. That is one problem that
happens to satisfy all three points at once — it is new rather than a polish
pass, it is the natural place to put a distinctive interaction because it is the
one moment the participant is being rewarded rather than asked for something,
and it is the only screen in the product with any chance of reaching a person
who is not already a participant.

---

## 4. What changed after Iteration 4

### 4.1 The study now tells the participant something about themselves

The stats screen reported five measurements. A measurement is a fact about the
study; it is not a fact about *you*, which is what someone who just judged
twenty-two cartoons actually came for.

It now opens with a **humor profile**: a name in the headline position, the
sentence that produced it, and a meter showing how much of the set landed.

| Before | After |
| --- | --- |
| `Study Stats` | **`Balanced Judge`** |
| `Captions you liked` · `11` | *"You liked 11 of 22 captions — about 50% of the set, close to an even split."* |
| `Typical time before a like` · `1.3 seconds` | *"You decided fast: a like usually came in under a second and a half."* |
| `Percent you liked` · `50%` | a meter from **Liked none** to **Liked every one**, filled to 50% |

Four names cover the range, decided only by the share of the set that landed:
`Easy Laugher` at 60% or more, `Balanced Judge` from 25%, `Hard To Impress`
below that, and `Quiet Audience` for a participant who liked nothing. Speed is
a **separate sentence**, not part of the name, split at a 1.5-second median:
"fast" and "generous" are different claims and running them into one word would
hide which number moved.

Two deliberate constraints, because this is a research instrument and not a
personality quiz:

- **It can be checked.** The summary always states the counts the name came
  from, and the same counts are in the grid immediately below. Nothing on the
  screen is a claim the participant cannot verify in the next paragraph.
- **It never fills in a number it does not have.** No likes means no timing, so
  the pace sentence is dropped rather than guessed at. A completion saved before
  the snapshot existed still says its stats were not saved, and shows no profile
  and no card.

The profile is derived entirely from the immutable `completion_stats` snapshot
the study already writes, so it costs no database read, it is identical on every
revisit, and it still opens after the study has expired.

### 4.2 Finishing now leaves something behind

This is the part that did not exist in any form before, and it is the answer to
the impact question. The people most likely to recruit the next participant are
the people who just finished — and until now finishing produced nothing they
could hand to anyone.

**`Save your card`** draws the profile as a 1080×1350 portrait image on a
canvas: the wordmark, the profile name, the sentence, the meter, the three
counts, and the address the study lives at. On a phone it goes straight to the
share sheet (`navigator.canShare`); everywhere else it saves as a PNG.
**`Copy summary`** puts the same thing in words for anyone who would rather
paste than attach.

Three decisions worth stating:

- **The card is drawn on the device.** No upload, no server, no third-party
  image service. Sharing is the participant's decision and the study never sees
  that they made it — which is the only version of this feature that belongs in
  an application collecting research data about named accounts.
- **It is built with nothing new.** The canvas is in the browser already; the
  repository gained no dependency for this.
- **Cancelling the share sheet is not an error.** Backing out of sharing says
  nothing at all, rather than the app reporting a failure at a participant who
  simply changed their mind.

### 4.3 The screen reveals itself instead of appearing finished

The end of a study is the one moment in the application worth staging. The
profile card and its sentences now arrive in the order they are read, and every
bar in the study — the resume bar on the start page, the completed bar on the
last step, and the new meter — **grows into place** rather than appearing
already filled. On the start page that is the whole point of the resume work
made visible: the bar moving to where the participant stopped is the study
saying *I remembered you* without a sentence.

All of it is decoration over markup that is already correct, so under
`prefers-reduced-motion: reduce` the animation is dropped and nothing is lost —
the same rule the caption flip and the heart burst follow.

### 4.4 Nothing from the previous rounds was traded away

The accessibility work from Iterations 3 and 4 survives intact and is still
covered: the numbers are still a definition list, still in seconds; the meter is
a real `progressbar` with `aria-valuetext` rather than a decorative bar; the
profile card is a `section` labelled by its own name; the share controls report
their outcome through a polite live region; focus still moves onto the stats
when ending succeeds.

---

## 5. Checking that it works and does not confuse anyone

- `npm run build`, `npm run lint` and `npx tsc --noEmit` all pass.
- All four regression suites pass: `test:resume` (20, up from 17),
  `test:demographics` (29), `test:images` (6), `test:settings` (34).
- New automated checks this round:
  - every band and pace boundary of the profile, including the exact values
    (60%, 25%, 1499 ms vs 1500 ms), a participant who liked nothing, a snapshot
    with nothing counted at all, and the case where likes exist but no timing
    was recorded — which must produce no pace sentence rather than a guess;
  - the stats screen leading with the profile, carrying the meter's
    `aria-valuetext`, still rendering the `dl` in seconds, and offering both
    share controls — and a legacy completion showing none of it;
  - the card's text wrapping, against a fake measurer so it needs no canvas.
- `npm run preview:study-ui` now writes nine files instead of eight: the ninth
  runs the **real card-drawing code** in a browser, for the ordinary case and
  for the longest copy the profile can produce. Both were looked at; the
  headline block is centred in the space above the meter so a short summary
  leaves no hole and a long one does not collide with it.
- The stats screen was checked in **dark and light mode at 375×812 phone size**
  through the static preview. It reads cleanly in both; the profile fits above
  the fold on a phone and the numbers follow it.
- The deployed site was checked and serves this application.
- **Still unchecked:** the share sheet on a real iPhone, and the caption screen
  against real images on a short phone. The test account has completed the only
  study available to it, so it opens its stats rather than captions; a reviewer
  signing in with a fresh account sees the full caption flow.

---

## 6. Plan for the next iteration (final submission)

1. **Record the final video as the persona, end to end.** Open the original
   Crackd behaviour first — finish a study, land on the bare measurement screen,
   close the tab, come back and watch it restart from caption 1 — then the same
   run on this version. Every claim in the video is *what it used to do → what
   it does now*, in my own words and from my own reasoning, with the audio
   recorded clean and in one voice.
2. **Verify the share sheet on a physical phone** before recording, since the
   card hand-off is the moment the video is built around and
   `navigator.canShare` with files is the one path the static preview cannot
   exercise.
3. **Apply the event-read migration to staging and production.** Resume depends
   on a participant reading back their own recorded events; the migration is
   written and re-runnable in the repository but still unapplied, and it is the
   last gap between the code and a live resume. It is the one remaining item
   from the Part 5 plan that is a correctness matter rather than a polish pass,
   so it goes in before the final build.
4. **Close the loop on the study list.** A card still says `All captions seen —
   finish to save it` in small text while the end of the study now explains
   itself properly. Say it in the same words in both places, and give a
   completed card the profile name it earned, so the list is where someone finds
   their old results again.
5. **Listen to the stats screen with a real screen reader**, to settle whether
   the profile reads as one statement or as a run of fragments, and to check the
   live region's pacing on the share controls — the last remaining item from the
   Part 5 plan that I could not resolve by reading markup.
