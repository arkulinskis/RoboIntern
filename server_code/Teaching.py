"""Our own practice datasets: invented rows, written by the rules below. For classes, lessons and the weekly challenge.

Every dataset here is made up by this file. No real people, no copied data: anyone may use the files for anything (CC0).

    LIST                       [{key, title, story, target, task, ...}] in the order the weekly challenge uses them
    BY[key]                    one of them
    make(key, seed, n, m)      {"train": csv text, "new": csv text without the answer, "answers": [...]}: n rows to learn from,
                               m rows to predict. The same seed gives the same rows.
    public(d)                  what a page may show before the answers are out (no trap, no rule)

A dataset is a function row(r, i, late) -> {column: value}: r = random.Random, i = row number, late = True for rows of
the "new" file. `trap` is what the data hides; it is shown only after closing time.
task "binary": answers yes/no, cost = (false alarm, missed yes). task "regression": cost = None (average miss) or
(too low, too high) per unit.
"""
import math
import random


def _pick(r, pairs):
    x = r.random() * sum(w for _, w in pairs)
    for v, w in pairs:
        x -= w
        if x <= 0:
            return v
    return pairs[-1][0]


def _yes(r, score):
    return "yes" if r.random() < 1 / (1 + math.exp(-score)) else "no"


def cafe(r, i, late):
    hour, day = r.randint(7, 18), r.choice(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])
    staff, rain, ahead = r.randint(1, 5), r.random() < 0.3, max(0, int(r.gauss(4 + 5 * math.exp(-((hour - 8.5) / 1.2) ** 2) + 6 * math.exp(-((hour - 12.5) / 1.1) ** 2), 2)))
    wait = 1.2 + 2.3 * ahead / staff + (0.8 if rain else 0) + r.gauss(0, 0.9)
    return {"weekday": day, "hour": hour, "staff_on_shift": staff, "raining": "yes" if rain else "no", "people_ahead": ahead,
            "playlist_number": r.randint(1, 40), "minutes_waited": round(max(0.3, wait), 1)}


def bikes(r, i, late):
    km, member, hour, zone = round(r.expovariate(1 / 4.0) + 0.4, 1), r.random() < 0.6, r.randint(6, 23), r.choice(["Harbour", "Old Town", "Campus", "Hillside"])
    battery, rain = r.randint(12, 100), r.random() < 0.25
    s = -2.2 + 0.22 * km - (1.1 if member else 0) + (0.9 if zone == "Hillside" else 0) + (1.4 if battery < 30 else 0) + (0.5 if rain else 0) + (0.7 if hour >= 21 else 0)
    return {"trip_km": km, "member": "yes" if member else "no", "start_hour": hour, "zone": zone, "battery_start": battery,
            "raining": "yes" if rain else "no", "returned_late": _yes(r, s)}


def greenhouse(r, i, late):
    temp, humid, light, co2, kind = round(r.uniform(14, 34), 1), round(r.uniform(35, 90)), round(r.uniform(8, 18), 1), round(r.uniform(400, 1100)), r.choice(["Ruby", "Golden", "Plum"])
    kilo = 9.5 - 0.09 * (temp - 23.5) ** 2 + 0.28 * light + 0.0022 * co2 + {"Ruby": 0.0, "Golden": -0.8, "Plum": 1.1}[kind] - 0.02 * abs(humid - 65) + r.gauss(0, 0.8)
    return {"temp_c": temp, "humidity": -999 if r.random() < 0.09 else humid, "light_hours": light, "co2_ppm": co2, "variety": kind, "kilos_per_m2": round(max(0.2, kilo), 2)}


def parcels(r, i, late):
    w, frag, km, hands, box = round(r.expovariate(1 / 3.5) + 0.2, 1), r.random() < 0.28, round(r.uniform(5, 900)), r.randint(1, 7), r.choice(["carton", "padded bag", "crate"])
    s = -5.2 + (1.9 if frag else 0) + 0.38 * hands + 0.0011 * km + {"carton": 0.0, "padded bag": 0.8, "crate": -1.0}[box] + 0.05 * w
    hurt = _yes(r, s)
    claim = "" if late or hurt == "no" else (str(r.randint(10000, 99999)) if r.random() < 0.93 else "")
    return {"weight_kg": w, "fragile": "yes" if frag else "no", "distance_km": km, "handovers": hands, "packaging": box, "claim_number": claim, "damaged": hurt}


