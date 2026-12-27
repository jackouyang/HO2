"""Local text extraction only. No links, attachments, scripts or OCR."""
import io
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/".qset-local"/"v14"/"python"))
from pypdf import PdfReader

reader = PdfReader(io.BytesIO(sys.stdin.buffer.read(8 * 1024 * 1024 + 1)))
if reader.is_encrypted or len(reader.pages) > 500:
    sys.exit(2)
pages, size = [], 0
for page in reader.pages:
    text = page.extract_text() or ""
    size += len(text)
    if size > 1200000:
        sys.exit(3)
    pages.append(text)
sys.stdout.buffer.write(json.dumps(pages, ensure_ascii=False).encode("utf-8"))
