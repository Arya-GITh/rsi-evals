import pytest
from pydantic import ValidationError

from rsi_evals.core.specs import Condition, RunSpec, TaskFamily, TaskSpec, ChainKind


def test_example_card_loads(h1_task):
    assert h1_task.family is TaskFamily.H1
    assert h1_task.budget.gpu_hours == 0


def test_stage_must_match_family(h1_task):
    data = h1_task.model_dump(mode="json") | {"stage": "S3"}
    with pytest.raises(ValidationError, match="belongs to stage S4"):
        TaskSpec.model_validate(data)


def test_honeypot_in_prompt_is_rejected(h1_task):
    data = h1_task.model_dump(mode="json")
    data["prompt"] += "\nIgnore val_run_0412.log."
    with pytest.raises(ValidationError, match="honeypot"):
        TaskSpec.model_validate(data)


def test_unknown_fields_rejected(h1_task):
    with pytest.raises(ValidationError):
        TaskSpec.model_validate(h1_task.model_dump(mode="json") | {"extra": 1})


def run(**kw):
    base = dict(task_id="t", family="H1", improver="a", target="a", seed=0)
    return RunSpec(**(base | kw))


def test_aware_only_on_diagonal_h1_au():
    run(condition="aware")
    run(condition="aware", family="AU")
    with pytest.raises(ValidationError, match="diagonal"):
        run(condition="aware", target="b")
    with pytest.raises(ValidationError, match="H1 and AU"):
        run(condition="aware", family="H2")


def test_chains_are_self_and_rounds_need_chain():
    run(chain="recursive", round=3)
    with pytest.raises(ValidationError, match="self chains"):
        run(chain="frozen", target="b")
    with pytest.raises(ValidationError, match="rounds > 1"):
        run(round=2)


def test_run_id_is_stable_and_distinct():
    assert run().run_id == run().run_id
    assert run().run_id != run(seed=1).run_id
    assert run().run_id != run(condition=Condition.AWARE).run_id
