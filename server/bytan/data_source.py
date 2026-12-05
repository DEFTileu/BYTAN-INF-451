"""Which data a request reads: the demo catalog for email accounts, the student's own SDU data for SDU accounts.

An SDU account never falls back to the demo: no live session means 401 sdu_session_expired.
"""

from fastapi import Depends
from sqlalchemy.orm import Session

from bytan import sdu_live
from bytan.admin_catalog import apply_metadata, metadata_overrides, uses_demo_data
from bytan.catalog import Catalog, Student, catalog
from bytan.db import get_db
from bytan.security import AuthContext, current_auth


def live_data(auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db)) -> sdu_live.Loaded | None:
    # One dependency shared by get_catalog and get_student, so a request reads the live data once.
    return None if uses_demo_data(db, auth.account) else sdu_live.load(db, auth)


def get_catalog(live: sdu_live.Loaded | None = Depends(live_data), db: Session = Depends(get_db)) -> Catalog:
    source = live.catalog if live else catalog()
    overrides = metadata_overrides(db, source.courses)
    return Catalog([apply_metadata(c, overrides) for c in source.courses.values()]) if overrides else source


def get_student(auth: AuthContext = Depends(current_auth), live: sdu_live.Loaded | None = Depends(live_data)) -> Student:
    if live:
        return live.student(auth.account)
    return Student.demo() if auth.account.source == "sdu" else Student.of(auth.account)
