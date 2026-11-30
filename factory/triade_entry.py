"""Tríade entrypoint for the MoneyPrinterTurbo API (ADR 0009).

1. Writes config.toml from the environment: listen on 0.0.0.0:8080, app.api_key = FACTORY_API_KEY, no LLM keys
   (Tríade always sends the script and the search terms) and no stock-footage keys.
2. Makes MoneyPrinterTurbo read the Pexels and Pixabay keys from TRIADE_KEYS_FILE (a JSON file the Tríade API
   writes from its encrypted key store before each render) on every call, so a key saved in the Tríade admin
   page applies to the next video without a restart.
3. Starts only the API (uvicorn app.asgi:app), never the Streamlit web UI.
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
KEYS_FILE = os.environ.get("TRIADE_KEYS_FILE", "/data/factory/keys.json")
# MoneyPrinterTurbo config key -> slot in the Tríade keys file.
KEY_SLOTS = {"pexels_api_keys": "pexels", "pixabay_api_keys": "pixabay"}


def toml_string(value: str) -> str:
    """A TOML basic string (JSON escaping is valid TOML for these characters)."""
    return json.dumps(value, ensure_ascii=False)


def write_config(path: str) -> None:
    api_key = os.environ.get("FACTORY_API_KEY", "")
    if len(api_key) < 32:
        sys.exit("FACTORY_API_KEY must be set (at least 32 characters)")
    lines = [
        'log_level = "INFO"',
        'listen_host = "0.0.0.0"',
        "listen_port = 8080",
        "",
        "[diagnostics]",
        "log_requests = false",
        "",
        "[app]",
        f"api_key = {toml_string(api_key)}",
        'endpoint = ""',
        'video_source = "pexels"',
        # The real keys come from KEYS_FILE through read_stock_key below.
        "pexels_api_keys = []",
        "pixabay_api_keys = []",
        "max_concurrent_tasks = 1",
        "",
        "[kokoro]",
        f"base_url = {toml_string(os.environ.get('KOKORO_URL', ''))}",
    ]
    tmp = f"{path}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def read_stock_key(slot: str) -> str | None:
    """The current key of a slot from the keys file, or None (missing file, bad JSON or no key)."""
    try:
        with open(KEYS_FILE, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return None
    key = data.get(slot) if isinstance(data, dict) else None
    return key.strip() if isinstance(key, str) and key.strip() else None


def patch_material(material) -> None:
    """Replaces material.get_api_key so the stock-footage keys are read from the keys file on every call."""
    original = material.get_api_key

    def get_api_key(cfg_key: str):
        slot = KEY_SLOTS.get(cfg_key)
        if slot is None:
            return original(cfg_key)
        key = read_stock_key(slot)
        if key is None:
            raise ValueError(f"{cfg_key} is not set: add the {slot} key in the Tríade admin page")
        return key

    material.get_api_key = get_api_key


def main() -> None:
    os.chdir(ROOT)
    sys.path.insert(0, ROOT)
    write_config(os.path.join(ROOT, "config.toml"))

    import uvicorn
    from app.services import material

    patch_material(material)
    # Same server settings as MoneyPrinterTurbo's main.py, without reload: the patched module stays loaded.
    uvicorn.run(app="app.asgi:app", host="0.0.0.0", port=8080, reload=False, log_level="warning")


if __name__ == "__main__":
    main()
