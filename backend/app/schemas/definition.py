"""Scenario definition schema.

A *definition* is the complete, self-contained description of a scenario that the
simulation engine consumes. It is used for API payloads, for version history
snapshots, and as the frozen input stored with every simulation run (so runs are
reproducible even after the scenario is edited).
"""

from __future__ import annotations

import math
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

KEY_PATTERN = r"^[a-z][a-z0-9_]{0,39}$"
MAX_ABS_VALUE = 1e12


def _finite(v: Optional[float]) -> Optional[float]:
    if v is None:
        return v
    if not math.isfinite(v):
        raise ValueError("must be a finite number")
    if abs(v) > MAX_ABS_VALUE:
        raise ValueError(f"must be between -{MAX_ABS_VALUE:g} and {MAX_ABS_VALUE:g}")
    return v


class _Base(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Position(_Base):
    x: float = 0
    y: float = 0


class VariableDef(_Base):
    key: str = Field(pattern=KEY_PATTERN)
    name: str = Field(min_length=1, max_length=80)
    unit: str = Field(default="", max_length=24)
    kind: Literal["stock", "flow"] = "stock"
    initial_value: float
    min_value: Optional[float] = None
    max_value: Optional[float] = None
    per_step_change: float = 0
    estimate_low: Optional[float] = None
    estimate_high: Optional[float] = None
    is_outcome: bool = False
    description: str = Field(default="", max_length=600)
    assumption: str = Field(default="", max_length=600)
    position: Position = Field(default_factory=Position)

    _check = field_validator(
        "initial_value", "min_value", "max_value", "per_step_change", "estimate_low", "estimate_high"
    )(_finite)


class ConditionDef(_Base):
    """The relationship applies only while ``variable <operator> (compare_variable or value)``
    held at the end of the previous step."""

    variable: str = Field(pattern=KEY_PATTERN)
    operator: Literal["gt", "gte", "lt", "lte"]
    value: float = 0
    compare_variable: Optional[str] = Field(default=None, pattern=KEY_PATTERN)

    _check = field_validator("value")(_finite)


class RelationshipDef(_Base):
    key: str = Field(pattern=KEY_PATTERN)
    source: str = Field(pattern=KEY_PATTERN)
    target: str = Field(pattern=KEY_PATTERN)
    polarity: Literal["positive", "negative"] = "positive"
    strength: float = Field(ge=0, le=1e6)
    strength_low: Optional[float] = Field(default=None, ge=0, le=1e6)
    strength_high: Optional[float] = Field(default=None, ge=0, le=1e6)
    mode: Literal["level", "change"] = "level"
    delay: int = Field(default=0, ge=0, le=52)
    condition: Optional[ConditionDef] = None
    description: str = Field(default="", max_length=600)

    _check = field_validator("strength", "strength_low", "strength_high")(_finite)


class DecisionEffectDef(_Base):
    variable: str = Field(pattern=KEY_PATTERN)
    operation: Literal["add", "multiply", "set"]
    value: float
    start_step: int = Field(default=1, ge=1, le=520)
    end_step: Optional[int] = Field(default=None, ge=1, le=520)
    every: int = Field(default=1, ge=1, le=520)

    _check = field_validator("value")(_finite)


class DecisionDef(_Base):
    key: str = Field(pattern=KEY_PATTERN)
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=600)
    active: bool = False
    effects: list[DecisionEffectDef] = Field(default_factory=list, max_length=20)


class ThresholdDef(_Base):
    key: str = Field(pattern=KEY_PATTERN)
    variable: str = Field(pattern=KEY_PATTERN)
    operator: Literal["gt", "gte", "lt", "lte"]
    value: float
    severity: Literal["warning", "critical"] = "warning"
    label: str = Field(default="", max_length=120)

    _check = field_validator("value")(_finite)


class SimulationSettings(_Base):
    duration: int = Field(default=12, ge=1, le=520)
    step_label: str = Field(default="step", min_length=1, max_length=16)
    significance_pct: float = Field(default=20, gt=0, le=1000)


class ScenarioDefinition(_Base):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=4000)
    assumptions: str = Field(default="", max_length=4000)
    settings: SimulationSettings = Field(default_factory=SimulationSettings)
    variables: list[VariableDef] = Field(default_factory=list, max_length=60)
    relationships: list[RelationshipDef] = Field(default_factory=list, max_length=200)
    decisions: list[DecisionDef] = Field(default_factory=list, max_length=30)
    thresholds: list[ThresholdDef] = Field(default_factory=list, max_length=60)
