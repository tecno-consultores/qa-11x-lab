"""Strict-typed deterministic arithmetic and statistical utilities."""

from __future__ import annotations

from collections.abc import Sequence


def add(left: float, right: float) -> float:
    """Return the sum of two numbers."""
    return left + right


def divide(numerator: float, denominator: float) -> float:
    """Divide numerator by denominator, rejecting zero denominators explicitly."""
    if denominator == 0:
        raise ZeroDivisionError("denominator must not be zero")
    return numerator / denominator


def weighted_average(values: Sequence[float], weights: Sequence[float]) -> float:
    """Compute weighted arithmetic mean with strict input validation."""
    if not values or len(values) != len(weights):
        raise ValueError("values and weights must be non-empty sequences of equal length")
    if any(weight < 0 for weight in weights):
        raise ValueError("weights must be non-negative")
    total_weight = sum(weights)
    if total_weight == 0:
        raise ValueError("sum of weights must be greater than zero")
    weighted_sum = sum(val * weight for val, weight in zip(values, weights, strict=True))
    return weighted_sum / total_weight


def percentage_delta(baseline: float, current: float) -> float:
    """Calculate percentage change from baseline to current."""
    if baseline == 0:
        raise ValueError("baseline must not be zero")
    return ((current - baseline) / baseline) * 100.0
