#!/usr/bin/env python3
"""Build and screen the యాసల పోటీ bank.

Source of truth: questions.json — a list of
  {id, k (region), ask, en, opts [[te,en]x4], a (always 0), note, exp, word, ans_keys [..], source}

Emits: bank.json (engine fields only), voice/manifest.json, clips.txt (the list of clips to voice)
Fails loudly on any validation or screening problem.
"""
import json, os, re, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CORPUS = "/downloads/live-questions-6b838b1b.txt"
BANKS = {
    "suspense": "https://techtoonifytelugu.github.io/suspense/bank.json",
    "rahasyam": "https://techtoonifytelugu.github.io/rahasyam/bank.json",
}
REGIONS = ["తెలంగాణ", "రాయలసీమ", "కోస్తా"]


def load_banks():
    out = {}
    for name, url in BANKS.items():
        cache = "/tmp/bank_%s.json" % name
        if not os.path.exists(cache):
            try:
                urllib.request.urlretrieve(url, cache)
            except Exception as e:
                print("WARN: could not fetch %s bank: %s" % (name, e))
                continue
        try:
            d = json.load(open(cache, encoding="utf-8"))
            out[name] = d if isinstance(d, list) else d.get("questions", [])
        except Exception as e:
            print("WARN: bad bank %s: %s" % (name, e))
    return out


TELUGU = re.compile(r"[\u0C00-\u0C7F]")


def hits(text, word):
    """True when `word` occurs in `text` as a standalone word, not inside a longer
    Telugu word or name (కంచె inside కంచెర్ల, కపిల inside కపిల్ దేవ్)."""
    start = 0
    while True:
        i = text.find(word, start)
        if i < 0:
            return False
        before = text[i - 1] if i > 0 else " "
        after = text[i + len(word)] if i + len(word) < len(text) else " "
        if not TELUGU.match(before) and not TELUGU.match(after):
            return True
        start = i + 1


