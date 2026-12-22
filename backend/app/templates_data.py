"""Starter templates.

Each template is a complete, runnable scenario definition. The numbers are
illustrative assumptions chosen to be plausible for a typical case; they are
documented in each template's ``assumptions`` text and every one is editable.
"""

from __future__ import annotations

from app.schemas.definition import ScenarioDefinition


def V(key, name, initial, *, unit="", kind="stock", min=None, max=None, drift=0, low=None, high=None,
      outcome=False, desc="", assumption=""):
    return {
        "key": key, "name": name, "unit": unit, "kind": kind, "initial_value": initial,
        "min_value": min, "max_value": max, "per_step_change": drift,
        "estimate_low": low, "estimate_high": high, "is_outcome": outcome,
        "description": desc, "assumption": assumption,
    }


def R(key, source, target, strength, *, neg=False, mode="level", delay=0, cond=None, desc="", low=None, high=None):
    return {
        "key": key, "source": source, "target": target, "strength": strength,
        "polarity": "negative" if neg else "positive", "mode": mode, "delay": delay,
        "condition": cond, "description": desc, "strength_low": low, "strength_high": high,
    }


def C(variable, operator, value=0, compare=None):
    return {"variable": variable, "operator": operator, "value": value, "compare_variable": compare}


def E(variable, operation, value, start=1, end=None, every=1):
    return {"variable": variable, "operation": operation, "value": value,
            "start_step": start, "end_step": end, "every": every}


def D(key, name, desc, effects, active=False):
    return {"key": key, "name": name, "description": desc, "effects": effects, "active": active}


def T(key, variable, operator, value, severity, label):
    return {"key": key, "variable": variable, "operator": operator, "value": value,
            "severity": severity, "label": label}


def auto_layout(defn: dict) -> dict:
    """Assign graph positions by dependency depth (delay-0 edges) for readable defaults."""
    keys = [v["key"] for v in defn["variables"]]
    depth = {k: 0 for k in keys}
    edges = [(r["source"], r["target"]) for r in defn["relationships"] if r.get("delay", 0) == 0]
    for _ in range(len(keys)):
        changed = False
        for s, t in edges:
            if depth[t] < depth[s] + 1:
                depth[t] = depth[s] + 1
                changed = True
        if not changed:
            break
    rows: dict[int, int] = {}
    for v in defn["variables"]:
        d = depth[v["key"]]
        row = rows.get(d, 0)
        rows[d] = row + 1
        v["position"] = {"x": d * 250, "y": row * 120}
    return defn


TEMPLATES: list[dict] = []


def _add(key, name, english, summary, defn):
    defn = auto_layout(defn)
    ScenarioDefinition.model_validate(defn)  # fail fast at import if a template is malformed
    TEMPLATES.append({"key": key, "name": name, "english_name": english, "summary": summary, "definition": defn})


