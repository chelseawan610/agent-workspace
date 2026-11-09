"""Install a pinned GitHub CLI archive after verifying its distributor checksum.

Usage: python install_github_cli.py [path/to/gh_2.103.3_macOS_arm64.zip]
With no path, uses the conda-forge package (no Conda environment modification).
Reading a .conda archive requires the zstandard Python package.
"""
import argparse
import hashlib
import os
from pathlib import Path
import platform
import shutil
import subprocess
import tempfile
import tarfile
import zipfile

VERSION = '2.103.3'
SHA256 = 'd700207eae9ae98fe2b89535c2c087c07823d4628c56364695a5a07ef311c062'
CONDA_SHA256 = 'd9b602b21b7393e3330007220a22731b220b4834ab076512ade23a0fb7588c34'
URL = 'https://conda.anaconda.org/conda-forge/osx-arm64/gh-2.103.3-h2ef8fd1_0.conda'


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive',nargs='?',type=Path)
    args=parser.parse_args()
    if platform.system()!='Darwin' or platform.machine()!='arm64':
        raise SystemExit('This installer is for Apple Silicon Macs.')
    binary=Path.home()/'.local/bin/gh'
    if binary.exists():raise SystemExit('GitHub CLI already exists; not overwriting it.')
    with tempfile.TemporaryDirectory(prefix='agent-workspace-gh-') as directory:
        archive=args.archive or Path(directory)/'gh.conda'
        if not args.archive:
            subprocess.run(['curl','-fLsS','--connect-timeout','15','--max-time','180','--retry','2',URL,'-o',str(archive)],check=True)
        is_conda=archive.suffix=='.conda'
        if hashlib.sha256(archive.read_bytes()).hexdigest()!=(CONDA_SHA256 if is_conda else SHA256):
            raise SystemExit('GitHub CLI checksum mismatch. Nothing installed.')
        binary.parent.mkdir(parents=True,exist_ok=True)
        candidate=Path(directory)/'gh'
        with zipfile.ZipFile(archive) as package:
            if is_conda:
                import zstandard
                member=next(name for name in package.namelist() if name.startswith('pkg-') and name.endswith('.tar.zst'))
                with package.open(member) as compressed,zstandard.ZstdDecompressor().stream_reader(compressed) as stream,tarfile.open(fileobj=stream,mode='r|') as tar:
                    for item in tar:
                        if item.name=='bin/gh':
                            with tar.extractfile(item) as source,candidate.open('wb') as target:shutil.copyfileobj(source,target)
                            break
            else:
                member=next(name for name in package.namelist() if name.endswith('/bin/gh'))
                with package.open(member) as source,candidate.open('wb') as target:shutil.copyfileobj(source,target)
        candidate.chmod(0o755)
        subprocess.run([str(candidate),'--version'],check=True)
        # Exclusive create prevents a concurrent install from being overwritten.
        with candidate.open('rb') as source,binary.open('xb') as target:shutil.copyfileobj(source,target)
        binary.chmod(0o755)
    print(f'Installed verified GitHub CLI {VERSION}: {binary}')


if __name__=='__main__':main()
