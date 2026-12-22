"""Database models.

Scenario content (variables, relationships, decisions, thresholds) is stored in
normalised tables with foreign keys. Simulation runs keep a frozen JSON snapshot of
the definition they were computed from, so results remain reproducible and
explainable after the scenario is edited.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    TypeDecorator,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _uuid() -> uuid.UUID:
    return uuid.uuid4()


class TZDateTime(TypeDecorator):
    """Timezone-aware UTC datetime. SQLite returns naive values, so normalise on read."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is not None and value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value

    def process_result_value(self, value, dialect):
        if value is not None and value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(80))
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow)


class UserSession(Base):
    __tablename__ = "sessions"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(TZDateTime())
    last_seen_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)
    user_agent: Mapped[str] = mapped_column(String(255), default="")

    user: Mapped[User] = relationship()


class Scenario(Base):
    __tablename__ = "scenarios"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    parent_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("scenarios.id", ondelete="SET NULL"), index=True)
    root_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid, index=True)
    branch_label: Mapped[str] = mapped_column(String(80), default="")
    template_key: Mapped[Optional[str]] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    assumptions: Mapped[str] = mapped_column(Text, default="")
    settings: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)
    last_opened_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)

    variables: Mapped[list[Variable]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan", order_by="Variable.sort_order", passive_deletes=True)
    relationships: Mapped[list[Relationship]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan", order_by="Relationship.sort_order", passive_deletes=True)
    decisions: Mapped[list[Decision]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan", order_by="Decision.sort_order", passive_deletes=True)
    thresholds: Mapped[list[Threshold]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan", order_by="Threshold.sort_order", passive_deletes=True)


class Variable(Base):
    __tablename__ = "variables"
    __table_args__ = (
        UniqueConstraint("scenario_id", "key", name="uq_variable_key"),
        CheckConstraint("kind IN ('stock','flow')", name="ck_variable_kind"),
        CheckConstraint("min_value IS NULL OR max_value IS NULL OR min_value <= max_value", name="ck_variable_bounds"),
    )
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    scenario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(80))
    unit: Mapped[str] = mapped_column(String(24), default="")
    kind: Mapped[str] = mapped_column(String(8), default="stock")
    initial_value: Mapped[float] = mapped_column(Float)
    min_value: Mapped[Optional[float]] = mapped_column(Float)
    max_value: Mapped[Optional[float]] = mapped_column(Float)
    per_step_change: Mapped[float] = mapped_column(Float, default=0)
    estimate_low: Mapped[Optional[float]] = mapped_column(Float)
    estimate_high: Mapped[Optional[float]] = mapped_column(Float)
    is_outcome: Mapped[bool] = mapped_column(Boolean, default=False)
    description: Mapped[str] = mapped_column(Text, default="")
    assumption: Mapped[str] = mapped_column(Text, default="")
    position_x: Mapped[float] = mapped_column(Float, default=0)
    position_y: Mapped[float] = mapped_column(Float, default=0)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    scenario: Mapped[Scenario] = relationship(back_populates="variables")


class Relationship(Base):
    __tablename__ = "relationships"
    __table_args__ = (
        UniqueConstraint("scenario_id", "key", name="uq_relationship_key"),
        CheckConstraint("source_id <> target_id", name="ck_relationship_not_self"),
        CheckConstraint("strength >= 0", name="ck_relationship_strength"),
        CheckConstraint("delay >= 0", name="ck_relationship_delay"),
        CheckConstraint("polarity IN ('positive','negative')", name="ck_relationship_polarity"),
        CheckConstraint("mode IN ('level','change')", name="ck_relationship_mode"),
    )
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    scenario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(40))
    source_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("variables.id", ondelete="CASCADE"))
    target_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("variables.id", ondelete="CASCADE"))
    polarity: Mapped[str] = mapped_column(String(10), default="positive")
    strength: Mapped[float] = mapped_column(Float)
    strength_low: Mapped[Optional[float]] = mapped_column(Float)
    strength_high: Mapped[Optional[float]] = mapped_column(Float)
    mode: Mapped[str] = mapped_column(String(8), default="level")
    delay: Mapped[int] = mapped_column(Integer, default=0)
    condition_variable_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("variables.id", ondelete="CASCADE"))
    condition_operator: Mapped[Optional[str]] = mapped_column(String(4))
    condition_value: Mapped[Optional[float]] = mapped_column(Float)
    condition_compare_variable_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("variables.id", ondelete="CASCADE"))
    description: Mapped[str] = mapped_column(Text, default="")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    scenario: Mapped[Scenario] = relationship(back_populates="relationships")


