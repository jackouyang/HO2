"""Install the opt-in CPU encoder in this HO2 installation, never in the system Python."""
from pathlib import Path
import hashlib, os, subprocess, sys, urllib.request, tempfile

ROOT = Path(__file__).resolve().parents[1] / ".qset-local" / "v14"
PIN = "2c4055b12046f11709e9df2c122e59ffbdc2f900"
ASSETS = {
    "onnx/model_quantized.onnx": (118308126, "66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc"),
    "tokenizer.json": (17082913, "b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441")
}
def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    os.environ.update(TEMP=str(ROOT),TMP=str(ROOT),TMPDIR=str(ROOT),PIP_CACHE_DIR=str(ROOT/"pip"),PYTHONDONTWRITEBYTECODE="1")
    if "--assets-only" not in sys.argv:
        subprocess.run([sys.executable, "-I", "-B", "-m", "pip", "install", "--disable-pip-version-check",
                        "--only-binary=:all:", "--target", str(ROOT/"python"), "--upgrade",
                        "onnxruntime==1.23.2", "tokenizers==0.22.1", "numpy>=2,<3", "pypdf>=6.4"], check=True)
    for name, (size, digest) in ASSETS.items():
        dest = ROOT / Path(name).name
        if dest.exists() and dest.stat().st_size == size and hashlib.file_digest(dest.open("rb"), "sha256").hexdigest() == digest:
            continue
        url = "https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/" + PIN + "/" + name
        tmp = None
        try:
            with tempfile.NamedTemporaryFile(dir=ROOT, delete=False) as out:
                tmp = Path(out.name)
                with urllib.request.urlopen(url, timeout=90) as res:
                    while buf := res.read(1024*1024):
                        if out.tell()+len(buf)>size:
                            raise ValueError("Unexpected response size")
                        out.write(buf)
            with tmp.open("rb") as f:
                if tmp.stat().st_size != size or hashlib.file_digest(f, "sha256").hexdigest() != digest:
                    raise ValueError("Unexpected encoder file: " + name)
            tmp.replace(dest)
            print("Verified", name)
        finally:
            if tmp:
                tmp.unlink(missing_ok=True)
    print(ROOT)
if __name__=="__main__":
    main()
