"""Read my results (client_code/readout.py) on printouts of the current listings: the race, the costs, the groups.
    python tools/testing/test_readout.py      (check.py runs this)
"""
import importlib.util
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("readout", ROOT / "client_code" / "readout.py")
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)

COST = """698 rows, classes: ['no', 'yes']  (positive = 'yes')

Baseline race (5 folds of the training rows, cost per 100 rows, lower is better):
  lazy guess         48.8172  +/- 4.1700   (the cheaper of always yes and always no)
  simple model       63.6559  +/- 37.4058   (logistic regression on the same columns)
  this model         41.0753  +/- 5.0159
  real gain          +7.7419  (+16.1%; +12.2% to +20.5% across the folds; better in 5 of 5)

Holdout (140 rows):
  accuracy           0.7929   (always 'no': 0.4857)
  balanced accuracy  0.7913
  ROC AUC            0.8593   (0.5 = coin flip)
  cost per 100 rows  42.8571   (always 'no': 257.1429, always 'yes': 48.5714)
  cut-off            0.1870   (answer 'yes' from this score on; calibrated scores would use 0.1667)
  misses             2 of 72, false alarms 50 of 68

Errors by group (605 rows, each predicted by a model that had not seen it):
  sex, wrong answers:
    alpha                    31.1%   (24.5% to 38.5%)   n 164
    delta                    50.7%   (42.6% to 58.8%)   n 142
    gap 19.6 points between alpha and delta (+4.8 to +33.4): probably more than chance
  sex, missed among real 'yes':
    alpha                    2.2%   (0.6% to 7.8%)   n 89
    delta                    too few rows to say (n 28, under 30)
    not enough groups of that size to compare
  A gap is a question, not a verdict. Look at: fewer training rows for that group, columns that mean something

What the model leans on:
  tickets                          +0.1569
  spend                            +0.1472  (key driver)
"""
FLAT = """Baseline race (3 earlier cut-offs, mean absolute error, lower is better):
  lazy guess         1,021.5619  +/- 2.0928   (last season again)
  this model         1,019.2595  +/- 0.2657
  real gain          +2.3024  (+0.2%; -1.2% to +2.1% across the cut-offs; better in 2 of 3)

Holdout: last 14 periods of 3 series
  MAE    4.8525   (seasonal naive: 10.3381, skill +53.1%)
"""


def main():
    m = R.parse(COST)
    assert m["race"]["gain"] == 16.1 and m["race"]["wins"] == 5 and len(m["race"]["rows"]) == 3, m
    assert m["cut"] == 0.187 and m["cut_for"] == "yes" and m["cost"] == 42.8571 and m["misses"] == 2 and m["alarm_of"] == 68
    g = m["groups_checked"]
    assert [x["what"] for x in g] == ["wrong answers", "missed among real 'yes'"], g
    assert g[0]["gap"] == 19.6 and g[0]["points"] and not g[0]["chance"] and g[1]["small"] == ["delta"]
    titles = [i["title"] for i in R.read(m)]
    assert "Real gain over the lazy guess: +16%" in titles and "Errors differ by sex" in titles, titles
    assert "Too few rows to judge: delta" in titles
    assert len(m["importances"]) == 2
    m = R.parse(FLAT)
    assert m["race"]["rows"][0]["mean"] == 1021.5619
    assert R.headline(m, R.read(m))["title"] == "No real gain over the lazy guess"
    for text in R.EXAMPLES.values():  # printouts of older listings still read as before
        old = R.parse(text)
        assert "race" not in old and old["groups_checked"] == [] and R.headline(old, R.read(old))["title"]
    print("ok: race, costs and groups are read")


if __name__ == "__main__":
    main()
