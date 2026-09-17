#!/usr/bin/env python3
"""Convert a raw course material (.pptx / .pdf) into plain text for MD processing.

Usage:
    python3 scripts/extract_material.py "docs/raw_lectures/INF 451 Practice 2.pptx"

Prints extracted text to stdout (slide-by-slide for pptx, incl. speaker notes).
The agent then rewrites this dump into docs/lectures/week-XX-<type>.md by hand —
the script only removes the need to open binary files in context.

Requires `pdftotext` (poppler) for PDF input; pptx needs nothing but stdlib.
"""
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from xml.etree import ElementTree as ET

A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"


def _para_texts(root):
    for p in root.iter(A + "p"):
        s = "".join(r.text or "" for r in p.iter(A + "t")).strip()
        if s:
            yield s


def from_pptx(path):
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(path) as z:
            z.extractall(tmp)
        slides_dir = os.path.join(tmp, "ppt", "slides")
        slides = sorted(
            (f for f in os.listdir(slides_dir) if re.fullmatch(r"slide\d+\.xml", f)),
            key=lambda f: int(re.search(r"\d+", f).group()),
        )
        for f in slides:
            n = int(re.search(r"\d+", f).group())
            print(f"\n===== SLIDE {n} =====")
            for line in _para_texts(ET.parse(os.path.join(slides_dir, f)).getroot()):
                print(line)
            notes = os.path.join(tmp, "ppt", "notesSlides", f"notesSlide{n}.xml")
            if os.path.exists(notes):
                body = [
                    t for t in _para_texts(ET.parse(notes).getroot()) if t != str(n)
                ]
                if body:
                    print("--- NOTES ---")
                    print("\n".join(body))
            # flag slides whose content is image-only
            if not list(_para_texts(ET.parse(os.path.join(slides_dir, f)).getroot())):
                print("(no text on slide - likely a diagram/screenshot, describe manually)")


def from_pdf(path):
    subprocess.run(["pdftotext", "-layout", path, "-"], check=True)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    path = sys.argv[1]
    ext = os.path.splitext(path)[1].lower()
    if ext == ".pptx":
        from_pptx(path)
    elif ext == ".pdf":
        from_pdf(path)
    else:
        sys.exit(f"unsupported extension: {ext}")


if __name__ == "__main__":
    main()
