"""Authenticated Mac workspace browsing, model discovery and image storage."""
import base64
import json
import os
import re
import selectors
import shutil
import sqlite3
import subprocess
import threading
import time
import tomllib
import uuid
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

_catalog_lock = threading.Lock()
_catalog_cache = {}
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_PREVIEW_BYTES = 512 * 1024
MAX_DOCUMENT_PREVIEW_BYTES = 16 * 1024 * 1024
PREVIEW_EXTENSIONS = {
    ".bat", ".c", ".cc", ".cfg", ".conf", ".cpp", ".cs", ".css", ".csv",
    ".dart", ".fish", ".go", ".gradle", ".graphql", ".h", ".html", ".ini",
    ".ipynb", ".java", ".js", ".json", ".jsx", ".kt", ".log", ".m", ".md",
    ".mjs", ".mm", ".php", ".pl", ".properties", ".proto", ".ps1", ".py",
    ".r", ".rb", ".rs", ".rst", ".sh", ".sql", ".swift", ".svelte", ".tex",
    ".toml", ".ts", ".tsx", ".txt", ".vue", ".xml", ".yaml", ".yml", ".zsh",
}
OFFICE_EXTENSIONS = {".docx", ".xlsx", ".pptx", ".pdf"}
HIDDEN_DIRS = {".git", ".venv", "__pycache__", "node_modules", "dist", "build"}
SECRET_NAMES = {".env", "credentials", "credentials.json", "secrets", "secrets.json"}
SAFE_DOTFILES = {".dockerignore", ".editorconfig", ".env.example", ".gitignore", ".npmrc.example"}


def _is_secret_name(name):
    lowered = str(name).casefold()
    return lowered in SECRET_NAMES or (lowered.startswith(".env") and lowered != ".env.example")


def _is_hidden_name(name):
    return str(name).startswith(".") and str(name).casefold() not in SAFE_DOTFILES


def _is_generated_name(name):
    return str(name) in HIDDEN_DIRS


def _document_format(name):
    suffix = Path(name).suffix.casefold()
    if suffix in OFFICE_EXTENSIONS:
        return suffix.removeprefix(".")
    return "text" if suffix in PREVIEW_EXTENSIONS or Path(name).name.casefold() in {"dockerfile", "makefile", "readme", "license", *SAFE_DOTFILES} else "binary"


def _workspace_file(root, relative, allow_hidden=False):
    root = Path(root).expanduser().resolve(strict=True)
    if not root.is_dir() or not isinstance(relative, str) or "\x00" in relative:
        raise ValueError("Invalid project file path.")
    relative_path = Path(relative)
    if relative_path.is_absolute() or any(part in {"..", "."} for part in relative_path.parts):
        raise ValueError("Choose a file inside this project.")
    if any(_is_secret_name(part) for part in relative_path.parts):
        raise ValueError("Hidden and generated files, including secrets, are not available in preview.")
    if not allow_hidden and any((_is_hidden_name(part) or _is_generated_name(part)) for part in relative_path.parts):
        raise ValueError("Hidden and generated files are not available in preview.")
    target = (root / relative_path).resolve(strict=True)
    try:
        target.relative_to(root)
    except ValueError:
        raise ValueError("Choose a file inside this project.") from None
    return root, target


def workspace_file_listing(root, relative="", include_hidden=False):
    """List one level of a selected project, retaining unsupported files as openable entries."""
    try:
        root, folder = _workspace_file(root, relative, allow_hidden=include_hidden)
        if not folder.is_dir() or not os.access(folder, os.R_OK | os.X_OK):
            raise ValueError("This project folder cannot be read.")
        items = []; omitted = 0
        for entry in folder.iterdir():
            hidden = _is_hidden_name(entry.name)
            generated = _is_generated_name(entry.name)
            if (hidden or generated) and not include_hidden:
                omitted += 1
                continue
            if _is_secret_name(entry.name):
                omitted += 1
                continue
            try:
                resolved = entry.resolve(strict=True)
                resolved.relative_to(root)
                if resolved.is_dir():
                    items.append({"name": entry.name, "path": entry.relative_to(root).as_posix(), "kind": "folder", "hidden": hidden, "generated": generated, "browsable": not generated})
                elif resolved.is_file():
                    items.append({"name": entry.name, "path": entry.relative_to(root).as_posix(), "kind": "file", "size": resolved.stat().st_size,
                                  "hidden": hidden, "format": _document_format(entry.name),
                                  "previewable": entry.suffix.casefold() in PREVIEW_EXTENSIONS | OFFICE_EXTENSIONS or entry.name.casefold() in {"dockerfile", "makefile", "readme", "license", *SAFE_DOTFILES}})
            except (OSError, ValueError):
                omitted += 1
                continue
        items.sort(key=lambda item: (item["kind"] != "folder", item["name"].casefold()))
        return {"path": relative, "items": items, "omitted": omitted, "showing_hidden": include_hidden}
    except (OSError, RuntimeError) as exc:
        raise ValueError("This project folder cannot be read.") from exc


