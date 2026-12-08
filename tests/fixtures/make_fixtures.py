"""Generates the test PDFs in this folder.

Run once (needs `pip install pypdf` for the encrypted paper):
    python3 tests/fixtures/make_fixtures.py

The question paper is owner-password encrypted, like real AQA papers.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
A4 = (595, 842)


def pdf(pages):
    """pages: list of content-stream strings (A4). Returns PDF bytes using Helvetica."""
    objs = []
    objs.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    kids = " ".join(f"{4 + i * 2} 0 R" for i in range(len(pages)))
    objs.append(f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>".encode())
    objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    for i, content in enumerate(pages):
        body = content.encode("latin-1")
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {A4[0]} {A4[1]}] "
                    f"/Resources << /Font << /F1 3 0 R >> >> /Contents {5 + i * 2} 0 R >>".encode())
        objs.append(b"<< /Length " + str(len(body)).encode() + b" >>\nstream\n" + body + b"\nendstream")
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for n, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{n} 0 obj\n".encode() + o + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


def esc(s):
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def text(x, y, s, size=12):
    return f"BT /F1 {size} Tf {x} {y} Td ({esc(s)}) Tj ET\n"


def lines(y0, n, gap=26):
    return "".join(f"60 {y0 - k * gap} m 535 {y0 - k * gap} l S\n" for k in range(n))


def question_paper(title, n_pages, marks_every=1):
    pages = [text(60, 760, title, 20) + text(60, 720, "Instructions: answer all questions in the spaces provided.") +
             text(60, 690, "Time allowed: 1 hour 45 minutes")]
    for p in range(2, n_pages + 1):
        q = p - 1
        c = text(60, 780, f"Question {q}", 14)
        c += text(60, 750, f"Describe what happens in part {q}. Use the insert to help you.")
        if q % marks_every == 0:
            c += text(470, 720, f"[{(q % 4) + 2} marks]")
        c += "0.6 w\n" + lines(690, 18)
        if p == n_pages:
            c += text(200, 80, "END OF QUESTIONS", 14)
        pages.append(c)
    return pdf(pages)


def simple(title, n_pages, label):
    return pdf([text(60, 760, f"{title}", 18) + text(60, 720, f"{label} page {i + 1}") + "0.6 w\n" + lines(680, 10)
                for i in range(n_pages)])


def main():
    files = {
        "AQA-84631H-QP-JUN24.pdf": question_paper("GCSE Physics Paper 1H (June 2024)", 6),
        "AQA-84631H-INS-JUN24.pdf": simple("Physics Paper 1H Insert (June 2024)", 2, "Insert"),
        "AQA-84631H-MS-JUN24.pdf": simple("Physics Paper 1H Mark scheme (June 2024)", 3, "Mark scheme"),
        "Edexcel-German-1GN1-2H-que-20260520.pdf": question_paper("GCSE German Listening Higher", 4),
        "Physics-long-40-pages.pdf": question_paper("Long paper for memory tests", 40, marks_every=2),
    }
    for name, data in files.items():
        with open(os.path.join(HERE, name), "wb") as f:
            f.write(data)
    # Owner-password encrypt the AQA question paper (opens without a password, but is copy-protected).
    try:
        from pypdf import PdfReader, PdfWriter
    except ImportError:
        print("pypdf missing: the AQA question paper is NOT encrypted. pip install pypdf and run again.", file=sys.stderr)
        return 1
    path = os.path.join(HERE, "AQA-84631H-QP-JUN24.pdf")
    w = PdfWriter(clone_from=PdfReader(path))
    w.encrypt(user_password="", owner_password="aqa-owner-secret", permissions_flag=0b0100, algorithm="RC4-128")
    with open(path, "wb") as f:
        w.write(f)
    print("Wrote", ", ".join(files))
    return 0


if __name__ == "__main__":
    sys.exit(main())
