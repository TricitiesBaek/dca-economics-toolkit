"""
dca_models.py

Decline curve models: classic Arps family (Exponential, Hyperbolic,
Harmonic), the industry-standard Modified Hyperbolic for unconventional
wells, and the Stretched Exponential (SEPD) alternative.

Reference: Arps, J.J. (1945), "Analysis of Decline Curves",
Transactions of the AIME, 160(1), 228-247.
"""

import numpy as np


class DeclineCurveModels:
    """
    Standard Arps decline curve models plus modern variants used in
    unconventional reservoir reserves estimation.

    Each rate model is paired with its analytical cumulative production
    integral where a closed form exists, and an instantaneous decline
    rate function D(t) for diagnostic plotting.
    """

    @staticmethod
    def exponential_rate(t, q_i, D):
        """
        Exponential decline (Arps b = 0).

        q(t) = q_i * exp(-D*t)

        Physical meaning: constant fractional decline rate. Common in
        mature conventional reservoirs and as the terminal segment of
        a modified hyperbolic forecast.
        """
        return q_i * np.exp(-D * t)

    @staticmethod
    def exponential_cumulative(t, q_i, D):
        """Analytical cumulative production for exponential decline."""
        return (q_i / D) * (1 - np.exp(-D * t))

    @staticmethod
    def hyperbolic_rate(t, q_i, D_i, b):
        """
        Hyperbolic decline (Arps general case).

        q(t) = q_i / (1 + b*D_i*t)^(1/b)

        Physical meaning: a decline rate that itself decreases over
        time. Most commonly used Arps variant in practice; for shale
        wells the best-fit b frequently exceeds the original [0, 1]
        bound Arps derived for boundary-dominated flow, reflecting
        extended transient flow regimes (see Modified Hyperbolic below
        for why this requires a terminal-decline correction).
        """
        return q_i / (1 + b * D_i * t) ** (1 / b)

    @staticmethod
    def hyperbolic_cumulative(t, q_i, D_i, b):
        """
        Analytical cumulative production for hyperbolic decline.
        Falls back to the harmonic closed form when b -> 1.
        """
        if abs(b - 1.0) < 1e-6:
            return (q_i / D_i) * np.log(1 + D_i * t)
        q_t = DeclineCurveModels.hyperbolic_rate(t, q_i, D_i, b)
        return (q_i**b / (D_i * (1 - b))) * (q_i**(1 - b) - q_t**(1 - b))

    @staticmethod
    def harmonic_rate(t, q_i, D_i):
        """Harmonic decline: special case of hyperbolic with b = 1."""
        return q_i / (1 + D_i * t)

    @staticmethod
    def modified_hyperbolic_rate(t, q_i, D_i, b, D_min):
        """
        Modified Hyperbolic — the industry standard for unconventional
        (shale/tight) wells.

        Phase 1: hyperbolic decline while the instantaneous decline
                 rate D(t) exceeds a specified terminal decline D_min.
        Phase 2: exponential decline at the fixed rate D_min once
                 reached, continued for the remainder of the forecast.

        This is the standard fix for the fact that a pure hyperbolic
        fit with b > 1 yields an infinite EUR — physically impossible,
        since no real reservoir produces forever. Forcing a switch to
        exponential decline bounds the forecast.

        The switch time t_switch is where the instantaneous hyperbolic
        decline rate D(t) = D_i / (1 + b*D_i*t) first equals D_min:

            t_switch = (D_i/D_min - 1) / (b * D_i)
        """
        t_switch = (D_i / D_min - 1) / (b * D_i)

        t_arr = np.atleast_1d(t).astype(float)
        q = np.zeros_like(t_arr)

        mask_hyp = t_arr <= t_switch
        if np.any(mask_hyp):
            q[mask_hyp] = DeclineCurveModels.hyperbolic_rate(
                t_arr[mask_hyp], q_i, D_i, b)

        mask_exp = t_arr > t_switch
        if np.any(mask_exp):
            q_switch = DeclineCurveModels.hyperbolic_rate(t_switch, q_i, D_i, b)
            q[mask_exp] = DeclineCurveModels.exponential_rate(
                t_arr[mask_exp] - t_switch, q_switch, D_min)

        return q if len(q) > 1 else q[0]

    @staticmethod
    def sepd_rate(t, q_i, tau, n):
        """
        Stretched Exponential Production Decline (SEPD).

        q(t) = q_i * exp(-(t/tau)^n)

        A physically-motivated alternative to modified hyperbolic,
        derived from a distribution of pore sizes / flow paths in
        tight rock. Its functional form is inherently bounded (no
        b > 1 infinite-EUR issue), at the cost of less familiarity
        among reserves auditors compared to Arps-based conventions.

        tau: characteristic decline time
        n:   stretching exponent / heterogeneity index, 0 < n < 1
        """
        return q_i * np.exp(-(t / tau) ** n)

    @staticmethod
    def instantaneous_decline_rate(t, q_i, D_i, b):
        """
        D(t) = -dq/dt / q = D_i / (1 + b*D_i*t)

        Shows how the decline rate itself evolves: constant for
        exponential decline (b=0), monotonically decreasing for
        hyperbolic decline (b>0). Useful as a diagnostic plot for
        identifying which Arps regime a well's production history
        is consistent with.
        """
        return D_i / (1 + b * D_i * t)
