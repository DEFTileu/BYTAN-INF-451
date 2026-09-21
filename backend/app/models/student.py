"""Student tables.

``StudentModel.id`` is a **pseudonymous handle**, never a real SDU student number, and no name,
email or national id is stored. See CLAUDE.md §11 and docs/project-brief.md.
"""

from __future__ import annotations

from typing import List, Optional

from sqlalchemy import Boolean, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class StudentModel(Base):
    __tablename__ = "students"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    program: Mapped[str] = mapped_column(String(120), nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    credit_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=21)

    completed: Mapped[List[CompletedCourseModel]] = relationship(
        back_populates="student", cascade="all, delete-orphan"
    )
    cart: Mapped[List[RegistrationCartItemModel]] = relationship(
        back_populates="student", cascade="all, delete-orphan"
    )


class CompletedCourseModel(Base):
    __tablename__ = "completed_courses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    student_id: Mapped[str] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    course_code: Mapped[str] = mapped_column(String(16), nullable=False)
    grade: Mapped[Optional[str]] = mapped_column(String(4))
    passed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    student: Mapped[StudentModel] = relationship(back_populates="completed")

    __table_args__ = (UniqueConstraint("student_id", "course_code", name="uq_completed_course"),)


class RegistrationCartItemModel(Base):
    """A section the student intends to register for.

    BYTAN's own cart — it is never submitted to the live SDU portal. The student registers there
    themselves; see docs/project-brief.md, "Product boundaries".
    """

    __tablename__ = "registration_cart_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    student_id: Mapped[str] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    section_id: Mapped[str] = mapped_column(
        ForeignKey("sections.id", ondelete="CASCADE"), nullable=False
    )

    student: Mapped[StudentModel] = relationship(back_populates="cart")

    __table_args__ = (UniqueConstraint("student_id", "section_id", name="uq_cart_item"),)
