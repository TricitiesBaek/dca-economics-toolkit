"""
economics.py

Well economics: EUR integration and a monthly discounted cash flow
model (NPV, payout) built directly from a DCA production forecast.
"""

import numpy as np
import pandas as pd


def calculate_eur(t_forecast, q_forecast, q_econ_limit, dt_days=30.44):
    """
    Integrate a production forecast above the economic limit to get
    Estimated Ultimate Recovery (EUR).

    Parameters
    ----------
    t_forecast : array, time steps (e.g. months)
    q_forecast : array, forecasted rate at each time step
    q_econ_limit : minimum economic rate; production below this is
                   excluded (operating cost exceeds revenue)
    dt_days : days per time step, used to convert rate -> volume

    Returns
    -------
    EUR in the same volume units as q_forecast * dt_days (e.g. bbl)
    """
    mask = q_forecast > q_econ_limit
    if not np.any(mask):
        return 0.0
    q_above = q_forecast[mask]
    t_above = t_forecast[mask]
    eur_per_step = np.trapezoid(q_above, t_above)
    return eur_per_step * dt_days


def well_cash_flow(t_forecast, q_forecast, *, oil_price, royalty,
                    working_interest, operating_cost, severance_tax,
                    discount_rate, capex, q_econ_limit, days_per_month=30.44):
    """
    Build a monthly discounted cash flow model from a DCA production
    forecast.

    Parameters
    ----------
    t_forecast : array of time steps (months)
    q_forecast : array of forecasted rate at each time step (bbl/day)
    oil_price : $/bbl
    royalty : fraction paid to mineral rights owner (e.g. 0.25)
    working_interest : operator's fractional ownership share (e.g. 0.75)
    operating_cost : lease operating expense, $/bbl
    severance_tax : state severance tax rate (e.g. 0.046 for Texas)
    discount_rate : annual discount rate (e.g. 0.10)
    capex : upfront drilling + completion cost, $
    q_econ_limit : minimum economic rate (bbl/day); forecast stops here

    Returns
    -------
    dict with: npv, payout_month, df (monthly cash flow DataFrame)
    """
    monthly_discount = (1 + discount_rate) ** (1 / 12) - 1

    npv = -capex
    cumulative_cf = -capex
    payout_month = None
    rows = []

    for i, t in enumerate(t_forecast):
        q_month = q_forecast[i]
        if q_month < q_econ_limit:
            break

        prod_monthly = q_month * days_per_month
        gross_revenue = prod_monthly * oil_price
        net_revenue = gross_revenue * working_interest * (1 - royalty)

        sev_tax = gross_revenue * severance_tax
        loe = prod_monthly * working_interest * operating_cost
        net_cf = net_revenue - sev_tax - loe

        discount_factor = 1 / (1 + monthly_discount) ** t
        npv += net_cf * discount_factor
        cumulative_cf += net_cf

        rows.append({
            "month": t,
            "rate": q_month,
            "prod_bbl": prod_monthly,
            "net_cf": net_cf,
            "cum_cf": cumulative_cf,
            "npv_contribution": net_cf * discount_factor,
        })

        if cumulative_cf >= 0 and payout_month is None:
            payout_month = t

    df = pd.DataFrame(rows)
    return {"npv": npv, "payout_month": payout_month, "df": df}


def breakeven_price(eur_bbl, capex, royalty, working_interest):
    """
    Simplified breakeven oil price: the flat price at which net
    revenue over the life of the well exactly recovers CAPEX,
    ignoring discounting and operating costs (a quick screening
    metric, not a substitute for the full NPV model above).
    """
    if eur_bbl <= 0:
        return float("inf")
    return capex / (eur_bbl * (1 - royalty) * working_interest)
