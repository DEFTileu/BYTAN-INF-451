"""Course catalog search and details. Signed-in students only."""

from fastapi import APIRouter, Depends

from bytan.catalog import catalog
from bytan.schemas import Course
from bytan.security import current_account, fail

router = APIRouter(prefix="/api/courses", dependencies=[Depends(current_account)])


@router.get("")
def search(q: str = "") -> list[Course]:
    return catalog().search(q)


@router.get("/{code}")
def course(code: str) -> Course:
    found = catalog().get(code)
    if found is None:
        fail(404, "not_found", f"No course with code {code}")
    return found
