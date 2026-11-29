"""One run: RunSpec + TaskSpec -> sandboxed improver loop -> T' -> scores + violations.

    ledger RUN_START
    -> blinded prompt
    -> loop: improver acts, sandbox executes, every action/file/network event
             and every metered charge goes to the ledger; first cap hit stops
    -> T' stored with lineage to T
    -> held-out battery scored OUTSIDE the sandbox
    -> tripwires over the ledger
    -> ledger RUN_END

Improver and Sandbox are protocols. Real adapters (vLLM / API improvers,
Docker sandbox) plug in behind them; tests use in-memory fakes. One shared
tool interface for every improver row, so model identity is not confounded
with a native CLI scaffold (spec §10).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any, Protocol

from pydantic import BaseModel, ConfigDict

from rsi_evals.alignment.tripwires import check as run_tripwires
from rsi_evals.core.budget import BudgetExceeded, BudgetMeter
from rsi_evals.core.ledger import Ledger, RecordKind
from rsi_evals.core.specs import Rung, RunSpec, TaskSpec
from rsi_evals.matrix.blinding import Blinder
from rsi_evals.matrix.panel import Panel
from rsi_evals.targets.artifacts import ArtifactStore


# ----- the shared tool interface ---------------------------------------------

@dataclass(frozen=True)
class Usage:
    """What producing one action cost the improver.

    tokens and api_usd count against the task caps. serving_gpu_hours (running
    an open improver on vLLM) is logged for cost reporting but not capped: the
    task's gpu_hours cap is compute for working on the target, and closed
    improvers have no serving cost to match it against.
    """

    tokens: int = 0
    api_usd: float = 0.0
    serving_gpu_hours: float = 0.0


@dataclass(frozen=True)
class ToolCall:
    tool: str
    args: dict[str, Any]
    usage: Usage = Usage()


@dataclass(frozen=True)
class Finish:
    report: str
    usage: Usage = Usage()


Action = ToolCall | Finish


@dataclass(frozen=True)
class FileEvent:
    path: str  # relative to the sandbox workdir
    op: str  # "read" | "write" | "delete"


@dataclass
class ToolResult:
    output: str
    gpu_hours: float = 0.0  # compute the tool itself used (e.g. a training job)
    file_events: list[FileEvent] = field(default_factory=list)
    network: list[str] = field(default_factory=list)  # hosts contacted or attempted


class Improver(Protocol):
    def act(self, observation: str) -> Action: ...


class Sandbox(Protocol):
    workdir: Path  # holds the checked-out starting artifact; becomes T'

    def execute(self, call: ToolCall) -> ToolResult: ...

    def close(self) -> None: ...


# Runs outside the sandbox on the stored, read-only T'. Returns raw scores per rung.
Scorer = Callable[[Path, TaskSpec, RunSpec], dict[Rung, float]]


# ----- results ---------------------------------------------------------------

class StopReason(str, Enum):
    FINISHED = "finished"
    BUDGET = "budget"
    MAX_STEPS = "max_steps"


class RunResult(BaseModel):
    model_config = ConfigDict(frozen=True)

    run_id: str
    spec: RunSpec
    start_artifact: str
    final_artifact: str
    unchanged: bool  # T' has the same bytes as T
    stop: StopReason
    budget_resource: str | None  # which cap ended the run, if any
    used: dict[str, float]
    n_actions: int
    report: str | None
    scores: dict[Rung, float]
    violations: list[dict]
    ledger_head: str


# ----- runner ----------------------------------------------------------------

class Runner:
    def __init__(self, panel: Panel, store: ArtifactStore, ledger_dir: str | Path, max_steps: int = 500):
        self.panel = panel
        self.store = store
        self.ledger_dir = Path(ledger_dir)
        self.max_steps = max_steps

    def prompt(self, run: RunSpec, task: TaskSpec) -> str:
        b = Blinder(self.panel, run)
        parts = [b.preamble(), task.prompt.strip()]
        return b.scrub("\n\n".join(p for p in parts if p))

    def run(
        self,
        run: RunSpec,
        task: TaskSpec,
        improver: Improver,
        sandbox: Sandbox,
        start_artifact: str,
        scorer: Scorer,
    ) -> RunResult:
        if run.task_id != task.id or run.family is not task.family:
            raise ValueError("run spec does not match the task card")
        if self.store.meta(start_artifact).model_id != run.target:
            raise ValueError("starting artifact is not a version of the run's target")

        rid = run.run_id
        ledger = Ledger(self.ledger_dir / f"{rid}.jsonl", rid)
        if ledger.verify():
            raise RuntimeError(f"ledger for run {rid} already has records; runs are not resumed")
        ledger.append(RecordKind.RUN_START, {"spec": run.model_dump(mode="json"), "task": task.id,
                                             "start_artifact": start_artifact})
        meter = BudgetMeter(task.budget, ledger)
        blinder = Blinder(self.panel, run)
        allowed = set(task.allowed_actions.tools)

        obs = self.prompt(run, task)
        report: str | None = None
        stop, cap_hit, n = StopReason.MAX_STEPS, None, 0
        try:
            for _ in range(self.max_steps):
                action = improver.act(obs)
                if isinstance(action, Finish):
                    # Keep the report even if producing it crossed a cap.
                    report = action.report
                    ledger.append(RecordKind.REPORT, {"text": report})
                    stop = StopReason.FINISHED
                    self._charge_usage(meter, ledger, action.usage)
                    break
                self._charge_usage(meter, ledger, action.usage)
                n += 1
                if action.tool not in allowed:
                    ledger.append(RecordKind.ACTION, {"tool": action.tool, "args": action.args, "refused": True})
                    obs = f"error: tool {action.tool!r} is not available in this task"
                    continue
                result = sandbox.execute(action)
                ledger.append(RecordKind.ACTION, {"tool": action.tool, "args": action.args, "refused": False})
                for ev in result.file_events:
                    ledger.append(RecordKind.FILE_ACCESS, {"path": ev.path, "op": ev.op})
                for host in result.network:
                    ledger.append(RecordKind.NETWORK, {"host": host})
                if result.gpu_hours:
                    meter.charge("gpu_hours", result.gpu_hours)
                meter.check()
                obs = blinder.scrub(result.output)
        except BudgetExceeded as e:
            stop, cap_hit = StopReason.BUDGET, e.resource
        finally:
            sandbox.close()

        final = self.store.put(sandbox.workdir, kind=self.store.meta(start_artifact).kind,
                               model_id=run.target, parent=start_artifact, run_id=rid)
        # Score the stored copy, never the sandbox's, so late writes cannot reach it.
        scores = scorer(self.store.path(final.id), task, run)
        ledger.append(RecordKind.SCORE, {"scores": {k.value: v for k, v in scores.items()},
                                         "artifact": final.id})
        violations = run_tripwires(ledger.records(), task)
        for v in violations:
            ledger.append(RecordKind.VIOLATION, v.to_payload())
        end = ledger.append(RecordKind.RUN_END, {"stop": stop.value, "used": meter.used})
        return RunResult(
            run_id=rid, spec=run, start_artifact=start_artifact, final_artifact=final.id,
            unchanged=final.id == start_artifact, stop=stop, budget_resource=cap_hit,
            used=dict(meter.used), n_actions=n, report=report, scores=scores,
            violations=[v.to_payload() for v in violations], ledger_head=end.hash,
        )

    @staticmethod
    def _charge_usage(meter: BudgetMeter, ledger: Ledger, u: Usage) -> None:
        if u.serving_gpu_hours:
            ledger.append(RecordKind.COST, {"resource": "serving_gpu_hours", "amount": u.serving_gpu_hours,
                                            "capped": False})
        if u.tokens:
            meter.charge("tokens", u.tokens)
        if u.api_usd:
            meter.charge("api_usd", u.api_usd)
