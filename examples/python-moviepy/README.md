# Python + MoviePy Clip Builder Example

Uses the `maximo-media` Python SDK to search for an open-licence landscape video clip and a matching music track, downloads both with SHA-256 verification, composes a 10-second 1080p MP4 via MoviePy, and writes `CREDITS.md`.

## Setup

```bash
pip install maximo-media moviepy httpx
export MAXIMO_API_KEY="your_optional_key"
python build_clip.py
```