# 1. Estudyante -----------------------------------------------------------------------
_add("estudyante", "Estudyante", "Student Workload Simulator",
     "How study schedules, deadlines, rest and other commitments may affect coursework completion and fatigue over a 10-week term.",
     {
    "title": "Estudyante — Student Workload",
    "description": "A student balancing coursework, sleep and other activities over a 10-week term. Explore how changes to the weekly schedule affect fatigue and course completion.",
    "assumptions": (
        "The term has 12 open assignments at the start and about 1.2 new assignments each week (≈24 in total), so each completed assignment adds about 4.2% to course completion.\n"
        "Each study hour produces about 0.13 assignments of progress; fatigue reduces output by 0.02 assignments per fatigue point.\n"
        "Fatigue is a 0–100 index: study hours and other activities add to it each week, sleep reduces it, and open deadlines add stress.\n"
        "Above a fatigue of 80, an additional exhaustion penalty applies to output.\n"
        "All coefficients are illustrative assumptions for a typical student, not measured values."
    ),
    "settings": {"duration": 10, "step_label": "week", "significance_pct": 20},
    "variables": [
        V("study_hours", "Study hours", 15, unit="h/week", kind="flow", min=0, max=70, low=12, high=18,
          desc="Hours spent studying each week.", assumption="Typical schedule estimated at 12–18 h/week."),
        V("other_activities", "Other activities", 12, unit="h/week", kind="flow", min=0, max=60,
          desc="Hours per week on non-essential activities (social media, gaming, errands)."),
        V("sleep_hours", "Sleep", 7, unit="h/night", kind="flow", min=3, max=10,
          desc="Average sleep per night during the week."),
        V("pending_assignments", "Pending assignments", 12, unit="tasks", min=0, drift=1.2,
          desc="Open assignments with upcoming deadlines. About 1.2 new ones are assigned every week."),
        V("weekly_output", "Assignments completed per week", 0, unit="tasks/week", kind="flow", min=0,
          desc="Assignments finished during the week."),
        V("fatigue", "Fatigue", 25, unit="index", min=0, max=100, low=20, high=35, outcome=True,
          desc="0 = fully rested, 100 = exhausted.", assumption="Starting fatigue estimated at 20–35."),
        V("completion", "Course completion", 0, unit="%", min=0, max=100, outcome=True,
          desc="Share of the term's ≈24 assignments completed."),
    ],
    "relationships": [
        R("study_to_output", "study_hours", "weekly_output", 0.13, low=0.11, high=0.15,
          desc="Each study hour completes about 0.13 assignments"),
        R("fatigue_to_output", "fatigue", "weekly_output", 0.02, neg=True, delay=1,
          desc="Fatigue from last week reduces how much gets done"),
        R("exhaustion_penalty", "fatigue", "weekly_output", 0.015, neg=True, delay=1, cond=C("fatigue", "gt", 80),
          desc="Above a fatigue of 80, exhaustion further reduces output"),
        R("output_clears_pending", "weekly_output", "pending_assignments", 1, neg=True,
          desc="Completed assignments are removed from the pending list"),
        R("output_to_completion", "weekly_output", "completion", 4.17,
          desc="Each completed assignment is about 4.2% of the term's work"),
        R("study_to_fatigue", "study_hours", "fatigue", 0.9,
          desc="Study workload adds fatigue"),
        R("activities_to_fatigue", "other_activities", "fatigue", 0.3,
          desc="Other activities add to fatigue"),
        R("sleep_to_fatigue", "sleep_hours", "fatigue", 2.3, neg=True,
          desc="Sleep allows recovery from fatigue"),
        R("deadline_stress", "pending_assignments", "fatigue", 0.25, delay=1,
          desc="Open deadlines create stress that adds fatigue"),
    ],
    "decisions": [
        D("increase_study", "Increase study hours", "Study 8 more hours every week.",
          [E("study_hours", "add", 8)]),
        D("reduce_activities", "Reduce unnecessary activities", "Cut other activities in half.",
          [E("other_activities", "multiply", 0.5)]),
        D("rest_day", "Take a rest day", "Every second week, take a full rest day: 3 fewer study hours that week and a recovery of 8 fatigue points.",
          [E("study_hours", "add", -3, start=2, every=2), E("fatigue", "add", -8, start=2, every=2)]),
        D("start_early", "Start assignments earlier", "Front-load work in weeks 1–4: 3 more study hours and 0.5 extra assignments per week from better planning.",
          [E("study_hours", "add", 3, start=1, end=4), E("weekly_output", "add", 0.5, start=1, end=4)]),
    ],
    "thresholds": [
        T("burnout_warning", "fatigue", "gte", 70, "warning", "Burnout risk"),
        T("burnout_critical", "fatigue", "gte", 90, "critical", "Severe exhaustion"),
        T("backlog", "pending_assignments", "gt", 15, "warning", "Assignment backlog growing"),
    ],
})

