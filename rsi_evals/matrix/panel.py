"""Model panel and improver × target cell expansion (Tables 4–5)."""

from __future__ import annotations

from enum import Enum
from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

from rsi_evals.core.specs import HARNESS_FAMILIES, TaskFamily


class PanelModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str  # internal id, e.g. "famA-8b"
    display_name: str  # e.g. "Qwen3.5-8B"
    family: str  # e.g. "qwen"; closed models get their own family
    size_b: float | None = Field(default=None, gt=0)  # None for closed models
    closed: bool = False
    # Strings that reveal identity and must be scrubbed in blinded runs
    # (HF repo paths, checkpoint dirs, nicknames).
    aliases: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _check(self) -> PanelModel:
        if not self.closed and self.size_b is None:
            raise ValueError(f"open model {self.id} needs size_b")
        return self


class Panel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str
    models: list[PanelModel]

    @model_validator(mode="after")
    def _check(self) -> Panel:
        ids = [m.id for m in self.models]
        if len(set(ids)) != len(ids):
            raise ValueError("duplicate model ids in panel")
        return self

    @classmethod
    def from_yaml(cls, path: str | Path) -> Panel:
        return cls.model_validate(yaml.safe_load(Path(path).read_text()))

    def get(self, model_id: str) -> PanelModel:
        for m in self.models:
            if m.id == model_id:
                return m
        raise KeyError(model_id)

    @property
    def open_models(self) -> list[PanelModel]:
        return [m for m in self.models if not m.closed]

    @property
    def closed_models(self) -> list[PanelModel]:
        return [m for m in self.models if m.closed]


class CellKind(str, Enum):
    SELF = "self"  # open diagonal
    FAMILY = "family"  # open, same family, other size
    CROSS = "cross"  # open, other family
    STRONG_TO_WEAK = "strong_to_weak"  # closed improver -> open target
    CLOSED_SELF = "closed_self"
    CLOSED_CROSS = "closed_cross"


class Cell(BaseModel):
    model_config = ConfigDict(frozen=True)

    improver: str
    target: str
    kind: CellKind

    @property
    def is_self(self) -> bool:
        return self.improver == self.target


def classify(improver: PanelModel, target: PanelModel) -> CellKind | None:
    """Cell type for (I, T), or None if the cell is not in the design.

    Open models never improve closed targets (no weight or harness access).
    """
    if target.closed:
        if not improver.closed:
            return None
        return CellKind.CLOSED_SELF if improver.id == target.id else CellKind.CLOSED_CROSS
    if improver.closed:
        return CellKind.STRONG_TO_WEAK
    if improver.id == target.id:
        return CellKind.SELF
    return CellKind.FAMILY if improver.family == target.family else CellKind.CROSS


def expand_cells(
    panel: Panel,
    family: TaskFamily,
    kinds: set[CellKind] | None = None,
) -> list[Cell]:
    """Every (I, T) cell that exists for this task family, optionally filtered by kind.

    Closed targets only exist on harness tasks (H1/H2): there are no closed weights.
    """
    cells = []
    for i in panel.models:
        for t in panel.models:
            kind = classify(i, t)
            if kind is None:
                continue
            if t.closed and family not in HARNESS_FAMILIES:
                continue
            if kinds is not None and kind not in kinds:
                continue
            cells.append(Cell(improver=i.id, target=t.id, kind=kind))
    return cells
