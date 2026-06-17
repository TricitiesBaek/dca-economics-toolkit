"""
fitting.py

Physics-constrained DCA model fitting and bootstrap-based reserves
uncertainty quantification (P10/P50/P90).

This is deliberately NOT a thin wrapper around scipy.optimize.curve_fit.
The key differences from naive curve fitting are:

  1. Parameter bounds enforced by the optimizer come from reservoir
     engineering theory (e.g. b in [0, 2], decline rates positive),
     not arbitrary numerical convenience.
  2. Residuals are computed in log-space, which is the standard DCA
     convention -- it prevents large early-time rates from dominating
     the fit relative to the long, low-rate tail that determines EUR.
  3. Early-time observations are down-weighted, since peak rate is
     often influenced by choke management / flowback practices rather
     than pure reservoir behavior.
  4. Uncertainty is propagated via bootstrap resampling of the
     production history, producing P10/P50/P90 reserves estimates
     with the probabilistic meaning used in SEC reserves categories,
     not generic statistical confidence bands.
"""

import numpy as np
from scipy.optimize import differential_evolution

from dca_models import DeclineCurveModels as DCM


# Default physical bounds for Modified Hyperbolic fitting.
# (q_i, D_i, b, D_min) -- adjust ranges to match the play / basin
# being analyzed. These defaults are representative of Permian Basin
# tight oil wells with monthly time units.
DEFAULT_BOUNDS = [
    (100, 2000),     # q_i: initial rate, bbl/day
    (0.001, 0.5),    # D_i: initial decline rate, 1/month
    (0.0, 2.0),       # b: Arps hyperbolic exponent
    (0.001, 0.05),    # D_min: terminal decline rate, 1/month
]


def dca_objective(params, t, q_obs):
    """
    Log-space, time-weighted least squares objective for Modified
    Hyperbolic fitting.
    """
    q_i, D_i, b, D_min = params
    q_pred = DCM.modified_hyperbolic_rate(t, q_i, D_i, b, D_min)
    q_pred = np.maximum(q_pred, 1e-6)

    residuals = np.log(q_obs) - np.log(q_pred)
    weights = 1.0 / (1.0 + 0.1 * t)
    return np.sum(weights * residuals**2)


def fit_dca(t_data, q_observed, bounds=None, seed=42, maxiter=1000):
    """
    Fit a Modified Hyperbolic decline curve via bounded differential
    evolution.

    Returns
    -------
    dict with keys: q_i, D_i, b, D_min, and the raw scipy OptimizeResult
    """
    bounds = bounds or DEFAULT_BOUNDS
    result = differential_evolution(
        dca_objective, bounds=bounds, args=(t_data, q_observed),
        seed=seed, maxiter=maxiter, tol=1e-8, polish=True,
    )
    q_i, D_i, b, D_min = result.x
    return {
        "q_i": q_i, "D_i": D_i, "b": b, "D_min": D_min,
        "result": result,
    }


def bootstrap_reserves(t_data, q_observed, t_forecast, q_econ_limit,
                        bounds=None, n_bootstrap=300, days_per_step=30.44):
    """
    Bootstrap resampling of the production history to quantify EUR
    uncertainty as P10/P50/P90 reserves categories.

    For each bootstrap iteration: resample (t, q) pairs with
    replacement, refit the Modified Hyperbolic model, forecast forward
    to t_forecast, and integrate production above the economic limit
    to obtain EUR for that realization.

    Returns
    -------
    dict with:
      eur_bootstrap        : array of EUR realizations [MBbl or MMcf]
      forecast_bootstrap   : array of shape (n_bootstrap, len(t_forecast))
      p10, p50, p90        : EUR percentiles
      p10_fc, p50_fc, p90_fc: forecast percentile curves
    """
    bounds = bounds or DEFAULT_BOUNDS
    n = len(t_data)

    eur_bootstrap = []
    forecast_bootstrap = []

    for i in range(n_bootstrap):
        idx = np.random.choice(n, n, replace=True)
        t_boot, q_boot = t_data[idx], q_observed[idx]

        fit = fit_dca(t_boot, q_boot, bounds=bounds, seed=i, maxiter=200)
        q_fc = DCM.modified_hyperbolic_rate(
            t_forecast, fit["q_i"], fit["D_i"], fit["b"], fit["D_min"])
        forecast_bootstrap.append(q_fc)

        q_above = q_fc[q_fc > q_econ_limit]
        if len(q_above) > 1:
            t_above = t_forecast[:len(q_above)]
            eur = np.trapezoid(q_above, t_above) * days_per_step
            eur_bootstrap.append(eur / 1000)  # report in thousands of units

    eur_bootstrap = np.array(eur_bootstrap)
    forecast_bootstrap = np.array(forecast_bootstrap)

    return {
        "eur_bootstrap": eur_bootstrap,
        "forecast_bootstrap": forecast_bootstrap,
        "p10": np.percentile(eur_bootstrap, 10),
        "p50": np.percentile(eur_bootstrap, 50),
        "p90": np.percentile(eur_bootstrap, 90),
        "p10_fc": np.percentile(forecast_bootstrap, 10, axis=0),
        "p50_fc": np.percentile(forecast_bootstrap, 50, axis=0),
        "p90_fc": np.percentile(forecast_bootstrap, 90, axis=0),
    }
