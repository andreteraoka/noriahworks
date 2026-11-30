"""Prepare and activate the committed static builds from two local Git checkouts."""
import argparse
import io
import json
import shutil
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path, PurePosixPath


def git(repository, *arguments):
    return subprocess.check_output(["git", "-C", str(repository), *arguments])


def public_path(name, destination):
    path = PurePosixPath(name)
    if path.is_absolute() or not path.parts or path.parts[0] != "dist":
        raise ValueError(f"Entrada fora de dist/: {name}")
    if any(part.startswith(".") or "\\" in part or ":" in part for part in path.parts):
        raise ValueError(f"Caminho inválido no pacote: {name}")
    return destination.joinpath(*path.parts[1:])


def write_file(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    with source, target.open("xb") as output:
        shutil.copyfileobj(source, output)


def prepare_engineering(repository, commit, destination):
    content = git(repository, "show", f"{commit}:engenharia-livre-source.zip")
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        for entry in archive.infolist():
            target = public_path(entry.filename, destination)
            if not entry.is_dir() and not target.name.endswith(".test.mjs"):
                write_file(archive.open(entry), target)


def prepare_radar(repository, commit, destination):
    content = git(repository, "archive", "--format=tar", commit, "dist")
    with tarfile.open(fileobj=io.BytesIO(content)) as archive:
        for entry in archive:
            target = public_path(entry.name, destination)
            if entry.isfile():
                write_file(archive.extractfile(entry), target)
            elif not entry.isdir():
                raise ValueError(f"Tipo de arquivo não publicável: {entry.name}")


def validate(release):
    required = (
        "engenharia-livre/index.html",
        "engenharia-livre/app.mjs",
        "radar-ifs/index.html",
        "radar-ifs/instituicao.html",
        "radar-ifs/ranking.js",
        "radar-ifs/ranking-data.json",
    )
    for name in required:
        if not (release / name).is_file() or (release / name).stat().st_size == 0:
            raise ValueError(f"Arquivo obrigatório ausente ou vazio: {name}")


def write_versions(release, engineering_commit, radar_commit):
    """Expose the published commit of each static app, like /api/versao in Santa Bruma."""
    for folder, commit in (("engenharia-livre", engineering_commit), ("radar-ifs", radar_commit)):
        target = release / folder / "versao.json"
        if not target.exists():
            target.write_text(json.dumps({"commit": commit[:7]}) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engenharia", type=Path, required=True)
    parser.add_argument("--radar", type=Path, required=True)
    parser.add_argument("--releases", type=Path, required=True)
    options = parser.parse_args()

    engineering_commit = git(options.engenharia, "rev-parse", "HEAD").decode().strip()
    radar_commit = git(options.radar, "rev-parse", "HEAD").decode().strip()
    root = options.releases.resolve()
    versions = root / "versions"
    versions.mkdir(parents=True, exist_ok=True)
    release = versions / f"{engineering_commit}-{radar_commit}"
    with tempfile.TemporaryDirectory(dir=root) as temporary:
        staging = Path(temporary)
        if not release.exists():
            prepared = staging / "public"
            prepare_engineering(options.engenharia, engineering_commit, prepared / "engenharia-livre")
            prepare_radar(options.radar, radar_commit, prepared / "radar-ifs")
            validate(prepared)
            prepared.rename(release)
        write_versions(release, engineering_commit, radar_commit)
        validate(release)
        # Relative to the final parent so the same link works in the container.
        pointer = staging / "current"
        pointer.symlink_to(release.relative_to(root), target_is_directory=True)
        pointer.replace(root / "current")
    print(f"Engenharia Livre {engineering_commit}")
    print(f"Radar de IFs {radar_commit}")


if __name__ == "__main__":
    main()
