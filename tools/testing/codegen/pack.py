"""Runs the production pack (server_code/ProdPack.py) for real, in the folders that xray.js wrote and run.py --own trained.

    <python with pandas + scikit-learn> tools/testing/codegen/pack.py <outdir> [name-filter ...]

For each folder: writes the pack, then guard.py learn, self_test.py, safe_predict.py on good rows, a broken file that must
be refused, and monitor.py on a drifted and on an untouched file (or, for forecasts, on real values that came in later).
"""
import json
import pathlib
import subprocess
import sys
import types

import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools" / "testing" / "mock"))


def load_module():
    """ProdPack without Anvil: only build(), with Specs' cleaning."""
    pkg = types.ModuleType("app"); pkg.__path__ = []; sys.modules["app"] = pkg
    server = types.ModuleType("anvil.server"); server.callable = lambda *a, **k: (a[0] if a and callable(a[0]) else (lambda f: f))
    anvil = types.ModuleType("anvil"); anvil.server = server
    sys.modules.update({"anvil": anvil, "anvil.server": server, "app.Lifetime": types.ModuleType("app.Lifetime")})
    common = types.ModuleType("app.common"); common.text = lambda v, n=200, multiline=False: str(v or "").strip()[:n]; sys.modules["app.common"] = common
    pkg.common, pkg.Lifetime = common, sys.modules["app.Lifetime"]
    for name in ("Specs", "ProdPack"):
        m = types.ModuleType("app." + name); m.__package__ = "app"; sys.modules["app." + name] = m
        exec(compile((ROOT / "server_code" / (name + ".py")).read_text(encoding="utf-8"), name, "exec"), m.__dict__)
        setattr(pkg, name, m)
    return pkg.Specs, pkg.ProdPack


def main():
    out, only = pathlib.Path(sys.argv[1]), sys.argv[2:]
    Specs, Pack = load_module()
    fails = 0
    for d in sorted(p for p in out.iterdir() if (p / "train.log").exists() or (p / "model.txt").exists()):
        if only and not any(f in d.name for f in only):
            continue
        spec = Specs.clean_spec(json.loads((d / "spec.json").read_text(encoding="utf-8")))
        for name, text in Pack.build(spec, (d / "model.txt").read_text(), d.name).items():
            (d / name).write_bytes(text.encode())
        log = []

        def run(want, *args):
            r = subprocess.run([sys.executable] + list(args), cwd=d, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
            log.append("$ %s -> %d (want %s)\n%s%s" % (" ".join(args), r.returncode, want, r.stdout, r.stderr))
            return r.returncode in want and "Traceback" not in r.stderr
        sep = (spec["read"] or {}).get("sep", ",")
        enc = (spec["read"] or {}).get("enc", "utf-8")
        ok = run([0], "guard.py", "learn") and run([0], "self_test.py")
        if spec["task"] == "forecast":
            t = [c["name"] for c in spec["columns"] if c["role"] == "time"][0]
            full = pd.read_csv(d / spec["file"], sep=sep)
            last = sorted(full[t].unique())[-spec["horizon"]]
            full[full[t] < last].to_csv(d / "past.csv", index=False, sep=sep)
            ok = ok and run([0, 1], "safe_predict.py", "past.csv") and run([0, 1], "monitor.py", spec["file"])
            ok = ok and "better than naive" in log[-1] or "LOSES" in log[-1]
            pd.concat([full, full.tail(3)]).to_csv(d / "bad.csv", index=False, sep=sep)
            ok = ok and run([2], "safe_predict.py", "bad.csv")
        else:
            new = pd.read_csv(d / "new.csv", sep=sep, dtype=str, encoding=enc, keep_default_na=False)
            ok = ok and run([0, 1], "safe_predict.py", "new.csv") and "guard" in pd.read_csv(d / "predictions.csv").columns
            ok = ok and run([0], "monitor.py", "new.csv", "predictions.csv") and run([0], "monitor.py", "new.csv", "predictions.csv")
            nums = [c["name"] for c in spec["columns"] if c["type"] == "numeric" and c["role"] == "feature"]
            new.drop(columns=[nums[0]]).to_csv(d / "bad.csv", index=False, sep=sep, encoding=enc)
            ok = ok and run([2], "safe_predict.py", "bad.csv")
            full = pd.read_csv(d / spec["file"], sep=sep, dtype=str, encoding=enc, keep_default_na=False)
            ok = ok and run([0], "monitor.py", spec["file"])
            key = lambda s: pd.to_numeric(s.str.replace(r"[$,]", "", regex=True), errors="coerce")
            full.sort_values(nums[0], key=key).tail(len(full) // 3).to_csv(d / "drift.csv", index=False, sep=sep, encoding=enc)
            ok = ok and run([1], "monitor.py", "drift.csv")
        print(("PASS " if ok else "FAIL ") + d.name, flush=True)
        (d / "pack.log").write_text("\n".join(log), encoding="utf-8")
        if not ok:
            fails += 1
            print("    " + "\n    ".join(log[-1].splitlines()[-25:]))
    print("%d failed" % fails)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
