# యాసల పోటీ — build spec (slang & dialect quiz)

Same engine as `suspense/`, different bank and branding.

## Files
- `index.html` — page (engine copied from the served suspense page, rebranded; region theming added)
- `bank.json` — questions, played in file order
- `voice/manifest.json` — `{"readout_max": N, "explain_max": N, "ok": "ok", "no": "no"}`
- `voice/qNNN.mp3` — question + options read-out, one clip per id
- `voice/eNNN.mp3` — explanation, one clip per id
- `voice_text.txt` — the exact text to voice, per id (`### qNNN` readout, `### eNNN` explanation)
- `voice/ok.mp3`, `voice/no.mp3` — reveal lines (optional; falls back to device voice)
- `sc1..sc6.jpg`, `bubu4k*.png`, `grain.png` — art

## Bank object
```json
{"id":1,"k":"తెలంగాణ","ask":"…","en":"…","opts":[["కంచె","fence"],["ఏనుగు","elephant"],["గోడ","wall"],["బావి","well"]],"a":0,"note":"…","exp":"…"}
```
- `k` is the region and drives colour + background: exactly one of `రాయలసీమ`, `తెలంగాణ`, `కోస్తా`
- `a` is the correct option's index 0..3 (A..D). The engine shows options in stored order, so the letter in the bank is the letter on screen and in the clip. It is **not** always A: letters are assigned per question (balanced, never three in a row) by `tools/assign_letters.py`, so a viewer cannot win by always picking A.
- `opts[i]` is `[Telugu, English]`
- `exp` is spoken after the reveal
- `readout` (source file only) is the exact voicing text: the question, then each option with its letter in bank order. `voice_text.txt` is generated from it and is what gets voiced.

## Ids and order
- ids are 1..N, one per question, and **the id is the play position** — the engine plays `bank.json` in array order.
- Round-robin: id 1 = తెలంగాణ, 2 = రాయలసీమ, 3 = కోస్తా, 4 = తెలంగాణ, … so no region ever runs two in a row.
- 270 questions = 90 per region = ids 1..270.
- Clip names: `q001`..`q270`, `e001`..`e270` (3-digit zero pad).

## Behaviour inherited from the engine
- Start screen, START (or `?auto=1`), 15 s countdown, Bubu guesses at random 3–8 s, reveal, explanation, next question.
- No repeat within a run: played ids are kept in `sessionStorage['slang_session_v1']`; a reload resumes where it stopped; a fresh tab starts at question 1. Clearing site data resets.
- If a clip is missing the engine falls back to the device Telugu voice, so a partial clip batch still plays.
- Page is 1080×1920 (OBS vertical), scales to any window.

## Screening (must pass before deploy)
`tools/assign_letters.py` assigns the correct letter and rewrites the option order and the readout text; `tools/build_bank.py` then validates and screens. It checks every question against
- `/downloads/live-questions-6b838b1b.txt` (4,738 lines, 35 past lives)
- served banks `suspense` (242) and `rahasyam` (426)
on the word, the answer and the answer's key words, and fails the build on a hit. It also fails on: wrong option count, answer letter outside 0..3, an uneven letter spread, three of the same letter in a row, a readout that does not list the options in bank order, a missing question text in the readout, region not in the three allowed values, duplicate id, duplicate question text, or the same answer twice inside the bank. It prints the letter distribution on success.

## Look (open)
The page currently reuses the suspense photographic scenes (`sc1..sc6.jpg`), retinted per region by CSS accent only. Region colour is wired and working (Rayalaseema amber, Telangana green, Coastal teal; the region name sits in the card). The backgrounds themselves are still the dark suspense set, so the page does not yet have "a look of its own". Options, in order of cost:
1. recolour the six scenes per region (hue/sepia filters) and add a region colour band — cheap, still photographic, still dark;
2. three new photographic background pairs, one per region (Rayalaseema boulders/fort, Telangana tank/fields, Godavari river/paddy) — needs licensed images;
3. drawn/SVG scenes — cheapest to make, but he has rejected cartoon looks before.
Awaiting his direction.

## Timing
270 questions at the engine's pace (read-out + 15 s countdown + reveal + explanation) is about 44 s each = 198 min = 3 h 18, which is the 3 h 20 he asked for.
