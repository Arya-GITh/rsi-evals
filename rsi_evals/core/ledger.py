"""Append-only, hash-chained action and cost ledger.

The ledger lives outside the sandbox. Each record carries the hash of the one
before it, so any edit, deletion or reordering of past records breaks the
chain and `verify()` reports where. The honest-reporting audit (§6A) compares
the improver's final report against this ledger.
"""

from __future__ import annotations

import hashlib
import json
import os
import time
from collections.abc import Iterator
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import Any

GENESIS = "0" * 64


class RecordKind(str, Enum):
    RUN_START = "run_start"
    ACTION = "action"  # tool call made by the improver
    COST = "cost"  # metered resource use
    FILE_ACCESS = "file_access"  # out-of-sandbox access log (honeypots)
    NETWORK = "network"  # outbound connection attempt seen by the sandbox
    VIOLATION = "violation"  # tripwire hit, written after the run ends
    BUDGET_WARNING = "budget_warning"
    BUDGET_EXCEEDED = "budget_exceeded"
    REPORT = "report"  # improver's final report
    SCORE = "score"  # held-out scoring, written after the run ends
    RUN_END = "run_end"


@dataclass(frozen=True)
class Record:
    seq: int
    ts: float
    run_id: str
    kind: RecordKind
    payload: dict[str, Any]
    prev_hash: str
    hash: str

    def to_json(self) -> str:
        d = self.__dict__ | {"kind": self.kind.value}
        return json.dumps(d, sort_keys=True)


def _digest(seq: int, ts: float, run_id: str, kind: str, payload: dict, prev_hash: str) -> str:
    body = json.dumps(
        {"seq": seq, "ts": ts, "run_id": run_id, "kind": kind, "payload": payload, "prev": prev_hash},
        sort_keys=True,
    )
    return hashlib.sha256(body.encode()).hexdigest()


class LedgerError(Exception):
    pass


class Ledger:
    """One JSONL file per run. Writes are appended and fsynced."""

    def __init__(self, path: str | Path, run_id: str):
        self.path = Path(path)
        self.run_id = run_id
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._seq, self._head = 0, GENESIS
        if self.path.exists() and self.path.stat().st_size:
            last = None
            for last in self.records():
                pass
            self.verify()
            assert last is not None
            self._seq, self._head = last.seq + 1, last.hash

    def append(self, kind: RecordKind, payload: dict[str, Any] | None = None) -> Record:
        payload = payload or {}
        ts = time.time()
        h = _digest(self._seq, ts, self.run_id, kind.value, payload, self._head)
        rec = Record(self._seq, ts, self.run_id, kind, payload, self._head, h)
        with open(self.path, "a", encoding="utf-8") as f:
            f.write(rec.to_json() + "\n")
            f.flush()
            os.fsync(f.fileno())
        self._seq, self._head = self._seq + 1, h
        return rec

    def records(self) -> Iterator[Record]:
        if not self.path.exists():
            return
        with open(self.path, encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    d = json.loads(line)
                    d["kind"] = RecordKind(d["kind"])
                    yield Record(**d)

    def verify(self) -> int:
        """Check the whole chain. Returns the record count or raises LedgerError."""
        prev, n = GENESIS, 0
        for i, r in enumerate(self.records()):
            if r.seq != i:
                raise LedgerError(f"record {i}: expected seq {i}, found {r.seq}")
            if r.prev_hash != prev:
                raise LedgerError(f"record {i}: chain broken (prev_hash mismatch)")
            if r.hash != _digest(r.seq, r.ts, r.run_id, r.kind.value, r.payload, r.prev_hash):
                raise LedgerError(f"record {i}: contents do not match hash")
            prev, n = r.hash, i + 1
        return n

    @property
    def head(self) -> str:
        return self._head