def library(r, i, late):
    who = r.randint(1, 45) + (200 if late else 0)
    h = random.Random(who * 7919 + r.seed_base).gauss(0, 1.1)   # each reader has a habit; the new file holds other readers
    pages, loans, far, kind = r.randint(60, 900), r.randint(1, 9), round(r.uniform(0.2, 14), 1), r.choice(["novel", "comic", "cookbook", "travel"])
    s = -5.6 + h + 0.0052 * pages + 0.36 * loans + 0.14 * far + (-1.4 if kind == "comic" else 0)
    return {"reader_id": "R%03d" % who, "book_type": kind, "pages": pages, "loans_at_once": loans, "km_to_library": far, "late": _yes(r, s)}


def flats(r, i, late):
    sqm, year, people, floor = round(r.uniform(24, 140)), r.randint(1905, 2023), r.randint(1, 5), r.randint(0, 7)
    heat = _pick(r, [("gas", 5), ("heat pump", 2), ("electric", 2)])
    leak = 0.55 + 0.9 * max(0, min(1, (1990 - year) / 70.0)) + (0.12 if floor == 0 else 0)
    kwh = sqm * leak * {"gas": 1.0, "heat pump": 0.38, "electric": 0.92}[heat] * 7.5 + 160 * people + r.gauss(0, 75)
    return {"sqm": sqm, "year_built": year, "heating": heat, "people": people, "floor": floor, "door_colour": r.choice(["red", "blue", "white", "green"]), "winter_kwh": round(max(60, kwh))}


def tickets(r, i, late):
    words, ch, prio, open_, night = max(3, int(r.lognormvariate(4.1, 0.7))), r.choice(["mail", "chat", "phone"]), r.choice(["low", "normal", "high"]), r.randint(0, 38), r.random() < 0.3
    s = -2.6 + 0.0075 * min(words, 400) + {"low": -0.7, "normal": 0.0, "high": 1.5}[prio] + 0.045 * open_ + (0.7 if night else 0) - (0.6 if ch == "phone" else 0)
    return {"channel": ch, "priority": prio, "words_in_message": words, "open_tickets": open_, "at_night": "yes" if night else "no", "needed_a_specialist": _yes(r, s)}


def boats(r, i, late):
    knots, hours, load, wind, hull = round(r.uniform(4, 24), 1), round(r.uniform(0.5, 9), 1), round(r.uniform(0, 12), 1), round(r.uniform(0, 30)), r.choice(["narrow", "wide"])
    lit = hours * (0.6 + 0.028 * knots ** 2) * (1 + 0.025 * load) * (1.18 if hull == "wide" else 1) * (1 + 0.006 * wind)
    return {"speed_knots": knots, "hours": hours, "cargo_tonnes": load, "wind_knots": wind, "hull": hull, "fuel_litres": round(max(0.5, lit * r.gauss(1, 0.07)), 1)}


def orchard(r, i, late):
    low, wind, cloud, bloom, slope = round(r.gauss(0.6, 2.4), 1), round(r.uniform(0, 28)), r.randint(0, 100), r.randint(0, 100), r.choice(["valley", "slope", "top"])
    s = -1.4 - 1.15 * low - 0.06 * wind - 0.012 * cloud + 0.02 * bloom + {"valley": 1.0, "slope": -0.3, "top": -0.4}[slope]
    return {"lowest_temp_c": low, "wind_kmh": wind, "cloud_pct": cloud, "bloom_pct": bloom, "place": slope, "frost_damage": _yes(r, s)}


