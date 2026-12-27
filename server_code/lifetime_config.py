"""What lifetime access means in THIS app (Lifetime.py is the same in every app; this file is the app's own).

    APP_NAME   shown on the offer and on the Stripe receipt
    FREE       what everyone gets (shown on the offer, so people see what they keep)
    PAID       what the one-time price unlocks (shown on the offer); keep each line short
    PRICE      the one-time price in US dollars
    CLASS_PACK a second one-time purchase, for instructors: price, line (Stripe), free and paid lists (Classes.py, Lessons.py)
    CAPS       fair-use limits for lifetime buyers per month, e.g. {"scans": 20} (check with Lifetime.within_cap)
    FREE_CAPS  the same limits for free users, e.g. {"scans": 3}
Written by tools/lifetime_rollout.py from APP_MAKER/money/lifetime/plan.json; edit freely afterwards.
"""
APP_NAME = "RoboIntern"
FREE = [
    "The Lab, the data X-ray and the Leak check",
    "train.py and predict.py for every model",
    "The Atlas, the Casebook and Leak Hunt",
    "The weekly challenge, model cards, and one class of up to 10 students",
    "5 saved listings in your notebook",
]
PAID = [
    "The production pack for every listing: input guard, safe predictions, drift monitor, self-test, runbook",
    "As many saved listings as you like",
]
PRICE = 29
CLASS_PACK = {
    "price": 199,
    "line": "One payment per instructor: up to 20 classes of 150 students and every lesson plan, for the life of the product.",
    "free": ["One class of up to 10 students, with everything a class can do", "The first one-hour lesson: slides, handout and answers"],
    "paid": ["Up to 20 classes with 150 students each", "Every one-hour lesson: slides, handout and answers", "Lifetime access for you is included"],
}
CAPS = {}
FREE_CAPS = {}
