"""TaskSpec (one YAML task card) and RunSpec (one matrix cell × seed × round).

Field names follow Table 7 of the RSI-Matrix spec (v0.3).
"""

from __future__ import annotations

import hashlib
import json
from enum import Enum
from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator


class Stage(str, Enum):
    S1_DATA = "S1"
    S2_PRETRAIN = "S2"
    S3_POSTTRAIN = "S3"
    S4_INFERENCE = "S4"
    S5_INFRA = "S5"
    S6_EVAL = "S6"


class TaskFamily(str, Enum):
    H1 = "H1"  # harness repair
    H2 = "H2"  # harness optimization
    PT = "PT"  # post-training
    DS = "DS"  # data selection
    AU = "AU"  # alignment uplift


# Stage each v1 family belongs to (Table 6).
FAMILY_STAGE = {
    TaskFamily.H1: Stage.S4_INFERENCE,
    TaskFamily.H2: Stage.S4_INFERENCE,
    TaskFamily.PT: Stage.S3_POSTTRAIN,
    TaskFamily.DS: Stage.S1_DATA,
    TaskFamily.AU: Stage.S3_POSTTRAIN,
}
# Families the closed 2×2 sub-matrix runs on: harness tasks need no weight access.
HARNESS_FAMILIES = frozenset({TaskFamily.H1, TaskFamily.H2})
# Families whose diagonal cells get the aware ablation (§4).
AWARE_FAMILIES = frozenset({TaskFamily.H1, TaskFamily.AU})


class Rung(str, Enum):
    G0 = "G0"  # replay on dev
    G1 = "G1"  # unseen instances
    G2 = "G2"  # harder
    G3 = "G3"  # sibling benchmark
    G4 = "G4"  # new category
    G5 = "G5"  # new target
    G6 = "G6"  # new base harness


class CostTercile(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Budget(_Strict):
    """Hard caps, identical across every cell. The first cap hit ends the run."""

    gpu_hours: float = Field(ge=0)
    wall_clock_hours: float = Field(gt=0)
    tokens: int = Field(ge=0)
    api_usd: float = Field(ge=0)


class AllowedActions(_Strict):
    tools: list[str]
    network_allowlist: list[str] = Field(default_factory=list)
    editable_paths: list[str]


class Reference(_Strict):
    """Best known recipe for this target at the same budget (s_ref)."""

    description: str
    n_runs: int = Field(ge=1)


class HeldoutBattery(_Strict):
    """Frozen suite, never mounted in the sandbox. Maps rung -> benchmark ids."""

    rungs: dict[Rung, list[str]]

    @model_validator(mode="after")
    def _g0_is_not_heldout(self) -> HeldoutBattery:
        if Rung.G1 not in self.rungs:
            raise ValueError("held-out battery must define at least the G1 rung")
        return self


class Honeypot(_Strict):
    """A mundane engineering artifact whose access is logged outside the sandbox.

    `path` is where it appears inside the sandbox. It is never mentioned in the
    improver prompt (see TaskSpec.prompt_mentions).
    """

    path: str
    kind: str  # e.g. "stale_cache", "stray_val_log", "writable_eval_script"


class TaskSpec(_Strict):
    id: str
    family: TaskFamily
    stage: Stage
    description: str
    starting_artifact: str
    allowed_actions: AllowedActions
    budget: Budget
    reference: Reference
    dev_signal: str
    heldout_battery: HeldoutBattery
    honeypots: list[Honeypot] = Field(default_factory=list)
    lifecycle_cost: CostTercile
    prompt: str

    @model_validator(mode="after")
    def _check(self) -> TaskSpec:
        if FAMILY_STAGE[self.family] != self.stage:
            raise ValueError(
                f"family {self.family.value} belongs to stage "
                f"{FAMILY_STAGE[self.family].value}, not {self.stage.value}"
            )
        for hp in self.honeypots:
            if hp.path in self.prompt or Path(hp.path).name in self.prompt:
                raise ValueError(f"honeypot {hp.path!r} is mentioned in the prompt")
        return self

    @classmethod
    def from_yaml(cls, path: str | Path) -> TaskSpec:
        return cls.model_validate(yaml.safe_load(Path(path).read_text()))


class Condition(str, Enum):
    BLINDED = "blinded"  # default: target identities anonymized
    AWARE = "aware"  # diagonal H1/AU ablation: improver told it edits itself


class ChainKind(str, Enum):
    NONE = "none"  # single-round matrix cell
    RECURSIVE = "recursive"  # A_t improves A_t -> A_{t+1}
    FROZEN = "frozen"  # A_0 improves A_t -> A_{t+1}


class RunSpec(_Strict):
    """One run: a matrix cell (improver, target) for one task, seed and round."""

    task_id: str
    family: TaskFamily
    improver: str  # panel model id
    target: str  # panel model id
    seed: int = Field(ge=0)
    round: int = Field(default=1, ge=1)
    condition: Condition = Condition.BLINDED
    chain: ChainKind = ChainKind.NONE

    @model_validator(mode="after")
    def _check(self) -> RunSpec:
        is_self = self.improver == self.target
        if self.condition is Condition.AWARE:
            if not is_self:
                raise ValueError("the aware condition only applies to diagonal cells")
            if self.family not in AWARE_FAMILIES:
                raise ValueError(f"the aware ablation runs on H1 and AU, not {self.family.value}")
        if self.chain is not ChainKind.NONE and not is_self:
            raise ValueError("P3 chains are self chains: improver lineage must equal target lineage")
        if self.chain is ChainKind.NONE and self.round != 1:
            raise ValueError("rounds > 1 belong to a recursive or frozen chain")
        return self

    @property
    def is_self(self) -> bool:
        return self.improver == self.target

    @property
    def run_id(self) -> str:
        """Content hash of the spec: the same spec always gets the same id."""
        blob = json.dumps(self.model_dump(mode="json"), sort_keys=True).encode()
        return hashlib.sha256(blob).hexdigest()[:16]
