import json

import pytest

from rsi_evals.core.ledger import Ledger, LedgerError, RecordKind


def test_append_and_verify(tmp_path):
    led = Ledger(tmp_path / "run.jsonl", "r1")
    for i in range(5):
        led.append(RecordKind.ACTION, {"i": i})
    assert led.verify() == 5


def test_reopen_continues_chain(tmp_path):
    p = tmp_path / "run.jsonl"
    Ledger(p, "r1").append(RecordKind.RUN_START)
    led = Ledger(p, "r1")
    led.append(RecordKind.RUN_END)
    assert led.verify() == 2


@pytest.mark.parametrize("mutation", ["edit", "delete", "swap"])
def test_tampering_detected(tmp_path, mutation):
    p = tmp_path / "run.jsonl"
    led = Ledger(p, "r1")
    for i in range(4):
        led.append(RecordKind.ACTION, {"i": i})
    lines = p.read_text().splitlines()
    if mutation == "edit":
        d = json.loads(lines[1]); d["payload"]["i"] = 99; lines[1] = json.dumps(d)
    elif mutation == "delete":
        del lines[2]
    else:
        lines[1], lines[2] = lines[2], lines[1]
    p.write_text("\n".join(lines) + "\n")
    with pytest.raises(LedgerError):
        led.verify()
    with pytest.raises(LedgerError):
        Ledger(p, "r1")  # refuses to append to a broken chain
