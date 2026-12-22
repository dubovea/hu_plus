"""Collect the current Vite storefront without publishing legacy demos or telemetry."""
import re
from pathlib import Path
from shutil import copyfile

# Vite emits ./assets/... in HTML and relative imports, new URL() and url() in JS/CSS.
REFERENCE = re.compile(
    r"""(?:\b(?:src|href)\s*=|\b(?:url|import)\(\s*|\bfrom\s*)["'`]?"""
    r"""(?:\./)?(?:assets/)?([\w.-]+\.(?:js|mjs|css|woff2?|webp|svg|png|jpe?g|avif|gif|ico|mp4|webm|json))"""
    r"""(?=["'`)])""",
    re.IGNORECASE,
)


def stage(public, output):
    pending = [Path("index.html")]
    copied = set()
    while pending:
        path = pending.pop()
        if path in copied:
            continue
        source = public / path
        if not source.resolve().is_relative_to(public.resolve()) or not source.is_file():
            raise ValueError(f"Missing or invalid asset: {path}")
        target = output / path
        target.parent.mkdir(parents=True, exist_ok=True)
        copyfile(source, target)
        copied.add(path)
        if path.suffix in {".html", ".js", ".css", ".mjs"}:
            for name in REFERENCE.findall(source.read_text(encoding="utf-8")):
                pending.append(Path("assets") / name)
    if not {".js", ".css"}.issubset({p.suffix for p in copied}):
        raise ValueError("Incomplete storefront: expected JavaScript and CSS")
    return copied


if __name__ == "__main__":
    print(f"Staged {len(stage(Path('public'), Path('site')))} files")
