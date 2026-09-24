from __future__ import annotations

import hashlib

import pytest

from app.repositories.sdu.anonymize import anonymize_student_id


def test_anonymize_student_id_never_returns_the_raw_reference():
    raw = "real.student@sdu.edu"

    handle = anonymize_student_id(raw)

    assert handle != raw
    assert raw not in handle
    assert "sdu.edu" not in handle
    assert "real.student" not in handle


def test_anonymize_student_id_looks_like_the_fixture_convention():
    handle = anonymize_student_id("some-account-reference")

    assert handle.startswith("student-")
    assert handle != "student-"


def test_anonymize_student_id_is_deterministic_for_the_same_reference():
    first = anonymize_student_id("developer-account-1")
    second = anonymize_student_id("developer-account-1")

    assert first == second


def test_anonymize_student_id_differs_for_different_references():
    first = anonymize_student_id("developer-account-1")
    second = anonymize_student_id("developer-account-2")

    assert first != second


@pytest.mark.parametrize("blank", ["", "   "])
def test_anonymize_student_id_rejects_a_blank_reference(blank: str):
    with pytest.raises(ValueError):
        anonymize_student_id(blank)


def test_anonymize_student_id_differs_by_pepper():
    # Same reference, two different secrets -> two different handles. This is what makes the
    # handle resistant to a dictionary attack against the (small, guessable) space of real SDU
    # account references: without the pepper, an attacker can't just hash every plausible
    # "firstname.lastname@sdu.edu" and match it against a published fixture.
    reference = "real.student@sdu.edu"

    first = anonymize_student_id(reference, pepper="pepper-one")
    second = anonymize_student_id(reference, pepper="pepper-two")

    assert first != second


def test_anonymize_student_id_is_not_a_bare_unsalted_hash():
    # A bare sha256/md5 of the reference (no pepper) must not appear anywhere in the handle —
    # that would mean anyone could rebuild the anonymization scheme with a public dictionary.
    reference = "real.student@sdu.edu"

    handle = anonymize_student_id(reference, pepper="some-pepper")
    bare_sha256 = hashlib.sha256(reference.encode("utf-8")).hexdigest()

    assert bare_sha256[:16] not in handle
