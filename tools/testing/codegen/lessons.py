"""The lessons' answer keys still match the Lab, and the browser's first entry beats the lazy guess on every challenge dataset.
    python tools/testing/codegen/lessons.py      (check.py runs this; needs node)
"""
import json
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parents[2] / "server_code"))
import Teaching as T  # noqa: E402

with tempfile.TemporaryDirectory() as tmp:
    d = pathlib.Path(tmp)
    for k in ("parcels", "bikes", "orchard"):
        (d / (k + ".csv")).write_bytes(T.make(k, "lesson")["train"].encode())
    sets = {x["key"]: T.make(x["key"], "test") for x in T.LIST}
    for k, o in sets.items():
        (d / ("w_%s.csv" % k)).write_bytes(o["train"].encode())
        (d / ("n_%s.csv" % k)).write_bytes(o["new"].encode())
    (d / "meta.json").write_text(json.dumps([T.public(x) for x in T.LIST]))
    r = subprocess.run(["node", str(HERE / "lessons.js"), str(d)], capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        sys.exit(r.stdout + r.stderr)
    guess = json.loads((d / "guesses.json").read_text())
bad = []
for x in T.LIST:
    o, g = sets[x["key"]], guess[x["key"]]
    mine, lazy = T.error(x, o["answers"], g["values"]), T.lazy(x, o["train"], o["answers"])[1]
    if "-v" in sys.argv:
        print("%-11s lazy %8.2f  first entry %8.2f  (its own estimate %s, %s)" % (x["key"], lazy, mine, g["error"], g["model"]))
    if mine >= lazy:
        bad.append("%s: %.2f against %.2f" % (x["key"], mine, lazy))
if bad:
    sys.exit("The first entry loses to the lazy guess: " + "; ".join(bad))
print("ok: the answers of 3 lessons match the Lab, %d challenge datasets can be beaten" % len(T.LIST))
