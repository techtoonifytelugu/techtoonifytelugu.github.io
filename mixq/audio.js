/* clip key -> packed part file. 300 questions x (question clip + answer clip) = 600
   voice clips for /mixq/ land here as packed part files, 50 questions per part
   (mix-part-001..006.js). Each part sets window.__AUD["x001_q"] = data URI and app.js
   loads a part only when a clip in it is first needed. Keys are x001_q ... x300_a, the
   bank ids; the recorder's m001_q ... m300_a clips are renamed to these ids when packed.
   Shared pre-roll keys (welcome2a, outro, cta, comments, welcomejoin) live in sh.js. */
window.__AUD = window.__AUD || {};
window.__AUD_PART = window.__AUD_PART || {};
window.__AUD_SHARED_KEYS = ["welcome2a", "outro"];
