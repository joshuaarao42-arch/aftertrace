import copy
import json

import pytest
from pydantic import ValidationError

from app.engine.simulate import simulate, topo_order
from app.engine.validate import has_errors, validate_definition
from app.schemas.definition import ScenarioDefinition
from app.templates_data import TEMPLATES


def make(variables, relationships=(), decisions=(), thresholds=(), duration=5, **settings):
    return ScenarioDefinition.model_validate({
        "title": "t",
        "settings": {"duration": duration, "step_label": "step", **settings},
        "variables": list(variables),
        "relationships": list(relationships),
        "decisions": list(decisions),
        "thresholds": list(thresholds),
    })


def var(key, initial, **kw):
    return {"key": key, "name": key.title(), "initial_value": initial, **kw}


def rel(key, s, t, strength, **kw):
    return {"key": key, "source": s, "target": t, "strength": strength, **kw}


def codes(defn):
    return {i.code for i in validate_definition(defn)}


# --- core calculation ----------------------------------------------------------------

def test_stock_accumulates_per_step_change():
    r = simulate(make([var("a", 10, per_step_change=2)], duration=3))
    assert r["variables"]["a"]["values"] == [10, 12, 14, 16]


def test_flow_recalculates_from_baseline_each_step():
    d = make([var("src", 5), var("f", 1, kind="flow")], [rel("r", "src", "f", 2)], duration=3)
    # flow = baseline 1 + 2 * src(5) every step, it does not accumulate
    assert simulate(d)["variables"]["f"]["values"] == [1, 11, 11, 11]


def test_level_relationship_into_stock_accumulates():
    d = make([var("income", 100, kind="flow"), var("savings", 0)], [rel("r", "income", "savings", 0.5)], duration=4)
    assert simulate(d)["variables"]["savings"]["values"] == [0, 50, 100, 150, 200]


def test_negative_polarity_subtracts():
    d = make([var("cost", 30, kind="flow"), var("cash", 100)], [rel("r", "cost", "cash", 1, polarity="negative")], duration=2)
    assert simulate(d)["variables"]["cash"]["values"] == [100, 70, 40]


def test_same_step_propagation_follows_dependency_order():
    # declared out of order on purpose: c depends on b depends on a
    d = make(
        [var("c", 0, kind="flow"), var("b", 0, kind="flow"), var("a", 1, per_step_change=1)],
        [rel("ab", "a", "b", 2), rel("bc", "b", "c", 3)],
        duration=2,
    )
    assert topo_order(d) == ["a", "b", "c"]
    r = simulate(d)["variables"]
    assert r["a"]["values"] == [1, 2, 3]
    assert r["b"]["values"] == [0, 4, 6]
    assert r["c"]["values"] == [0, 12, 18]


def test_change_mode_uses_difference_of_source():
    d = make(
        [var("team", 5), var("onboarding", 0)],
        [rel("r", "team", "onboarding", 1, mode="change")],
        [{"key": "hire", "name": "Hire", "active": True, "effects": [{"variable": "team", "operation": "add", "value": 3, "start_step": 2, "end_step": 2}]}],
        duration=4,
    )
    r = simulate(d)["variables"]
    assert r["team"]["values"] == [5, 5, 8, 8, 8]
    assert r["onboarding"]["values"] == [0, 0, 3, 3, 3]


def test_delay_reads_earlier_step():
    d = make([var("a", 1, per_step_change=1), var("b", 0, kind="flow")], [rel("r", "a", "b", 10, delay=2)], duration=4)
    # b[t] = 10 * a[t-2]; before step 0 the initial value is used
    assert simulate(d)["variables"]["b"]["values"] == [0, 10, 10, 20, 30]


def test_feedback_loop_with_delay_is_allowed_and_evaluated():
    d = make(
        [var("x", 10), var("y", 0, kind="flow")],
        [rel("xy", "x", "y", 0.5), rel("yx", "y", "x", 1, delay=1, polarity="negative")],
        duration=3,
    )
    assert not has_errors(validate_definition(d))
    r = simulate(d)["variables"]
    # x[t] = x[t-1] - y[t-1]; y[t] = 0.5 * x[t]
    assert r["x"]["values"] == [10, 10, 5, 2.5]
    assert r["y"]["values"] == [0, 5, 2.5, 1.25]


def test_condition_against_constant_uses_previous_step():
    d = make(
        [var("level", 0, per_step_change=10), var("alarm", 0, kind="flow")],
        [rel("r", "level", "alarm", 1, condition={"variable": "level", "operator": "gte", "value": 20})],
        duration=4,
    )
    # level: 0,10,20,30,40 ; condition checked on level[t-1] >= 20 -> active from t=3
    assert simulate(d)["variables"]["alarm"]["values"] == [0, 0, 0, 30, 40]


