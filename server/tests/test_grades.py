from bytan.domain.grades import gpa, grade_point


def test_letters_map_to_the_four_point_scale():
    assert grade_point("A") == 4.0 and grade_point("b+") == 3.33 and grade_point("F") == 0.0
    assert grade_point("IP") is None and grade_point("P") is None and grade_point(None) is None


def test_gpa_is_credit_weighted_and_skips_unscored_rows():
    assert gpa([("A", 5), ("C", 5)]) == 3.0
    assert gpa([("A", 6), ("F", 2)]) == 3.0
    assert gpa([("P", 5), ("IP", 5), ("A", 0)]) is None