def _xml_text(value):
    return "".join(node.text or "" for node in value.iter() if node.tag.rsplit("}", 1)[-1] in {"t", "text"})


def _office_text(target, suffix):
    try:
        with zipfile.ZipFile(target) as archive:
            if suffix == ".docx":
                xml = ET.fromstring(archive.read("word/document.xml"))
                paragraphs = []
                for paragraph in xml.iter():
                    if paragraph.tag.rsplit("}", 1)[-1] == "p":
                        text = _xml_text(paragraph).strip()
                        if text:
                            paragraphs.append(text)
                return "\n\n".join(paragraphs)
            if suffix == ".pptx":
                slides = []
                for name in sorted(item for item in archive.namelist() if item.startswith("ppt/slides/slide") and item.endswith(".xml")):
                    xml = ET.fromstring(archive.read(name))
                    text = "\n".join(node.text or "" for node in xml.iter() if node.tag.rsplit("}", 1)[-1] == "t").strip()
                    if text:
                        slides.append(f"[{Path(name).stem.replace('slide', 'Slide ')}]\n{text}")
                return "\n\n".join(slides)
            if suffix == ".xlsx":
                shared = []
                if "xl/sharedStrings.xml" in archive.namelist():
                    xml = ET.fromstring(archive.read("xl/sharedStrings.xml"))
                    shared = [_xml_text(item) for item in xml if item.tag.rsplit("}", 1)[-1] == "si"]
                sheets = []
                for name in sorted(item for item in archive.namelist() if item.startswith("xl/worksheets/sheet") and item.endswith(".xml")):
                    xml = ET.fromstring(archive.read(name)); rows = []
                    for row in xml.iter():
                        if row.tag.rsplit("}", 1)[-1] != "row":
                            continue
                        values = []
                        for cell in row:
                            if cell.tag.rsplit("}", 1)[-1] != "c":
                                continue
                            value = next((child.text or "" for child in cell if child.tag.rsplit("}", 1)[-1] == "v"), "")
                            if cell.attrib.get("t") == "s" and value.isdigit() and int(value) < len(shared):
                                value = shared[int(value)]
                            values.append(value)
                        if values:
                            rows.append("\t".join(values))
                    if rows:
                        sheets.append(f"[{Path(name).stem.replace('sheet', 'Sheet ')}]\n" + "\n".join(rows))
                return "\n\n".join(sheets)
    except (KeyError, OSError, ET.ParseError, zipfile.BadZipFile):
        raise ValueError("This Office file is damaged or cannot be read. Open it in the Mac app instead.") from None
    raise ValueError("This document format is not available for in-app preview.")


def read_document_path(target, display_path=None):
    """Return text for common source and Office formats, or metadata for default-app opening."""
    target = Path(target).resolve(strict=True)
    if not target.is_file() or _is_secret_name(target.name) or any(_is_generated_name(part) or (_is_hidden_name(part) and str(part).casefold() not in SAFE_DOTFILES) for part in target.parts):
        raise ValueError("Hidden and generated files, including secrets, are not available in preview.")
    size = target.stat().st_size
    suffix = target.suffix.casefold()
    name = target.name
    fmt = _document_format(name)
    if size > MAX_DOCUMENT_PREVIEW_BYTES:
        return {"path": display_path or name, "name": name, "size": size, "format": fmt, "previewable": False, "openable": True, "reason": "This file is larger than 16 MB. Open it in the Mac app instead."}
    if suffix in PREVIEW_EXTENSIONS or name.casefold() in {"dockerfile", "makefile", "readme", "license", *SAFE_DOTFILES}:
        try:
            data = target.read_bytes()
            if b"\x00" in data:
                raise ValueError
            content = data.decode("utf-8")
        except (OSError, UnicodeDecodeError, ValueError):
            return {"path": display_path or name, "name": name, "size": size, "format": fmt, "previewable": False, "openable": True, "reason": "This file is not readable text. Open it in the Mac app instead."}
        if size > MAX_PREVIEW_BYTES:
            return {"path": display_path or name, "name": name, "size": size, "format": fmt, "previewable": False, "openable": True, "reason": "This text file is too large for in-app preview (over 512 KB). Open it in the Mac app instead."}
        return {"path": display_path or name, "name": name, "size": size, "format": fmt, "previewable": True, "openable": True, "content": content}
    if suffix in {".docx", ".xlsx", ".pptx"}:
        return {"path": display_path or name, "name": name, "size": size, "format": fmt, "previewable": True, "openable": True, "content": _office_text(target, suffix)}
    if suffix == ".pdf":
        binary = shutil.which("pdftotext")
        content = ""
        if binary:
            result = subprocess.run([binary, "-layout", str(target), "-"], capture_output=True, timeout=20)
            if result.returncode == 0:
                content = result.stdout.decode("utf-8", "replace")
        return {"path": display_path or name, "name": name, "size": size, "format": fmt, "previewable": True, "openable": True, "content": content}
    return {"path": display_path or name, "name": name, "size": size, "format": fmt, "previewable": False, "openable": True, "reason": "This file has no in-app preview. Open it with the default Mac app."}


