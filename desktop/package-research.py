"""Build the local research interface from an allowlist. No user data or models."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib

base = Path(__file__).resolve().parents[1]
archive = base / "releases" / "HO2-Research-1.6.0-portable.zip"
archive.parent.mkdir(exist_ok=True)
files = """portable.mjs research-desk.mjs research.mjs fulltext.mjs discipline.mjs review-writing.mjs publication.mjs paper-access.mjs paper_fetch.py scholar.mjs scholar_pdf.py
hybrid-rag.mjs consumer.mjs workbench.mjs workspace.mjs context.mjs references.mjs
intent.mjs studio.mjs tps.mjs stream-events.mjs recommend.mjs fit.mjs embed_cpu.py
setup-research.py ui/portable.html ui/research.js ui/app.css ui/research.css
example-research-plugin.json licenses/Studio-LICENSE""".split()
with ZipFile(archive, "w", ZIP_DEFLATED) as z:
    for path in ["V1.4-Research.md", "V1.5-Full-Text.md", "V1.6-Publishing.md"] + ["desktop/" + f for f in files]:
        z.write(base / path, path)
digest = hashlib.sha256(archive.read_bytes()).hexdigest().upper()
archive.with_suffix(".zip.sha256").write_text(digest + "\n", encoding="ascii")
print(archive, archive.stat().st_size)