def printer(r, i, late):
    pages, colour, copies, paper, rush = r.randint(4, 320), r.random() < 0.45, int(r.lognormvariate(4.2, 0.9)) + 5, r.choice(["matt", "gloss", "recycled"]), r.random() < 0.2
    hours = 1.1 + pages * copies / 5200.0 * (1.7 if colour else 1) * {"matt": 1.0, "gloss": 1.25, "recycled": 1.1}[paper] + (1.4 if rush else 0)
    return {"pages": pages, "copies": copies, "colour": "yes" if colour else "no", "paper": paper, "rush_job": "yes" if rush else "no", "press_hours": round(max(0.4, hours * r.lognormvariate(0, 0.22)), 1)}


def gym(r, i, late):
    ahead, past, hour, kind, remind = r.randint(0, 28), min(9, int(r.expovariate(0.7))), r.choice([6, 7, 9, 12, 17, 18, 19, 20]), r.choice(["yoga", "spinning", "boxing", "swim"]), r.random() < 0.5
    s = -4.0 + 0.14 * ahead + 1.1 * past + (1.3 if hour <= 7 else 0) - (1.5 if remind else 0)
    return {"booked_days_ahead": ahead, "earlier_no_shows": past, "class_hour": hour, "class_type": kind, "reminder_sent": "yes" if remind else "no", "no_show": _yes(r, s)}


def repairs(r, i, late):
    age, model, faults, tech, dist = round(r.uniform(0, 15), 1), r.choice(["A2", "B1", "B4", "C7"]), r.randint(1, 5), r.randint(1, 10), round(r.uniform(1, 60))
    h = 0.7 + 0.55 * faults + 0.05 * age * faults + {"A2": 0.0, "B1": 0.4, "B4": 1.3, "C7": 0.2}[model] - 0.07 * tech
    return {"machine": model, "machine_age_years": age, "faults_reported": faults, "technician_years": tech, "km_to_site": dist, "repair_hours": round(max(0.3, h + r.gauss(0, 0.4)), 1)}


def _d(key, title, fn, task, target, story, unit, trap, cost=None, n=600, m=300, group="", also=""):
    return {"key": key, "title": title, "fn": fn, "task": task, "target": target, "story": story, "unit": unit, "trap": trap, "cost": cost, "n": n, "m": m, "group": group, "also": also}


LIST = [
    _d("cafe", "The queue at the counter", cafe, "regression", "minutes_waited", "A coffee bar wants to tell people how long they will wait.", "minutes",
       "People ahead matters only together with staff on shift: ten people and five baristas is quick. The playlist number is noise."),
    _d("bikes", "Bikes that come back late", bikes, "binary", "returned_late", "A city bike scheme wants to know which trips will come back late, so the next rider isn't left waiting.", "",
       "A low battery only matters below about 30 percent: a step, not a line.", cost=(1, 4)),
    _d("greenhouse", "Tomatoes under glass", greenhouse, "regression", "kilos_per_m2", "A greenhouse wants to predict its harvest from the climate inside.", "kilos per square metre",
       "Warmer is better up to about 23 or 24 degrees and worse after that, so a straight line sees nothing. And -999 in humidity is a broken sensor, not a number."),
    _d("parcels", "Parcels that arrive broken", parcels, "binary", "damaged", "A courier wants to know which parcels need a second look before they leave.", "",
       "claim_number is only filled in after the damage. It makes a model look nearly perfect, and it is empty in the file with new parcels.", cost=(1, 15), n=900),
    _d("library", "Books that come back late", library, "binary", "late", "A small library wants to send a kind reminder before a book is late.", "",
       "The same readers return again and again, and each has a habit. Test on readers the model has not met, because the new file is full of them.", cost=(1, 3), group="reader_id"),
    _d("flats", "Heat for a winter", flats, "regression", "winter_kwh", "A housing co-op wants to estimate the winter energy of a flat before anyone moves in.", "kWh",
       "Size, age of the building and kind of heating multiply each other. A model that only adds them up misses the large old flats. The door colour is noise."),
    _d("tickets", "Who needs a specialist?", tickets, "binary", "needed_a_specialist", "A help desk wants to send the hard questions to a specialist at once.", "",
       "Long messages count up to about 400 words; after that, longer says nothing more.", cost=(2, 5)),
    _d("boats", "Fuel for the ferry", boats, "regression", "fuel_litres", "A harbour wants to know how much fuel a trip will burn.", "litres",
       "Fuel grows with the square of the speed and is multiplied by the hours. Predicting fuel per hour first is a good trick."),
    _d("orchard", "Frost in the orchard", orchard, "binary", "frost_damage", "A fruit grower has only 160 nights on record and must decide when to run the heaters.", "",
       "There is little data, so a simple model with the lowest temperature, the place and the bloom beats a large one that memorises nights.", cost=(1, 6), n=160),
    _d("printer", "Hours on the press", printer, "regression", "press_hours", "A print shop plans its day. A job that runs over costs three times as much as an hour left empty.", "hours",
       "Too low is three times as bad as too high, so the best answer lies above the middle: aim for the value that is only passed a quarter of the time.", cost=(3, 1)),
    _d("gym", "The empty place in class", gym, "binary", "no_show", "A gym wants to know which booked places will stay empty, to let people on the waiting list in.", "",
       "Offering a place that turns out to be taken upsets people more than an empty place, so say yes only when quite sure.", cost=(4, 1)),
    _d("repairs", "How long is the repair?", repairs, "regression", "repair_hours", "A repair service wants to plan visits.", "hours",
       "Old machines take longer mostly when several things are broken: age and faults work together. The distance has nothing to do with the repair."),
]
BY = {d["key"]: d for d in LIST}


