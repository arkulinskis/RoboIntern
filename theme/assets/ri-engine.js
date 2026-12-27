/* ri-engine.js: RoboIntern's brain, unchanged from the JavaScript version (web/pages/_atlas_data, _cases_data,
   _engine): RI.MODELS / FEATURES / VALIDATION / METRICS (the Atlas), RI.INDUSTRIES / SHAPES / CASES (the Casebook),
   RI.parse, recommend, generate (the code writer), highlight, codeBlock / wireCode, notebook, tex / mtext (KaTeX).
   Needs app-kit.js (UI.esc, UI.icon, UI.ICONS) and ri-kit.js (UI.toast). tools/testing/codegen reads this file. */
/* ---- _atlas_data */
(function () {
  'use strict';
  var RI = window.RI = window.RI || {};
  var T = String.raw;

  RI.FAMILIES = {
    baseline: { name: 'Baselines', n: 1, blurb: 'The forecasts every model has to beat. If you skip them you can\'t tell whether a clever model helps.' },
    linear: { name: 'Linear & generalised linear', n: 2, blurb: 'A weighted sum of the features, sometimes passed through a link function. Fast, stable, and easy to read.' },
    kernel: { name: 'Instance & kernel methods', n: 3, blurb: 'Predict from similarity to known examples, measured directly or through a kernel.' },
    prob: { name: 'Probabilistic models', n: 4, blurb: 'Model a distribution, not just a point. Uncertainty comes with the prediction.' },
    trees: { name: 'Trees & bagging', n: 5, blurb: 'Axis-aligned splits that capture non-linearity and interactions on their own. Bagging averages many trees to cut variance.' },
    boosting: { name: 'Gradient boosting', n: 6, blurb: 'Trees added one at a time, each fitted to the remaining errors. The usual winner on tabular data.' },
    neural: { name: 'Neural networks', n: 7, blurb: 'Learned representations. They need data and tuning, and pay off on long sequences and many related series.' },
    classical: { name: 'Classical time series', n: 8, blurb: 'Statistical models of a single series\' level, trend, seasonality and autocorrelation. Hard to beat on short, clean series.' },
    foundation: { name: 'Foundation models', n: 9, blurb: 'Large networks pretrained on huge collections of time series. They forecast your series zero-shot: no training on your data, just inference.' },
    anomaly: { name: 'Anomaly detection', n: 10, blurb: 'No target needed: they learn what normal looks like and score how far each row is from it. A true/false label, if you have one, is only used to measure them.' },
    cluster: { name: 'Clustering', n: 11, blurb: 'Group similar rows without a target: segments, personas, regimes. Judged by how tight and well separated the groups are.' }
  };
  RI.TASKS = { forecast: 'Forecasting', regression: 'Regression', binary: 'Binary classification', multiclass: 'Multiclass classification', anomaly: 'Anomaly detection', cluster: 'Clustering' };
  RI.TASK_SHORT = { forecast: 'Forecast', regression: 'Regression', binary: 'Binary', multiclass: 'Multiclass', anomaly: 'Anomalies', cluster: 'Clusters' };
  RI.ROWS = { xs: '< 1k rows', s: '1k – 10k', m: '10k – 100k', l: '100k – 1M', xl: '> 1M rows' };
  RI.ROW_ORDER = ['xs', 's', 'm', 'l', 'xl'];

  var REG = ['regression'], CLF = ['binary', 'multiclass'], ALL = ['forecast', 'regression', 'binary', 'multiclass'];

  RI.MODELS = [
    /* ---------------------------------------------------------------- baselines */
    { slug: 'naive', name: 'Seasonal naïve', short: 'SNaive', family: 'baseline', tasks: ['forecast'], lib: 'numpy / pandas', pip: [],
      power: 1, interp: 5, speed: 5, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: false, scale: false, tmpl: 'stat',
      summary: 'Each future value is the value from the same point one season earlier. Zero parameters, and a benchmark that is surprisingly hard to beat.',
      eq: T`\hat y_{T+h\mid T} = y_{T+h-m\lceil h/m\rceil}`, eqNote: T`$m$ is the season length (7 for daily data with a weekly cycle, 12 for monthly).`,
      obj: '', intuition: 'Next Monday will look like last Monday. If your fancy model can\'t beat that, it isn\'t learning anything useful. MASE, the standard forecast metric, is literally your error divided by this model\'s error.',
      assumptions: ['The seasonal pattern repeats exactly', 'No trend, or a trend that is negligible over the horizon'],
      params: [['m (season length)', 'by frequency: 24, 7, 52, 12, 4', 'Which earlier value gets copied']],
      pros: ['Instant, no training', 'Impossible to overfit', 'The denominator of MASE'], cons: ['Ignores trend, drivers and holidays', 'Copies last season\'s noise forward'],
      use: 'Always, as the first line of your results table.', complexity: [T`O(1)`, T`O(h)`], related: ['ets', 'theta', 'arima'] },

    /* ---------------------------------------------------------------- linear */
    { slug: 'linreg', name: 'Linear regression (OLS)', short: 'OLS', family: 'linear', tasks: ['regression', 'forecast'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2, interp: 5, speed: 5, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'tab',
      summary: 'Fits the hyperplane that minimises the squared errors. The reference point for every regression problem.',
      eq: T`\hat y = \beta_0 + \sum_{j=1}^{p} \beta_j x_j = \mathbf x^\top\boldsymbol\beta`, eqNote: '',
      obj: T`\hat{\boldsymbol\beta} = \arg\min_{\boldsymbol\beta}\ \lVert \mathbf y - X\boldsymbol\beta \rVert_2^2 = (X^\top X)^{-1}X^\top \mathbf y`,
      intuition: 'Each feature gets one number: how much the prediction moves when that feature goes up by one, holding the others fixed. The model is that list of numbers.',
      assumptions: ['Relationship is linear in the parameters', 'Errors are independent with constant variance', 'Features are not strongly collinear'],
      params: [['fit_intercept', 'True', 'Include β₀']],
      pros: ['Closed-form, instant', 'Coefficients are directly readable', 'Extrapolates trends (for better or worse)'],
      cons: ['Misses non-linearity unless you engineer it', 'Unstable with correlated features', 'Sensitive to outliers'],
      use: 'As a baseline, when you need to explain every coefficient, or when the data is small and roughly linear.', complexity: [T`O(np^2)`, T`O(p)`], related: ['ridge', 'lasso', 'glm'] },
    { slug: 'ridge', name: 'Ridge regression', short: 'Ridge', family: 'linear', tasks: ['regression', 'forecast'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.3, interp: 4.6, speed: 5, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'tab',
      summary: 'Least squares with an L2 penalty that shrinks coefficients toward zero. It stays stable when features are correlated or there are many of them.',
      eq: T`\hat y = \mathbf x^\top \hat{\boldsymbol\beta}_{\text{ridge}}`, eqNote: '',
      obj: T`\hat{\boldsymbol\beta} = \arg\min_{\boldsymbol\beta} \lVert \mathbf y - X\boldsymbol\beta\rVert_2^2 + \alpha\lVert\boldsymbol\beta\rVert_2^2 = (X^\top X + \alpha I)^{-1}X^\top\mathbf y`,
      intuition: 'Adding αI to XᵀX makes the problem well-conditioned. Equivalently it is a Gaussian prior on the weights: a little bias in exchange for much less variance.',
      assumptions: ['Linear relationship', 'Features on comparable scales (standardise first)'],
      params: [['alpha', '1e-3 – 1e3 (log scale)', 'Shrinkage strength; tune with CV']],
      pros: ['Handles multicollinearity', 'Works with p > n', 'Still closed-form'], cons: ['Keeps every feature (no selection)', 'Still linear'],
      use: 'Your default linear model. Many engineered lag features are correlated, which is exactly the case ridge handles.', complexity: [T`O(np^2 + p^3)`, T`O(p)`], related: ['lasso', 'enet', 'bayesridge'] },
    { slug: 'lasso', name: 'Lasso', short: 'Lasso', family: 'linear', tasks: ['regression', 'forecast'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.3, interp: 4.8, speed: 4.8, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'tab',
      summary: 'An L1 penalty drives many coefficients exactly to zero, so the model does its own feature selection.',
      eq: T`\hat y = \mathbf x^\top \hat{\boldsymbol\beta}_{\text{lasso}}`, eqNote: '',
      obj: T`\hat{\boldsymbol\beta} = \arg\min_{\boldsymbol\beta} \tfrac{1}{2n}\lVert \mathbf y - X\boldsymbol\beta\rVert_2^2 + \alpha\lVert\boldsymbol\beta\rVert_1`,
      intuition: 'The L1 ball has corners on the axes, and the optimum tends to land on one, which sets some coefficients to exactly zero. You get a sparse, readable model.',
      assumptions: ['Only a few features truly matter (sparsity)', 'Standardised features'],
      params: [['alpha', '1e-4 – 1 (log scale)', 'Higher means fewer features survive']],
      pros: ['Automatic feature selection', 'Very readable'], cons: ['Picks one of a group of correlated features more or less at random', 'Biased estimates of the survivors'],
      use: 'You have many candidate features and suspect most are noise.', complexity: [T`O(np \cdot \text{iters})`, T`O(p)`], related: ['enet', 'ridge'] },
    { slug: 'enet', name: 'Elastic Net', short: 'ENet', family: 'linear', tasks: ['regression', 'forecast'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.4, interp: 4.6, speed: 4.7, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'tab',
      summary: 'A blend of the ridge and lasso penalties: sparse like lasso, stable with correlated groups like ridge.',
      eq: T`\hat y = \mathbf x^\top \hat{\boldsymbol\beta}`, eqNote: T`$\rho$ = l1_ratio mixes the two penalties.`,
      obj: T`\min_{\boldsymbol\beta}\ \tfrac{1}{2n}\lVert\mathbf y - X\boldsymbol\beta\rVert_2^2 + \alpha\rho\lVert\boldsymbol\beta\rVert_1 + \tfrac{\alpha(1-\rho)}{2}\lVert\boldsymbol\beta\rVert_2^2`,
      intuition: 'Lasso picks one of a group of correlated features. Elastic Net keeps or drops the group together, which is nicer for lag features that move as a pack.',
      assumptions: ['Linear relationship', 'Standardised features'],
      params: [['alpha', '1e-4 – 1', 'Overall strength'], ['l1_ratio', '0.1 – 0.9', '0 = ridge, 1 = lasso']],
      pros: ['Sparse and stable', 'Good with grouped features'], cons: ['Two hyperparameters to tune'],
      use: 'Lots of correlated features and you still want selection.', complexity: [T`O(np \cdot \text{iters})`, T`O(p)`], related: ['lasso', 'ridge'] },
    { slug: 'logreg', name: 'Logistic regression', short: 'Logit', family: 'linear', tasks: CLF, lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.4, interp: 4.8, speed: 5, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'tab',
      summary: 'A linear model of the log-odds. It gives well-calibrated probabilities and coefficients you can read as odds ratios.',
      eq: T`P(y=1\mid\mathbf x) = \sigma(\mathbf x^\top\boldsymbol\beta) = \frac{1}{1+e^{-\mathbf x^\top\boldsymbol\beta}}`, eqNote: T`Multiclass uses the softmax: $P(y=k\mid\mathbf x) = e^{\mathbf x^\top\boldsymbol\beta_k}/\sum_j e^{\mathbf x^\top\boldsymbol\beta_j}$.`,
      obj: T`\min_{\boldsymbol\beta}\ -\sum_i \big[y_i\log p_i + (1-y_i)\log(1-p_i)\big] + \tfrac{1}{2C}\lVert\boldsymbol\beta\rVert_2^2`,
      intuition: 'e^βⱼ is the factor by which the odds multiply when feature j goes up by one. Business people can follow that.',
      assumptions: ['Log-odds linear in the features', 'Independent observations'],
      params: [['C', '1e-3 – 1e2 (log scale)', 'Inverse regularisation'], ['class_weight', '"balanced" for rare positives', 'Reweights the loss']],
      pros: ['Calibrated probabilities', 'Odds-ratio interpretation', 'Fast and robust'], cons: ['Linear decision boundary', 'Needs feature engineering for interactions'],
      use: 'The first classifier to try, and often the one that ships when explanations matter.', complexity: [T`O(np \cdot \text{iters})`, T`O(p)`], related: ['nb', 'catboost', 'tree'] },
    { slug: 'glm', name: 'Poisson GLM', short: 'Poisson', family: 'linear', tasks: ['regression', 'forecast'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.5, interp: 4.5, speed: 4.7, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'tab',
      summary: 'A generalised linear model with a log link, built for non-negative counts (sales units, visits, claims). Predictions can never go negative.',
      eq: T`\log \mathbb E[y\mid\mathbf x] = \mathbf x^\top\boldsymbol\beta \quad\Rightarrow\quad \hat y = e^{\mathbf x^\top\boldsymbol\beta}`, eqNote: 'Swap in TweedieRegressor(power=1.5) for counts with many zeros, or for money amounts.',
      obj: T`\min_{\boldsymbol\beta}\ \tfrac{1}{n}\sum_i \big(e^{\mathbf x_i^\top\boldsymbol\beta} - y_i\,\mathbf x_i^\top\boldsymbol\beta\big) + \tfrac{\alpha}{2}\lVert\boldsymbol\beta\rVert_2^2`,
      intuition: 'Effects multiply instead of add: a promo means +20%, not +20 units. That matches how most counts behave.',
      assumptions: [T`$y \ge 0$`, 'Variance grows with the mean (Poisson: equal to it)'],
      params: [['alpha', '1e-4 – 1', 'L2 strength']],
      pros: ['Respects the count nature of y', 'Multiplicative, readable effects'], cons: ['Overdispersed data needs Tweedie or negative binomial'],
      use: 'Your target is a count or an amount that can\'t be negative.', complexity: [T`O(np \cdot \text{iters})`, T`O(p)`], related: ['linreg', 'lgbm'] },

    /* ---------------------------------------------------------------- kernel / instance */
    { slug: 'knn', name: 'k-nearest neighbours', short: 'kNN', family: 'kernel', tasks: ['regression', 'binary', 'multiclass'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.5, interp: 3, speed: 3, minRows: 'xs', maxRows: 'l', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'tab',
      summary: 'Predicts by averaging (or voting among) the k most similar training rows. No training, all the work happens at query time.',
      eq: T`\hat y(\mathbf x) = \frac{\sum_{i\in N_k(\mathbf x)} w_i\, y_i}{\sum_{i\in N_k(\mathbf x)} w_i},\qquad w_i = \lVert \mathbf x - \mathbf x_i\rVert^{-1}`, eqNote: '',
      obj: '', intuition: '"Show me similar cases." The prediction is literally the outcome of the nearest examples, so you can show them as the explanation.',
      assumptions: ['Similar inputs give similar outputs', 'Distance is meaningful: scale your features'],
      params: [['n_neighbors', '5 – 50', 'Bias–variance knob'], ['weights', 'uniform | distance', 'Closer neighbours count more']],
      pros: ['No training', 'Explains by example', 'Non-parametric'], cons: ['Curse of dimensionality', 'Slow queries on big data', 'Can\'t extrapolate'],
      use: 'Low-dimensional data where "similar cases" is the natural explanation.', complexity: [T`O(1)`, T`O(np)`], related: ['gp', 'svm'] },
    { slug: 'svm', name: 'Support vector machine', short: 'SVM', family: 'kernel', tasks: ['regression', 'binary', 'multiclass'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.2, interp: 2, speed: 2, minRows: 'xs', maxRows: 'm', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'tab',
      summary: 'Finds the maximum-margin boundary (SVC), or the flattest function within an ε-tube (SVR), in a kernel-induced feature space.',
      eq: T`f(\mathbf x) = \sum_i \alpha_i\, K(\mathbf x_i, \mathbf x) + b,\qquad K(\mathbf x,\mathbf x') = e^{-\gamma\lVert\mathbf x-\mathbf x'\rVert^2}`, eqNote: T`Only support vectors have $\alpha_i \neq 0$.`,
      obj: T`\min_{\mathbf w,b,\boldsymbol\xi}\ \tfrac12\lVert\mathbf w\rVert^2 + C\sum_i \xi_i \quad \text{s.t.}\quad y_i(\mathbf w^\top\phi(\mathbf x_i)+b) \ge 1-\xi_i,\ \xi_i\ge 0`,
      intuition: 'Of all boundaries that separate the classes, take the one with the widest margin. The kernel trick gives you curved boundaries without ever computing the curved features.',
      assumptions: ['Scaled features', 'Moderate n (the kernel matrix is n × n)'],
      params: [['C', '0.1 – 100', 'Penalty on margin violations'], ['gamma', '"scale" or 1e-4 – 1', 'RBF width'], ['epsilon (SVR)', '0.01 – 1', 'Tube width']],
      pros: ['Strong on small, high-dimensional data', 'Convex: a unique optimum'], cons: [T`$O(n^2)$–$O(n^3)$ training`, 'Probabilities need extra calibration', 'Hard to explain'],
      use: 'Up to roughly 50k rows of dense numeric features, when trees underperform.', complexity: [T`O(n^2 p) \text{ to } O(n^3)`, T`O(n_{sv}\,p)`], related: ['gp', 'knn', 'logreg'] },

    /* ---------------------------------------------------------------- probabilistic */
    { slug: 'gp', name: 'Gaussian process', short: 'GP', family: 'prob', tasks: ['regression'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.3, interp: 3, speed: 1.5, minRows: 'xs', maxRows: 's', cat: false, miss: false, ivals: true, global: false, scale: true, tmpl: 'tab',
      summary: 'A prior over functions, updated by the data into a posterior. Every prediction comes with a principled standard deviation.',
      eq: T`f \sim \mathcal{GP}\big(0,\,k(\mathbf x,\mathbf x')\big),\quad \mu_* = \mathbf k_*^\top (K+\sigma_n^2 I)^{-1}\mathbf y,\quad \sigma_*^2 = k_{**} - \mathbf k_*^\top(K+\sigma_n^2I)^{-1}\mathbf k_*`, eqNote: 'The kernel encodes what "smooth" means: RBF, Matérn, periodic, or sums of them.',
      obj: T`\max_\theta\ \log p(\mathbf y\mid X,\theta) = -\tfrac12\mathbf y^\top K_\theta^{-1}\mathbf y - \tfrac12\log|K_\theta| - \tfrac n2\log 2\pi`,
      intuition: 'Close to the data the band is narrow. Away from it the band widens back to the prior. The model knows where it doesn\'t know.',
      assumptions: ['A sensible kernel', 'Small data (inverting K is cubic)'],
      params: [['kernel', 'C·RBF + White', 'Shape and smoothness'], ['n_restarts_optimizer', '2 – 10', 'Escape bad local optima']],
      pros: ['Calibrated uncertainty', 'Works on tiny data', 'Kernels encode domain knowledge'], cons: [T`$O(n^3)$: hopeless beyond ~10k rows`, 'Kernel choice matters'],
      use: 'Small, expensive data (experiments, calibration runs, sensors) where error bars matter.', complexity: [T`O(n^3)`, T`O(n)\ \text{mean},\ O(n^2)\ \text{var}`], related: ['bayesridge', 'svm'] },
    { slug: 'bayesridge', name: 'Bayesian ridge', short: 'BayesR', family: 'prob', tasks: ['regression', 'forecast'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.3, interp: 4.5, speed: 4.6, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: true, global: true, scale: true, tmpl: 'tab',
      summary: 'Ridge regression where the penalty and the noise level are learned from the data, and predictions come with a standard deviation.',
      eq: T`\boldsymbol\beta \sim \mathcal N(\mathbf 0, \lambda^{-1}I),\quad y\mid\mathbf x,\boldsymbol\beta \sim \mathcal N(\mathbf x^\top\boldsymbol\beta, \alpha^{-1})`, eqNote: T`$\alpha, \lambda$ get Gamma hyperpriors and are fitted by evidence maximisation.`,
      obj: T`p(y_*\mid\mathbf x_*, \mathcal D) = \mathcal N\!\big(\mathbf x_*^\top\boldsymbol\mu,\ \alpha^{-1} + \mathbf x_*^\top\Sigma\,\mathbf x_*\big)`,
      intuition: 'Same predictions as a well-tuned ridge, plus an honest ± that grows for unusual inputs.',
      assumptions: ['Linear relationship', 'Gaussian noise'],
      params: [['alpha_1 … lambda_2', 'defaults (1e-6)', 'Gamma hyperpriors, rarely touched']],
      pros: ['No regularisation tuning', 'Prediction intervals'], cons: ['Still linear'],
      use: 'You want ridge plus uncertainty without a cross-validation loop.', complexity: [T`O(np^2 + p^3)`, T`O(p^2)`], related: ['ridge', 'gp'] },
    { slug: 'nb', name: 'Naive Bayes', short: 'NB', family: 'prob', tasks: CLF, lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 1.8, interp: 4, speed: 5, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: false, scale: false, tmpl: 'tab',
      summary: 'Bayes\' rule with the "naive" assumption that features are independent given the class. Absurdly fast and a fine baseline.',
      eq: T`P(y=k\mid\mathbf x) \propto P(y=k)\prod_{j=1}^p P(x_j\mid y=k)`, eqNote: T`Gaussian NB uses $x_j\mid y{=}k \sim \mathcal N(\mu_{jk}, \sigma^2_{jk})$.`,
      obj: '', intuition: 'Each feature votes independently, weighted by how typical its value is for each class. The independence assumption is wrong, and the class ranking often comes out right anyway.',
      assumptions: ['Conditional independence of features', 'Gaussian per-class features (GaussianNB)'],
      params: [['var_smoothing', '1e-9 – 1e-6', 'Numerical stability']],
      pros: ['Trains in one pass', 'Works on tiny data'], cons: ['Poorly calibrated probabilities', 'Ignores interactions'],
      use: 'A sanity-check classifier, or text classification with MultinomialNB.', complexity: [T`O(np)`, T`O(pk)`], related: ['logreg'] },

    /* ---------------------------------------------------------------- trees */
    { slug: 'tree', name: 'Decision tree', short: 'Tree', family: 'trees', tasks: ALL, lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.3, interp: 4.6, speed: 4.8, minRows: 'xs', maxRows: 'xl', cat: false, miss: true, ivals: false, global: true, scale: false, tmpl: 'tab',
      summary: 'Recursively splits the data on one feature at a time, choosing the split that makes the children purest. The result reads as a flowchart.',
      eq: T`\hat f(\mathbf x) = \sum_{m=1}^{M} c_m\,\mathbb 1[\mathbf x \in R_m]`, eqNote: T`Each leaf region $R_m$ predicts a constant $c_m$.`,
      obj: T`\text{split}^* = \arg\max_{j,s}\ \Big[I(R) - \tfrac{|R_L|}{|R|}I(R_L) - \tfrac{|R_R|}{|R|}I(R_R)\Big],\quad I_{\text{Gini}} = 1-\textstyle\sum_k p_k^2`,
      intuition: '"If tickets > 3 and plan = basic then churn." You can print it and hang it on the wall.',
      assumptions: ['None about linearity', 'Axis-aligned structure'],
      params: [['max_depth', '3 – 12', 'Complexity'], ['min_samples_leaf', '5 – 100', 'Smoother leaves']],
      pros: ['Fully transparent', 'No scaling needed', 'Captures interactions'], cons: ['High variance: small data changes, different tree', 'Step-shaped predictions'],
      use: 'When the model itself is the explanation, or as a building block.', complexity: [T`O(np\log n)`, T`O(\text{depth})`], related: ['rf', 'extra', 'hgb'] },
    { slug: 'rf', name: 'Random forest', short: 'RF', family: 'trees', tasks: ALL, lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.6, interp: 2.8, speed: 3.5, minRows: 'xs', maxRows: 'l', cat: false, miss: true, ivals: false, global: true, scale: false, tmpl: 'tab',
      summary: 'Hundreds of deep trees, each on a bootstrap sample and a random subset of features, averaged. Robust, hard to break, needs little tuning.',
      eq: T`\hat f(\mathbf x) = \frac1B\sum_{b=1}^{B} T_b(\mathbf x;\ \Theta_b)`, eqNote: T`Averaging $B$ trees with pairwise correlation $\rho$ gives variance $\rho\sigma^2 + \tfrac{1-\rho}{B}\sigma^2$, and feature subsampling lowers $\rho$.`,
      obj: '', intuition: 'Each tree overfits in its own way. The average cancels the quirks and keeps the signal: wisdom of a decorrelated crowd.',
      assumptions: ['Enough rows for bootstraps to differ'],
      params: [['n_estimators', '300 – 1000', 'More is better, slower'], ['max_features', 'sqrt | 0.3 – 0.7', 'Decorrelation'], ['min_samples_leaf', '1 – 20', 'Smoothing']],
      pros: ['Strong out of the box', 'Out-of-bag error for free', 'Rarely overfits badly'], cons: ['Large models', 'Can\'t extrapolate beyond seen targets', 'Usually a step behind boosting'],
      use: 'A strong, low-effort default for tabular data.', complexity: [T`O(B\,n\log n\,\sqrt p)`, T`O(B\cdot\text{depth})`], related: ['extra', 'hgb', 'lgbm'] },
    { slug: 'extra', name: 'Extra trees', short: 'ExtraT', family: 'trees', tasks: ALL, lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.5, interp: 2.6, speed: 4, minRows: 'xs', maxRows: 'l', cat: false, miss: true, ivals: false, global: true, scale: false, tmpl: 'tab',
      summary: 'Extremely randomised trees: like a random forest, but split thresholds are drawn at random. Faster to train, smoother, lower variance.',
      eq: T`\hat f(\mathbf x) = \frac1B\sum_{b} T_b(\mathbf x),\quad s_j \sim \mathcal U\big(\min x_j, \max x_j\big)`, eqNote: 'For each candidate feature a random cut point is drawn, and the best of those random cuts is used.',
      obj: '', intuition: 'Random thresholds add bias but remove a lot of variance. On noisy data that trade often pays.',
      assumptions: ['As random forest'],
      params: [['n_estimators', '300 – 1000', ''], ['max_features', '0.3 – 1.0', '']],
      pros: ['Faster than RF', 'Smoother predictions'], cons: ['Similar limits to RF'],
      use: 'Noisy targets, or when RF is too slow.', complexity: [T`O(B\,n\,\sqrt p\,\text{depth})`, T`O(B\cdot\text{depth})`], related: ['rf'] },

    /* ---------------------------------------------------------------- boosting */
    { slug: 'hgb', name: 'Histogram gradient boosting', short: 'HGB', family: 'boosting', tasks: ALL, lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 4.2, interp: 2.4, speed: 4.3, minRows: 's', maxRows: 'xl', cat: true, miss: true, ivals: false, global: true, scale: false, tmpl: 'tab',
      summary: 'scikit-learn\'s LightGBM-style booster: binned features, native missing values and categoricals, early stopping. No extra dependency.',
      eq: T`F_M(\mathbf x) = F_0 + \nu\sum_{m=1}^{M} h_m(\mathbf x),\qquad h_m \approx -\left.\frac{\partial \ell(y, F)}{\partial F}\right|_{F_{m-1}}`, eqNote: T`$\nu$ is the learning rate; each tree $h_m$ fits the negative gradient (for squared loss, the residuals).`,
      obj: T`\min_{F}\ \sum_i \ell\big(y_i, F(\mathbf x_i)\big) + \text{regularisation}`,
      intuition: 'Gradient descent where each step is a small tree. Every tree corrects what the previous ones got wrong.',
      assumptions: ['Enough rows to support many trees (early stopping helps)'],
      params: [['learning_rate', '0.02 – 0.2', 'Step size'], ['max_iter', '200 – 2000', 'Trees (with early stopping)'], ['max_leaf_nodes', '15 – 63', 'Tree size'], ['l2_regularization', '0 – 10', '']],
      pros: ['Boosting-grade accuracy in pure scikit-learn', 'Handles NaN and categoricals'], cons: ['Fewer knobs than LightGBM', 'No sparse input'],
      use: 'Boosting without installing anything beyond scikit-learn.', complexity: [T`O(M\,n\,p)`, T`O(M\cdot\text{depth})`], related: ['lgbm', 'xgb', 'catboost'] },
    { slug: 'xgb', name: 'XGBoost', short: 'XGB', family: 'boosting', tasks: ALL, lib: 'xgboost', pip: ['xgboost'],
      power: 4.5, interp: 2.2, speed: 3.8, minRows: 's', maxRows: 'xl', cat: false, miss: true, ivals: false, global: true, scale: false, tmpl: 'tab',
      summary: 'Regularised gradient boosting with a second-order (Newton) objective. A long-running Kaggle favourite, and a solid default for tabular data.',
      eq: T`\hat y_i = \sum_{k=1}^{K} f_k(\mathbf x_i),\qquad \Omega(f) = \gamma T + \tfrac12\lambda\lVert\mathbf w\rVert^2`, eqNote: T`$T$ = number of leaves, $\mathbf w$ = leaf weights.`,
      obj: T`\mathcal L^{(t)} \approx \sum_i \big[g_i f_t(\mathbf x_i) + \tfrac12 h_i f_t^2(\mathbf x_i)\big] + \Omega(f_t),\quad w_j^* = -\frac{\sum_{i\in I_j} g_i}{\sum_{i\in I_j} h_i + \lambda}`,
      intuition: 'A Taylor expansion of the loss to second order gives closed-form optimal leaf weights and a split gain formula. The penalty prunes splits that don\'t pay for themselves.',
      assumptions: ['Enough rows; tune regularisation on small data'],
      params: [['n_estimators', '300 – 3000', 'With early stopping'], ['learning_rate', '0.01 – 0.2', ''], ['max_depth', '3 – 10', ''], ['subsample / colsample_bytree', '0.6 – 1.0', 'Stochasticity'], ['reg_lambda', '0 – 10', 'L2 on leaf weights']],
      pros: ['Top-tier accuracy', 'Missing values handled', 'GPU support'], cons: ['Many hyperparameters', 'Needs care to avoid overfitting'],
      use: 'You want maximum tabular accuracy and are willing to tune.', complexity: [T`O(K\,n\,p)`, T`O(K\cdot\text{depth})`], related: ['lgbm', 'catboost', 'hgb'] },
    { slug: 'lgbm', name: 'LightGBM', short: 'LGBM', family: 'boosting', tasks: ALL, lib: 'lightgbm', pip: ['lightgbm'],
      power: 4.6, interp: 2.2, speed: 4.5, minRows: 's', maxRows: 'xl', cat: true, miss: true, ivals: false, global: true, scale: false, tmpl: 'tab',
      summary: 'Leaf-wise, histogram-based gradient boosting. Very fast on large data, and the usual choice for global forecasting models over thousands of series.',
      eq: T`F_M(\mathbf x) = \sum_{m=1}^M \nu\,h_m(\mathbf x)`, eqNote: 'Trees grow leaf-wise (best-first) rather than level-wise. GOSS and EFB speed up training on big, sparse data.',
      obj: T`\text{Gain} = \tfrac12\Big[\frac{G_L^2}{H_L+\lambda} + \frac{G_R^2}{H_R+\lambda} - \frac{(G_L+G_R)^2}{H_L+H_R+\lambda}\Big] - \gamma`,
      intuition: 'Growing the leaf with the biggest loss reduction first gives deeper, more accurate trees per unit of compute. Watch num_leaves on small data.',
      assumptions: ['Enough rows: leaf-wise growth overfits tiny data'],
      params: [['num_leaves', '15 – 255', 'Main complexity knob'], ['learning_rate', '0.01 – 0.1', ''], ['n_estimators', '500 – 5000', 'With early stopping'], ['min_child_samples', '10 – 200', 'Leaf size'], ['feature_fraction / bagging_fraction', '0.6 – 0.9', '']],
      pros: ['Fastest of the big boosters', 'Native categoricals', 'The go-to for lag-feature forecasting'], cons: ['Overfits small data without care'],
      use: 'Big tabular data, and global ML forecasting across many series with lag features.', complexity: [T`O(M\,n\,p)\ \text{(histograms)}`, T`O(M\cdot\text{depth})`], related: ['xgb', 'catboost', 'qgbm'] },
    { slug: 'catboost', name: 'CatBoost', short: 'CatB', family: 'boosting', tasks: ALL, lib: 'catboost', pip: ['catboost'],
      power: 4.6, interp: 2.3, speed: 3.2, minRows: 'xs', maxRows: 'xl', cat: true, miss: true, ivals: false, global: true, scale: false, tmpl: 'tab',
      summary: 'Boosting with ordered target statistics for categorical features and symmetric trees. Excellent defaults, and the best with many high-cardinality categoricals.',
      eq: T`\hat x_{i}^{(j)} = \frac{\sum_{r<i} \mathbb 1[x_r^{(j)} = x_i^{(j)}]\,y_r + a\,p}{\sum_{r<i}\mathbb 1[x_r^{(j)} = x_i^{(j)}] + a}`, eqNote: T`Each categorical value becomes a smoothed target mean computed only from rows before it in a random permutation. That is how it avoids target leakage. $p$ is a prior, $a$ its weight.`,
      obj: T`\text{Ordered boosting: } r_i = y_i - F^{(\sigma, i-1)}(\mathbf x_i)`,
      intuition: 'Target encoding done properly, built into the booster. Symmetric (oblivious) trees act as a strong regulariser and predict very fast.',
      assumptions: ['None special; strong defaults'],
      params: [['iterations', '500 – 5000', ''], ['learning_rate', '0.02 – 0.1', ''], ['depth', '4 – 10', 'Symmetric tree depth'], ['l2_leaf_reg', '1 – 10', '']],
      pros: ['Best-in-class categoricals', 'Great defaults', 'Text features supported'], cons: ['Slower training', 'Bigger install'],
      use: 'Many categorical columns (ids, regions, products), or when you want good results without tuning.', complexity: [T`O(M\,n\,p)`, T`O(M\cdot\text{depth})`], related: ['lgbm', 'xgb'] },
    { slug: 'qgbm', name: 'Quantile gradient boosting', short: 'QGB', family: 'boosting', tasks: ['regression', 'forecast'], lib: 'lightgbm', pip: ['lightgbm'],
      power: 4.2, interp: 2.4, speed: 4.2, minRows: 's', maxRows: 'xl', cat: true, miss: true, ivals: true, global: true, scale: false, tmpl: 'tab',
      summary: 'LightGBM trained on the pinball loss at several quantiles (P10, P50, P90). You get the median forecast and an 80% band.',
      eq: T`\hat q_\tau(\mathbf x) = \arg\min_q\ \mathbb E\big[\rho_\tau(y - q)\big],\qquad \rho_\tau(u) = u\big(\tau - \mathbb 1[u<0]\big)`, eqNote: T`One model per $\tau \in \{0.1, 0.5, 0.9\}$.`,
      obj: T`\min_F \sum_i \rho_\tau\big(y_i - F(\mathbf x_i)\big)`,
      intuition: 'Penalise under-prediction with weight τ and over-prediction with weight 1−τ, and the optimum is the τ-quantile. No distributional assumption needed.',
      assumptions: ['Enough data in the tails for extreme quantiles'],
      params: [['alpha (τ)', '0.05 – 0.95', 'Which quantile'], ['num_leaves, learning_rate', 'as LightGBM', '']],
      pros: ['Distribution-free intervals', 'Asymmetric costs (stock-outs vs. waste)'], cons: ['Quantiles can cross (sort them)', 'Three models to train'],
      use: 'Inventory and capacity decisions where over- and under-forecasting cost different amounts.', complexity: [T`3 \times O(M\,n\,p)`, T`3 \times O(M\cdot\text{depth})`], related: ['lgbm'] },

    /* ---------------------------------------------------------------- neural */
    { slug: 'mlp', name: 'Multilayer perceptron', short: 'MLP', family: 'neural', tasks: ALL, lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.4, interp: 1.5, speed: 2.8, minRows: 's', maxRows: 'l', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'tab',
      summary: 'Fully connected layers with non-linear activations, trained by back-propagation. A universal approximator, with the usual caveats.',
      eq: T`\mathbf h^{(\ell)} = \phi\big(W^{(\ell)}\mathbf h^{(\ell-1)} + \mathbf b^{(\ell)}\big),\qquad \hat y = W^{(L)}\mathbf h^{(L-1)} + b^{(L)}`, eqNote: T`$\phi$ = ReLU; trained with Adam on mini-batches.`,
      obj: T`\min_{\theta}\ \tfrac1n\sum_i \ell\big(y_i, f_\theta(\mathbf x_i)\big) + \alpha\lVert\theta\rVert_2^2`,
      intuition: 'Each layer learns a new set of features from the previous one. On tabular data boosting usually wins, but an MLP adds diversity to an ensemble.',
      assumptions: ['Scaled inputs', 'Enough data'],
      params: [['hidden_layer_sizes', '(64,) – (256, 128)', 'Capacity'], ['alpha', '1e-5 – 1e-2', 'L2'], ['learning_rate_init', '1e-4 – 1e-2', '']],
      pros: ['Smooth function approximation', 'Extends to embeddings, multi-output'], cons: ['Sensitive to scaling and seeds', 'Opaque'],
      use: 'Smooth, high-dimensional numeric problems, or as an ensemble member.', complexity: [T`O(n\,\text{epochs}\,\textstyle\sum_\ell d_\ell d_{\ell-1})`, T`O(\textstyle\sum_\ell d_\ell d_{\ell-1})`], related: ['lstm', 'svm'] },
    { slug: 'lstm', name: 'LSTM', short: 'LSTM', family: 'neural', tasks: ['forecast'], lib: 'PyTorch', pip: ['torch'],
      power: 4, interp: 1.2, speed: 1.5, minRows: 'm', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'torch',
      summary: 'A recurrent network with gated memory cells that read a window of the past and output the next h steps at once.',
      eq: T`\begin{aligned} \mathbf c_t &= \mathbf f_t\odot\mathbf c_{t-1} + \mathbf i_t\odot\tanh(W_c[\mathbf h_{t-1},\mathbf x_t]+\mathbf b_c)\\ \mathbf h_t &= \mathbf o_t\odot\tanh(\mathbf c_t),\quad \mathbf f_t,\mathbf i_t,\mathbf o_t = \sigma(W_{\{f,i,o\}}[\mathbf h_{t-1},\mathbf x_t]+\mathbf b) \end{aligned}`, eqNote: 'The forget gate f decides what to keep. The additive cell update lets gradients flow over long spans.',
      obj: T`\min_\theta \sum_{\text{windows}} \tfrac1h\sum_{k=1}^{h}\big(y_{t+k} - \hat y_{t+k}\big)^2`,
      intuition: 'It reads the recent past like a sentence and keeps a running memory of what matters (the trend, where you are in the season).',
      assumptions: ['Many windows: long series or many related series', 'Scaled inputs'],
      params: [['lookback window', '2–4 × season', 'How far back it reads'], ['hidden size', '32 – 256', ''], ['layers', '1 – 3', ''], ['dropout', '0 – 0.3', '']],
      pros: ['Learns temporal patterns directly', 'One model for many series'], cons: ['Data-hungry', 'Slow to train', 'Often beaten by LightGBM with lags'],
      use: 'Long, high-frequency series (hourly energy, sensors), or thousands of related series.', complexity: [T`O(n\,L\,d^2\,\text{epochs})`, T`O(L\,d^2)`], related: ['gru', 'tcn', 'transformer'] },
    { slug: 'gru', name: 'GRU', short: 'GRU', family: 'neural', tasks: ['forecast'], lib: 'PyTorch', pip: ['torch'],
      power: 4, interp: 1.2, speed: 1.7, minRows: 'm', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'torch',
      summary: 'A leaner recurrent unit with two gates instead of three. Usually as accurate as an LSTM, and faster.',
      eq: T`\mathbf h_t = (1-\mathbf z_t)\odot\mathbf h_{t-1} + \mathbf z_t\odot\tanh\big(W[\mathbf r_t\odot\mathbf h_{t-1}, \mathbf x_t]\big)`, eqNote: T`$\mathbf z_t$ = update gate, $\mathbf r_t$ = reset gate.`,
      obj: T`\min_\theta \sum \lVert \mathbf y_{t+1:t+h} - \hat{\mathbf y}_{t+1:t+h}\rVert_2^2`,
      intuition: 'One gate interpolates between keeping the old memory and writing a new one.',
      assumptions: ['As LSTM'], params: [['hidden size', '32 – 256', ''], ['layers', '1 – 3', '']],
      pros: ['Fewer parameters than LSTM', 'Trains faster'], cons: ['As LSTM'],
      use: 'Same jobs as an LSTM when you want a quicker experiment.', complexity: [T`O(n\,L\,d^2\,\text{epochs})`, T`O(L\,d^2)`], related: ['lstm', 'tcn'] },
    { slug: 'tcn', name: 'Temporal convolutional network', short: 'TCN', family: 'neural', tasks: ['forecast'], lib: 'PyTorch', pip: ['torch'],
      power: 4, interp: 1.3, speed: 2, minRows: 'm', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'torch',
      summary: 'Stacked causal, dilated 1-D convolutions. Parallel to train, with a receptive field that grows exponentially with depth.',
      eq: T`(\mathbf x *_d \mathbf f)(t) = \sum_{i=0}^{k-1} f(i)\,\mathbf x_{t - d\cdot i},\qquad d_\ell = 2^\ell`, eqNote: T`Receptive field $= 1 + (k-1)\sum_\ell d_\ell$: 4 layers of kernel 3 already see 31 steps.`,
      obj: T`\min_\theta \sum \lVert \mathbf y_{t+1:t+h} - \hat{\mathbf y}_{t+1:t+h}\rVert_2^2`,
      intuition: 'Pattern detectors slid along time. Dilation lets the top layers see weeks while the bottom layers see hours.',
      assumptions: ['As LSTM'], params: [['channels', '32 – 128', ''], ['kernel size', '2 – 7', ''], ['levels', '3 – 8', 'Receptive field']],
      pros: ['Trains in parallel (fast on GPU)', 'Stable gradients'], cons: ['Fixed receptive field', 'Data-hungry'],
      use: 'Long sequences where RNNs are slow to train.', complexity: [T`O(n\,L\,k\,c^2\,\text{levels})`, T`O(L\,k\,c^2)`], related: ['lstm', 'transformer'] },
    { slug: 'transformer', name: 'Transformer encoder', short: 'Transf', family: 'neural', tasks: ['forecast'], lib: 'PyTorch', pip: ['torch'],
      power: 4.2, interp: 1.1, speed: 1.2, minRows: 'l', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'torch',
      summary: 'Self-attention over the lookback window: every time step attends to every other. The engine behind TFT, PatchTST and the time-series foundation models.',
      eq: T`\operatorname{Attention}(Q,K,V) = \operatorname{softmax}\!\Big(\frac{QK^\top}{\sqrt{d_k}}\Big)V`, eqNote: 'Positional embeddings tell it the order. Multi-head attention runs several of these in parallel.',
      obj: T`\min_\theta \sum \lVert \mathbf y_{t+1:t+h} - \hat{\mathbf y}_{t+1:t+h}\rVert_2^2`,
      intuition: 'For each step it asks: "which past moments look relevant to me?" and mixes them by that relevance.',
      assumptions: ['Lots of data', 'Careful regularisation'],
      params: [['d_model', '32 – 256', ''], ['heads', '2 – 8', ''], ['layers', '1 – 4', ''], ['dropout', '0.1 – 0.3', '']],
      pros: ['Long-range dependencies', 'Scales with data'], cons: [T`$O(L^2)$ attention cost`, 'Easy to overfit on small data'],
      use: 'Large collections of long series; or start from a pretrained foundation model.', complexity: [T`O(n\,L^2 d\,\text{epochs})`, T`O(L^2 d)`], related: ['tcn', 'lstm'] },

    /* ---------------------------------------------------------------- classical */
    { slug: 'arima', name: 'ARIMA / SARIMAX', short: 'SARIMA', family: 'classical', tasks: ['forecast'], lib: 'statsmodels', pip: ['statsmodels'],
      power: 3, interp: 4, speed: 3.2, minRows: 'xs', maxRows: 'l', cat: false, miss: false, ivals: true, global: false, scale: false, tmpl: 'stat',
      summary: 'Autoregression on differenced values plus moving-average error terms, with seasonal versions of both. Known-ahead drivers enter as exogenous regressors.',
      eq: T`\phi_p(B)\,\Phi_P(B^m)\,(1-B)^d(1-B^m)^D\,y_t = \boldsymbol\beta^\top\mathbf x_t + \theta_q(B)\,\Theta_Q(B^m)\,\varepsilon_t`, eqNote: T`$B$ is the backshift operator, $By_t = y_{t-1}$. $(p,d,q)(P,D,Q)_m$ are the orders.`,
      obj: T`\max\ \log L(\phi,\theta,\Phi,\Theta,\sigma^2\mid y)\quad\text{(Kalman filter, exact likelihood)}`,
      intuition: 'Difference the series until it is stationary, then explain today by yesterday (AR) and by yesterday\'s surprise (MA). The seasonal terms do the same one season back.',
      assumptions: ['Stationary after differencing', 'Linear dynamics', 'Gaussian errors (for intervals)'],
      params: [['(p, d, q)', '(0–3, 0–2, 0–3)', 'Non-seasonal orders'], ['(P, D, Q, m)', '(0–2, 0–1, 0–2, season)', 'Seasonal orders'], ['exog', 'known-ahead drivers', 'SARIMAX regressors']],
      pros: ['Principled intervals', 'Interpretable dynamics', 'Great on short single series'], cons: ['One model per series', 'Slow with long seasons (hourly, m = 24 or 168)', 'Order selection takes care'],
      use: 'A handful of monthly or quarterly series with clear autocorrelation.', complexity: [T`O(n\,(p+q+mP+mQ)^2)`, T`O(h)`], related: ['ets', 'theta', 'prophet'] },
    { slug: 'ets', name: 'Exponential smoothing (ETS)', short: 'ETS', family: 'classical', tasks: ['forecast'], lib: 'statsmodels', pip: ['statsmodels'],
      power: 3, interp: 4.4, speed: 4.2, minRows: 'xs', maxRows: 'l', cat: false, miss: false, ivals: true, global: false, scale: false, tmpl: 'stat',
      summary: 'Holt–Winters as a state-space model: an exponentially weighted level, a (damped) trend and a seasonal component, each updated as data arrives.',
      eq: T`\begin{aligned} \ell_t &= \alpha(y_t - s_{t-m}) + (1-\alpha)(\ell_{t-1} + \phi b_{t-1})\\ b_t &= \beta(\ell_t - \ell_{t-1}) + (1-\beta)\phi b_{t-1}\\ s_t &= \gamma(y_t - \ell_t) + (1-\gamma)s_{t-m}\\ \hat y_{t+h\mid t} &= \ell_t + (\phi+\dots+\phi^h)\,b_t + s_{t+h-m\lceil h/m\rceil} \end{aligned}`, eqNote: T`$\phi < 1$ damps the trend so long-range forecasts flatten out sensibly.`,
      obj: T`\max\ \log L(\alpha,\beta,\gamma,\phi,\ell_0,b_0,s_{0})`,
      intuition: 'Recent observations count more, and the weights decay geometrically into the past. Level, trend and season each get their own memory length.',
      assumptions: ['Stable seasonal shape', 'No external drivers (pure univariate)'],
      params: [['trend', 'add | None (damped)', ''], ['seasonal', 'add | mul | None', ''], ['seasonal_periods', 'season length', '']],
      pros: ['Fast and robust', 'Readable components', 'Strong in forecasting competitions'], cons: ['Can\'t use drivers', 'One model per series'],
      use: 'Many short business series with trend and seasonality, no external drivers.', complexity: [T`O(n\cdot\text{iters})`, T`O(h)`], related: ['theta', 'arima', 'naive'] },
    { slug: 'theta', name: 'Theta method', short: 'Theta', family: 'classical', tasks: ['forecast'], lib: 'statsmodels', pip: ['statsmodels'],
      power: 2.9, interp: 4.3, speed: 4.6, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: true, global: false, scale: false, tmpl: 'stat',
      summary: 'Winner of the M3 competition: deseasonalise, then combine simple exponential smoothing with half the slope of a linear trend.',
      eq: T`\hat y_{T+h\mid T} = \tilde\ell_T + \tfrac{1}{2}\hat b_0\Big(h - 1 + \tfrac1\alpha - \tfrac{(1-\alpha)^T}{\alpha}\Big)`, eqNote: T`Equivalent to SES with drift. $\hat b_0$ is the OLS trend slope, $\tilde\ell_T$ the SES level.`,
      obj: '', intuition: 'Split the series into a long-term line and a short-term wiggle, forecast each the simple way, and recombine.',
      assumptions: ['Roughly linear trend', 'Multiplicative seasonality (removed first)'],
      params: [['period', 'season length', 'Deseasonalising'], ['theta', '2 (classic)', 'Weight on curvature']],
      pros: ['Very fast', 'Very hard to beat on short series'], cons: ['No drivers', 'Linear-trend assumption'],
      use: 'Thousands of short monthly or quarterly series where you need a robust automatic forecast.', complexity: [T`O(n)`, T`O(h)`], related: ['ets', 'naive'] },
    { slug: 'prophet', name: 'Prophet', short: 'Prophet', family: 'classical', tasks: ['forecast'], lib: 'prophet', pip: ['prophet'],
      power: 3.1, interp: 4.2, speed: 3.5, minRows: 'xs', maxRows: 'l', cat: false, miss: true, ivals: true, global: false, scale: false, tmpl: 'prophet',
      summary: 'A decomposable regression: a piecewise-linear trend with automatic changepoints, Fourier seasonalities, holidays and extra regressors, fitted with Stan.',
      eq: T`y(t) = g(t) + s(t) + h(t) + \boldsymbol\beta^\top\mathbf x(t) + \varepsilon_t,\qquad s(t) = \sum_{n=1}^{N}\Big[a_n\cos\tfrac{2\pi n t}{P} + b_n\sin\tfrac{2\pi n t}{P}\Big]`, eqNote: T`$g$ = trend with changepoints (Laplace prior), $h$ = holiday effects, $P$ = period (7, 365.25).`,
      obj: T`\text{MAP estimate with priors: } \delta_j \sim \operatorname{Laplace}(0, \tau),\ a_n, b_n \sim \mathcal N(0, \sigma_s^2)`,
      intuition: 'Curve-fitting, not dynamics: trend plus seasonal waves plus special days. It handles gaps and outliers gracefully, and the components plot explains itself.',
      assumptions: ['Strong, regular seasonality', 'Several seasons of history'],
      params: [['changepoint_prior_scale', '0.001 – 0.5', 'Trend flexibility'], ['seasonality_prior_scale', '0.01 – 10', ''], ['seasonality_mode', 'additive | multiplicative', '']],
      pros: ['Analyst-friendly', 'Missing data OK', 'Holidays and regressors built in'], cons: ['Often beaten by ETS or boosting on accuracy', 'One model per series'],
      use: 'Daily business metrics with strong weekly and yearly patterns and known events.', complexity: [T`O(n\cdot\text{iters})`, T`O(h)`], related: ['ets', 'arima'] },
    { slug: 'var', name: 'Vector autoregression', short: 'VAR', family: 'classical', tasks: ['forecast'], lib: 'statsmodels', pip: ['statsmodels'],
      power: 2.8, interp: 3.8, speed: 4, minRows: 'xs', maxRows: 'l', cat: false, miss: false, ivals: true, global: false, scale: false, tmpl: 'var',
      summary: 'Several numeric series forecast jointly: each one is regressed on the recent past of all of them.',
      eq: T`\mathbf y_t = \mathbf c + \sum_{i=1}^{p} A_i\,\mathbf y_{t-i} + \boldsymbol\varepsilon_t,\qquad \boldsymbol\varepsilon_t \sim \mathcal N(\mathbf 0, \Sigma)`, eqNote: T`$A_i$ are $k\times k$ matrices; the lag order $p$ is chosen by AIC.`,
      obj: T`\hat A = \arg\min \sum_t \lVert \mathbf y_t - \mathbf c - \textstyle\sum_i A_i \mathbf y_{t-i}\rVert^2 \quad\text{(equation-by-equation OLS)}`,
      intuition: 'Does yesterday\'s ad spend move today\'s sales, and vice versa? VAR models those cross-effects (Granger causality, impulse responses).',
      assumptions: ['All series stationary (difference first)', 'Linear interactions', 'Few variables (parameters grow as k²p)'],
      params: [['maxlags', 'up to one season', 'Searched by information criterion'], ['ic', 'aic | bic', '']],
      pros: ['Models feedback between variables', 'Impulse-response analysis'], cons: ['Parameter explosion', 'Needs every variable forecast together'],
      use: 'A few interacting macro or business indicators.', complexity: [T`O(n\,(kp)^2)`, T`O(h\,k^2p)`], related: ['arima'] },

    /* ---------------------------------------------------------------- more neural forecasters */
    { slug: 'nbeats', name: 'N-BEATS', short: 'NBEATS', family: 'neural', tasks: ['forecast'], lib: 'PyTorch', pip: ['torch'],
      power: 4.2, interp: 1.8, speed: 2.4, minRows: 'm', maxRows: 'xl', cat: false, miss: false, ivals: false, global: true, scale: true, tmpl: 'torch',
      summary: 'Deep stacks of fully connected blocks. Each block forecasts part of the future and subtracts what it explained from its input, so the next block works on the remainder. No recurrence, no attention.',
      eq: T`\begin{aligned} \mathbf h_\ell &= \mathrm{FC}^{4}_\ell(\mathbf x_\ell),\qquad \hat{\mathbf x}_\ell = V^{b}_\ell\,\mathbf h_\ell,\qquad \hat{\mathbf y}_\ell = V^{f}_\ell\,\mathbf h_\ell\\ \mathbf x_{\ell+1} &= \mathbf x_\ell - \hat{\mathbf x}_\ell,\qquad \hat{\mathbf y} = \textstyle\sum_\ell \hat{\mathbf y}_\ell \end{aligned}`,
      eqNote: T`$\mathbf x_1$ is the lookback window of the target. Block $\ell$ explains a "backcast" $\hat{\mathbf x}_\ell$ of its input and adds a partial forecast $\hat{\mathbf y}_\ell$. The interpretable variant fixes $V$ to a polynomial (trend) or Fourier (seasonality) basis.`,
      obj: T`\min_\theta \sum_{\text{windows}} \tfrac1h\textstyle\sum_{k=1}^{h} \ell_\delta\big(y_{t+k} - \hat y_{t+k}\big)`,
      intuition: 'Doubly residual: the input path peels off what each block explained, the output path adds up the partial forecasts. Like boosting, but inside one network trained end to end. Drivers enter as extra inputs to every block (the NBEATSx idea).',
      assumptions: ['Many training windows: long series or many related series', 'Scaled inputs'],
      params: [['blocks', '3 – 30', 'Depth of the residual stack'], ['width', '256 – 512', 'Units per fully connected layer'], ['lookback', '2 – 7 × horizon', 'Input window']],
      pros: ['Strong accuracy from a simple architecture', 'Fast to train: no recurrence', 'Interpretable variant splits trend and seasonality'], cons: ['Data-hungry', 'Point forecasts (intervals by conformal here)', 'Horizon fixed at training time'],
      use: 'Many related series with plenty of history, when you want a strong deep model that trains quickly.', complexity: [T`O(n\,B\,(L+h)\,d\,\text{epochs})`, T`O(B\,d^2)`], related: ['tft', 'tcn', 'lstm'] },
    { slug: 'tft', name: 'Temporal Fusion Transformer', short: 'TFT', family: 'neural', tasks: ['forecast'], lib: 'PyTorch', pip: ['torch'],
      power: 4.4, interp: 2.2, speed: 1.1, minRows: 'l', maxRows: 'xl', cat: false, miss: false, ivals: true, global: true, scale: true, tmpl: 'torch',
      summary: 'Variable-selection networks pick the useful inputs, an LSTM encoder–decoder reads the past and the known future, and interpretable attention looks back over the whole window. It outputs quantiles directly.',
      eq: T`\tilde H = \tfrac1m\sum_{j=1}^{m}\operatorname{softmax}\!\Big(\frac{Q W_Q^{(j)}\,(K W_K^{(j)})^\top}{\sqrt{d}}\Big)\,V W_V,\qquad \operatorname{GRN}(\mathbf a) = \operatorname{LayerNorm}\big(\mathbf a + \operatorname{GLU}(W_1\operatorname{ELU}(W_2\mathbf a + \mathbf b_2) + \mathbf b_1)\big)`,
      eqNote: T`The heads share one value projection $W_V$, so the averaged attention weights show which past steps mattered. Gated residual networks (GRN) can switch a whole component off when it doesn't help.`,
      obj: T`\min_\theta \sum_t\sum_{\tau\in\{0.1,\,0.5,\,0.9\}}\sum_{k=1}^{h}\rho_\tau\big(y_{t+k} - \hat q_\tau(t,k)\big)`,
      intuition: 'Built for the real forecasting setup: some inputs are known only in the past, some are known ahead (calendar, promos). Variable-selection weights and attention weights double as explanations.',
      assumptions: ['Lots of windows: tens of thousands', 'A GPU helps a lot'],
      params: [['hidden size', '16 – 256', 'Width of every GRN'], ['attention heads', '1 – 4', ''], ['dropout', '0.1 – 0.3', ''], ['quantiles', '0.1, 0.5, 0.9', 'Outputs and loss']],
      pros: ['Quantile forecasts built in', 'Treats past-only and known-future inputs differently', 'Variable weights and attention explain it'], cons: ['Heavy to train', 'Many moving parts', 'Overkill for a few short series'],
      use: 'Many series with rich drivers (promos, prices, weather) when you need probabilistic forecasts and some explanation.', complexity: [T`O(n\,(L+h)^2 d\,\text{epochs})`, T`O((L+h)^2 d)`], related: ['transformer', 'lstm', 'nbeats'] },

    /* ---------------------------------------------------------------- foundation models (zero-shot) */
    { slug: 'chronos', name: 'Chronos-2', short: 'Chronos', family: 'foundation', tasks: ['forecast'], lib: 'chronos-forecasting', pip: ['chronos-forecasting'],
      power: 4.3, interp: 1.5, speed: 3.6, minRows: 'xs', maxRows: 'xl', cat: false, miss: true, ivals: true, global: true, scale: false, tmpl: 'fm',
      summary: 'Amazon\'s pretrained forecaster. It reads the history of every series, plus past-only and known-ahead covariates, and returns quantile forecasts without any training on your data.',
      eq: T`\hat q_\tau(T{+}1{:}T{+}h) = f_\theta\big(\operatorname{patch}(\tilde{\mathbf y}_{1:T}),\ \tilde{\mathbf X}_{1:T+h}\big),\qquad \tilde y_t = \frac{y_t - \mu}{\sigma}`,
      eqNote: 'An encoder-only transformer over patches of the scaled history. Group attention lets the target, its covariates and (with cross-learning) related series share information. Many quantiles come out at once.',
      obj: T`\min_\theta\ \mathbb E_{\text{series}\sim\mathcal D_{\text{pretrain}}}\sum_\tau\sum_{k=1}^{h}\rho_\tau\big(y_{T+k} - \hat q_\tau(T{+}k)\big)\quad\text{(done once, by Amazon)}`,
      intuition: 'Like a language model that has read a vast number of time series. It recognises level, trend and seasonal shapes in your history and continues them. You only run inference.',
      assumptions: ['Your series look like the kinds it was pretrained on', 'Regular timestamps without gaps'],
      params: [['model', 'amazon/chronos-2 | chronos-bolt-small', 'Covariates vs. a smaller univariate model'], ['context_length', 'model default', 'How much history it reads'], ['cross_learning', 'False | True', 'Share information across series']],
      pros: ['No training: forecasts in seconds', 'Quantiles out of the box', 'Uses covariates and related series'], cons: ['Downloads ~0.5 GB of weights once', 'Fine-tuning is possible but not in this listing', 'Can\'t learn a pattern your history doesn\'t show'],
      use: 'A strong first forecast in minutes, a benchmark for your own models, or many series with little history each.', complexity: [T`0\ \text{(no training)}`, T`O(L^2 d)`], related: ['timesfm', 'transformer', 'naive'] },
    { slug: 'timesfm', name: 'TimesFM 2.5', short: 'TimesFM', family: 'foundation', tasks: ['forecast'], lib: 'timesfm', pip: ['timesfm'],
      power: 4.2, interp: 1.4, speed: 3.4, minRows: 'xs', maxRows: 'xl', cat: false, miss: true, ivals: true, global: true, scale: false, tmpl: 'fm',
      summary: 'Google\'s decoder-only foundation model (200M parameters). It reads up to 16k past steps of each series and forecasts the mean plus deciles, zero-shot.',
      eq: T`\mathbf o_j = \operatorname{Transformer}_{\text{causal}}\big(\operatorname{Res}(\tilde{\mathbf y}_{P(j-1)+1:Pj})\big),\qquad \hat{\mathbf y}_{Pj+1:Pj+H_o} = \operatorname{Res}(\mathbf o_j)`,
      eqNote: T`Input patches of $P = 32$ steps; each output token predicts a longer patch of $H_o$ steps, so long horizons need few autoregressive steps. A separate head gives continuous quantiles.`,
      obj: T`\min_\theta\ \sum_{\text{patches}} \tfrac{1}{H_o}\lVert \mathbf y - \hat{\mathbf y}\rVert_2^2 + \text{quantile loss}\quad\text{(pretraining)}`,
      intuition: 'A GPT for numbers: it reads your history in chunks and writes the next chunk. Pretraining on a very large corpus of real and synthetic series gives it a feel for typical patterns.',
      assumptions: ['Univariate here (covariates need its XReg extra)', 'Enough history for the patterns to show'],
      params: [['max_context', '512 – 16384', 'History it reads'], ['max_horizon', '≥ your horizon', ''], ['use_continuous_quantile_head', 'True', 'Quantile forecasts']],
      pros: ['Zero-shot, long contexts', 'Apache-2.0 weights (version 2.5)', 'Fast batched inference'], cons: ['Ignores your drivers in this listing', 'Large download', 'TimesFM 3.0 weights are non-commercial only'],
      use: 'Long univariate histories (hourly, daily) when you want a strong forecast without building a model.', complexity: [T`0\ \text{(no training)}`, T`O(L^2 d / P^2)`], related: ['chronos', 'transformer'] },

    /* ---------------------------------------------------------------- anomaly detection */
    { slug: 'iforest', name: 'Isolation forest', short: 'iForest', family: 'anomaly', tasks: ['anomaly'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.8, interp: 2.8, speed: 4.6, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: false, scale: false, tmpl: 'anom',
      summary: 'Random trees that split on random features at random thresholds. Anomalies are few and different, so they get isolated in very few splits: a short path means an odd row.',
      eq: T`s(\mathbf x, n) = 2^{-\mathbb E[h(\mathbf x)]/c(n)},\qquad c(n) = 2H(n-1) - \frac{2(n-1)}{n}`,
      eqNote: T`$h(\mathbf x)$ is the path length that isolates $\mathbf x$ in one tree, $c(n)$ the average path length for $n$ points, $H$ the harmonic number. Scores near 1 are anomalies; well below 0.5 is normal.`,
      obj: '', intuition: '"How many random questions does it take to single this row out?" A typical customer takes many. A card buying gold at 4 a.m. in another country takes two.',
      assumptions: ['Anomalies are rare and differ in at least a few features', 'Differences along the axes (rotated structure is harder)'],
      params: [['n_estimators', '100 – 500', 'More trees, steadier scores'], ['max_samples', '256 – 4096', 'Rows per tree: small is the point'], ['contamination', 'expected anomaly share', 'Only sets the flag threshold']],
      pros: ['Fast, near-linear time', 'No scaling, no distance metric', 'Fine in high dimensions'], cons: ['Scores are relative, not probabilities', 'Misses anomalies that only show along diagonals'],
      use: 'The default first detector for tabular data: transactions, logs, sensor snapshots.', complexity: [T`O(t\,\psi\log\psi)`, T`O(t\log\psi)`], related: ['lof', 'ocsvm', 'robustcov'] },
    { slug: 'lof', name: 'Local outlier factor', short: 'LOF', family: 'anomaly', tasks: ['anomaly'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.4, interp: 3, speed: 2.8, minRows: 'xs', maxRows: 'l', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'anom',
      summary: 'Compares the density around each row with the density around its neighbours. A point in a sparse spot next to a dense cluster stands out, even when global distances look normal.',
      eq: T`\operatorname{LOF}_k(\mathbf x) = \frac{1}{|N_k(\mathbf x)|}\sum_{\mathbf o\in N_k(\mathbf x)}\frac{\operatorname{lrd}_k(\mathbf o)}{\operatorname{lrd}_k(\mathbf x)},\qquad \operatorname{lrd}_k(\mathbf x) = \Big(\tfrac{1}{|N_k(\mathbf x)|}\textstyle\sum_{\mathbf o\in N_k(\mathbf x)} \max\big(d_k(\mathbf o),\, d(\mathbf x,\mathbf o)\big)\Big)^{-1}`,
      eqNote: T`$d_k(\mathbf o)$ is the distance from $\mathbf o$ to its $k$-th neighbour. LOF ≈ 1: as dense as the neighbours. LOF ≫ 1: an outlier.`,
      obj: '', intuition: 'A house 2 km from the next is normal in the countryside and very odd in a city centre. LOF judges each point against its own neighbourhood.',
      assumptions: ['Meaningful distances: scaled features', 'Low to moderate dimensions'],
      params: [['n_neighbors', '10 – 50', 'Neighbourhood size'], ['metric', 'euclidean | manhattan', '']],
      pros: ['Finds local anomalies among clusters of different density', 'Explains by neighbours'], cons: ['Slow on big data', 'Curse of dimensionality', 'Sensitive to k'],
      use: 'Data with clusters of different density, where odd means odd for its neighbourhood.', complexity: [T`O(n\log n\,p)\ \text{to}\ O(n^2p)`, T`O(\log n\,p)`], related: ['knn', 'iforest'] },
    { slug: 'ocsvm', name: 'One-class SVM', short: 'OCSVM', family: 'anomaly', tasks: ['anomaly'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.2, interp: 1.8, speed: 2, minRows: 'xs', maxRows: 'm', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'anom',
      summary: 'Learns a boundary around the normal data in a kernel feature space. Points outside it are anomalies.',
      eq: T`f(\mathbf x) = \operatorname{sign}\Big(\sum_i \alpha_i K(\mathbf x_i,\mathbf x) - \rho\Big)`, eqNote: T`$\nu$ is an upper bound on the share of training points left outside, and a lower bound on the share of support vectors.`,
      obj: T`\min_{\mathbf w,\boldsymbol\xi,\rho}\ \tfrac12\lVert\mathbf w\rVert^2 + \frac{1}{\nu n}\sum_i\xi_i - \rho\quad\text{s.t.}\quad \mathbf w^\top\phi(\mathbf x_i)\ge\rho-\xi_i,\ \xi_i\ge0`,
      intuition: 'Push the data away from the origin with the widest possible margin in feature space. Whatever lands on the origin\'s side looks unlike the training data.',
      assumptions: ['Training data you trust to be mostly normal', 'Scaled, mostly numeric features'],
      params: [['nu', '0.001 – 0.2', 'Expected outlier share'], ['gamma', '"scale" or 1e-4 – 1', 'RBF width']],
      pros: ['Smooth, flexible boundary', 'Good novelty detector on clean data'], cons: [T`$O(n^2)$ training or worse`, 'Sensitive to gamma and scaling', 'Many anomalies in training distort it'],
      use: 'Novelty detection on a few thousand clean, numeric rows.', complexity: [T`O(n^2p)\ \text{to}\ O(n^3)`, T`O(n_{sv}\,p)`], related: ['svm', 'iforest'] },
    { slug: 'robustcov', name: 'Robust covariance (MCD)', short: 'MCD', family: 'anomaly', tasks: ['anomaly'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 2.6, interp: 4, speed: 4.2, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'anom',
      summary: 'Fits an ellipse to the bulk of the data with the Minimum Covariance Determinant, so outliers can\'t stretch it, then scores every row by its Mahalanobis distance.',
      eq: T`d^2(\mathbf x) = (\mathbf x-\hat{\boldsymbol\mu})^\top\hat\Sigma^{-1}(\mathbf x-\hat{\boldsymbol\mu})\ \sim\ \chi^2_p\ \ \text{(if Gaussian)}`,
      eqNote: T`$\hat{\boldsymbol\mu}, \hat\Sigma$ come from the $h$ rows whose covariance has the smallest determinant, so the outliers can't hide themselves.`,
      obj: T`\hat H = \arg\min_{|H| = h}\ \det\hat\Sigma_H`,
      intuition: 'The statistician\'s detector: how many standard deviations away is this row, once correlations are taken into account? Robust fitting stops the outliers from moving the yardstick.',
      assumptions: ['One roughly elliptical (Gaussian-like) cloud of normal data', 'More rows than features'],
      params: [['support_fraction', '0.5 – 1', 'Share of rows in the robust fit'], ['contamination', 'expected share', 'Flag threshold']],
      pros: ['Fast and well understood', 'A χ² reference for distances', 'Easy to say which features deviate'], cons: ['Assumes one elliptical cluster', 'Poor with many one-hot categories'],
      use: 'Mostly numeric, single-mode data: sensor readings, measurements, financial ratios.', complexity: [T`O(np^2 + p^3)`, T`O(p^2)`], related: ['iforest', 'ocsvm'] },
    { slug: 'stl', name: 'STL residual detector', short: 'STL', family: 'anomaly', tasks: ['anomaly'], lib: 'statsmodels', pip: ['statsmodels'],
      power: 3.4, interp: 4.7, speed: 4.3, minRows: 'xs', maxRows: 'l', cat: false, miss: false, ivals: false, global: false, scale: false, tmpl: 'anomts',
      summary: 'Seasonal-trend decomposition (LOESS) splits a metric into trend, season and remainder. Points with an extreme remainder, judged with a robust z-score, are flagged.',
      eq: T`y_t = T_t + S_t + R_t,\qquad z_t = \frac{R_t - \operatorname{median}(R)}{1.4826\,\operatorname{MAD}(R)},\qquad \text{flag} \iff |z_t| > z^*`,
      eqNote: T`$1.4826\cdot\operatorname{MAD}$ estimates the standard deviation of Gaussian noise while ignoring the outliers themselves. $z^* = 3.5$ is a common cut-off.`,
      obj: '', intuition: 'Low traffic on a Monday is not news if every Monday is low: that is seasonality. Remove the expected shape first, then look for surprises in what is left.',
      assumptions: ['A regular seasonal period', 'At least two seasons of history', 'y is the metric you watch, t its time column'],
      params: [['period', 'season length', '24, 7, 52, 12'], ['robust', 'True', 'LOESS that down-weights outliers'], ['z*', '3 – 5', 'Flag threshold']],
      pros: ['Every flag explains itself: value vs. expected', 'No labels needed', 'Fast'], cons: ['One series at a time', 'One seasonal period', 'A level shift shows as a run of flags'],
      use: 'Monitoring a metric over time: traffic, sales, load, latency, sensor readings.', complexity: [T`O(n)`, T`O(n)`], related: ['ets', 'iforest'] },

    /* ---------------------------------------------------------------- clustering */
    { slug: 'kmeans', name: 'k-means', short: 'kMeans', family: 'cluster', tasks: ['cluster'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3, interp: 4.2, speed: 4.8, minRows: 'xs', maxRows: 'xl', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'clus',
      summary: 'Places k centroids, assigns each row to the nearest one, and moves each centroid to the mean of its rows until nothing changes.',
      eq: T`c(\mathbf x) = \arg\min_k\ \lVert\mathbf x - \boldsymbol\mu_k\rVert^2`, eqNote: 'Lloyd\'s algorithm alternates assignment and update. k-means++ seeding picks well-spread starting centroids.',
      obj: T`\min_{\{C_k\},\{\boldsymbol\mu_k\}}\ \sum_{k=1}^{K}\sum_{\mathbf x_i\in C_k}\lVert\mathbf x_i - \boldsymbol\mu_k\rVert^2`,
      intuition: 'Each cluster is summed up by one prototype row, "the average budget shopper". Easy to name, easy to explain.',
      assumptions: ['Roughly round clusters of similar size', 'Scaled features', 'You choose k (here: by silhouette)'],
      params: [['n_clusters', '2 – 12', 'Chosen by silhouette'], ['n_init', '"auto" or 10', 'Restarts against bad local optima']],
      pros: ['Fast on millions of rows', 'Centroids are readable profiles', 'New rows assigned instantly'], cons: ['Needs k', 'Prefers round clusters', 'Sensitive to outliers and scaling'],
      use: 'Customer or product segmentation into a handful of nameable groups.', complexity: [T`O(nKp\cdot\text{iters})`, T`O(Kp)`], related: ['gmm', 'agglo'] },
    { slug: 'gmm', name: 'Gaussian mixture', short: 'GMM', family: 'cluster', tasks: ['cluster'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.3, interp: 3.6, speed: 3.8, minRows: 'xs', maxRows: 'l', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'clus',
      summary: 'A soft k-means: the data is a mix of K Gaussians fitted by expectation–maximisation, and every row gets a probability for every cluster.',
      eq: T`p(\mathbf x) = \sum_{k=1}^{K}\pi_k\,\mathcal N(\mathbf x\mid\boldsymbol\mu_k,\Sigma_k),\qquad r_{ik} = \frac{\pi_k\,\mathcal N(\mathbf x_i\mid\boldsymbol\mu_k,\Sigma_k)}{\sum_j\pi_j\,\mathcal N(\mathbf x_i\mid\boldsymbol\mu_j,\Sigma_j)}`,
      eqNote: T`$r_{ik}$ is cluster $k$'s responsibility for row $i$. K is chosen by BIC.`,
      obj: T`\max_{\pi,\mu,\Sigma}\ \sum_i\log\sum_k\pi_k\,\mathcal N(\mathbf x_i\mid\boldsymbol\mu_k,\Sigma_k),\qquad \text{BIC} = -2\log\hat L + d\log n`,
      intuition: 'Clusters can be stretched and tilted, and a row between two of them says so (60/40) instead of being forced into one.',
      assumptions: ['Clusters roughly Gaussian', 'Scaled features'],
      params: [['n_components', '2 – 12', 'By BIC'], ['covariance_type', 'full | diag | tied | spherical', 'Shape freedom']],
      pros: ['Soft memberships', 'Elliptical clusters', 'A likelihood for choosing K'], cons: ['Local optima', 'Many parameters with full covariances', 'Gaussian assumption'],
      use: 'Overlapping segments, or when you need a membership probability.', complexity: [T`O(nKp^2\cdot\text{iters})`, T`O(Kp^2)`], related: ['kmeans', 'hdbscan'] },
    { slug: 'hdbscan', name: 'HDBSCAN', short: 'HDBSCAN', family: 'cluster', tasks: ['cluster'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.6, interp: 3, speed: 3.2, minRows: 'xs', maxRows: 'l', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'clus',
      summary: 'Density-based clustering: finds clusters of any shape and different densities, decides how many there are, and labels sparse points as noise.',
      eq: T`d_{\text{mreach}}(\mathbf a,\mathbf b) = \max\big(\operatorname{core}_k(\mathbf a),\ \operatorname{core}_k(\mathbf b),\ d(\mathbf a,\mathbf b)\big)`,
      eqNote: T`$\operatorname{core}_k$ is the distance to the $k$-th nearest neighbour. HDBSCAN builds a minimum spanning tree on this distance, condenses the hierarchy, and keeps the most stable clusters.`,
      obj: T`\max_{\{C\}}\ \sum_C\sum_{\mathbf x\in C}\big(\lambda_{\mathbf x} - \lambda_{\text{birth}}(C)\big),\qquad \lambda = 1/d`,
      intuition: 'Clusters are islands of high density in a sea of low density. Lower the sea level slowly and keep the islands that last longest.',
      assumptions: ['Clusters are denser than the space between them', 'Scaled features, moderate dimensions'],
      params: [['min_cluster_size', '5 – 500', 'Smallest group worth calling a cluster'], ['min_samples', '1 – 50', 'Higher = more conservative, more noise']],
      pros: ['No k to choose', 'Any shape, varying density', 'A noise label for outliers'], cons: ['Struggles in high dimensions', 'No native predict: new rows go to their nearest neighbours here'],
      use: 'Exploring segments when you don\'t know how many there are, or data with lots of noise.', complexity: [T`O(n\log n\,p)\ \text{to}\ O(n^2)`, T`O(\log n\,p)`], related: ['kmeans', 'lof'] },
    { slug: 'agglo', name: 'Hierarchical clustering (Ward)', short: 'Ward', family: 'cluster', tasks: ['cluster'], lib: 'scikit-learn', pip: ['scikit-learn'],
      power: 3.1, interp: 4.3, speed: 2.6, minRows: 'xs', maxRows: 'm', cat: false, miss: false, ivals: false, global: false, scale: true, tmpl: 'clus',
      summary: 'Starts with every row as its own cluster and keeps merging the pair whose merge adds the least within-cluster variance. The result is a tree you can cut at any number of clusters.',
      eq: T`\Delta(A,B) = \frac{|A|\,|B|}{|A|+|B|}\,\lVert\boldsymbol\mu_A - \boldsymbol\mu_B\rVert^2`, eqNote: 'Ward\'s criterion is the increase of the k-means objective caused by the merge. Other linkages use the minimum, maximum or average distance.',
      obj: '', intuition: 'A family tree of your rows. Cut it high for a few broad groups, low for many fine ones; the dendrogram shows how solid each split is.',
      assumptions: ['Scaled features', T`Up to a few tens of thousands of rows ($O(n^2)$ memory)`],
      params: [['n_clusters', '2 – 12', 'Where to cut the tree'], ['linkage', 'ward | average | complete', 'Merge rule']],
      pros: ['A whole hierarchy, not one partition', 'Deterministic', 'Readable dendrogram'], cons: [T`$O(n^2)$ memory: sample big data`, 'Merges are never undone'],
      use: 'When the hierarchy itself is interesting (product families, taxonomies) and the data fits in memory.', complexity: [T`O(n^2\log n)`, T`O(Kp)`], related: ['kmeans', 'gmm'] }
  ];
  RI.MODEL = {};
  RI.MODELS.forEach(function (m, i) { m.idx = i; RI.MODEL[m.slug] = m; });

  /* ---------------------------------------------------------------- feature development cookbook */
  RI.FEATURES = [
    { slug: 'lags', name: 'Lag features', tags: ['time series'], eq: T`x^{\text{lag}_k}_t = y_{t-k}`,
      text: 'The target\'s own past is usually the strongest predictor. Pick lags at 1, 2, 3 and at the season (7, 14, 28 for daily data; 24 and 168 for hourly).',
      warn: 'When forecasting h steps ahead, a lag k < h needs predicted values (recursive forecasting), or use only lags ≥ h (direct strategy).',
      code: T`for k in [1, 7, 14, 28]:
    df[f"lag_{k}"] = df.groupby("store")["sales"].shift(k)` },
    { slug: 'rolling', name: 'Rolling-window statistics', tags: ['time series'], eq: T`\bar y^{(w)}_t = \frac1w\sum_{i=1}^{w} y_{t-i}`,
      text: 'Smoothed recent level and volatility: rolling mean, std, min, max over windows that match your seasons.',
      warn: 'Shift by one before rolling, or today\'s target leaks into today\'s feature.',
      code: T`g = df.groupby("store")["sales"]
df["roll_mean_7"] = g.transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean())
df["roll_std_28"] = g.transform(lambda s: s.shift(1).rolling(28, min_periods=2).std())` },
    { slug: 'ewm', name: 'Exponentially weighted means', tags: ['time series'], eq: T`m_t = \lambda y_{t-1} + (1-\lambda)\,m_{t-1}`,
      text: 'A rolling mean with geometric weights: recent values count more. One parameter (the half-life) instead of a hard window.',
      warn: 'Shift by one first, as with rolling windows.',
      code: T`df["ewm_7"] = df.groupby("store")["sales"].transform(lambda s: s.shift(1).ewm(halflife=7).mean())` },
    { slug: 'calendar', name: 'Calendar parts', tags: ['time series', 'tabular'], eq: T`t \mapsto (\text{dow}, \text{month}, \text{doy}, \text{hour}, \dots)`,
      text: 'Day of week, month, hour, week of year, is-weekend, days to month end. Trees can use them raw; linear models need one-hot or cyclic encodings.',
      warn: '', code: T`t = df["date"]
df["dow"] = t.dt.dayofweek
df["month"] = t.dt.month
df["is_weekend"] = (t.dt.dayofweek >= 5).astype(int)` },
    { slug: 'cyclic', name: 'Cyclical (sin/cos) encoding', tags: ['time series', 'tabular'], eq: T`\big(\sin\tfrac{2\pi x}{P},\ \cos\tfrac{2\pi x}{P}\big)`,
      text: 'Puts hour 23 next to hour 0 and December next to January. You need both sin and cos to identify the position on the circle.',
      warn: '', code: T`df["hour_sin"] = np.sin(2 * np.pi * df["hour"] / 24)
df["hour_cos"] = np.cos(2 * np.pi * df["hour"] / 24)` },
    { slug: 'fourier', name: 'Fourier terms', tags: ['time series'], eq: T`\sum_{k=1}^{K}\Big[a_k\sin\tfrac{2\pi k t}{P} + b_k\cos\tfrac{2\pi k t}{P}\Big]`,
      text: 'A smooth seasonal shape from a few sine/cosine pairs. Handles long or non-integer periods (365.25 days) that dummies can\'t.',
      warn: 'K controls wiggliness. Pick it by AIC or cross-validation.',
      code: T`t = (df["date"] - df["date"].min()).dt.days
for k in range(1, 4):
    df[f"sin_y{k}"] = np.sin(2 * np.pi * k * t / 365.25)
    df[f"cos_y{k}"] = np.cos(2 * np.pi * k * t / 365.25)` },
    { slug: 'events', name: 'Holiday and event flags', tags: ['time series'], eq: T`h_t = \mathbb 1[t \in \mathcal H],\quad d_t = \min_{e\in\mathcal H}|t - e|`,
      text: 'Binary flags for holidays, promotions and launches, plus "days until" and "days since" the nearest one. Often the biggest single gain for retail.',
      warn: 'Only use events you will also know about in the future.',
      code: T`import holidays
hol = holidays.country_holidays("FR")
df["is_holiday"] = df["date"].dt.date.map(lambda d: d in hol).astype(int)` },
    { slug: 'known', name: 'Known-ahead vs. past-only drivers', tags: ['time series'], eq: T`\hat y_{t+h} = f\big(y_{\le t},\ \mathbf x^{\text{past}}_{\le t},\ \mathbf x^{\text{known}}_{\le t+h}\big)`,
      text: 'Prices, promos, holidays and weather forecasts are known for the future and can be used as-is. Footfall or competitor sales are not: use them only through lags of at least h.',
      warn: 'This is the most common leakage in forecasting projects: a model that looks brilliant in testing and fails in production.',
      code: T`KNOWN = ["promo", "price", "is_holiday"]   # used at time t
PAST = ["footfall"]                          # used only as lag >= horizon
for c in PAST:
    df[f"{c}_lag{H}"] = df.groupby("store")[c].shift(H)` },
    { slug: 'diff', name: 'Differencing', tags: ['time series'], eq: T`\nabla y_t = y_t - y_{t-1},\qquad \nabla_m y_t = y_t - y_{t-m}`,
      text: 'Removes trend (first difference) or seasonality (seasonal difference) so the series becomes stationary. Model the change, then add it back.',
      warn: 'Invert the transform on predictions before scoring them.', code: T`df["d1"] = df.groupby("store")["sales"].diff(1)` },
    { slug: 'log', name: 'Log and Box–Cox transforms', tags: ['tabular', 'time series'], eq: T`y^{(\lambda)} = \begin{cases}\frac{y^\lambda - 1}{\lambda} & \lambda\neq 0\\ \log y & \lambda = 0\end{cases}`,
      text: 'Stabilise variance and turn multiplicative effects into additive ones. Use log1p for counts with zeros.',
      warn: 'expm1 of a mean in log space is a median, not a mean. Correct it if you need unbiased totals.',
      code: T`y = np.log1p(df["sales"])
# ... fit on y, then
pred = np.expm1(model.predict(X))` },
    { slug: 'scaling', name: 'Standardisation and robust scaling', tags: ['tabular'], eq: T`z = \frac{x - \mu}{\sigma}\quad\text{or}\quad z = \frac{x - \operatorname{median}}{\operatorname{IQR}}`,
      text: 'Needed by distance- and gradient-based models (kNN, SVM, linear models with penalties, neural nets). Trees don\'t care.',
      warn: 'Fit the scaler on training data only, inside the pipeline.', code: T`from sklearn.preprocessing import StandardScaler, RobustScaler
pre = StandardScaler()   # inside a Pipeline, so CV folds stay clean` },
    { slug: 'onehot', name: 'One-hot encoding', tags: ['tabular'], eq: T`x = c_k \;\mapsto\; \mathbf e_k \in \{0,1\}^K`,
      text: 'One binary column per category. Exact and simple. Group rare categories so the width stays manageable.',
      warn: 'Unknown categories at prediction time need handle_unknown="ignore".',
      code: T`OneHotEncoder(handle_unknown="ignore", min_frequency=10)` },
    { slug: 'target-enc', name: 'Target (mean) encoding', tags: ['tabular'], eq: T`\tilde x_c = \frac{n_c\,\bar y_c + a\,\bar y}{n_c + a}`,
      text: 'Replace a high-cardinality category with a smoothed mean of the target for that category. A strong signal for ids such as product or postcode.',
      warn: 'Compute it out-of-fold (cross-fitting), or the encoding memorises the target. CatBoost does this for you.',
      code: T`from sklearn.preprocessing import TargetEncoder   # sklearn >= 1.3, cross-fitted
enc = TargetEncoder(smooth="auto")` },
    { slug: 'freq-enc', name: 'Frequency encoding', tags: ['tabular'], eq: T`\tilde x_c = \frac{n_c}{n}`,
      text: 'How common a category is often carries signal in itself (popular products, big cities), with no target leakage.',
      warn: '', code: T`df["city_freq"] = df["city"].map(df["city"].value_counts(normalize=True))` },
    { slug: 'missing', name: 'Missing-value indicators', tags: ['tabular'], eq: T`m_j = \mathbb 1[x_j = \text{NA}]`,
      text: 'Whether a value is missing is often informative in its own right. Impute, and add a flag so the model can tell.',
      warn: '', code: T`SimpleImputer(strategy="median", add_indicator=True)` },
    { slug: 'interactions', name: 'Interactions and polynomials', tags: ['tabular'], eq: T`x_i x_j,\quad x_i^2`,
      text: 'Let linear models express "the effect of size depends on city". Trees find interactions on their own; linear models need them spelled out.',
      warn: 'The number of terms grows as p². Restrict to your key drivers.',
      code: T`df["sqm_x_rooms"] = df["sqm"] * df["rooms"]
df["sqm_sq"] = df["sqm"] ** 2` },
    { slug: 'group-agg', name: 'Group aggregates', tags: ['tabular', 'time series'], eq: T`\bar x_{g(i)} = \frac{1}{|g|}\sum_{j\in g} x_j`,
      text: 'Compare each row to its group: price relative to the category mean, sales relative to the store mean.',
      warn: 'Compute group statistics on the training data only, then map them onto new rows.',
      code: T`means = train.groupby("city")["sqm"].mean()
df["sqm_vs_city"] = df["sqm"] / df["city"].map(means)` },
    { slug: 'tfidf', name: 'TF–IDF text features', tags: ['tabular'], eq: T`\operatorname{tfidf}(w, d) = \operatorname{tf}(w,d)\cdot\log\frac{N}{1+\operatorname{df}(w)}`,
      text: 'Turns free text into sparse word weights. Simple, fast and strong next to tabular features. Use embeddings when meaning matters more than keywords.',
      warn: '', code: T`TfidfVectorizer(max_features=5000, ngram_range=(1, 2), min_df=2)` }
  ];

  /* ---------------------------------------------------------------- validation schemes; folds: rows of 't'rain/'v'alid/'.'unused/'g'ap */
  RI.VALIDATION = [
    { slug: 'holdout', name: 'Holdout split', tags: ['tabular'], eq: T`\mathcal D = \mathcal D_{\text{train}} \sqcup \mathcal D_{\text{test}}`,
      text: 'One random split, e.g. 80/20. Quick, but noisy on small data.', warn: 'Never use a random split on time-ordered data.',
      folds: ['ttttttttvv'], code: T`X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=42)` },
    { slug: 'kfold', name: 'k-fold cross-validation', tags: ['tabular'], eq: T`\widehat{\text{Err}}_{\text{CV}} = \frac1k\sum_{j=1}^{k}\frac{1}{|F_j|}\sum_{i\in F_j}\ell\big(y_i, \hat f^{-j}(\mathbf x_i)\big)`,
      text: 'Every row is validated exactly once. The mean is the estimate and the spread across folds is its uncertainty.', warn: 'Assumes rows are independent (i.i.d.).',
      folds: ['vvtttttttt', 'ttvvtttttt', 'ttttvvtttt', 'ttttttvvtt', 'ttttttttvv'], code: T`cross_val_score(model, X, y, cv=KFold(5, shuffle=True, random_state=42))` },
    { slug: 'stratified', name: 'Stratified k-fold', tags: ['tabular', 'classification'], eq: T`P_{F_j}(y=k) \approx P_{\mathcal D}(y=k)\ \ \forall j,k`,
      text: 'k-fold that keeps the class proportions in every fold. Essential for rare positives.', warn: '',
      folds: ['vvtttttttt', 'ttvvtttttt', 'ttttvvtttt', 'ttttttvvtt', 'ttttttttvv'], code: T`StratifiedKFold(5, shuffle=True, random_state=42)` },
    { slug: 'group', name: 'Group k-fold', tags: ['tabular'], eq: T`g(i) \in G_{\text{train}} \Rightarrow g(i) \notin G_{\text{valid}}`,
      text: 'All rows of a customer, patient or store stay on the same side. It measures how well you generalise to new groups.', warn: 'If the same group appears in train and validation, scores are inflated.',
      folds: ['vvvttttttt', 'tttvvvtttt', 'ttttttvvvt'], code: T`GroupKFold(5).split(X, y, groups=df["customer_id"])` },
    { slug: 'expanding', name: 'Time-series split (expanding window)', tags: ['time series'], eq: T`\text{train} = [1, t_j],\ \ \text{valid} = (t_j, t_j + h]`,
      text: 'Train on everything up to a cutoff and validate on the next block, then move the cutoff forward. The past never sees the future.', warn: '',
      folds: ['tttvv.....', 'tttttvv...', 'tttttttvv.', 'ttttttttvv'], code: T`TimeSeriesSplit(n_splits=4, test_size=h)` },
    { slug: 'rolling-origin', name: 'Rolling origin (sliding window)', tags: ['time series'], eq: T`\text{train} = (t_j - w, t_j],\ \ \text{valid} = (t_j, t_j + h]`,
      text: 'Like the expanding window, but the training window has a fixed length, so old regimes drop out. Good when the process drifts.', warn: '',
      folds: ['tttvv.....', '..tttvv...', '....tttvv.', '.....tttvv'], code: T`TimeSeriesSplit(n_splits=4, max_train_size=w, test_size=h)` },
    { slug: 'purged', name: 'Purged split with embargo', tags: ['time series', 'finance'], eq: T`\text{train} \cap [t_j - g,\ t_j + h + g] = \varnothing`,
      text: 'Leaves a gap between train and validation so overlapping labels (e.g. 30-day returns) or slow features can\'t leak across the boundary.', warn: '',
      folds: ['ttgvv.....', 'ttttgvv...', 'ttttttgvv.'], code: T`TimeSeriesSplit(n_splits=3, test_size=h, gap=g)` },
    { slug: 'tuning', name: 'Cross-validated tuning (Optuna)', tags: ['tabular', 'time series'], eq: T`\boldsymbol\lambda^* = \arg\min_{\boldsymbol\lambda}\ \frac1k\sum_{j=1}^{k}\mathcal L\big(\hat f_{\boldsymbol\lambda}^{-j},\,F_j\big),\qquad \text{TPE: next } \boldsymbol\lambda \propto \frac{\ell(\boldsymbol\lambda)}{g(\boldsymbol\lambda)}`,
      text: 'Each trial picks hyperparameters, scores them by cross-validation on the training rows, and reports back. Optuna\'s TPE sampler models good trials ($\ell$) and bad ones ($g$) separately and proposes values where good is likely. Tick "tune" in the Lab and the listing gets this search.', warn: 'Tune on the training rows only. The holdout (or the outer loop of nested CV) must never be seen by the search, or the reported score is optimistic.',
      folds: ['vvtttttt..', 'ttvvtttt..', 'ttttvvtt..', 'ttttttvv..'], code: T`study = optuna.create_study(direction="maximize")
study.optimize(lambda trial: cross_val_score(make_model(trial), X, y, cv=5).mean(), n_trials=40)` },
    { slug: 'nested', name: 'Nested cross-validation', tags: ['tabular'], eq: T`\text{outer: estimate} \;\big|\; \text{inner: tune}`,
      text: 'An inner loop tunes hyperparameters and an outer loop scores the whole tuning procedure. Unbiased, and expensive.', warn: 'Reporting the inner-loop score as your result is optimistic.',
      folds: ['vvtttttttt', 'ttvvtttttt', 'ttttvvtttt'], code: T`outer = cross_val_score(GridSearchCV(model, grid, cv=3), X, y, cv=5)` }
  ];

  /* ---------------------------------------------------------------- metrics */
  RI.METRICS = [
    { slug: 'mae', name: 'MAE', long: 'Mean absolute error', kind: 'regression', eq: T`\text{MAE} = \frac1n\sum_i |y_i - \hat y_i|`, text: 'Average miss in the target\'s units. Robust to outliers. Minimised by the median.', code: T`mean_absolute_error(y, p)` },
    { slug: 'rmse', name: 'RMSE', long: 'Root mean squared error', kind: 'regression', eq: T`\text{RMSE} = \sqrt{\frac1n\sum_i (y_i - \hat y_i)^2}`, text: 'Penalises big misses heavily. Minimised by the mean.', code: T`np.sqrt(mean_squared_error(y, p))` },
    { slug: 'r2', name: 'R²', long: 'Coefficient of determination', kind: 'regression', eq: T`R^2 = 1 - \frac{\sum_i (y_i-\hat y_i)^2}{\sum_i (y_i-\bar y)^2}`, text: 'Share of variance explained relative to predicting the mean. Can go negative on test data.', code: T`r2_score(y, p)` },
    { slug: 'mape', name: 'MAPE', long: 'Mean absolute percentage error', kind: 'forecast', eq: T`\text{MAPE} = \frac{100}{n}\sum_i \Big|\frac{y_i-\hat y_i}{y_i}\Big|`, text: 'Scale-free and easy to explain. Undefined at zero, and it punishes over-forecasts more than under-forecasts.', code: T`mean_absolute_percentage_error(y, p)` },
    { slug: 'smape', name: 'sMAPE', long: 'Symmetric MAPE', kind: 'forecast', eq: T`\text{sMAPE} = \frac{200}{n}\sum_i \frac{|y_i-\hat y_i|}{|y_i|+|\hat y_i|}`, text: 'A bounded (0–200%) cousin of MAPE, used in the M competitions.', code: T`200 * np.mean(np.abs(y - p) / (np.abs(y) + np.abs(p)))` },
    { slug: 'mase', name: 'MASE', long: 'Mean absolute scaled error', kind: 'forecast', eq: T`\text{MASE} = \frac{\frac1h\sum_{k=1}^{h}|y_{T+k}-\hat y_{T+k}|}{\frac{1}{T-m}\sum_{t=m+1}^{T}|y_t - y_{t-m}|}`, text: 'Your MAE divided by the in-sample seasonal naïve MAE. Below 1 means you beat the naïve baseline. Comparable across series.', code: T`mae / np.mean(np.abs(y_train[m:] - y_train[:-m]))` },
    { slug: 'pinball', name: 'Pinball loss', long: 'Quantile loss', kind: 'forecast', eq: T`L_\tau(y,\hat q) = \max\big(\tau(y-\hat q),\ (\tau-1)(y-\hat q)\big)`, text: 'Scores a quantile forecast. Averaged over many τ it approximates the CRPS.', code: T`mean_pinball_loss(y, q, alpha=0.9)` },
    { slug: 'coverage', name: 'Interval coverage', long: 'Empirical coverage', kind: 'forecast', eq: T`\hat c = \frac1n\sum_i \mathbb 1\big[\,l_i \le y_i \le u_i\,\big]`, text: 'A 90% interval should contain about 90% of the actuals. Report it with the average width: narrow and well calibrated is the goal.', code: T`np.mean((y >= lo) & (y <= hi))` },
    { slug: 'precision-k', name: 'Precision@k', long: 'Precision at k', kind: 'anomaly', eq: T`P@k = \frac{\big|\{\text{top-}k \text{ scores}\}\cap\{\text{true anomalies}\}\big|}{k}`, text: 'Of the k rows the detector ranks as most anomalous, how many really are? Set k to what your team can review in a day. Needs a few labelled anomalies.', code: T`top = np.argsort(-score)[:k]; precision_at_k = y[top].mean()` },
    { slug: 'silhouette', name: 'Silhouette', long: 'Silhouette coefficient', kind: 'clustering', eq: T`s(i) = \frac{b(i) - a(i)}{\max\{a(i),\, b(i)\}}`, text: '$a(i)$ is the mean distance from row $i$ to its own cluster, $b(i)$ to the nearest other cluster. Near 1: tight, well separated; near 0: on a border; negative: probably in the wrong cluster.', code: T`silhouette_score(X, labels)` },
    { slug: 'davies-bouldin', name: 'Davies–Bouldin', long: 'Davies–Bouldin index', kind: 'clustering', eq: T`\text{DB} = \frac1K\sum_{k=1}^{K}\max_{j\ne k}\frac{\sigma_k + \sigma_j}{\lVert\boldsymbol\mu_k - \boldsymbol\mu_j\rVert}`, text: 'Average worst-case ratio of cluster spread to centroid distance. Lower is better; 0 is perfect.', code: T`davies_bouldin_score(X, labels)` },
    { slug: 'accuracy', name: 'Accuracy', long: 'Accuracy & balanced accuracy', kind: 'classification', eq: T`\text{BA} = \frac1K\sum_k \frac{TP_k}{TP_k + FN_k}`, text: 'Plain accuracy misleads with imbalanced classes (99% by always saying "no"). Balanced accuracy averages recall per class.', code: T`balanced_accuracy_score(y, p)` },
    { slug: 'f1', name: 'F1', long: 'Precision, recall, F1', kind: 'classification', eq: T`F_1 = \frac{2PR}{P+R},\quad P = \frac{TP}{TP+FP},\ R = \frac{TP}{TP+FN}`, text: 'Precision: how many flagged cases are real. Recall: how many real cases get flagged. F1 is their harmonic mean.', code: T`f1_score(y, p, average="macro")` },
    { slug: 'auc', name: 'ROC AUC', long: 'Area under the ROC curve', kind: 'classification', eq: T`\text{AUC} = P\big(s(\mathbf x^+) > s(\mathbf x^-)\big)`, text: 'The probability that a random positive is scored above a random negative. Threshold-free; 0.5 = coin flip.', code: T`roc_auc_score(y, proba)` },
    { slug: 'prauc', name: 'PR AUC', long: 'Average precision', kind: 'classification', eq: T`\text{AP} = \sum_n (R_n - R_{n-1})\,P_n`, text: 'Better than ROC AUC when positives are rare: it focuses on the positive class.', code: T`average_precision_score(y, proba)` },
    { slug: 'logloss', name: 'Log loss', long: 'Cross-entropy', kind: 'classification', eq: T`\mathcal L = -\frac1n\sum_i\sum_k y_{ik}\log \hat p_{ik}`, text: 'Scores the probabilities themselves, and punishes confident mistakes hard. A proper scoring rule.', code: T`log_loss(y, proba)` },
    { slug: 'brier', name: 'Brier score', long: 'Brier score', kind: 'classification', eq: T`\text{BS} = \frac1n\sum_i (\hat p_i - y_i)^2`, text: 'Mean squared error of probabilities. Splits into calibration and refinement.', code: T`brier_score_loss(y, proba)` }
  ];
})();
/* ---- _cases_data */
(function () {
  'use strict';
  var RI = window.RI = window.RI || {};
  var T = String.raw;

  var IC = (window.UI && UI.ICONS) || {};
  IC.cases = '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H9l2 2h7.5A1.5 1.5 0 0 1 20 7.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z"/><path d="M8 11h8M8 14.5h5"/>';
  IC.factory = '<path d="M3 21V10.5l5 3v-3l5 3v-3l5 3V4h3v17z"/><path d="M7 17.5h2M11.5 17.5h2M16 17.5h2"/>';
  IC.bolt = '<path d="M13 2.5 4.5 14H11l-1 7.5L19.5 10H13z"/>';
  IC.cart = '<path d="M3 4h2l2.3 10.6a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.5-1.2L20.5 8H6.1"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>';
  IC.truck = '<path d="M2.5 6h11v10h-11zM13.5 9.5h4l3 3.5V16h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>';
  IC.pulse = '<path d="M3 12h4l2.2-5.5L13 18l2.3-6H21"/>';
  IC.bank = '<path d="M3 9.5 12 4l9 5.5M4 20.5h16M6 10.5v7M10 10.5v7M14 10.5v7M18 10.5v7"/>';
  IC.umbrella = '<path d="M3 12a9 9 0 0 1 18 0z"/><path d="M12 12v6a2 2 0 0 1-4 0"/>';
  IC.antenna = '<path d="M12 10.5V21M8.5 21h7"/><circle cx="12" cy="8.5" r="1.8"/><path d="M8.3 4.8a5.3 5.3 0 0 0 0 7.4M15.7 4.8a5.3 5.3 0 0 1 0 7.4M5.6 2.5a8.6 8.6 0 0 0 0 12M18.4 2.5a8.6 8.6 0 0 1 0 12"/>';
  IC.sprout = '<path d="M12 21v-9"/><path d="M12 12C12 8 9.5 5.5 5 5.5 5 9.5 7.5 12 12 12zM12 14.5c0-3.5 2.3-6 6.5-6 0 3.8-2.4 6-6.5 6z"/>';
  IC.suitcase = '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4.5h6V7M8 7v13M16 7v13"/>';

  RI.INDUSTRIES = [
    { key: 'mfg', letter: 'M', name: 'Manufacturing', icon: 'factory', blurb: 'Plants, lines and the supply chain around them: stock, machines, quality, energy and cost.' },
    { key: 'energy', letter: 'E', name: 'Energy & utilities', icon: 'bolt', blurb: 'Grids, generation, water networks and the customers who use them.' },
    { key: 'retail', letter: 'R', name: 'Retail & e-commerce', icon: 'cart', blurb: 'Stores, websites and the customers who move between them.' },
    { key: 'logistics', letter: 'L', name: 'Transport & logistics', icon: 'truck', blurb: 'Parcels, fleets, warehouses and the clock they all run against.' },
    { key: 'health', letter: 'H', name: 'Healthcare', icon: 'pulse', blurb: 'Hospitals and clinics: patients, beds, staff and supplies. High stakes, so explanations matter.' },
    { key: 'banking', letter: 'B', name: 'Banking & payments', icon: 'bank', blurb: 'Credit, fraud, cash and customers. Regulated: models must be explainable and fair.' },
    { key: 'insurance', letter: 'I', name: 'Insurance', icon: 'umbrella', blurb: 'Pricing risk, handling claims and keeping policyholders.' },
    { key: 'telco', letter: 'C', name: 'Telecom & subscriptions', icon: 'antenna', blurb: 'Networks and subscribers: traffic, faults, churn and support.' },
    { key: 'agri', letter: 'A', name: 'Agriculture & food', icon: 'sprout', blurb: 'Fields, herds and the food chain, where the weather is always a driver.' },
    { key: 'travel', letter: 'T', name: 'Travel & hospitality', icon: 'suitcase', blurb: 'Hotels, airlines and restaurants: perishable capacity sold in advance.' }
  ];
  RI.INDUSTRY = {};
  RI.INDUSTRIES.forEach(function (x) { RI.INDUSTRY[x.key] = x; });

  /* The shapes: every case is one of these. Defaults for the cases that don't say otherwise. */
  RI.SHAPES = {
    demand: { name: 'Demand & stock', task: 'forecast', blurb: 'How much will be needed, per item and period, and how much buffer to hold?',
      feats: ['lags', 'rolling', 'calendar', 'known', 'events'], val: 'rolling-origin', metrics: ['mase', 'pinball', 'coverage'], rows: 'm', intervals: true },
    load: { name: 'Load & flow', task: 'forecast', blurb: 'How much will flow through per hour or day: energy, arrivals, calls, traffic, cash?',
      feats: ['lags', 'calendar', 'cyclic', 'known', 'events'], val: 'rolling-origin', metrics: ['mase', 'mape', 'pinball'], rows: 'm', intervals: true },
    risk: { name: 'Event risk', task: 'binary', blurb: 'Will this asset, account, order or patient hit a bad event within a window?',
      feats: ['rolling', 'group-agg', 'missing'], val: 'expanding', metrics: ['prauc', 'auc', 'brier'], rows: 'm' },
    propensity: { name: 'Propensity', task: 'binary', blurb: 'Will this person do something: leave, buy, respond, not show up?',
      feats: ['target-enc', 'freq-enc', 'missing'], val: 'stratified', metrics: ['auc', 'logloss', 'brier'], rows: 'm' },
    quality: { name: 'Quality & yield', task: 'regression', blurb: 'How good will the output be, given the inputs and the settings?',
      feats: ['interactions', 'scaling', 'missing'], val: 'kfold', metrics: ['mae', 'r2'], rows: 's' },
    value: { name: 'Value & cost', task: 'regression', blurb: 'What is it worth, or what will it cost: a price, a claim, a customer?',
      feats: ['log', 'target-enc', 'onehot'], val: 'kfold', metrics: ['mae', 'rmse', 'r2'], rows: 's' },
    duration: { name: 'Time & duration', task: 'regression', blurb: 'How long until it arrives, ends, fails or is ready?',
      feats: ['log', 'calendar', 'group-agg'], val: 'expanding', metrics: ['mae', 'pinball', 'coverage'], rows: 'm' },
    triage: { name: 'Triage & routing', task: 'multiclass', blurb: 'Which category, cause or team does this case belong to?',
      feats: ['tfidf', 'onehot', 'freq-enc'], val: 'stratified', metrics: ['f1', 'accuracy', 'logloss'], rows: 's' },
    outlier: { name: 'Outliers & fraud', task: 'anomaly', blurb: 'Which rows look unlike all the others: fraud, faults, errors?',
      feats: ['scaling', 'group-agg', 'log'], val: 'holdout', metrics: ['precision-k', 'prauc'], rows: 'm' },
    watch: { name: 'Metric watch', task: 'anomaly', blurb: 'Is a series doing something it normally wouldn\'t at this time of day, week or year?',
      feats: ['calendar', 'rolling'], val: 'expanding', metrics: ['precision-k'], rows: 'm' },
    segment: { name: 'Segmentation', task: 'cluster', blurb: 'Which natural groups exist, so each one gets its own treatment?',
      feats: ['scaling', 'log'], val: null, metrics: ['silhouette', 'davies-bouldin'], rows: 's' }
  };
  RI.SHAPE_ORDER = ['demand', 'load', 'risk', 'propensity', 'quality', 'value', 'duration', 'triage', 'outlier', 'watch', 'segment'];

  /* What prediction can't do on its own: shown on the Casebook so the list is honest about its edges. */
  RI.CASE_LIMITS = [
    ['Seeing', 'Defects in photos, crop health from drones, damage from claim pictures: computer vision. Its output (a defect score) can become a column here.'],
    ['Reading and writing', 'Summarising notes, drafting replies, extracting fields from documents: language models. Short text as a feature (TF-IDF) is covered.'],
    ['Deciding under constraints', 'Schedules, routes, shift rosters and production plans: optimisation. It consumes the forecasts in this book as inputs.'],
    ['Acting and learning', 'Control loops, robots and pricing that experiments as it goes: reinforcement learning and bandits.'],
    ['Cause and effect', '"What happens if we change the price?" needs experiments or causal inference. A model trained on history predicts; it doesn\'t prove why.']
  ];

  RI.CASES = [
    /* ================================================================ M  Manufacturing */
    { id: 'safety-stock', ind: 'mfg', shape: 'demand', name: 'Safety stock for spare parts', freq: 'W', h: 13, rows: 'm',
      q: 'How many of each part will we use during the next replenishment lead time, and how sure can we be?',
      cols: ['week|t', 'part_id|g', 'plant|c', 'qty_used|y', 'machines_running|n*', 'planned_maintenance_h|n+*'],
      sig: [['contract_pipeline_qty|n+*', 'Signed and late-stage contracts', 'CRM / sales pipeline', 'Deals weighted by their win probability and exploded through the bill of materials into part quantities. It sees demand weeks before it shows up in usage, so the stock is driven by what was sold, not only by what was used.'],
            ['planned_output|n+', 'Production schedule', 'MPS / MRP', 'Planned units per week. Wear parts scale with output, and the plan is known ahead for the whole horizon.'],
            ['installed_base|n', 'Installed base and its age', 'Asset register / service contracts', 'How many machines in the field use this part, and how old they are. Slow-moving, but it explains the trend.'],
            ['supplier_lead_time_d|n', 'Supplier lead time', 'ERP purchase orders', 'The window the safety stock has to cover. A lead time that varies needs more stock: forecast it too (case M.9).']],
      models: [['qgbm', 'Forecasts the median and the 95th percentile of usage directly: the gap between them is the safety stock.'],
               ['lgbm', 'One global model across every part, so slow parts borrow the seasonality of busy ones.'],
               ['ets', 'Per-part exponential smoothing with seasonality: a strong, explainable baseline on long, steady histories.'],
               ['glm', 'Poisson regression for intermittent parts that sit at zero most weeks.'],
               ['naive', 'The benchmark to beat: the same week last year.']],
      feats: ['lags', 'rolling', 'fourier', 'known', 'events'],
      act: 'Forecast the total usage over the lead time L. Stock to its upper quantile: the gap to the median is the safety stock, and the reorder point is the median plus that gap.',
      tex: T`\mathrm{SS} = \hat q_{0.95}\Big(\textstyle\sum_{k=1}^{L} y_{T+k}\Big) - \hat q_{0.5}\Big(\textstyle\sum_{k=1}^{L} y_{T+k}\Big),\qquad \mathrm{ROP} = \hat q_{0.5} + \mathrm{SS}`,
      watch: 'The textbook formula SS = zσ√L assumes steady, normal demand; seasonal and intermittent parts break it, which is why the quantiles come from the model. Weekly quantiles don\'t add up: forecast the lead-time total, or simulate paths.' },

    { id: 'demand-plan', ind: 'mfg', shape: 'demand', name: 'Finished-goods demand for S&OP', freq: 'M', h: 12, rows: 's',
      q: 'How many units of each product will customers order per month over the next year?',
      cols: ['month|t', 'sku|g', 'product_family|c', 'region|c', 'units_ordered|y', 'list_price|n+', 'promo_month|b+*'],
      sig: [['open_order_book|n+*', 'Order book and backlog', 'ERP sales orders', 'Orders already confirmed for future months: the strongest short-range signal. It fades with the horizon, and the model learns how fast.'],
            ['customer_forecast|n+', 'Customers\' own forecasts', 'EDI / VMI feeds', 'What key accounts say they will order. Biased, but consistently so, and the model learns each bias.'],
            ['pmi_index|n', 'Industry activity index', 'PMI / industrial production', 'A leading macro indicator for B2B demand. Past-only, so the code lags it by the horizon.'],
            ['channel_inventory|n', 'Distributor stock', 'Sell-through reports', 'Orders drop when distributors are overstocked, even while end demand holds.']],
      models: [['lgbm', 'A global model across SKUs, families and regions with lags, seasonality and the known-ahead drivers.'],
               ['tft', 'Multi-horizon quantiles that use prices and promotions known ahead; worth it with hundreds of SKUs.'],
               ['chronos', 'Zero-shot forecasts for new or short-history SKUs, no training.'],
               ['ets', 'The per-SKU baseline planners already trust.']],
      act: 'The median feeds the master production schedule; the upper quantile sizes capacity and buffer stock. Track the bias every month and re-plan when the tracking signal leaves ±4.',
      tex: T`\mathrm{TS}_T = \frac{\sum_{t\le T}(y_t - \hat y_t)}{\mathrm{MAD}_T}`,
      watch: 'Shipments are not demand: when stock runs out, the lost orders never appear in the data. Forecast orders, and flag months with shortages.' },

    { id: 'machine-failure', ind: 'mfg', shape: 'risk', name: 'Machine failure in the next 7 days', rows: 'm',
      q: 'Which machines are likely to fail in the coming week, so maintenance can get there first?',
      cols: ['snapshot_date|t', 'machine_id|i', 'machine_type|c', 'age_days|n', 'vibration_rms_7d|n*', 'temp_max_7d|n*', 'current_mean_7d|n', 'hours_since_service|n*', 'alarms_7d|n', 'fails_next_7d|Y'],
      sig: [['last_work_order|x', 'Maintenance logs', 'CMMS work orders', 'The text of recent repairs ("bearing noise", "seal leaking"). TF-IDF turns it into features; repeat complaints are strong predictors.'],
            ['load_pct|n*', 'Duty cycle', 'MES / PLC', 'How hard the machine is being run. Wear follows load, not the calendar.'],
            ['ambient_temp_c|n', 'Ambient temperature and humidity', 'Building sensors or a weather API', 'Heat and damp speed up wear on motors, electronics and seals.'],
            ['product_family|c', 'What it was running', 'Production orders', 'Some products are abrasive or need tighter tolerances.']],
      models: [['lgbm', 'Handles skewed sensor aggregates and their interactions; class weights take care of the rare failures.'],
               ['rf', 'Robust out of the box, hard to overfit, with permutation importance per sensor.'],
               ['catboost', 'When machine type, line and product are categories with many levels.'],
               ['logreg', 'The explainable baseline: each sensor gets an odds ratio engineers can check.']],
      act: 'Send a technician when the expected cost of a failure is larger than the cost of the visit. Two numbers maintenance already knows give the probability threshold.',
      tex: T`\text{visit if } \hat p\,C_{\text{fail}} > C_{\text{visit}} \iff \hat p > p^* = \frac{C_{\text{visit}}}{C_{\text{fail}}}`,
      metrics: ['prauc', 'precision-k', 'brier'],
      watch: 'Build every feature from data before the snapshot date, and split by time (train on earlier months). Failures are rare: judge with PR AUC and precision at the number of visits the crew can actually make.' },

    { id: 'remaining-life', ind: 'mfg', shape: 'duration', name: 'Remaining useful life of a component', rows: 's',
      q: 'How many more operating cycles until this component has to be replaced?',
      cols: ['unit_id|i', 'component|c', 'cycles_run|n*', 'pressure_mean|n', 'temp_mean|n*', 'vibration_trend|n*', 'op_mode|c', 'rul_cycles|y'],
      sig: [['load_regime|c', 'Operating regime', 'Control system', 'The same number of cycles under heavy load wears faster; the regime explains much of the spread between units.'],
            ['oil_particles_ppm|n*', 'Oil analysis', 'Lab reports', 'Metal particles in the lubricant rise before a mechanical failure.'],
            ['ambient_temp_c|n', 'Environment', 'Site sensors / weather', 'Heat and dust shorten life.']],
      models: [['qgbm', 'A low quantile of the remaining life (P10) is what you plan on; the median is what you report.'],
               ['lgbm', 'The point estimate, with degradation trends as features.'],
               ['rf', 'Stable with a few hundred units.'],
               ['gp', 'Small fleets: smooth degradation curves with honest uncertainty.']],
      act: 'Order the replacement when the 10th percentile of the remaining life drops below the part\'s lead time plus a margin for scheduling the job.',
      tex: T`\text{order when } \hat q_{0.1}(\mathrm{RUL}) \le L_{\text{part}} + \Delta`,
      val: 'group',
      watch: 'Units still running have no known end of life (censoring). Train on units that failed or were replaced for wear, or move to survival models; and validate by unit (group k-fold), never by random rows.' },

    { id: 'sensor-watch', ind: 'mfg', shape: 'watch', name: 'Sensor drift and process anomalies', freq: 'H', rows: 'm',
      q: 'Is any sensor on the line reading something it normally wouldn\'t at this hour?',
      cols: ['timestamp|t', 'sensor_id|g', 'reading|y'],
      sig: [['line_running|b', 'Line state', 'MES / PLC', 'A pressure of zero is normal while the line is stopped. Without the state, every stop raises an alarm.'],
            ['ambient_temp_c|n', 'Ambient temperature', 'Building sensors', 'Separates drift caused by the room from drift in the sensor.'],
            ['calibrated|b', 'Calibration events', 'Maintenance log', 'A level shift right after a calibration is expected, not a fault.']],
      models: [['stl', 'Per sensor: removes the daily and weekly pattern and scores what is left with a robust z-score.'],
               ['iforest', 'Scores whole rows, using the context columns (line state, temperature) as well.'],
               ['robustcov', 'When several sensors move together: flags readings that break their usual relationship.']],
      act: 'Alert when the robust z-score stays beyond a threshold for k readings in a row. One spike is noise; a run is a fault.',
      tex: T`z_t = \frac{r_t - \operatorname{median}(r)}{1.4826\,\operatorname{MAD}(r)},\qquad \text{alert if } |z_{t-k+1}|, \dots, |z_t| > 3.5`,
      watch: 'Agree the alert budget with the operators first (how many alerts per shift they will really look at), then set the threshold to stay within it.' },

    { id: 'end-of-line', ind: 'mfg', shape: 'quality', task: 'binary', name: 'Defective units at end-of-line test', rows: 'm',
      q: 'Which units are likely to fail final inspection, given how they were made?',
      cols: ['produced_at|t', 'serial_no|i', 'line|c', 'shift|c', 'supplier_lot|c*', 'torque_nm|n*', 'cure_temp_c|n*', 'cycle_time_s|n', 'humidity_pct|n', 'defect|Y'],
      sig: [['material_viscosity|n', 'Incoming material certificates', 'Supplier certificates of analysis', 'Material properties per lot; many defects start at the supplier.'],
            ['tool_age_cycles|n*', 'Tool wear', 'Tool management system', 'Cycles since the last tool or die change.'],
            ['operator_tenure_m|n', 'Operator experience', 'Shift plan', 'New operators on a station raise defect rates: useful for training plans, not for blame.']],
      models: [['catboost', 'Lots, lines and shifts are categories with many levels; CatBoost encodes them without leaking the label.'],
               ['lgbm', 'Fast on millions of units, with interactions between settings.'],
               ['tree', 'A shallow tree gives engineers rules they can act on: "torque below 4.1 and lot from supplier B".'],
               ['logreg', 'The readable baseline.']],
      act: 'Send units above a probability threshold to full inspection. Choose the threshold for the catch rate you need, then read off how many units it sends to inspection.',
      tex: T`t^* = \max\{t : \mathrm{Recall}(t) \ge 0.95\},\qquad \text{inspected share} = P(\hat p \ge t^*)`,
      val: 'expanding', metrics: ['prauc', 'f1', 'brier'],
      watch: 'Visual defects in images need computer vision, outside this book. Process data predicts the risk; a camera confirms it.' },

    { id: 'batch-yield', ind: 'mfg', shape: 'quality', name: 'Batch yield and the best settings', rows: 'xs',
      q: 'What yield will this batch give at these settings, and which settings would raise it?',
      cols: ['batch_id|i', 'product|c', 'reactor|c', 'raw_purity_pct|n*', 'temp_mean_c|n*', 'hold_time_min|n*', 'ph|n', 'agitation_rpm|n', 'yield_pct|y'],
      sig: [['ambient_humidity|n', 'Ambient humidity', 'Plant sensors', 'Hygroscopic materials and drying steps react to the weather.'],
            ['upstream_yield|n', 'Upstream batch quality', 'Batch genealogy (MES)', 'The yield of the batches that fed this one.'],
            ['catalyst_age_h|n*', 'Catalyst or media age', 'Process log', 'Activity decays with use.']],
      models: [['gp', 'Few, expensive batches: a smooth response surface with uncertainty, ready for Bayesian optimisation.'],
               ['bayesridge', 'A linear response with error bars, when the chemistry is roughly linear in the range you run.'],
               ['rf', 'Captures thresholds and interactions once there are a few hundred batches.'],
               ['lgbm', 'For thousands of batches.']],
      act: 'Pick the next settings where the expected improvement over the best batch so far is largest, run that batch, add it to the data and repeat. Ten to twenty runs usually find the optimum.',
      tex: T`\mathbf x_{\text{next}} = \arg\max_{\mathbf x}\ \mathbb E\big[\max\big(0,\ f(\mathbf x) - y^{\text{best}}\big)\big]`,
      metrics: ['mae', 'r2', 'coverage'],
      watch: 'Operators move settings together, so history can\'t separate their effects. A few designed experiments fix that faster than more history.' },

    { id: 'plant-energy', ind: 'mfg', shape: 'load', name: 'Plant electricity use, hour by hour', freq: 'H', h: 48, rows: 'm',
      q: 'How much electricity will each plant draw per hour over the next two days?',
      cols: ['timestamp|t', 'plant|g', 'kwh|y', 'planned_output|n+*', 'shift_on|b+'],
      sig: [['temp_fcst_c|n+*', 'Weather forecast', 'Weather API (keep the archived forecasts)', 'Heating, cooling and compressed air all follow the temperature. Train on archived forecasts, not actuals, so training sees what you will have at prediction time.'],
            ['cloud_cover_fcst|n+', 'Sunshine and cloud cover', 'Weather API', 'Drives HVAC load, lighting and the output of on-site solar.'],
            ['price_eur_mwh|n+', 'Day-ahead electricity price', 'Power exchange', 'Plants that move flexible loads to cheap hours make price a driver of their own use.'],
            ['shutdown|b+', 'Planned shutdowns and holidays', 'Maintenance plan / HR calendar', 'Base load only on those days; without the flag every holiday looks like a collapse.']],
      models: [['lgbm', 'Hourly lags and calendar, plus the weather and the production plan as known-ahead drivers.'],
               ['tft', 'Multi-horizon quantiles that read the known-ahead weather and schedule directly.'],
               ['prophet', 'Daily and weekly seasonality with temperature as a regressor; quick to explain.'],
               ['naive', 'Same hour last week.']],
      act: 'Buy the forecast energy day-ahead, and keep the peak under the contracted demand: move flexible loads (charging, compressors, ovens) out of the hours where the upper quantile crosses the cap.',
      tex: T`\text{cost} = \sum_h p_h\,\hat y_h + c_{\text{peak}}\,\max_h \hat q_{0.9,h}`,
      watch: 'Training on actual weather and predicting with forecasts makes the model look better in testing than it will be live. Keep the archived forecasts.' },

    { id: 'lead-time', ind: 'mfg', shape: 'duration', name: 'Supplier lead time', rows: 's',
      q: 'When will this purchase order actually arrive, given the supplier, the part and the season?',
      cols: ['po_date|t', 'po_id|i', 'supplier|c*', 'part_family|c', 'qty|n', 'quoted_days|n*', 'origin_country|c', 'ship_mode|c', 'actual_days|y'],
      sig: [['port_congestion|n*', 'Port congestion', 'Shipping data providers', 'Ships waiting at the port of loading predict delays weeks ahead.'],
            ['supplier_backlog|n', 'Supplier capacity', 'Supplier portal / scorecards', 'A supplier running at full capacity slips.'],
            ['holiday_days_in_transit|n', 'Holidays in the transit window', 'Country calendars', 'Lunar New Year, Golden Week and summer shutdowns add weeks.']],
      models: [['qgbm', 'P50 and P90 lead times: plan critical parts on P90.'],
               ['catboost', 'Supplier and part are high-cardinality categories.'],
               ['lgbm', 'The fast point estimate.'],
               ['linreg', 'Readable: days of delay per day quoted, per supplier.']],
      act: 'Release the order early enough for the 90th percentile. For safety stock, feed the whole lead-time distribution into the stock calculation (case M.1).',
      tex: T`d_{\text{release}} = d_{\text{need}} - \hat q_{0.9}(\text{lead time})`,
      watch: 'Quoted dates get revised. Use the quote as it was when the order was placed, not the latest one, or the model learns from the future.' },

    { id: 'late-orders', ind: 'mfg', shape: 'risk', name: 'Customer orders at risk of shipping late', rows: 'm',
      q: 'Which open orders will miss their promised ship date?',
      cols: ['order_date|t', 'order_id|i', 'product_family|c', 'qty|n', 'days_to_promise|n*', 'line_load_pct|n*', 'materials_ready|b*', 'customer_tier|c', 'late|Y'],
      sig: [['wip_queue_h|n*', 'Work in progress', 'MES', 'Queue hours in front of this order right now.'],
            ['inbound_delay_d|n', 'Inbound component delays', 'Advance shipping notices', 'Missing components are the most common reason an order slips.'],
            ['engineering_changes|n', 'Engineering changes', 'PLM', 'Changes after the order was taken cause rework.']],
      models: [['lgbm', 'Interactions between load, materials and lead time.'],
               ['logreg', 'Readable odds per driver for the planners.'],
               ['catboost', 'Many product families and customers.']],
      act: 'Expedite or re-promise the orders with the highest risk times value, before the customer asks.',
      tex: T`\text{priority}_i = \hat p_i \times \text{value}_i`,
      watch: 'Score orders with what was known on the order date; "materials ready" filled in later leaks the answer.' },

    { id: 'should-cost', ind: 'mfg', shape: 'value', name: 'Should-cost of a new part', rows: 's',
      q: 'What should this new part cost to make, before engineering spends a day costing it?',
      cols: ['rfq_id|i', 'material|c*', 'weight_kg|n*', 'n_operations|n*', 'tolerance_mm|n', 'surface_finish|c', 'batch_size|n', 'unit_cost|y'],
      sig: [['material_index|n', 'Commodity price index', 'LME / steel and resin indices', 'Material is often half the cost; index it to the quote date.'],
            ['cad_volume_cm3|n*', 'CAD geometry', 'CAD exports', 'Volume, surface area and bounding box from the 3D model.'],
            ['machine_rate_h|n', 'Machine hourly rates', 'Cost accounting', 'Where the part is made changes its cost.']],
      models: [['catboost', 'Materials and finishes as categories, with small data.'],
               ['ridge', 'A log-linear cost model (% per kg, % per operation) buyers can defend.'],
               ['knn', 'Shows the most similar past parts as evidence for the estimate.'],
               ['lgbm', 'When there are thousands of costed parts.']],
      act: 'Quote at the predicted cost plus margin, and flag supplier quotes outside the 10th–90th percentile: too good to be true, or room to negotiate.',
      tex: T`\text{price} = \hat y\,(1+m),\qquad \text{flag if } \text{quote} \notin [\hat q_{0.1},\ \hat q_{0.9}]`,
      feats: ['log', 'onehot', 'interactions'], metrics: ['mape', 'mae', 'r2'] },

    { id: 'supplier-segments', ind: 'mfg', shape: 'segment', name: 'Supplier segmentation', rows: 'xs',
      q: 'Which suppliers behave alike, so each group gets the right sourcing strategy?',
      cols: ['supplier_id|i', 'annual_spend_k|n*', 'on_time_pct|n*', 'defect_ppm|n*', 'lead_time_cv|n', 'n_parts|n', 'single_source|b', 'country|c'],
      sig: [['financial_risk|n', 'Financial health score', 'Credit agencies', 'Separates reliable-but-fragile suppliers from safe ones.'],
            ['esg_score|n', 'ESG rating', 'Sustainability ratings', 'Required by many sourcing policies.']],
      models: [['kmeans', 'Simple, fast, and the centroids read as profiles.'],
               ['gmm', 'Soft membership: a supplier can be 70% "strategic".'],
               ['agglo', 'A dendrogram buyers can cut at the level they like.']],
      act: 'Name each cluster by its profile ("strategic: high spend, single source"), then give each a playbook: dual-source, long-term contract, or tender.',
      watch: 'Clusters are descriptions, not facts. Re-run with another seed and a different k; build policy only on groups that stay.' },

    { id: 'scrap-cause', ind: 'mfg', shape: 'triage', name: 'Root cause of a scrap event', rows: 's',
      q: 'Given the process data and the operator\'s note, which cause is it most likely to be?',
      cols: ['event_id|i', 'line|c', 'product|c', 'shift|c', 'temp_c|n', 'pressure_bar|n', 'operator_note|x*', 'cause|L'],
      sig: [['material_lot|c', 'Material lot', 'ERP / traceability', 'Lets the model point at a supplier batch.'],
            ['days_since_maintenance|n', 'Days since maintenance', 'CMMS', 'Separates machine causes from material causes.']],
      models: [['logreg', 'TF-IDF of the note plus process values; fast, and readable word by word.'],
               ['lgbm', 'Mixes text features with process values and their interactions.'],
               ['nb', 'Strong on short notes with little data.']],
      act: 'Route the event to the team that owns the top cause, and show the top three with their probabilities so a person can overrule it.' },

    { id: 'spc-outliers', ind: 'mfg', shape: 'outlier', name: 'Multivariate process outliers (SPC)', rows: 'm',
      q: 'Is this batch unusual as a whole, even if every single value is inside its control limits?',
      cols: ['batch_id|i', 'temp_c|n*', 'pressure_bar|n*', 'flow_lpm|n', 'ph|n', 'viscosity|n', 'out_of_spec|Y'],
      sig: [['raw_lot_purity|n', 'Incoming material', 'Supplier certificates', 'Unusual inputs explain unusual batches.'],
            ['ambient_temp_c|n', 'Ambient conditions', 'Plant sensors', 'Separates seasonal shifts from faults.']],
      models: [['robustcov', 'Robust Mahalanobis distance: Hotelling\'s T² control chart, fitted so past outliers don\'t hide new ones.'],
               ['iforest', 'No assumption of a single elliptical cloud; handles several operating modes.'],
               ['lof', 'Local density: catches batches odd for their own product, not for the plant as a whole.']],
      act: 'Flag a batch when its distance from the normal operating cloud passes the chi-square limit; the largest standardised deviations say which variables pushed it out.',
      tex: T`D^2(\mathbf x) = (\mathbf x - \hat{\boldsymbol\mu})^\top \hat\Sigma^{-1} (\mathbf x - \hat{\boldsymbol\mu}) > \chi^2_{p,\,0.997}` },

    /* ================================================================ E  Energy & utilities */
    { id: 'grid-load', ind: 'energy', shape: 'load', name: 'Day-ahead grid load', freq: 'H', h: 48, rows: 'l',
      q: 'How much power will each zone of the grid need, hour by hour, tomorrow and the day after?',
      cols: ['timestamp|t', 'zone|g', 'load_mw|y', 'is_workday|b+'],
      sig: [['temp_fcst_c|n+*', 'Temperature forecast', 'Weather service (archived forecasts)', 'Heating and cooling make load a U-shaped function of temperature. The single most important driver.'],
            ['solar_fcst_mw|n+', 'Behind-the-meter solar', 'Irradiance forecast × installed rooftop capacity', 'Rooftop panels hide load at midday; the grid sees load minus solar.'],
            ['school_holiday|b+', 'School and public holidays', 'Calendars', 'Holiday weeks reshape the daily profile.'],
            ['dr_event|b+', 'Demand-response events', 'Utility programmes', 'Customers paid to cut load at peak times; known the day before.']],
      models: [['lgbm', 'The workhorse of load forecasting competitions: lags, calendar and weather forecasts.'],
               ['tft', 'Quantiles for every hour of the horizon from the known-ahead weather.'],
               ['nbeats', 'Pure pattern learner when weather data is thin.'],
               ['arima', 'Regression with ARIMA errors: a classic, explainable benchmark.']],
      act: 'Schedule generation and buy energy for the median; hold reserves for the gap to the upper quantile. Errors cost differently on each side, so read the quantile that matches the cost ratio.',
      tex: T`\tau^* = \frac{c_{\text{short}}}{c_{\text{short}} + c_{\text{long}}},\qquad \text{commit } \hat q_{\tau^*}`,
      watch: 'Heat pumps and electric cars are shifting the load curve year by year; weight recent years more, or add the adoption counts as a slow driver.' },

    { id: 'solar-output', ind: 'energy', shape: 'load', name: 'Solar farm generation', freq: 'H', h: 48, rows: 'm',
      q: 'How many megawatt-hours will each solar site produce per hour over the next two days?',
      cols: ['timestamp|t', 'site_id|g', 'mwh|y', 'clear_sky_mwh|n+*'],
      sig: [['irradiance_fcst|n+*', 'Irradiance forecast', 'Numerical weather prediction', 'Global horizontal irradiance for the site: the physics of the output.'],
            ['cloud_cover_fcst|n+*', 'Cloud cover forecast', 'Weather API / satellite nowcasts', 'The main source of error; satellite nowcasts help for the next few hours.'],
            ['panel_temp_fcst|n+', 'Temperature', 'Weather API', 'Panels lose efficiency when hot.'],
            ['curtailed|b', 'Curtailment and outages', 'SCADA', 'Hours when output was capped by the grid aren\'t what the sun allowed; mark them or drop them.']],
      models: [['lgbm', 'Learns the site\'s response to irradiance and clouds, including shading and inverter limits.'],
               ['qgbm', 'Quantiles to bid with: the market penalises shortfalls.'],
               ['tft', 'Multi-site, multi-horizon with weather covariates.'],
               ['linreg', 'Output ≈ k × irradiance: the physical baseline.']],
      act: 'Bid the quantile that minimises the expected imbalance cost, and schedule panel cleaning when actual output falls below the predicted clear-sky ratio for days in a row.',
      tex: T`\text{bid} = \hat q_{\tau},\qquad \tau = \frac{\pi^{-}}{\pi^{-} + \pi^{+}}`,
      feats: ['lags', 'cyclic', 'known', 'calendar'] },

    { id: 'power-price', ind: 'energy', shape: 'load', name: 'Day-ahead electricity price', freq: 'H', h: 24, rows: 'm',
      q: 'What will the electricity price be for each hour of tomorrow?',
      cols: ['timestamp|t', 'price_eur_mwh|y', 'load_fcst_mw|n+*', 'is_workday|b+'],
      sig: [['wind_fcst_mw|n+*', 'Wind and solar forecasts', 'TSO publications', 'Renewables push cheap supply into the merit order; high wind means low prices.'],
            ['gas_price|n*', 'Gas and carbon prices', 'Commodity exchanges', 'Gas plants set the price in most hours.'],
            ['outage_mw|n+', 'Plant outages', 'Transparency platforms (REMIT)', 'Planned outages announced in advance tighten supply.'],
            ['interconnect_mw|n+', 'Interconnector capacity', 'TSO publications', 'Neighbouring markets import and export.']],
      models: [['lgbm', 'Non-linear merit-order effects from load, renewables and fuel.'],
               ['qgbm', 'Price spikes are the money: quantiles show their likelihood.'],
               ['arima', 'Regression with ARIMA errors on log prices: the econometric baseline.'],
               ['tft', 'Learns the daily shape and its drivers jointly.']],
      act: 'Charge storage in the cheapest forecast hours and discharge in the dearest, as long as the spread beats the round-trip losses.',
      tex: T`\text{act if } \hat p_{\text{high}}\,\eta - \hat p_{\text{low}} > c_{\text{wear}},\quad \eta = \text{round-trip efficiency}`,
      feats: ['lags', 'calendar', 'known', 'log'],
      watch: 'Negative prices and spikes make squared errors explode: use MAE or quantile loss, and never log-transform without an offset.' },

    { id: 'meter-theft', ind: 'energy', shape: 'outlier', name: 'Meter tampering and energy theft', rows: 'l',
      q: 'Which meters show consumption patterns typical of tampering or bypass?',
      cols: ['meter_id|i', 'avg_kwh_day|n*', 'night_share|n', 'zero_days_90d|n*', 'drop_vs_last_year_pct|n*', 'tariff|c', 'region|c', 'confirmed_theft|Y'],
      sig: [['neighbour_ratio|n*', 'Comparison with neighbours', 'Same street or transformer', 'Use far below similar homes on the same transformer is the classic sign.'],
            ['transformer_loss_pct|n', 'Transformer losses', 'Feeder metering', 'Energy entering a transformer but not billed downstream.'],
            ['inspections_past|n', 'Inspection history', 'Field service records', 'Past findings at the address or the same installer.']],
      models: [['iforest', 'Isolates meters with unusual combinations of drops, zeros and night use.'],
               ['lof', 'Compares each meter with its local neighbours, not the whole country.'],
               ['robustcov', 'A robust distance on a few well-understood ratios.']],
      act: 'Send inspectors to the top k meters, k being what the crews can visit this week. Feed their findings back as labels: precision at k is the measure that matters.',
      tex: T`P@k = \frac{\#\{\text{confirmed in the top } k\}}{k}`,
      watch: 'Once there are hundreds of confirmed cases, a supervised model (task: binary) usually beats the unsupervised detectors.' },

    { id: 'load-profiles', ind: 'energy', shape: 'segment', name: 'Customer load profiles', rows: 'l',
      q: 'Which daily usage shapes do our customers have, so tariffs and programmes fit each one?',
      cols: ['meter_id|i', 'kwh_night|n', 'kwh_morning|n*', 'kwh_midday|n', 'kwh_evening|n*', 'weekend_ratio|n', 'winter_summer_ratio|n'],
      sig: [['has_ev|b', 'Electric vehicle', 'Programme sign-ups / disaggregation', 'Late-evening charging is a distinct shape.'],
            ['has_solar|b', 'Rooftop solar', 'Connection records', 'Midday export changes the whole profile.'],
            ['heating_type|c', 'Heating type', 'Customer survey / property data', 'Heat pumps make winter peaks.']],
      models: [['kmeans', 'On shares of daily use (normalised profiles), clusters read as typical days.'],
               ['gmm', 'Soft membership for households between two shapes.'],
               ['hdbscan', 'Finds the odd groups and leaves noise unassigned.']],
      act: 'Offer time-of-use tariffs to the evening-peak cluster, battery or EV programmes to the clusters that would shift most, and use the clusters as series groups in the load forecast.',
      feats: ['scaling', 'log', 'group-agg'] },

    { id: 'asset-failure', ind: 'energy', shape: 'risk', name: 'Transformer and pipe failure risk', rows: 'm',
      q: 'Which network assets are most likely to fail next year?',
      cols: ['year|t', 'asset_id|i', 'asset_type|c', 'age_years|n*', 'material|c*', 'load_factor|n*', 'past_failures|n*', 'soil_type|c', 'fails_next_year|Y'],
      sig: [['heat_days|n', 'Weather extremes', 'Climate records', 'Hot days overload transformers; freeze-thaw cycles crack pipes.'],
            ['inspection_score|n*', 'Inspection results', 'Asset inspections', 'Oil analysis, thermal imaging and condition scores.'],
            ['pressure_variation|n', 'Operating stress', 'SCADA', 'Pressure transients and overloads age assets faster.']],
      models: [['lgbm', 'Mixes age, material and stress with their interactions.'],
               ['logreg', 'Regulators like a model whose every coefficient can be explained.'],
               ['rf', 'Robust on a few thousand assets.']],
      act: 'Rank replacements by risk times consequence (customers affected, repair cost) and fund the top of the list.',
      tex: T`\text{priority}_i = \hat p_i \times \big(C^{\text{repair}}_i + C^{\text{outage}}_i\big)`,
      pri: [0.4, 0.4, 0.2] },

    { id: 'water-demand', ind: 'energy', shape: 'load', name: 'Water demand per zone', freq: 'D', h: 14, rows: 's',
      q: 'How much water will each supply zone use per day over the next two weeks?',
      cols: ['date|t', 'zone|g', 'm3|y', 'is_holiday|b+'],
      sig: [['temp_max_fcst|n+*', 'Temperature forecast', 'Weather API', 'Hot days mean gardens, pools and showers.'],
            ['rain_fcst_mm|n+*', 'Rain forecast', 'Weather API', 'Rain switches off outdoor use for days.'],
            ['restrictions|b+', 'Watering restrictions', 'Utility notices', 'Hosepipe bans cut peaks.'],
            ['visitors|n+', 'Tourism and population', 'Tourism boards / mobile data', 'Holiday towns double in summer.']],
      models: [['lgbm', 'Weather, calendar and lags across all zones at once.'],
               ['ets', 'A per-zone baseline that captures the weekly rhythm.'],
               ['prophet', 'Yearly and weekly seasonality with weather regressors.'],
               ['arima', 'Regression with ARIMA errors on temperature and rain.']],
      act: 'Pump into reservoirs during cheap-tariff hours to cover the upper quantile of tomorrow\'s demand, and trigger restrictions when the forecast exceeds what the sources can supply.',
      tex: T`\text{pump}_t = \max\big(0,\ \hat q_{0.9}(D_{t+1}) - S_t\big)` },

    { id: 'night-flow', ind: 'energy', shape: 'watch', name: 'Leak detection from night flow', freq: 'H', rows: 'm',
      q: 'Has the night-time flow into a district risen above what it normally is, suggesting a new leak?',
      cols: ['timestamp|t', 'district|g', 'flow_lps|y'],
      sig: [['pressure_bar|n', 'Pressure', 'Network loggers', 'A burst drops the pressure as the flow rises.'],
            ['frost|b', 'Frost', 'Weather API', 'Freeze-thaw cycles cause bursts; expect more alerts.'],
            ['complaints|n', 'Customer reports', 'Contact centre', 'Low pressure and wet-road calls confirm a leak.']],
      models: [['stl', 'Removes daily and weekly cycles per district; a lasting positive residual at night is a leak.'],
               ['iforest', 'Scores flow together with pressure and weather.']],
      act: 'Raise a leak alert when the minimum night flow stays above its expected value plus a margin for three nights; send the acoustic team to the worst district first.',
      tex: T`\text{MNF}_d - \widehat{\text{MNF}}_d > 3\,\hat\sigma \quad \text{for 3 nights}` },

    { id: 'ev-charging', ind: 'energy', shape: 'load', name: 'EV charging demand per station', freq: 'H', h: 48, rows: 'm',
      q: 'How many kilowatt-hours will each public charging station deliver per hour over the next two days?',
      cols: ['timestamp|t', 'station_id|g', 'kwh|y', 'is_holiday|b+'],
      sig: [['temp_fcst_c|n+*', 'Temperature forecast', 'Weather API', 'Batteries charge slower and drain faster in the cold; winter sessions are longer.'],
            ['tariff_eur_kwh|n+*', 'Charging tariff', 'Your own price schedule', 'Drivers move to cheap hours; the price is set by you, so it is known ahead.'],
            ['registered_evs|n', 'EVs registered nearby', 'Vehicle registration statistics', 'The slow growth trend behind every station.'],
            ['nearby_event|b+', 'Events and traffic', 'Event listings / traffic data', 'Stadium car parks and motorway holiday traffic.']],
      models: [['lgbm', 'All stations together; hour-of-week, weather and tariff.'],
               ['tft', 'Quantiles per station for grid connection planning.'],
               ['naive', 'Same hour last week.']],
      act: 'Book grid capacity and battery buffers for the upper quantile at each station, and set off-peak prices where the forecast peak exceeds the connection.',
      tex: T`\text{buffer}_s = \max\big(0,\ \max_h \hat q_{0.95,s,h} - P^{\text{grid}}_s\big)`,
      watch: 'New stations have almost no history: pool them in the global model with station features, or start from Chronos zero-shot.' },

    { id: 'energy-churn', ind: 'energy', shape: 'propensity', name: 'Energy retail customer churn', rows: 'm',
      q: 'Which household customers are about to switch to another supplier?',
      cols: ['customer_id|i', 'tariff|c', 'months_on_supply|n', 'bill_change_pct|n*', 'complaints_12m|n*', 'days_to_contract_end|n*', 'has_solar|b', 'payment_method|c', 'switched|Y'],
      sig: [['price_gap_pct|n*', 'Competitor price gap', 'Price-comparison sites', 'How much cheaper the best market offer is for this customer\'s usage.'],
            ['app_logins_30d|n', 'Engagement', 'App and web analytics', 'Customers who stop logging in are often already leaving.'],
            ['smart_meter|b', 'Smart meter', 'Meter records', 'Easier switching and different tariffs.']],
      models: [['lgbm', 'Interactions between price gap and contract end.'],
               ['logreg', 'Readable drivers for the retention team.'],
               ['catboost', 'Tariffs and regions as categories.']],
      act: 'Make a retention offer when the expected saved margin beats its cost.',
      tex: T`\text{offer if } \hat p\,\cdot u \cdot \text{CLV} > c_{\text{offer}},\quad u = \text{chance the offer changes their mind}`,
      watch: 'A churn score finds people likely to leave, not people an offer would keep. Hold out a random control group to measure the real effect.' },

    /* ================================================================ R  Retail & e-commerce */
    { id: 'store-demand', ind: 'retail', shape: 'demand', name: 'Store and SKU daily demand', freq: 'D', h: 14, rows: 'l',
      q: 'How many units of each product will each store sell per day over the next two weeks?',
      cols: ['date|t', 'store_id|g', 'sku|c', 'price|n+', 'promo|b+*', 'units|y'],
      sig: [['temp_fcst_c|n+', 'Weather forecast', 'Weather API', 'Ice cream, barbecue and soup sell on the weather; so does footfall.'],
            ['local_event|b+', 'Local events', 'Event listings / council calendars', 'Concerts, matches and fairs near the store.'],
            ['competitor_promo|b+', 'Competitor promotions', 'Flyers / price scraping', 'A rival\'s offer next door takes volume.'],
            ['marketing_spend|n+*', 'Marketing calendar', 'Marketing plan', 'Campaigns are planned weeks ahead: known-ahead drivers.']],
      models: [['lgbm', 'The M5 competition winner\'s recipe: one global model over all store-SKU series.'],
               ['tft', 'Quantiles per store and SKU with promotions known ahead.'],
               ['catboost', 'Many SKUs and stores as categories without one-hot explosion.'],
               ['ets', 'Per-series baseline for stable, high-volume lines.']],
      act: 'Order up to the quantile set by the cost of running out versus the cost of leftovers (the newsvendor rule). Fresh lines with high waste cost sit lower; long-life lines sit higher.',
      tex: T`Q^* = \hat F^{-1}\Big(\frac{c_u}{c_u + c_o}\Big),\quad c_u = \text{lost margin},\ c_o = \text{cost of a leftover}`,
      watch: 'Zero sales on a day the shelf was empty is not zero demand. Flag stock-outs and drop or impute those days, or the model learns to forecast empty shelves.' },

    { id: 'markdown', ind: 'retail', shape: 'value', name: 'Markdown and price response', rows: 'm',
      q: 'How much more will this item sell at a given discount, and which markdown clears it profitably?',
      cols: ['week_start|d', 'sku|i', 'category|c', 'weeks_since_launch|n', 'discount_pct|n*', 'price_vs_category|n*', 'stock_cover_weeks|n', 'sell_through_pct|y'],
      sig: [['competitor_price_idx|n*', 'Competitor prices', 'Price scraping', 'A discount only matters relative to the alternatives.'],
            ['season_left_weeks|n', 'Weeks left in the season', 'Merchandise calendar', 'Coats in February need deeper cuts.'],
            ['web_views|n', 'Product page views', 'Web analytics', 'Interest that hasn\'t converted yet.']],
      models: [['lgbm', 'Learns the non-linear response to discount, with monotone constraints on price.'],
               ['linreg', 'Log-log model: the slope is the elasticity, one number merchandisers understand.'],
               ['catboost', 'Categories and seasons with little tuning.']],
      act: 'Simulate sell-through at each candidate discount and pick the one with the highest expected margin over the remaining season.',
      tex: T`d^* = \arg\max_d\ \big(p(1-d) - c\big)\,\hat q(d),\qquad \varepsilon = \frac{\partial \log q}{\partial \log p}`,
      feats: ['log', 'interactions', 'target-enc'],
      watch: 'Prices in history were set in reaction to demand (slow items got discounted), so the model can confuse cause and effect. Random price tests on a few stores give a clean elasticity.' },

    { id: 'repeat-buyer', ind: 'retail', shape: 'propensity', name: 'Repeat purchase in the next 90 days', rows: 'l',
      q: 'Which customers will buy again in the next three months, and which are drifting away?',
      cols: ['customer_id|i', 'recency_days|n*', 'frequency_12m|n*', 'monetary_12m|n*', 'avg_discount_pct|n', 'returns_rate|n', 'channel|c', 'buys_next_90d|Y'],
      sig: [['email_opens_30d|n', 'Email engagement', 'Email platform', 'Opens and clicks fade before purchases do.'],
            ['site_visits_30d|n*', 'Site and app visits', 'Web analytics', 'Browsing without buying is a strong short-term signal.'],
            ['nps|n', 'Satisfaction', 'Surveys', 'Unhappy customers leave quietly.']],
      models: [['lgbm', 'Recency, frequency and money with all their interactions.'],
               ['logreg', 'The RFM scorecard marketers already understand.'],
               ['catboost', 'Channels and segments as categories.']],
      act: 'Spend win-back budget where the probability is middling: near-certain buyers come back anyway and the lost ones rarely respond.',
      tex: T`\text{target } \{\,i : p_{\text{low}} < \hat p_i < p_{\text{high}}\,\}`,
      watch: 'The real goal is uplift (who buys because of the email). Keep a random holdout in every campaign so you can measure it.' },

    { id: 'clv', ind: 'retail', shape: 'value', name: 'Customer lifetime value from the first order', rows: 'm',
      q: 'How much will a new customer spend in their first year, judged from their first order?',
      cols: ['customer_id|i', 'first_order_value|n*', 'n_items_first|n', 'acquisition_channel|c*', 'first_category|c', 'used_discount|b*', 'region|c', 'spend_next_12m|y'],
      sig: [['visits_first_week|n*', 'Early engagement', 'Web analytics', 'Visits and wish-list adds in the first week.'],
            ['campaign|c', 'Acquisition campaign', 'Ad platforms', 'Some campaigns buy loyal customers, others bargain hunters.']],
      models: [['lgbm', 'Handles the many zeros and long tail with a Tweedie or log target.'],
               ['qgbm', 'The median customer and the P90 whale, separately.'],
               ['catboost', 'Channels and campaigns as categories.'],
               ['glm', 'Poisson-style regression on spend: simple and stable.']],
      act: 'Cap what each channel may pay to acquire a customer at a share of their predicted value, and re-allocate budget weekly.',
      tex: T`\text{CAC}_{\max}(\text{channel}) = \alpha\ \mathbb E\big[\widehat{\text{CLV}} \mid \text{channel}\big]`,
      feats: ['log', 'target-enc', 'group-agg'] },

    { id: 'rfm-segments', ind: 'retail', shape: 'segment', name: 'Customer segments (RFM and beyond)', rows: 'm',
      q: 'Which kinds of customers do we have, so marketing can talk to each one differently?',
      cols: ['customer_id|i', 'recency_days|n*', 'orders_12m|n*', 'spend_12m|n*', 'avg_basket|n', 'discount_share|n', 'categories_bought|n', 'channel|c'],
      sig: [['age_band|c', 'Demographics', 'Loyalty sign-up', 'Use with care, and only with consent.'],
            ['app_user|b', 'App user', 'App analytics', 'App users behave differently from web-only shoppers.']],
      models: [['kmeans', 'On log-scaled RFM: clear centroids such as "lapsed big spenders".'],
               ['gmm', 'Soft segments for customers between two profiles.'],
               ['hdbscan', 'Finds small, dense groups (resellers, gift buyers) and leaves the rest as noise.']],
      act: 'Give each segment a name, a goal and a message (win back, upsell, protect), and track segment moves month to month.' },

    { id: 'returns', ind: 'retail', shape: 'risk', name: 'Will this order be returned?', rows: 'l',
      q: 'At checkout, how likely is it that this order comes back?',
      cols: ['order_date|t', 'order_id|i', 'category|c', 'price|n', 'sizes_of_same_item|n*', 'customer_return_rate|n*', 'discount_pct|n', 'first_order|b', 'returned|Y'],
      sig: [['fit_reviews_score|n', 'Product fit reviews', 'Reviews', '"Runs small" items come back.'],
            ['size_chart_views|n', 'Size-guide views', 'Web analytics', 'Hesitation before the purchase.']],
      models: [['lgbm', 'Bracketing (several sizes of the same item) and customer history interact.'],
               ['catboost', 'Categories, brands and sizes.'],
               ['logreg', 'A readable baseline.']],
      act: 'Show fit advice or a size recommendation before checkout when the risk is high, and book expected returns into revenue and warehouse plans.',
      tex: T`\mathbb E[\text{net revenue}] = \sum_i v_i\,(1 - \hat p_i)`,
      watch: 'Don\'t punish customers on the score alone; it encodes past behaviour, and some return rates are part of good service.' },

    { id: 'order-fraud', ind: 'retail', shape: 'outlier', name: 'Order and account fraud', rows: 'l',
      q: 'Which orders look unlike genuine shoppers: stolen cards, account takeover, promo abuse?',
      cols: ['order_id|i', 'amount|n*', 'items|n', 'account_age_days|n*', 'shipping_ne_billing|b*', 'orders_same_device_24h|n', 'country|c', 'chargeback|Y'],
      sig: [['device_risk|n*', 'Device fingerprint', 'Fraud vendors', 'Emulators, proxies and devices seen with many accounts.'],
            ['email_age_days|n', 'Email age', 'Email reputation services', 'Brand-new email addresses are risky.'],
            ['velocity_1h|n', 'Velocity', 'Your own order stream', 'Many orders from one card or address in an hour.']],
      models: [['iforest', 'Finds rare combinations without needing labels.'],
               ['lof', 'Local density: odd for this merchant category, not just overall.'],
               ['robustcov', 'Distance on a few robust ratios.']],
      act: 'Hold the top-scoring orders for review, and choose the cut-off so expected fraud losses beat the cost of reviews and of annoyed genuine customers.',
      tex: T`\text{review if } \hat s_i \ge s^*,\quad s^* \text{ from } \textstyle\sum \text{fraud caught} \cdot v - \#\text{reviews}\cdot c_r - \#\text{false alarms}\cdot c_f`,
      watch: 'Chargebacks arrive weeks later, so recent labels are incomplete. Once labels are plentiful, a supervised model (task: binary, LightGBM) usually wins.' },

    { id: 'footfall', ind: 'retail', shape: 'load', name: 'Store footfall for staffing', freq: 'H', h: 168, rows: 'm',
      q: 'How many shoppers will come in each hour next week, so the rota matches the rush?',
      cols: ['timestamp|t', 'store_id|g', 'visitors|y', 'is_holiday|b+', 'promo|b+*'],
      sig: [['rain_fcst_mm|n+*', 'Weather forecast', 'Weather API', 'Rain empties high streets and fills malls.'],
            ['school_holiday|b+', 'School holidays', 'Calendars', 'Weekday afternoons change shape.'],
            ['payday|b+', 'Paydays', 'Calendars', 'The weekend after payday is busier.']],
      models: [['lgbm', 'Hour-of-week, holidays and weather across all stores.'],
               ['prophet', 'Daily and weekly seasonality per store; easy for managers to read.'],
               ['ets', 'A quick baseline per store.']],
      act: 'Turn the forecast into staff per hour with a service target, for example no more than 2 minutes\' wait at the tills (Erlang C), then build the rota.',
      tex: T`n_h = \min\{\,n : P(\text{wait} > 2\,\text{min} \mid \lambda = \hat y_h,\ n) \le 0.2\,\}` },

    { id: 'product-category', ind: 'retail', shape: 'triage', name: 'Auto-categorising product listings', rows: 'm',
      q: 'Which category does a new product belong in, from its title and description?',
      cols: ['product_id|i', 'title|x*', 'description|x', 'brand|c', 'price|n', 'category|L'],
      sig: [['supplier_category|c*', 'Supplier\'s own category', 'Supplier feed', 'Different taxonomy, but strongly related.'],
            ['image_label|c', 'Image tags', 'An image model', 'A vision model\'s label becomes a column here.']],
      models: [['logreg', 'TF-IDF + logistic regression: the strong, fast text baseline.'],
               ['svm', 'Linear SVM on TF-IDF, often the most accurate classic text model.'],
               ['nb', 'Naive Bayes for very small training sets.'],
               ['lgbm', 'Mixes text with price and brand.']],
      act: 'Auto-file listings when the top probability is high (say 0.9); send the rest to a person with the top three suggestions.',
      tex: T`\text{auto if } \max_k \hat p_k \ge 0.9,\quad \text{else review}` },

    { id: 'new-product', ind: 'retail', shape: 'demand', task: 'regression', name: 'Demand for a brand-new product', rows: 's',
      q: 'How many units will a product with no sales history sell in its first eight weeks?',
      cols: ['sku|i', 'category|c*', 'price|n*', 'colour|c', 'size_range|n', 'launch_month|c', 'stores_listed|n*', 'first_8w_units|y'],
      sig: [['pre_orders|n*', 'Pre-orders and wish lists', 'E-commerce', 'Demand you can count before launch.'],
            ['search_volume|n', 'Search interest', 'Search trends', 'Interest in the product type and brand.'],
            ['marketing_spend|n', 'Launch marketing', 'Marketing plan', 'Big launches sell more on day one.']],
      models: [['catboost', 'Attributes are mostly categories; works with a few hundred past launches.'],
               ['knn', 'Analogue forecasting: the average of the most similar past launches, which buyers can inspect.'],
               ['lgbm', 'With thousands of launches.'],
               ['ridge', 'A readable attribute model.']],
      act: 'Size the first buy at a quantile of the prediction, keep part of it as a reorder option, and switch to a time-series forecast once two or three weeks of sales exist.',
      val: 'kfold', metrics: ['mae', 'mape', 'r2'], feats: ['target-enc', 'onehot', 'log'] },

    { id: 'kpi-watch', ind: 'retail', shape: 'watch', name: 'Revenue and conversion monitoring', freq: 'H', rows: 'm',
      q: 'Is revenue in any channel lower than it should be at this hour, given the day and season?',
      cols: ['timestamp|t', 'channel|g', 'revenue|y'],
      sig: [['sessions|n', 'Traffic', 'Web analytics', 'Tells a traffic drop (marketing) from a conversion drop (a broken checkout).'],
            ['deploy|b', 'Releases', 'Deployment log', 'Most sudden drops start with a release.']],
      models: [['stl', 'Per channel: removes daily, weekly and yearly patterns, flags what is left.'],
               ['iforest', 'Scores revenue together with traffic and releases.']],
      act: 'Page the on-call team when a channel sits below its expected value for two hours in a row; a drop right after a release points at the checkout.' },

    /* ================================================================ L  Transport & logistics */
    { id: 'delivery-eta', ind: 'logistics', shape: 'duration', name: 'Delivery time (ETA)', rows: 'l',
      q: 'How many hours will this shipment take door to door, and what should we promise?',
      cols: ['dispatched_at|t', 'shipment_id|i', 'origin_hub|c', 'dest_zone|c*', 'distance_km|n*', 'weight_kg|n', 'service_level|c', 'dispatch_hour|n', 'transit_h|y'],
      sig: [['traffic_idx|n*', 'Live traffic', 'Maps / traffic APIs', 'Congestion on the main legs at dispatch time.'],
            ['weather_severity|n', 'Weather', 'Weather API', 'Snow and storms slow linehaul and last mile.'],
            ['hub_backlog|n*', 'Hub backlog', 'Warehouse system', 'Parcels waiting to be sorted at the next hub.']],
      models: [['qgbm', 'The P50 to plan with and the P90 to promise.'],
               ['lgbm', 'Fast point estimates on millions of shipments.'],
               ['catboost', 'Hubs and zones as categories.']],
      act: 'Promise the P90 to customers and plan routes on the P50; re-predict at each scan and warn the customer as soon as the new P90 passes the promise.',
      tex: T`\text{promise} = t_0 + \hat q_{0.9}(\text{transit}),\qquad \text{warn if } t_{\text{now}} + \hat q_{0.9}^{\text{(now)}} > \text{promise}` },

    { id: 'parcel-volume', ind: 'logistics', shape: 'demand', name: 'Parcel volume per hub', freq: 'D', h: 21, rows: 'm',
      q: 'How many parcels will each hub handle per day over the next three weeks?',
      cols: ['date|t', 'hub|g', 'parcels|y', 'is_holiday|b+'],
      sig: [['client_forecast|n+*', 'Shippers\' forecasts', 'Key-account plans', 'Big shippers know their campaigns; ask for their forecast and learn its bias.'],
            ['peak_event|b+*', 'Retail events', 'Calendar (Black Friday, Singles\' Day)', 'The few days that break every pattern.'],
            ['web_traffic_idx|n', 'E-commerce traffic', 'Shippers\' analytics / panels', 'Orders today are parcels tomorrow.']],
      models: [['lgbm', 'All hubs together, with event flags known ahead.'],
               ['tft', 'Quantiles per hub and day for staffing.'],
               ['ets', 'Per-hub baseline.']],
      act: 'Book agency staff and trucks for the upper quantile; release the extra shifts two days out when the forecast tightens.',
      tex: T`\text{trucks}_d = \Big\lceil \frac{\hat q_{0.9}(V_d)}{\text{capacity per truck}} \Big\rceil` },

    { id: 'sla-miss', ind: 'logistics', shape: 'risk', name: 'Shipments at risk of missing the SLA', rows: 'l',
      q: 'Which shipments in the network right now will arrive after the promised time?',
      cols: ['scan_time|t', 'shipment_id|i', 'service_level|c', 'hours_to_deadline|n*', 'hops_left|n*', 'current_hub|c', 'carrier|c', 'late|Y'],
      sig: [['hub_backlog|n*', 'Hub congestion', 'Warehouse system', 'Backlog at the next hubs on the route.'],
            ['weather_alert|b', 'Weather alerts', 'Weather API', 'Storms on the route.']],
      models: [['lgbm', 'Time left, hops and congestion together.'],
               ['logreg', 'A simple, readable control-tower score.']],
      act: 'Re-route or upgrade the shipments where the risk times the penalty is above the cost of the intervention.',
      tex: T`\text{intervene if } \hat p\,\cdot \text{penalty} > c_{\text{upgrade}}` },

    { id: 'vehicle-breakdown', ind: 'logistics', shape: 'risk', name: 'Vehicle breakdown risk', rows: 'm',
      q: 'Which trucks are likely to break down in the next 30 days?',
      cols: ['snapshot_date|t', 'vehicle_id|i', 'model|c', 'odometer_km|n', 'km_since_service|n*', 'avg_load_t|n', 'fault_codes_30d|n*', 'harsh_braking_100km|n', 'breaks_next_30d|Y'],
      sig: [['coolant_temp_trend|n*', 'Engine telematics', 'CAN bus / telematics', 'Rising temperatures and pressures before a failure.'],
            ['route_type|c', 'Route profile', 'Route plans', 'Hilly and urban routes wear brakes and clutches.']],
      models: [['lgbm', 'Telematics aggregates and fault codes.'],
               ['rf', 'Robust with a few hundred vehicles.'],
               ['logreg', 'A readable baseline for the workshop.']],
      act: 'Pull high-risk vehicles into the workshop on their next quiet day, before a roadside breakdown costs a tow and a missed delivery.',
      tex: T`\text{service if } \hat p\,C_{\text{breakdown}} > C_{\text{early service}}` },

    { id: 'fuel-use', ind: 'logistics', shape: 'value', name: 'Fuel use per trip', rows: 'm',
      q: 'How much fuel should this trip need, so we can spot waste and coach drivers?',
      cols: ['trip_id|i', 'distance_km|n*', 'payload_t|n*', 'elevation_gain_m|n*', 'avg_speed_kmh|n', 'stops|n', 'vehicle_model|c', 'litres|y'],
      sig: [['headwind_kmh|n', 'Wind', 'Weather API', 'Headwind costs a truck several percent.'],
            ['temp_c|n', 'Temperature', 'Weather API', 'Cold engines and heating use more.'],
            ['idle_min|n*', 'Idling', 'Telematics', 'The habit coaching can change.']],
      models: [['lgbm', 'Non-linear effects of speed and load.'],
               ['linreg', 'Physics-like: litres per km, per tonne, per metre climbed.'],
               ['ridge', 'Stable when inputs are correlated.']],
      act: 'Compare each driver\'s actual fuel with the prediction for the same trips; the residual, not the raw litres, is what coaching should target.',
      tex: T`r_{\text{driver}} = \frac{1}{n}\sum_{\text{trips}} \big(y - \hat y\big)` },

    { id: 'freight-rate', ind: 'logistics', shape: 'demand', name: 'Spot freight rates per lane', freq: 'W', h: 8, rows: 's',
      q: 'What will the spot rate be on each lane over the next two months?',
      cols: ['week|t', 'lane|g', 'rate_per_km|y', 'diesel_price|n*'],
      sig: [['tender_rejection_pct|n*', 'Tender rejections', 'Transport management system', 'Carriers turning down contract loads signal a tight market.'],
            ['load_to_truck|n*', 'Load-to-truck ratio', 'Freight boards', 'Demand against capacity on the lane.'],
            ['port_volume|n', 'Import volumes', 'Port statistics', 'Containers landing now are trucks needed soon.']],
      models: [['lgbm', 'Global over lanes, with market indicators lagged.'],
               ['arima', 'Rates are autocorrelated; SARIMAX with diesel as a regressor.'],
               ['var', 'Rates, diesel and the market indicators move together.']],
      act: 'Shift volume between contract and spot: lock contracts when the forecast says rates will rise, ride the spot market when they will fall.',
      watch: 'Markets react to everyone\'s forecasts; expect modest accuracy and lean on the intervals.' },

    { id: 'sku-slotting', ind: 'logistics', shape: 'segment', name: 'Warehouse slotting groups', rows: 's',
      q: 'Which products should sit together in the warehouse, given how they are picked?',
      cols: ['sku|i', 'picks_per_day|n*', 'units_per_pick|n', 'cube_cm3|n*', 'weight_kg|n', 'co_pick_rate|n*', 'seasonality_idx|n'],
      sig: [['fragile|b', 'Handling class', 'Product master', 'Fragile and hazardous goods have rules.'],
            ['promo_flag|b', 'Upcoming promotions', 'Merchandising plan', 'Promoted items should move forward early.']],
      models: [['kmeans', 'Velocity and size groups for zones.'],
               ['agglo', 'A hierarchy from zones down to aisles.'],
               ['gmm', 'Soft membership for borderline items.']],
      act: 'Slot the fast, small cluster in the golden zone next to dispatch, bulky slow movers in high racking, and re-cluster each season.' },

    { id: 'cold-chain', ind: 'logistics', shape: 'outlier', name: 'Cold-chain excursions', rows: 'm',
      q: 'Which refrigerated shipments had a journey unlike the normal ones?',
      cols: ['shipment_id|i', 'max_temp_c|n*', 'minutes_above_8c|n*', 'dwell_h|n', 'door_openings|n', 'route_deviation_km|n', 'spoiled|Y'],
      sig: [['ambient_max_c|n', 'Outside temperature', 'Weather API', 'Hot days stress the reefers.'],
            ['reefer_age_y|n', 'Unit age', 'Fleet records', 'Old refrigeration units drift.']],
      models: [['iforest', 'Unusual combinations of heat, dwell and door openings.'],
               ['robustcov', 'A robust distance on a handful of sensor summaries.'],
               ['lof', 'Odd compared with shipments on the same lane.']],
      act: 'Quarantine and test the flagged pallets before they reach the customer; the top contributing variable says whether to call the driver, the depot or maintenance.' },

    { id: 'claim-cause', ind: 'logistics', shape: 'triage', name: 'Damage claim causes', rows: 's',
      q: 'From the claim description, what most likely caused the damage?',
      cols: ['claim_id|i', 'description|x*', 'carrier|c', 'packaging|c', 'value|n', 'cause|L'],
      sig: [['scan_gaps|n', 'Scan history', 'Tracking events', 'Missing scans point to where it happened.'],
            ['photo_label|c', 'Photo tags', 'An image model', 'A vision model\'s label as a column.']],
      models: [['logreg', 'TF-IDF on the description plus carrier and packaging.'],
               ['svm', 'Linear SVM: often the best classic text classifier.'],
               ['nb', 'Small training sets.']],
      act: 'Route the claim to the responsible party (carrier, warehouse, packaging supplier) automatically, and fix the top causes at their source each quarter.' },

    { id: 'ride-demand', ind: 'logistics', shape: 'load', name: 'Ride and mobility demand per zone', freq: 'H', h: 24, rows: 'l',
      q: 'How many trips will start in each city zone per hour, so vehicles are where riders are?',
      cols: ['timestamp|t', 'zone_id|g', 'trips|y', 'is_holiday|b+'],
      sig: [['rain_fcst_mm|n+*', 'Rain forecast', 'Weather API', 'Rain multiplies ride demand within minutes.'],
            ['event_end|b+*', 'Events ending', 'Venue schedules', 'Concerts and matches empty out at a known time.'],
            ['flight_arrivals|n+', 'Flight arrivals', 'Airport schedules', 'Airport zones follow the arrivals board.'],
            ['transit_disruption|b+', 'Transit disruptions', 'Transit feeds', 'Strikes and closures push people to rides.']],
      models: [['lgbm', 'All zones together with hour-of-week and the known-ahead drivers.'],
               ['tft', 'Multi-horizon quantiles per zone.'],
               ['naive', 'Same hour last week.']],
      act: 'Reposition idle vehicles toward zones where forecast demand exceeds supply, and set incentives where the gap persists.',
      tex: T`\text{gap}_z = \hat y_{z,h} - \text{supply}_{z,h}` },

    /* ================================================================ H  Healthcare */
    { id: 'ed-arrivals', ind: 'health', shape: 'load', name: 'Emergency department arrivals', freq: 'H', h: 72, rows: 'm',
      q: 'How many patients will arrive at the emergency department each hour over the next three days?',
      cols: ['timestamp|t', 'site|g', 'arrivals|y', 'is_holiday|b+'],
      sig: [['flu_rate|n*', 'Flu surveillance', 'Public health reports', 'Influenza-like illness rates lead arrivals by days.'],
            ['temp_fcst_c|n+', 'Weather forecast', 'Weather API', 'Heatwaves and icy pavements both fill EDs.'],
            ['air_quality_fcst|n+', 'Air quality', 'Air quality forecasts', 'Respiratory cases rise with pollution.'],
            ['local_event|b+', 'Large events', 'City calendars', 'Festivals and matches.']],
      models: [['lgbm', 'Hour-of-week patterns with weather and surveillance.'],
               ['prophet', 'Multiple seasonalities and holidays, readable by managers.'],
               ['ets', 'A robust per-site baseline.']],
      act: 'Staff each hour to the upper quantile of arrivals, translated into clinician hours with the average time per patient.',
      tex: T`\text{staff}_h = \Big\lceil \frac{\hat q_{0.8}(A_h)\,\bar s}{60} \Big\rceil,\quad \bar s = \text{minutes per patient}` },

    { id: 'readmission', ind: 'health', shape: 'risk', name: '30-day readmission risk', rows: 'm', pri: [0.35, 0.5, 0.15],
      q: 'Which patients being discharged are likely to be readmitted within 30 days?',
      cols: ['discharge_date|t', 'encounter_id|i', 'age|n', 'dx_group|c*', 'prior_admissions_12m|n*', 'length_of_stay_d|n', 'n_medications|n*', 'discharged_to|c', 'lives_alone|b', 'readmitted_30d|Y'],
      sig: [['deprivation_idx|n', 'Neighbourhood deprivation', 'Census by postcode', 'Social circumstances predict readmission as much as diagnoses do.'],
            ['followup_booked|b*', 'Follow-up booked', 'Scheduling system', 'A booked appointment within 7 days lowers risk, and it is something you can change.'],
            ['pharmacy_fill|b', 'Prescriptions collected', 'Pharmacy data', 'Patients who don\'t collect their medicine come back.']],
      models: [['logreg', 'Clinicians need to see why: coefficients and odds ratios, well calibrated.'],
               ['lgbm', 'Higher accuracy, explained per patient with SHAP values.'],
               ['catboost', 'Diagnosis groups with many levels.']],
      act: 'Offer transitional care (a call within 48 hours, a nurse visit) to the highest-risk discharges, sized to what the team can deliver.',
      tex: T`\text{enrol top } k \text{ by } \hat p_i,\quad k = \text{team capacity}`,
      metrics: ['auc', 'brier', 'prauc'],
      watch: 'Check calibration and error rates for each age, sex and ethnic group before use; a model trained on who got care in the past can repeat its gaps.' },

    { id: 'length-of-stay', ind: 'health', shape: 'duration', name: 'Length of stay at admission', rows: 'm',
      q: 'How many days will this admitted patient stay, so beds and discharge can be planned?',
      cols: ['admitted_at|t', 'admission_id|i', 'age|n*', 'admission_type|c*', 'dx_group|c*', 'comorbidities|n*', 'weekday_admitted|c', 'ward|c', 'los_days|y'],
      sig: [['frailty_score|n*', 'Frailty score', 'Clinical assessment', 'Strong predictor for older patients.'],
            ['social_care_needed|b', 'Social care needs', 'Discharge planning', 'Delays waiting for a care place are a large share of long stays.']],
      models: [['qgbm', 'Median and P90 stay: the P90 is what blocks beds.'],
               ['lgbm', 'Point estimate with interactions.'],
               ['glm', 'Poisson model of days: stable and readable.']],
      act: 'Start discharge planning on day one for patients whose P90 stay is long, and feed expected discharges into tomorrow\'s bed plan.' },

    { id: 'no-show', ind: 'health', shape: 'propensity', name: 'Appointment no-shows', rows: 'm',
      q: 'Which booked patients are likely not to turn up?',
      cols: ['appointment_id|i', 'lead_days|n*', 'age|n', 'clinic|c', 'prior_no_shows|n*', 'sms_sent|b', 'distance_km|n', 'weekday|c', 'no_show|Y'],
      sig: [['rain_fcst_mm|n', 'Weather on the day', 'Weather API', 'Bad weather keeps people home.'],
            ['transit_strike|b', 'Transport disruption', 'Transit feeds', 'Strikes and closures.'],
            ['deprivation_idx|n', 'Deprivation', 'Census by postcode', 'Cost and time of travel matter.']],
      models: [['lgbm', 'Lead time and history interact.'],
               ['logreg', 'Readable for the clinic.'],
               ['catboost', 'Clinics and weekdays as categories.']],
      act: 'Call or text the high-risk patients, and overbook each session by the expected number of no-shows minus a margin.',
      tex: T`\text{overbook} = \Big\lfloor \sum_{i\in\text{session}} \hat p_i - z\sqrt{\textstyle\sum_i \hat p_i(1-\hat p_i)} \Big\rfloor` },

    { id: 'bed-occupancy', ind: 'health', shape: 'demand', name: 'Bed occupancy by ward', freq: 'D', h: 14, rows: 's',
      q: 'How many beds will each ward need per day over the next two weeks?',
      cols: ['date|t', 'ward|g', 'occupied_beds|y', 'is_holiday|b+'],
      sig: [['elective_scheduled|n+*', 'Elective schedule', 'Theatre booking', 'Planned operations fill surgical beds: known ahead.'],
            ['ed_arrivals_fcst|n+', 'Expected emergency arrivals', 'Case H.1', 'One model\'s forecast is another\'s known-ahead driver.'],
            ['flu_rate|n', 'Flu season', 'Public health reports', 'Winter pressure.']],
      models: [['lgbm', 'Elective plans, emergencies and seasonality together.'],
               ['ets', 'Per-ward baseline.'],
               ['arima', 'SARIMAX with the elective schedule.']],
      act: 'Open escalation beds or postpone electives when the P90 occupancy crosses the safe level (around 92%) for a ward.',
      tex: T`\text{escalate if } \hat q_{0.9}(\text{occupancy}_d) > 0.92 \times \text{beds}` },

    { id: 'deterioration', ind: 'health', shape: 'risk', name: 'Early warning of deterioration', rows: 'l', pri: [0.45, 0.4, 0.15],
      q: 'Which ward patients are likely to deteriorate (ICU, emergency call) in the next 12 hours?',
      cols: ['observed_at|t', 'stay_id|i', 'heart_rate|n*', 'resp_rate|n*', 'temp_c|n', 'systolic_bp|n*', 'spo2|n*', 'consciousness|c', 'hours_since_admit|n', 'deteriorates_12h|Y'],
      sig: [['lactate|n*', 'Lab results', 'Laboratory system', 'Lactate and white cells add a lot to vital signs.'],
            ['vitals_trend_6h|n', 'Trends', 'Observation history', 'The change matters as much as the level.'],
            ['nurse_concern|b', 'Nurse concern', 'Nursing notes', 'Experienced worry is a validated predictor.']],
      models: [['lgbm', 'Non-linear vital-sign thresholds and trends.'],
               ['logreg', 'Comparable with existing early-warning scores (NEWS2).'],
               ['catboost', 'Handles missing labs gracefully.']],
      act: 'Escalate to the rapid-response team above a threshold set with clinicians, so that alerts stay few enough to be trusted.',
      tex: T`\text{alert if } \hat p > t,\quad t \text{ chosen so alerts/ward/day} \le a`,
      metrics: ['prauc', 'auc', 'brier'],
      watch: 'Treatment changes the outcome: patients flagged and treated may not deteriorate, which looks like a false alarm. This is regulated clinical software in most countries; validate prospectively.' },

    { id: 'clinical-coding', ind: 'health', shape: 'triage', name: 'Clinical coding suggestions', rows: 'm',
      q: 'Which diagnosis group does this discharge summary belong to?',
      cols: ['note_id|i', 'note_text|x*', 'department|c', 'age|n', 'code_group|L'],
      sig: [['lab_flags|x', 'Abnormal lab results', 'Laboratory system', 'Text list of abnormal tests.'],
            ['procedures|x', 'Procedures performed', 'Theatre system', 'Procedure names point to the diagnosis.']],
      models: [['logreg', 'TF-IDF on the notes: fast, accurate and explainable word by word.'],
               ['svm', 'A strong linear text classifier.'],
               ['nb', 'Rare code groups with few examples.']],
      act: 'Pre-fill the top suggestions for the coder, who confirms or corrects; corrections become new training data.' },

    { id: 'pharmacy-usage', ind: 'health', shape: 'demand', name: 'Hospital pharmacy drug usage', freq: 'W', h: 8, rows: 's',
      q: 'How many doses of each drug will the hospital use per week over the next two months?',
      cols: ['week|t', 'drug_code|g', 'doses|y', 'admissions_planned|n+*'],
      sig: [['flu_rate|n', 'Seasonal illness', 'Public health reports', 'Antivirals and antibiotics follow the season.'],
            ['formulary_change|b+', 'Formulary changes', 'Pharmacy committee', 'Switching a drug moves demand overnight.'],
            ['shortage_notice|b', 'Supply shortages', 'Wholesaler notices', 'Substitutes see the spike.']],
      models: [['qgbm', 'Quantiles for stock levels, across all drugs.'],
               ['ets', 'Per-drug baseline.'],
               ['glm', 'Poisson for rarely used drugs.']],
      act: 'Hold safety stock to the upper quantile over the supplier lead time (as in M.1), and order less of short-dated drugs to cut expiry waste.' },

    { id: 'patient-cohorts', ind: 'health', shape: 'segment', name: 'Patient cohorts for care pathways', rows: 's',
      q: 'Which groups of patients with a chronic condition have similar needs?',
      cols: ['patient_id|i', 'age|n', 'bmi|n', 'hba1c|n*', 'systolic_bp|n', 'visits_12m|n*', 'n_medications|n*', 'admissions_12m|n'],
      sig: [['adherence_pct|n', 'Medication adherence', 'Pharmacy data', 'Separates "not controlled" from "not taking it".'],
            ['deprivation_idx|n', 'Deprivation', 'Census by postcode', 'Social needs shape the right pathway.']],
      models: [['gmm', 'Soft cohorts with probabilities, honest about overlap.'],
               ['kmeans', 'Clear centroids that clinicians can name.'],
               ['hdbscan', 'Finds small high-need groups and leaves the rest unassigned.']],
      act: 'Design a pathway per cohort (education, medication review, case management) and check outcomes per cohort a year later.' },

    { id: 'billing-anomaly', ind: 'health', shape: 'outlier', name: 'Billing anomalies and upcoding', rows: 'm',
      q: 'Which providers bill in a way unlike their peers?',
      cols: ['provider_id|i', 'specialty|c', 'claims_per_patient|n*', 'avg_claim_value|n*', 'share_high_codes|n*', 'weekend_share|n', 'patients|n', 'confirmed_issue|Y'],
      sig: [['peer_ratio|n*', 'Peer comparison', 'Same specialty and region', 'Unusual for an orthopaedic surgeon matters more than unusual overall.'],
            ['patient_complaints|n', 'Patient complaints', 'Complaints system', 'Billed services the patient doesn\'t recall.']],
      models: [['iforest', 'Unusual combinations of volume, value and code mix.'],
               ['lof', 'Odd compared with the local peer group.'],
               ['robustcov', 'A robust distance on a few billing ratios.']],
      act: 'Send the top-ranked providers for desk review with the variables that made them stand out; confirmed findings become labels.' },

    /* ================================================================ B  Banking & payments */
    { id: 'credit-default', ind: 'banking', shape: 'risk', name: 'Loan default (probability of default)', rows: 'm', pri: [0.35, 0.5, 0.15],
      q: 'How likely is this applicant to default within twelve months of taking the loan?',
      cols: ['application_date|t', 'application_id|i', 'income|n*', 'debt_to_income|n*', 'credit_history_months|n', 'delinquencies_24m|n*', 'loan_amount|n', 'term_months|c', 'purpose|c', 'employment_type|c', 'defaulted_12m|Y'],
      sig: [['bureau_score|n*', 'Credit bureau data', 'Credit bureaus', 'Other lenders\' experience with the applicant.'],
            ['cashflow_volatility|n*', 'Open-banking cash flow', 'Account data shared by the applicant', 'Income stability and spending seen directly, useful for thin credit files.'],
            ['unemployment_rate|n', 'Macro conditions', 'Statistics office', 'Defaults rise with unemployment; needed for stress testing.']],
      models: [['logreg', 'The scorecard: binned features and coefficients a regulator can audit.'],
               ['lgbm', 'More accurate challenger model, explained with SHAP, often with monotone constraints.'],
               ['catboost', 'Many categorical fields with little tuning.']],
      act: 'Approve below a PD cut-off and price the rest by expected loss; the cut-off comes from the bank\'s appetite and the margin.',
      tex: T`\mathrm{EL} = \mathrm{PD}\times\mathrm{LGD}\times\mathrm{EAD},\qquad \text{approve if } \mathrm{PD} < \frac{\text{margin}}{\text{margin} + \mathrm{LGD}}`,
      metrics: ['auc', 'brier', 'logloss'],
      watch: 'Only approved loans have outcomes (reject inference), and lending law forbids some variables and their proxies. Test for disparate impact before use.' },

    { id: 'card-fraud', ind: 'banking', shape: 'outlier', name: 'Card transaction fraud', rows: 'xl',
      q: 'Is this card payment unlike the cardholder\'s normal behaviour?',
      cols: ['txn_id|i', 'amount|n*', 'merchant_category|c', 'country|c', 'hour_of_day|n', 'km_from_home|n*', 'card_present|b', 'is_fraud|Y'],
      sig: [['amount_vs_avg|n*', 'Customer baseline', 'The customer\'s own history', 'This amount divided by their usual amount: fraud is unusual for the person, not in general.'],
            ['txns_last_hour|n*', 'Velocity', 'Transaction stream', 'Several payments in minutes.'],
            ['device_new|b', 'New device or IP', 'Digital channels', 'First time seen.']],
      models: [['iforest', 'Rare combinations without waiting for labels.'],
               ['lof', 'Odd for the customer\'s neighbourhood of behaviour.'],
               ['robustcov', 'Fast robust distance on a few ratios.']],
      act: 'Approve, ask for a second factor, or decline by score band; set the bands so expected fraud loss plus friction cost is lowest.',
      tex: T`\text{decline if } \hat s\cdot v > c_{\text{friction}}`,
      watch: 'Labelled fraud is plentiful in card data, so the strongest production systems are supervised (task: binary, LightGBM) on top of these behaviour features.' },

    { id: 'aml', ind: 'banking', shape: 'outlier', name: 'Anti-money-laundering monitoring', rows: 'l',
      q: 'Which accounts move money in ways unlike similar customers?',
      cols: ['account_id|i', 'inflow_30d|n*', 'outflow_30d|n*', 'cash_deposits_30d|n*', 'counterparties_30d|n', 'cross_border_share|n', 'segment|c', 'sar_filed|Y'],
      sig: [['high_risk_country_share|n*', 'Counterparty geography', 'Payment messages', 'Flows to high-risk jurisdictions.'],
            ['network_degree|n', 'Transaction network', 'Graph of payments', 'Accounts in dense rings of transfers.']],
      models: [['iforest', 'Unusual flow profiles within each segment.'],
               ['lof', 'Local peer comparison.'],
               ['robustcov', 'Robust distance on flow ratios.']],
      act: 'Rank alerts for investigators by score and send the top of the list; tune it to cut false positives without missing what rules already find.' },

    { id: 'atm-cash', ind: 'banking', shape: 'demand', name: 'ATM cash demand', freq: 'D', h: 14, rows: 'm',
      q: 'How much cash will each ATM dispense per day over the next two weeks?',
      cols: ['date|t', 'atm_id|g', 'withdrawn|y', 'is_payday|b+*', 'is_holiday|b+'],
      sig: [['local_event|b+', 'Local events', 'City calendars', 'Markets, fairs and festivals.'],
            ['tourist_season|b+', 'Tourism', 'Tourism calendar', 'Resort ATMs triple in summer.']],
      models: [['lgbm', 'All ATMs together; paydays and holidays known ahead.'],
               ['ets', 'Per-ATM baseline.'],
               ['prophet', 'Weekly, monthly and yearly cycles per machine.']],
      act: 'Plan cash-in-transit visits so the ATM runs out with probability below a target, trading idle cash cost against visit cost.',
      tex: T`\text{load} = \hat q_{0.98}\Big(\textstyle\sum_{d \le \text{next visit}} y_d\Big)` },

    { id: 'next-product', ind: 'banking', shape: 'triage', name: 'Next product to offer', rows: 'm',
      q: 'Which product is this customer most likely to take next?',
      cols: ['customer_id|i', 'age|n', 'balance|n*', 'products_held|n*', 'income_band|c', 'digital_active|b', 'tenure_years|n', 'next_product|L'],
      sig: [['life_event|c*', 'Life events', 'Transactions (rent, nursery, salary change)', 'Moving house or a new baby changes needs.'],
            ['web_product_views|c', 'Browsing', 'Web analytics', 'Product pages visited recently.']],
      models: [['lgbm', 'Multiclass over products with interactions.'],
               ['logreg', 'Readable per product.'],
               ['catboost', 'Categorical bands.']],
      act: 'Show each customer the offer with the highest probability times margin, and none when all probabilities are low.',
      tex: T`k^* = \arg\max_k\ \hat p_k\,m_k` },

    { id: 'txn-category', ind: 'banking', shape: 'triage', name: 'Categorising card transactions', rows: 'l',
      q: 'Which spending category does this transaction belong to: groceries, transport, rent, eating out…?',
      cols: ['txn_id|i', 'merchant_text|x*', 'merchant_category_code|c*', 'amount|n', 'hour_of_day|n', 'recurring|b', 'category|L'],
      sig: [['merchant_country|c', 'Merchant location', 'Card network data', 'Foreign merchants are often travel.'],
            ['customer_overrides|c', 'Customer corrections', 'In-app recategorisations', 'What this customer chose for the same merchant last time.']],
      models: [['logreg', 'TF-IDF on the cleaned merchant text plus the category code: fast and accurate.'],
               ['lgbm', 'Text features with amount and time patterns.'],
               ['nb', 'Rare categories with few examples.']],
      act: 'Auto-categorise above a confidence level, let customers correct the rest, and learn from every correction.',
      tex: T`\text{auto if } \max_k \hat p_k \ge 0.85` },

    { id: 'call-volume', ind: 'banking', shape: 'load', name: 'Contact-centre call volume', freq: 'H', h: 168, rows: 'm',
      q: 'How many calls will arrive in each half hour next week?',
      cols: ['timestamp|t', 'queue|g', 'calls|y', 'is_holiday|b+'],
      sig: [['statement_day|b+*', 'Statements and letters sent', 'Mailing schedule', 'Every mailing creates calls a few days later.'],
            ['app_incident|b', 'App outages', 'Incident log', 'Outages send customers to the phone.'],
            ['campaign|b+', 'Marketing campaigns', 'Marketing plan', 'Offers create questions.']],
      models: [['lgbm', 'Hour-of-week patterns with the bank\'s own calendar.'],
               ['prophet', 'Several seasonalities with holidays.'],
               ['ets', 'Per-queue baseline.']],
      act: 'Turn calls per half hour into agents needed for the service level (Erlang C), then build shifts.',
      tex: T`n_h = \min\{\,n : \mathrm{SL}(n,\ \hat y_h,\ \bar s) \ge 80\%\text{ in } 20\,\text{s}\,\}` },

    { id: 'collections', ind: 'banking', shape: 'propensity', name: 'Collections: who pays without a call', rows: 'm',
      q: 'Which customers who have missed a payment will catch up on their own within 30 days?',
      cols: ['account_id|i', 'days_past_due|n*', 'balance|n', 'prior_cures|n*', 'payment_ratio_3m|n*', 'contact_success_rate|n', 'product|c', 'cured_30d|Y'],
      sig: [['salary_received|b*', 'Salary received', 'Account transactions', 'Money arriving makes payment likely.'],
            ['hardship_flag|b', 'Hardship signals', 'Customer contact notes', 'They need help, not reminders.']],
      models: [['lgbm', 'Payment history and balance interact.'],
               ['logreg', 'Readable and stable.']],
      act: 'Leave likely self-curers with a gentle reminder, call the middle band, and offer payment plans to those showing hardship.' },

    { id: 'liquidity', ind: 'banking', shape: 'load', name: 'Daily net cash outflow (liquidity)', freq: 'D', h: 30, rows: 's',
      q: 'How much cash will flow out of the bank each day over the next month?',
      cols: ['date|t', 'net_outflow_m|y', 'is_month_end|b+*', 'is_holiday|b+'],
      sig: [['payroll_day|b+*', 'Payroll and tax dates', 'Calendars', 'Corporate payrolls and tax payments are known well ahead.'],
            ['rate_change|b+', 'Policy rate decisions', 'Central bank calendar', 'Deposits move after rate changes.'],
            ['stress_idx|n', 'Market stress', 'Financial stress indices', 'Outflows jump in stress.']],
      models: [['arima', 'SARIMAX with calendar regressors: the treasury standard.'],
               ['lgbm', 'Non-linear calendar effects.'],
               ['ets', 'Baseline.']],
      act: 'Hold a liquidity buffer to the 99th percentile of cumulative outflows over the horizon.',
      tex: T`\text{buffer} = \hat q_{0.99}\Big(\textstyle\sum_{d=1}^{30} y_{T+d}\Big)` },

    { id: 'bank-segments', ind: 'banking', shape: 'segment', name: 'Customer financial behaviour segments', rows: 'm',
      q: 'Which groups of customers manage their money in similar ways?',
      cols: ['customer_id|i', 'avg_balance|n*', 'salary_inflow|n', 'card_spend|n*', 'savings_rate|n*', 'overdraft_days|n', 'digital_share|n'],
      sig: [['spend_categories|n', 'Spending mix', 'Card transactions', 'Shares of spend by category.'],
            ['age|n', 'Life stage', 'Customer records', 'Use with care.']],
      models: [['kmeans', 'Clear, nameable centroids.'],
               ['gmm', 'Soft membership.'],
               ['agglo', 'A hierarchy for broad and fine segments.']],
      act: 'Design products and messages per segment, and treat movement between segments (savers becoming overdrawn) as an early warning.' },

    /* ================================================================ I  Insurance */
    { id: 'claim-frequency', ind: 'insurance', shape: 'value', name: 'Claim frequency for pricing', rows: 'l', pri: [0.4, 0.45, 0.15],
      q: 'How many claims per year should we expect from this policy?',
      cols: ['policy_id|i', 'driver_age|n*', 'vehicle_group|c*', 'region|c*', 'bonus_malus|n*', 'vehicle_age|n', 'exposure_years|n', 'claim_count|y'],
      sig: [['telematics_score|n*', 'Telematics', 'App or black box', 'Harsh braking, night driving and speed: behaviour beats demographics.'],
            ['crime_rate|n', 'Area statistics', 'Police data', 'Theft and vandalism by postcode.']],
      models: [['glm', 'Poisson GLM with a log link: the industry standard, filed with regulators.'],
               ['lgbm', 'Poisson objective; finds interactions the GLM misses.'],
               ['catboost', 'Many rating factors as categories.']],
      act: 'Pure premium is frequency times severity; load it for expenses and profit, and keep the GLM structure where regulators require it.',
      tex: T`\text{premium} = \hat\lambda\,(\mathbf x)\cdot \widehat{\text{severity}}(\mathbf x)\cdot(1 + \ell),\qquad \log\hat\lambda = \log e + \mathbf x^\top\boldsymbol\beta`,
      feats: ['onehot', 'target-enc', 'interactions'], metrics: ['mae', 'rmse'],
      watch: 'Exposure differs by policy: model counts with log(exposure) as an offset, or divide and use exposure as a weight.' },

    { id: 'claim-severity', ind: 'insurance', shape: 'value', name: 'Claim severity', rows: 'm',
      q: 'If this policy has a claim, how large will it be?',
      cols: ['claim_id|i', 'vehicle_value|n*', 'driver_age|n', 'region|c', 'cover_type|c*', 'injury|b*', 'claim_amount|y'],
      sig: [['repair_cost_idx|n', 'Repair cost inflation', 'Parts and labour indices', 'Severity follows repair prices.'],
            ['legal_rep|b*', 'Legal representation', 'Claim file', 'Lawyers multiply injury claims.']],
      models: [['lgbm', 'A gamma or Tweedie objective on the skewed amounts.'],
               ['qgbm', 'Upper quantiles for reinsurance and reserving.'],
               ['ridge', 'On log amounts: a stable, readable baseline.']],
      act: 'Combine with frequency (case I.1) into the premium; use the upper quantiles to set reinsurance retentions.',
      feats: ['log', 'onehot', 'target-enc'] },

    { id: 'claims-fraud', ind: 'insurance', shape: 'outlier', name: 'Suspicious claims', rows: 'm',
      q: 'Which new claims look unlike genuine ones?',
      cols: ['claim_id|i', 'days_policy_to_claim|n*', 'claim_amount|n*', 'prior_claims|n', 'report_delay_days|n*', 'witness|b', 'repairer|c', 'confirmed_fraud|Y'],
      sig: [['network_links|n*', 'Shared contacts', 'Claims database', 'Phones, addresses and repairers shared across claims: rings.'],
            ['description_len|n', 'Description detail', 'Claim notes', 'Rehearsed or vague stories.']],
      models: [['iforest', 'Rare combinations of timing, amount and history.'],
               ['lof', 'Odd compared with similar claims.'],
               ['robustcov', 'Robust distance on a few ratios.']],
      act: 'Send the top-scoring claims to the special investigations unit, fast-track the low scores, and add outcomes as labels.' },

    { id: 'lapse', ind: 'insurance', shape: 'propensity', name: 'Policy lapse at renewal', rows: 'm',
      q: 'Which policyholders will not renew?',
      cols: ['policy_id|i', 'tenure_years|n*', 'premium_change_pct|n*', 'claims_last_year|n', 'channel|c', 'products_held|n*', 'age|n', 'lapsed|Y'],
      sig: [['market_price_gap|n*', 'Market prices', 'Comparison sites', 'How far the renewal price is above the market.'],
            ['contact_last_90d|n', 'Service contacts', 'Contact centre', 'Recent complaints or questions.']],
      models: [['lgbm', 'Price change and tenure interact.'],
               ['logreg', 'Readable for pricing teams.'],
               ['catboost', 'Channels and products.']],
      act: 'Review renewal prices where lapse risk and value are both high, within the rules on fair pricing for existing customers.',
      watch: 'Several markets ban charging loyal customers more than new ones; use the score for service and retention, not price walking.' },

    { id: 'claims-triage', ind: 'insurance', shape: 'triage', name: 'Claims triage at first notice', rows: 'm',
      q: 'From the first report, is this claim fast-track, standard or complex?',
      cols: ['claim_id|i', 'first_notice|x*', 'line|c', 'injury|b*', 'estimated_amount|n*', 'third_party|b', 'complexity|L'],
      sig: [['policy_age_days|n', 'Policy history', 'Policy system', 'New policies get more checks.'],
            ['photos_count|n', 'Photos supplied', 'Claims app', 'Well-documented claims settle faster.']],
      models: [['lgbm', 'Text features and claim facts together.'],
               ['logreg', 'TF-IDF baseline.'],
               ['catboost', 'Lines and types as categories.']],
      act: 'Fast-track the simple claims automatically and send complex ones straight to senior handlers: both sides wait less.' },

    { id: 'claims-reserve', ind: 'insurance', shape: 'demand', name: 'Monthly paid claims (reserving)', freq: 'M', h: 12, rows: 'xs',
      q: 'How much will we pay out on claims each month over the next year, per line of business?',
      cols: ['month|t', 'line|g', 'paid|y', 'policies_in_force|n+*'],
      sig: [['claims_inflation|n', 'Claims inflation', 'Price indices', 'Repair and medical costs drift up.'],
            ['cat_event|b', 'Catastrophes', 'Event log', 'Storms and floods create spikes.']],
      models: [['ets', 'Per line, with trend and seasonality.'],
               ['arima', 'SARIMAX with exposure.'],
               ['lgbm', 'Global over lines.']],
      act: 'Book reserves at the median and hold capital for the upper tail.',
      watch: 'Chain-ladder on development triangles is the actuarial standard; use this as a cross-check, not a replacement.' },

    { id: 'weather-surge', ind: 'insurance', shape: 'load', name: 'Weather-driven claims surge', freq: 'D', h: 7, rows: 's',
      q: 'How many new claims will arrive per region over the next week, given the weather forecast?',
      cols: ['date|t', 'region|g', 'new_claims|y', 'is_holiday|b+'],
      sig: [['wind_gust_fcst|n+*', 'Wind gust forecast', 'Weather service', 'Roof and tree damage follow peak gusts.'],
            ['rain_fcst_mm|n+*', 'Rainfall forecast', 'Weather service', 'Flooding.'],
            ['warning_level|n+', 'Weather warnings', 'National warnings', 'Official warnings summarise the risk.']],
      models: [['lgbm', 'The threshold effects of storms.'],
               ['glm', 'Counts with weather regressors.'],
               ['qgbm', 'The surge tail.']],
      act: 'Pre-book loss adjusters and contractors in regions where the upper quantile of claims is above normal capacity.' },

    { id: 'property-risk', ind: 'insurance', shape: 'risk', name: 'Property claim risk', rows: 'l',
      q: 'How likely is this home to have a claim in the next year?',
      cols: ['year|t', 'property_id|i', 'build_year|n', 'construction|c', 'flood_zone|c*', 'distance_to_water_m|n*', 'roof_age|n*', 'claim_next_year|Y'],
      sig: [['climate_score|n*', 'Climate hazard scores', 'Climate data providers', 'Flood, wildfire and subsidence projections.'],
            ['roof_condition|c', 'Roof condition', 'Aerial imagery model', 'An image model\'s grade becomes a column.']],
      models: [['lgbm', 'Hazards and building features.'],
               ['logreg', 'Readable rating factors.'],
               ['catboost', 'Zones and construction types.']],
      act: 'Price by risk, and offer discounts for resilience measures (new roof, flood barriers) that lower the score.' },

    { id: 'policy-segments', ind: 'insurance', shape: 'segment', name: 'Policyholder segments', rows: 'm',
      q: 'Which kinds of policyholders do we have, by cover, value and behaviour?',
      cols: ['customer_id|i', 'premium|n*', 'policies|n*', 'tenure_years|n', 'claims_5y|n', 'digital_share|n'],
      sig: [['age|n', 'Life stage', 'Policy records', 'Use with care.']],
      models: [['kmeans', 'Clear profiles.'],
               ['gmm', 'Soft membership.'],
               ['hdbscan', 'Finds dense niche groups.']],
      act: 'Shape service and cross-sell per segment; check fairness before any segment touches price.' },

    { id: 'subrogation', ind: 'insurance', shape: 'propensity', name: 'Subrogation recovery potential', rows: 'm',
      q: 'Which paid claims can we recover from a liable third party?',
      cols: ['claim_id|i', 'claim_type|c*', 'third_party_involved|b*', 'police_report|b', 'paid_amount|n', 'notes|x*', 'recovered|Y'],
      sig: [['third_party_insured|b', 'Third-party insurer known', 'Claim file', 'Recovery needs someone to recover from.']],
      models: [['lgbm', 'Facts and note text together.'],
               ['logreg', 'TF-IDF on notes, readable.']],
      act: 'Pursue recovery where probability times amount beats legal cost.' },

    /* ================================================================ C  Telecom & subscriptions */
    { id: 'subscriber-churn', ind: 'telco', shape: 'propensity', name: 'Subscriber churn', rows: 'l',
      q: 'Which subscribers will cancel or port out in the next month?',
      cols: ['subscriber_id|i', 'tenure_months|n*', 'plan|c', 'monthly_charge|n', 'data_gb_30d|n', 'dropped_calls_30d|n*', 'support_calls_90d|n*', 'days_to_contract_end|n*', 'churned|Y'],
      sig: [['home_cell_quality|n*', 'Network quality at home', 'Network KPIs by cell', 'Poor coverage where they live is a quiet reason to leave.'],
            ['competitor_offer|b', 'Competitor offers', 'Market monitoring', 'A rival\'s new deal in the area.'],
            ['nps|n', 'Satisfaction', 'Surveys', 'Detractors leave.']],
      models: [['lgbm', 'Contract timing, usage and network quality together.'],
               ['logreg', 'Readable for the retention team.'],
               ['catboost', 'Plans, devices and regions.']],
      act: 'Offer retention deals where the expected saved value beats their cost; fix network issues for whole clusters of at-risk subscribers.',
      tex: T`\text{offer if } \hat p\cdot u\cdot \text{CLV} > c_{\text{offer}}`,
      watch: 'Target the persuadable, not just the risky: measure with a random holdout.' },

    { id: 'cell-traffic', ind: 'telco', shape: 'load', name: 'Cell traffic for capacity planning', freq: 'H', h: 168, rows: 'l',
      q: 'How much data will each cell carry per hour next week?',
      cols: ['timestamp|t', 'cell_id|g', 'traffic_gb|y', 'is_holiday|b+'],
      sig: [['event_nearby|b+*', 'Events', 'Venue calendars', 'Stadiums and festivals saturate cells.'],
            ['new_subscribers_area|n', 'Subscriber growth', 'CRM by area', 'New housing developments.'],
            ['neighbour_outage|b', 'Neighbouring outages', 'Network operations', 'Traffic moves to the next cell.']],
      models: [['lgbm', 'Thousands of cells in one global model.'],
               ['tft', 'Multi-horizon quantiles per cell.'],
               ['nbeats', 'Pure pattern model for long hourly histories.']],
      act: 'Upgrade or add capacity where the 95th percentile of busy-hour traffic will exceed what the cell carries.',
      tex: T`\text{upgrade if } \hat q_{0.95}(\text{busy hour}) > 0.8\times\text{capacity}` },

    { id: 'cell-kpi-watch', ind: 'telco', shape: 'watch', name: 'Network KPI anomalies', freq: 'H', rows: 'l',
      q: 'Is any cell\'s drop rate higher than usual for this hour?',
      cols: ['timestamp|t', 'cell_id|g', 'drop_rate_pct|y'],
      sig: [['config_change|b', 'Configuration changes', 'Network change log', 'Most degradations follow a change.'],
            ['traffic_gb|n', 'Traffic', 'Network counters', 'High load raises drops normally.']],
      models: [['stl', 'Per cell: daily and weekly cycles removed, robust z-score on what remains.'],
               ['iforest', 'Several KPIs together.']],
      act: 'Open a ticket for cells flagged several hours running, and roll back the last change if it lines up.' },

    { id: 'ticket-routing', ind: 'telco', shape: 'triage', name: 'Support ticket routing', rows: 'm',
      q: 'Which team should handle this support ticket?',
      cols: ['ticket_id|i', 'subject|x*', 'body|x*', 'channel|c', 'plan|c', 'team|L'],
      sig: [['recent_outage_area|b', 'Outage in their area', 'Network operations', 'Many tickets are an outage you already know about.'],
            ['last_bill_change|n', 'Bill change', 'Billing', 'Billing questions after price changes.']],
      models: [['logreg', 'TF-IDF on subject and body: fast and strong.'],
               ['svm', 'A linear SVM text classifier.'],
               ['nb', 'Little data.']],
      act: 'Route automatically above a confidence level, and answer outage tickets with the outage message straight away.' },

    { id: 'upgrade-propensity', ind: 'telco', shape: 'propensity', name: 'Plan upgrade propensity', rows: 'l',
      q: 'Which subscribers would take a bigger plan if we offered it?',
      cols: ['subscriber_id|i', 'plan|c', 'data_used_pct|n*', 'overage_charges_3m|n*', 'device_age_months|n', 'tenure_months|n', 'upgraded|Y'],
      sig: [['video_share|n', 'Usage mix', 'Network DPI aggregates', 'Video-heavy users hit limits.'],
            ['household_lines|n', 'Household', 'Account', 'Family plans.']],
      models: [['lgbm', 'Usage near the cap is the key.'],
               ['logreg', 'Readable.']],
      act: 'Offer the upgrade just before the customer would hit their cap again.' },

    { id: 'net-adds', ind: 'telco', shape: 'demand', name: 'Subscriber net additions', freq: 'M', h: 12, rows: 'xs',
      q: 'How many subscribers will we gain or lose per month in each region over the next year?',
      cols: ['month|t', 'region|g', 'net_adds|y', 'marketing_spend|n+*', 'price_change|b+'],
      sig: [['competitor_launch|b+', 'Competitor launches', 'Market monitoring', 'New offers move share.'],
            ['handset_launch|b+', 'Handset launches', 'Industry calendar', 'New phones bring switching.']],
      models: [['ets', 'Short monthly histories: a robust baseline.'],
               ['lgbm', 'Global over regions with marketing known ahead.'],
               ['chronos', 'Zero-shot with very little history.']],
      act: 'Set marketing budgets and targets by region from the median; plan the business case on the lower quantile.' },

    { id: 'sim-fraud', ind: 'telco', shape: 'outlier', name: 'SIM-box and subscription fraud', rows: 'l',
      q: 'Which SIM cards behave like a SIM box or a fraudulent subscription?',
      cols: ['subscriber_id|i', 'calls_per_day|n*', 'distinct_callees|n*', 'intl_share|n*', 'avg_call_sec|n', 'cell_changes|n', 'sim_age_days|n', 'confirmed_fraud|Y'],
      sig: [['imei_shared|n*', 'Shared devices', 'Network registers', 'Many SIMs cycling through one device.']],
      models: [['iforest', 'Rare behaviour combinations.'],
               ['lof', 'Odd within the local usage neighbourhood.'],
               ['robustcov', 'Robust distance on call ratios.']],
      act: 'Block or verify the top-scoring SIMs; confirmed cases become labels for a supervised model.' },

    { id: 'cpe-failure', ind: 'telco', shape: 'risk', name: 'Home router failure', rows: 'l',
      q: 'Which customer routers will fail in the next two weeks?',
      cols: ['snapshot_date|t', 'device_id|i', 'model|c', 'age_months|n', 'reboots_7d|n*', 'temp_max_c|n', 'error_rate|n*', 'firmware|c', 'fails_14d|Y'],
      sig: [['line_noise|n*', 'Line quality', 'Access network', 'Noisy lines look like device faults.'],
            ['power_events|n', 'Power cuts', 'Device logs', 'Power surges damage hardware.']],
      models: [['lgbm', 'Device telemetry and line quality.'],
               ['rf', 'Robust baseline.']],
      act: 'Ship a replacement before the failure for high-risk devices, saving a technician visit and a call.' },

    { id: 'usage-segments', ind: 'telco', shape: 'segment', name: 'Usage segments', rows: 'l',
      q: 'Which usage patterns do our subscribers fall into?',
      cols: ['subscriber_id|i', 'data_gb|n*', 'voice_min|n', 'sms|n', 'roaming_days|n', 'night_share|n*', 'video_share|n'],
      sig: [['device_tier|c', 'Device', 'Network registers', 'Device class shapes usage.']],
      models: [['kmeans', 'Clear profiles on log-scaled usage.'],
               ['gmm', 'Soft membership.'],
               ['hdbscan', 'Finds niche groups.']],
      act: 'Design plans for each segment and use them as groups in traffic forecasts.' },

    { id: 'device-default', ind: 'telco', shape: 'risk', name: 'Device financing default', rows: 'm', pri: [0.4, 0.45, 0.15],
      q: 'Will this customer stop paying the instalments on their phone?',
      cols: ['contract_date|t', 'contract_id|i', 'device_price|n*', 'deposit_pct|n*', 'tenure_months|n*', 'late_payments_12m|n*', 'plan|c', 'defaulted|Y'],
      sig: [['bureau_score|n*', 'Credit bureau', 'Credit bureaus', 'For new customers without history.']],
      models: [['logreg', 'Regulated lending: an auditable scorecard.'],
               ['lgbm', 'Challenger model.']],
      act: 'Ask for a larger deposit or a cheaper device above a risk threshold.' },

    /* ================================================================ A  Agriculture & food */
    { id: 'crop-yield', ind: 'agri', shape: 'quality', name: 'Crop yield per field', rows: 's',
      q: 'What yield will each field give this season, and where would more fertiliser pay?',
      cols: ['field_id|i', 'crop|c', 'soil_type|c', 'n_kg_ha|n*', 'rain_season_mm|n*', 'gdd|n*', 'sowing_doy|n', 'yield_t_ha|y'],
      sig: [['ndvi_peak|n*', 'Satellite vegetation index', 'Sentinel-2 / Landsat', 'Canopy greenness mid-season predicts yield weeks before harvest.'],
            ['soil_organic_pct|n', 'Soil tests', 'Lab results', 'Organic matter and pH.'],
            ['seasonal_rain_fcst|n', 'Seasonal forecast', 'Weather service', 'Expected rain for the rest of the season.']],
      models: [['lgbm', 'Non-linear responses to weather and inputs.'],
               ['rf', 'Robust with a few hundred field-years.'],
               ['gp', 'Smooth response curves with uncertainty.'],
               ['ridge', 'Readable agronomic baseline.']],
      act: 'Add fertiliser where the predicted yield gain times the crop price beats the fertiliser cost.',
      tex: T`\text{apply if } \frac{\partial \hat y}{\partial N}\,p_{\text{crop}} > p_N`,
      val: 'group',
      watch: 'Fields repeat across years: split by field (or by year), not by row, or the model memorises the field.' },

    { id: 'mastitis', ind: 'agri', shape: 'risk', name: 'Dairy cow health (mastitis risk)', rows: 'm',
      q: 'Which cows are likely to develop mastitis in the next week?',
      cols: ['date|t', 'cow_id|i', 'parity|n', 'days_in_milk|n*', 'milk_change_7d_pct|n*', 'conductivity|n*', 'activity_change_pct|n', 'mastitis_7d|Y'],
      sig: [['somatic_cell_count|n*', 'Somatic cell count', 'Milk recording', 'The classic indicator.'],
            ['heat_stress_idx|n', 'Heat stress', 'Barn sensors / weather', 'Temperature and humidity weaken immunity.']],
      models: [['lgbm', 'Sensor changes and their interactions.'],
               ['logreg', 'Readable for the vet.']],
      act: 'Check and treat flagged cows early; earlier treatment means less milk thrown away and fewer antibiotics.' },

    { id: 'fresh-food', ind: 'agri', shape: 'demand', name: 'Fresh food demand and waste', freq: 'D', h: 7, rows: 'm',
      q: 'How much of each fresh product will each shop sell per day next week?',
      cols: ['date|t', 'shop_id|g', 'product|c', 'units|y', 'promo|b+*', 'is_holiday|b+'],
      sig: [['temp_fcst_c|n+*', 'Weather forecast', 'Weather API', 'Salads in the heat, soups in the cold.'],
            ['footfall_fcst|n+', 'Expected footfall', 'Case R.8', 'Fewer visitors, fewer sales.']],
      models: [['lgbm', 'All shops and products together.'],
               ['qgbm', 'The quantile that balances waste and empty shelves.'],
               ['ets', 'Per-series baseline.']],
      act: 'Bake or order up to the newsvendor quantile; with a one-day shelf life the cost of waste pulls it low.',
      tex: T`Q^* = \hat F^{-1}\Big(\frac{p - c}{p - s}\Big),\quad s = \text{salvage value}` },

    { id: 'soil-moisture', ind: 'agri', shape: 'load', name: 'Soil moisture for irrigation', freq: 'D', h: 7, rows: 's',
      q: 'What will soil moisture be in each field over the next week, and when should we irrigate?',
      cols: ['date|t', 'field_id|g', 'soil_moisture_pct|y', 'irrigation_mm|n+*'],
      sig: [['rain_fcst_mm|n+*', 'Rain forecast', 'Weather API', 'Don\'t irrigate before rain.'],
            ['et0_fcst_mm|n+*', 'Evapotranspiration forecast', 'Weather API (FAO-56)', 'How fast the crop and soil lose water.'],
            ['crop_stage|c', 'Crop stage', 'Farm records', 'Water needs change with growth stage.']],
      models: [['lgbm', 'Weather and irrigation as known-ahead drivers.'],
               ['arima', 'SARIMAX with rain and ET₀ per field.'],
               ['linreg', 'A water-balance baseline.']],
      act: 'Irrigate the day before the forecast moisture would fall below the stress threshold, by the amount that brings it back to field capacity.',
      tex: T`\text{irrigate on } d \text{ if } \hat m_{d+1} < m_{\text{stress}}` },

    { id: 'harvest-timing', ind: 'agri', shape: 'duration', name: 'Days to harvest maturity', rows: 's',
      q: 'How many days until this block is ready to harvest?',
      cols: ['sample_date|t', 'block_id|i', 'variety|c*', 'gdd_to_date|n*', 'brix|n*', 'firmness|n', 'days_to_harvest|y'],
      sig: [['temp_fcst_c|n*', 'Temperature forecast', 'Weather API', 'Warm weeks ripen fast.']],
      models: [['lgbm', 'Ripening is non-linear in heat units.'],
               ['qgbm', 'An earliest and latest date to book crews.'],
               ['gp', 'Smooth curves with few samples.']],
      act: 'Book pickers and transport for the predicted window, and re-sample blocks near the edge of it.' },

    { id: 'produce-grade', ind: 'agri', shape: 'triage', name: 'Produce quality grading', rows: 's',
      q: 'Which quality grade will this lot get?',
      cols: ['lot_id|i', 'variety|c', 'weight_g|n', 'sugar_brix|n*', 'firmness|n*', 'colour_idx|n', 'defects_pct|n*', 'grade|L'],
      sig: [['image_score|n', 'Camera score', 'An image model', 'Surface defects from a vision model.'],
            ['days_in_storage|n', 'Storage time', 'Warehouse', 'Quality falls in storage.']],
      models: [['lgbm', 'Measurements with thresholds.'],
               ['rf', 'Robust with small data.'],
               ['logreg', 'Readable.']],
      act: 'Grade automatically and send borderline lots to a person.' },

    { id: 'commodity-price', ind: 'agri', shape: 'demand', name: 'Commodity price', freq: 'W', h: 12, rows: 'xs',
      q: 'Where is the price of wheat (or milk, or coffee) heading over the next three months?',
      cols: ['week|t', 'price|y', 'stocks_to_use|n*', 'usd_index|n'],
      sig: [['crop_condition|n*', 'Crop condition reports', 'Agriculture department reports', 'Expected supply.'],
            ['freight_idx|n', 'Freight costs', 'Shipping indices', 'Export competitiveness.']],
      models: [['arima', 'Prices are close to a random walk: an honest baseline.'],
               ['var', 'Price, stocks and currency move together.'],
               ['lgbm', 'Non-linear supply effects.']],
      act: 'Hedge a share of next season\'s purchases when the forecast and its interval favour it.',
      watch: 'Markets price in public information quickly; expect intervals wide enough to be humbling.' },

    { id: 'cold-room', ind: 'agri', shape: 'watch', name: 'Cold-room temperature monitoring', freq: 'H', rows: 's',
      q: 'Is a cold room warmer than it normally is at this time?',
      cols: ['timestamp|t', 'room_id|g', 'temp_c|y'],
      sig: [['door_open_min|n', 'Door openings', 'Door sensors', 'Normal loading explains short rises.'],
            ['defrost|b', 'Defrost cycles', 'Controller', 'Scheduled defrosts are expected.']],
      models: [['stl', 'Removes daily cycles (loading, defrost) per room.'],
               ['iforest', 'Temperature with door and defrost context.']],
      act: 'Alert maintenance when the residual stays high for an hour; move stock if it keeps rising.' },

    { id: 'pest-risk', ind: 'agri', shape: 'risk', name: 'Pest and disease outbreak risk', rows: 's',
      q: 'Which fields are likely to see a disease outbreak in the next two weeks?',
      cols: ['date|t', 'field_id|i', 'crop|c', 'humidity_7d|n*', 'leaf_wetness_h|n*', 'temp_7d|n', 'neighbour_reports|n*', 'outbreak_14d|Y'],
      sig: [['trap_counts|n*', 'Insect traps', 'Trap networks', 'Counts rise before damage.'],
            ['variety_resistance|c', 'Variety resistance', 'Seed catalogue', 'Susceptible varieties first.']],
      models: [['lgbm', 'Weather thresholds and neighbourhood pressure.'],
               ['logreg', 'Readable and close to classic disease models.']],
      act: 'Spray when the probability times the expected crop loss beats the cost of spraying.',
      tex: T`\text{spray if } \hat p\,L_{\text{crop}} > c_{\text{spray}}` },

    { id: 'farm-segments', ind: 'agri', shape: 'segment', name: 'Farm customer segments', rows: 's',
      q: 'Which kinds of farms buy from us, so advice and offers fit each one?',
      cols: ['farm_id|i', 'hectares|n*', 'crop_share_cereal|n', 'livestock_units|n*', 'spend_inputs|n*', 'orders_per_year|n'],
      sig: [['region_rain|n', 'Climate zone', 'Weather records', 'Wet and dry regions farm differently.']],
      models: [['kmeans', 'Clear profiles.'],
               ['gmm', 'Mixed farms belong partly to two groups.'],
               ['agglo', 'A hierarchy of farm types.']],
      act: 'Give each segment its own agronomist advice, product bundles and visit frequency.' },

    /* ================================================================ T  Travel & hospitality */
    { id: 'room-demand', ind: 'travel', shape: 'demand', name: 'Hotel room demand', freq: 'D', h: 60, rows: 'm',
      q: 'How many rooms will be sold for each night over the next two months?',
      cols: ['stay_date|t', 'hotel_id|g', 'rooms_sold|y', 'is_holiday|b+'],
      sig: [['on_books_rooms|n+*', 'Rooms on the books (pickup)', 'Property management system', 'Bookings already made for that night. The pace of pickup is the best predictor revenue managers have.'],
            ['city_event|b+*', 'City events', 'Convention and event calendars', 'Trade fairs fill every hotel in town.'],
            ['flight_searches|n', 'Flight searches', 'Travel search data', 'Interest in the destination.'],
            ['competitor_rate|n+', 'Competitor rates', 'Rate shopping tools', 'Your price relative to the market.']],
      models: [['lgbm', 'Pickup curves across nights and hotels.'],
               ['tft', 'Quantiles for every night with bookings known ahead.'],
               ['ets', 'A baseline per hotel.']],
      act: 'Raise rates when forecast demand nears capacity, close discount channels, and set the overbooking level from cancellations (case T.2).',
      watch: 'Sold rooms are capped at capacity, so true demand on sold-out nights is hidden. Record turn-aways or denials.' },

    { id: 'cancellation', ind: 'travel', shape: 'risk', name: 'Booking cancellation', rows: 'l',
      q: 'Which bookings will be cancelled before arrival?',
      cols: ['booked_at|t', 'booking_id|i', 'lead_time_days|n*', 'channel|c*', 'deposit_type|c*', 'rate|n', 'nights|n', 'prior_cancellations|n', 'special_requests|n', 'canceled|Y'],
      sig: [['rate_drop_since_booking|n*', 'Price drops since booking', 'Rate shopping', 'Guests rebook cheaper elsewhere.'],
            ['flight_booked|b', 'Flight booked', 'Package bookings', 'Committed travellers.']],
      models: [['lgbm', 'Lead time, channel and deposit interact.'],
               ['catboost', 'Channels and countries.'],
               ['logreg', 'Readable.']],
      act: 'Overbook each night by the expected cancellations minus a safety margin for the cost of walking a guest.',
      tex: T`\text{overbook}_n = \Big\lfloor \sum_{i\in n} \hat p_i - z\sqrt{\textstyle\sum_i \hat p_i (1-\hat p_i)}\Big\rfloor` },

    { id: 'room-rate', ind: 'travel', shape: 'value', name: 'Achievable room rate', rows: 'm',
      q: 'What rate will this room type sell at for a given night and booking window?',
      cols: ['hotel_id|c', 'room_type|c*', 'stay_weekday|c', 'lead_time_days|n*', 'occupancy_on_books_pct|n*', 'event|b', 'rate|y'],
      sig: [['competitor_rate|n*', 'Competitor rates', 'Rate shopping', 'The market price for the same night.'],
            ['search_demand|n', 'Search demand', 'Booking engine / metasearch', 'Lookers for that night.']],
      models: [['lgbm', 'Non-linear in occupancy and lead time.'],
               ['qgbm', 'A floor and a ceiling for the rate.'],
               ['catboost', 'Room types and hotels.']],
      act: 'Set the price within the predicted range, higher as on-the-books occupancy climbs.',
      watch: 'This predicts achieved rates, not the effect of changing price: to learn elasticity, test prices.' },

    { id: 'restaurant-covers', ind: 'travel', shape: 'load', name: 'Restaurant covers per day', freq: 'D', h: 14, rows: 's',
      q: 'How many guests will each restaurant serve per day over the next two weeks?',
      cols: ['date|t', 'restaurant|g', 'covers|y', 'is_holiday|b+'],
      sig: [['reservations_on_books|n+*', 'Reservations on the books', 'Booking system', 'Walk-ins are a share of booked covers.'],
            ['rain_fcst_mm|n+*', 'Weather forecast', 'Weather API', 'Terraces and walk-ins follow the weather.'],
            ['local_event|b+', 'Local events', 'Event listings', 'Concerts nearby.']],
      models: [['lgbm', 'Bookings plus weather across all sites.'],
               ['prophet', 'Weekly and yearly seasonality.'],
               ['ets', 'Per-site baseline.']],
      act: 'Plan prep quantities and staff from the forecast; prep perishables to the median, staples to an upper quantile.' },

    { id: 'passenger-noshow', ind: 'travel', shape: 'propensity', name: 'Passenger no-show', rows: 'l',
      q: 'Which booked passengers won\'t turn up for the flight?',
      cols: ['booking_id|i', 'fare_class|c*', 'days_booked_ahead|n*', 'connecting|b*', 'group_size|n', 'refundable|b', 'checked_in|b*', 'no_show|Y'],
      sig: [['inbound_delay_min|n*', 'Connecting flight delay', 'Operations', 'Late inbound connections create misconnects.']],
      models: [['lgbm', 'Fare rules and connections interact.'],
               ['logreg', 'Readable.']],
      act: 'Overbook each flight by expected no-shows, capped by the cost of denied boarding.' },

    { id: 'review-topics', ind: 'travel', shape: 'triage', name: 'Guest review topics', rows: 'm',
      q: 'What is this review mainly about: cleanliness, staff, noise, food, value?',
      cols: ['review_id|i', 'text|x*', 'property|c', 'rating|n', 'topic|L'],
      sig: [['stay_length|n', 'Stay details', 'Booking', 'Long stays notice different things.']],
      models: [['logreg', 'TF-IDF baseline.'],
               ['svm', 'A strong linear text classifier.'],
               ['nb', 'Little labelled data.']],
      act: 'Send each topic to the manager who owns it, and track topic counts per property over time.' },

    { id: 'guest-segments', ind: 'travel', shape: 'segment', name: 'Guest segments', rows: 'm',
      q: 'Which types of guests do we have, by when and how they book and spend?',
      cols: ['guest_id|i', 'stays_12m|n*', 'avg_lead_days|n', 'avg_nights|n', 'weekday_share|n*', 'spend_per_night|n*', 'channel|c'],
      sig: [['party_size|n', 'Party size', 'Bookings', 'Families versus solo travellers.']],
      models: [['kmeans', 'Business, leisure, family: nameable profiles.'],
               ['gmm', 'Soft membership.'],
               ['hdbscan', 'Niche groups such as crews or long stays.']],
      act: 'Tailor offers and channels per segment.' },

    { id: 'conversion-watch', ind: 'travel', shape: 'watch', name: 'Booking engine conversion watch', freq: 'H', rows: 'm',
      q: 'Is the booking engine converting worse than usual right now?',
      cols: ['timestamp|t', 'channel|g', 'conversion_pct|y'],
      sig: [['release|b', 'Releases', 'Deployment log', 'Many drops follow a release.'],
            ['payment_errors|n', 'Payment errors', 'Payment gateway', 'A failing payment provider.']],
      models: [['stl', 'Per channel, daily and weekly cycles removed.'],
               ['iforest', 'Conversion with errors and releases.']],
      act: 'Alert when conversion sits below expectation for two hours; check payments and the last release first.' },

    { id: 'flight-delay', ind: 'travel', shape: 'duration', name: 'Flight arrival delay', rows: 'l',
      q: 'How late will this flight arrive?',
      cols: ['sched_dep|t', 'flight_id|i', 'carrier|c', 'origin|c*', 'dest|c', 'dep_hour|n', 'distance_km|n', 'inbound_delay_min|n*', 'arr_delay_min|y'],
      sig: [['dest_weather_fcst|n*', 'Airport weather', 'METAR / TAF forecasts', 'Fog, storms and wind at either end.'],
            ['atc_restriction|b*', 'Air traffic restrictions', 'Flow management notices', 'Slots and ground delay programmes.']],
      models: [['qgbm', 'Median and P90 delay.'],
               ['lgbm', 'Point estimate with delay propagation.'],
               ['catboost', 'Airports and carriers.']],
      act: 'Reassign crews, gates and connections when the P90 delay would break them.' },

    { id: 'add-on-upsell', ind: 'travel', shape: 'propensity', name: 'Upgrade and add-on take-up', rows: 'm',
      q: 'Which guests would buy an upgrade, breakfast or late checkout if offered?',
      cols: ['booking_id|i', 'room_type|c', 'rate|n', 'nights|n', 'lead_time_days|n*', 'purpose|c*', 'loyalty_tier|c', 'took_offer|Y'],
      sig: [['prior_upgrades|n*', 'Past purchases', 'Guest history', 'Past buyers buy again.']],
      models: [['lgbm', 'Rate, purpose and history.'],
               ['logreg', 'Readable.']],
      act: 'Show the offer with the highest probability times margin in the pre-arrival email.' }
  ];

  /* ------------------------------------------------------------------ derived */
  var ROLE = { t: ['datetime', 'time'], g: ['categorical', 'group'], y: ['numeric', 'target'], Y: ['boolean', 'target'], L: ['categorical', 'target'],
               n: ['numeric', 'feature'], c: ['categorical', 'feature'], b: ['boolean', 'feature'], x: ['text', 'feature'], d: ['datetime', 'feature'], i: ['id', 'ignore'] };
  RI.caseColumn = function (s) {
    var p = String(s).split('|'), code = p[1] || 'n', r = ROLE[code.replace(/[*+]/g, '')] || ROLE.n;
    return { name: p[0], type: r[0], role: r[1], key: code.indexOf('*') >= 0, known: code.indexOf('+') >= 0 };
  };
  RI.CASE = {};
  var perInd = {};
  RI.CASES.forEach(function (c, i) {
    var sh = RI.SHAPES[c.shape], ind = RI.INDUSTRY[c.ind];
    perInd[c.ind] = (perInd[c.ind] || 0) + 1;
    c.idx = i;
    c.no = ind.letter + '.' + perInd[c.ind];
    c.task = c.task || sh.task;
    c.feats = c.feats || sh.feats;
    c.val = c.val === undefined ? sh.val : c.val;
    c.metrics = c.metrics || sh.metrics;
    c.rows = c.rows || sh.rows;
    c.intervals = c.intervals === undefined ? !!sh.intervals : c.intervals;
    c.sig = c.sig || [];
    RI.CASE[c.id] = c;
  });
  /* The Lab spec for a case. off = {signal index: true} for the signals left out. */
  RI.caseSpec = function (c, off) {
    off = off || {};
    var cols = c.cols.concat(c.sig.filter(function (s, i) { return !off[i]; }).map(function (s) { return s[0]; })).map(RI.caseColumn);
    var pri = c.pri || [0.5, 0.25, 0.25];
    return RI.cleanSpec({ columns: cols, task: c.task, freq: c.freq || 'D', horizon: c.h || 14, rows: c.rows,
      weights: { acc: pri[0], interp: pri[1], speed: pri[2] }, intervals: c.intervals, missing: false, file: c.id.replace(/-/g, '_') + '.csv' });
  };
  /* Cases that list a model, best placed first: [{c, rank}] */
  RI.casesFor = function (slug) {
    var out = [];
    RI.CASES.forEach(function (c) { c.models.forEach(function (m, r) { if (m[0] === slug) out.push({ c: c, rank: r }); }); });
    return out.sort(function (a, b) { return a.rank - b.rank || a.c.idx - b.c.idx; });
  };
})();
/* ---- _engine */
(function () {
  'use strict';
  var RI = window.RI = window.RI || {};
  var esc = UI.esc;

  /* ------------------------------------------------------------------ icons this app adds */
  var IC = UI.ICONS;
  IC.flask = '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 14h9"/>';
  IC.book = '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/><path d="M8 7h8M8 10.5h6"/>';
  IC.notebook = '<rect x="5" y="3" width="15" height="18" rx="1.5"/><path d="M5 7H3M5 12H3M5 17H3M9 7.5h7M9 11h7M9 14.5h4"/>';
  IC.sigma = '<path d="M18 5H6l6 7-6 7h12"/>';
  IC.code = '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>';
  IC.download = '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 19h16"/>';
  IC.fork = '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="12" cy="19" r="2"/><path d="M6 7v2a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7M12 12v5"/>';
  IC.save = '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>';
  IC.share = '<circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="m8 11 8-4M8 13l8 4"/>';
  IC.target = '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>';
  IC.table = '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9h18M3 14h18M9 4v16"/>';
  IC.plane = '<path d="M4 20V4M4 20h16"/><circle cx="9" cy="14" r="1.4"/><circle cx="13" cy="9" r="1.4"/><circle cx="17" cy="12" r="1.4"/>';

  /* ------------------------------------------------------------------ math */
  RI.tex = function (tex, display) {
    if (!tex) return '';
    if (window.katex) {
      try { return window.katex.renderToString(tex, { displayMode: !!display, throwOnError: false, strict: 'ignore' }); } catch (e) { /* fall through */ }
    }
    return '<code>' + esc(tex) + '</code>';
  };
  /* Prose with inline $...$ math. */
  RI.mtext = function (s) {
    return String(s || '').split('$').map(function (part, i) { return i % 2 ? RI.tex(part, false) : esc(part); }).join('');
  };
  /* Pages that show maths redraw once KaTeX arrives (it loads with `defer`). */
  RI.whenTex = function (fn) {
    if (window.katex) return;
    var tries = 0, t = setInterval(function () {
      if (window.katex || ++tries > 40) { clearInterval(t); if (window.katex) fn(); }
    }, 150);
  };

  /* ------------------------------------------------------------------ parsing the pasted header */
  RI.TYPES = { numeric: 'numeric', categorical: 'categorical', datetime: 'datetime', boolean: 'boolean', text: 'text', id: 'id' };
  RI.TYPE_SYM = { numeric: 'ℝ', categorical: '𝒞', datetime: '𝒯', boolean: '𝔹', text: 'Σ*', id: '#' };
  RI.ROLES = [['feature', 'x', 'Feature'], ['target', 'y', 'Target'], ['time', 't', 'Time index'], ['group', 'g', 'Series / group id'], ['ignore', '∅', 'Ignore']];

  function splitLine(line, d) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === d && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(function (s) { return s.trim(); });
  }
  function delimiter(line) {
    var best = ',', n = 0;
    ['\t', ',', ';', '|'].forEach(function (d) { var k = splitLine(line, d).length; if (k > n) { n = k; best = d; } });
    if (n <= 1 && /\s{2,}|\s/.test(line.trim())) return 'ws';
    return best;
  }
  var RX = {
    time: /(^|_)(date|time|timestamp|ts|datetime|day|week|month|period|year_month|ds|dt)($|_)|_at$|_on$/i,
    id: /(^|_)(id|uuid|guid|key|code|sku|ean|isbn)$|^id_|_id$|^index$/i,
    bool: /^(is|has|was|can|did|should|flag)_|_(flag|yn)$|^(churn(ed)?|default(ed)?|fraud|converted|clicked|bought|active|holiday|promo|weekend|label)$/i,
    text: /(description|comment|review|text|body|notes?|summary|title|message|content|tweet|bio)$/i,
    cat: /(type|category|class|segment|region|country|city|state|province|store|shop|brand|channel|gender|plan|tier|color|colour|status|department|group|kind|zone|source|product|model|sector|industry|currency|weekday|band|grade|level)($|_)/i,
    target: /^(y|target|label|outcome|response|sales|demand|revenue|price|amount|units|quantity|qty|load|churn(ed)?|default(ed)?|converted|fraud|rent|score|value|count|sessions|visits|clicks|orders)($|_)|(_sold|_count|_total|_target|_mw|_eur|_usd)$/i,
    group: /(^|_)(store|shop|sku|item|product|series|site|station|sensor|meter|customer|account|region|country|city|location|warehouse|branch)(_id)?$/i
  };
  function guessFromName(name) {
    if (RX.time.test(name)) return 'datetime';
    if (RX.id.test(name)) return 'id';
    if (RX.bool.test(name)) return 'boolean';
    if (RX.text.test(name)) return 'text';
    if (RX.cat.test(name)) return 'categorical';
    return 'numeric';
  }
  function guessFromValues(name, vals) {
    vals = vals.filter(function (v) { return v !== '' && !/^(na|nan|null|none|-)$/i.test(v); });
    if (!vals.length) return guessFromName(name);
    var all = function (rx) { return vals.every(function (v) { return rx.test(v); }); };
    if (all(/^(true|false|yes|no|y|n|t|f)$/i) || (all(/^[01]$/) && !RX.id.test(name))) return 'boolean';
    if (all(/^\d{4}-\d{1,2}(-\d{1,2})?([ T]\d{1,2}:\d{2}(:\d{2})?)?/) || all(/^\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}/)) return 'datetime';
    if (all(/^[-+]?(\d+[.,]?\d*|\.\d+)(e[-+]?\d+)?%?$/i)) return RX.id.test(name) ? 'id' : (RX.time.test(name) && all(/^(19|20)\d{2}$/) ? 'datetime' : 'numeric');
    if (RX.id.test(name)) return 'id';
    var avg = vals.reduce(function (a, v) { return a + v.length; }, 0) / vals.length;
    if (avg > 28 || vals.some(function (v) { return v.split(/\s+/).length > 4; })) return 'text';
    return 'categorical';
  }
  /* text -> {columns, delim, rows} */
  RI.parse = function (text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
    if (!lines.length) return { columns: [], delim: ',', rows: 0 };
    var d = delimiter(lines[0]);
    var cut = function (l) { return d === 'ws' ? l.trim().split(/\s+/) : splitLine(l, d); };
    var head = cut(lines[0]).map(function (h, i) { return h.replace(/^﻿/, '') || 'column_' + (i + 1); });
    var rows = lines.slice(1, 200).map(cut);
    var seen = {}, cols = head.map(function (name, i) {
      var n = name.slice(0, 120), k = n, j = 2;
      while (seen[k]) k = n + '_' + (j++);
      seen[k] = true;
      var vals = rows.map(function (r) { return r[i] == null ? '' : r[i]; });
      return { name: k, type: rows.length ? guessFromValues(k, vals) : guessFromName(k), role: 'feature', key: false, known: false,
               missing: rows.length ? vals.some(function (v) { return v === '' || /^(na|nan|null|none)$/i.test(v); }) : false };
    });
    RI.guessRoles(cols);
    return { columns: cols, delim: d === '\t' ? 'tab' : d === 'ws' ? 'spaces' : d, rows: rows.length };
  };
  RI.guessRoles = function (cols) {
    cols.forEach(function (c) { if (c.type === 'id') c.role = 'ignore'; });
    var time = cols.filter(function (c) { return c.type === 'datetime'; })[0];
    if (time && RX.time.test(time.name)) time.role = 'time';
    var tgt = cols.filter(function (c) { return c.role === 'feature' && RX.target.test(c.name); }).pop();
    var last = cols[cols.length - 1];  // species, quality_band, risk_class at the end of the table: classes to predict
    if (!tgt && last && last.role === 'feature' && /(^|_)(species|class|label|band|grade|quality|outcome|result|category|status|diagnosis|segment)$/i.test(last.name)) tgt = last;
    if (!tgt) tgt = cols.filter(function (c) { return c.role === 'feature' && (c.type === 'numeric' || c.type === 'boolean'); }).pop();
    if (tgt) tgt.role = 'target';
    // A series id only makes sense when forecasting a number over time; take at most one, preferring "*_id" names.
    var forecasting = time && time.role === 'time' && tgt && tgt.type === 'numeric';
    if (forecasting) {
      var cand = cols.filter(function (c) { return (c.role === 'feature' || c.role === 'ignore') && (c.type === 'categorical' || c.type === 'id') && RX.group.test(c.name); });
      var g = cand.filter(function (c) { return /_id$|^id_/i.test(c.name); })[0] || cand[0];
      if (g) { g.role = 'group'; if (g.type === 'id') g.type = 'categorical'; }
    }
    if (time) cols.forEach(function (c) {
      if (c.role === 'feature' && /(holiday|promo|price|weekday|weekend|workday|temp|weather|forecast|planned|discount|campaign|event)/i.test(c.name)) c.known = true;
    });
    return cols;
  };
  RI.inferTask = function (cols) {
    var t = cols.filter(function (c) { return c.role === 'target'; })[0];
    var time = cols.some(function (c) { return c.role === 'time'; });
    if (!t) return 'regression';
    if (t.type === 'boolean') return 'binary';
    if (t.type === 'categorical' || t.type === 'text' || t.type === 'id') return 'multiclass';
    return time ? 'forecast' : 'regression';
  };

  /* ------------------------------------------------------------------ the spec */
  /* How to read the file when it isn't a plain comma CSV: {sep, dec, enc, dayfirst, na: [...], money: [columns]} or null. */
  RI.cleanRead = function (r) {
    if (!r || typeof r !== 'object') return null;
    var o = {}, list = function (a, n) { return (Array.isArray(a) ? a : []).filter(function (x) { return typeof x === 'string' && x; }).slice(0, n).map(function (x) { return x.slice(0, 120); }); };
    if ([';', '\t', '|', 'ws'].indexOf(r.sep) >= 0) o.sep = r.sep;
    if (r.dec === ',') o.dec = ',';
    if (['cp1252', 'utf-16'].indexOf(r.enc) >= 0) o.enc = r.enc;
    if (r.dayfirst) o.dayfirst = true;
    if (r.dedupe) o.dedupe = true;
    var na = list(r.na, 8), money = list(r.money, 60);
    if (na.length) o.na = na;
    if (money.length) o.money = money;
    return Object.keys(o).length ? o : null;
  };
  /* What a wrong answer costs: {fp, fn} for yes/no, {miss, times} for numbers, {count} for several classes; null = not asked. */
  RI.cleanJudge = function (j) {
    if (!j || typeof j !== 'object') return null;
    var o = {}, num = function (v, lo, hi) { v = Number(v); return v > 0 && isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v)) * 1000) / 1000 : null; };
    var fp = num(j.fp, 0.001, 1e9), fn = num(j.fn, 0.001, 1e9), times = num(j.times, 1, 1000);
    if (fp && fn) { o.fp = fp; o.fn = fn; }
    if (['even', 'big', 'under', 'over'].indexOf(j.miss) >= 0) { o.miss = j.miss; if (times && (j.miss === 'under' || j.miss === 'over')) o.times = times; }
    if (j.count === 'rows' || j.count === 'classes') o.count = j.count;
    return Object.keys(o).length ? o : null;
  };
  RI.cleanFair = function (f, cols) {   // up to 3 columns whose groups are compared; never the target, a text or a date
    return (Array.isArray(f) ? f : []).filter(function (n, i, a) { return a.indexOf(n) === i && cols.some(function (c) { return c.name === n && c.role !== 'target' && c.type !== 'text' && c.type !== 'datetime'; }); }).slice(0, 3);
  };
  var TYPES = ['numeric', 'categorical', 'datetime', 'boolean', 'text', 'id'], ROLES = ['feature', 'target', 'time', 'group', 'ignore'];
  RI.cleanSpec = function (s) {
    s = s || {};
    var seen = {}, cols = (s.columns || []).filter(function (c) { return c && c.name && !seen[c.name] && (seen[c.name] = true); }).slice(0, 400).map(function (c) {
      return { name: String(c.name).slice(0, 120), type: TYPES.indexOf(c.type) >= 0 ? c.type : 'numeric', role: ROLES.indexOf(c.role) >= 0 ? c.role : 'feature', key: !!c.key, known: !!c.known };
    });
    var w = s.weights || {};
    var num = function (v, lo, hi, d) { v = parseFloat(v); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); };
    return { columns: cols, task: RI.TASKS[s.task] ? s.task : 'regression', freq: RI.FREQ[s.freq] ? s.freq : 'D', horizon: Math.round(num(s.horizon, 1, 1000, 14)),
      rows: RI.ROWS[s.rows] ? s.rows : 'm', weights: { acc: num(w.acc, 0, 1, 1 / 3), interp: num(w.interp, 0, 1, 1 / 3), speed: num(w.speed, 0, 1, 1 / 3) },
      intervals: !!s.intervals, missing: !!s.missing, tune: !!s.tune, file: String(s.file || 'data.csv').slice(0, 120), read: RI.cleanRead(s.read), judge: RI.cleanJudge(s.judge), fair: RI.cleanFair(s.fair, cols) };
  };
  RI.FREQ = {
    H: { name: 'Hourly', season: 24, lags: [1, 2, 3, 24, 48, 168], wins: [24, 168], alias: 'h', look: 168, unit: 'hours' },
    D: { name: 'Daily', season: 7, lags: [1, 2, 3, 7, 14, 28], wins: [7, 28], alias: 'D', look: 56, unit: 'days' },
    W: { name: 'Weekly', season: 52, lags: [1, 2, 4, 13, 52], wins: [4, 13], alias: 'W', look: 52, unit: 'weeks' },
    M: { name: 'Monthly', season: 12, lags: [1, 2, 3, 6, 12], wins: [3, 12], alias: 'MS', look: 24, unit: 'months' },
    Q: { name: 'Quarterly', season: 4, lags: [1, 2, 4, 8], wins: [4], alias: 'QS', look: 12, unit: 'quarters' },
    Y: { name: 'Yearly', season: 1, lags: [1, 2, 3], wins: [3], alias: 'YS', look: 8, unit: 'years' }
  };
  RI.derive = function (spec) {
    var cols = spec.columns || [], by = function (f) { return cols.filter(f); }, names = function (a) { return a.map(function (c) { return c.name; }); };
    var feats = by(function (c) { return c.role === 'feature' && c.type !== 'id'; });
    var of = function (t) { return feats.filter(function (c) { return c.type === t; }); };
    var d = {
      target: (by(function (c) { return c.role === 'target'; })[0] || {}).name || null,
      targetType: (by(function (c) { return c.role === 'target'; })[0] || {}).type || null,
      time: (by(function (c) { return c.role === 'time'; })[0] || {}).name || null,
      groups: names(by(function (c) { return c.role === 'group'; })),
      num: names(of('numeric')), bool: names(of('boolean')), cat: names(of('categorical')), txt: names(of('text')), dates: names(of('datetime')),
      key: names(feats.filter(function (c) { return c.key; })),
      ids: names(by(function (c) { return c.type === 'id' && c.role === 'feature'; }))
    };
    var numlike = feats.filter(function (c) { return c.type === 'numeric' || c.type === 'boolean'; });
    d.known = names(numlike.filter(function (c) { return c.known; }));
    d.past = names(numlike.filter(function (c) { return !c.known; }));
    d.keyNum = d.key.filter(function (n) { return d.num.indexOf(n) >= 0; });
    d.keyCat = d.key.filter(function (n) { return d.cat.indexOf(n) >= 0; });
    d.nFeat = feats.length;
    return d;
  };
  /* What's missing before code can be written (null if nothing). */
  RI.problem = function (spec) {
    var d = RI.derive(spec);
    if (!spec.columns || !spec.columns.length) return 'Paste a header row to begin.';
    var unsup = spec.task === 'anomaly' || spec.task === 'cluster';
    if (!d.target && !unsup) return 'Mark one column as the target y (what you want to predict).';
    if (spec.columns.filter(function (c) { return c.role === 'target'; }).length > 1) return 'Only one target, please: y is a single column.';
    if (spec.task === 'forecast' && !d.time) return 'Forecasting needs a time index t: mark your date column as Time.';
    if (spec.task === 'forecast' && d.targetType !== 'numeric' && d.targetType !== 'boolean') return 'Forecasting needs a numeric target.';
    if (spec.task === 'regression' && d.targetType !== 'numeric') return 'Regression needs a numeric target. Switch the task to classification?';
    if (spec.task === 'cluster' && !d.nFeat) return 'Clustering needs at least one feature x to group rows by.';
    if (spec.task === 'anomaly' && !d.nFeat && !(d.time && d.targetType === 'numeric')) return 'Add features x to check, or a time column t and the metric y you watch.';
    if (!unsup && spec.task !== 'forecast' && !d.nFeat && !d.time) return 'Add at least one feature x to learn from.';
    return null;
  };

  /* ------------------------------------------------------------------ the leak check (the Lab's §2 box)
     Columns that may give the answer away, and splits that would test the model on rows it has already seen.
     Names only (nothing runs, no values): the person fixes or dismisses each line.
     RI.leaks(spec) -> [{col, level: 'high'|'check'|'info', kind, why (HTML), fix, fixes: [...], ok}]
       kind  'target' (recorded after the outcome / derived from y), 'group' (an entity id with several rows),
             'time' (dates but a random split), 'known' (ticked known-ahead but isn't), 'note' (info lines)
       fixes 'ignore' | 'group' | 'time' | 'unknown' (untick known-ahead); ok = the dismiss button's label */
  var LEAK = {
    outcome: /^(after|post|final|actual|outcome|outcomes|result|results|resolved|resolution|closed|closing|cancel(l?ed|l?ations?|s)?|refund(ed|s)?|chargebacks?|discharged?|settled|settlement|reason|reasons|returned)$/,
    before: /^(prior|past|previous|prev|last|lag|lagged|hist|history|historic|historical|before|pre|upstream|inbound|planned|plan|quoted|quote|expected|forecast|fcst|budget|baseline|competitor|market|peer|neighbour|neighbor|benchmark)$/,
    transform: /^(log|ln|log1p|sqrt|sq|scaled|norm|normalised|normalized|std|z|zscore|rank|binned|bin|bucket|capped|clipped|rounded)$/,
    generic: /^(is|has|was|will|did|does|next|first|last|total|num|no|avg|mean|count|days?|hours?|new|net|number|the|target|label)$/,
    entity: /(^|_)(customer|patient|user|member|client|student|account|machine|device|unit|vehicle|household|subject|subscriber|policy|employee|driver|guest|field|farm|cow)_?(id|no|number|key|code)$/
  };
  function leakTokens(name) { return String(name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); }
  function leakRoot(w) { w = w.replace(/(ings?|ed|es|s)$/, ''); return w.replace(/([b-df-hj-np-tv-z])\1$/, '$1'); }
  function leakHead(tokens, skip) {
    for (var i = 0; i < tokens.length; i++) if (!/^\d/.test(tokens[i]) && tokens[i].length >= 3 && !skip.test(tokens[i])) return leakRoot(tokens[i]);
    return '';
  }
  /* Does the feature start like the target (churned -> churn_reason, price -> price_per_sqm, log_price)? */
  function leakStem(feature, target) {
    var t = leakHead(leakTokens(target), LEAK.generic), ft = leakTokens(feature);
    if (!t || !ft.length || LEAK.before.test(ft[0])) return false;
    var i = 0;
    while (i < ft.length - 1 && LEAK.transform.test(ft[i])) i++;
    var f = leakRoot(ft[i]), short = Math.min(f.length, t.length);
    if (short < 3) return false;
    return f === t || (short >= 4 && (f.indexOf(t) === 0 || t.indexOf(f) === 0));
  }
  RI.leaks = function (spec) {
    var d = RI.derive(spec), out = [], task = spec.task, cols = spec.columns || [];
    if (task === 'anomaly' || task === 'cluster' || !d.target) return out;
    var fc = task === 'forecast';
    var see = function (c) { return '<code>' + esc(c) + '</code>'; };
    cols.forEach(function (c) {
      var tok = leakTokens(c.name), lower = c.name.toLowerCase();
      if (c.role === 'feature' && c.type !== 'id') {
        var before = tok.some(function (w) { return LEAK.before.test(w); });
        var word = tok.filter(function (w) { return LEAK.outcome.test(w); })[0];
        var stem = leakStem(c.name, d.target);
        if (fc) {
          if (!c.known) return;  // past-only drivers enter as lags >= h: the info line below says so
          var actual = tok[0] === 'actual' || tok[0] === 'realised' || tok[0] === 'realized';
          if (stem || actual || (word && !before)) {
            out.push({ col: c.name, level: stem || actual ? 'high' : 'check', kind: 'known', fix: 'unknown', fixes: ['unknown', 'ignore'], ok: 'It\'s known before',
              why: stem ? 'Ticked known ahead, but it comes from ' + see(d.target) + ' itself: the forecast would read the answer for the very day it predicts.'
                : actual ? 'Ticked known ahead, but an actual value only exists afterwards. Use the forecast you will have instead (a <code>_fcst</code> column), or untick it so it enters as a lag.'
                : '"' + esc(word) + '" sounds like something recorded afterwards. If you can\'t know it for the forecast days, untick it: it then enters as a lag of at least h.' });
          }
          return;
        }
        if (stem && word) {
          out.push({ col: c.name, level: 'high', kind: 'target', fix: 'ignore', fixes: ['ignore'], ok: 'It\'s known before',
            why: 'Shares its stem with ' + see(d.target) + ' and says "' + esc(word) + '": it is filled in after the outcome, so the model reads the answer. A near-perfect score usually means a column like this.' });
        } else if (stem) {
          out.push({ col: c.name, level: 'check', kind: 'target', fix: 'ignore', fixes: ['ignore'], ok: 'It\'s known before',
            why: 'Starts like ' + see(d.target) + '. If it is computed from the target (a log, a ratio, a band, a total that includes it), it gives the answer away.' });
        } else if (word && !before) {
          out.push({ col: c.name, level: 'check', kind: 'target', fix: 'ignore', fixes: ['ignore'], ok: 'It\'s known before',
            why: '"' + esc(word) + '" sounds like something recorded at or after the outcome. Keep it only if you have it at the moment you predict.' });
        }
        if (c.type === 'datetime' && !d.time) {
          out.push({ col: c.name, level: 'check', kind: 'time', fix: 'time', fixes: ['time'], ok: 'Not time-ordered',
            why: 'Your rows span dates, but the split is random: the model trains on later rows and is tested on earlier ones. Make it <b>t</b> to test on the most recent rows, as after you deploy.' });
        }
      } else if ((c.role === 'ignore' || c.type === 'id') && c.role !== 'group' && c.role !== 'target' && c.role !== 'time' &&
                 !d.time && !d.groups.length && LEAK.entity.test(lower)) {
        var who = (/(^|_)([a-z]+)_?(id|no|number|key|code)$/.exec(lower) || [])[2] || 'entity';
        out.push({ col: c.name, level: 'check', kind: 'group', fix: 'group', fixes: ['group'], ok: 'One row each',
          why: 'Several rows per ' + esc(who) + '? A random split puts some of them in training and some in testing: the model recognises the ' + esc(who) +
            ' and the score looks better than it will be. Make it <b>g</b> and each ' + esc(who) + '\'s rows stay on one side.' });
      }
    });
    var order = { high: 0, check: 1, info: 2 };
    out.sort(function (a, b) { return order[a.level] - order[b.level]; });
    if (fc && d.past.length) {
      out.push({ col: null, level: 'info', kind: 'note', fix: null, fixes: [], ok: '',
        why: 'Past-only drivers (no tick: ' + d.past.slice(0, 4).map(see).join(', ') + (d.past.length > 4 ? ', …' : '') + ') enter as lags of at least h = ' + spec.horizon + ', so the model only sees what it would know.' });
    }
    if (!fc && d.groups.length) {
      out.push({ col: null, level: 'info', kind: 'note', fix: null, fixes: [], ok: '',
        why: d.time ? 'Rows are split by ' + see(d.time) + ' (time comes first); ' + d.groups.map(see).join(', ') + ' is never a feature.'
          : 'Rows of one ' + d.groups.map(see).join(' + ') + ' stay on one side of the holdout and of every CV fold.' });
    } else if (!fc && d.time) {
      out.push({ col: null, level: 'info', kind: 'note', fix: null, fixes: [], ok: '',
        why: 'Rows are split by ' + see(d.time) + ': the model is tested on the most recent ones.' });
    }
    return out;
  };

  /* ------------------------------------------------------------------ the recommender
     S(m) = 20 (w_a p_m + w_i q_m + w_s r_m) / (w_a + w_i + w_s) + sum of adjustments, clipped to [0, 100] */
  RI.recommend = function (spec) {
    var d = RI.derive(spec), w = spec.weights || { acc: 1, interp: 1, speed: 1 };
    var tot = (w.acc + w.interp + w.speed) || 1, wa = w.acc / tot, wi = w.interp / tot, ws = w.speed / tot;
    var ri = RI.ROW_ORDER.indexOf(spec.rows), f = RI.FREQ[spec.freq] || RI.FREQ.D, fc = spec.task === 'forecast';
    var out = [];
    RI.MODELS.forEach(function (m) {
      if (m.tasks.indexOf(spec.task) < 0) return;
      if (m.slug === 'var' && (d.num.length + d.bool.length) < 1) return;
      if (m.slug === 'stl' && !(d.time && d.targetType === 'numeric')) return;
      if (m.tmpl === 'anom' && !d.nFeat && d.targetType !== 'numeric') return;
      var adj = [];
      var add = function (v, text) { if (v) adj.push({ v: v, text: text }); };
      if (ri < RI.ROW_ORDER.indexOf(m.minRows)) add(-14, 'Wants more data than ' + RI.ROWS[spec.rows]);
      if (ri > RI.ROW_ORDER.indexOf(m.maxRows)) add(-22, 'Scales poorly to ' + RI.ROWS[spec.rows]);
      if (spec.intervals) add(m.ivals ? 8 : -3, m.ivals ? 'Prediction intervals built in' : 'Intervals added by split conformal');
      if (spec.missing && m.miss) add(4, 'Handles missing values natively');
      if (d.cat.length && m.cat && m.tmpl === 'tab') add(2 + Math.min(d.cat.length, 3), 'Native categorical handling (' + d.cat.length + ')');
      if (d.txt.length && m.tmpl !== 'tab') add(-3, 'Ignores your text columns');
      if (d.key.length && m.interp >= 4.3) add(2, 'You can read how your ★ drivers act');
      if (spec.tune) {
        if (!RI.tunable(spec, m)) add(0.001, 'Nothing to tune: ' + (m.tmpl === 'fm' ? 'zero-shot' : spec.task === 'anomaly' && m.tmpl === 'anom' ? 'tuning needs a true/false label y' : 'it fits its own parameters'));
        else if (m.family === 'boosting' || m.family === 'neural') add(3, 'Many knobs: tuning pays off most here');
        if (m.speed <= 2 && RI.tunable(spec, m)) add(-2, 'Every trial retrains a slow model');
      }
      if (fc) {
        var drivers = d.known.length + d.past.length + d.cat.length;
        if (d.groups.length) add(m.global ? 6 : -4, m.global ? 'One global model learns across all series' : 'Fits a separate model per series');
        if (!drivers) add(m.tmpl === 'stat' || m.tmpl === 'prophet' ? 8 : -3, m.tmpl === 'stat' || m.tmpl === 'prophet' ? 'Pure univariate series: classical methods shine' : 'Only the target\'s own lags to learn from');
        if (d.known.length) add(['naive', 'ets', 'theta', 'var'].indexOf(m.slug) >= 0 ? -6 : 3, ['naive', 'ets', 'theta', 'var'].indexOf(m.slug) >= 0 ? 'Ignores your known-ahead drivers' : 'Uses your known-ahead drivers');
        if (d.past.length && (m.tmpl === 'tab' || m.tmpl === 'torch')) add(2, 'Uses lags of your past-only drivers');
        if (spec.freq === 'H' && m.slug === 'arima') add(-8, 'Seasonal ARIMA is slow with 24-step seasons');
        if (spec.horizon > 3 * Math.max(f.season, 4) && m.tmpl === 'tab') add(-3, 'Long horizon: recursive errors compound');
        if (m.slug === 'naive') add(0.001, 'The benchmark every model has to beat');
      } else if (spec.task === 'anomaly') {
        if (m.slug === 'stl') add(8, 'Your metric over time: remove the season, flag surprises');
        if (d.time && m.tmpl === 'anom') add(-2, 'Treats rows as independent (time only as calendar parts)');
        if (d.cat.length > 2 && m.slug === 'robustcov') add(-5, 'One-hot categories break the ellipse');
        if (d.num.length + d.bool.length > 30 && (m.slug === 'lof' || m.slug === 'ocsvm')) add(-5, 'Distances blur in high dimensions');
        if (m.slug === 'iforest') add(2, 'The usual first detector');
      } else if (spec.task === 'cluster') {
        if (['l', 'xl'].indexOf(spec.rows) >= 0 && m.slug === 'kmeans') add(4, 'Scales to millions of rows');
        if (m.slug === 'hdbscan') add(2, 'Finds the number of clusters itself, and flags noise');
        if (d.cat.length > d.num.length && m.slug !== 'kmeans') add(-2, 'Mostly categorical: distances get coarse');
      } else {
        if (spec.rows === 'xs' && m.family === 'boosting' && m.slug !== 'catboost') add(-4, 'Can overfit very small data');
        if (d.num.length + d.bool.length > 30 && m.slug === 'knn') add(-6, 'Curse of dimensionality');
        if (spec.task === 'multiclass' && m.slug === 'gp') add(-6, 'Slow and clumsy for many classes');
        if (d.groups.length && !d.time && m.tmpl === 'tab') add(0.001, 'Rows of one group stay together in testing');
      }
      var parts = { acc: 20 * wa * m.power, interp: 20 * wi * m.interp, speed: 20 * ws * m.speed };
      var base = parts.acc + parts.interp + parts.speed;
      var score = Math.max(0, Math.min(100, base + adj.reduce(function (a, x) { return a + x.v; }, 0)));
      var badges = [];
      if (m.family === 'baseline' || m.slug === 'linreg' || m.slug === 'logreg') badges.push(['Baseline', '']);
      if (['lgbm', 'catboost', 'hgb'].indexOf(m.slug) >= 0) badges.push(['Strong default', 'brand']);
      if (m.interp >= 4.3) badges.push(['Interpretable', 'good']);
      if (m.ivals) badges.push(['Uncertainty', 'warn']);
      if (m.tmpl === 'fm') badges.push(['Zero-shot', 'brand']);
      out.push({ model: m, score: score, base: base, parts: parts, adj: adj.filter(function (a) { return Math.abs(a.v) >= 0.5 || a.v === 0.001; }), badges: badges });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  };

  /* ------------------------------------------------------------------ code generation */
  var py = function (s) { return JSON.stringify(String(s)); };
  function pyList(arr, indentLen) {
    if (!arr.length) return '[]';
    var items = arr.map(py), one = '[' + items.join(', ') + ']';
    if (one.length + (indentLen || 0) <= 96) return one;
    var lines = [], cur = '';
    items.forEach(function (it) {
      if (cur && (cur + ', ' + it).length > 84) { lines.push(cur + ','); cur = it; } else cur = cur ? cur + ', ' + it : it;
    });
    lines.push(cur);
    return '[\n    ' + lines.join('\n    ') + ',\n]';
  }
  function today() { var d = new Date(); return d.toISOString().slice(0, 10); }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  /* How the file is read (spec.read, filled in by the X-ray or by a pasted ; or | table). Plain comma files keep the
     plain pd.read_csv(path). RI.generate sets READ before any template runs. */
  var READ = { lines: '    df = pd.read_csv(path)', dates: '', args: '' };
  function readOpts(spec) {
    var r = spec.read || {}, a = [], L = [], names = {};
    spec.columns.forEach(function (c) { names[c.name] = true; });
    if (r.sep) a.push('sep=' + (r.sep === 'ws' ? 'r"\\s+"' : py(r.sep)));
    if (r.dec) a.push('decimal=","');
    if (r.enc) a.push('encoding=' + py(r.enc));
    if (r.na && r.na.length) a.push('na_values=' + pyList(r.na, 40));
    L.push('    df = pd.read_csv(path' + (a.length ? ', ' + a.join(', ') : '') + ')');
    if (r.dedupe) L.push('    if path == DATA:', '        df = df.drop_duplicates()  # exact copies could sit in training and in testing');
    var money = (r.money || []).filter(function (n) { return names[n]; });
    if (money.length) {
      L.push('    for c in ' + pyList(money, 13) + ':  # numbers written with currency signs, % or thousands separators',
        '        if c in df:', '            text = df[c].astype(str)' + (r.dec ? '.str.replace(".", "", regex=False).str.replace(",", ".", regex=False)' : ''),
        '            df[c] = pd.to_numeric(text.str.replace(r"[^0-9.eE+-]", "", regex=True), errors="coerce")');
    }
    return { lines: L.join('\n'), dates: r.dayfirst ? ', dayfirst=True' : '', args: a.join(', ') };
  }
  /* predict.py: a plain message when the new file lacks a column, instead of a KeyError deep inside pandas. */
  function needColumns(time) {
    return ['def check_columns(path):', '    """Stop with a clear message if the file lacks a column the model was trained on."""',
      '    have = pd.read_csv(path' + (READ.args ? ', ' + READ.args : '') + ', nrows=0).columns',
      '    gone = [c for c in NEEDED if c not in have]', '    if gone:',
      '        sys.exit(f"{path} is missing {len(gone)} column(s) the model needs: {gone}")', '', ''];
  }

  /* Estimators for the 'tab' template: [regressor, classifier] constructor code, imports, flags. */
  var EST = {
    linreg: { imp: 'from sklearn.linear_model import LinearRegression', reg: 'LinearRegression()' },
    ridge: { imp: 'from sklearn.linear_model import Ridge', reg: 'Ridge(alpha=1.0)  # tune alpha on a log grid: 1e-3 ... 1e3' },
    lasso: { imp: 'from sklearn.linear_model import Lasso', reg: 'Lasso(alpha=0.01, max_iter=10000)' },
    enet: { imp: 'from sklearn.linear_model import ElasticNet', reg: 'ElasticNet(alpha=0.01, l1_ratio=0.5, max_iter=10000)' },
    logreg: { imp: 'from sklearn.linear_model import LogisticRegression', clf: 'LogisticRegression(C=1.0, max_iter=3000, class_weight="balanced")' },
    glm: { imp: 'from sklearn.linear_model import PoissonRegressor', reg: 'PoissonRegressor(alpha=1e-3, max_iter=2000)  # or TweedieRegressor(power=1.5, link="log")' },
    bayesridge: { imp: 'from sklearn.linear_model import BayesianRidge', reg: 'BayesianRidge()', dense: true, std: true },
    knn: { imp: 'from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor', reg: 'KNeighborsRegressor(n_neighbors=15, weights="distance")', clf: 'KNeighborsClassifier(n_neighbors=15, weights="distance")' },
    svm: { imp: 'from sklearn.svm import SVC, SVR', reg: 'SVR(C=10.0, epsilon=0.1, gamma="scale")', clf: 'SVC(C=10.0, gamma="scale", probability=True, class_weight="balanced", random_state=SEED)' },
    gp: { imp: 'from sklearn.gaussian_process import GaussianProcessClassifier, GaussianProcessRegressor\nfrom sklearn.gaussian_process.kernels import RBF, ConstantKernel, WhiteKernel',
      reg: 'GaussianProcessRegressor(\n        kernel=ConstantKernel(1.0) * RBF(length_scale=1.0) + WhiteKernel(noise_level=0.1),\n        normalize_y=True, n_restarts_optimizer=3, random_state=SEED)',
      clf: 'GaussianProcessClassifier(kernel=1.0 * RBF(1.0), random_state=SEED)', dense: true, std: true },
    nb: { imp: 'from sklearn.naive_bayes import GaussianNB', clf: 'GaussianNB()', dense: true },
    tree: { imp: 'from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor', reg: 'DecisionTreeRegressor(max_depth=8, min_samples_leaf=20, random_state=SEED)', clf: 'DecisionTreeClassifier(max_depth=8, min_samples_leaf=20, class_weight="balanced", random_state=SEED)', tree: true },
    rf: { imp: 'from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor', reg: 'RandomForestRegressor(n_estimators=500, min_samples_leaf=2, max_features=0.5, n_jobs=-1, random_state=SEED)', clf: 'RandomForestClassifier(n_estimators=500, min_samples_leaf=2, class_weight="balanced_subsample", n_jobs=-1, random_state=SEED)', tree: true },
    extra: { imp: 'from sklearn.ensemble import ExtraTreesClassifier, ExtraTreesRegressor', reg: 'ExtraTreesRegressor(n_estimators=500, min_samples_leaf=2, max_features=0.7, n_jobs=-1, random_state=SEED)', clf: 'ExtraTreesClassifier(n_estimators=500, min_samples_leaf=2, class_weight="balanced_subsample", n_jobs=-1, random_state=SEED)', tree: true },
    hgb: { imp: 'from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor', reg: 'HistGradientBoostingRegressor(\n        learning_rate=0.05, max_iter=1000, max_leaf_nodes=31, l2_regularization=1.0,\n        early_stopping=True, categorical_features=CAT_INDEX, random_state=SEED)', clf: 'HistGradientBoostingClassifier(\n        learning_rate=0.05, max_iter=1000, max_leaf_nodes=31, l2_regularization=1.0,\n        early_stopping=True, categorical_features=CAT_INDEX, class_weight="balanced", random_state=SEED)', tree: true, nan: true, dense: true },
    xgb: { imp: 'from xgboost import XGBClassifier, XGBRegressor', reg: 'XGBRegressor(\n        n_estimators=1000, learning_rate=0.03, max_depth=6, subsample=0.8, colsample_bytree=0.8,\n        reg_lambda=1.0, tree_method="hist", n_jobs=-1, random_state=SEED)', clf: 'XGBClassifier(\n        n_estimators=1000, learning_rate=0.03, max_depth=6, subsample=0.8, colsample_bytree=0.8,\n        reg_lambda=1.0, tree_method="hist", n_jobs=-1, random_state=SEED)', tree: true, nan: true },
    lgbm: { imp: 'from lightgbm import LGBMClassifier, LGBMRegressor', reg: 'LGBMRegressor(\n        n_estimators=1500, learning_rate=0.03, num_leaves=63, min_child_samples=20,\n        subsample=0.8, subsample_freq=1, colsample_bytree=0.8, random_state=SEED, verbose=-1)', clf: 'LGBMClassifier(\n        n_estimators=1500, learning_rate=0.03, num_leaves=63, min_child_samples=20,\n        subsample=0.8, subsample_freq=1, colsample_bytree=0.8, class_weight="balanced",\n        random_state=SEED, verbose=-1)', tree: true, nan: true },
    qgbm: { imp: 'from lightgbm import LGBMRegressor', reg: 'LGBMRegressor(\n        objective="quantile", alpha=alpha, n_estimators=1500, learning_rate=0.03, num_leaves=63,\n        min_child_samples=20, subsample=0.8, subsample_freq=1, colsample_bytree=0.8, random_state=SEED, verbose=-1)', tree: true, nan: true, quant: true },
    catboost: { imp: 'from catboost import CatBoostClassifier, CatBoostRegressor', reg: 'CatBoostRegressor(\n        iterations=2000, learning_rate=0.05, depth=6, l2_leaf_reg=3, loss_function="RMSE",\n        cat_features=CAT_FEATURES, random_seed=SEED, verbose=250)', clf: 'CatBoostClassifier(\n        iterations=2000, learning_rate=0.05, depth=6, l2_leaf_reg=3, auto_class_weights="Balanced",\n        cat_features=CAT_FEATURES, text_features=TEXT or None, random_seed=SEED, verbose=250)', cat: true },
    mlp: { imp: 'from sklearn.neural_network import MLPClassifier, MLPRegressor', reg: 'MLPRegressor(hidden_layer_sizes=(128, 64), alpha=1e-4, early_stopping=True, max_iter=500, random_state=SEED)', clf: 'MLPClassifier(hidden_layer_sizes=(128, 64), alpha=1e-4, early_stopping=True, max_iter=500, random_state=SEED)' }
  };

  /* ---------- cross-validated tuning (Optuna): search spaces and shared Python pieces */
  var LR = '"learning_rate": trial.suggest_float("learning_rate", 0.01, 0.3, log=True)';
  var SUB = ['"subsample": trial.suggest_float("subsample", 0.5, 1.0)', '"colsample_bytree": trial.suggest_float("colsample_bytree", 0.5, 1.0)', '"reg_lambda": trial.suggest_float("reg_lambda", 1e-3, 10.0, log=True)'];
  var FOREST = ['"max_features": trial.suggest_float("max_features", 0.2, 1.0)', '"min_samples_leaf": trial.suggest_int("min_samples_leaf", 1, 20, log=True)', '"max_depth": trial.suggest_categorical("max_depth", [None, 8, 16, 32])'];
  var LGB = [LR, '"num_leaves": trial.suggest_int("num_leaves", 8, 256, log=True)', '"min_child_samples": trial.suggest_int("min_child_samples", 5, 100, log=True)'].concat(SUB);
  var SPACE = {
    ridge: ['"alpha": trial.suggest_float("alpha", 1e-3, 1e3, log=True)'],
    lasso: ['"alpha": trial.suggest_float("alpha", 1e-4, 1.0, log=True)'],
    enet: ['"alpha": trial.suggest_float("alpha", 1e-4, 1.0, log=True)', '"l1_ratio": trial.suggest_float("l1_ratio", 0.05, 0.95)'],
    logreg: ['"C": trial.suggest_float("C", 1e-3, 100.0, log=True)'],
    glm: ['"alpha": trial.suggest_float("alpha", 1e-4, 1.0, log=True)'],
    knn: ['"n_neighbors": trial.suggest_int("n_neighbors", 3, 60, log=True)', '"weights": trial.suggest_categorical("weights", ["uniform", "distance"])'],
    svm: ['"C": trial.suggest_float("C", 0.1, 100.0, log=True)', '"gamma": trial.suggest_float("gamma", 1e-4, 1.0, log=True)'],
    nb: ['"var_smoothing": trial.suggest_float("var_smoothing", 1e-12, 1e-6, log=True)'],
    tree: ['"max_depth": trial.suggest_int("max_depth", 2, 16)', '"min_samples_leaf": trial.suggest_int("min_samples_leaf", 1, 100, log=True)'],
    rf: FOREST, extra: FOREST,
    hgb: [LR, '"max_leaf_nodes": trial.suggest_int("max_leaf_nodes", 8, 128, log=True)', '"min_samples_leaf": trial.suggest_int("min_samples_leaf", 5, 100, log=True)', '"l2_regularization": trial.suggest_float("l2_regularization", 1e-3, 10.0, log=True)'],
    xgb: [LR, '"max_depth": trial.suggest_int("max_depth", 3, 10)', '"min_child_weight": trial.suggest_float("min_child_weight", 1.0, 20.0, log=True)'].concat(SUB),
    lgbm: LGB, qgbm: LGB,
    catboost: [LR, '"depth": trial.suggest_int("depth", 4, 10)', '"l2_leaf_reg": trial.suggest_float("l2_leaf_reg", 1.0, 30.0, log=True)', '"verbose": 0  # quiet during the search'],
    mlp: ['"hidden_layer_sizes": (trial.suggest_int("width", 32, 256, log=True),) * trial.suggest_int("layers", 1, 3)', '"alpha": trial.suggest_float("alpha", 1e-6, 1e-2, log=True)', '"learning_rate_init": trial.suggest_float("learning_rate_init", 1e-4, 1e-2, log=True)'],
    // classical forecasters (fit_forecast(hist, fut, params))
    arima: ['"order": (trial.suggest_int("p", 0, 3), trial.suggest_int("d", 0, 1), trial.suggest_int("q", 0, 3))', '"seasonal": trial.suggest_categorical("seasonal", [True, False])'],
    ets: ['"trend": trial.suggest_categorical("trend", ["add", None])', '"damped": trial.suggest_categorical("damped", [True, False])', '"seasonal": trial.suggest_categorical("seasonal", ["add", "mul", None])'],
    theta: ['"theta": trial.suggest_float("theta", 0.5, 4.0)'],
    prophet: ['"changepoint_prior_scale": trial.suggest_float("changepoint_prior_scale", 1e-3, 0.5, log=True)', '"seasonality_prior_scale": trial.suggest_float("seasonality_prior_scale", 0.01, 10.0, log=True)', '"seasonality_mode": trial.suggest_categorical("seasonality_mode", ["additive", "multiplicative"])'],
    var: ['"maxlags": trial.suggest_int("maxlags", 1, max(2, SEASON))'],
    // networks
    torch: ['"hidden": trial.suggest_categorical("hidden", [32, 64, 128])', '"lr": trial.suggest_float("lr", 1e-4, 3e-3, log=True)'],
    // anomaly detectors (scored against the label)
    iforest: ['"n_estimators": trial.suggest_int("n_estimators", 100, 500, step=50)', '"max_samples": trial.suggest_int("max_samples", 64, 2048, log=True)', '"max_features": trial.suggest_float("max_features", 0.3, 1.0)'],
    lof: ['"n_neighbors": trial.suggest_int("n_neighbors", 5, 100, log=True)'],
    ocsvm: ['"nu": trial.suggest_float("nu", 1e-3, 0.3, log=True)', '"gamma": trial.suggest_float("gamma", 1e-4, 1.0, log=True)'],
    robustcov: ['"support_fraction": trial.suggest_float("support_fraction", 0.5, 1.0)'],
    // clustering (scored by silhouette)
    kmeans: ['"n_clusters": trial.suggest_int("n_clusters", 2, 12)'],
    gmm: ['"n_components": trial.suggest_int("n_components", 2, 12)', '"covariance_type": trial.suggest_categorical("covariance_type", ["full", "diag", "tied", "spherical"])'],
    hdbscan: ['"min_cluster_size": trial.suggest_int("min_cluster_size", 5, 200, log=True)', '"min_samples": trial.suggest_int("min_samples", 1, 50, log=True)'],
    agglo: ['"n_clusters": trial.suggest_int("n_clusters", 2, 12)', '"linkage": trial.suggest_categorical("linkage", ["ward", "average", "complete"])']
  };
  /* Can the "cross-validated tuning" option do anything for this model on this data? */
  RI.tunable = function (spec, m) {
    if (!m || m.tmpl === 'fm' || m.tmpl === 'anomts') return false;
    if (m.tmpl === 'anom') return RI.derive(spec).targetType === 'boolean';
    return !!SPACE[m.tmpl === 'torch' ? 'torch' : m.slug];
  };
  function tuneConfig(trials, timeout, folds, what) {
    return ['TUNE = True  # ' + what + '; False = keep the defaults', 'TUNE_TRIALS = ' + trials + '  # Optuna trials',
      'TUNE_TIMEOUT = ' + timeout + '  # seconds: the search stops at whichever limit comes first'].concat(folds ? ['FOLDS = ' + folds] : []);
  }
  function spaceFn(lines) {
    return ['def search_space(trial):', '    """The hyperparameters Optuna explores (typical ranges from the RoboIntern Atlas)."""', '    return {']
      .concat(lines.map(function (l) { var i = l.indexOf('  #'); return i > 0 ? '        ' + l.slice(0, i) + ',' + l.slice(i) : '        ' + l + ','; }))
      .concat(['    }', '', '']);
  }
  var WITH_PARAMS = ['def with_params(model, params):', '    """Apply hyperparameters to a fresh model (to the estimator inside the pipeline, if there is one)."""',
    '    if hasattr(model, "named_steps"):', '        return model.set_params(**{"model__" + k: v for k, v in params.items()})', '    return model.set_params(**params)', '', ''];
  function studyLines(direction, what) {
    return ['    optuna.logging.set_verbosity(optuna.logging.WARNING)',
      '    study = optuna.create_study(direction="' + direction + '", sampler=optuna.samplers.TPESampler(seed=SEED))',
      '    study.optimize(objective, n_trials=TUNE_TRIALS, timeout=TUNE_TIMEOUT)',
      '    best = search_space(optuna.trial.FixedTrial(study.best_params))',
      '    print(f"  best ' + what + ' {study.best_value:.4f} after {len(study.trials)} trials:")',
      '    for k, v in best.items():', '        print(f"    {k} = {v}")', '    return best'];
  }

  function header(spec, m, d, title, lines) {
    var task = { forecast: 'Forecast ' + spec.horizon + ' ' + RI.FREQ[spec.freq].unit + ' ahead', regression: 'Regression', binary: 'Binary classification', multiclass: 'Multiclass classification', anomaly: 'Anomaly detection', cluster: 'Clustering' }[spec.task];
    var what = spec.task === 'cluster' ? (d.target ? ', `' + d.target + '` only describes the clusters' : '') : spec.task === 'anomaly' ? (d.target ? (d.targetType === 'boolean' ? ', label `' + d.target + '` only to measure' : ', watching `' + d.target + '`') : '') : ', target `' + d.target + '`';
    return ['"""', title, '', 'Model:  ' + m.name + ' (' + m.lib + ')', 'Task:   ' + task + what,
      'Data:   ' + spec.file + ' (' + spec.columns.length + ' described columns)', '',
      'Written by RoboIntern on ' + today() + '. Read it, run it, change it: it is yours.'].concat(lines || []).concat(['"""']).join('\n');
  }
  function boolParse() {
    return 'TRUTHY = {"1": 1.0, "1.0": 1.0, "true": 1.0, "t": 1.0, "yes": 1.0, "y": 1.0,\n          "0": 0.0, "0.0": 0.0, "false": 0.0, "f": 0.0, "no": 0.0, "n": 0.0}';
  }
  function req(m, extra, tuned) {
    var r = ['numpy>=1.24', 'pandas>=2.0'].concat(extra || []);
    var map = { 'scikit-learn': 'scikit-learn>=1.4', xgboost: 'xgboost>=2.0', lightgbm: 'lightgbm>=4.0,!=4.7.0  # 4.7.0 crashes on Windows with pandas input', catboost: 'catboost>=1.2', statsmodels: 'statsmodels>=0.14', prophet: 'prophet>=1.1', torch: 'torch>=2.1', optuna: 'optuna>=3.6', 'chronos-forecasting': 'chronos-forecasting>=2.2', timesfm: 'timesfm[torch]>=2.0' };
    (m.pip || []).concat(tuned ? ['optuna'] : []).forEach(function (p) { r.push(map[p] || p); });
    return '# pip install -r requirements.txt\n' + uniq(r).join('\n') + '\n';
  }

  /* ---------- shared by the tabular listings: what a wrong answer costs, the baseline race, errors by group
     spec.judge (the Lab's "What does a wrong answer cost?") -> RI.judgeOf(spec).kind:
       binary: cost (false alarm fp, miss fn) or auc · multiclass: bal or acc · numbers: mae, rmse or pin (under / over)
     spec.fair = up to 3 columns whose groups are compared in train.py. Values never leave the person's machine. */
  RI.judgeOf = function (spec) {
    var j = spec.judge || {}, t = spec.task;
    if (t === 'binary') return j.fp && j.fn ? { kind: 'cost', fp: j.fp, fn: j.fn } : { kind: 'auc' };
    if (t === 'multiclass') return { kind: j.count === 'rows' ? 'acc' : 'bal' };
    if (t !== 'regression' && t !== 'forecast') return null;
    if (j.miss === 'big') return { kind: 'rmse' };
    if (j.miss === 'under' || j.miss === 'over') return { kind: 'pin', under: j.miss === 'under' ? j.times || 3 : 1, over: j.miss === 'over' ? j.times || 3 : 1 };
    return { kind: 'mae' };
  };
  RI.fairable = function (spec) { return ['binary', 'multiclass', 'regression'].indexOf(spec.task) >= 0; };
  function pyNum(x) { return String(x); }
  var LINEAR = ['linreg', 'ridge', 'lasso', 'enet', 'logreg', 'glm', 'bayesridge'], SLOW = { gp: 1500, svm: 4000, mlp: 10000 };
  function raceParts(spec, m, d, o) {   // o = {clf, bin, grp, tuned, simple}
    var j = RI.judgeOf(spec), k = j.kind, L = [], C = [], fair = o.fair;
    C.push('RACE_FOLDS = 5  # the lazy guess, a simple model and this one meet on the same folds', 'RACE_ROWS = ' + (SLOW[m.slug] || 20000) + '  # at most this many training rows in the race, to keep it quick');
    if (k === 'cost') C.push('COST_FALSE_ALARM = ' + pyNum(j.fp) + '  # answering the second class when it is not', 'COST_MISS = ' + pyNum(j.fn) + '  # not answering the second class when it is');
    if (k === 'pin') C.push('COST_UNDER = ' + pyNum(j.under) + '  # what one unit too low costs', 'COST_OVER = ' + pyNum(j.over) + '  # what one unit too high costs');
    if (fair.length) C.push('GROUP_CHECK = ' + pyList(fair, 14) + '  # errors are compared between these groups (never used as extra features)', 'MIN_GROUP = 30  # smaller groups are named, not judged');
    // folds
    L.push('def folds_of(X, y' + (o.grp ? ', groups' : '') + '):', '    """RACE_FOLDS times: which training rows to learn from, and which to check on."""');
    if (d.time) L.push('    return list(TimeSeriesSplit(RACE_FOLDS).split(X)) if len(y) > 4 * RACE_FOLDS else []  # always checked on later rows');
    else {
      if (o.grp) L.push('    k = min(RACE_FOLDS, groups.nunique())', '    if k >= 2:  # a group\'s rows are never on both sides', '        return list(' + (o.clf ? 'StratifiedGroupKFold' : 'GroupKFold') + '(k).split(X, y, groups))');
      if (o.clf) L.push('    k = min(RACE_FOLDS, int(np.bincount(y).min()))', '    return list(StratifiedKFold(k, shuffle=True, random_state=SEED).split(X, y)) if k >= 2 else []');
      else L.push('    return list(KFold(RACE_FOLDS, shuffle=True, random_state=SEED).split(X)) if len(y) > 4 * RACE_FOLDS else []');
    }
    L.push('', '');
    if (o.simple) {
      L.push('def make_simple():', '    """The simple rival: ' + (o.clf ? 'a plain logistic regression' : 'ridge regression') + ' on the same columns' + (o.text ? ', without the text' : '') + '."""',
        '    numeric = Pipeline([("impute", SimpleImputer(strategy="median")), ("scale", StandardScaler())])',
        '    categorical = OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=10)',
        '    prep = ColumnTransformer([("num", numeric, NUM_FEATURES), ("cat", categorical, CAT_FEATURES)])',
        '    return Pipeline([("prep", prep), ("model", ' + (o.clf ? 'LogisticRegression(max_iter=2000)' : 'Ridge()') + ')])', '', '');
    }
    // costs
    if (k === 'cost') {
      L.push('def cost_of(y, flagged):', '    """Cost per 100 rows, with the two prices at the top of this file."""',
        '    return 100 * (COST_FALSE_ALARM * np.sum(flagged & (y == 0)) + COST_MISS * np.sum(~flagged & (y == 1))) / max(len(y), 1)', '', '',
        'def best_cut(y, p):', '    """The cut-off with the lowest cost, on rows the model had not seen when it scored them."""', '    known = ~np.isnan(p)', '    y, p = y[known], p[known]',
        '    if len(np.unique(y)) < 2:  # nothing to learn from: the rule for well calibrated probabilities', '        return COST_FALSE_ALARM / (COST_FALSE_ALARM + COST_MISS)',
        '    cuts = np.append(np.unique(np.quantile(p, np.linspace(0, 1, 201))), 1.01)  # 1.01 = never', '    costs = [cost_of(y, p >= c) for c in cuts]',
        '    return float(cuts[int(np.argmin(costs))])', '', '');
    } else if (k === 'pin') {
      L.push('def cost_of(y, guess):', '    """Average cost of a miss, with the two prices at the top of this file (the pinball loss)."""',
        '    return float(np.mean(np.where(y > guess, COST_UNDER * (y - guess), COST_OVER * (guess - y))))', '', '',
        'def best_shift(y, guess):', '    """How far to move every prediction so that the dearer mistake happens less often."""', '    left = (y - guess)[~np.isnan(guess)]',
        '    return float(np.quantile(left, COST_UNDER / (COST_UNDER + COST_OVER))) if len(left) else 0.0', '', '');
    }
    // the race
    var name = { cost: 'cost per 100 rows, lower is better', auc: 'ROC AUC, higher is better', bal: 'balanced accuracy, higher is better', acc: 'accuracy, higher is better', mae: 'mean absolute error, lower is better', rmse: 'RMSE, lower is better', pin: 'cost per row, lower is better' }[k];
    var lazy = { cost: 'the cheaper of always yes and always no', auc: 'the same score for every row', bal: 'always the most common class', acc: 'always the most common class', mae: 'always the median', rmse: 'always the average', pin: 'always the same number, the best one for these costs' }[k];
    var high = k === 'auc' || k === 'bal' || k === 'acc';
    var guess = function (mod, simple) {
      if (o.bin) return mod + '.predict_proba(X.iloc[check])[:, 1]';
      if (o.clf) return 'np.asarray(' + mod + '.predict(X.iloc[check])).ravel().astype(int)';
      return simple ? mod + '.predict(X.iloc[check])' : 'predict_rows(' + mod + ', X.iloc[check])[0]';
    };
    var fitCall = 'fit(X.iloc[learn], y[learn]' + (o.tuned ? ', params' : '') + ')';
    L.push('def race(X, y' + (o.grp ? ', groups' : '') + (o.tuned ? ', params' : '') + '):',
      '    """The laziest guess first, then ' + (o.simple ? 'a simple model, then ' : '') + 'this model, on the same folds: what does it really add?',
      '    Returns the rows used and, for each, the answer of a model that had not seen it (NaN if no fold checked it)."""',
      '    rows = np.arange(len(y))', '    if len(rows) > RACE_ROWS:',
      d.time ? '        rows = rows[-RACE_ROWS:]  # the most recent ones' : '        rows = np.sort(np.random.default_rng(SEED).choice(rows, RACE_ROWS, replace=False))',
      '    X, y = X.iloc[rows], y[rows]' + (o.grp ? '\n    groups = groups.iloc[rows]' : ''), '    unseen = {' + (o.simple ? '"simple model": np.full(len(y), np.nan), ' : '') + '"this model": np.full(len(y), np.nan)}', '    folds, table = [], []',
      '    for learn, check in folds_of(X, y' + (o.grp ? ', groups' : '') + '):');
    if (o.clf) L.push('        if len(np.unique(y[learn])) < len(np.unique(y))' + (o.bin ? ' or len(np.unique(y[check])) < 2' : '') + ':', '            continue  # a class is missing from this fold');
    if (o.simple) L.push('        simple = make_simple().fit(X.iloc[learn], y[learn])', '        unseen["simple model"][check] = ' + guess('simple', true));
    L.push('        model = ' + fitCall, '        unseen["this model"][check] = ' + guess('model'), '        folds.append((learn, check))');
    L.push('    for i, (learn, check) in enumerate(folds):', '        truth, row = y[check], {}');
    if (k === 'cost') L.push('        row["lazy guess"] = min(cost_of(truth, np.full(len(check), answer)) for answer in (True, False))',
      '        others = [c for ' + (d.time ? '_, c in folds[:i]' : 'j, (_, c) in enumerate(folds) if j != i') + ']  # the cut-off never comes from the rows it is judged on',
      '        others = np.concatenate(others) if others else np.array([], dtype=int)',
      '        for who, p in unseen.items():', '            row[who] = cost_of(truth, p[check] >= best_cut(y[others], p[others]))');
    else if (k === 'pin') L.push('        always = np.quantile(y[learn], COST_UNDER / (COST_UNDER + COST_OVER))', '        row["lazy guess"] = cost_of(truth, np.full(len(check), always))',
      '        others = [c for ' + (d.time ? '_, c in folds[:i]' : 'j, (_, c) in enumerate(folds) if j != i') + ']  # the shift never comes from the rows it is judged on',
      '        others = np.concatenate(others) if others else np.array([], dtype=int)',
      '        for who, p in unseen.items():', '            row[who] = cost_of(truth, p[check] + best_shift(y[others], p[others]))');
    else if (k === 'auc') L.push('        row["lazy guess"] = 0.5', '        for who, p in unseen.items():', '            row[who] = roc_auc_score(truth, p[check])');
    else {
      var fn = { bal: 'balanced_accuracy_score(truth, {})', acc: 'accuracy_score(truth, {})', mae: 'mean_absolute_error(truth, {})', rmse: 'np.sqrt(mean_squared_error(truth, {}))' }[k];
      L.push('        always = np.full(len(check), ' + { bal: 'np.bincount(y[learn]).argmax()', acc: 'np.bincount(y[learn]).argmax()', mae: 'np.median(y[learn])', rmse: 'np.mean(y[learn])' }[k] + ')',
        '        row["lazy guess"] = ' + fn.replace('{}', 'always'), '        for who, p in unseen.items():', '            row[who] = ' + fn.replace('{}', 'p[check]' + (o.clf ? '.astype(int)' : '')));
    }
    L.push('        table.append(row)', '    if not table:', '        print("\\nBaseline race: skipped, too few rows to make folds")', '        return rows, unseen["this model"]', '    t = pd.DataFrame(table)',
      '    print(f"\\nBaseline race ({len(t)} folds of the training rows, ' + name + '):")', '    notes = {"lazy guess": "' + lazy + '"' + (o.simple ? ', "simple model": "' + (o.clf ? 'logistic regression' : 'ridge') + ' on the same columns"' : '') + '}',
      '    for who in t:', '        note = f"   ({notes[who]})" if who in notes else ""', '        print(f"  {who:<13} {t[who].mean():>12,.4f}  +/- {t[who].std(ddof=0):,.4f}{note}")',
      '    lazy, mine = t["lazy guess"], t["this model"]',
      high ? '    gain, share = mine - lazy, (mine - lazy) / (1 - lazy).clip(lower=1e-9)  # share: how far from the lazy guess to perfect' : '    gain, share = lazy - mine, (lazy - mine) / lazy.clip(lower=1e-9)  # share: how much of the lazy guess\'s ' + (k === 'cost' || k === 'pin' ? 'cost' : 'error') + ' is gone',
      '    print(f"  real gain     {gain.mean():>+12,.4f}  ({share.mean():+.1%}; {share.min():+.1%} to {share.max():+.1%} across the folds; better in {int((gain > 0).sum())} of {len(t)})")',
      '    return rows, unseen["this model"]', '', '');
    // errors by group
    if (fair.length) {
      L.push('def group_names(column):', '    """The groups of one column: its values, or four equal parts of a number such as age."""',
        '    if pd.api.types.is_numeric_dtype(column) and column.nunique() > 8:', '        column = pd.qcut(column, 4, duplicates="drop").astype(object)',
        '    column = column.where(column.notna(), "(blank)").astype(str)', '    common = column.value_counts().index[:10]', '    return column.where(column.isin(common), "(all others)").to_numpy()', '', '');
      if (o.clf) L.push('def spread(hits, z):', '    """The range a share can lie in (Wilson\'s interval: it stays honest in small groups)."""', '    n, p = len(hits), hits.mean()', '    half = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n))',
        '    return max(0.0, (p + z * z / (2 * n) - half) / (1 + z * z / n)), min(1.0, (p + z * z / (2 * n) + half) / (1 + z * z / n))', '', '');
      else L.push('def spread(misses, z):', '    """The range the average can lie in, from how much single rows differ."""', '    half = z * misses.std(ddof=1) / np.sqrt(len(misses))', '    return misses.mean() - half, misses.mean() + half', '', '');
      var f1 = o.clf ? '{100 * {v}:.1f}%' : '{{v}:,.4f}';
      L.push('def errors_by_group(rows, checks):', '    """Is the model wrong more often for some groups? checks = {name: (which rows count, ' + (o.clf ? '1 where it went wrong' : 'the miss per row') + ')}."""',
        '    print(f"\\nErrors by group ({len(rows):,} rows, each predicted by a model that had not seen it):")',
        '    for column in GROUP_CHECK:', '        names = group_names(rows[column])', '        for what, (counts, miss) in checks.items():', '            print(f"  {column}, {what}:")', '            seen = []',
        '            for g in pd.unique(names[np.argsort(names, kind="stable")]):', '                v = miss[counts & (names == g)].astype(float)',
        '                if len(v) < MIN_GROUP:', '                    print(f"    {g:<24} too few rows to say (n {len(v)}, under {MIN_GROUP})")', '                    continue',
        '                lo, hi = spread(v, 1.96)', '                seen.append((v.mean(), g, v))',
        '                print(f"    {g:<24} ' + f1.replace('{v}', 'v.mean()') + '   (' + f1.replace('{v}', 'lo') + ' to ' + f1.replace('{v}', 'hi') + ')   n {len(v):,}")',
        '            if len(seen) < 2:', '                print("    not enough groups of that size to compare")', '                continue',
        '            (low, a, va), (high, b, vb) = min(seen, key=lambda s: s[0]), max(seen, key=lambda s: s[0])',
        '            z = NormalDist().inv_cdf(1 - 0.05 / (len(seen) * (len(seen) - 1)))  # stricter when many pairs are compared',
        '            (alo, ahi), (blo, bhi) = spread(va, z), spread(vb, z)', '            gap = high - low', '            least, most = gap - np.hypot(high - blo, ahi - low), gap + np.hypot(bhi - high, low - alo)',
        '            verdict = "probably more than chance" if least > 0 else "could be chance"',
        '            print(f"    gap ' + (o.clf ? '{100 * gap:.1f} points' : '{gap:,.4f}') + ' between {a} and {b} (' + (o.clf ? '{100 * least:+.1f} to {100 * most:+.1f}' : '{least:+,.4f} to {most:+,.4f}') + '): {verdict}")',
        '    print("  A gap is a question, not a verdict. Look at: fewer training rows for that group, columns that mean something")',
        '    print("  else for them, answers recorded differently, or a real difference. No gap does not prove the model is fair.")', '', '');
    }
    return { config: C, body: L };
  }

  /* ---------- template: tabular regression / classification */
  function genTab(spec, m, d, title) {
    var e = EST[m.slug], clf = spec.task !== 'regression', bin = spec.task === 'binary';
    var linear = m.family === 'linear' || m.slug === 'bayesridge' || m.slug === 'mlp';
    var dates = uniq(d.dates.concat(d.time ? [d.time] : []));
    var eng = [], engCat = [];
    dates.forEach(function (c) { eng.push(c + '_year', c + '_month_sin', c + '_month_cos', c + '_dow'); });
    var kn = d.keyNum;
    for (var i = 0; i < kn.length; i++) for (var j = i + 1; j < kn.length && eng.length < 40; j++) eng.push(kn[i] + '_x_' + kn[j]);
    if (linear) kn.forEach(function (c) { eng.push(c + '_sq'); });
    if (d.keyCat.length >= 2) engCat.push(d.keyCat[0] + '__' + d.keyCat[1]);
    var text = (m.slug === 'catboost' && !clf) ? [] : d.txt;
    var ivals = spec.intervals && !clf;
    var tuned = spec.tune && RI.tunable(spec, m), cvName = d.time ? 'TimeSeriesSplit' : clf ? 'StratifiedKFold' : 'KFold';
    // g outside forecasting: a group's rows (a customer, a patient, a machine) stay on one side of every split
    var grp = d.groups.length > 0, grpCv = grp && tuned && !d.time, gcvName = clf ? 'StratifiedGroupKFold' : 'GroupKFold';
    var GROUP_LINE = '    print(f"{group_key(df).nunique():,} groups in {GROUPS}: each one stays on one side of the split")';
    var scoring = !clf ? 'neg_mean_absolute_error' : bin ? 'roc_auc' : 'balanced_accuracy';
    var judge = RI.judgeOf(spec), costs = judge.kind === 'cost', pin = judge.kind === 'pin', fair = (spec.fair || []).slice();
    var simple = LINEAR.indexOf(m.slug) < 0 && !!(d.num.length || d.bool.length || d.cat.length || dates.length);
    var rp = raceParts(spec, m, d, { clf: clf, bin: bin, grp: grp && !d.time, tuned: tuned, simple: simple, fair: fair, text: d.txt.length > 0 });
    var L = [];
    L.push(header(spec, m, d, title, ['', 'Run:', '    pip install -r requirements.txt', '    python train.py             # ' + (tuned ? 'tunes by cross-validation, ' : '') + 'evaluates on a holdout, then trains on everything -> model.joblib',
      '    python predict.py new.csv   # predictions for new rows -> predictions.csv']));
    L.push('import warnings');
    if (fair.length) L.push('from statistics import NormalDist');
    L.push('', 'import joblib', 'import numpy as np');
    if (tuned) L.push('import optuna');
    L.push('import pandas as pd');
    if (!e.cat || simple) L.push('from sklearn.compose import ColumnTransformer');
    if (!e.cat && text.length && e.dense) L.push('from sklearn.decomposition import TruncatedSVD');
    if (!e.cat && text.length) L.push('from sklearn.feature_extraction.text import TfidfVectorizer');
    if ((!e.cat && !e.nan) || simple) L.push('from sklearn.impute import SimpleImputer');
    if (simple) L.push('from sklearn.linear_model import ' + (clf ? 'LogisticRegression' : 'Ridge'));
    L.push('from sklearn.inspection import permutation_importance');
    L.push(clf ? 'from sklearn.metrics import accuracy_score, balanced_accuracy_score, f1_score, log_loss, roc_auc_score'
      : 'from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score');
    var msel = ['train_test_split', cvName].concat(tuned ? ['cross_val_score'] : [], grp ? ['GroupShuffleSplit'] : [], grp && !d.time ? [gcvName] : []);
    L.push('from sklearn.model_selection import ' + msel.sort().join(', '));
    if (!e.cat || simple) L.push('from sklearn.pipeline import Pipeline');
    var pre = [];
    if (clf) pre.push('LabelEncoder');
    if (!e.cat && e.tree) pre.push('OrdinalEncoder');
    if ((!e.cat && !e.tree) || simple) pre.push('OneHotEncoder', 'StandardScaler');
    if (pre.length) L.push('from sklearn.preprocessing import ' + pre.sort().join(', '));
    L.push(e.imp, '', 'warnings.filterwarnings("ignore")', '');
    L.push('DATA = ' + py(spec.file));
    L.push('TARGET = ' + py(d.target));
    L.push('TIME = ' + (d.time ? py(d.time) + '  # rows are split by time, so the model is tested on the future it never saw' : 'None'));
    if (grp) L.push('GROUPS = ' + pyList(d.groups, 9) + '  # rows of one group stay on one side of the split');
    L.push('NUMERIC = ' + pyList(d.num, 10));
    L.push('BOOLEAN = ' + pyList(d.bool, 10));
    L.push('CATEGORICAL = ' + pyList(d.cat, 14));
    L.push('TEXT = ' + pyList(text, 7) + (d.txt.length && !text.length ? '  # CatBoost regression: text columns left out' : ''));
    L.push('DATES = ' + pyList(d.dates, 8));
    L.push('KEY_DRIVERS = ' + pyList(d.key, 14) + '  # ★ the columns you highlighted');
    if (d.ids.length) L.push('# id columns are never features (they would only memorise rows): ' + d.ids.join(', '));
    L.push('ENGINEERED = ' + pyList(eng, 13) + '  # made in add_features()');
    if (engCat.length) L.push('ENGINEERED_CAT = ' + pyList(engCat, 17));
    L.push('NUM_FEATURES = NUMERIC + BOOLEAN + ENGINEERED');
    L.push('CAT_FEATURES = CATEGORICAL' + (engCat.length ? ' + ENGINEERED_CAT' : ''));
    L.push('FEATURES = NUM_FEATURES + CAT_FEATURES + TEXT');
    if (e.nan && m.slug === 'hgb') L.push('CAT_INDEX = list(range(len(NUM_FEATURES), len(NUM_FEATURES) + len(CAT_FEATURES)))  # columns after the numeric block');
    L.push('SEED = 42', 'TEST_SIZE = 0.2');
    L = L.concat(rp.config);
    if (ivals && !e.std && !e.quant) L.push('COVERAGE = 0.9  # split-conformal interval: about 90% of new values should land inside');
    if (tuned) L = L.concat(tuneConfig(40, 900, 5, 'cross-validated Optuna search on the training rows first'), ['SCORING = ' + py(scoring) + '  # what the search maximises']);
    L.push('', boolParse(), '', '');
    L.push('def load(path):', READ.lines, '    for c in DATES + ([TIME] if TIME else []):', '        df[c] = pd.to_datetime(df[c], errors="coerce"' + READ.dates + ')', '    return df', '', '');
    L.push('def add_features(df):', '    """Feature development. Runs on training data and on new data alike, so it never reads the target."""', '    df = df.copy()');
    L.push('    for c in NUMERIC:', '        df[c] = pd.to_numeric(df[c], errors="coerce")');
    L.push('    for c in BOOLEAN:', '        df[c] = df[c].astype(str).str.strip().str.lower().map(TRUTHY)');
    L.push('    for c in CATEGORICAL:', '        df[c] = df[c].fillna("NA").astype(str)');
    L.push('    for c in TEXT:', '        df[c] = df[c].fillna("").astype(str)');
    if (dates.length) {
      L.push('    for c in DATES + ([TIME] if TIME else []):  # calendar parts; months on a circle so Dec sits next to Jan',
        '        d = df[c]', '        df[c + "_year"] = d.dt.year', '        df[c + "_month_sin"] = np.sin(2 * np.pi * d.dt.month / 12)',
        '        df[c + "_month_cos"] = np.cos(2 * np.pi * d.dt.month / 12)', '        df[c + "_dow"] = d.dt.dayofweek');
    }
    if (eng.some(function (n) { return n.indexOf('_x_') > 0; }) || (linear && kn.length) || engCat.length) {
      L.push('    # ★ key drivers: let the model see how they combine');
      for (var a = 0; a < kn.length; a++) for (var b = a + 1; b < kn.length; b++) if (eng.indexOf(kn[a] + '_x_' + kn[b]) >= 0) L.push('    df[' + py(kn[a] + '_x_' + kn[b]) + '] = df[' + py(kn[a]) + '] * df[' + py(kn[b]) + ']');
      if (linear) kn.forEach(function (c) { L.push('    df[' + py(c + '_sq') + '] = df[' + py(c) + '] ** 2  # a curve, for a linear model'); });
      if (engCat.length) L.push('    df[' + py(engCat[0]) + '] = df[' + py(d.keyCat[0]) + '] + "|" + df[' + py(d.keyCat[1]) + ']');
    }
    L.push('    return df', '', '');
    // the model
    var est = clf ? e.clf : e.reg;
    if (e.cat) {
      L.push('def make_model():', '    # CatBoost takes the raw columns: categoricals as strings' + (text.length ? ', text as text' : '') + ', missing numbers as NaN.', '    return ' + est, '', '');
    } else {
      L.push(e.quant ? 'def make_model(alpha=0.5):' : 'def make_model():');
      if (e.nan) L.push('    numeric = "passthrough"  # missing values are handled by the trees themselves');
      else L.push('    numeric = Pipeline([', '        ("impute", SimpleImputer(strategy="median", add_indicator=True)),' + (e.tree ? '' : '\n        ("scale", StandardScaler()),'), '    ])');
      if (e.tree) L.push('    categorical = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1, encoded_missing_value=-1' + (m.slug === 'hgb' ? ', max_categories=250' : '') + ')');
      else L.push('    categorical = OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=10' + (e.dense ? ', sparse_output=False' : '') + ')');
      L.push('    parts = [("num", numeric, NUM_FEATURES), ("cat", categorical, CAT_FEATURES)]');
      if (text.length) {
        L.push('    for c in TEXT:');
        if (e.dense) L.push('        tfidf = TfidfVectorizer(max_features=5000, ngram_range=(1, 2), min_df=2)', '        parts.append(("txt_" + c, Pipeline([("tfidf", tfidf), ("svd", TruncatedSVD(32, random_state=SEED))]), c))');
        else L.push('        parts.append(("txt_" + c, TfidfVectorizer(max_features=5000, ngram_range=(1, 2), min_df=2), c))');
      }
      L.push('    prep = ColumnTransformer(parts' + (e.dense ? ', sparse_threshold=0' : '') + ')');
      L.push('    model = ' + est, '    return Pipeline([("prep", prep), ("model", model)])', '', '');
    }
    if (!clf) {
      L.push('def predict_rows(model, X):', '    """Point prediction, plus an interval when the model can give one (else None, None)."""');
      if (e.quant) L.push('    mid, lo, hi = (model[q].predict(X) for q in ("mid", "lo", "hi"))', '    return mid, np.minimum(lo, mid), np.maximum(hi, mid)  # quantiles must not cross');
      else if (e.std) L.push('    mean, std = model.predict(X, return_std=True)', '    return mean, mean - 1.645 * std, mean + 1.645 * std  # 90% Gaussian interval');
      else L.push('    return model.predict(X), None, None');
      L.push('', '');
    }
    if (tuned) {
      L = L.concat(spaceFn(SPACE[m.slug].concat(m.slug === 'svm' && !clf ? ['"epsilon": trial.suggest_float("epsilon", 0.01, 1.0, log=True)'] : [])), WITH_PARAMS);
      L.push('def tune(X, y' + (grpCv ? ', groups' : '') + '):', '    """Cross-validated Optuna search on the training rows only, so the holdout stays unseen."""');
      if (grpCv) L.push('    if groups.nunique() >= 2:  # a group\'s rows are never on both sides of a fold',
        '        cv = ' + (clf ? gcvName + '(min(FOLDS, groups.nunique()), shuffle=True, random_state=SEED)' : gcvName + '(min(FOLDS, groups.nunique()))'),
        '    else:', '        print("  warning: fewer than 2 groups, so the folds split rows at random")',
        '        cv, groups = ' + cvName + '(FOLDS, shuffle=True, random_state=SEED), None', '');
      else L.push('    cv = ' + (d.time ? 'TimeSeriesSplit(FOLDS)  # rows are in time order: always validate on the future' : cvName + '(FOLDS, shuffle=True, random_state=SEED)'), '');
      L.push('    def objective(trial):', '        model = with_params(make_model(), search_space(trial))',
        '        return np.nanmean(cross_val_score(model, X, y, cv=cv, scoring=SCORING' + (grpCv ? ', groups=groups' : '') + '))', '');
      L = L.concat(studyLines('maximize', 'CV {SCORING}'), ['', '']);
    }
    if (e.quant) L.push('def fit(X, y' + (tuned ? ', params=None' : '') + '):', '    """Three LightGBM models on the pinball loss: P10, P50, P90."""', '    return {name: ' + (tuned ? 'with_params(make_model(alpha), params or {})' : 'make_model(alpha)') + '.fit(X, y) for name, alpha in (("lo", 0.1), ("mid", 0.5), ("hi", 0.9))}', '', '');
    else if (tuned) L.push('def fit(X, y, params=None):', '    return with_params(make_model(), params or {}).fit(X, y)', '', '');
    else L.push('def fit(X, y):', '    return make_model().fit(X, y)', '', '');
    L = L.concat(rp.body);
    // split
    if (grp) L.push('def group_key(df):', '    """One key per row: its group (several g columns are joined into one key)."""',
      '    if len(GROUPS) == 1:', '        return df[GROUPS[0]].astype(str)', '    return df[GROUPS].astype(str).agg("|".join, axis=1)', '', '');
    L.push('def split(df):');
    L.push('    if TIME:', '        df = df.sort_values(TIME)', '        cut = int(len(df) * (1 - TEST_SIZE))', '        return df.iloc[:cut], df.iloc[cut:]');
    if (grp) L.push('    groups = group_key(df)', '    if groups.nunique() >= 2:  # whole groups go to the holdout, so it measures new customers, patients, machines',
      '        train_rows, test_rows = next(GroupShuffleSplit(1, test_size=TEST_SIZE, random_state=SEED).split(df, groups=groups))',
      '        return df.iloc[train_rows], df.iloc[test_rows]', '    print("warning: fewer than 2 groups in GROUPS, so rows are split at random")');
    if (clf) L.push('    strat = df[TARGET] if df[TARGET].value_counts().min() >= 2 else None', '    return train_test_split(df, test_size=TEST_SIZE, random_state=SEED, stratify=strat)');
    else L.push('    return train_test_split(df, test_size=TEST_SIZE, random_state=SEED)');
    L.push('', '');
    // evaluation
    if (clf) {
      L.push('def evaluate(model, X, y, y_train, classes):');
      L.push('    pred = np.asarray(model.predict(X)).ravel().astype(int)');
      L.push('    proba = model.predict_proba(X) if hasattr(model, "predict_proba") else None');
      L.push('    majority = np.bincount(y_train).argmax()');
      L.push('    print(f"  accuracy           {accuracy_score(y, pred):.4f}   (always \'{classes[majority]}\': {np.mean(y == majority):.4f})")');
      L.push('    print(f"  balanced accuracy  {balanced_accuracy_score(y, pred):.4f}")');
      L.push('    print(f"  F1 (macro)         {f1_score(y, pred, average=\'macro\'):.4f}")');
      L.push('    if proba is not None:');
      if (bin) L.push('        print(f"  ROC AUC            {roc_auc_score(y, proba[:, 1]):.4f}   (0.5 = coin flip)")');
      else L.push('        if len(np.unique(y)) == proba.shape[1]:', '            print(f"  ROC AUC (ovr)      {roc_auc_score(y, proba, multi_class=\'ovr\'):.4f}")');
      L.push('        print(f"  log loss           {log_loss(y, proba, labels=list(range(len(classes)))):.4f}")');
    } else {
      L.push('def evaluate(model, X, y, y_train):');
      L.push('    pred, lo, hi = predict_rows(model, X)');
      L.push('    mae = mean_absolute_error(y, pred)');
      L.push('    base = mean_absolute_error(y, np.full(len(y), y_train.mean()))');
      L.push('    print(f"  MAE   {mae:,.4f}   (predicting the mean: {base:,.4f}, skill {1 - mae / base:+.1%})")');
      L.push('    print(f"  RMSE  {np.sqrt(mean_squared_error(y, pred)):,.4f}")');
      L.push('    print(f"  R^2   {r2_score(y, pred):.4f}")');
      if (ivals && (e.std || e.quant)) L.push('    print(f"  interval coverage {np.mean((y >= lo) & (y <= hi)):.1%}, mean width {np.mean(hi - lo):,.4f}")');
      L.push('    return y - pred');
    }
    L.push('', '');
    L.push('def explain(model, X, y):', '    """Permutation importance on held-out rows: how much the score drops when a column is shuffled."""');
    L.push('    X, y = X.iloc[:2000], y[:2000]');
    L.push('    est = model["mid"] if isinstance(model, dict) else model');
    L.push('    r = permutation_importance(est, X, y, n_repeats=3, random_state=SEED, scoring="' + (clf ? 'balanced_accuracy' : 'neg_mean_absolute_error') + '")');
    L.push('    order = np.argsort(r.importances_mean)[::-1][:12]');
    L.push('    for i in order:', '        star = "  (key driver)" if X.columns[i] in KEY_DRIVERS else ""', '        print(f"  {X.columns[i]:<32} {r.importances_mean[i]:+.4f}{star}")', '', '');
    // main
    L.push('def main():');
    L.push('    df = add_features(load(DATA))');
    if (clf) {
      L.push('    df = df.dropna(subset=[TARGET])', '    df[TARGET] = df[TARGET].astype(str)');
      L.push('    encoder = LabelEncoder().fit(df[TARGET])');
      if (bin) L.push('    if len(encoder.classes_) != 2:', '        raise SystemExit(f"Binary task, but {TARGET} has {len(encoder.classes_)} classes: {list(encoder.classes_)[:10]}")');
      L.push('    print(f"{len(df):,} rows, classes: {list(encoder.classes_)[:12]}" + ("  (positive = \'" + encoder.classes_[1] + "\')" if len(encoder.classes_) == 2 else ""))');
      if (grp && !d.time) L.push(GROUP_LINE);
      L.push('    train, test = split(df)');
      L.push('    y_train, y_test = encoder.transform(train[TARGET]), encoder.transform(test[TARGET])');
      if (tuned) L.push('    params = {}', '    if TUNE:', '        print(f"\\nTuning ({FOLDS}-fold CV, up to {TUNE_TRIALS} trials):")', '        params = tune(train[FEATURES], y_train' + (grpCv ? ', group_key(train)' : '') + ')');
      L.push('    ' + (costs || fair.length ? 'rows, unseen = ' : '') + 'race(train[FEATURES], y_train' + (grp && !d.time ? ', group_key(train)' : '') + (tuned ? ', params' : '') + ')  # the baseline comes first');
      L.push('    model = fit(train[FEATURES], y_train' + (tuned ? ', params' : '') + ')');
      L.push('    print(f"\\nHoldout ({len(test):,} rows):")');
      L.push('    evaluate(model, test[FEATURES], y_test, y_train, encoder.classes_)');
      if (costs) L.push('    cut = best_cut(y_train[rows], unseen)  # from training rows only: the holdout stays a fair test', '    flagged = model.predict_proba(test[FEATURES])[:, 1] >= cut',
        '    yes, no = encoder.classes_[1], encoder.classes_[0]',
        '    print(f"  cost per 100 rows  {cost_of(y_test, flagged):,.4f}   (always \'{no}\': {cost_of(y_test, np.full(len(y_test), False)):,.4f}, always \'{yes}\': {cost_of(y_test, np.full(len(y_test), True)):,.4f})")',
        '    print(f"  cut-off            {cut:.4f}   (answer \'{yes}\' from this score on; calibrated scores would use {COST_FALSE_ALARM / (COST_FALSE_ALARM + COST_MISS):.4f})")',
        '    print(f"  misses             {np.sum(~flagged & (y_test == 1))} of {np.sum(y_test == 1)}, false alarms {np.sum(flagged & (y_test == 0))} of {np.sum(y_test == 0)}")');
      if (fair.length) {
        L.push('    known = ~np.isnan(unseen)', '    checked, truth = pd.concat([train.iloc[rows[known]], test]), np.concatenate([y_train[rows[known]], y_test])');
        if (costs) L.push('    answer = np.concatenate([unseen[known] >= cut, flagged]).astype(int)');
        else if (bin) L.push('    answer = np.concatenate([unseen[known] >= 0.5, model.predict_proba(test[FEATURES])[:, 1] >= 0.5]).astype(int)');
        else L.push('    answer = np.concatenate([unseen[known], np.asarray(model.predict(test[FEATURES])).ravel()]).astype(int)');
        L.push('    errors_by_group(checked, {', '        "wrong answers": (np.full(len(truth), True), answer != truth),');
        if (bin) L.push('        f"missed among real \'{encoder.classes_[1]}\'": (truth == 1, answer != 1),', '        f"false alarms among real \'{encoder.classes_[0]}\'": (truth == 0, answer != 0),');
        L.push('    })');
      }
      L.push('    print("\\nWhat the model leans on:")', '    explain(model, test[FEATURES], y_test)');
      L.push('', '    final = fit(df[FEATURES], encoder.transform(df[TARGET])' + (tuned ? ', params' : '') + ')  # all data for the model you deploy');
      L.push('    joblib.dump({"model": final, "features": FEATURES, "encoder": encoder' + (costs ? ', "cut": cut' : '') + (tuned ? ', "params": params' : '') + '}, "model.joblib")');
    } else {
      L.push('    df[TARGET] = pd.to_numeric(df[TARGET], errors="coerce")', '    df = df.dropna(subset=[TARGET])');
      L.push('    print(f"{len(df):,} rows, {TARGET}: mean {df[TARGET].mean():,.3f}, sd {df[TARGET].std():,.3f}")');
      if (grp && !d.time) L.push(GROUP_LINE);
      L.push('    train, test = split(df)');
      if (tuned) L.push('    params = {}', '    if TUNE:', '        print(f"\\nTuning ({FOLDS}-fold CV, up to {TUNE_TRIALS} trials):")', '        params = tune(train[FEATURES], train[TARGET]' + (grpCv ? ', group_key(train)' : '') + ')');
      L.push('    y_train = train[TARGET].to_numpy(float)');
      L.push('    ' + (pin || fair.length ? 'rows, unseen = ' : '') + 'race(train[FEATURES], y_train' + (grp && !d.time ? ', group_key(train)' : '') + (tuned ? ', params' : '') + ')  # the baseline comes first');
      L.push('    model = fit(train[FEATURES], train[TARGET]' + (tuned ? ', params' : '') + ')');
      L.push('    print(f"\\nHoldout ({len(test):,} rows):")');
      L.push('    ' + (pin || fair.length || (ivals && !e.std && !e.quant) ? 'resid = ' : '') + 'evaluate(model, test[FEATURES], test[TARGET].to_numpy(), train[TARGET])');
      if (pin) L.push('    shift = best_shift(y_train[rows], unseen)  # from training rows only: the holdout stays a fair test', '    truth = test[TARGET].to_numpy(float)', '    guess = truth - resid + shift',
        '    print(f"  cost per row       {cost_of(truth, guess):,.4f}   (without the shift: {cost_of(truth, truth - resid):,.4f})")',
        '    print(f"  shift              {shift:+,.4f}   (added to every prediction, because one side costs more)")');
      if (fair.length) L.push('    known = ~np.isnan(unseen)', '    checked = pd.concat([train.iloc[rows[known]], test])', '    miss = np.concatenate([unseen[known] - y_train[rows[known]], -resid])' + (pin ? ' + shift' : ''), '    everyone = np.full(len(miss), True)',
        '    errors_by_group(checked, {"typical miss": (everyone, np.abs(miss)), "too high (+) or too low (-)": (everyone, miss)})');
      L.push('    print("\\nWhat the model leans on:")', '    explain(model, test[FEATURES], test[TARGET].to_numpy())');
      if (ivals && !e.std && !e.quant) {
        L.push('    # split conformal: the COVERAGE-quantile of absolute holdout errors becomes a ± band');
        L.push('    n = len(resid)', '    q = float(np.quantile(np.abs(resid), min(1.0, COVERAGE * (n + 1) / n)))');
        L.push('    print(f"  {COVERAGE:.0%} interval: prediction +/- {q:,.4f}")');
      }
      L.push('', '    final = fit(df[FEATURES], df[TARGET]' + (tuned ? ', params' : '') + ')  # all data for the model you deploy');
      L.push('    joblib.dump({"model": final, "features": FEATURES' + (ivals && !e.std && !e.quant ? ', "conformal_q": q' : '') + (pin ? ', "shift": shift' : '') + (tuned ? ', "params": params' : '') + '}, "model.joblib")');
    }
    L.push('    print("\\nSaved model.joblib. Next: python predict.py new.csv")', '', '');
    L.push('if __name__ == "__main__":', '    main()', '');
    var train = L.join('\n');

    var P = ['"""Predictions for new rows with the model from train.py.', '', '    python predict.py new.csv [predictions.csv]', '',
      'new.csv needs the same columns as ' + spec.file + ' (the target column may be missing).', '"""',
      'import sys', '', 'import joblib', 'import numpy as np', 'import pandas as pd', '',
      'from train import BOOLEAN, CATEGORICAL, DATES, NUMERIC, TEXT, TIME, add_features, load' + (clf ? '' : ', predict_rows'), '',
      'NEEDED = NUMERIC + BOOLEAN + CATEGORICAL + TEXT + DATES + ([TIME] if TIME else [])', '', ''].concat(needColumns(), [
      'def main(path, out="predictions.csv"):', '    check_columns(path)', '    bundle = joblib.load("model.joblib")', '    df = load(path)', '    X = add_features(df)[bundle["features"]]', '    result = df.copy()']);
    if (clf) {
      P.push('    model, encoder = bundle["model"], bundle["encoder"]');
      if (costs) P.push('    # the cut-off train.py found for what a miss and a false alarm cost, not the usual 0.5', '    result["prediction"] = encoder.inverse_transform((model.predict_proba(X)[:, 1] >= bundle["cut"]).astype(int))');
      else P.push('    result["prediction"] = encoder.inverse_transform(np.asarray(model.predict(X)).ravel().astype(int))');
      P.push('    if hasattr(model, "predict_proba"):', '        proba = model.predict_proba(X)', '        for i, label in enumerate(encoder.classes_):', '            result[f"p_{label}"] = proba[:, i]');
    } else {
      P.push('    pred, lo, hi = predict_rows(bundle["model"], X)', '    result["prediction"] = pred' + (pin ? ' + bundle["shift"]  # moved to the side where a miss costs less' : ''));
      if (ivals) {
        if (e.std || e.quant) P.push('    result["lower"], result["upper"] = lo, hi');
        else P.push('    q = bundle["conformal_q"]', '    result["lower"], result["upper"] = pred - q, pred + q');
      }
    }
    P.push('    result.to_csv(out, index=False)', '    print(f"Wrote {len(result):,} predictions to {out}")', '', '',
      'if __name__ == "__main__":', '    if len(sys.argv) < 2:', '        sys.exit("usage: python predict.py new.csv [predictions.csv]")', '    main(*sys.argv[1:3])', '');
    return { train: train, predict: P.join('\n'), requirements: req(m, ['joblib>=1.3', 'scikit-learn>=1.4'], tuned) };
  }

  /* ---------- shared pieces for every forecasting template */
  function fcConfig(spec, d, m, extra) {
    var f = RI.FREQ[spec.freq];
    var L = ['DATA = ' + py(spec.file), 'TARGET = ' + py(d.target), 'TIME = ' + py(d.time),
      'GROUPS = ' + pyList(d.groups, 9) + '  # one series per group; [] = a single series',
      'HORIZON = ' + spec.horizon + '  # ' + f.unit + ' to forecast', 'SEASON = ' + f.season + '  # season length for ' + f.name.toLowerCase() + ' data',
      'FREQ = ' + py(f.alias) + '  # pandas frequency, used when future timestamps have to be generated'];
    return L.concat(extra || []);
  }
  /* The baseline race of a forecasting listing: last season again and the model, at RACE_FOLDS earlier cut-offs.
     o = {call: lines that set `yhat` for one series or `fc` for all, need: Python for the shortest history, tuned} */
  function fcRace(spec, o) {
    var j = RI.judgeOf(spec), k = j.kind, name = { mae: 'mean absolute error', rmse: 'RMSE', pin: 'cost per period' }[k], par = o.tuned ? ', params' : '';
    var C = ['RACE_FOLDS = 3  # the lazy guess and this model meet at this many earlier cut-offs'].concat(o.all ? [] : ['RACE_SERIES = 20  # at most this many series in the race, to keep it quick']);
    if (k === 'pin') C.push('COST_UNDER = ' + j.under + '  # what one unit too low costs', 'COST_OVER = ' + j.over + '  # what one unit too high costs');
    var L = ['def miss_of(y, f):', '    """How bad a forecast is: ' + name + (k === 'pin' ? ', with the two prices at the top of this file' : '') + '."""',
      k === 'pin' ? '    return np.nanmean(np.where(y > f, COST_UNDER * (y - f), COST_OVER * (f - y)))' : k === 'rmse' ? '    return np.sqrt(np.nanmean((y - f) ** 2))' : '    return np.nanmean(np.abs(y - f))', '', '',
      'def race(df' + par + '):', '    """The laziest forecast first (last season again), then this model, at earlier cut-offs: what does it really add?', '    Returns the misses (truth minus forecast) of forecasts made without seeing those periods."""',
      '    times, table, left = np.sort(df[TIME].unique()), [], []', '    for k in range(RACE_FOLDS, 0, -1):', '        start = len(times) - k * HORIZON', '        if start <= ' + o.need + ':', '            continue  # not enough history before this cut-off',
      '        hist, fut = df[df[TIME] < times[start]], df[(df[TIME] >= times[start]) & (df[TIME] <= times[start + HORIZON - 1])]'];
    if (o.all) L.push('        fc = recursive_forecast(fit(hist' + par + '), hist, fut.drop(columns=[TARGET]))', '        res = fut.merge(fc[SERIES + [TIME, "forecast"]], on=SERIES + [TIME])', '        lazy, mine = [], []',
      '        for key, s in res.groupby(SERIES, sort=False):', '            y, h = s[TARGET].to_numpy(float), rows_of(hist, key)[TARGET].to_numpy(float)', '            if not len(h):', '                continue', '            f = s["forecast"].to_numpy(float)');
    else L.push('        lazy, mine = [], []', '        for key, s in list(fut.groupby(SERIES, sort=False))[:RACE_SERIES]:', '            s, past = s.dropna(subset=[TARGET]), rows_of(hist, key).dropna(subset=[TARGET])', '            if not len(s) or len(past) <= max(2 * SEASON, 8):', '                continue',
      '            y, h = s[TARGET].to_numpy(float), past[TARGET].to_numpy(float)', '            f = np.asarray(fit_forecast(past, s' + par + ')[0], float)');
    L.push('            lazy.append(miss_of(y, seasonal_naive(h, len(y))))', '            mine.append(miss_of(y, f))', '            left.append(y - f)', '        if mine:', '            table.append({"lazy guess": np.mean(lazy), "this model": np.mean(mine)})',
      '    if not table:', '        print("\\nBaseline race: skipped, too little history for earlier cut-offs")', '        return np.array([])', '    t = pd.DataFrame(table)',
      '    print(f"\\nBaseline race ({len(t)} earlier cut-offs, ' + name + ', lower is better):")', '    print(f"  lazy guess    {t[\'lazy guess\'].mean():>12,.4f}  +/- {t[\'lazy guess\'].std(ddof=0):,.4f}   (last season again)")',
      '    print(f"  this model    {t[\'this model\'].mean():>12,.4f}  +/- {t[\'this model\'].std(ddof=0):,.4f}")', '    gain = t["lazy guess"] - t["this model"]', '    share = gain / t["lazy guess"].clip(lower=1e-9)',
      '    print(f"  real gain     {gain.mean():>+12,.4f}  ({share.mean():+.1%}; {share.min():+.1%} to {share.max():+.1%} across the cut-offs; better in {int((gain > 0).sum())} of {len(t)})")',
      '    return np.concatenate(left)', '', '');
    return { config: C, body: L };
  }
  function fcLoad(statics) {
    return ['def load(path):', READ.lines, '    df[TIME] = pd.to_datetime(df[TIME], errors="coerce"' + READ.dates + ')', '    df = df.dropna(subset=[TIME])',
      '    if TARGET in df:', '        df[TARGET] = pd.to_numeric(df[TARGET], errors="coerce")',
      '    for c in KNOWN + PAST:', '        if c in df:', '            df[c] = df[c].astype(str).str.strip().str.lower().map(TRUTHY) if c in BOOLEAN else pd.to_numeric(df[c], errors="coerce")',
      '    for c in GROUPS' + (statics ? ' + STATIC' : '') + ':', '        if c in df:', '            df[c] = df[c].fillna("NA").astype(str)',
      '    if not GROUPS:', '        df["_series"] = "all"', '    return df.sort_values(SERIES + [TIME]).reset_index(drop=True)', '', '',
      'def key_of(key):', '    return key if isinstance(key, tuple) else (key,)', '', '',
      'def rows_of(frame, key):', '    """The rows of one series."""', '    mask = np.ones(len(frame), dtype=bool)', '    for c, v in zip(SERIES, key_of(key)):', '        mask &= frame[c].astype(str).to_numpy() == str(v)', '    return frame[mask]', '', '',
      'def make_future(history, future=None):', '    """Rows to forecast: future.csv if you have one (it must hold the known-ahead drivers), otherwise the next',
      '    HORIZON timestamps of every series with the known-ahead drivers held at their last value."""',
      '    if future is not None:', '        return future', '    rows = []', '    for _, s in history.groupby(SERIES, sort=False):',
      '        times = s[TIME].sort_values()', '        freq = (pd.infer_freq(times.tail(12)) if len(times) >= 3 else None) or FREQ',
      '        last = s.iloc[-1]', '        for t in pd.date_range(times.iloc[-1], periods=HORIZON + 1, freq=freq)[1:]:',
      '            row = {c: last[c] for c in SERIES' + (statics ? ' + STATIC' : '') + ' + KNOWN}', '            row[TIME] = t', '            rows.append(row)',
      '    if KNOWN:', '        print(f"note: no future.csv, so {KNOWN} are held at their last value")', '    return pd.DataFrame(rows)', '', '',
      'def seasonal_naive(y, h):', '    """y_{T+k} = y_{T+k-m}: the benchmark. Repeats the last season."""', '    m = SEASON if len(y) >= SEASON else 1', '    return np.asarray(y, dtype=float)[-m:][np.arange(h) % m]', '', '',
      'def scores(y, f, naive, y_train):', '    """MAE, RMSE, sMAPE and MASE (MAE scaled by the in-sample seasonal-naive MAE; < 1 beats it)."""',
      '    m = SEASON if len(y_train) > SEASON else 1', '    scale = np.nanmean(np.abs(np.diff(np.asarray(y_train, dtype=float), n=1) if m == 1 else np.asarray(y_train[m:], float) - np.asarray(y_train[:-m], float)))',
      '    err = y - f', '    return {"mae": np.nanmean(np.abs(err)), "rmse": np.sqrt(np.nanmean(err ** 2)),',
      '            "smape": 200 * np.nanmean(np.abs(err) / np.maximum(np.abs(y) + np.abs(f), 1e-9)),',
      '            "mase": np.nanmean(np.abs(err)) / scale if scale else np.nan, "naive_mae": np.nanmean(np.abs(y - naive))}', '', '',
      'def report(table):', '    t = pd.DataFrame(table)', '    print(f"\\nHoldout: last {HORIZON} periods of {len(t)} series")',
      '    print(f"  MAE    {t.mae.mean():,.4f}   (seasonal naive: {t.naive_mae.mean():,.4f}, skill {1 - t.mae.mean() / t.naive_mae.mean():+.1%})")',
      '    print(f"  RMSE   {t.rmse.mean():,.4f}")', '    print(f"  sMAPE  {t.smape.mean():.2f}%")', '    print(f"  MASE   {t.mase.mean():.3f}   (< 1 beats the naive benchmark)")',
      '    if len(t) > 1:', '        skill = 1 - t.mae / t.naive_mae.clip(lower=1e-9)', '        print(f"  per series: better than naive in {int((skill > 0).sum())} of {len(t)}, skill {skill.min():+.1%} to {skill.max():+.1%}")',
      '    if "coverage" in t:', '        print(f"  interval coverage {t.coverage.mean():.1%} (target {1 - ALPHA:.0%})")', '    return t'];
  }

  /* ---------- template: global ML forecaster with lags (any 'tab' model on the forecast task) */
  function genTabForecast(spec, m, d, title) {
    var e = EST[m.slug], f = RI.FREQ[spec.freq], linear = m.family === 'linear' || m.slug === 'bayesridge' || m.slug === 'mlp';
    var calByFreq = {
      H: [['hour', 't.dt.hour'], ['dow', 't.dt.dayofweek'], ['hour_sin', 'np.sin(2 * np.pi * t.dt.hour / 24)'], ['hour_cos', 'np.cos(2 * np.pi * t.dt.hour / 24)'], ['is_weekend', '(t.dt.dayofweek >= 5).astype(int)']],
      D: [['dow', 't.dt.dayofweek'], ['dom', 't.dt.day'], ['month', 't.dt.month'], ['doy_sin', 'np.sin(2 * np.pi * t.dt.dayofyear / 365.25)'], ['doy_cos', 'np.cos(2 * np.pi * t.dt.dayofyear / 365.25)'], ['is_weekend', '(t.dt.dayofweek >= 5).astype(int)']],
      W: [['woy', 't.dt.isocalendar().week.astype(int)'], ['month', 't.dt.month'], ['woy_sin', 'np.sin(2 * np.pi * t.dt.isocalendar().week.astype(int) / 52.18)'], ['woy_cos', 'np.cos(2 * np.pi * t.dt.isocalendar().week.astype(int) / 52.18)']],
      M: [['month', 't.dt.month'], ['month_sin', 'np.sin(2 * np.pi * t.dt.month / 12)'], ['month_cos', 'np.cos(2 * np.pi * t.dt.month / 12)'], ['quarter', 't.dt.quarter']],
      Q: [['quarter', 't.dt.quarter']], Y: []
    }[spec.freq].concat([['year', 't.dt.year']]);
    if (linear) calByFreq = calByFreq.filter(function (c) { return ['dow', 'dom', 'month', 'hour', 'woy', 'quarter'].indexOf(c[0]) < 0 || spec.freq === 'Q'; });
    calByFreq = calByFreq.map(function (c) { return ['cal_' + c[0], c[1]]; });  // prefixed, so they never overwrite a column called "month"
    var keyKnown = d.keyNum.filter(function (c) { return d.known.indexOf(c) >= 0; }), keyPast = d.keyNum.filter(function (c) { return d.past.indexOf(c) >= 0; });
    var keyCols = keyKnown.map(function (c) { return c + '_delta'; }).concat(keyPast.map(function (c) { return c + '_lag' + (spec.horizon + f.season); }));
    var ivals = spec.intervals, conformal = ivals && !e.std && !e.quant, tuned = spec.tune && RI.tunable(spec, m);
    var L = [];
    L.push(header(spec, m, d, title, ['', 'One global model for every series, on lag and calendar features. It forecasts recursively:',
      'each step\'s prediction becomes the next step\'s lag. Drivers you know in advance are used as-is;',
      'drivers you only learn afterwards are used through lags of at least HORIZON, so nothing leaks from the future.',
      '', 'Run:', '    pip install -r requirements.txt', '    python train.py                         # holdout = last HORIZON periods, then refit -> model.joblib',
      '    python predict.py [history.csv] [future.csv]   # next HORIZON periods -> forecast.csv']));
    L.push('import warnings', '', 'import joblib', 'import numpy as np');
    if (tuned) L.push('import optuna');
    L.push('import pandas as pd');
    if (!e.cat) {
      L.push('from sklearn.compose import ColumnTransformer');
      if (!e.nan) L.push('from sklearn.impute import SimpleImputer');
      L.push('from sklearn.pipeline import Pipeline', 'from sklearn.preprocessing import ' + (e.tree ? 'OrdinalEncoder' : 'OneHotEncoder, StandardScaler'));
    }
    L.push(e.imp.replace(/\b\w+Classifier, /g, ''), '', 'warnings.filterwarnings("ignore")', '');
    L = L.concat(fcConfig(spec, d, m, [
      'KNOWN = ' + pyList(d.known, 8) + '  # known in advance (promos, prices, holidays, weather forecasts): used at time t',
      'PAST = ' + pyList(d.past, 7) + '  # only known afterwards: used as lag >= HORIZON',
      'BOOLEAN = ' + pyList(d.bool, 10),
      'STATIC = ' + pyList(d.cat, 9) + '  # categories, assumed fixed per series or known ahead',
      'KEY_DRIVERS = ' + pyList(d.key, 14) + '  # ★ the columns you highlighted',
      'LAGS = ' + JSON.stringify(f.lags), 'WINDOWS = ' + JSON.stringify(f.wins), 'SERIES = GROUPS or ["_series"]', 'SEED = 42']));
    if (d.txt.length || d.dates.length) L.push('# not used for forecasting: ' + d.txt.concat(d.dates).join(', '));
    var rp = fcRace(spec, { all: true, need: 'max(LAGS + WINDOWS)', tuned: tuned }), pin = RI.judgeOf(spec).kind === 'pin';
    L = L.concat(rp.config);
    if (ivals || e.quant) L.push('ALPHA = 0.1  # 90% intervals');
    if (tuned) L = L.concat(tuneConfig(30, 1200, 3, 'Optuna search scored by a rolling-origin backtest (FOLDS cutoffs, HORIZON apart)'));
    L.push('', 'CALENDAR = ' + pyList(calByFreq.map(function (c) { return c[0]; }), 11));
    L.push('LAG_COLS = [f"lag_{k}" for k in LAGS] + [f"roll_mean_{w}" for w in WINDOWS] + [f"roll_std_{WINDOWS[-1]}"]');
    L.push('PAST_COLS = [f"{c}_lag{HORIZON}" for c in PAST]');
    L.push('KEY_COLS = ' + pyList(keyCols, 11));
    L.push('NUM_FEATURES = LAG_COLS + PAST_COLS + KEY_COLS + KNOWN + CALENDAR');
    L.push('CAT_FEATURES = STATIC + GROUPS');
    L.push('FEATURES = NUM_FEATURES + CAT_FEATURES');
    L.push('', boolParse(), '', '');
    L = L.concat(fcLoad(true));
    L.push('', '');
    L.push('def add_features(df):', '    """Lags, rolling windows and calendar parts. Works on history + future rows (future target = NaN)."""',
      '    df = df.sort_values(SERIES + [TIME]).copy()', '    g = df.groupby(SERIES, sort=False)',
      '    for k in LAGS:', '        df[f"lag_{k}"] = g[TARGET].shift(k)',
      '    for w in WINDOWS:  # shift(1) first: today\'s value never sees itself', '        df[f"roll_mean_{w}"] = g[TARGET].transform(lambda s: s.shift(1).rolling(w, min_periods=1).mean())',
      '    df[f"roll_std_{WINDOWS[-1]}"] = g[TARGET].transform(lambda s: s.shift(1).rolling(WINDOWS[-1], min_periods=2).std())',
      '    for c in PAST:', '        df[f"{c}_lag{HORIZON}"] = g[c].shift(HORIZON)');
    if (keyCols.length) {
      L.push('    # ★ key drivers: their change since last period (known ones) or an extra seasonal lag (past ones)');
      keyKnown.forEach(function (c) { L.push('    df[' + py(c + '_delta') + '] = df[' + py(c) + '] - g[' + py(c) + '].shift(1)'); });
      keyPast.forEach(function (c) { L.push('    df[' + py(c + '_lag' + (spec.horizon + f.season)) + '] = g[' + py(c) + '].shift(' + (spec.horizon + f.season) + ')'); });
    }
    L.push('    t = df[TIME]');
    calByFreq.forEach(function (c) { L.push('    df[' + py(c[0]) + '] = ' + c[1]); });
    L.push('    return df', '', '');
    var est = e.reg;
    if (e.cat) L.push('def make_model():', '    return ' + est, '', '');
    else {
      L.push(e.quant ? 'def make_model(alpha=0.5):' : 'def make_model():');
      if (e.nan) L.push('    numeric = "passthrough"  # early lags are NaN; the trees cope');
      else L.push('    numeric = Pipeline([("impute", SimpleImputer(strategy="median")), ' + (e.tree ? '' : '("scale", StandardScaler())') + '])');
      L.push(e.tree ? '    categorical = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1' + (m.slug === 'hgb' ? ', max_categories=250' : '') + ')' : '    categorical = OneHotEncoder(handle_unknown="ignore"' + (e.dense ? ', sparse_output=False' : '') + ')');
      L.push('    prep = ColumnTransformer([("num", numeric, NUM_FEATURES), ("cat", categorical, CAT_FEATURES)]' + (e.dense ? ', sparse_threshold=0' : '') + ')');
      L.push('    model = ' + est.replace('categorical_features=CAT_INDEX', 'categorical_features=list(range(len(NUM_FEATURES), len(FEATURES)))').replace(/\n {8}/g, '\n        '));
      L.push('    return Pipeline([("prep", prep), ("model", model)])', '', '');
    }
    if (tuned) L = L.concat(spaceFn(SPACE[m.slug]), WITH_PARAMS);
    L.push('def fit(history' + (tuned ? ', params=None' : '') + '):', '    feats = add_features(history).dropna(subset=[TARGET, "lag_1"])');
    var mk = function (a) { return tuned ? 'with_params(make_model(' + a + '), params or {})' : 'make_model(' + a + ')'; };
    if (e.quant) L.push('    X, y = feats[FEATURES], feats[TARGET]', '    return {name: ' + mk('a') + '.fit(X, y) for name, a in (("lo", ALPHA), ("mid", 0.5), ("hi", 1 - ALPHA))}');
    else L.push('    return ' + mk('') + '.fit(feats[FEATURES], feats[TARGET])');
    L.push('', '');
    L.push('def predict_rows(model, X):');
    if (e.quant) L.push('    mid, lo, hi = (model[q].predict(X) for q in ("mid", "lo", "hi"))', '    return mid, np.minimum(lo, mid), np.maximum(hi, mid)');
    else if (e.std) L.push('    mean, std = model.predict(X, return_std=True)', '    return mean, mean - 1.645 * std, mean + 1.645 * std');
    else L.push('    return model.predict(X), None, None');
    L.push('', '');
    L.push('def recursive_forecast(model, history, future):', '    """Forecast the rows of `future` one time step at a time, feeding each prediction back in as a lag."""',
      '    keep = max(LAGS + WINDOWS) + HORIZON + ' + (f.season + 1),
      '    times = np.sort(history[TIME].unique())', '    history = history[history[TIME] >= times[max(0, len(times) - keep)]]',
      '    frame = pd.concat([history, future.assign(**{TARGET: np.nan})], ignore_index=True)',
      '    frame = frame.sort_values(SERIES + [TIME]).reset_index(drop=True)', '    frame["lo"] = frame["hi"] = np.nan', '    steps = np.sort(future[TIME].unique())',
      '    for t in steps:', '        feats = add_features(frame)', '        rows = (feats[TIME] == t).to_numpy()',
      '        yhat, lo, hi = predict_rows(model, feats.loc[rows, FEATURES])', '        idx = feats.index[rows]', '        frame.loc[idx, TARGET] = yhat',
      '        if lo is not None:', '            frame.loc[idx, "lo"], frame.loc[idx, "hi"] = lo, hi',
      '    return frame[frame[TIME].isin(steps)].rename(columns={TARGET: "forecast"})', '', '');
    if (tuned) {
      L.push('def backtest(params, data):', '    """Rolling origin: for each of FOLDS cutoffs, fit on everything before it and forecast the next HORIZON',
        '    periods recursively, exactly as in production. Returns the mean absolute error over all folds."""',
        '    times = np.sort(data[TIME].unique())', '    errors = []', '    for k in range(FOLDS, 0, -1):',
        '        start = len(times) - k * HORIZON', '        if start <= max(LAGS + WINDOWS):', '            continue  # not enough history before this cutoff',
        '        hist = data[data[TIME] < times[start]]', '        fut = data[(data[TIME] >= times[start]) & (data[TIME] <= times[start + HORIZON - 1])]',
        '        fc = recursive_forecast(fit(hist, params), hist, fut.drop(columns=[TARGET]))',
        '        res = fut.merge(fc[SERIES + [TIME, "forecast"]], on=SERIES + [TIME])', '        errors.append(np.nanmean(np.abs(res[TARGET] - res["forecast"])))',
        '    return float(np.mean(errors)) if errors else float("inf")', '', '',
        'def tune(history):', '    """Optuna on the training history only; the final holdout stays unseen."""', '',
        '    def objective(trial):', '        return backtest(search_space(trial), history)', '');
      L = L.concat(studyLines('minimize', 'backtest MAE'), ['', '']);
    }
    L = L.concat(rp.body);
    L.push('def main():', '    df = load(DATA).dropna(subset=[TARGET])', '    times = np.sort(df[TIME].unique())',
      '    cutoff = times[-HORIZON]', '    train, test = df[df[TIME] < cutoff], df[df[TIME] >= cutoff]',
      '    print(f"{len(df):,} rows, {df.groupby(SERIES).ngroups} series, holdout from {pd.Timestamp(cutoff).date()}")');
    if (tuned) L.push('    params = {}', '    if TUNE:', '        print(f"\\nTuning ({FOLDS} backtest folds, up to {TUNE_TRIALS} trials):")', '        params = tune(train)');
    L.push('    ' + (pin ? 'left = ' : '') + 'race(train' + (tuned ? ', params' : '') + ')  # the baseline comes first');
    L.push('    model = fit(train' + (tuned ? ', params' : '') + ')', '    fc = recursive_forecast(model, train, test.drop(columns=[TARGET]))',
      '    res = test.merge(fc[SERIES + [TIME, "forecast", "lo", "hi"]], on=SERIES + [TIME])', '    table = []',
      '    for key, s in res.groupby(SERIES, sort=False):', '        hist = rows_of(train, key)[TARGET].to_numpy(float)', '        y, f = s[TARGET].to_numpy(float), s["forecast"].to_numpy(float)',
      '        row = scores(y, f, seasonal_naive(hist, len(y)), hist)');
    if (ivals && !conformal) L.push('        row["coverage"] = np.mean((y >= s["lo"]) & (y <= s["hi"]))');
    L.push('        table.append(row)', '    report(table)');
    if (pin) L.push('    # one side costs more, so every forecast moves to the cheaper side; the size comes from the race, not from the holdout',
      '    shift = float(np.nanquantile(left, COST_UNDER / (COST_UNDER + COST_OVER))) if len(left) else 0.0', '    y, f = res[TARGET].to_numpy(float), res["forecast"].to_numpy(float)',
      '    print(f"  cost per row       {miss_of(y, f + shift):,.4f}   (without the shift: {miss_of(y, f):,.4f})")', '    print(f"  shift              {shift:+,.4f}   (added to every forecast, because one side costs more)")');
    if (conformal) L.push('    # split conformal: |error| quantile on the holdout becomes the ± band', '    err = np.abs(res[TARGET] - res["forecast"]).dropna()',
      '    q = float(np.quantile(err, min(1.0, (1 - ALPHA) * (len(err) + 1) / len(err))))', '    print(f"  {1 - ALPHA:.0%} interval: forecast +/- {q:,.4f}")');
    L.push('', '    final = fit(df' + (tuned ? ', params' : '') + ')  # refit on everything, including the holdout');
    L.push('    joblib.dump({"model": final' + (conformal ? ', "conformal_q": q' : '') + (pin ? ', "shift": shift' : '') + (tuned ? ', "params": params' : '') + '}, "model.joblib")');
    L.push('    print("\\nSaved model.joblib. Next: python predict.py")', '', '', 'if __name__ == "__main__":', '    main()', '');
    var P = ['"""Forecast the next HORIZON periods of every series.', '', '    python predict.py [history.csv] [future.csv]', '',
      'history.csv  recent rows in the training format (default: ' + spec.file + '); at least ' + (Math.max.apply(null, f.lags.concat(f.wins)) + 1) + ' periods per series.',
      'future.csv   optional: the forecast rows with ' + [d.time].concat(d.groups, d.known, d.cat).join(', ') + '.', '"""',
      'import sys', '', 'import joblib', 'import numpy as np', 'import pandas as pd', '',
      'from train import DATA, GROUPS, SERIES, TIME, load, make_future, recursive_forecast', '', '',
      'def main(history_path=DATA, future_path=None, out="forecast.csv"):', '    bundle = joblib.load("model.joblib")', '    history = load(history_path)',
      '    future = make_future(history, load(future_path) if future_path else None)', '    fc = recursive_forecast(bundle["model"], history, future)',
      '    cols = SERIES + [TIME, "forecast"]' + (ivals ? ' + ["lo", "hi"]' : '')];
    if (conformal) P.push('    q = bundle["conformal_q"]', '    fc["lo"], fc["hi"] = fc["forecast"] - q, fc["forecast"] + q');
    if (pin) P.push('    fc["forecast"] += bundle["shift"]  # moved to the side where a miss costs less');
    P.push('    result = fc[cols] if GROUPS else fc[cols].drop(columns=["_series"])', '    result.to_csv(out, index=False)',
      '    print(f"Wrote {len(result):,} forecasts to {out}")', '', '', 'if __name__ == "__main__":', '    main(*sys.argv[1:3])', '');
    return { train: L.join('\n'), predict: P.join('\n'), requirements: req(m, ['joblib>=1.3', 'scikit-learn>=1.4'], tuned) };
  }

  /* ---------- templates: classical per-series models (refit at forecast time) */
  var FIT = {
    naive: { imp: [], params: '{}', body: ['    y = hist[TARGET].to_numpy(float)', '    h = len(fut)', '    yhat = seasonal_naive(y, h)',
      '    m = SEASON if len(y) > SEASON else 1', '    e = y[m:] - y[:-m]  # in-sample seasonal-naive errors',
      '    q = np.nanquantile(np.abs(e), 1 - ALPHA) if len(e) else np.nan', '    width = q * np.sqrt(np.arange(h) // m + 1)  # wider each season further out',
      '    return yhat, yhat - width, yhat + width'] },
    arima: { imp: ['from statsmodels.tsa.statespace.sarimax import SARIMAX'], params: '{"order": (1, 1, 1), "seasonal": True}  # (p,d,q) and a (1,1,1)m seasonal part', body: [
      '    p = dict(PARAMS, **(params or {}))', '    y = hist[TARGET].to_numpy(float)', '    X = hist[KNOWN].ffill().fillna(0).to_numpy(float) if KNOWN else None',
      '    Xf = fut[KNOWN].ffill().fillna(0).to_numpy(float) if KNOWN else None',
      '    seasonal = (1, 1, 1, SEASON) if p["seasonal"] and SEASON > 1 and len(y) >= 3 * SEASON else (0, 0, 0, 0)',
      '    res = SARIMAX(y, exog=X, order=tuple(p["order"]), seasonal_order=seasonal,', '                  enforce_stationarity=False, enforce_invertibility=False).fit(disp=False)',
      '    fc = res.get_forecast(steps=len(fut), exog=Xf)', '    ci = np.asarray(fc.conf_int(alpha=ALPHA))', '    return np.asarray(fc.predicted_mean), ci[:, 0], ci[:, 1]'] },
    ets: { imp: ['from statsmodels.tsa.exponential_smoothing.ets import ETSModel'], params: '{"trend": "add", "damped": True, "seasonal": "add"}', body: [
      '    p = dict(PARAMS, **(params or {}))', '    y = pd.Series(hist[TARGET].to_numpy(float)).interpolate().bfill()  # a Series: ETS predictions need an index',
      '    seasonal = p["seasonal"] if SEASON > 1 and len(y) >= 2 * SEASON else None',
      '    if seasonal == "mul" and y.min() <= 0:', '        seasonal = "add"  # multiplicative seasonality needs positive values',
      '    res = ETSModel(y, error="add", trend=p["trend"], damped_trend=bool(p["damped"] and p["trend"]), seasonal=seasonal,', '                   seasonal_periods=SEASON if seasonal else None).fit(disp=False)',
      '    sf = res.get_prediction(start=len(y), end=len(y) + len(fut) - 1).summary_frame(alpha=ALPHA)',
      '    return sf["mean"].to_numpy(), sf["pi_lower"].to_numpy(), sf["pi_upper"].to_numpy()'] },
    theta: { imp: ['from statsmodels.tsa.forecasting.theta import ThetaModel'], params: '{"theta": 2.0}  # 2 = the classic Theta method', body: [
      '    p = dict(PARAMS, **(params or {}))', '    y = pd.Series(hist[TARGET].to_numpy(float)).interpolate().bfill().to_numpy()',
      '    period = SEASON if SEASON > 1 and len(y) >= 2 * SEASON else 1',
      '    res = ThetaModel(y, period=period, deseasonalize=period > 1).fit()', '    h = len(fut)',
      '    pi = res.prediction_intervals(h, theta=p["theta"], alpha=ALPHA)', '    return np.asarray(res.forecast(h, theta=p["theta"])), pi["lower"].to_numpy(), pi["upper"].to_numpy()'] },
    prophet: { imp: ['import logging', '', 'from prophet import Prophet', '', 'logging.getLogger("cmdstanpy").setLevel(logging.WARNING)'],
      params: '{"changepoint_prior_scale": 0.05, "seasonality_prior_scale": 10.0, "seasonality_mode": "additive"}', body: [
      '    p = dict(PARAMS, **(params or {}))', '    d = pd.DataFrame({"ds": hist[TIME].to_numpy(), "y": hist[TARGET].to_numpy(float)})',
      '    model = Prophet(interval_width=1 - ALPHA, daily_seasonality=FREQ == "h", **p)',
      '    for c in KNOWN:  # known-ahead drivers become extra regressors', '        model.add_regressor(c)', '        d[c] = hist[c].ffill().fillna(0).to_numpy(float)',
      '    model.fit(d)', '    f = pd.DataFrame({"ds": fut[TIME].to_numpy()})', '    for c in KNOWN:', '        f[c] = fut[c].ffill().fillna(0).to_numpy(float)',
      '    pr = model.predict(f)', '    return pr["yhat"].to_numpy(), pr["yhat_lower"].to_numpy(), pr["yhat_upper"].to_numpy()'] },
    var: { imp: ['from statsmodels.tsa.api import VAR'], params: '{"maxlags": None}  # None = choose by AIC, up to one season', body: [
      '    p = dict(PARAMS, **(params or {}))', '    data = hist[[TARGET] + OTHERS].astype(float).interpolate().bfill()',
      '    diff = data.diff().dropna()  # VAR wants stationary inputs, so it models the changes',
      '    maxlags = max(1, min(p["maxlags"] or SEASON, len(diff) // 10))', '    res = VAR(diff.to_numpy()).fit(maxlags=maxlags, ic=None if p["maxlags"] else "aic")',
      '    if res.k_ar == 0:', '        res = VAR(diff.to_numpy()).fit(1)',
      '    mean, lo, hi = res.forecast_interval(diff.to_numpy()[-res.k_ar:], steps=len(fut), alpha=ALPHA)',
      '    yhat = data[TARGET].iloc[-1] + np.cumsum(mean[:, 0])  # undo the differencing',
      '    half = np.sqrt(np.cumsum(((hi[:, 0] - lo[:, 0]) / 2) ** 2))  # widths add in quadrature (independent steps)',
      '    return yhat, yhat - half, yhat + half'] }
  };
  function genStat(spec, m, d, title) {
    var F = FIT[m.slug] || FIT.naive, others = d.num.concat(d.bool);
    var usesKnown = m.slug === 'arima' || m.slug === 'prophet', tuned = spec.tune && RI.tunable(spec, m);
    var L = [header(spec, m, d, title, ['', 'One model per series. Classical models are cheap to fit, so predict.py refits on the latest', 'history every time you forecast: no stale model file to manage.', '',
      'Run:', '    pip install -r requirements.txt', '    python train.py                         # ' + (tuned ? 'tunes by backtest (-> params.json), then ' : '') + 'scores the last HORIZON periods of every series',
      '    python predict.py [history.csv] [future.csv]   # refit + forecast -> forecast.csv'])];
    L.push('import ' + (tuned ? 'json' : 'warnings'));
    if (tuned) L.push('import warnings');
    L.push('', 'import numpy as np');
    if (tuned) L.push('import optuna');
    L.push('import pandas as pd');
    if (F.imp.length) L.push(F.imp.join('\n'));
    L.push('', 'warnings.filterwarnings("ignore")', '');
    L = L.concat(fcConfig(spec, d, m, [
      'KNOWN = ' + (usesKnown ? pyList(d.known, 8) + '  # known-ahead drivers: exogenous regressors' : '[]  # ' + m.name + ' is univariate' + (d.known.length ? ': ' + d.known.join(', ') + ' not used' : '')),
      'PAST = []', 'BOOLEAN = ' + pyList(d.bool.filter(function (b) { return usesKnown && d.known.indexOf(b) >= 0 || m.slug === 'var'; }), 10),
      m.slug === 'var' ? 'OTHERS = ' + pyList(others, 9) + '  # modelled jointly with the target' : null,
      'SERIES = GROUPS or ["_series"]', 'ALPHA = 0.1  # 90% intervals', 'PARAMS = ' + F.params + (tuned ? '' : '')].filter(Boolean)));
    if (tuned) L = L.concat(['SEED = 42'], tuneConfig(25, 1200, 3, 'Optuna search scored by a rolling-origin backtest (mean MASE)'));
    var rp = m.slug === 'naive' ? null : fcRace(spec, { need: 'max(2 * SEASON, 8)', tuned: tuned });
    if (rp) L = L.concat(rp.config);
    L.push('', boolParse(), '', '');
    L = L.concat(fcLoad(false).map(function (l) { return m.slug === 'var' ? l.replace('for c in KNOWN + PAST:', 'for c in KNOWN + PAST + OTHERS:') : l; }));
    L.push('', '', 'def fit_forecast(hist, fut, params=None):', '    """Fit ' + m.name + ' on one series\' history and forecast the rows of `fut`. Returns (yhat, lo, hi)."""');
    L = L.concat(F.body);
    if (tuned) {
      L.push('', '');
      L = L.concat(spaceFn(SPACE[m.slug]));
      L.push('def backtest(params, df):', '    """Mean MASE over FOLDS rolling origins per series. The last HORIZON periods (the final holdout) are left out."""',
        '    errors = []', '    for _, s in df.groupby(SERIES, sort=False):', '        s = s.dropna(subset=[TARGET]).iloc[:-HORIZON]', '        for k in range(FOLDS, 0, -1):',
        '            end = len(s) - (k - 1) * HORIZON', '            hist, test = s.iloc[:end - HORIZON], s.iloc[end - HORIZON:end]',
        '            if len(hist) <= max(2 * SEASON, 8):', '                continue', '            yhat, _, _ = fit_forecast(hist, test, params)',
        '            y, h = test[TARGET].to_numpy(float), hist[TARGET].to_numpy(float)',
        '            errors.append(scores(y, np.asarray(yhat, float), seasonal_naive(h, len(y)), h)["mase"])',
        '    return float(np.nanmean(errors)) if errors else float("inf")', '', '',
        'def tune(df):', '    """Optuna over the settings above; the best ones go to params.json for predict.py."""', '',
        '    def objective(trial):', '        try:', '            return backtest(search_space(trial), df)', '        except Exception:  # e.g. an order that will not fit', '            return float("inf")', '');
      L = L.concat(studyLines('minimize', 'backtest MASE').slice(0, -1), ['    with open("params.json", "w") as fh:', '        json.dump(best, fh)', '    return best']);
    }
    if (rp) L = L.concat(['', ''], rp.body.slice(0, -2));
    L.push('', '', 'def main():', '    df = load(DATA)');
    if (tuned) L.push('    params = PARAMS', '    if TUNE:', '        print(f"Tuning ({FOLDS} backtest folds per series, up to {TUNE_TRIALS} trials):")', '        params = tune(df)');
    if (rp) L.push('    history = df.dropna(subset=[TARGET])', '    race(history[history[TIME] < np.sort(history[TIME].unique())[-HORIZON:][0]]' + (tuned ? ', params' : '') + ')  # the baseline comes first');
    L.push('    table, skipped = [], 0', '    for key, s in df.groupby(SERIES, sort=False):',
      '        s = s.dropna(subset=[TARGET]) if s[TARGET].notna().sum() > HORIZON else s', '        if len(s) <= HORIZON + max(2 * SEASON, 8):', '            skipped += 1', '            continue',
      '        hist, test = s.iloc[:-HORIZON], s.iloc[-HORIZON:]', '        yhat, lo, hi = fit_forecast(hist, test' + (tuned ? ', params' : '') + ')', '        y, h = test[TARGET].to_numpy(float), hist[TARGET].to_numpy(float)',
      '        row = scores(y, np.asarray(yhat, float), seasonal_naive(h, len(y)), h)', '        row["coverage"] = np.mean((y >= lo) & (y <= hi))', '        table.append(row)',
      '    if skipped:', '        print(f"skipped {skipped} series that are too short to score")', '    if not table:', '        raise SystemExit("No series is long enough: lower HORIZON or add history.")',
      '    report(table).to_csv("evaluation.csv", index=False)', '    print("\\nPer-series scores in evaluation.csv. Next: python predict.py")', '', '',
      'if __name__ == "__main__":', '    main()', '');
    var P = ['"""Refit on the latest history and forecast the next HORIZON periods of every series.', '', '    python predict.py [history.csv] [future.csv]', '',
      usesKnown && d.known.length ? 'future.csv: optional rows for the forecast period with ' + [d.time].concat(d.groups, d.known).join(', ') + '.' : 'future.csv: optional; by default the next HORIZON timestamps are generated.', '"""',
      'import sys'].concat(tuned ? ['import json', 'import os'] : []).concat(['', 'import numpy as np', 'import pandas as pd', '', 'from train import DATA, GROUPS, PARAMS, SERIES, TARGET, TIME, fit_forecast, load, make_future, rows_of', '', '',
      'def main(history_path=DATA, future_path=None, out="forecast.csv"):', '    history = load(history_path)']);
    if (tuned) P.push('    params = PARAMS', '    if os.path.exists("params.json"):  # written by the tuning in train.py', '        with open("params.json") as fh:', '            params = json.load(fh)');
    P.push('    future = make_future(history, load(future_path) if future_path else None)', '    parts = []',
      '    for key, s in history.groupby(SERIES, sort=False):', '        fut = rows_of(future, key).sort_values(TIME)', '        yhat, lo, hi = fit_forecast(s.dropna(subset=[TARGET]), fut' + (tuned ? ', params' : '') + ')',
      '        parts.append(fut[SERIES + [TIME]].assign(forecast=yhat, lo=lo, hi=hi))', '    result = pd.concat(parts, ignore_index=True)',
      '    if not GROUPS:', '        result = result.drop(columns=["_series"])', '    result.to_csv(out, index=False)', '    print(f"Wrote {len(result):,} forecasts to {out}")', '', '',
      'if __name__ == "__main__":', '    main(*sys.argv[1:3])', '');
    return { train: L.join('\n'), predict: P.join('\n'), requirements: req(m, null, tuned) };
  }

  /* ---------- template: PyTorch sequence models. Net(n_in, n_fut, hidden) maps (past window, known future) -> HORIZON values
     (or HORIZON x QUANTILES for the nets in QNETS). */
  var HEAD = '        self.head = nn.Sequential(nn.Linear(hidden + n_fut * HORIZON, hidden), nn.ReLU(), nn.Linear(hidden, HORIZON))';
  var NETS = {
    lstm: ['class Net(nn.Module):', '    """LSTM encoder over the lookback window + an MLP head that also sees the known future."""',
      '    def __init__(self, n_in, n_fut, hidden=HIDDEN):', '        super().__init__()', '        self.rnn = nn.LSTM(n_in, hidden, num_layers=2, batch_first=True, dropout=0.1)', HEAD, '',
      '    def forward(self, x, xf):', '        out, _ = self.rnn(x)', '        return self.head(torch.cat([out[:, -1], xf.flatten(1)], dim=1))'],
    gru: ['class Net(nn.Module):', '    """GRU encoder over the lookback window + an MLP head that also sees the known future."""',
      '    def __init__(self, n_in, n_fut, hidden=HIDDEN):', '        super().__init__()', '        self.rnn = nn.GRU(n_in, hidden, num_layers=2, batch_first=True, dropout=0.1)', HEAD, '',
      '    def forward(self, x, xf):', '        out, _ = self.rnn(x)', '        return self.head(torch.cat([out[:, -1], xf.flatten(1)], dim=1))'],
    tcn: ['class CausalBlock(nn.Module):', '    """Two dilated causal convolutions with a residual connection (pad on the left only: no peeking)."""',
      '    def __init__(self, c_in, c_out, k, dilation):', '        super().__init__()', '        self.pad = (k - 1) * dilation',
      '        self.conv1 = nn.Conv1d(c_in, c_out, k, dilation=dilation)', '        self.conv2 = nn.Conv1d(c_out, c_out, k, dilation=dilation)',
      '        self.skip = nn.Conv1d(c_in, c_out, 1) if c_in != c_out else nn.Identity()', '        self.drop = nn.Dropout(0.1)', '',
      '    def forward(self, x):', '        h = self.drop(torch.relu(self.conv1(nn.functional.pad(x, (self.pad, 0)))))',
      '        h = self.drop(torch.relu(self.conv2(nn.functional.pad(h, (self.pad, 0)))))', '        return torch.relu(h + self.skip(x))', '', '',
      'class Net(nn.Module):', '    """TCN: receptive field = 1 + 2 * (k - 1) * (2**LEVELS - 1) steps."""', '    LEVELS = 5', '',
      '    def __init__(self, n_in, n_fut, hidden=HIDDEN):', '        super().__init__()',
      '        self.tcn = nn.Sequential(*[CausalBlock(n_in if i == 0 else hidden, hidden, 3, 2 ** i) for i in range(self.LEVELS)])', HEAD, '',
      '    def forward(self, x, xf):', '        h = self.tcn(x.transpose(1, 2))[:, :, -1]', '        return self.head(torch.cat([h, xf.flatten(1)], dim=1))'],
    transformer: ['class Net(nn.Module):', '    """Transformer encoder with learned positions; the last token summarises the window."""',
      '    def __init__(self, n_in, n_fut, hidden=HIDDEN):', '        super().__init__()', '        self.inp = nn.Linear(n_in, hidden)', '        self.pos = nn.Parameter(torch.zeros(1, LOOKBACK, hidden))',
      '        layer = nn.TransformerEncoderLayer(hidden, nhead=4, dim_feedforward=2 * hidden, dropout=0.1, batch_first=True)',
      '        self.enc = nn.TransformerEncoder(layer, num_layers=2)', HEAD, '',
      '    def forward(self, x, xf):', '        h = self.enc(self.inp(x) + self.pos[:, -x.shape[1]:])[:, -1]', '        return self.head(torch.cat([h, xf.flatten(1)], dim=1))'],
    nbeats: ['class Block(nn.Module):', '    """One N-BEATS block: four fully connected layers, then a backcast (what it explains) and a partial forecast."""',
      '    def __init__(self, n_ctx, width):', '        super().__init__()',
      '        layers = []', '        for i in range(4):', '            layers += [nn.Linear(LOOKBACK + n_ctx if i == 0 else width, width), nn.ReLU()]',
      '        self.fc = nn.Sequential(*layers)', '        self.back = nn.Linear(width, LOOKBACK)', '        self.fore = nn.Linear(width, HORIZON)', '',
      '    def forward(self, x, ctx):', '        h = self.fc(torch.cat([x, ctx], dim=1))', '        return self.back(h), self.fore(h)', '', '',
      'class Net(nn.Module):', '    """N-BEATS with generic blocks, doubly residual. The target window is the residual stream; past drivers,',
      '    calendar and the known future enter every block as extra context (the NBEATSx idea)."""', '    BLOCKS = 6', '',
      '    def __init__(self, n_in, n_fut, hidden=HIDDEN):', '        super().__init__()', '        n_ctx = (n_in - 1) * LOOKBACK + n_fut * HORIZON',
      '        self.blocks = nn.ModuleList([Block(n_ctx, 4 * hidden) for _ in range(self.BLOCKS)])', '',
      '    def forward(self, x, xf):', '        resid = x[:, :, 0]  # the scaled target window', '        ctx = torch.cat([x[:, :, 1:].flatten(1), xf.flatten(1)], dim=1)',
      '        out = 0', '        for block in self.blocks:', '            back, fore = block(resid, ctx)', '            resid = resid - back  # the next block sees what is still unexplained',
      '            out = out + fore', '        return out'],
    tft: ['class GRN(nn.Module):', '    """Gated residual network: LayerNorm(skip(a) + GLU(W1 ELU(W2 a)))."""',
      '    def __init__(self, d_in, d, d_out=None):', '        super().__init__()', '        d_out = d_out or d',
      '        self.skip = nn.Linear(d_in, d_out) if d_in != d_out else nn.Identity()', '        self.fc1, self.fc2 = nn.Linear(d_in, d), nn.Linear(d, 2 * d_out)',
      '        self.drop, self.norm = nn.Dropout(0.1), nn.LayerNorm(d_out)', '',
      '    def forward(self, a):', '        h = self.fc2(self.drop(nn.functional.elu(self.fc1(a))))', '        return self.norm(self.skip(a) + nn.functional.glu(h, dim=-1))', '', '',
      'class VariableSelection(nn.Module):', '    """Embeds every input variable, weighs them with a softmax computed from all of them (the weights are',
      '    variable importances), and returns the weighted sum."""',
      '    def __init__(self, n_vars, d):', '        super().__init__()', '        self.embed = nn.ModuleList([nn.Linear(1, d) for _ in range(n_vars)])',
      '        self.weights = GRN(n_vars * d, d, n_vars)', '        self.vars = nn.ModuleList([GRN(d, d) for _ in range(n_vars)])', '',
      '    def forward(self, x):', '        e = [emb(x[..., i:i + 1]) for i, emb in enumerate(self.embed)]',
      '        w = torch.softmax(self.weights(torch.cat(e, dim=-1)), dim=-1)', '        v = torch.stack([g(ei) for g, ei in zip(self.vars, e)], dim=-1)',
      '        return (v * w.unsqueeze(-2)).sum(-1), w', '', '',
      'class InterpretableAttention(nn.Module):', '    """Multi-head attention whose heads share one value projection, so the averaged weights stay readable."""',
      '    def __init__(self, d, heads=4):', '        super().__init__()', '        dk = max(d // heads, 1)',
      '        self.q = nn.ModuleList([nn.Linear(d, dk) for _ in range(heads)])', '        self.k = nn.ModuleList([nn.Linear(d, dk) for _ in range(heads)])',
      '        self.v, self.out, self.scale = nn.Linear(d, d), nn.Linear(d, d), dk ** -0.5', '',
      '    def forward(self, x, mask):', '        att = torch.stack([torch.softmax(q(x) @ k(x).transpose(1, 2) * self.scale + mask, dim=-1)',
      '                           for q, k in zip(self.q, self.k)]).mean(0)', '        return self.out(att @ self.v(x)), att', '', '',
      'class Net(nn.Module):', '    """A compact Temporal Fusion Transformer (Lim et al., 2021): variable selection, an LSTM encoder-decoder,',
      '    interpretable attention and quantile outputs. (Static covariates are left out in this listing.)"""', '',
      '    def __init__(self, n_in, n_fut, hidden=HIDDEN):', '        super().__init__()',
      '        self.sel_past, self.sel_fut = VariableSelection(n_in, hidden), VariableSelection(max(n_fut, 1), hidden)',
      '        self.enc = nn.LSTM(hidden, hidden, batch_first=True)', '        self.dec = nn.LSTM(hidden, hidden, batch_first=True)',
      '        self.gate1, self.norm1 = nn.Linear(hidden, 2 * hidden), nn.LayerNorm(hidden)', '        self.enrich = GRN(hidden, hidden)',
      '        self.attn = InterpretableAttention(hidden)', '        self.gate2, self.norm2 = nn.Linear(hidden, 2 * hidden), nn.LayerNorm(hidden)',
      '        self.ff = GRN(hidden, hidden)', '        self.gate3, self.norm3 = nn.Linear(hidden, 2 * hidden), nn.LayerNorm(hidden)',
      '        self.head = nn.Linear(hidden, len(QUANTILES))', '',
      '    def forward(self, x, xf):', '        if xf.shape[-1] == 0:  # nothing known ahead: the decoder reads a constant',
      '            xf = torch.zeros(*xf.shape[:2], 1, device=x.device)', '        past, _ = self.sel_past(x)', '        fut, _ = self.sel_fut(xf)',
      '        h_enc, state = self.enc(past)', '        h_dec, _ = self.dec(fut, state)', '        glu = nn.functional.glu',
      '        h = self.norm1(torch.cat([past, fut], dim=1) + glu(self.gate1(torch.cat([h_enc, h_dec], dim=1)), dim=-1))',
      '        e = self.enrich(h)', '        n = e.shape[1]', '        mask = torch.triu(torch.full((n, n), float("-inf"), device=x.device), 1)  # causal: no looking ahead',
      '        a, _ = self.attn(e, mask)', '        h2 = self.norm2(e + glu(self.gate2(a), dim=-1))',
      '        out = self.norm3(h + glu(self.gate3(self.ff(h2)), dim=-1))', '        return self.head(out[:, -xf.shape[1]:])  # (batch, HORIZON, quantiles)']
  };
  var QNETS = { tft: true };
  function genTorch(spec, m, d, title) {
    var f = RI.FREQ[spec.freq], quant = !!QNETS[m.slug], tuned = spec.tune && RI.tunable(spec, m);
    var cal = { H: ['np.sin(2 * np.pi * t.dt.hour / 24)', 'np.cos(2 * np.pi * t.dt.hour / 24)', 'np.sin(2 * np.pi * t.dt.dayofweek / 7)', 'np.cos(2 * np.pi * t.dt.dayofweek / 7)'],
      D: ['np.sin(2 * np.pi * t.dt.dayofweek / 7)', 'np.cos(2 * np.pi * t.dt.dayofweek / 7)', 'np.sin(2 * np.pi * t.dt.dayofyear / 365.25)', 'np.cos(2 * np.pi * t.dt.dayofyear / 365.25)'],
      W: ['np.sin(2 * np.pi * t.dt.isocalendar().week.astype(int) / 52.18)', 'np.cos(2 * np.pi * t.dt.isocalendar().week.astype(int) / 52.18)'],
      M: ['np.sin(2 * np.pi * t.dt.month / 12)', 'np.cos(2 * np.pi * t.dt.month / 12)'], Q: ['np.sin(2 * np.pi * t.dt.quarter / 4)', 'np.cos(2 * np.pi * t.dt.quarter / 4)'], Y: [] }[spec.freq];
    var L = [header(spec, m, d, title, ['', 'A global sequence model: it reads the last LOOKBACK steps of every series (target, drivers, calendar)',
      'and outputs all HORIZON future values at once' + (quant ? ' (three quantiles each)' : '') + ', also seeing the known-ahead drivers for those steps.', '',
      'Run:', '    pip install -r requirements.txt', '    python train.py                         # ' + (tuned ? 'tunes, ' : '') + 'trains, scores the last HORIZON periods, saves model.pt + model.joblib',
      '    python predict.py [history.csv] [future.csv]   # next HORIZON periods -> forecast.csv', '', 'A GPU helps a lot; on CPU, lower EPOCHS or HIDDEN first.'])];
    L.push('import copy', 'import warnings', '', 'import joblib', 'import numpy as np');
    if (tuned) L.push('import optuna');
    L.push('import pandas as pd', 'import torch', 'from numpy.lib.stride_tricks import sliding_window_view', 'from torch import nn', '', 'warnings.filterwarnings("ignore")', '');
    L = L.concat(fcConfig(spec, d, m, [
      'KNOWN = ' + pyList(d.known, 8) + '  # known in advance: fed for the past AND the forecast steps',
      'PAST = ' + pyList(d.past, 7) + '  # only known afterwards: fed for the past steps only',
      'BOOLEAN = ' + pyList(d.bool, 10), 'SERIES = GROUPS or ["_series"]',
      'LOOKBACK = ' + f.look + '  # steps the network reads (' + Math.round(f.look / Math.max(f.season, 1)) + ' seasons)',
      'HIDDEN = 64', 'EPOCHS = 40', 'BATCH = 256', 'LR = 1e-3', 'PATIENCE = 6  # early stopping',
      quant ? 'QUANTILES = [0.1, 0.5, 0.9]  # the network outputs these quantiles of every future step (an 80% band)' : 'ALPHA = 0.1  # 90% conformal intervals',
      'REFIT = True  # retrain on all data after scoring (doubles the time; set False to keep the scored model)',
      'SEED = 42', 'DEVICE = "cuda" if torch.cuda.is_available() else "cpu"']));
    if (quant) L.push('ALPHA = 0.2  # for the coverage report: the P10-P90 band should hold about 80%');
    if (tuned) L = L.concat(tuneConfig(12, 3600, 0, 'Optuna over the network size and learning rate first'), ['TUNE_EPOCHS = 12  # shorter training per trial']);
    if (d.cat.length || d.txt.length) L.push('# not used by the network: ' + d.cat.concat(d.txt).join(', ') + ' (add embeddings if they matter)');
    L.push('', boolParse(), '', '');
    L = L.concat(fcLoad(false));
    L.push('', '', 'def calendar(t):', '    """Cyclic calendar features (sin/cos), no scaling needed."""');
    if (cal.length) L.push('    t = pd.Series(pd.to_datetime(t)).reset_index(drop=True)', '    return np.column_stack([', '        ' + cal.join(',\n        ') + ',', '    ]).astype(np.float32)');
    else L.push('    return np.zeros((len(t), 0), dtype=np.float32)');
    L.push('', '', 'def fit_scaler(df):', '    """Mean/sd for the drivers, from training rows only."""',
      '    sc = {}', '    for name, cols in (("known", KNOWN), ("past", PAST)):', '        x = df[cols].to_numpy(float) if cols else np.zeros((len(df), 0))',
      '        sc[name] = (np.nanmean(x, 0) if cols else x[:0].sum(0), (np.nanstd(x, 0) + 1e-6) if cols else x[:0].sum(0))', '    return sc', '', '',
      'def arrays(s, sc, stats):', '    """One series -> (past inputs per step, future inputs per step, scaled target)."""', '    mu, sd = stats',
      '    y = ((s[TARGET].to_numpy(float) if TARGET in s else np.full(len(s), np.nan)) - mu) / sd',
      '    known = (s.reindex(columns=KNOWN).to_numpy(float) - sc["known"][0]) / sc["known"][1] if KNOWN else np.zeros((len(s), 0))',
      '    past = (s.reindex(columns=PAST).to_numpy(float) - sc["past"][0]) / sc["past"][1] if PAST else np.zeros((len(s), 0))  # future rows: NaN -> 0',
      '    cal = calendar(s[TIME])', '    xp = np.nan_to_num(np.column_stack([np.nan_to_num(y)[:, None], past, known, cal])).astype(np.float32)',
      '    xf = np.nan_to_num(np.column_stack([known, cal])).astype(np.float32).reshape(len(s), -1)', '    return xp, xf, y.astype(np.float32)', '', '',
      'def series_stats(df):', '    return {key_of(k): (float(np.nanmean(s[TARGET])), float(np.nanstd(s[TARGET]) or 1.0)) for k, s in df.groupby(SERIES, sort=False)}', '', '',
      'def build(df, sc, stats):', '    """All training windows: LOOKBACK steps in, HORIZON steps out."""', '    X, F, Y, E = [], [], [], []',
      '    for key, s in df.groupby(SERIES, sort=False):', '        xp, xf, y = arrays(s, sc, stats[key_of(key)])', '        n = len(s) - LOOKBACK - HORIZON + 1',
      '        if n <= 0:', '            continue', '        X.append(sliding_window_view(xp, LOOKBACK, axis=0)[:n].transpose(0, 2, 1))',
      '        F.append(sliding_window_view(xf, HORIZON, axis=0)[LOOKBACK:LOOKBACK + n].transpose(0, 2, 1))',
      '        Y.append(sliding_window_view(y, HORIZON)[LOOKBACK:LOOKBACK + n])', '        E.append(s[TIME].to_numpy()[LOOKBACK:LOOKBACK + n])',
      '    if not X:', '        raise SystemExit(f"Series are too short: need at least LOOKBACK + HORIZON = {LOOKBACK + HORIZON} rows.")',
      '    X, F, Y, E = (np.concatenate(a) for a in (X, F, Y, E))', '    ok = ~np.isnan(Y).any(1)', '    return X[ok], F[ok], Y[ok], E[ok]', '', '');
    L = L.concat(NETS[m.slug]);
    L.push('', '');
    if (quant) L.push('def pinball(pred, y):', '    """Quantile (pinball) loss averaged over QUANTILES. pred: (batch, h, q), y: (batch, h)."""',
      '    q = torch.tensor(QUANTILES, device=pred.device)', '    e = y.unsqueeze(-1) - pred', '    return torch.maximum(q * e, (q - 1) * e).mean()', '', '');
    L.push('def batches(n, size, shuffle):', '    idx = np.random.permutation(n) if shuffle else np.arange(n)', '    for b in range(0, n, size):', '        yield torch.from_numpy(idx[b:b + size])', '', '',
      'def train_net(X, F, Y, E, hidden=HIDDEN, lr=LR, epochs=EPOCHS, verbose=True):', '    """AdamW + ' + (quant ? 'pinball' : 'Huber') + ' loss; the latest 10% of windows (by time) is the early-stopping set."""',
      '    torch.manual_seed(SEED)', '    np.random.seed(SEED)', '    order = np.argsort(E, kind="stable")', '    cut = int(len(order) * 0.9)', '    tr, va = order[:cut], order[cut:]',
      '    if len(va) == 0:', '        va = tr[-1:]',
      '    X, F, Y = (torch.from_numpy(np.ascontiguousarray(a)) for a in (X, F, Y))',
      '    net = Net(X.shape[2], F.shape[2], hidden).to(DEVICE)', '    opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=1e-4)', '    loss_fn = ' + (quant ? 'pinball' : 'nn.HuberLoss()'),
      '    best, best_state, bad = float("inf"), None, 0', '    for epoch in range(epochs):', '        net.train()',
      '        for j in batches(len(tr), BATCH, True):', '            j = torch.from_numpy(tr)[j]', '            opt.zero_grad()',
      '            loss = loss_fn(net(X[j].to(DEVICE), F[j].to(DEVICE)), Y[j].to(DEVICE))', '            loss.backward()',
      '            nn.utils.clip_grad_norm_(net.parameters(), 1.0)', '            opt.step()', '        net.eval()', '        with torch.no_grad():',
      '            v = np.mean([loss_fn(net(X[torch.from_numpy(va)[j]].to(DEVICE), F[torch.from_numpy(va)[j]].to(DEVICE)),',
      '                                 Y[torch.from_numpy(va)[j]].to(DEVICE)).item() for j in batches(len(va), 1024, False)])',
      '        if verbose:', '            print(f"  epoch {epoch + 1:3d}   validation loss {v:.5f}")', '        if v < best - 1e-5:', '            best, best_state, bad = v, copy.deepcopy(net.state_dict()), 0',
      '        else:', '            bad += 1', '            if bad >= PATIENCE:', '                break', '    net.load_state_dict(best_state)', '    net.best_val = best', '    return net.eval()', '', '');
    if (tuned) {
      L = L.concat(spaceFn(SPACE.torch));
      L.push('def tune(train):', '    """Optuna on the training windows only: each trial trains TUNE_EPOCHS epochs and is scored on the latest',
        '    10% of windows (by time). The final holdout stays unseen."""', '    sc, stats = fit_scaler(train), series_stats(train)', '    X, F, Y, E = build(train, sc, stats)', '',
        '    def objective(trial):', '        return train_net(X, F, Y, E, epochs=TUNE_EPOCHS, verbose=False, **search_space(trial)).best_val', '');
      L = L.concat(studyLines('minimize', 'validation loss'), ['', '']);
    }
    L.push('def forecast_series(net, hist, fut, sc, stats):', '    """Last LOOKBACK rows of history + the HORIZON future rows -> forecast in original units' + (quant ? ' (one column per quantile)' : '') + '."""',
      '    xp, _, _ = arrays(hist.tail(LOOKBACK), sc, stats)', '    _, xf, _ = arrays(fut.head(HORIZON), sc, stats)',
      '    if len(xp) < LOOKBACK:', '        xp = np.vstack([np.zeros((LOOKBACK - len(xp), xp.shape[1]), np.float32), xp])',
      '    with torch.no_grad():', '        p = net(torch.from_numpy(xp[None]).to(DEVICE), torch.from_numpy(xf[None]).to(DEVICE))[0].cpu().numpy()',
      '    mu, sd = stats', '    return p[:len(fut)] * sd + mu', '', '',
      'def main():', '    df = load(DATA)', '    times = np.sort(df[TIME].unique())', '    cutoff = times[-HORIZON]', '    train = df[df[TIME] < cutoff]');
    if (tuned) L.push('    params = {}', '    if TUNE:', '        print(f"Tuning (up to {TUNE_TRIALS} trials of {TUNE_EPOCHS} epochs):")', '        params = tune(train)');
    L.push('    sc, stats = fit_scaler(train), series_stats(train)', '    X, F, Y, E = build(train, sc, stats)',
      '    print(f"{len(X):,} training windows of {LOOKBACK} steps from {df.groupby(SERIES).ngroups} series, on {DEVICE}")',
      '    n_in, n_fut = X.shape[2], F.shape[2]', '    net = train_net(X, F, Y, E' + (tuned ? ', **params' : '') + ')', '    table, errors = [], []', '    for key, s in df.groupby(SERIES, sort=False):',
      '        hist, test = s[s[TIME] < cutoff], s[s[TIME] >= cutoff]', '        if len(test) != HORIZON or len(hist) < SEASON + 1:', '            continue',
      '        f = forecast_series(net, hist, test, sc, stats[key_of(key)])', '        y, h = test[TARGET].to_numpy(float), hist[TARGET].to_numpy(float)');
    if (quant) L.push('        f, lo, hi = f[:, 1], f[:, 0], f[:, 2]', '        row = scores(y, f, seasonal_naive(h, len(y)), h)', '        row["coverage"] = np.mean((y >= lo) & (y <= hi))', '        table.append(row)', '    report(table)', '    q = None  # intervals come from the quantile outputs');
    else L.push('        table.append(scores(y, f, seasonal_naive(h, len(y)), h))', '        errors.extend(np.abs(y - f)[~np.isnan(y)])', '    report(table)',
      '    q = float(np.quantile(errors, min(1.0, (1 - ALPHA) * (len(errors) + 1) / len(errors))))',
      '    print(f"  {1 - ALPHA:.0%} conformal interval: forecast +/- {q:,.4f}")');
    L.push('    if REFIT:', '        print("\\nRefitting on all data ...")', '        sc, stats = fit_scaler(df), series_stats(df)', '        net = train_net(*build(df, sc, stats)' + (tuned ? ', **params' : '') + ')',
      '    torch.save(net.state_dict(), "model.pt")',
      '    joblib.dump({"scaler": sc, "stats": stats, "n_in": n_in, "n_fut": n_fut, "q": q, "hidden": ' + (tuned ? 'params.get("hidden", HIDDEN)' : 'HIDDEN') + '}, "model.joblib")',
      '    print("\\nSaved model.pt + model.joblib. Next: python predict.py")', '', '', 'if __name__ == "__main__":', '    main()', '');
    var train = L.join('\n');
    var P = ['"""Forecast the next HORIZON periods of every series with the trained network.', '', '    python predict.py [history.csv] [future.csv]', '',
      'history.csv  recent rows (default: ' + spec.file + '); ideally LOOKBACK = ' + f.look + ' periods per series.',
      d.known.length ? 'future.csv   optional rows for the forecast period with ' + [d.time].concat(d.groups, d.known).join(', ') + '.' : 'future.csv   optional; by default the next HORIZON timestamps are generated.', '"""',
      'import sys', '', 'import joblib', 'import numpy as np', 'import pandas as pd', 'import torch', '',
      'from train import DATA, DEVICE, GROUPS, SERIES, TARGET, TIME, Net, forecast_series, key_of, load, make_future, rows_of', '', '',
      'def main(history_path=DATA, future_path=None, out="forecast.csv"):', '    meta = joblib.load("model.joblib")', '    net = Net(meta["n_in"], meta["n_fut"], meta["hidden"]).to(DEVICE)',
      '    net.load_state_dict(torch.load("model.pt", map_location=DEVICE))', '    net.eval()', '    history = load(history_path)',
      '    future = make_future(history, load(future_path) if future_path else None)', '    parts = []',
      '    for key, s in history.groupby(SERIES, sort=False):', '        fut = rows_of(future, key).sort_values(TIME)',
      '        stats = meta["stats"].get(key_of(key)) or (float(s[TARGET].mean()), float(s[TARGET].std() or 1.0))  # a new series',
      '        f = forecast_series(net, s, fut, meta["scaler"], stats)'];
    if (quant) P.push('        parts.append(fut[SERIES + [TIME]].head(len(f)).assign(forecast=f[:, 1], lo=f[:, 0], hi=f[:, 2]))');
    else P.push('        parts.append(fut[SERIES + [TIME]].head(len(f)).assign(forecast=f, lo=f - meta["q"], hi=f + meta["q"]))');
    P.push('    result = pd.concat(parts, ignore_index=True)', '    if not GROUPS:', '        result = result.drop(columns=["_series"])', '    result.to_csv(out, index=False)',
      '    print(f"Wrote {len(result):,} forecasts to {out}")', '', '', 'if __name__ == "__main__":', '    main(*sys.argv[1:3])', '');
    return { train: train, predict: P.join('\n'), requirements: req(m, ['joblib>=1.3'], tuned) };
  }

  /* ---------- template: pretrained foundation models (zero-shot: nothing to train) */
  var FM = {
    chronos: { imp: ['from chronos import BaseChronosPipeline'], cfg: ['MODEL_ID = "amazon/chronos-2"  # or "amazon/chronos-bolt-small": smaller and faster, but univariate'],
      covariates: true, load: ['        _model = BaseChronosPipeline.from_pretrained(MODEL_ID, device_map=DEVICE)'],
      body: ['    ids = lambda f: f[SERIES].astype(str).agg("|".join, axis=1)',
        '    cols = [TIME, TARGET] + [c for c in KNOWN + PAST if c in history]',
        '    context = history.dropna(subset=[TARGET])[cols].assign(_id=ids(history.dropna(subset=[TARGET])))',
        '    fut = future.assign(_id=ids(future))', '    for c in KNOWN:', '        context[c] = context[c].ffill().fillna(0)', '        fut[c] = fut[c].ffill().fillna(0)',
        '    h = int(fut.groupby("_id").size().max())',
        '    # Chronos-2 treats extra columns in `context` as past-only covariates, and columns also in `future_df` as known ahead.',
        '    out = get_model().predict_df(context, future_df=fut[["_id", TIME] + KNOWN] if KNOWN else None, id_column="_id",',
        '                                 timestamp_column=TIME, target=TARGET, prediction_length=h, quantile_levels=QUANTILES)',
        '    out = out.rename(columns={"predictions": "forecast", str(QUANTILES[0]): "lo", str(QUANTILES[-1]): "hi"})',
        '    res = fut.merge(out[["_id", TIME, "forecast", "lo", "hi"]], on=["_id", TIME], how="left")', '    return res[SERIES + [TIME, "forecast", "lo", "hi"]]'] },
    timesfm: { imp: ['import timesfm'], cfg: ['MODEL_ID = "google/timesfm-2.5-200m-pytorch"  # Apache-2.0 weights. TimesFM 3.0 exists, but its weights are non-commercial only.',
      'CONTEXT = 1024  # past steps it reads per series (2.5 handles up to 16k)'], covariates: false,
      load: ['        _model = timesfm.TimesFM_2p5_200M_torch.from_pretrained(MODEL_ID)',
        '        _model.compile(timesfm.ForecastConfig(max_context=CONTEXT, max_horizon=max(256, HORIZON), normalize_inputs=True,',
        '                                              use_continuous_quantile_head=True, force_flip_invariance=True,',
        '                                              infer_is_positive=True, fix_quantile_crossing=True))'],
      body: ['    keys, inputs = [], []', '    for key, s in history.dropna(subset=[TARGET]).groupby(SERIES, sort=False):',
        '        keys.append(key_of(key))', '        inputs.append(s[TARGET].to_numpy(float)[-CONTEXT:])',
        '    point, quant = get_model().forecast(horizon=HORIZON, inputs=inputs)',
        '    parts = []', '    for i, key in enumerate(keys):', '        fut = rows_of(future, key).sort_values(TIME).head(HORIZON)', '        n = len(fut)',
        '        # quant[..., 0] is the mean, then the deciles 0.1 ... 0.9: index 1 = P10, index 9 = P90',
        '        parts.append(fut[SERIES + [TIME]].assign(forecast=point[i][:n], lo=quant[i][:n, 1], hi=quant[i][:n, 9]))',
        '    return pd.concat(parts, ignore_index=True)'] }
  };
  function genFM(spec, m, d, title) {
    var F = FM[m.slug];
    var L = [header(spec, m, d, title, ['', 'Zero-shot: a pretrained model reads each series\' history and forecasts it. Nothing is fitted to your data,',
      'so train.py only measures how good the forecasts are on the last HORIZON periods. The weights download',
      'from Hugging Face the first time (hundreds of MB).', '',
      'Run:', '    pip install -r requirements.txt', '    python train.py                         # scores the last HORIZON periods of every series',
      '    python predict.py [history.csv] [future.csv]   # forecast -> forecast.csv'])];
    L.push('import warnings', '', 'import numpy as np', 'import pandas as pd', 'import torch', F.imp.join('\n'), '', 'warnings.filterwarnings("ignore")', '');
    L = L.concat(fcConfig(spec, d, m, [
      'KNOWN = ' + (F.covariates ? pyList(d.known, 8) + '  # known-ahead covariates' : '[]  # univariate here' + (d.known.length ? ': ' + d.known.join(', ') + ' not used' : '')),
      'PAST = ' + (F.covariates ? pyList(d.past, 7) + '  # past-only covariates' : '[]'),
      'BOOLEAN = ' + pyList(F.covariates ? d.bool : [], 10), 'SERIES = GROUPS or ["_series"]',
      'QUANTILES = [0.1, 0.5, 0.9]', 'ALPHA = 0.2  # the P10-P90 band should hold about 80% of actuals'].concat(F.cfg,
      ['DEVICE = "cuda" if torch.cuda.is_available() else "cpu"'])));
    if (spec.tune) L.push('# Cross-validated tuning: nothing to tune, the model is used zero-shot.');
    L.push('', boolParse(), '', '');
    L = L.concat(fcLoad(false));
    L.push('', '', '_model = None', '', '', 'def get_model():', '    """Load the pretrained model once."""', '    global _model', '    if _model is None:');
    L = L.concat(F.load);
    L.push('    return _model', '', '', 'def forecast(history, future):', '    """Zero-shot forecast of the rows in `future` from `history`. Returns SERIES + TIME + forecast, lo, hi."""');
    L = L.concat(F.body);
    L.push('', '', 'def main():', '    df = load(DATA).dropna(subset=[TARGET])', '    times = np.sort(df[TIME].unique())', '    cutoff = times[-HORIZON]',
      '    train, test = df[df[TIME] < cutoff], df[df[TIME] >= cutoff]',
      '    print(f"{len(df):,} rows, {df.groupby(SERIES).ngroups} series; zero-shot with {MODEL_ID} on {DEVICE}")',
      '    fc = forecast(train, test.drop(columns=[TARGET]))', '    res = test.merge(fc, on=SERIES + [TIME])', '    table = []',
      '    for key, s in res.groupby(SERIES, sort=False):', '        hist = rows_of(train, key)[TARGET].to_numpy(float)', '        y, f = s[TARGET].to_numpy(float), s["forecast"].to_numpy(float)',
      '        row = scores(y, f, seasonal_naive(hist, len(y)), hist)', '        row["coverage"] = np.mean((y >= s["lo"]) & (y <= s["hi"]))', '        table.append(row)',
      '    report(table).to_csv("evaluation.csv", index=False)', '    print("\\nNothing to train. Next: python predict.py")', '', '', 'if __name__ == "__main__":', '    main()', '');
    var P = ['"""Forecast the next HORIZON periods of every series, zero-shot.', '', '    python predict.py [history.csv] [future.csv]', '',
      F.covariates && d.known.length ? 'future.csv: optional rows for the forecast period with ' + [d.time].concat(d.groups, d.known).join(', ') + '.' : 'future.csv: optional; by default the next HORIZON timestamps are generated.', '"""',
      'import sys', '', 'from train import DATA, GROUPS, SERIES, TARGET, forecast, load, make_future', '', '',
      'def main(history_path=DATA, future_path=None, out="forecast.csv"):', '    history = load(history_path).dropna(subset=[TARGET])',
      '    future = make_future(history, load(future_path) if future_path else None)', '    result = forecast(history, future)',
      '    if not GROUPS:', '        result = result.drop(columns=["_series"])', '    result.to_csv(out, index=False)', '    print(f"Wrote {len(result):,} forecasts to {out}")', '', '',
      'if __name__ == "__main__":', '    main(*sys.argv[1:3])', ''];
    return { train: L.join('\n'), predict: P.join('\n'), requirements: req(m, ['torch>=2.1']) };
  }

  /* ---------- shared by the anomaly and clustering templates: columns, loading, calendar parts */
  function unsupColumns(spec, d, L, watched) {
    var dates = uniq(d.dates.concat(d.time ? [d.time] : [])), eng = [];
    dates.forEach(function (c) { eng.push(c + '_month_sin', c + '_month_cos', c + '_dow', c + '_hour'); });
    L.push('DATA = ' + py(spec.file));
    L.push('NUMERIC = ' + pyList(d.num.concat(watched ? [d.target] : []), 10) + (watched ? '  # includes ' + d.target + ', the metric you watch' : ''));
    L.push('BOOLEAN = ' + pyList(d.bool, 10), 'CATEGORICAL = ' + pyList(d.cat, 14), 'DATES = ' + pyList(dates, 8));
    L.push('KEY_DRIVERS = ' + pyList(d.key, 14) + '  # ★ the columns you highlighted');
    if (d.txt.length) L.push('# text columns are left out: ' + d.txt.join(', '));
    if (d.ids.length) L.push('# id columns are never features: ' + d.ids.join(', '));
    L.push('ENGINEERED = ' + pyList(eng, 13) + '  # calendar parts, made in add_features()');
    L.push('NUM_FEATURES = NUMERIC + BOOLEAN + ENGINEERED', 'CAT_FEATURES = CATEGORICAL', 'FEATURES = NUM_FEATURES + CAT_FEATURES', 'SEED = 42');
    return dates.length;
  }
  function unsupLoad(hasDates) {
    var L = ['def load(path):', READ.lines, '    for c in DATES:', '        df[c] = pd.to_datetime(df[c], errors="coerce"' + READ.dates + ')', '    return df', '', '',
      'def add_features(df):', '    """Types and calendar parts. Runs on training data and on new rows alike."""', '    df = df.copy()',
      '    for c in NUMERIC:', '        df[c] = pd.to_numeric(df[c], errors="coerce")', '    for c in BOOLEAN:', '        df[c] = df[c].astype(str).str.strip().str.lower().map(TRUTHY)',
      '    for c in CATEGORICAL:', '        df[c] = df[c].fillna("NA").astype(str)'];
    if (hasDates) L.push('    for c in DATES:  # months on a circle, so December sits next to January', '        d = df[c]',
      '        df[c + "_month_sin"] = np.sin(2 * np.pi * d.dt.month / 12)', '        df[c + "_month_cos"] = np.cos(2 * np.pi * d.dt.month / 12)',
      '        df[c + "_dow"] = d.dt.dayofweek', '        df[c + "_hour"] = d.dt.hour');
    L.push('    return df', '', '');
    return L;
  }
  function unsupPrep(ordinal) {
    return ['def make_prep():', '    """Impute, ' + (ordinal ? 'and encode categories as integers (trees need no scaling)' : 'scale and one-hot encode, so every column counts on the same scale') + '."""',
      ordinal ? '    numeric = SimpleImputer(strategy="median")' : '    numeric = Pipeline([("impute", SimpleImputer(strategy="median")), ("scale", StandardScaler())])',
      ordinal ? '    categorical = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)' : '    categorical = OneHotEncoder(handle_unknown="ignore", min_frequency=10, sparse_output=False)',
      '    return ColumnTransformer([("num", numeric, NUM_FEATURES), ("cat", categorical, CAT_FEATURES)], sparse_threshold=0)', '', ''];
  }

  /* ---------- template: anomaly detection on rows */
  var DETECT = {
    iforest: { imp: 'from sklearn.ensemble import IsolationForest', est: 'IsolationForest(n_estimators=300, max_samples="auto", random_state=SEED, n_jobs=-1)', ordinal: true },
    lof: { imp: 'from sklearn.neighbors import LocalOutlierFactor', est: 'LocalOutlierFactor(n_neighbors=35, novelty=True)' },
    ocsvm: { imp: 'from sklearn.svm import OneClassSVM', est: 'OneClassSVM(nu=0.05, gamma="scale")' },
    robustcov: { imp: 'from sklearn.covariance import EllipticEnvelope', est: 'EllipticEnvelope(support_fraction=None, random_state=SEED)' }
  };
  function genAnom(spec, m, d, title) {
    var D = DETECT[m.slug], label = d.target && d.targetType === 'boolean', watched = d.target && d.targetType === 'numeric', tuned = spec.tune && RI.tunable(spec, m);
    var L = [header(spec, m, d, title, ['', 'Unsupervised: the detector learns what normal rows look like and scores every row by how unusual it is.',
      label ? 'Your label column is never used for fitting, only to measure the detector afterwards.' : 'No labels needed. Add a true/false column of known anomalies as y to measure it.', '',
      'Run:', '    pip install -r requirements.txt', '    python train.py             # ' + (tuned ? 'tunes against your labels, ' : '') + 'scores every row -> anomalies.csv, saves model.joblib',
      '    python predict.py new.csv   # scores new rows -> predictions.csv'])];
    L.push('import warnings', '', 'import joblib', 'import numpy as np');
    if (tuned) L.push('import optuna');
    L.push('import pandas as pd', 'from sklearn.compose import ColumnTransformer', 'from sklearn.impute import SimpleImputer');
    if (label) L.push('from sklearn.metrics import average_precision_score, roc_auc_score');
    if (tuned) L.push('from sklearn.model_selection import StratifiedKFold');
    L.push('from sklearn.pipeline import Pipeline', 'from sklearn.preprocessing import ' + (D.ordinal ? 'OrdinalEncoder' : 'OneHotEncoder, StandardScaler'), D.imp, '', 'warnings.filterwarnings("ignore")', '');
    var hasDates = unsupColumns(spec, d, L, watched);
    L.push('LABEL = ' + (label ? py(d.target) + '  # known anomalies (true/false): only to measure, never to fit' : 'None  # mark a true/false column of known anomalies as y to measure the detector'));
    L.push('CONTAMINATION = 0.01  # expected share of anomalies: sets the flag threshold, not the scores', 'TOP = 15  # most unusual rows to print');
    if (tuned) L = L.concat(tuneConfig(30, 900, 5, 'Optuna search scored by average precision against LABEL'));
    L.push('', boolParse(), '', '');
    L = L.concat(unsupLoad(hasDates), unsupPrep(D.ordinal));
    L.push('def make_model():', '    return Pipeline([("prep", make_prep()), ("model", ' + D.est + ')])', '', '',
      'def anomaly_score(model, X):', '    """Higher = more unusual. (scikit-learn\'s score_samples is higher = more normal, so it is flipped.)"""', '    return -model.score_samples(X)', '', '');
    if (m.slug === 'lof') L.push('def train_scores(model, X):', '    """LOF judges each training row by its neighbours, leaving the row itself out."""', '    return -model[-1].negative_outlier_factor_', '', '');
    L.push('def explain(df, scores, top):', '    """Why the top rows look odd: their numeric columns furthest from typical, as robust z-scores."""',
      '    if not NUMERIC:', '        return', '    num = df[NUMERIC].astype(float)', '    med = num.median()',
      '    mad = ((num - med).abs().median() * 1.4826).replace(0, np.nan)', '    z = (num - med) / mad',
      '    for i in np.argsort(-scores)[:top]:', '        cols = z.iloc[i].abs().sort_values(ascending=False).head(3).index',
      '        why = ", ".join(f"{c} = {num[c].iloc[i]:,.4g} (z {z[c].iloc[i]:+.1f})" for c in cols)',
      '        print(f"  row {df.index[i]:>7}  score {scores[i]:.4f}   {why}")', '', '');
    if (label) L.push('def evaluate(y, scores, flags):', '    """How the scores line up with the known anomalies."""',
      '    k = max(int(y.sum()), 1)', '    top = np.argsort(-scores)[:k]',
      '    print(f"  ROC AUC        {roc_auc_score(y, scores):.4f}   (0.5 = random)")',
      '    print(f"  PR AUC (AP)    {average_precision_score(y, scores):.4f}   (random: {y.mean():.4f})")',
      '    print(f"  precision@{k:<5}{y[top].mean():.4f}   (share of the {k} highest scores that are real anomalies)")',
      '    if flags.any():', '        print(f"  flagged rows: {y[flags].mean():.1%} are real anomalies; they catch {flags[y == 1].mean():.1%} of all anomalies")', '', '');
    if (tuned) {
      L = L.concat(spaceFn(SPACE[m.slug]), WITH_PARAMS);
      L.push('def tune(X, y):', '    """Fit on the training folds (labels unseen), score the held-out fold, average the precision."""',
        '    if y.sum() < FOLDS:', '        print("  too few labelled anomalies to tune; using the defaults")', '        return {}',
        '    cv = StratifiedKFold(FOLDS, shuffle=True, random_state=SEED)', '',
        '    def objective(trial):', '        params, aps = search_space(trial), []', '        for tr, va in cv.split(X, y):',
        '            model = with_params(make_model(), params).fit(X.iloc[tr])', '            aps.append(average_precision_score(y[va], anomaly_score(model, X.iloc[va])))',
        '        return float(np.mean(aps))', '');
      L = L.concat(studyLines('maximize', 'CV average precision'), ['', '']);
    }
    L.push('def main():', '    raw = load(DATA)', '    df = add_features(raw)');
    if (label) L.push('    y = df[LABEL].astype(str).str.strip().str.lower().map(TRUTHY).fillna(0).to_numpy(int)', '    print(f"{len(df):,} rows, {y.sum():,} labelled anomalies ({y.mean():.2%})")');
    else L.push('    print(f"{len(df):,} rows")');
    if (tuned) L.push('    params = {}', '    if TUNE:', '        print(f"\\nTuning ({FOLDS}-fold CV, up to {TUNE_TRIALS} trials):")', '        params = tune(df[FEATURES], y)', '    model = with_params(make_model(), params).fit(df[FEATURES])');
    else L.push('    model = make_model().fit(df[FEATURES])');
    L.push('    scores = ' + (m.slug === 'lof' ? 'train_scores' : 'anomaly_score') + '(model, df[FEATURES])', '    threshold = float(np.quantile(scores, 1 - CONTAMINATION))', '    flags = scores >= threshold',
      '    print(f"\\nFlagged {flags.sum():,} rows: the top {CONTAMINATION:.1%} of scores (threshold {threshold:.4f})")');
    if (label) L.push('    print("\\nAgainst your labels:")', '    evaluate(y, scores, flags)');
    L.push('    print("\\nThe most unusual rows, and what stands out:")', '    explain(df, scores, TOP)',
      '    out = raw.assign(anomaly_score=scores, is_anomaly=flags).sort_values("anomaly_score", ascending=False)', '    out.to_csv("anomalies.csv", index=False)',
      '    joblib.dump({"model": model, "features": FEATURES, "threshold": threshold}, "model.joblib")',
      '    print("\\nWrote anomalies.csv (most unusual first) and model.joblib. Next: python predict.py new.csv")', '', '', 'if __name__ == "__main__":', '    main()', '');
    var P = ['"""Score new rows with the detector from train.py.', '', '    python predict.py new.csv [predictions.csv]', '', 'new.csv needs the same columns as ' + spec.file + '.', '"""',
      'import sys', '', 'import joblib', 'import pandas as pd', '', 'from train import BOOLEAN, CATEGORICAL, DATES, NUMERIC, add_features, anomaly_score, load', '',
      'NEEDED = NUMERIC + BOOLEAN + CATEGORICAL + DATES', '', ''].concat(needColumns(), [
      'def main(path, out="predictions.csv"):', '    check_columns(path)', '    bundle = joblib.load("model.joblib")', '    df = load(path)',
      '    scores = anomaly_score(bundle["model"], add_features(df)[bundle["features"]])',
      '    result = df.assign(anomaly_score=scores, is_anomaly=scores >= bundle["threshold"])', '    result.to_csv(out, index=False)',
      '    print(f"Scored {len(result):,} rows, {int(result.is_anomaly.sum()):,} flagged -> {out}")', '', '',
      'if __name__ == "__main__":', '    if len(sys.argv) < 2:', '        sys.exit("usage: python predict.py new.csv [predictions.csv]")', '    main(*sys.argv[1:3])', '']);
    return { train: L.join('\n'), predict: P.join('\n'), requirements: req(m, ['joblib>=1.3', 'scikit-learn>=1.4'], tuned) };
  }

  /* ---------- template: anomalies in a metric over time (STL residuals) */
  function genAnomTS(spec, m, d, title) {
    var f = RI.FREQ[spec.freq];
    var L = [header(spec, m, d, title, ['', 'Per series: STL splits the metric into trend + season + remainder; a remainder far from typical',
      '(robust z-score above Z) is flagged. Every flag comes with the value it expected instead.', '',
      'Run:', '    pip install -r requirements.txt', '    python train.py                 # flags anomalies in ' + spec.file + ' -> anomalies.csv',
      '    python predict.py [recent.csv]  # the same on newer data -> predictions.csv'])];
    L.push('import sys', 'import warnings', '', 'import numpy as np', 'import pandas as pd', 'from statsmodels.tsa.seasonal import STL', '', 'warnings.filterwarnings("ignore")', '');
    L.push('DATA = ' + py(spec.file), 'TARGET = ' + py(d.target) + '  # the metric you watch', 'TIME = ' + py(d.time),
      'GROUPS = ' + pyList(d.groups, 9) + '  # one series per group; [] = a single series',
      'SEASON = ' + f.season + '  # season length for ' + f.name.toLowerCase() + ' data', 'Z = 3.5  # flag when |robust z| is above this', 'SERIES = GROUPS or ["_series"]');
    if (spec.tune) L.push('# Cross-validated tuning: not available here (no labels to score against). Lower Z to flag more.');
    L.push('', '', 'def load(path):', READ.lines, '    df[TIME] = pd.to_datetime(df[TIME], errors="coerce"' + READ.dates + ')', '    df[TARGET] = pd.to_numeric(df[TARGET], errors="coerce")',
      '    for c in GROUPS:', '        df[c] = df[c].fillna("NA").astype(str)', '    if not GROUPS:', '        df["_series"] = "all"',
      '    return df.dropna(subset=[TIME]).sort_values(SERIES + [TIME]).reset_index(drop=True)', '', '',
      'def detect(s):', '    """One series -> expected value, robust z-score and flag for every row."""',
      '    y = s[TARGET].interpolate().bfill().ffill().to_numpy(float)',
      '    if SEASON > 1 and len(y) >= 2 * SEASON:', '        fit = STL(y, period=SEASON, robust=True).fit()', '        expected = fit.trend + fit.seasonal',
      '    else:  # too short for a season: a rolling median is the expectation', '        expected = pd.Series(y).rolling(7, center=True, min_periods=1).median().to_numpy()',
      '    resid = y - expected', '    mad = np.median(np.abs(resid - np.median(resid))) * 1.4826 or 1e-9', '    z = (resid - np.median(resid)) / mad',
      '    return s.assign(expected=expected, z=z, is_anomaly=np.abs(z) > Z)', '', '',
      'def run(df):', '    return pd.concat([detect(s) for _, s in df.groupby(SERIES, sort=False)], ignore_index=True)', '', '',
      'def main(path=DATA, out="anomalies.csv"):', '    df = load(path)', '    res = run(df)', '    flagged = res[res.is_anomaly]',
      '    print(f"{len(res):,} rows in {df.groupby(SERIES).ngroups} series; flagged {len(flagged):,} ({len(flagged) / max(len(res), 1):.2%}) with |z| > {Z}")',
      '    print("\\nThe largest surprises:")', '    for _, r in flagged.reindex(flagged.z.abs().sort_values(ascending=False).index).head(15).iterrows():',
      '        tag = " ".join(str(r[c]) for c in GROUPS) + "  " if GROUPS else ""',
      '        print(f"  {tag}{r[TIME]}  {TARGET} {r[TARGET]:,.4g}, expected {r[\'expected\']:,.4g}  (z {r[\'z\']:+.1f})")',
      '    (res if GROUPS else res.drop(columns=["_series"])).to_csv(out, index=False)', '    print(f"\\nWrote {out}")', '', '',
      'if __name__ == "__main__":', '    main(*sys.argv[1:2])', '');
    var P = ['"""Flag anomalies in newer data. STL refits on whatever history you pass, so there is no model file.', '', '    python predict.py [recent.csv] [predictions.csv]', '',
      'recent.csv: same columns as ' + spec.file + ', ideally with a few seasons of history before the part you check.', '"""',
      'import sys', '', 'from train import DATA, main', '', '', 'if __name__ == "__main__":', '    main((sys.argv[1:2] or [DATA])[0], (sys.argv[2:3] or ["predictions.csv"])[0])', ''];
    return { train: L.join('\n'), predict: P.join('\n'), requirements: req(m) };
  }

  /* ---------- template: clustering */
  var CLUS = {
    kmeans: { imp: ['from sklearn.cluster import KMeans'], params: '{}', pick: 'silhouette', kname: 'n_clusters',
      fn: ['    model = KMeans(n_init="auto", random_state=SEED, **params).fit(Z)', '    return model.labels_, model'] },
    gmm: { imp: ['from sklearn.mixture import GaussianMixture'], params: '{"covariance_type": "full"}', pick: 'bic', kname: 'n_components',
      fn: ['    model = GaussianMixture(random_state=SEED, n_init=2, **params).fit(Z)', '    return model.predict(Z), model'] },
    hdbscan: { imp: ['from sklearn.cluster import HDBSCAN', 'from sklearn.neighbors import KNeighborsClassifier'], params: '{"min_cluster_size": 25, "min_samples": None}', pick: null,
      fn: ['    labels = HDBSCAN(**params).fit_predict(Z)', '    return labels, KNeighborsClassifier(n_neighbors=5).fit(Z, labels)  # HDBSCAN cannot label new rows itself'] },
    agglo: { imp: ['from sklearn.cluster import AgglomerativeClustering', 'from sklearn.neighbors import NearestCentroid'], params: '{"linkage": "ward"}', pick: 'silhouette', kname: 'n_clusters',
      fn: ['    rng = np.random.default_rng(SEED)', '    idx = np.sort(rng.choice(len(Z), MAX_ROWS, replace=False)) if len(Z) > MAX_ROWS else np.arange(len(Z))',
        '    fitted = AgglomerativeClustering(**params).fit_predict(Z[idx])  # O(n^2) memory: fit on at most MAX_ROWS rows',
        '    assign = NearestCentroid().fit(Z[idx], fitted)', '    labels = assign.predict(Z)', '    labels[idx] = fitted', '    return labels, assign'] }
  };
  function genClus(spec, m, d, title) {
    var C = CLUS[m.slug], tuned = spec.tune && RI.tunable(spec, m), prof = d.target;
    var L = [header(spec, m, d, title, ['', 'Groups similar rows. There is no target: the groups are judged by how tight and well separated they are',
      '(silhouette, Davies-Bouldin), then described in your own columns so you can name them.', '',
      'Run:', '    pip install -r requirements.txt', '    python train.py             # ' + (tuned ? 'tunes, then ' : '') + 'clusters every row -> clusters.csv, saves model.joblib',
      '    python predict.py new.csv   # assigns new rows to the clusters -> predictions.csv'])];
    L.push('import warnings', '', 'import joblib', 'import numpy as np');
    if (tuned) L.push('import optuna');
    L.push('import pandas as pd', 'from sklearn.compose import ColumnTransformer', 'from sklearn.impute import SimpleImputer',
      'from sklearn.metrics import calinski_harabasz_score, davies_bouldin_score, silhouette_score', 'from sklearn.pipeline import Pipeline',
      'from sklearn.preprocessing import OneHotEncoder, StandardScaler', C.imp.join('\n'), '', 'warnings.filterwarnings("ignore")', '');
    var hasDates = unsupColumns(spec, d, L, false);
    L.push('PROFILE = ' + (prof ? py(prof) + '  # described per cluster, never used to form them' : 'None  # a column to describe per cluster (never used to form them)'));
    L.push('PARAMS = ' + C.params);
    if (C.pick) L.push('K_RANGE = range(2, 11)  # numbers of clusters to try');
    if (m.slug === 'agglo') L.push('MAX_ROWS = 20000  # hierarchical clustering is O(n^2) in memory; the rest join the nearest centroid');
    L.push('SAMPLE = 5000  # rows used for silhouette scores (they cost O(n^2))');
    if (tuned) L = L.concat(tuneConfig(40, 900, 0, 'Optuna search maximising the silhouette (an internal score: there are no labels)'));
    L.push('', boolParse(), '', '');
    L = L.concat(unsupLoad(hasDates), unsupPrep(false));
    L.push('def cluster(Z, params):', '    """Cluster the encoded rows. Returns (labels, a model that assigns new rows)."""');
    L = L.concat(C.fn);
    L.push('', '', 'def silhouette(Z, labels):', '    """Silhouette on a sample; noise points (label -1) are left out."""', '    ok = labels >= 0',
      '    if len(set(labels[ok])) < 2:', '        return -1.0', '    return float(silhouette_score(Z[ok], labels[ok], sample_size=min(SAMPLE, int(ok.sum())), random_state=SEED))', '', '');
    if (C.pick === 'silhouette') L.push('def choose_k(Z):', '    """Try every k in K_RANGE and keep the best silhouette."""', '    best = None', '    for k in K_RANGE:',
      '        s = silhouette(Z, cluster(Z, dict(PARAMS, ' + C.kname + '=k))[0])', '        print(f"  k = {k:2d}   silhouette {s:.4f}")', '        if best is None or s > best[1]:', '            best = (k, s)',
      '    return dict(PARAMS, ' + C.kname + '=best[0])', '', '');
    if (C.pick === 'bic') L.push('def choose_k(Z):', '    """Try every K in K_RANGE and keep the lowest BIC (fit vs. number of parameters)."""', '    best = None', '    for k in K_RANGE:',
      '        bic = cluster(Z, dict(PARAMS, ' + C.kname + '=k))[1].bic(Z)', '        print(f"  K = {k:2d}   BIC {bic:,.1f}")', '        if best is None or bic < best[1]:', '            best = (k, bic)',
      '    return dict(PARAMS, ' + C.kname + '=best[0])', '', '');
    if (tuned) {
      L = L.concat(spaceFn(SPACE[m.slug]));
      L.push('def tune(Z):', '    """Optuna over the settings above, maximising the silhouette."""', '', '    def objective(trial):', '        return silhouette(Z, cluster(Z, search_space(trial))[0])', '');
      L = L.concat(studyLines('maximize', 'silhouette'), ['', '']);
    }
    L.push('def profile(df, labels):', '    """What each cluster looks like, in your own columns."""', '    g = df.assign(cluster=labels).groupby("cluster")',
      '    table = pd.DataFrame({"rows": g.size(), "share": g.size() / len(df)})', '    for c in NUMERIC + BOOLEAN:', '        table[c] = g[c].mean()',
      '    for c in CATEGORICAL:', '        table[c] = g[c].agg(lambda s: s.mode().iat[0] if len(s.mode()) else "")',
      '    if PROFILE:', '        y = pd.to_numeric(df[PROFILE], errors="coerce")', '        if y.isna().all():  # true/false or text: the share of truthy values',
      '            y = df[PROFILE].astype(str).str.strip().str.lower().map(TRUTHY)', '        table[PROFILE + " (mean)"] = y.groupby(labels).mean()', '    return table', '', '',
      'def main():', '    raw = load(DATA)', '    df = add_features(raw)', '    prep = make_prep().fit(df[FEATURES])', '    Z = prep.transform(df[FEATURES])',
      '    print(f"{len(df):,} rows, {Z.shape[1]} columns after encoding")', '    params = PARAMS');
    if (tuned) {
      L.push('    if TUNE:', '        print(f"\\nTuning (up to {TUNE_TRIALS} trials):")', '        params = tune(Z)');
      if (C.pick) L.push('    else:', '        print("\\nChoosing the number of clusters:")', '        params = choose_k(Z)');
    } else if (C.pick) L.push('    print("\\nChoosing the number of clusters:")', '    params = choose_k(Z)');
    L.push('    labels, assigner = cluster(Z, params)', '    k = len(set(labels) - {-1})', '    ok = labels >= 0',
      '    print(f"\\n{k} clusters" + (f", {np.sum(~ok):,} rows left as noise" if (~ok).any() else ""))',
      '    if k >= 2:', '        print(f"  silhouette         {silhouette(Z, labels):.4f}   (1 = tight and separate, 0 = overlapping)")',
      '        print(f"  Davies-Bouldin     {davies_bouldin_score(Z[ok], labels[ok]):.4f}   (lower is better)")',
      '        print(f"  Calinski-Harabasz  {calinski_harabasz_score(Z[ok], labels[ok]):,.1f}   (higher is better)")',
      '    print("\\nWhat the clusters look like:")', '    with pd.option_context("display.width", 200, "display.max_columns", 40, "display.float_format", "{:,.3g}".format):',
      '        print(profile(df, labels).to_string())', '    raw.assign(cluster=labels).to_csv("clusters.csv", index=False)',
      '    joblib.dump({"prep": prep, "assigner": assigner, "features": FEATURES, "params": params}, "model.joblib")',
      '    print("\\nWrote clusters.csv and model.joblib. Next: python predict.py new.csv")', '', '', 'if __name__ == "__main__":', '    main()', '');
    var P = ['"""Assign new rows to the clusters found by train.py.', '', '    python predict.py new.csv [predictions.csv]', '', 'new.csv needs the same columns as ' + spec.file + '.', '"""',
      'import sys', '', 'import joblib', 'import pandas as pd', '', 'from train import BOOLEAN, CATEGORICAL, DATES, NUMERIC, add_features, load', '',
      'NEEDED = NUMERIC + BOOLEAN + CATEGORICAL + DATES', '', ''].concat(needColumns(), [
      'def main(path, out="predictions.csv"):', '    check_columns(path)', '    bundle = joblib.load("model.joblib")', '    df = load(path)',
      '    Z = bundle["prep"].transform(add_features(df)[bundle["features"]])', '    result = df.assign(cluster=bundle["assigner"].predict(Z))']);
    if (m.slug === 'gmm') P.push('    proba = bundle["assigner"].predict_proba(Z)  # soft memberships', '    for k in range(proba.shape[1]):', '        result[f"p_cluster_{k}"] = proba[:, k]');
    P.push('    result.to_csv(out, index=False)', '    print(f"Assigned {len(result):,} rows -> {out}")', '', '',
      'if __name__ == "__main__":', '    if len(sys.argv) < 2:', '        sys.exit("usage: python predict.py new.csv [predictions.csv]")', '    main(*sys.argv[1:3])', '');
    return { train: L.join('\n'), predict: P.join('\n'), requirements: req(m, ['joblib>=1.3', 'scikit-learn>=1.4'], tuned) };
  }

  /* spec + model slug -> {train, predict, requirements} */
  RI.generate = function (spec, slug, title) {
    spec = RI.cleanSpec(spec);
    var m = RI.MODEL[slug], d = RI.derive(spec);
    if (!m) return null;
    READ = readOpts(spec);
    title = title || (m.name + ' for ' + (spec.task === 'cluster' ? 'segments' : spec.task === 'anomaly' && !d.target ? 'unusual rows' : d.target || 'your target'));
    if (m.tmpl === 'tab') return spec.task === 'forecast' ? genTabForecast(spec, m, d, title) : genTab(spec, m, d, title);
    if (m.tmpl === 'torch') return genTorch(spec, m, d, title);
    if (m.tmpl === 'fm') return genFM(spec, m, d, title);
    if (m.tmpl === 'anom') return genAnom(spec, m, d, title);
    if (m.tmpl === 'anomts') return genAnomTS(spec, m, d, title);
    if (m.tmpl === 'clus') return genClus(spec, m, d, title);
    return genStat(spec, m, d, title);
  };
  RI.FILES = [['train', 'train.py'], ['predict', 'predict.py'], ['requirements', 'requirements.txt']];

  /* ------------------------------------------------------------------ highlighting */
  var KW = ' False None True and as assert break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield ';
  var BI = ' print len range list dict set tuple zip enumerate min max sum abs float int str bool isinstance sorted any all super open round map hasattr getattr type np pd nn torch joblib ';
  RI.highlight = function (code) {
    var rx = /("""[\s\S]*?"""|'''[\s\S]*?'''|[rbfRBF]{0,2}"(?:\\.|[^"\\\n])*"|[rbfRBF]{0,2}'(?:\\.|[^'\\\n])*'|#[^\n]*|@\w+|\b\d+(?:\.\d+)?(?:e[-+]?\d+)?\b|\b[A-Za-z_]\w*\b)/g;
    var out = '', last = 0, prev = '', mt;
    while ((mt = rx.exec(code))) {
      out += esc(code.slice(last, mt.index));
      var t = mt[0], cls = '';
      if (t[0] === '#') cls = 'c';
      else if (t[0] === '@') cls = 'd';
      else if (/^[rbfRBF]{0,2}["']/.test(t)) cls = 's';
      else if (/^\d/.test(t)) cls = 'n';
      else if (prev === 'def' || prev === 'class') cls = 'f';
      else if (KW.indexOf(' ' + t + ' ') >= 0) cls = 'k';
      else if (BI.indexOf(' ' + t + ' ') >= 0) cls = 'b';
      out += cls ? '<span class="' + cls + '">' + esc(t) + '</span>' : esc(t);
      if (/^\w+$/.test(t)) prev = t;
      last = rx.lastIndex;
    }
    out += esc(code.slice(last));
    return out.split('\n').map(function (l) { return '<span class="l">' + (l || ' ') + '</span>'; }).join('');
  };
  /* A code listing with file tabs, copy and download. files = {train, predict, requirements}. */
  RI.codeBlock = function (files, active, extraButtons) {
    active = active || 'train';
    var name = RI.FILES.filter(function (f) { return f[0] === active; })[0][1];
    var body = active === 'requirements' ? esc(files[active] || '').split('\n').map(function (l) { return '<span class="l">' + (l || ' ') + '</span>'; }).join('') : RI.highlight(files[active] || '');
    return '<div class="ri-code" data-code><div class="ri-code-bar" role="group" aria-label="Files and downloads">' + RI.FILES.map(function (f) {
      return '<button type="button" class="ri-file' + (f[0] === active ? ' on' : '') + '" aria-pressed="' + (f[0] === active) + '" data-file="' + f[0] + '">' + f[1] + '</button>';
    }).join('') + '<span class="ui-spacer"></span>' + (extraButtons || '') +
      '<button type="button" class="ui-btn sm ghost" data-copy title="Copy ' + name + '">' + UI.icon('copy') + '<span>Copy</span></button>' +
      '<button type="button" class="ui-btn sm ghost" data-download title="Download ' + name + '">' + UI.icon('download') + '<span>' + (active === 'requirements' ? '.txt' : '.py') + '</span></button>' +
      '<button type="button" class="ui-btn sm ghost" data-ipynb title="Download all three files as one Jupyter notebook">' + UI.icon('notebook') + '<span>.ipynb</span></button></div>' +
      '<pre tabindex="0" aria-label="' + esc(name) + '">' + body + '</pre></div>';
  };
  RI.copy = function (text) {
    var done = function () { UI.toast('Copied to the clipboard', 'ok'); };
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { UI.toast('Copy didn\'t work: select the code and copy it by hand.', 'error'); }
      ta.remove();
    }
  };
  RI.download = function (name, text) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  /* Wire a container's code block: file tabs, copy, download. getFiles() returns the current files. */
  RI.wireCode = function (root, getFiles, onTab, getMeta) {
    root.addEventListener('click', function (e) {
      var f = e.target.closest('[data-file]');
      if (f && f.closest('[data-code]')) { onTab(f.getAttribute('data-file')); return; }
      var on = root.querySelector('[data-code] .ri-file.on'), key = on ? on.getAttribute('data-file') : 'train';
      var name = RI.FILES.filter(function (x) { return x[0] === key; })[0][1];
      if (e.target.closest('[data-copy]')) RI.copy(getFiles()[key] || '');
      if (e.target.closest('[data-download]')) RI.download(name, getFiles()[key] || '');
      if (e.target.closest('[data-ipynb]')) {
        var meta = getMeta ? getMeta() : {};
        var base = String(meta.title || 'robointern-listing').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'listing';
        RI.download(base + '.ipynb', RI.notebook(getFiles(), meta));
        UI.toast('Notebook downloaded: open it in Jupyter, VS Code or Colab', 'ok');
      }
    });
  };

  /* What each step of a listing is for, in plain words: the text above its notebook cell (RI.notebook). By function name. */
  var STEPS = {
    load: ['Read the file', 'Opens the CSV and turns the date columns into real dates. A date that can\'t be read becomes empty instead of stopping the run.'],
    check_columns: ['Check the columns', 'Stops early with a clear message when a column the model needs is missing.'],
    add_features: ['Prepare the columns', 'Numbers become numbers, words stay words, and dates are split into parts a model can use. The same function runs on new rows later, so it never looks at the answer.'],
    make_future: ['The rows to forecast', 'Builds the empty rows for the days ahead, with what you already know about them.'],
    make_prep: ['Prepare the values', 'Fills gaps, and turns words into columns the model can compute with. It learns this from the training rows only.'],
    make_model: ['The model itself', 'Two parts in one: first the preparation of the values, then the model. Because they travel together, the test rows can never leak into the preparation.'],
    get_model: ['The model itself', 'Loads the model that was trained beforehand on many other series.'],
    fit: ['Train', 'Trains a fresh model. The race, the test and the final run all use this same step, so they compare like with like.'],
    folds_of: ['Split the rows for the race', 'Decides which rows are learned from and which are checked. With a time column the check is always on later rows, with a group column always on groups the model has not met.'],
    make_simple: ['The simple rival', 'A straight-line model on the same columns. If the big model can\'t beat this one, take this one: it is easier to explain.'],
    cost_of: ['What the mistakes cost', 'Adds up both kinds of wrong answers with the prices you set at the top.'],
    best_cut: ['When to say yes', 'A model gives a score, not an answer. This finds the score from which saying yes is the cheaper choice. It uses rows the model had not seen.'],
    best_shift: ['Lean to the safe side', 'When too low costs more than too high (or the other way round), the best answer is not the middle one. This measures how far to move every prediction.'],
    race: ['The lazy guess first', 'Before any score is believed, the model has to beat a guess that takes no work at all, and a simple model. Same rows for all of them. The gain is the only number that says whether the model learned something.'],
    miss_of: ['How a miss is counted', 'The size of the error, counted the way you chose at the top.'],
    group_names: ['Name the groups', 'Takes the groups as they are in the column. A number such as age is cut into four equal parts.'],
    spread: ['How sure is that number', 'An error rate from 40 rows is a rough guess, one from 4,000 is not. This gives the range the real value probably lies in.'],
    errors_by_group: ['Errors by group', 'Is the model wrong more often for some groups? Small groups are named but not judged. A gap is a question to look into, not a verdict, and no gap does not prove that the model is fair.'],
    split: ['Set the test rows aside', 'These rows are kept away from the model until the very end. With a time column they are the latest ones: a test on the past would flatter the model.'],
    key_of: ['One series, one key', 'Several group columns together name one series.'], rows_of: ['The rows of one series', 'Picks one series out of the table, in order of time.'],
    seasonal_naive: ['The lazy forecast', 'Last week again, or last year again. Every forecast has to beat this one.'],
    scores: ['Score a forecast', 'Compares forecast and reality. MASE below 1 means better than the lazy forecast.'],
    report: ['Print the comparison', 'The model next to the lazy forecast, and in how many series it wins.'],
    backtest: ['Test on the past', 'Pretends that today is some time ago, forecasts, and compares with what really happened. Repeated at several moments, so one lucky period can\'t decide.'],
    recursive_forecast: ['Forecast step by step', 'Forecasts the first day, then uses that answer to forecast the next. Errors add up along the way, which is why far days are less certain.'],
    predict_rows: ['Predict', 'Applies the trained model to rows and keeps the answers in a sensible range.'],
    fit_forecast: ['Fit one series and forecast it', 'This method learns every series on its own.'], forecast: ['Forecast', 'Gives every series to the model and collects the answers.'],
    forecast_series: ['Forecast one series', 'The last stretch of a series goes in, the next steps come out.'],
    evaluate: ['The honest score', 'Scores the model on the rows it has never seen, next to the lazy guess.'],
    explain: ['What the model leans on', 'Shuffles one column at a time. If the score drops, the model needed that column. It shows what the model uses, not what causes the answer.'],
    search_space: ['Settings to try', 'The ranges in which the search may look.'], with_params: ['Apply settings', 'Makes a model with the settings that are being tried.'],
    tune: ['Look for better settings', 'Tries settings and keeps the best, checked on folds of the training rows. The test rows stay out of it.'],
    calendar: ['Calendar columns', 'Day, week and month as positions on a circle, so that December sits next to January.'],
    series_stats: ['Bring every series to one scale', 'A small shop and a large one can then teach the same network.'], fit_scaler: ['Bring the drivers to one scale', 'Learned from the training stretch only.'],
    arrays: ['From table to tensors', 'The shape a network reads: series by time by columns.'], batches: ['Small portions', 'Hands the network a few windows at a time, in random order.'],
    Net: ['The network', 'The layers, in the order the numbers pass through them.'], build: ['Set the network up', 'Creates it with the sizes from the top.'],
    train_net: ['Train the network', 'Goes over the data again and again and stops when the check rows no longer improve.'],
    anomaly_score: ['How unusual is a row', 'One number per row: higher is stranger.'], detect: ['Find the odd moments', 'Takes trend and season away and looks at what is left over.'],
    choose_k: ['How many groups', 'Tries several numbers of groups and keeps the one whose groups are clearest.'], silhouette: ['Are the groups real', 'Compares the distance to the own group with the distance to the nearest other one. Near 0 means that the groups overlap.'],
    profile: ['Describe the groups', 'What is typical for each group. Give them a name only after looking at this.'], cluster: ['Make the groups', 'Runs the method on the prepared values.'],
    main: ['The whole run', 'Everything above, in order: read, race, train, test, save.'], predict_new: ['Predict new rows', 'Reads the saved model, prepares the new rows in the same way, and writes a CSV with the answers.']
  };
  function stepText(src, seen) {   // the markdown above one code cell, or ''
    var names = [], x, re = /^(?:def|class) (\w+)/gm; while ((x = re.exec(src))) names.push(x[1]);
    names = names.filter(function (n) { return !seen[n]; }); names.forEach(function (n) { seen[n] = 1; });
    if (!names.length) return '';
    var n = names.filter(function (k) { return STEPS[k]; })[0];
    if (n) return '### ' + STEPS[n][0] + '\n' + STEPS[n][1];
    var doc = /"""([^\n"]+)/.exec(src); return '### `' + names[0] + '`\n' + (doc ? doc[1].trim() : 'A small helper for the cells below.');
  }
  /* ------------------------------------------------------------------ Jupyter notebook export
     files {train, predict, requirements} + meta {title, model, spec, notes} -> .ipynb JSON text.
     train.py becomes one cell per top-level block (they are separated by two blank lines), main() runs in its own
     cell, and predict.py's main() becomes predict_new() in the same namespace (no "from train import"). */
  RI.notebook = function (files, meta) {
    meta = meta || {}; files = files || {};
    var spec = RI.cleanSpec(meta.spec || {}), m = RI.MODEL[meta.model] || null, cells = [];
    var lines = function (text) { var a = String(text).split('\n'); return a.map(function (l, i) { return i < a.length - 1 ? l + '\n' : l; }); };
    var md = function (text) { cells.push({ cell_type: 'markdown', id: 'c' + cells.length, metadata: {}, source: lines(text) }); };
    var code = function (text) {
      text = String(text || '').replace(/^\n+|\s+$/g, '');
      if (text) cells.push({ cell_type: 'code', id: 'c' + cells.length, metadata: {}, execution_count: null, outputs: [], source: lines(text) });
    };
    var docOf = function (src) { var x = /^"""([\s\S]*?)"""/.exec(src || ''); return x ? x[1].split('\nRun:')[0].trim() : ''; };
    var noDoc = function (src) { return String(src || '').replace(/^"""[\s\S]*?"""\n*/, ''); };
    var role = { feature: 'feature x', target: spec.task === 'cluster' ? 'profile only' : spec.task === 'anomaly' ? 'label / watched metric' : 'target y', time: 'time t', group: 'series g', ignore: 'ignored' };
    var head = ['# ' + (meta.title || (m ? m.name : 'RoboIntern listing')), ''];
    if (m) head.push('**Model:** ' + m.name + ' (' + m.lib + ') · **Task:** ' + (RI.TASKS[spec.task] || spec.task) + ' · **Data:** `' + spec.file + '`', '', m.summary, '');
    if (meta.notes) head.push('> ' + String(meta.notes).replace(/\n/g, '\n> '), '');
    if (m && m.eq) head.push('$$' + m.eq.replace(/\n/g, ' ') + '$$', '');
    if (m && m.obj) head.push('**Objective.** $$' + m.obj.replace(/\n/g, ' ') + '$$', '');
    if (spec.columns.length) {
      head.push('| column | role | type |', '|---|---|---|');
      spec.columns.forEach(function (c) { head.push('| `' + c.name.replace(/\|/g, '\\|') + '`' + (c.key ? ' ★' : '') + ' | ' + role[c.role] + (c.known && spec.task === 'forecast' ? ', known ahead' : '') + ' | ' + c.type + ' |'); });
      head.push('');
    }
    head.push('*Written by RoboIntern on ' + today() + '. Run the cells from top to bottom. Nothing is sent to RoboIntern: the notebook only reads your file where it runs.*');
    md(head.join('\n'));
    var seen = {}, step = function (src) { var t = stepText(src, seen); if (t) md(t); code(src); };
    var reqs = String(files.requirements || '').split('\n').map(function (l) { return l.replace(/#.*$/, '').trim(); }).filter(Boolean);
    md('## Setup\nInstalls what the code needs. It takes a minute the first time.');
    code('%pip install -q ' + reqs.map(function (r) { return '"' + r + '"'; }).join(' '));
    var doc = docOf(files.train);
    var f = JSON.stringify(spec.file);
    md('## Your data\nThe next cell looks for `' + spec.file + '` next to this notebook. In Google Colab it asks you to choose the file; it then goes to the Colab computer you are using, not to us.');
    code('from pathlib import Path\n\nif not Path(' + f + ').exists():\n    try:\n        from google.colab import files  # only exists in Google Colab\n    except ImportError:\n        raise FileNotFoundError(' + JSON.stringify('Put ' + spec.file + ' next to this notebook, then run this cell again.') + ') from None\n    uploaded = list(files.upload())\n    if uploaded and uploaded[0] != ' + f + ':\n        Path(uploaded[0]).rename(' + f + ')\nsize = Path(' + f + ').stat().st_size / 1024\nprint(f"Your file is here: {size:,.0f} KB")');
    md('## The code\n' + (doc.split(/it is yours\.\n*/)[1] || 'First the tools and the settings, then one step per cell.').trim());
    var hasMain = false;
    noDoc(files.train).split(/\n{3,}/).forEach(function (b) { if (/^\s*if __name__ == "__main__":/.test(b)) hasMain = true; else if (/^DATA = /m.test(b) && /^import /m.test(b)) { var at = b.search(/^DATA = /m); code(b.slice(0, at)); md('### Your settings\nWhich column is the answer, what kind each column is, and how much is held back for the test. Change them here and run the cells again.'); step(b.slice(at)); } else step(b); });
    if (hasMain) { md('## Train and test\nNow it runs. Read the output from the top: first the race against the lazy guess, then the score on the rows that were set aside. If the real gain is near zero or changes sign between the folds, the columns do not hold the answer, and no other model will fix that.'); code('main()'); }
    if (files.predict) {
      var pdoc = docOf(files.predict), p = noDoc(files.predict).replace(/^from train import .*\n/m, '');
      var hasFn = /\ndef main\(/.test('\n' + p);
      p = p.replace(/(^|\n)def main\(/, '$1def predict_new(');
      md('## Predict\n' + (pdoc ? pdoc.split('\n')[0] : 'Use the trained model.'));
      p.split(/\n{3,}/).forEach(function (b) { if (!/^\s*if __name__ == "__main__":/.test(b)) step(b); });
      if (!hasFn) code('main(DATA, "predictions.csv")');
      else if (spec.task === 'forecast') code('predict_new()');
      else code('from pathlib import Path\n\nif Path("new.csv").exists():\n    predict_new("new.csv")\nelse:\n    print("Put the rows to score in new.csv (same columns as ' + spec.file.replace(/"/g, '') + '), then run this cell again.")');
    }
    return JSON.stringify({ cells: cells, metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python' } }, nbformat: 4, nbformat_minor: 5 }, null, 1) + '\n';
  };

  /* ------------------------------------------------------------------ dataset notation: D = {(t, g, x, y)} */
  RI.notation = function (spec) {
    var d = RI.derive(spec), parts = [], dims = [];
    if (d.time) parts.push('t_i');
    if (d.groups.length) parts.push('g_i');
    var nNum = d.num.length + d.bool.length, nCat = d.cat.length, nTxt = d.txt.length;
    if (nNum + nCat + nTxt + d.dates.length) parts.push('\\mathbf x_i');
    if (d.target || (spec.task !== 'cluster' && spec.task !== 'anomaly')) parts.push('y_i');
    if (nNum) dims.push('\\mathbb R^{' + nNum + '}');
    if (nCat) dims.push('\\mathcal C^{' + nCat + '}');
    if (nTxt) dims.push('\\Sigma^{*' + (nTxt > 1 ? nTxt : '') + '}');
    if (d.dates.length) dims.push('\\mathcal T^{' + d.dates.length + '}');
    var ySpace = spec.task === 'binary' ? '\\{0, 1\\}' : spec.task === 'multiclass' ? '\\{1, \\dots, K\\}' : '\\mathbb R';
    if (spec.task === 'cluster' || spec.task === 'anomaly') {
      var tu = '\\mathcal D = \\{(' + parts.join(', ') + ')\\}_{i=1}^{n}' + (dims.length ? ',\\quad \\mathbf x \\in ' + dims.join(' \\times ') : '');
      return tu + (spec.task === 'cluster' ? ',\\quad \\text{find } c: \\mathcal X \\to \\{1, \\dots, K\\}' : ',\\quad \\text{score } s(\\mathbf x_i),\\ \\text{flag the top } \\varepsilon');
    }
    var tex = '\\mathcal D = \\{(' + parts.join(', ') + ')\\}_{i=1}^{n}';
    if (dims.length) tex += ',\\quad \\mathbf x \\in ' + dims.join(' \\times ');
    tex += ',\\quad y \\in ' + ySpace;
    if (spec.task === 'forecast') tex += ',\\quad \\text{find } \\hat y_{T+1}, \\dots, \\hat y_{T+' + spec.horizon + '}';
    return tex;
  };

  /* ------------------------------------------------------------------ sample datasets for the Lab */
  RI.SAMPLES = [
    { key: 'bakery', name: 'Bakery, daily per shop', text: 'date,shop_id,temp_c,is_holiday,promo,footfall,loaves_sold\n2025-03-01,S01,11.5,false,true,412,188\n2025-03-01,S02,11.5,false,false,301,121\n2025-03-02,S01,9.0,false,false,380,160',
      tweak: function (c) { if (c.name === 'promo') c.key = true; }, task: 'forecast', freq: 'D', horizon: 14, rows: 'm' },
    { key: 'churn', name: 'Customer churn', text: 'customer_id,signup_date,plan,monthly_spend,support_tickets_90d,last_login_days,region,churned\nC-1001,2023-05-14,pro,49.0,0,2,EU,no\nC-1002,2024-01-02,basic,9.0,4,31,NA,yes',
      tweak: function (c) { if (c.name === 'support_tickets_90d' || c.name === 'plan') c.key = true; }, task: 'binary', rows: 's' },
    { key: 'rent', name: 'Apartment rents', text: 'listing_id\tcity\tsqm\trooms\tfloor\thas_balcony\tyear_built\tdescription\trent_eur\nL88\tLyon\t54\t2\t3\t1\t1972\tBright renovated flat near the river, quiet street\t1090\nL89\tNantes\t38\t1\t0\t0\t1995\tStudio with garden view and new kitchen\t720',
      tweak: function (c) { if (c.name === 'sqm' || c.name === 'city') c.key = true; }, task: 'regression', rows: 's' },
    { key: 'energy', name: 'Hourly grid load', text: 'timestamp,temp_c,is_workday,load_mw\n2025-01-06 00:00,-2.1,1,3412\n2025-01-06 01:00,-2.6,1,3290\n2025-01-06 02:00,-3.0,1,3204',
      tweak: function (c) { if (c.name === 'temp_c') c.key = true; }, task: 'forecast', freq: 'H', horizon: 48, rows: 'l' },
    { key: 'icecream', name: 'Monthly units', text: 'month,units\n2018-01-01,1204\n2018-02-01,1350\n2018-03-01,1802', task: 'forecast', freq: 'M', horizon: 12, rows: 'xs', intervals: true },
    { key: 'wine', name: 'Wine quality bands', text: 'fixed_acidity;volatile_acidity;citric_acid;residual_sugar;chlorides;sulphates;alcohol;quality_band\n7.4;0.70;0.00;1.9;0.076;0.56;9.4;low\n7.8;0.88;0.00;2.6;0.098;0.68;9.8;mid',
      tweak: function (c) { if (c.name === 'alcohol' || c.name === 'volatile_acidity') c.key = true; }, task: 'multiclass', rows: 's' },
    { key: 'fraud', name: 'Card transactions', text: 'txn_id,amount_eur,merchant_category,country,hour_of_day,km_from_home,card_present,is_fraud\nT-90211,42.50,grocery,FR,18,2.1,true,false\nT-90212,1890.00,electronics,NG,3,5210.4,false,true',
      tweak: function (c) { if (c.name === 'amount_eur' || c.name === 'km_from_home') { c.key = true; c.role = 'feature'; } if (c.name === 'is_fraud') c.role = 'target'; }, task: 'anomaly', rows: 'l' },
    { key: 'segments', name: 'Customer segments', text: 'customer_id,age,annual_income_k,visits_per_month,avg_basket_eur,channel,loyalty_member\nC-501,34,52,6,38.20,app,yes\nC-502,61,78,2,112.90,store,no',
      tweak: function (c) { if (c.role === 'target') c.role = 'feature'; if (c.name === 'avg_basket_eur' || c.name === 'visits_per_month') c.key = true; }, task: 'cluster', rows: 'm' },
    { key: 'latency', name: 'API latency monitor', text: 'timestamp,endpoint,p95_latency_ms\n2025-05-01 00:00,/search,182\n2025-05-01 00:00,/checkout,240\n2025-05-01 01:00,/search,175',
      tweak: function (c) { if (c.name === 'endpoint') { c.role = 'group'; c.type = 'categorical'; } }, task: 'anomaly', freq: 'H', rows: 'm' }
  ];
})();
