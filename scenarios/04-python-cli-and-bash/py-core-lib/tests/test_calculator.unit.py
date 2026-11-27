"""Unit tests for py-core-lib calculator module."""

from __future__ import annotations

import pytest

from src.calculator import add, divide, percentage_delta, weighted_average


def test_add_and_divide_nominal() -> None:
    assert add(2.5, 3.5) == 6.0
    assert divide(15.0, 3.0) == 5.0


def test_divide_by_zero_raises() -> None:
    with pytest.raises(ZeroDivisionError, match="zero"):
        divide(10.0, 0.0)


def test_weighted_average_valid_and_invalid() -> None:
    assert weighted_average([80.0, 100.0], [1.0, 3.0]) == 95.0

    with pytest.raises(ValueError, match="equal length"):
        weighted_average([10.0], [1.0, 2.0])

    with pytest.raises(ValueError, match="non-negative"):
        weighted_average([10.0, 20.0], [-1.0, 2.0])

    with pytest.raises(ValueError, match="greater than zero"):
        weighted_average([10.0, 20.0], [0.0, 0.0])


def test_percentage_delta() -> None:
    assert percentage_delta(50.0, 75.0) == 50.0
    with pytest.raises(ValueError, match="baseline"):
        percentage_delta(0.0, 10.0)