class Decision(Base):
    __tablename__ = "decisions"
    __table_args__ = (UniqueConstraint("scenario_id", "key", name="uq_decision_key"),)
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    scenario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(Text, default="")
    active: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    scenario: Mapped[Scenario] = relationship(back_populates="decisions")
    effects: Mapped[list[DecisionEffect]] = relationship(
        back_populates="decision", cascade="all, delete-orphan", order_by="DecisionEffect.sort_order", passive_deletes=True)


class DecisionEffect(Base):
    __tablename__ = "decision_effects"
    __table_args__ = (
        CheckConstraint("operation IN ('add','multiply','set')", name="ck_effect_operation"),
        CheckConstraint("start_step >= 1 AND every >= 1", name="ck_effect_schedule"),
        CheckConstraint("end_step IS NULL OR end_step >= start_step", name="ck_effect_order"),
    )
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    decision_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("decisions.id", ondelete="CASCADE"), index=True)
    variable_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("variables.id", ondelete="CASCADE"))
    operation: Mapped[str] = mapped_column(String(10))
    value: Mapped[float] = mapped_column(Float)
    start_step: Mapped[int] = mapped_column(Integer, default=1)
    end_step: Mapped[Optional[int]] = mapped_column(Integer)
    every: Mapped[int] = mapped_column(Integer, default=1)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    decision: Mapped[Decision] = relationship(back_populates="effects")


class Threshold(Base):
    __tablename__ = "thresholds"
    __table_args__ = (
        UniqueConstraint("scenario_id", "key", name="uq_threshold_key"),
        CheckConstraint("operator IN ('gt','gte','lt','lte')", name="ck_threshold_operator"),
        CheckConstraint("severity IN ('warning','critical')", name="ck_threshold_severity"),
    )
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    scenario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(40))
    variable_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("variables.id", ondelete="CASCADE"))
    operator: Mapped[str] = mapped_column(String(4))
    value: Mapped[float] = mapped_column(Float)
    severity: Mapped[str] = mapped_column(String(10), default="warning")
    label: Mapped[str] = mapped_column(String(120), default="")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    scenario: Mapped[Scenario] = relationship(back_populates="thresholds")


class ScenarioVersion(Base):
    __tablename__ = "scenario_versions"
    __table_args__ = (UniqueConstraint("scenario_id", "version", name="uq_scenario_version"),)
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    scenario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    definition: Mapped[dict[str, Any]] = mapped_column(JSONType)
    note: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)


class SimulationRun(Base):
    __tablename__ = "simulation_runs"
    __table_args__ = (Index("ix_runs_owner_created", "owner_id", "created_at"),)
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scenario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"), index=True)
    scenario_version: Mapped[int] = mapped_column(Integer)
    label: Mapped[str] = mapped_column(String(120), default="")
    definition: Mapped[dict[str, Any]] = mapped_column(JSONType)
    engine_version: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(12), default="completed")
    compute_ms: Mapped[float] = mapped_column(Float, default=0)
    summary: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)
    thresholds: Mapped[list[Any]] = mapped_column(JSONType, default=list)
    relationship_effects: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)

    results: Mapped[list[SimulationResult]] = relationship(
        cascade="all, delete-orphan", order_by="SimulationResult.sort_order", passive_deletes=True)
    events: Mapped[list[SimulationEvent]] = relationship(
        cascade="all, delete-orphan", order_by="SimulationEvent.sort_order", passive_deletes=True)


class SimulationResult(Base):
    __tablename__ = "simulation_results"
    __table_args__ = (UniqueConstraint("run_id", "variable_key", name="uq_result_variable"),)
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("simulation_runs.id", ondelete="CASCADE"), index=True)
    variable_key: Mapped[str] = mapped_column(String(40))
    final_value: Mapped[float] = mapped_column(Float)
    values: Mapped[list[float]] = mapped_column(JSONType)
    baseline: Mapped[Optional[list[float]]] = mapped_column(JSONType)
    value_range: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONType)
    contributions: Mapped[list[dict[str, float]]] = mapped_column(JSONType)
    explanation: Mapped[dict[str, Any]] = mapped_column(JSONType)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class SimulationEvent(Base):
    __tablename__ = "simulation_events"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("simulation_runs.id", ondelete="CASCADE"), index=True)
    step: Mapped[int] = mapped_column(Integer)
    type: Mapped[str] = mapped_column(String(24))
    severity: Mapped[str] = mapped_column(String(12))
    variable_key: Mapped[str] = mapped_column(String(40), default="")
    ref: Mapped[str] = mapped_column(String(40), default="")
    message: Mapped[str] = mapped_column(Text)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class ActivityLog(Base):
    __tablename__ = "activity_log"
    __table_args__ = (Index("ix_activity_user_created", "user_id", "created_at"),)
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    action: Mapped[str] = mapped_column(String(32))
    scenario_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("scenarios.id", ondelete="SET NULL"))
    run_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("simulation_runs.id", ondelete="SET NULL"))
    summary: Mapped[str] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow)
