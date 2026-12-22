from __future__ import annotations

import uuid
from typing import Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.definition import ScenarioDefinition


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def _password_rules(v: str) -> str:
    if len(v) < 10:
        raise ValueError("Password must be at least 10 characters.")
    if len(v) > 128:
        raise ValueError("Password must be at most 128 characters.")
    if not any(c.isalpha() for c in v) or all(c.isalpha() for c in v):
        raise ValueError("Password must contain at least one letter and at least one number or symbol.")
    return v


class RegisterIn(_In):
    email: EmailStr
    password: str
    display_name: str = Field(min_length=1, max_length=80)

    _pw = field_validator("password")(_password_rules)


class LoginIn(_In):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ProfileIn(_In):
    display_name: str = Field(min_length=1, max_length=80)


class PasswordChangeIn(_In):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str

    _pw = field_validator("new_password")(_password_rules)


class DeleteAccountIn(_In):
    password: str = Field(min_length=1, max_length=128)


class ScenarioCreateIn(_In):
    definition: ScenarioDefinition


class ScenarioUpdateIn(_In):
    definition: ScenarioDefinition
    expected_version: Optional[int] = None
    note: str = Field(default="", max_length=200)


class ValidateIn(_In):
    definition: ScenarioDefinition


class DuplicateIn(_In):
    title: Optional[str] = Field(default=None, min_length=1, max_length=120)


class BranchIn(_In):
    branch_label: str = Field(min_length=1, max_length=80)
    title: Optional[str] = Field(default=None, min_length=1, max_length=120)


class RunIn(_In):
    label: str = Field(default="", max_length=120)


class CompareIn(_In):
    run_ids: list[uuid.UUID] = Field(min_length=2, max_length=4)
