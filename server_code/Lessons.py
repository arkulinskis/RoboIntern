"""Complete one-hour lessons for instructors: slides, a handout for students, and the answers.

    lesson_list()            title, aim and plan of every lesson, the slides and handout of the open one(s) (anyone)
    lesson_get(slug)         slides and handout, or {"locked": True}
    lesson_answers(slug)     only for signed-in instructors with a class of their own, and only for lessons they may use
    lesson_data(slug)        the practice file of the lesson (invented rows, Teaching.py)

The first lesson is free, the others belong to the class pack (Lifetime.has_class_pack). We can't check who is a teacher: an
account with a class is all that is asked, and the page says so. Every number in the answers was read from the Lab with the lesson's own file
(seed SEED), and tools/testing/codegen/lessons.js reads them again.
A slide = {"t": title, "p": [paragraphs], "l": [list], "say": what the teacher says or does}.
"""
import anvil.server
from anvil.tables import app_tables

from . import common as C
from . import Lifetime, Teaching

SEED = "lesson"

LIST = [
    {"slug": "leak", "free": True, "data": "parcels", "title": "The column that knew the answer",
     "aim": "Students find a column that was written down after the outcome, and see how a near-perfect score falls once it is gone.",
     "need": "A browser per student or pair. No Python and no maths beyond percentages.",
     "plan": [["0 to 8", "Slides 1 to 3: the parcel problem"], ["8 to 20", "Open the file in the Lab, note the first score (handout 1 and 2)"], ["20 to 32", "Hunt for the suspicious column (handout 3)"],
              ["32 to 42", "Take it out, race again, hand in the choice (handout 4)"], ["42 to 55", "Compare as a class, slides 6 to 8"], ["55 to 60", "Exit question"]],
     "slides": [
         {"t": "Which parcels arrive broken?", "p": ["A courier looks at every parcel before it leaves. Looking twice takes time, so they want to do it only for the risky ones.", "We have 900 old parcels. For each one we know what it was, how it travelled, and whether it arrived broken."],
          "say": "Ask: what would you want to know about a parcel to guess whether it breaks? Collect five ideas on the board before you show the columns. The rows are invented, say so."},
         {"t": "What the file holds", "l": ["weight_kg, fragile, packaging: known when the parcel is packed", "distance_km, handovers: known from the route", "claim_number", "damaged: yes or no, the answer we want to predict"],
          "say": "Do not comment on claim_number. If somebody asks what it is, say: good question, keep it."},
         {"t": "Score of a lazy guess", "p": ["107 of the 900 parcels arrived broken: about 12 in 100.", "Somebody who always says \"no\" is right for 88 in 100 parcels and never finds a broken one.", "So we use a score that is 0.5 for guessing and 1 for perfect: the ROC AUC."],
          "say": "The point: a high accuracy can be worthless. You need no formula for the AUC. It is the chance that a broken parcel gets a higher score than a whole one."},
         {"t": "Your turn: the first race", "l": ["Open the class file in the Lab", "Look at the race against the lazy guess, on the right", "Write down the best score", "Would you trust it?"],
          "say": "Handout 1 and 2. The best score is about 0.97. Let them enjoy it for a minute."},
         {"t": "Too good to be true?", "l": ["Look at the X-ray and at the leak check", "For every column ask one question: did we know this before the parcel left?"],
          "say": "Handout 3. If a pair is stuck, ask them to sort the rows by claim_number in their heads: who has one?"},
         {"t": "The culprit", "p": ["claim_number is only filled in when somebody reports the damage. It does not predict the damage, it follows from it.", "For a parcel that is still in the building the field is always empty. A model that leans on it is blind on the day it is needed."],
          "say": "This is called a leak: the answer leaks into the questions. Take the column out and race again."},
         {"t": "What is left is real", "p": ["Without the claim number the best score falls from about 0.97 to about 0.81.", "That is a worse number and a better model: it uses only what we know in time."],
          "say": "Compare the class results now. Ask one pair that kept the column and one that took it out to explain, if they want to."},
         {"t": "Where else does this happen?", "l": ["Predicting illness from a list that includes the medicine for it", "Predicting who leaves a shop's club from the reason they gave for leaving", "Predicting a late train from a column called minutes_late_at_next_stop"],
          "say": "Let students invent one from their own life. A good test question: could I fill in this cell the day before?"},
         {"t": "Exit question", "p": ["A hospital model has the column \"room\". Patients who are very ill are moved to room 12. Is \"room\" a leak?"],
          "say": "Two minutes, on paper. See the answers for what to accept."}],
     "handout": [
         {"q": "Open the file in the Lab. How many rows does it have, and how many parcels were damaged?", "lines": 1},
         {"q": "Look at the race with the lazy guess. What is the best score, and which small model got it?", "lines": 1},
         {"q": "Go through the columns. For each one: did the courier know it before the parcel left? Which column would you take out, and why?", "lines": 4},
         {"q": "Set that column to \"ignore\" and look at the race again. What is the best score now? Is the model better or worse than before?", "lines": 3},
         {"q": "Finish the sentence for somebody who has never heard of machine learning: \"The first model looked good because ...\"", "lines": 2}],
     "answers": [
         "900 rows, 107 of them damaged (about 12 percent).",
         "About 0.97, by the straight lines (logistic regression). The small trees and the claim number alone come close, about 0.95 and 0.96.",
         "claim_number. It gets a number when the damage is reported, so it exists only after the outcome. All the others are known when the parcel is packed or routed. The Lab says the same: whether the field is blank or filled separates the answers. Accept \"handovers\" as a good doubt: planned handovers are known, actual ones are not.",
         "About 0.81, again by the straight lines. The score is worse, the model is better: it will still work on parcels that have not left. The lazy guess stays at 0.5, so a real part of the answer is in the other columns.",
         "For example: \"... it had already been told which parcels were broken.\" Accept anything that says the information came afterwards.",
         "Exit question: it depends on when the room is recorded. If the room is written down after the doctor judged the patient, it leaks that judgement. If everybody gets a room at the door, it does not. The reasoning counts, not the yes or no."]},
    {"slug": "costs", "free": False, "data": "bikes", "title": "Which mistake is worse?",
     "aim": "Students put a price on both kinds of mistakes and see that the best cut-off, and even the best model, follows from it.",
     "need": "A browser per student or pair. Lesson 1 helps but is not needed.",
     "plan": [["0 to 10", "Slides 1 to 3: two ways to be wrong"], ["10 to 22", "Lab: equal costs (handout 1 and 2)"], ["22 to 36", "Change the costs three times (handout 3)"], ["36 to 44", "Choose costs and hand in (handout 4)"], ["44 to 56", "Compare, slides 6 to 8"], ["56 to 60", "Exit question"]],
     "slides": [
         {"t": "The bike that isn't there", "p": ["A city bike scheme promises the next rider a bike. If the last trip comes back late, the promise breaks.", "They can keep a spare bike ready, but only if they know in time. 160 of 600 old trips came back late."],
          "say": "Invented rows, say so. Ask who has ever stood in front of an empty bike rack."},
         {"t": "Two ways to be wrong", "l": ["False alarm: the model says late, the bike is on time. A spare stands around for nothing.", "Miss: the model says on time, the bike is late. A rider walks."],
          "say": "Let the class vote on which is worse, and by how much. Write the votes down: you need them later."},
         {"t": "A model gives a score, not an answer", "p": ["The model says: this trip has a 30 percent chance of being late.", "Is that a yes? Somebody has to decide from which number on we say yes. That number is the cut-off."],
          "say": "Common belief to break: the cut-off is always 50 percent."},
         {"t": "Your turn: both mistakes cost 1", "l": ["Open the class file in the Lab", "Under \"What does a wrong answer cost?\" fill in 1 and 1", "Note the cost of the lazy guess and of the best model"],
          "say": "Handout 1 and 2."},
         {"t": "Now change the price", "l": ["A miss costs 4", "A miss costs 10", "A false alarm costs 4 and a miss costs 1", "Each time: which cut-off, which model wins, how large is the gain?"],
          "say": "Handout 3. Pairs can split the work."},
         {"t": "The rule behind it", "p": ["Say yes once the chance is above: cost of a false alarm divided by the sum of both costs.", "1 and 1 gives 50 percent. 1 and 4 gives 20 percent. 4 and 1 gives 80 percent."],
          "say": "Derive it in one line if the class likes that: saying yes costs (1 minus p) times F, saying no costs p times M. They are equal at p = F / (F + M). This holds for well calibrated chances; the Lab measures the cut-off instead."},
         {"t": "Who sets the price?", "p": ["The computer can't know what a mistake costs. People decide, and they may disagree: the rider, the owner, the city.", "The choice belongs in the open, next to the model."],
          "say": "Show the class comparison. Did pairs with different prices pick different models?"},
         {"t": "When no model is worth it", "p": ["With a false alarm at 4 and a miss at 1, the best small model saves about 4 percent, and in some folds nothing.", "Then \"never keep a spare\" is a fair answer. A model is not a must."],
          "say": "This slide matters. Knowing when to stop is a skill."},
         {"t": "Exit question", "p": ["A smoke alarm rings when you make toast. Is that a bug or a choice? What are the two costs?"], "say": "Two minutes, on paper."}],
     "handout": [
         {"q": "Open the file in the Lab. How many trips, how many came back late?", "lines": 1},
         {"q": "Fill in 1 and 1. What does the lazy guess cost per 100 rows? What does the best small model cost?", "lines": 2},
         {"q": "Now fill in the table. Read the cut-off from the text under the costs.", "table": ["False alarm costs", "Miss costs", "Cut-off", "Lazy guess", "Best model and its cost"], "rows": [["1", "4"], ["1", "10"], ["4", "1"]]},
         {"q": "Which prices would you choose if you ran the scheme? Give your reason in one sentence, then hand in your choice.", "lines": 3},
         {"q": "For which prices would you use no model at all?", "lines": 2}],
     "answers": [
         "600 trips, 160 late (about 27 percent).",
         "Lazy guess (always \"on time\"): about 26.7. Best: the straight lines, about 19.8.",
         "1 and 4: cut-off 20 percent, lazy guess 73.3 (always \"late\"), best the small trees with about 47.5. 1 and 10: cut-off 9 percent, lazy guess 73.3, best the small trees with about 65. 4 and 1: cut-off 80 percent, lazy guess 26.7 (always \"on time\"), best the small trees with about 25.7. Note how the lazy guess itself changes sides.",
         "Open. A good answer names who pays for each mistake. Be careful when a pair picks extreme prices without a reason.",
         "When the gain is close to zero or changes sign between the folds, as with 4 and 1: about 4 percent on average, from 9 percent worse to 13 percent better. With 1 and 10 the gain is small too, about 11 percent.",
         "Exit question: a choice. A false alarm costs a moment of noise, a miss can cost a life, so the makers set the cut-off very low. \"A bug\" is fine if the student argues that people then switch the alarm off, which has a cost as well."]},
    {"slug": "small", "free": False, "data": "orchard", "title": "Beat the lazy guess, with little data",
     "aim": "Students judge whether 160 rows can support a model, and see why a simple model can beat a clever one.",
     "need": "A browser per student or pair. Works best after lesson 2.",
     "plan": [["0 to 10", "Slides 1 to 3: little data"], ["10 to 20", "Is it enough? (handout 1 and 2)"], ["20 to 34", "The race and its spread (handout 3)"], ["34 to 44", "Pick a model, read why, hand in (handout 4)"], ["44 to 56", "Compare, slides 6 to 8"], ["56 to 60", "Exit question"]],
     "slides": [
         {"t": "One hundred and sixty nights", "p": ["A fruit grower has notes of 160 spring nights. On 33 of them the blossom froze.", "Heaters save the blossom, but they cost fuel. Can 160 nights teach a model when to switch them on?"], "say": "Invented rows, say so. Take a show of hands: enough data, yes or no?"},
         {"t": "What counts is the rare answer", "p": ["160 nights sounds like something. But only 33 of them show what frost looks like.", "And five columns make about six numbers to learn."], "say": "Compare with learning a language from 33 sentences."},
         {"t": "How much is enough?", "l": ["An old rule asks for 10 rows of the rarer answer per number to learn: here 60", "In a study with medical data, simple models became steady between 20 and 50 per number", "Flexible models were still moving at 200"],
          "say": "The study: van der Ploeg, Austin and Steyerberg, 2014. Say clearly that this is a range and not a law. A strong pattern needs less."},
         {"t": "Your turn", "l": ["Open the class file in the Lab", "Read \"Is it enough data?\"", "Look at the race, and at the plus or minus behind every score"], "say": "Handout 1 to 3."},
         {"t": "Read the spread", "p": ["Every score comes from five rounds with other test nights. The plus or minus says how much it moved.", "If two models are closer than their spread, you can't tell which one is better."], "say": "The straight lines score about 0.90 plus or minus 0.04, the small trees about 0.85 plus or minus 0.05. Close, but the simple one is not behind."},
         {"t": "Pick one, and read why", "l": ["Click a few models in the ranking", "Read the box \"about your pick\" above the code", "Which reason comes from your own columns?"], "say": "Handout 4. A neural network gets a clear no here, logistic regression a yes."},
         {"t": "Simple is not second best", "p": ["A model with much freedom can learn the 33 nights by heart. It looks clever on old nights and fails on new ones.", "With little data, less freedom is a strength."], "say": "Show the class comparison. Did many pick a big model? Ask what made them trust it."},
         {"t": "What would help?", "l": ["More nights, above all more frost nights", "Fewer columns: keep the ones a grower trusts", "Say how sure you are, next to every answer"], "say": "Collect ideas first, then show the list."},
         {"t": "Exit question", "p": ["Ten coin flips gave eight heads. How sure are you that the coin is unfair? What would you do next?"], "say": "Two minutes, on paper."}],
     "handout": [
         {"q": "Open the file in the Lab. How many nights, how many with frost damage?", "lines": 1},
         {"q": "Read \"Is it enough data?\". How many rows of the rarer answer does the rule ask for with logistic regression, and how many do we have? What does that mean?", "lines": 3},
         {"q": "Fill in the scores from the race, with the plus or minus.", "table": ["", "Score", "Plus or minus"], "rows": [["Lazy guess"], ["One column"], ["Straight lines"], ["Small trees"]]},
         {"q": "Click logistic regression and then the neural network (MLP). What does the Lab say about each? Pick your model and hand it in.", "lines": 3},
         {"q": "The grower asks: \"So can I trust it?\" Answer in two sentences.", "lines": 3}],
     "answers": [
         "160 nights, 33 with damage (about 21 percent).",
         "It asks for 60 to 300 and we have 33, so the data can't firmly support the question yet. A test set would hold about 32 nights, so an accuracy could be off by about 17 points either way. Good students notice that the race still shows a gain: the pattern is strong. Both are true.",
         "Lazy guess 0.50, no spread. One column (the lowest temperature) about 0.85 plus or minus 0.06. Straight lines about 0.90 plus or minus 0.04. Small trees about 0.85 plus or minus 0.05.",
         "Logistic regression: a fine pick, easy to explain. MLP: little to learn from, it can memorise the rows instead of the pattern. Any simple model with a reason is a good answer.",
         "For example: \"It is clearly better than guessing on your old nights. With only 33 frost nights it can still be wrong, so use it as advice and keep writing down every night.\" Accept anything that says both useful and unsure.",
         "Exit question: not sure at all. A fair coin gives eight or more of the same side in about 11 of 100 tries (exactly 10.9 percent). Next step: flip more often. Decide beforehand how many flips."]},
]
BY = {x["slug"]: x for x in LIST}


