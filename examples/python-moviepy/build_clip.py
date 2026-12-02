"""Download open-licence video + music from Maximo Media and render a 10s clip with MoviePy."""

from __future__ import annotations

import hashlib
import os
from pathlib import Path

import httpx
from moviepy import AudioFileClip, VideoFileClip

from maximo_media import MaximoMediaClient

OUT_DIR = Path("media_build")
OUT_DIR.mkdir(exist_ok=True)


def download_verified(url: str, dest: Path, expected_sha256: str | None) -> Path:
    with httpx.Client(timeout=60.0, follow_redirects=True) as http:
        res = http.get(url)
        res.raise_for_status()
        data = res.content
    if expected_sha256:
        actual = hashlib.sha256(data).hexdigest()
        if actual != expected_sha256:
            raise ValueError(f"SHA-256 mismatch for {dest.name}")
    dest.write_bytes(data)
    return dest


def main() -> None:
    with MaximoMediaClient(api_key=os.environ.get("MAXIMO_API_KEY")) as client:
        videos = client.search(q="space launch", type="video", licence="no_credit", limit=3)["items"]
        tracks = client.search(q="ambient electronic", type="music", licence="no_credit", limit=3)["items"]
        if not videos or not tracks:
            raise RuntimeError("No matching video or music assets found.")

        vid_dl = client.download_asset(videos[0]["id"], rendition="original")
        aud_dl = client.download_asset(tracks[0]["id"], rendition="original")

        vid_path = download_verified(vid_dl["url"], OUT_DIR / vid_dl["filename"], vid_dl["sha256"])
        aud_path = download_verified(aud_dl["url"], OUT_DIR / aud_dl["filename"], aud_dl["sha256"])

        credits_doc = client.get_credits([videos[0]["id"], tracks[0]["id"]], fmt="markdown")
        (OUT_DIR / "CREDITS.md").write_text(f"# Media Credits\n\n{credits_doc['credit_block']}\n", encoding="utf-8")

    video = VideoFileClip(str(vid_path)).subclipped(0, 10)
    audio = AudioFileClip(str(aud_path)).subclipped(0, min(10, video.duration))
    final = video.with_audio(audio)
    final.write_videofile(str(OUT_DIR / "output.mp4"), fps=30, codec="libx264", audio_codec="aac")
    video.close()
    audio.close()
    print("Rendered", OUT_DIR / "output.mp4", "and wrote", OUT_DIR / "CREDITS.md")


if __name__ == "__main__":
    main()