def bank_blob(q):
    parts = [str(q.get("ask", "")), str(q.get("exp", "")), str(q.get("note", ""))]
    for o in q.get("opts") or []:
        parts.extend(str(x) for x in o)
    return " ".join(parts)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "questions.json")
    qs = json.load(open(src, encoding="utf-8"))
    errors, warns = [], []

    # --- structure
    seen_ids, seen_asks, seen_ans = set(), set(), {}
    for i, q in enumerate(qs):
        tag = "id %s" % q.get("id")
        if q.get("id") in seen_ids:
            errors.append("%s: duplicate id" % tag)
        seen_ids.add(q.get("id"))
        if q.get("k") not in REGIONS:
            errors.append("%s: region %r not one of %s" % (tag, q.get("k"), REGIONS))
        if len(q.get("opts") or []) != 4:
            errors.append("%s: %d options" % (tag, len(q.get("opts") or [])))
        if not isinstance(q.get("a"), int) or q.get("a") not in (0, 1, 2, 3):
            errors.append("%s: answer letter index %r is not 0..3" % (tag, q.get("a")))
        if q.get("ask") in seen_asks:
            errors.append("%s: duplicate question text" % tag)
        seen_asks.add(q.get("ask"))
        _a = q.get("a") if isinstance(q.get("a"), int) and 0 <= q.get("a", -1) < 4 else 0
        ans = (q["opts"][_a][0] if q.get("opts") else "").strip()
        if ans in seen_ans:
            errors.append("%s: same answer %r already used at id %s" % (tag, ans, seen_ans[ans]))
        else:
            seen_ans[ans] = q.get("id")
        # round-robin: id 1..3 must be T, R, C and repeat
        want = REGIONS[(i) % 3]
        if q.get("id") != i + 1:
            errors.append("%s: ids must run 1..N in file order (found %s at position %d)" % (tag, q.get("id"), i + 1))
        if q.get("k") != want:
            errors.append("%s: round-robin broken — expected %s at position %d" % (tag, want, i + 1))

    # --- answer letters: spread, runs, and the read-out must match the option order
    letters = [q.get("a") for q in qs]
    dist = {L: letters.count(i) for i, L in enumerate("ABCD")}
    n = len(qs)
    if n:
        low, high = n // 4, -(-n // 4)
        for L, c in dist.items():
            if c < low - 2 or c > high + 2:
                errors.append("letter %s has %d of %d — spread is not even (want about %d)" % (L, c, n, n / 4))
    run, prev = 0, None
    for q in qs:
        a = q.get("a")
        run = run + 1 if a == prev else 1
        prev = a
        if run > 2:
            errors.append("id %s: letter %s three or more in a row" % (q.get("id"), "ABCD"[a] if isinstance(a, int) and 0 <= a < 4 else "?"))
    for q in qs:
        ro = q.get("readout")
        if not ro:
            warns.append("id %s: no readout text — the clip cannot be checked against the option order" % q.get("id"))
            continue
        pos = 0
        for i, L in enumerate("ABCD"):
            token = "ఆప్షన్ %s. %s" % (L, q["opts"][i][0])
            j = ro.find(token, pos)
            if j < 0:
                errors.append("id %s: readout does not say option %s in bank order (%r missing after position %d)"
                              % (q.get("id"), L, token, pos))
                break
            pos = j + len(token)
        if q["ask"].strip() not in ro:
            errors.append("id %s: readout does not contain the question text" % q.get("id"))

    # --- screening
    corpus = []
    if os.path.exists(CORPUS):
        corpus = open(CORPUS, encoding="utf-8").read().split("\n")
    else:
        warns.append("corpus not found at %s — screening against banks only" % CORPUS)
    banks = load_banks()
    for q in qs:
        tag = "id %s" % q.get("id")
        keys = []
        for k in [q.get("word", "")] + list(q.get("ans_keys") or []):
            if k and k not in keys:
                keys.append(k)
        ok_lines = set(q.get("allow_corpus_lines") or [])
        ok_banks = set(q.get("allow_bank_ids") or [])
        for k in keys:
            for i, line in enumerate(corpus):
                if hits(line, k):
                    if i in ok_lines:
                        warns.append("%s: %r at corpus line %d — allowed: %s"
                                     % (tag, k, i, q.get("allow_why", "no reason given")))
                    else:
                        errors.append("%s: %r appears in corpus line %d" % (tag, k, i))
            for name, b in banks.items():
                for it in b:
                    if hits(bank_blob(it), k):
                        if it.get("id") in ok_banks:
                            warns.append("%s: %r at %s id %s — allowed: %s"
                                         % (tag, k, name, it.get("id"), q.get("allow_why", "no reason given")))
                        else:
                            errors.append("%s: %r appears in %s bank id %s" % (tag, k, name, it.get("id")))

    if errors:
        print("FAIL — %d problem(s)" % len(errors))
        for e in errors:
            print("  -", e)
        for w in warns:
            print("  !", w)
        sys.exit(1)

    # --- emit
    bank = [{"id": q["id"], "k": q["k"], "ask": q["ask"], "en": q["en"],
             "opts": q["opts"], "a": q["a"], "note": q["note"], "exp": q["exp"]} for q in qs]
    json.dump(bank, open(os.path.join(ROOT, "bank.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    n = len(bank)
    os.makedirs(os.path.join(ROOT, "voice"), exist_ok=True)
    json.dump({"readout_max": n, "explain_max": n, "ok": "ok", "no": "no"},
              open(os.path.join(ROOT, "voice", "manifest.json"), "w"))
    with open(os.path.join(ROOT, "voice_text.txt"), "w", encoding="utf-8") as fh:
        for q in qs:
            fh.write("### q%03d\n%s\n\n### e%03d\n%s\n\n" % (q["id"], q.get("readout", ""), q["id"], q["exp"]))
    with open(os.path.join(ROOT, "clips.txt"), "w") as fh:
        for q in bank:
            fh.write("q%03d  %s\n" % (q["id"], q["ask"]))
            fh.write("e%03d  %s\n" % (q["id"], q["exp"]))
    counts = {r: sum(1 for q in bank if q["k"] == r) for r in REGIONS}
    letters = [q["a"] for q in bank]
    dist = {L: letters.count(i) for i, L in enumerate("ABCD")}
    print("OK — %d questions %s" % (n, counts))
    print("answer letters: %s" % dist)
    for w in warns:
        print("  !", w)


if __name__ == "__main__":
    main()