def allowed(lesson, user):
    return bool(lesson["free"]) or Lifetime.has_class_pack(user)


def _head(x, user):
    return {"slug": x["slug"], "title": x["title"], "aim": x["aim"], "need": x["need"], "plan": x["plan"], "free": x["free"], "open": allowed(x, user), "slides": len(x["slides"]),
            "data": Teaching.public(Teaching.BY[x["data"]])}


@anvil.server.callable
def lesson_list():
    me = C.me()
    return C.ok(lessons=[_head(x, me) for x in LIST], gate=Lifetime.gate_on())


@anvil.server.callable
def lesson_get(slug):
    x, me = BY.get(slug if isinstance(slug, str) else ""), C.me()
    if x is None:
        return C.fail("There is no such lesson.")
    out = _head(x, me)
    if not out["open"]:
        return C.ok(locked=True, **out)
    out["slides"] = x["slides"]
    return C.ok(locked=False, handout=x["handout"], **out)


@anvil.server.callable(require_user=True)
def lesson_answers(slug):
    """The answers never leave the server for a student or a visitor."""
    me, x = C.require_user(), BY.get(slug if isinstance(slug, str) else "")
    if x is None:
        return C.fail("There is no such lesson.")
    if not C.is_admin(me) and len(app_tables.classes.search(owner=me)) == 0:
        return dict(C.fail("The answers are for instructors. Make a class first, then they open."), need="class")
    if not allowed(x, me):
        return dict(C.fail("This lesson is part of the class pack."), locked=True)
    return C.ok(answers=x["answers"])


@anvil.server.callable
def lesson_data(slug):
    x = BY.get(slug if isinstance(slug, str) else "")
    if x is None or not allowed(x, C.me()):
        return C.fail("This lesson is part of the class pack.")
    d = Teaching.BY[x["data"]]
    return C.ok(name=d["key"] + ".csv", text=Teaching.make(d["key"], SEED)["train"], target=d["target"], task=d["task"], group=d["group"], title=x["title"])