def test_condition_against_other_variable_implements_minimum():
    # sales = min(demand, stock) with two conditional relationships
    d = make(
        [var("demand", 50, kind="flow"), var("stock", 120), var("sales", 0, kind="flow")],
        [
            rel("full", "demand", "sales", 1, condition={"variable": "stock", "operator": "gte", "compare_variable": "demand"}),
            rel("partial", "stock", "sales", 1, delay=1, condition={"variable": "stock", "operator": "lt", "compare_variable": "demand"}),
            rel("deplete", "sales", "stock", 1, polarity="negative"),
        ],
        duration=4,
    )
    r = simulate(d)["variables"]
    assert r["stock"]["values"] == [120, 70, 20, 0, 0]
    assert r["sales"]["values"] == [0, 50, 50, 20, 0]


def test_decision_operations_and_schedule():
    d = make(
        [var("a", 10, kind="flow"), var("b", 10, kind="flow"), var("c", 10, kind="flow")],
        decisions=[{"key": "d", "name": "D", "active": True, "effects": [
            {"variable": "a", "operation": "add", "value": 5, "start_step": 2, "end_step": 4},
            {"variable": "b", "operation": "multiply", "value": 0.5, "every": 2},
            {"variable": "c", "operation": "set", "value": 99, "start_step": 3, "end_step": 3},
        ]}],
        duration=5,
    )
    r = simulate(d)["variables"]
    assert r["a"]["values"] == [10, 10, 15, 15, 15, 10]
    assert r["b"]["values"] == [10, 5, 10, 5, 10, 5]
    assert r["c"]["values"] == [10, 10, 10, 99, 10, 10]


def test_inactive_decisions_are_ignored():
    d = make([var("a", 1)], decisions=[{"key": "d", "name": "D", "active": False, "effects": [{"variable": "a", "operation": "add", "value": 5}]}], duration=2)
    r = simulate(d)
    assert r["variables"]["a"]["values"] == [1, 1, 1]
    assert r["summary"]["has_baseline"] is False


def test_constraints_clamp_and_record_event():
    d = make([var("f", 90, per_step_change=8, max_value=100, min_value=0)], duration=3)
    r = simulate(d)
    assert r["variables"]["f"]["values"] == [90, 98, 100, 100]
    ev = [e for e in r["events"] if e["type"] == "constraint"]
    assert len(ev) == 1 and ev[0]["step"] == 2 and ev[0]["variable"] == "f"
    assert r["variables"]["f"]["explanation"]["clamped"] == {"min": 0, "max": 2}
    assert "maximum" in r["variables"]["f"]["explanation"]["text"]


def test_thresholds_detect_crossing_and_recovery():
    d = make(
        [var("x", 0, kind="flow")],
        decisions=[{"key": "spike", "name": "Spike", "active": True, "effects": [{"variable": "x", "operation": "set", "value": 50, "start_step": 2, "end_step": 3}]}],
        thresholds=[{"key": "hi", "variable": "x", "operator": "gt", "value": 40, "severity": "critical", "label": "Too high"}],
        duration=5,
    )
    r = simulate(d)
    th = r["thresholds"][0]
    assert th["violated"] and th["first_step"] == 2 and th["steps_violated"] == 2 and th["worst_value"] == 50
    assert th["final_violated"] is False
    types = [(e["type"], e["step"]) for e in r["events"] if e["type"].startswith("threshold")]
    assert types == [("threshold", 2), ("threshold_recovered", 4)]
    assert r["summary"]["critical_violations"] == 1


def test_results_are_deterministic_and_repeatable():
    for t in TEMPLATES:
        d = ScenarioDefinition.model_validate(t["definition"])
        a = json.dumps(simulate(d), sort_keys=True)
        b = json.dumps(simulate(ScenarioDefinition.model_validate(copy.deepcopy(t["definition"]))), sort_keys=True)
        assert a == b, t["key"]


def test_explanation_identifies_drivers_and_decision_impact():
    d = make(
        [var("study", 10, kind="flow"), var("fatigue", 0)],
        [rel("sf", "study", "fatigue", 1, description="Studying is tiring")],
        [{"key": "more", "name": "Study more", "active": True, "effects": [{"variable": "study", "operation": "add", "value": 2}]}],
        duration=3,
    )
    r = simulate(d)
    ex = r["variables"]["fatigue"]["explanation"]
    assert ex["final"] == 36 and ex["change"] == 36
    assert ex["drivers"][0]["source"] == "rel:sf" and ex["drivers"][0]["amount"] == 36
    assert ex["decision_impact"] == 6  # baseline without decision would be 30
    assert "Studying is tiring" in ex["text"] and "higher" in ex["text"]
    assert r["variables"]["fatigue"]["baseline"] == [0, 10, 20, 30]