# 2. Panimalay ------------------------------------------------------------------------
_add("panimalay", "Panimalay", "Household Budget Simulator",
     "How spending and saving decisions affect a household's cash, savings and emergency fund over a year.",
     {
    "title": "Panimalay — Household Budget",
    "description": "A household with a ₱30,000 monthly income. Explore how spending and saving choices affect cash on hand, savings and the emergency fund over 12 months.",
    "assumptions": (
        "Monthly take-home income is ₱30,000 and stays constant.\n"
        "Fixed costs (rent, water, internet, school fees) are ₱6,000 per month.\n"
        "Electricity starts at ₱2,500 and rises by about ₱40 per month (rate increases and usage).\n"
        "Any money not spent stays as cash on hand; transfers to savings or the emergency fund only happen through decisions.\n"
        "Cash on hand can go negative, which means the household would need to borrow. Interest is not modeled.\n"
        "Amounts are illustrative assumptions in Philippine pesos."
    ),
    "settings": {"duration": 12, "step_label": "month", "significance_pct": 25},
    "variables": [
        V("income", "Monthly income", 30000, unit="₱", kind="flow", min=0, desc="Take-home pay each month."),
        V("food", "Food expenses", 9000, unit="₱", kind="flow", min=0, low=8000, high=10500,
          assumption="Food spending varies with prices; estimated ₱8,000–10,500."),
        V("electricity", "Electricity", 2500, unit="₱", min=0, drift=40, desc="Rises about ₱40 each month."),
        V("transport", "Transportation", 3000, unit="₱", kind="flow", min=0),
        V("discretionary", "Discretionary spending", 5000, unit="₱", kind="flow", min=0,
          desc="Eating out, shopping, entertainment."),
        V("fixed_costs", "Fixed costs", 6000, unit="₱", kind="flow", min=0, desc="Rent, water, internet, school fees."),
        V("surplus", "Monthly surplus", 0, unit="₱", kind="flow", outcome=True,
          desc="Income minus all expenses for the month."),
        V("cash", "Cash on hand", 8000, unit="₱", outcome=True, desc="Money available for day-to-day needs."),
        V("savings", "Savings", 10000, unit="₱", min=0, outcome=True),
        V("emergency_fund", "Emergency fund", 5000, unit="₱", min=0, outcome=True),
    ],
    "relationships": [
        R("income_to_surplus", "income", "surplus", 1, desc="Income adds to the monthly surplus"),
        R("food_to_surplus", "food", "surplus", 1, neg=True, desc="Food expenses reduce the surplus"),
        R("elec_to_surplus", "electricity", "surplus", 1, neg=True, desc="Electricity reduces the surplus"),
        R("transport_to_surplus", "transport", "surplus", 1, neg=True, desc="Transport reduces the surplus"),
        R("disc_to_surplus", "discretionary", "surplus", 1, neg=True, desc="Discretionary spending reduces the surplus"),
        R("fixed_to_surplus", "fixed_costs", "surplus", 1, neg=True, desc="Fixed costs reduce the surplus"),
        R("surplus_to_cash", "surplus", "cash", 1, desc="Whatever is left each month stays as cash on hand"),
    ],
    "decisions": [
        D("reduce_discretionary", "Reduce discretionary spending", "Cut discretionary spending by 40%.",
          [E("discretionary", "multiply", 0.6)]),
        D("increase_savings", "Increase savings", "Transfer ₱3,000 from cash to savings every month.",
          [E("cash", "add", -3000), E("savings", "add", 3000)]),
        D("build_emergency", "Build an emergency fund", "Transfer ₱2,000 from cash to the emergency fund every month.",
          [E("cash", "add", -2000), E("emergency_fund", "add", 2000)]),
        D("prioritise_necessities", "Allocate more to necessities", "Spend ₱1,500 more on food and ₱1,500 less on discretionary items.",
          [E("food", "add", 1500), E("discretionary", "add", -1500)]),
        D("adjust_budget", "Adjust monthly budget", "Use a commuting plan and energy-saving habits: transport −15%, electricity −10% (from month 2).",
          [E("transport", "multiply", 0.85, start=2), E("electricity", "multiply", 0.9, start=2)]),
    ],
    "thresholds": [
        T("cash_negative", "cash", "lt", 0, "critical", "Spending exceeds available cash (borrowing needed)"),
        T("cash_low", "cash", "lt", 3000, "warning", "Cash on hand running low"),
        T("deficit", "surplus", "lt", 0, "warning", "Monthly deficit"),
        T("emergency_low", "emergency_fund", "lt", 15000, "warning", "Emergency fund below one month of essentials"),
    ],
})

