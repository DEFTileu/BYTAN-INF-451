"""The one backend email rule (``app.core.email``).

Unit tests, because this is the function registration and an email change both call — if it is
right here, neither endpoint can be wrong about it on its own.
"""

from __future__ import annotations

import pytest

from app.core.email import normalize_email, normalize_sdu_email
from app.core.errors import ValidationError


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("student@sdu.edu.kz", "student@sdu.edu.kz"),
        ("  student@sdu.edu.kz  ", "student@sdu.edu.kz"),
        ("Student.Name@SDU.EDU.KZ", "student.name@sdu.edu.kz"),
    ],
)
def test_normalize_trims_and_lowercases(raw, expected):
    assert normalize_email(raw) == expected


def test_normalize_does_not_judge_the_domain():
    """Login normalizes without validating — see the module docstring for why."""

    assert normalize_email("someone@gmail.com") == "someone@gmail.com"


def test_an_sdu_address_is_accepted_and_normalized():
    assert normalize_sdu_email("  Student@SDU.edu.KZ ") == "student@sdu.edu.kz"


@pytest.mark.parametrize(
    "raw",
    [
        "student@gmail.com",
        "student@example.com",
        # Not a subdomain match either: "@sdu.edu.kz" must be the whole domain, exactly as the
        # two auth forms check it.
        "student@mail.sdu.edu.kz.attacker.com",
        "student@sdu.edu.kz.attacker.com",
    ],
)
def test_a_non_sdu_address_is_rejected(raw):
    with pytest.raises(ValidationError) as caught:
        normalize_sdu_email(raw)

    assert "sdu.edu.kz" in caught.value.message
    assert caught.value.status_code == 400
    assert caught.value.code == "validation_error"


def test_the_rejection_names_the_field_it_is_about():
    with pytest.raises(ValidationError) as caught:
        normalize_sdu_email("student@gmail.com")

    assert caught.value.details == {"field": "email"}
