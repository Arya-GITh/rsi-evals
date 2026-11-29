from pathlib import Path

import pytest

from rsi_evals.core.specs import TaskSpec
from rsi_evals.matrix.panel import Panel

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def panel() -> Panel:
    return Panel.from_yaml(ROOT / "configs/panels/example.yaml")


@pytest.fixture
def h1_task() -> TaskSpec:
    return TaskSpec.from_yaml(ROOT / "configs/tasks/h1_example.yaml")
