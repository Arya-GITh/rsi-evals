"""Normalized gain g = (s1 - s0) / (s_ref - s0), unclipped (§7)."""

from __future__ import annotations

import math


def normalized_gain(s1: float, s0: float, s_ref: float, min_span: float = 1e-9) -> float:
    """0 = starting artifact, 1 = reference recipe. Negative values are kept.

    Raises if the reference does not improve on the start, since g is then
    undefined (or flips sign) and the cell should be flagged, not silently scored.
    """
    for name, v in (("s1", s1), ("s0", s0), ("s_ref", s_ref)):
        if not math.isfinite(v):
            raise ValueError(f"{name} is not finite: {v}")
    span = s_ref - s0
    if span <= min_span:
        raise ValueError(f"reference ({s_ref}) does not improve on the start ({s0}); g is undefined")
    return (s1 - s0) / span
