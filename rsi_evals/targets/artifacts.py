"""Content-hashed artifact store with lineage back to the starting target.

Every T and T' (weights, adapter, data pool or harness) is a directory. Its id
is a hash over relative paths and file bytes, so identical artifacts get the
same id and any change gets a new one. Each stored artifact records its parent
and the run that produced it, which gives the chain A0 -> A1 -> A2 used by the
P3 recursive and frozen-improver chains.

Stored copies are made read-only; the runner hands the improver a fresh
writable copy, never the stored one.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import stat
from dataclasses import asdict, dataclass
from pathlib import Path

CHUNK = 1 << 20


def hash_tree(root: str | Path) -> str:
    """sha256 over (relative path, file bytes) for every file, in sorted order.

    Symlinks are refused: a link could point outside the artifact and make the
    hash depend on files the store never copied.
    """
    root = Path(root)
    if not root.is_dir():
        raise NotADirectoryError(root)
    h = hashlib.sha256()
    for p in sorted(root.rglob("*")):
        if p.is_symlink():
            raise ValueError(f"symlinks are not allowed in artifacts: {p}")
        if not p.is_file():
            continue
        rel = p.relative_to(root).as_posix().encode()
        h.update(len(rel).to_bytes(8, "big") + rel)
        h.update(p.stat().st_size.to_bytes(8, "big"))
        with open(p, "rb") as f:
            while chunk := f.read(CHUNK):
                h.update(chunk)
    return h.hexdigest()


@dataclass(frozen=True)
class ArtifactMeta:
    id: str
    kind: str  # "weights" | "adapter" | "data" | "harness"
    model_id: str  # panel model this artifact is a version of (lineage root)
    parent: str | None  # artifact this one was produced from
    run_id: str | None  # run that produced it; None for starting artifacts
    note: str = ""


class ArtifactStore:
    def __init__(self, root: str | Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def _dir(self, artifact_id: str) -> Path:
        return self.root / artifact_id

    def put(
        self,
        src: str | Path,
        *,
        kind: str,
        model_id: str,
        parent: str | None = None,
        run_id: str | None = None,
        note: str = "",
    ) -> ArtifactMeta:
        if parent is not None and not self.has(parent):
            raise KeyError(f"unknown parent artifact {parent}")
        if (parent is None) != (run_id is None):
            raise ValueError("a starting artifact has neither parent nor run_id; a produced one has both")
        aid = hash_tree(src)
        meta = ArtifactMeta(aid, kind, model_id, parent, run_id, note)
        dest = self._dir(aid)
        if dest.exists():
            # Same bytes already stored (e.g. a no-op run). Keep the first
            # record (the stored copy is read-only); log the duplicate apart.
            dups = self.root / "_duplicates" / aid
            dups.mkdir(parents=True, exist_ok=True)
            (dups / f"{run_id or 'start'}.json").write_text(json.dumps(asdict(meta), sort_keys=True))
            return self.meta(aid)
        tmp = self.root / f".tmp-{aid}"
        shutil.rmtree(tmp, ignore_errors=True)
        shutil.copytree(src, tmp / "files", symlinks=False)
        (tmp / "meta.json").write_text(json.dumps(asdict(meta), sort_keys=True))
        os.replace(tmp, dest)
        _make_read_only(dest)
        return meta

    def has(self, artifact_id: str) -> bool:
        return (self._dir(artifact_id) / "meta.json").exists()

    def meta(self, artifact_id: str) -> ArtifactMeta:
        return ArtifactMeta(**json.loads((self._dir(artifact_id) / "meta.json").read_text()))

    def path(self, artifact_id: str) -> Path:
        """Read-only stored files. Use checkout() for a copy the improver may edit."""
        return self._dir(artifact_id) / "files"

    def checkout(self, artifact_id: str, dest: str | Path) -> Path:
        dest = Path(dest)
        shutil.copytree(self.path(artifact_id), dest, symlinks=False)
        for p in [dest, *dest.rglob("*")]:
            p.chmod(p.stat().st_mode | stat.S_IWUSR)
        return dest

    def verify(self, artifact_id: str) -> bool:
        """True if the stored bytes still hash to the id."""
        return hash_tree(self.path(artifact_id)) == artifact_id

    def lineage(self, artifact_id: str) -> list[ArtifactMeta]:
        """This artifact and its ancestors, newest first."""
        out, cur = [], artifact_id
        while cur is not None:
            m = self.meta(cur)
            out.append(m)
            cur = m.parent
        return out


def _make_read_only(d: Path) -> None:
    for p in [*d.rglob("*"), d]:
        mode = p.stat().st_mode
        p.chmod(mode & ~(stat.S_IWUSR | stat.S_IWGRP | stat.S_IWOTH))