# 3. Negosyo --------------------------------------------------------------------------
_add("negosyo", "Negosyo", "Small Business Inventory Simulator",
     "How inventory, demand, restocking and purchasing decisions affect stock levels, lost sales and cash for a small store.",
     {
    "title": "Negosyo — Small Store Inventory",
    "description": "A neighbourhood store selling one product line. Explore how restocking quantity and frequency affect stockouts, overstock and cash over 16 weeks.",
    "assumptions": (
        "Customer demand starts at 120 units per week and grows by 2 units each week.\n"
        "Units are bought at ₱38 and sold at ₱55. Fixed operating costs are ₱1,200 per week, plus a holding cost of ₱0.50 per unit kept in stock.\n"
        "Sales in a week are limited by the stock available at the end of the previous week; demand that cannot be met is lost, not back-ordered.\n"
        "Deliveries arrive in the week they are ordered.\n"
        "The current policy is to order 400 units every 3 weeks. To change the restocking frequency, turn the current policy off and turn the weekly policy on.\n"
        "Prices and quantities are illustrative assumptions."
    ),
    "settings": {"duration": 16, "step_label": "week", "significance_pct": 30},
    "variables": [
        V("demand", "Customer demand", 120, unit="units/week", min=0, drift=2, low=105, high=135,
          desc="Units customers want to buy each week.", assumption="Starting demand estimated at 105–135 units/week."),
        V("inventory", "Inventory", 300, unit="units", min=0, outcome=True, desc="Units in stock at the end of the week (remaining stock)."),
        V("sales", "Sales", 0, unit="units/week", kind="flow", min=0, desc="Units sold during the week."),
        V("lost_sales", "Lost sales", 0, unit="units/week", kind="flow", min=0, desc="Demand that could not be met because stock ran out."),
        V("restock", "Restocking quantity", 0, unit="units", kind="flow", min=0, desc="Units delivered this week."),
        V("operating_costs", "Operating costs", 1200, unit="₱/week", kind="flow", min=0, desc="Fixed costs plus holding cost of stock."),
        V("weekly_profit", "Weekly profit", 0, unit="₱", kind="flow", desc="Revenue minus purchases and operating costs."),
        V("cash", "Cash", 20000, unit="₱", outcome=True),
    ],
    "relationships": [
        R("demand_to_sales", "demand", "sales", 1, cond=C("inventory", "gte", compare="demand"),
          desc="When enough stock is available, every unit demanded is sold"),
        R("stock_limits_sales", "inventory", "sales", 1, delay=1, cond=C("inventory", "lt", compare="demand"),
          desc="When stock is short, sales are limited to the stock left from last week"),
        R("demand_to_lost", "demand", "lost_sales", 1, desc="Demand that is not met becomes lost sales"),
        R("sales_reduce_lost", "sales", "lost_sales", 1, neg=True, desc="Sales reduce lost demand"),
        R("sales_deplete_stock", "sales", "inventory", 1, neg=True, desc="Units sold leave the inventory"),
        R("restock_adds_stock", "restock", "inventory", 1, desc="Deliveries add to inventory"),
        R("holding_cost", "inventory", "operating_costs", 0.5, delay=1, desc="Each unit held costs ₱0.50 per week to store"),
        R("revenue", "sales", "weekly_profit", 55, desc="Each unit sold earns ₱55"),
        R("purchase_cost", "restock", "weekly_profit", 38, neg=True, desc="Each unit bought costs ₱38"),
        R("costs_reduce_profit", "operating_costs", "weekly_profit", 1, neg=True, desc="Operating costs reduce profit"),
        R("profit_to_cash", "weekly_profit", "cash", 1, desc="Weekly profit is added to cash"),
    ],
    "decisions": [
        D("current_policy", "Current policy: 400 units every 3 weeks", "Order 400 units in week 1 and every third week after that.",
          [E("restock", "add", 400, start=1, every=3)], active=True),
        D("increase_inventory", "Increase inventory", "Order 150 more units with each 3-weekly delivery.",
          [E("restock", "add", 150, start=1, every=3)]),
        D("reduce_purchasing", "Reduce purchasing", "Order 30% fewer units with each 3-weekly delivery.",
          [E("restock", "multiply", 0.7, start=1, every=3)]),
        D("weekly_restock", "Restock weekly instead", "Order 135 units every week. Use instead of the current policy.",
          [E("restock", "add", 135)]),
        D("focus_fast_movers", "Adjust stock allocation", "Shift shelf space to fast-moving items, assumed to add 15 units of weekly demand from week 3.",
          [E("demand", "add", 15, start=3, end=3)]),
    ],
    "thresholds": [
        T("stockout", "lost_sales", "gt", 0, "warning", "Stockout: demand not met"),
        T("overstock", "inventory", "gt", 500, "warning", "Overstock"),
        T("cash_low", "cash", "lt", 5000, "warning", "Cash running low"),
        T("cash_negative", "cash", "lt", 0, "critical", "Cash shortfall"),
    ],
})