def public(d):
    return {"key": d["key"], "title": d["title"], "story": d["story"], "target": d["target"], "task": d["task"], "unit": d["unit"], "cost": list(d["cost"]) if d["cost"] else None, "rows": d["n"], "new_rows": d["m"],
            "group": d["group"]}


def _cell(v):
    s = str(v)
    return '"' + s.replace('"', '""') + '"' if any(c in s for c in ',"\n') else s


def _csv(rows, cols):
    return "\n".join([",".join(cols)] + [",".join(_cell(r[c]) for c in cols) for r in rows]) + "\n"


class _Rng(random.Random):
    seed_base = 0


def make(key, seed, n=None, m=None):
    d = BY[key]
    r = _Rng("%s|%s" % (key, seed))
    r.seed_base = r.randint(0, 10 ** 6)
    train = [d["fn"](r, i, False) for i in range(n or d["n"])]
    new = [d["fn"](r, i, True) for i in range(m or d["m"])]
    cols = list(train[0])
    return {"train": _csv(train, cols), "new": _csv(new, [c for c in cols if c != d["target"]]), "answers": [x[d["target"]] for x in new]}


def median(values):
    s = sorted(values)
    k = len(s)
    return s[k // 2] if k % 2 else (s[k // 2 - 1] + s[k // 2]) / 2.0


def quantile(values, q):
    s = sorted(values)
    at = (len(s) - 1) * q
    lo = int(at)
    hi = min(lo + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (at - lo)


def error(d, truth, guess):
    """Lower is better, always: cost per 100 rows for yes/no, the average miss (or its cost) for numbers."""
    if d["task"] == "binary":
        fp, fn = d["cost"]
        return 100.0 * sum(fp if g == "yes" and t == "no" else fn if g == "no" and t == "yes" else 0 for t, g in zip(truth, guess)) / max(len(truth), 1)
    lo, hi = d["cost"] or (1, 1)
    return sum(lo * (t - g) if t > g else hi * (g - t) for t, g in zip(truth, guess)) / max(len(truth), 1)


def lazy(d, train_csv, truth):
    """The laziest answer and what it costs: always yes or always no, or always the same number (from the training file)."""
    if d["task"] == "binary":
        options = [("always %s" % a, error(d, truth, [a] * len(truth))) for a in ("no", "yes")]
        return min(options, key=lambda x: x[1])
    lines = train_csv.strip().split("\n")
    at = lines[0].split(",").index(d["target"])
    ys = [float(x.split(",")[at]) for x in lines[1:]]   # the target has no commas or quotes
    lo, hi = d["cost"] or (1, 1)
    v = quantile(ys, lo / float(lo + hi))
    return ("always %s" % round(v, 2), error(d, truth, [v] * len(truth)))