def read_workspace_text(root, relative):
    """Backward-compatible text-only reader used by older callers and tests."""
    try:
        root, target = _workspace_file(root, relative)
        result = read_document_path(target, target.relative_to(root).as_posix())
        if not result.get("previewable"):
            raise ValueError(result.get("reason", "This file is not available for preview."))
        return result
    except (OSError, RuntimeError) as exc:
        raise ValueError("This project file cannot be read.") from exc


def read_workspace_document(root, relative, include_hidden=False):
    root, target = _workspace_file(root, relative, allow_hidden=include_hidden)
    return read_document_path(target, target.relative_to(root).as_posix())


def open_with_default_app(path):
    target = Path(path).resolve(strict=True)
    if not target.is_file():
        raise ValueError("This file is no longer available on the Mac.")
    try:
        subprocess.Popen(["open", str(target)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError as exc:
        raise ValueError("The Mac could not open this file with its default app.") from exc


def configured_model():
    try:
        config = tomllib.loads((Path(os.environ.get("CODEX_HOME", str(Path.home() / ".codex"))) / "config.toml").read_text())
        return {key: config.get(key, "") for key in ("model", "model_reasoning_effort")}
    except (OSError, ValueError):
        return {"model": "", "model_reasoning_effort": ""}


def codex_models(binary):
    """Discover this installation's models without starting a model turn."""
    with _catalog_lock:
        cached = _catalog_cache.get(binary)
        if cached and time.monotonic() - cached[0] < 300:
            return cached[1]
        default = configured_model()["model"]
        process = None
        selector = selectors.DefaultSelector()
        try:
            process = subprocess.Popen([binary, "app-server", "--stdio"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            selector.register(process.stdout, selectors.EVENT_READ)
            def send(message):
                process.stdin.write((json.dumps(message) + "\n").encode())
                process.stdin.flush()
            send({"id": 1, "method": "initialize", "params": {"clientInfo": {"name": "agent_workspace", "version": "1.0"}}})
            deadline, buffer, models = time.monotonic() + 15, b"", []
            while time.monotonic() < deadline:
                if not selector.select(timeout=.5):
                    continue
                chunk = os.read(process.stdout.fileno(), 65536)
                if not chunk:
                    break
                buffer += chunk
                while b"\n" in buffer:
                    line, buffer = buffer.split(b"\n", 1)
                    event = json.loads(line)
                    if event.get("id") not in {1, 2}:
                        continue
                    if event.get("error"):
                        raise ValueError("Model discovery failed")
                    if event["id"] == 1:
                        send({"method": "initialized", "params": {}})
                        send({"id": 2, "method": "model/list", "params": {"limit": 50}})
                    else:
                        result = event["result"]
                        for model in result.get("data", []):
                            if model.get("hidden"):
                                continue
                            models.append({"id": model["model"], "name": model.get("displayName", model["model"]),
                                           "description": model.get("description", ""),
                                           "efforts": [item["reasoningEffort"] for item in model.get("supportedReasoningEfforts", [])],
                                           "default_effort": model.get("defaultReasoningEffort", ""),
                                           "images": "image" in model.get("inputModalities", ["text", "image"])})
                        cursor = result.get("nextCursor")
                        if cursor and len(models) < 200:
                            send({"id": 2, "method": "model/list", "params": {"limit": 50, "cursor": cursor}})
                            continue
                        value = {"models": models, "default_model": default, "error": ""}
                        _catalog_cache[binary] = (time.monotonic(), value)
                        return value
            raise ValueError("Model discovery timed out")
        except (OSError, ValueError, KeyError):
            return {"models": [], "default_model": default, "error": "Could not load model options. Retry or use Mac default."}
        finally:
            selector.close()
            if process:
                process.terminate()
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    process.kill(); process.wait()
                process.stdin.close(); process.stdout.close()


def model_options(binary, model, effort, has_images=False):
    if not isinstance(model, str) or not isinstance(effort, str):
        raise ValueError("Invalid model selection")
    if not model and not effort:
        # Resume must not silently retain a previously selected session model.
        defaults = configured_model()
        options = ["--model", defaults["model"]] if defaults["model"] else []
        if defaults["model_reasoning_effort"]:
            options += ["-c", "model_reasoning_effort=" + json.dumps(defaults["model_reasoning_effort"])]
        return options
    catalog = codex_models(binary)
    selected = next((item for item in catalog["models"] if item["id"] == (model or catalog["default_model"])), None)
    if not selected:
        raise ValueError("Model is not in the current Mac model list. Reload model options.")
    if has_images and not selected["images"]:
        raise ValueError("This model does not support image input. Choose a vision-capable model.")
    effort = effort or selected["default_effort"]
    if effort and effort not in selected["efforts"]:
        raise ValueError("This reasoning level is not supported by the selected model.")
    options = ["--model", selected["id"]]
    if effort:
        options += ["-c", "model_reasoning_effort=" + json.dumps(effort)]
    return options


def folder_path(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Choose a folder on your Mac.")
    path = Path(value).expanduser()
    if not path.is_absolute():
        raise ValueError("Use a full Mac path or ~/.")
    try:
        path = path.resolve(strict=True)
        if not path.is_dir():
            raise ValueError("This is not a folder.")
        if not os.access(path, os.R_OK | os.X_OK):
            raise ValueError("macOS has not granted access to this folder.")
        return path
    except (OSError, RuntimeError) as exc:
        raise ValueError("Cannot open this folder. Check its path and macOS permissions.") from exc


def browse_folders(value=None, include_hidden=False):
    path = folder_path(value or str(Path.home()))
    children = []
    try:
        for entry in path.iterdir():
            if entry.name.startswith(".") and not include_hidden:
                continue
            try:
                if entry.is_dir():
                    children.append({"name": entry.name, "path": str(entry), "git": (entry / ".git").is_dir()})
            except OSError:
                continue
    except OSError as exc:
        raise ValueError("macOS denied access to this folder.") from exc
    locations = [("Home", Path.home()), ("Desktop", Path.home()/"Desktop"), ("Documents", Path.home()/"Documents"), ("Downloads", Path.home()/"Downloads"), ("Drives", Path("/Volumes"))]
    return {"path": str(path), "parent": str(path.parent) if path.parent != path else None,
            "folders": sorted(children, key=lambda item: item["name"].casefold()),
            "locations": [{"name": name, "path": str(root)} for name, root in locations if root.is_dir()],
            "writable": os.access(path, os.W_OK)}


def create_folder(parent, name):
    root = folder_path(parent)
    if not isinstance(name, str) or not name.strip() or name.strip().startswith(".") or any(char in name for char in ("/", "\\", "\x00")) or len(name.encode()) > 240:
        raise ValueError("Enter a folder name without slashes or a leading dot.")
    target = root / name.strip()
    try:
        target.mkdir(mode=0o755)
    except FileExistsError:
        raise ValueError("A folder or file with this name already exists.") from None
    except OSError:
        raise ValueError("Cannot create a folder here. Check macOS permissions.") from None
    return str(target)


def save_image(db_path, body):
    if not isinstance(body, dict) or not isinstance(body.get("data"), str):
        raise ValueError("Image data is required.")
    try:
        data = base64.b64decode(body["data"], validate=True)
    except ValueError:
        raise ValueError("Invalid image data.") from None
    if not data or len(data) > MAX_IMAGE_BYTES:
        raise ValueError("Each image must be 8 MB or smaller.")
    image_id = uuid.uuid4().hex
    root = db_path.parent / "attachments"
    root.mkdir(mode=0o700, exist_ok=True)
    original, converted = root / (image_id + ".upload"), root / (image_id + ".png")
    name = Path(str(body.get("name", "Image"))).name[:160] or "Image"
    try:
        with original.open("xb") as handle:
            os.chmod(original, 0o600); handle.write(data)
        inspect = subprocess.run(["/usr/bin/sips", "-g", "format", "-g", "pixelWidth", "-g", "pixelHeight", str(original)], capture_output=True, text=True, timeout=15)
        properties = dict(re.findall(r"^\s*(format|pixelWidth|pixelHeight):\s*(\S+)", inspect.stdout, re.M))
        if inspect.returncode or properties.get("format") not in {"png", "jpeg", "webp", "heic", "heif", "avif", "gif"}:
            raise ValueError("Choose a PNG, JPEG, WebP, HEIC, AVIF or GIF image.")
        width, height = int(properties["pixelWidth"]), int(properties["pixelHeight"])
        if min(width, height) <= 0 or width * height > 40_000_000:
            raise ValueError("Image is too large. Use a smaller image or screenshot.")
        result = subprocess.run(["/usr/bin/sips", "-s", "format", "png", "-Z", "2560", str(original), "--out", str(converted)], capture_output=True, timeout=25)
        if result.returncode or not converted.is_file():
            raise ValueError("Could not decode this image. Try a screenshot or JPEG.")
        os.chmod(converted, 0o600)
        thumbnail = converted.with_suffix('.thumb.png')
        result = subprocess.run(['/usr/bin/sips', '-Z', '384', str(converted), '--out', str(thumbnail)], capture_output=True, timeout=15)
        if result.returncode == 0 and thumbnail.exists():
            os.chmod(thumbnail, 0o600)
        record = {"id": image_id, "name": name, "mime": "image/png", "size": converted.stat().st_size}
        with sqlite3.connect(db_path) as db:
            db.execute("INSERT INTO attachments (id, payload) VALUES (?, ?)", (image_id, json.dumps(record)))
        return record
    except (OSError, KeyError, subprocess.TimeoutExpired):
        converted.unlink(missing_ok=True)
        raise ValueError("Could not process this image. Try a PNG or JPEG.") from None
    except ValueError:
        converted.unlink(missing_ok=True)
        raise
    finally:
        original.unlink(missing_ok=True)


FILE_EXTENSIONS = PREVIEW_EXTENSIONS | OFFICE_EXTENSIONS | {'.doc', '.xls', '.ppt', '.rtf', '.odt', '.ods', '.odp', '.pages', '.numbers', '.key', '.lock'}
SPECIAL_FILE_NAMES = SAFE_DOTFILES | {'dockerfile', 'makefile', 'readme', 'license'}


def save_attachment(db_path, body):
    if not isinstance(body, dict) or body.get('kind', 'image') == 'image':
        return save_image(db_path, body)
    if body.get('kind') != 'file' or not isinstance(body.get('data'), str):
        raise ValueError('File data is required.')
    name = Path(str(body.get('name', ''))).name[:160]
    suffix = Path(name).suffix.lower() or name.casefold()
    if suffix not in FILE_EXTENSIONS and name.casefold() not in SPECIAL_FILE_NAMES:
        raise ValueError('Choose a PDF, Office document, text, data or source-code file.')
    try:
        data = base64.b64decode(body['data'], validate=True)
    except ValueError:
        raise ValueError('Invalid file data.') from None
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError('Each file must be 8 MB or smaller.')
    identifier = uuid.uuid4().hex
    root = db_path.parent / 'attachments'
    root.mkdir(mode=0o700, exist_ok=True)
    path = root / (identifier + suffix)
    record = {'id':identifier, 'name':name, 'kind':'file', 'extension':suffix,
              'mime':'application/octet-stream', 'size':len(data)}
    try:
        with path.open('xb') as handle:
            os.chmod(path, 0o600)
            handle.write(data)
        with sqlite3.connect(db_path) as db:
            db.execute('INSERT INTO attachments (id, payload) VALUES (?, ?)', (identifier, json.dumps(record)))
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return record


def get_attachment(db_path, image_id):
    if not isinstance(image_id, str) or not re.fullmatch(r"[a-f0-9]{32}", image_id):
        raise ValueError("Invalid attachment ID.")
    with sqlite3.connect(db_path) as db:
        row = db.execute("SELECT payload FROM attachments WHERE id = ?", (image_id,)).fetchone()
    if not row:
        raise ValueError('Attachment not found. Attach it again.')
    record = json.loads(row[0])
    suffix = record.get('extension') if record.get('kind') == 'file' else '.png'
    if record.get('kind') == 'file' and suffix not in FILE_EXTENSIONS and record.get('name', '').casefold() not in SPECIAL_FILE_NAMES:
        raise ValueError('Invalid attachment type.')
    path = db_path.parent / 'attachments' / (image_id + suffix)
    if not path.is_file():
        raise ValueError('Attachment not found. Attach it again.')
    return record, path


def get_image(db_path, image_id):
    record, path = get_attachment(db_path, image_id)
    if record.get('kind') == 'file':
        raise ValueError('This attachment is a document, not an image.')
    return record, path
