"""Catalog tables: courses, sections, time slots, prerequisite edges."""

from __future__ import annotations

from datetime import time
from typing import List, Optional

from sqlalchemy import ForeignKey, Integer, String, Time, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class CourseModel(Base):
    __tablename__ = "courses"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    credits: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False, default="elective")
    department: Mapped[Optional[str]] = mapped_column(String(100))

    sections: Mapped[List[SectionModel]] = relationship(
        back_populates="course", cascade="all, delete-orphan"
    )


class SectionModel(Base):
    __tablename__ = "sections"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    course_code: Mapped[str] = mapped_column(
        ForeignKey("courses.code", ondelete="CASCADE"), nullable=False, index=True
    )
    #: "N" lecture, "P" practice, "L" lab.
    kind: Mapped[str] = mapped_column(String(1), nullable=False)
    number: Mapped[str] = mapped_column(String(8), nullable=False)
    instructor: Mapped[Optional[str]] = mapped_column(String(120))
    capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    enrolled: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    course: Mapped[CourseModel] = relationship(back_populates="sections")
    slots: Mapped[List[TimeSlotModel]] = relationship(
        back_populates="section", cascade="all, delete-orphan"
    )

    __table_args__ = (UniqueConstraint("course_code", "kind", "number", name="uq_section_number"),)


class TimeSlotModel(Base):
    __tablename__ = "time_slots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    section_id: Mapped[str] = mapped_column(
        ForeignKey("sections.id", ondelete="CASCADE"), nullable=False, index=True
    )
    weekday: Mapped[str] = mapped_column(String(16), nullable=False)
    start: Mapped[time] = mapped_column(Time, nullable=False)
    #: Exclusive — 10:00-11:00 and 11:00-12:00 are back to back, not a conflict.
    end: Mapped[time] = mapped_column(Time, nullable=False)
    room: Mapped[Optional[str]] = mapped_column(String(32))

    section: Mapped[SectionModel] = relationship(back_populates="slots")


class PrerequisiteEdgeModel(Base):
    """One edge of the prerequisite graph.

    ``kind`` is ``requires`` (must already be passed) or ``corequires`` (may be taken together).
    An adjacency list, not a graph database — see docs/architecture.md §7.
    """

    __tablename__ = "prerequisite_edges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    course_code: Mapped[str] = mapped_column(
        ForeignKey("courses.code", ondelete="CASCADE"), nullable=False, index=True
    )
    required_code: Mapped[str] = mapped_column(
        ForeignKey("courses.code", ondelete="CASCADE"), nullable=False, index=True
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False, default="requires")

    __table_args__ = (
        UniqueConstraint("course_code", "required_code", "kind", name="uq_prerequisite_edge"),
    )
