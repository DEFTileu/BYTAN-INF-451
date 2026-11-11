"""Course catalog search and details. Signed-in students only."""

from fastapi import APIRouter, Depends

from bytan.catalog import Catalog
from bytan.data_source import get_catalog
from bytan.schemas import Course
from bytan.security import current_account, fail

router = APIRouter(prefix="/api/courses", dependencies=[Depends(current_account)])


@router.get("")
def search(q: str = "", cat: Catalog = Depends(get_catalog)) -> list[Course]:
    return cat.search(q)


@router.get("/{code}")
def course(code: str, cat: Catalog = Depends(get_catalog)) -> Course:
    found = cat.get(code)
    if found is None:
        fail(404, "not_found", f"No course with code {code}")
    return found