def test_contributions_sum_to_value_change():
    for t in TEMPLATES:
        d = ScenarioDefinition.model_validate(t["definition"])
        r = simulate(d)
        for v in d.variables:
            vals = r["variables"][v.key]["values"]
            for step in range(1, d.settings.duration + 1):
                contrib = sum(r["variables"][v.key]["contributions"][step].values())
                base = vals[step - 1] if v.kind == "stock" else v.initial_value
                assert vals[step] == pytest.approx(base + contrib, abs=1e-6), (t["key"], v.key, step)


def test_uncertainty_produces_assumption_range_not_probability():
    d = make(
        [var("a", 10, estimate_low=8, estimate_high=12), var("b", 0)],
        [rel("r", "a", "b", 1, strength_low=0.5, strength_high=2)],
        duration=2,
    )
    r = simulate(d)
    rng = r["variables"]["b"]["range"]
    assert r["summary"]["has_uncertainty"]
    assert rng["at_low_estimates"] == 8  # 2 steps * 0.5 * 8
    assert rng["at_high_estimates"] == 48  # 2 steps * 2 * 12
    assert rng["low"][2] <= r["variables"]["b"]["values"][2] <= rng["high"][2]
    assert "probability" not in json.dumps(rng)


def test_relationship_effect_totals_reported():
    d = make([var("a", 2, kind="flow"), var("b", 0)], [rel("r", "a", "b", 3)], duration=4)
    r = simulate(d)
    assert r["relationships"]["r"]["total_effect"] == 24
    assert r["relationships"]["r"]["active_steps"] == 4


# --- validation ----------------------------------------------------------------------

def test_detects_same_step_cycle():
    d = make([var("a", 1), var("b", 1)], [rel("ab", "a", "b", 1), rel("ba", "b", "a", 1)])
    issues = validate_definition(d)
    cyc = [i for i in issues if i.code == "cycle"]
    assert cyc and cyc[0].level == "error" and set(cyc[0].refs) == {"a", "b"}
    with pytest.raises(ValueError):
        simulate(d)


def test_detects_self_reference_and_missing_variables():
    d = make([var("a", 1)], [rel("aa", "a", "a", 1), rel("ax", "a", "x", 1)])
    c = codes(d)
    assert {"self_reference", "missing_variable"} <= c


def test_detects_bounds_and_estimate_errors():
    d = make([
        var("a", 5, min_value=10, max_value=0),
        var("b", 5, estimate_low=6, estimate_high=9),
        var("c", 5, estimate_low=1),
    ])
    c = codes(d)
    assert {"bounds_order", "initial_out_of_bounds", "estimate_range", "estimate_incomplete"} <= c


def test_detects_duplicate_keys_and_bad_decision_refs():
    d = make(
        [var("a", 1), var("a", 2)],
        decisions=[{"key": "d", "name": "D", "effects": [{"variable": "zz", "operation": "add", "value": 1, "start_step": 3, "end_step": 2}]}],
    )
    assert {"duplicate_key", "missing_variable", "step_order"} <= codes(d)


def test_schema_rejects_invalid_values():
    with pytest.raises(ValidationError):
        make([var("Bad Key", 1)])
    with pytest.raises(ValidationError):
        make([var("a", float("nan"))])
    with pytest.raises(ValidationError):
        make([var("a", 1), var("b", 1)], [rel("r", "a", "b", -1)])
    with pytest.raises(ValidationError):
        make([var("a", 1)], duration=0)


def test_all_templates_are_valid_and_runnable():
    assert len(TEMPLATES) == 5
    for t in TEMPLATES:
        d = ScenarioDefinition.model_validate(t["definition"])
        assert not has_errors(validate_definition(d)), t["key"]
        assert d.variables and d.relationships and d.decisions and d.thresholds and d.assumptions
        r = simulate(d)
        assert r["summary"]["outcomes"], t["key"]
        # every decision changes something when activated on its own
        for dec in d.decisions:
            alt = copy.deepcopy(t["definition"])
            for x in alt["decisions"]:
                x["active"] = x["key"] == dec.key
            ra = simulate(ScenarioDefinition.model_validate(alt))
            assert ra["summary"]["has_baseline"], (t["key"], dec.key)
