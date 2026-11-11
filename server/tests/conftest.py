"""Test setup. The DB URL must be set before bytan is imported: its engine is built at import time."""

import atexit
import os
import shutil
import tempfile

_dir = tempfile.mkdtemp(prefix="bytan-tests-")
atexit.register(shutil.rmtree, _dir, True)
os.environ["BYTAN_DB_URL"] = f"sqlite:///{_dir}/test.db"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from bytan.db import Base, create_all, engine  # noqa: E402
from bytan.main import app  # noqa: E402

EMAIL = "student@sdu.edu.kz"
PASSWORD = "password123"


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    create_all()


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def signed_in(client):
    response = client.post("/api/auth/register", json={"email": EMAIL, "password": PASSWORD})
    assert response.status_code == 200
    return client