# 4. Kalikupan ------------------------------------------------------------------------
_add("kalikupan", "Kalikupan", "Environmental Waste Management Simulator",
     "How waste generation, collection capacity, recycling and disposal decisions affect uncollected waste and landfill use.",
     {
    "title": "Kalikupan — Community Waste Management",
    "description": "A municipality managing household waste. Explore how recycling, collection capacity and waste reduction affect uncollected waste and landfill use over 18 months.",
    "assumptions": (
        "The community generates 120 tonnes of waste per month, growing by 0.5 tonnes each month with population.\n"
        "About 15% of generated waste is recycled informally without any programme.\n"
        "Collection trucks can collect 100 tonnes per month. Collection is limited to the residual (non-recycled) waste or the capacity, whichever is lower, based on last month's levels.\n"
        "Uncollected waste accumulates in the community; about 5% of it is cleared informally each month.\n"
        "All collected waste goes to the landfill. The current landfill cell is assumed to hold about 1,800 tonnes.\n"
        "Quantities are illustrative assumptions."
    ),
    "settings": {"duration": 18, "step_label": "month", "significance_pct": 25},
    "variables": [
        V("waste_generated", "Waste generated", 120, unit="t/month", min=0, drift=0.5, low=110, high=135,
          assumption="Generation estimated at 110–135 t/month."),
        V("recycled", "Recycled materials", 0, unit="t/month", kind="flow", min=0, outcome=True),
        V("residual_waste", "Residual waste", 0, unit="t/month", kind="flow", min=0, desc="Generated waste that is not recycled."),
        V("collection_capacity", "Collection capacity", 100, unit="t/month", min=0, desc="What the collection fleet can handle per month."),
        V("waste_collected", "Waste collected", 0, unit="t/month", kind="flow", min=0),
        V("uncollected", "Uncollected this month", 0, unit="t/month", kind="flow", min=0),
        V("informal_clearing", "Informal clearing", 0, unit="t/month", kind="flow", min=0,
          desc="Waste cleared by residents and informal collectors (about 5% of the accumulated amount)."),
        V("remaining_waste", "Remaining waste in community", 40, unit="t", min=0, outcome=True,
          desc="Accumulated waste left in streets, drains and open dumps."),
        V("disposal_volume", "Landfill disposal volume", 0, unit="t", min=0, outcome=True, desc="Total tonnes sent to the landfill."),
    ],
    "relationships": [
        R("informal_recycling", "waste_generated", "recycled", 0.15, low=0.1, high=0.2,
          desc="About 15% of generated waste is recycled informally"),
        R("generated_to_residual", "waste_generated", "residual_waste", 1, desc="Generated waste becomes residual waste"),
        R("recycling_reduces_residual", "recycled", "residual_waste", 1, neg=True, desc="Recycled material is removed from residual waste"),
        R("collect_all", "residual_waste", "waste_collected", 1, cond=C("residual_waste", "lte", compare="collection_capacity"),
          desc="When capacity is sufficient, all residual waste is collected"),
        R("collect_capacity", "collection_capacity", "waste_collected", 1, cond=C("residual_waste", "gt", compare="collection_capacity"),
          desc="When residual waste exceeds capacity, collection is limited to capacity"),
        R("residual_to_uncollected", "residual_waste", "uncollected", 1, desc="Residual waste not collected is left behind"),
        R("collected_reduces_uncollected", "waste_collected", "uncollected", 1, neg=True, desc="Collected waste is not left behind"),
        R("uncollected_accumulates", "uncollected", "remaining_waste", 1, desc="Uncollected waste accumulates in the community"),
        R("remaining_to_clearing", "remaining_waste", "informal_clearing", 0.05, delay=1,
          desc="About 5% of last month's accumulated waste is cleared informally"),
        R("clearing_reduces_remaining", "informal_clearing", "remaining_waste", 1, neg=True,
          desc="Informally cleared waste is removed from the community"),
        R("collected_to_landfill", "waste_collected", "disposal_volume", 1, desc="All collected waste goes to the landfill"),
    ],
    "decisions": [
        D("increase_recycling", "Increase recycling", "Open a materials recovery facility that recycles an extra 12 t/month from month 3.",
          [E("recycled", "add", 12, start=3)]),
        D("improve_collection", "Improve waste collection", "Optimise collection routes in month 1, adding 8 t/month of capacity permanently.",
          [E("collection_capacity", "add", 8, start=1, end=1)]),
        D("reduce_generation", "Reduce waste generation", "Run a reduction campaign that lowers generation by 1 t/month each month for the first 12 months.",
          [E("waste_generated", "add", -1, start=1, end=12)]),
        D("expand_capacity", "Expand collection capacity", "Add a new truck in month 6, adding 25 t/month of capacity.",
          [E("collection_capacity", "add", 25, start=6, end=6)]),
    ],
    "thresholds": [
        T("uncollected_any", "uncollected", "gt", 5, "warning", "Collection falling short"),
        T("health_risk", "remaining_waste", "gt", 150, "critical", "Accumulated waste poses a health risk"),
        T("landfill_near_full", "disposal_volume", "gt", 1500, "warning", "Landfill cell nearing capacity"),
        T("landfill_full", "disposal_volume", "gt", 1800, "critical", "Landfill cell full"),
    ],
})
# 5. Proyekto -------------------------------------------------------------------------
_add("proyekto", "Proyekto", "Project Deadline Simulator",
     "How team size, blocked work, scope and deadline decisions affect project progress, delays and crunch.",
     {
    "title": "Proyekto — Project Deadline",
    "description": "A software team with 140 tasks and a deadline in 16 weeks. Explore how adding people, unblocking work, cutting scope or extending the deadline change progress.",
    "assumptions": (
        "The original scope is 140 tasks, and about 1 new task is added each week (scope creep).\n"
        "Each team member completes about 1.5 tasks per week. Every blocked task reduces weekly throughput by 0.4 tasks.\n"
        "About 1.2 new blockers (dependency waits) appear each week; each team member resolves about 0.2 per week.\n"
        "New team members create onboarding load equal to the number added; half of it is worked off each week, and each unit reduces throughput by 0.6 tasks.\n"
        "When fewer than 4 weeks remain before the deadline, crunch causes rework: 25% of completed work comes back as new tasks.\n"
        "Progress is measured against the original 140-task scope. Coefficients are illustrative assumptions."
    ),
    "settings": {"duration": 20, "step_label": "week", "significance_pct": 25},
    "variables": [
        V("team_size", "Team size", 5, unit="people", min=1, max=30),
        V("onboarding_load", "Onboarding load", 0, unit="people", min=0, desc="Effort absorbed by bringing new members up to speed."),
        V("onboarding_done", "Onboarding completed", 0, unit="people/week", kind="flow", min=0,
          desc="Onboarding load worked off each week (half of last week's load)."),
        V("blocked_tasks", "Blocked tasks (delays)", 6, unit="tasks", min=0, drift=1.2, low=4, high=9,
          desc="Tasks waiting on dependencies."),
        V("weeks_to_deadline", "Weeks to deadline", 16, unit="weeks", drift=-1, desc="Negative values mean the deadline has passed."),
        V("tasks_completed", "Tasks completed per week", 0, unit="tasks/week", kind="flow", min=0),
        V("remaining_tasks", "Remaining tasks", 140, unit="tasks", min=0, drift=1, outcome=True),
        V("progress", "Completion progress", 0, unit="%", min=0, max=100, outcome=True, desc="Measured against the original 140-task scope."),
        V("utilization", "Resource utilization", 40, unit="%", kind="flow", min=0, max=150, outcome=True,
          desc="Workload relative to the team's capacity. Above 100% means the team is overallocated."),
        V("delay_days", "Accumulated waiting time", 0, unit="days", min=0, desc="Working days lost waiting on blocked tasks."),
    ],
    "relationships": [
        R("team_throughput", "team_size", "tasks_completed", 1.5, low=1.2, high=1.8, desc="Each person completes about 1.5 tasks per week"),
        R("onboarding_drag", "onboarding_load", "tasks_completed", 0.6, neg=True, delay=1, desc="Onboarding new members slows the team"),
        R("blockers_drag", "blocked_tasks", "tasks_completed", 0.4, neg=True, delay=1, desc="Blocked tasks reduce weekly throughput"),
        R("team_resolves_blockers", "team_size", "blocked_tasks", 0.2, neg=True, desc="Each person resolves about 0.2 blockers per week"),
        R("new_people_onboarding", "team_size", "onboarding_load", 1, mode="change", desc="Each person added creates one unit of onboarding load"),
        R("onboarding_progress", "onboarding_load", "onboarding_done", 0.5, delay=1,
          desc="Half of last week's onboarding load is worked off"),
        R("onboarding_reduces", "onboarding_done", "onboarding_load", 1, neg=True,
          desc="Completed onboarding reduces the remaining load"),
        R("completed_reduces_remaining", "tasks_completed", "remaining_tasks", 1, neg=True, desc="Completed tasks are removed from the backlog"),
        R("completed_to_progress", "tasks_completed", "progress", 0.714, desc="Each task is about 0.71% of the original scope"),
        R("crunch_rework", "tasks_completed", "remaining_tasks", 0.25, cond=C("weeks_to_deadline", "lt", 4),
          desc="Under deadline crunch, a quarter of completed work needs rework"),
        R("backlog_utilization", "remaining_tasks", "utilization", 0.5, delay=1, desc="A larger backlog raises utilization"),
        R("team_lowers_utilization", "team_size", "utilization", 3, neg=True, desc="More people spread the workload"),
        R("blocked_wait", "blocked_tasks", "delay_days", 0.5, desc="Each blocked task costs about half a day of waiting per week"),
    ],
    "decisions": [
        D("add_resources", "Add resources", "Add 3 people to the team in week 4.",
          [E("team_size", "add", 3, start=4, end=4)]),
        D("reassign_tasks", "Reassign tasks", "Every 4 weeks from week 2, reassign work around dependencies to clear 3 blocked tasks.",
          [E("blocked_tasks", "add", -3, start=2, every=4)]),
        D("change_priorities", "Change task priorities", "In week 2, defer 15 low-priority tasks to a later release.",
          [E("remaining_tasks", "add", -15, start=2, end=2)]),
        D("extend_deadline", "Extend deadline", "Agree a 4-week extension at the start of the project.",
          [E("weeks_to_deadline", "add", 4, start=1, end=1)]),
    ],
    "thresholds": [
        T("overallocated", "utilization", "gt", 100, "warning", "Team overallocated"),
        T("past_deadline", "weeks_to_deadline", "lt", 0, "critical", "Deadline passed"),
        T("blockers_high", "blocked_tasks", "gt", 10, "warning", "Many tasks blocked"),
    ],
})
TEMPLATES_BY_KEY = {t["key"]: t for t in TEMPLATES}
