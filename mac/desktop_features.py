"""Authenticated Mac workspace browsing, model discovery and image storage."""
import base64
import json
import os
import re
import selectors
import sqlite3
import subprocess
import threading
import time
import tomllib
import uuid
from pathlib import Path

_catalog_lock = threading.Lock()
_catalog_cache = {}
MAX_IMAGE_BYTES = 8 * 1024 * 1024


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


def browse_folders(value=None):
    path = folder_path(value or str(Path.home()))
    children = []
    try:
        for entry in path.iterdir():
            if entry.name.startswith("."):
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


def get_image(db_path, image_id):
    if not isinstance(image_id, str) or not re.fullmatch(r"[a-f0-9]{32}", image_id):
        raise ValueError("Invalid attachment ID.")
    with sqlite3.connect(db_path) as db:
        row = db.execute("SELECT payload FROM attachments WHERE id = ?", (image_id,)).fetchone()
    path = db_path.parent / "attachments" / (image_id + ".png")
    if not row or not path.is_file():
        raise ValueError("Image not found. Attach it again.")
    return json.loads(row[0]), path
