# Decline Curve Analysis & Well Economics Toolkit

A from-scratch implementation of decline curve analysis (DCA), reserves uncertainty quantification, and well economics modeling — built to bridge a research background in computational reservoir engineering (physics-based simulation, ensemble data assimilation) into industry-standard production forecasting and economic evaluation practice.

## Why this exists

Decline curve analysis is the production forecasting and reserves-booking method used throughout the oil & gas industry (SEC reserves reporting, acquisition screening, budget forecasting). It looks like a curve-fitting problem on the surface, but it is built on physical constraints, regulatory conventions, and economic logic that a naive fit ignores. This project implements DCA the way it's actually used in practice — not just `scipy.optimize.curve_fit` — and connects it end-to-end to a well economics (NPV/IRR/payout) model.

Background: PhD in Petroleum Engineering (Texas A&M), current work in reservoir engineering, geologic carbon sequestration, and AI-driven subsurface modeling at a DOE national laboratory. This project was built to develop fluency with industry-standard reserves and economics workflows that complement that research background.

## What's implemented

**Decline curve models** (`src/dca_models.py`)
- Exponential, Hyperbolic, Harmonic (classic Arps, 1945)
- Modified Hyperbolic — the industry standard for unconventional/shale wells, with explicit switch logic from hyperbolic to terminal exponential decline
- Stretched Exponential (SEPD) — a modern, physically-motivated alternative that avoids the infinite-EUR problem inherent to b > 1 hyperbolic fits

**Fitting methodology** (`src/fitting.py`)
- Bounded, physics-constrained optimization (differential evolution) rather than unconstrained curve fitting — `b` is restricted to `[0, 2]`, decline rates are restricted to positive physical ranges
- Log-space weighted residuals (standard DCA convention — prevents early high-rate data from dominating the fit)
- Bootstrap resampling to generate P10/P50/P90 reserves estimates with their SEC-convention probabilistic meaning, not just generic confidence intervals

**Well economics** (`src/economics.py`)
- Monthly discounted cash flow model from a DCA production forecast
- NPV, payout period, breakeven price
- Royalty, working interest, severance tax, and LOE (lease operating expense) terms modeled explicitly

**Why this isn't just curve fitting** — documented explicitly in the notebook, because this distinction is the difference between a generic ML exercise and an industry-credible reserves workflow:
1. Physical bounds on parameters derived from reservoir engineering theory, not arbitrary math
2. Explicit switch logic between flow regimes (transient → boundary-dominated)
3. Parameters carry physical meaning (`D_i` → permeability/drainage area, `b` → drive mechanism, `q_i` → completion quality) rather than being free-floating fit coefficients
4. Economic limit truncation — forecasts stop where operating cost exceeds revenue, which a pure mathematical fit has no concept of
5. P10/P50/P90 outputs map to regulatory reserves categories, not generic statistical percentiles

## Repository structure

```
dca-economics-toolkit/
├── notebooks/
│   └── dca_tutorial.ipynb       Full walkthrough with executed outputs and plots
├── src/
│   ├── dca_models.py            Arps + modified hyperbolic + SEPD model classes
│   ├── fitting.py                Bounded optimization + bootstrap uncertainty
│   └── economics.py              NPV / cash flow / payout calculation
├── dashboard/
│   └── well_economics_dashboard.jsx   Interactive sensitivity dashboard (React)
├── data/
│   └── sample_rrc_well.csv       Sample production data in Texas RRC format
├── outputs/
│   └── dca_tutorial_result.png   Saved figure from the notebook run
├── requirements.txt
└── README.md
```

## Interactive economics dashboard

`dashboard/well_economics_dashboard.jsx` is a standalone React component that turns the static NPV/cash flow analysis into a live sensitivity tool — sliders for oil price, CAPEX, royalty, working interest, LOE, and discount rate, with real-time NPV, payout, and a tornado chart showing which parameter drives the most economic risk.

To run it locally:
```bash
npx create-react-app well-economics-demo
cd well-economics-demo
npm install recharts
cp ../dashboard/well_economics_dashboard.jsx src/App.jsx
npm start
```
Or open it directly in [StackBlitz](https://stackblitz.com) using a React template.

## Data sources for real well analysis

The notebook includes a synthetic well calibrated to realistic Permian Basin Wolfcamp parameters, plus a template matching the [Texas Railroad Commission](https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/) production data format, so the same pipeline can be pointed at real public well data.

## Running the notebook

```bash
pip install -r requirements.txt
jupyter notebook notebooks/dca_tutorial.ipynb
```

## Background and motivation

This project was built while studying the gap between research-oriented subsurface modeling (physics-based simulation, ensemble Kalman filtering for history matching, ML surrogate modeling) and the production-engineering and reserves-economics fluency expected in industry reservoir engineering and energy-analytics roles. The modified hyperbolic decline model implemented here is structurally the same forecasting tool used in SEC reserves reporting and asset valuation at operators and energy advisory firms.
