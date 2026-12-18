#!/usr/bin/env python3
"""Assign the correct-answer letter per question, then write the read-out text.

- balanced across A/B/C/D (counts within one of each other)
- never three of the same letter in a row
- deterministic for a given --seed, so a rebuild does not move letters
- moves the correct option to its letter and keeps the three wrong options in their order
- writes `readout`, the exact text to voice: question, then each option with its letter,
  so the clip and the bank cannot disagree

usage: tools/assign_letters.py questions.json [--seed 7]
"""
import json, random, sys

SEED = 7
args = [a for a in sys.argv[1:]]
if "--seed" in args:
    i = args.index("--seed"); SEED = int(args[i + 1]); del args[i:i + 2]
path = args[0]

qs = json.load(open(path, encoding="utf-8"))
n = len(qs)
base, extra = divmod(n, 4)
target = [base + (1 if i < extra else 0) for i in range(4)]


def assign(order):
    """Greedy fill in question order, avoiding runs of 3 and respecting quotas."""
    left = target[:]
    out, prev, run = [], None, 0
    for idx in order:
        choices = [L for L in range(4) if left[L] > 0]
        if run >= 2:
            choices = [L for L in choices if L != prev] or choices
        if not choices:
            return None
        # prefer a letter that is behind its quota, break ties randomly
        mx = max(left[L] for L in choices)
        choices = [L for L in choices if left[L] == mx]
        L = rng.choice(choices)
        left[L] -= 1
        out.append(L)
        run = run + 1 if L == prev else 1
        prev = L
    return out


for attempt in range(400):
    rng = random.Random(SEED + attempt)
    order = list(range(n))
    rng.shuffle(order)
    letters = assign(order)
    if letters is None:
        continue
    # put them back into question order
    seq = [None] * n
    for pos, idx in enumerate(order):
        seq[idx] = letters[pos]
    # verify no run of 3 in question order
    run = 1
    bad = False
    for i in range(1, n):
        run = run + 1 if seq[i] == seq[i - 1] else 1
        if run > 2:
            bad = True
            break
    if bad:
        continue
    break
else:
    sys.exit("could not find a letter assignment that satisfies the rules")

for q, L in zip(qs, seq):
    opts = q["opts"]
    # the correct option is identified by its text, so re-running does not lose it
    ans = q.get("answer") or (opts[q.get("a", 0)][0] if isinstance(q.get("a"), int) else opts[0][0])
    correct = next((o for o in opts if o[0] == ans), opts[0])
    q["answer"] = correct[0]
    wrong = [o for o in opts if o[0] != correct[0]]
    q["opts"] = wrong[:L] + [correct] + wrong[L:]
    q["a"] = L
    ro = "ప్రశ్న. %s " % q["ask"].strip()
    for i, o in enumerate(q["opts"]):
        ro += "ఆప్షన్ %s. %s " % ("ABCD"[i], o[0])
    q["readout"] = ro.strip()

json.dump(qs, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
from collections import Counter
c = Counter(q["a"] for q in qs)
print("assigned %d questions: %s" % (len(qs), {("ABCD"[k]): c[k] for k in range(4)}))
print("max run:", max(len(list(g)) for _, g in __import__("itertools").groupby(q["a"] for q in qs)))
