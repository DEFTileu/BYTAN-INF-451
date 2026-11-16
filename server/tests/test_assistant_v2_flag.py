"""BYTAN_ASSISTANT_V2 (spec: the agent goes behind a server flag): off unless the environment says on."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

SERVER = Path(__file__).resolve().parents[1]


def flag_value(value: str | None) -> str:
    env = {k: v for k, v in os.environ.items() if k != "BYTAN_ASSISTANT_V2"}
    if value is not None:
        env["BYTAN_ASSISTANT_V2"] = value
    code = "from bytan.config import Settings; s = Settings(); print(s.assistant_v2, s.assistant_temperature, s.assistant_max_tokens)"
    return subprocess.run([sys.executable, "-c", code], cwd=SERVER, env=env, capture_output=True, text=True,
                          check=True).stdout.strip()


@pytest.mark.parametrize("value, expected", [(None, "False"), ("", "False"), ("false", "False"), ("0", "False"),
                                             ("1", "True"), ("true", "True"), ("TRUE", "True"), ("on", "True")])
def test_the_flag_is_off_by_default_and_read_from_the_environment(value, expected):
    assert flag_value(value).split()[0] == expected


def test_the_model_parameters_default_to_the_spec_and_are_configurable():
    assert flag_value(None).split()[1:] == ["0.2", "700"]
    env = {**os.environ, "BYTAN_ASSISTANT_TEMPERATURE": "0.4", "BYTAN_ASSISTANT_MAX_TOKENS": "500"}
    out = subprocess.run([sys.executable, "-c", "from bytan.config import Settings; s = Settings(); "
                          "print(s.assistant_temperature, s.assistant_max_tokens)"],
                         cwd=SERVER, env=env, capture_output=True, text=True, check=True).stdout.split()
    assert out == ["0.4", "500"]
