# AFTERTRACE simulation methodology

Engine version **1.0.0** (`backend/app/engine/simulate.py`). The same text is stored with every run and printed in every PDF report.

AFTERTRACE is a **deterministic, rule-based** model. It does not use machine learning, random sampling or fitted probabilities. Each result follows only from the variables, relationships, decisions and constraints in the scenario.

## Model elements

| Element | Meaning |
|---|---|
| **Variable** | A quantity tracked over time. A *stock* accumulates (previous value + per-step change + effects). A *flow* is recalculated every step from its baseline (initial) value + effects. It may have min/max constraints and an optional low/high estimate. |
| **Relationship** | `source → target` with polarity (+/−), strength, mode, delay and an optional condition. |
| **Decision** | A named intervention that *adds to*, *multiplies* or *sets* a variable from a start step to an optional end step, optionally every *n* steps. Decisions can be switched on and off. |
| **Threshold** | A warning or critical level on a variable (`>`, `≥`, `<`, `≤`). |

## Calculation order for each step *t*

1. Stocks start from their value at *t − 1* plus their per-step change; flows start from their baseline.
2. Relationships are applied. The effect is `sign × strength × term`, where the term is the source value at `t − delay` (*level* mode) or the source's change between `t − delay − 1` and `t − delay` (*change* mode).
   - Delay-0 relationships are evaluated in topological (dependency) order, so effects propagate within the step. A cycle of delay-0 relationships is rejected by validation; feedback loops need a delay of at least 1.
   - Conditional relationships apply only if the condition held at the end of step *t − 1*. Conditions compare a variable with a constant or with another variable.
3. Active decisions scheduled for step *t* are applied: additions, then multiplications, then "set" operations.
4. Values are held within min/max. Each time a limit is applied it is recorded as a *constraint* event.
5. Thresholds are checked. Crossing into a threshold and recovering from it are recorded as events; large single-step changes (above the scenario's significance %, default 20%) are recorded as *significant change* events.

Every amount added in steps 1–4 is recorded per variable per step (`contributions`), which is what powers the step inspector, the consequence graph and the written explanations.

## Comparisons built into every run

* **No-decision baseline.** If any decision is active, the model is run again with all decisions off. "vs no decisions" values are the difference between the two runs.
* **Assumption range.** If any variable has a low/high estimate or any relationship has a strength range, the model is run twice more: once with every estimate at its low bound and once at its high bound. The shaded band is that range. **It is not a probability or confidence interval.**
* **Explanations** rank each variable's contributions (summed over the run for stocks, final step for flows) and describe the largest drivers, any constraint hits and the decision impact.

## Validation

Before a scenario can run, `backend/app/engine/validate.py` checks for: no variables, duplicate keys, min > max, initial values or estimates outside limits, incomplete estimates, references to missing variables, self-referencing relationships, same-step cycles, inverted decision schedules and more. Warnings (for example, zero-strength relationships, unconnected variables, delays longer than the run) do not block a run. An empty draft can be saved but not simulated.

## Limitations

- This is a hypothetical, rule-based model. Results follow only from the variables, relationships and decisions you configured; they are not predictions of what will happen.
- Relationships are linear within each condition. Real systems may respond non-linearly, saturate, or depend on factors not included in the model.
- Assumption ranges show the outcome when all estimates are at their bounds together. They do not express likelihood, and real outcomes can fall outside them.
- Values are evaluated once per step; anything that happens faster than one step is approximated.

## Templates

All five templates are validated when the backend starts. Their coefficients are **illustrative assumptions**, not measured data. Each template's documented assumptions are copied into the scenario and shown in the editor, results and PDF.

| Template | Horizon | Model size | What it explores |
|---|---|---|---|
| **Estudyante** — Student Workload | 10 weeks | 7 variables, 9 relationships, 4 decisions, 3 thresholds | Study schedules, deadlines, rest and other commitments vs. course completion and fatigue. |
| **Panimalay** — Household Budget | 12 months | 10 variables, 7 relationships, 5 decisions, 4 thresholds | Spending and saving decisions vs. cash, savings and an emergency fund (₱). |
| **Negosyo** — Small Store Inventory | 16 weeks | 8 variables, 11 relationships, 5 decisions, 4 thresholds | Restocking and purchasing policy vs. stock, lost sales and cash. |
| **Kalikupan** — Community Waste Management | 18 months | 9 variables, 11 relationships, 4 decisions, 4 thresholds | Recycling, collection capacity and generation vs. uncollected waste and landfill use. |
| **Proyekto** — Project Deadline | 20 weeks | 10 variables, 13 relationships, 4 decisions, 3 thresholds | Team size, blockers, scope and deadline decisions vs. progress, delay and crunch. |

The full assumptions for each template are in `backend/app/templates_data.py` and are returned by `GET /api/templates/{key}`.
