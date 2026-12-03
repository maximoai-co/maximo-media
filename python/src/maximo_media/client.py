"""Synchronous and asynchronous HTTPX clients for Maximo Media."""

from __future__ import annotations

import secrets
from typing import Any, Literal
from urllib.parse import quote

import httpx

from .errors import MaximoMediaError
from .models import (
    AccountSummary,
    AssetDetail,
    CreditFormat,
    CreditsResponse,
    DownloadResponse,
    GenerationJob,
    ImageSize,
    MediaType,
    Orientation,
    SearchResponse,
    SearchSort,
)

DEFAULT_BASE_URL = "https://media.maximoai.co"
DEFAULT_TIMEOUT = 30.0


def _build_headers(api_key: str | None, preview_token: str | None, extra: dict[str, str] | None = None) -> dict[str, str]:
    headers: dict[str, str] = {
        "Accept": "application/json",
        "User-Agent": "maximo-media-python/0.1.1",
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    if preview_token:
        headers["X-Media-Preview-Token"] = preview_token
    if extra:
        headers.update(extra)
    return headers


def _parse_response(response: httpx.Response) -> Any:
    try:
        payload = response.json()
    except ValueError:
        payload = None

    if response.status_code >= 400:
        err_obj = payload.get("error", {}) if isinstance(payload, dict) else {}
        retry_after = err_obj.get("retry_after")
        if retry_after is None:
            raw_ra = response.headers.get("retry-after")
            if raw_ra and raw_ra.isdigit():
                retry_after = int(raw_ra)
        raise MaximoMediaError(
            str(err_obj.get("message") or f"HTTP {response.status_code}"),
            status=response.status_code,
            code=str(err_obj.get("code") or "http_error"),
            retry_after=retry_after,
            upgrade_url=err_obj.get("upgrade_url"),
        )
    return payload


def _clean_params(params: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in params.items() if v is not None and v != ""}


class MaximoMediaClient:
    """Synchronous Maximo Media REST API client built on httpx."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str = DEFAULT_BASE_URL,
        preview_token: str | None = None,
        timeout: float = DEFAULT_TIMEOUT,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._preview_token = preview_token
        self._client = httpx.Client(
            base_url=self._base_url,
            timeout=timeout,
            transport=transport,
            headers=_build_headers(api_key, preview_token),
        )

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> MaximoMediaClient:
        return self

    def __exit__(self, *args: object) -> None:
        self.close()

    def search(
        self,
        *,
        q: str | None = None,
        type: MediaType | None = None,
        licence: str = "no_credit",
        orientation: Orientation | None = None,
        min_width: int | None = None,
        min_height: int | None = None,
        duration_min: float | None = None,
        duration_max: float | None = None,
        bpm_min: float | None = None,
        bpm_max: float | None = None,
        mood: str | None = None,
        colour: str | None = None,
        source: str | None = None,
        sort: SearchSort | None = None,
        cursor: str | None = None,
        limit: int = 24,
        fields: Literal["compact", "default", "full"] | None = None,
    ) -> SearchResponse:
        params = _clean_params(
            {
                "q": q,
                "type": type,
                "licence": licence,
                "orientation": orientation,
                "min_width": min_width,
                "min_height": min_height,
                "duration_min": duration_min,
                "duration_max": duration_max,
                "bpm_min": bpm_min,
                "bpm_max": bpm_max,
                "mood": mood,
                "colour": colour,
                "source": source,
                "sort": sort,
                "cursor": cursor,
                "limit": limit,
                "fields": fields,
            }
        )
        return _parse_response(self._client.get("/v1/search", params=params))

    def get_asset(self, asset_id: str) -> AssetDetail:
        return _parse_response(self._client.get(f"/v1/assets/{quote(asset_id, safe='')}"))

    def download_asset(self, asset_id: str, *, rendition: str | None = None) -> DownloadResponse:
        params = _clean_params({"rendition": rendition})
        return _parse_response(self._client.get(f"/v1/assets/{quote(asset_id, safe='')}/download", params=params))

    def find_similar(self, asset_id: str, *, limit: int = 12) -> dict[str, Any]:
        return _parse_response(
            self._client.get(f"/v1/assets/{quote(asset_id, safe='')}/similar", params={"limit": limit})
        )

    def list_collections(self) -> dict[str, Any]:
        return _parse_response(self._client.get("/v1/collections"))

    def get_collection(self, slug: str, *, limit: int = 24) -> dict[str, Any]:
        return _parse_response(self._client.get(f"/v1/collections/{quote(slug, safe='')}", params={"limit": limit}))

    def list_new(
        self,
        *,
        type: MediaType | None = None,
        date: str | None = None,
        limit: int = 24,
    ) -> dict[str, Any]:
        params = _clean_params({"type": type, "date": date, "limit": limit})
        return _parse_response(self._client.get("/v1/new", params=params))

    def get_credits(self, ids: list[str], *, fmt: CreditFormat = "markdown") -> CreditsResponse:
        return _parse_response(self._client.post("/v1/credits", json={"ids": ids, "format": fmt}))

    def generate_image(
        self,
        *,
        prompt: str,
        max_cost_usd: float,
        size: ImageSize = "1k",
        aspect_ratio: str | None = None,
        idempotency_key: str | None = None,
    ) -> GenerationJob:
        idem = idempotency_key or f"py_{secrets.token_hex(10)}"
        body = _clean_params(
            {
                "prompt": prompt,
                "max_cost_usd": max_cost_usd,
                "size": size,
                "aspect_ratio": aspect_ratio,
            }
        )
        return _parse_response(
            self._client.post("/v1/generate/image", json=body, headers={"Idempotency-Key": idem})
        )

    def generate_music(
        self,
        *,
        prompt: str,
        max_cost_usd: float,
        style: str | None = None,
        title: str | None = None,
        instrumental: bool | None = None,
        idempotency_key: str | None = None,
    ) -> GenerationJob:
        idem = idempotency_key or f"py_{secrets.token_hex(10)}"
        body = _clean_params(
            {
                "prompt": prompt,
                "max_cost_usd": max_cost_usd,
                "style": style,
                "title": title,
                "instrumental": instrumental,
            }
        )
        return _parse_response(
            self._client.post("/v1/generate/music", json=body, headers={"Idempotency-Key": idem})
        )

    def get_job(self, job_id: str) -> GenerationJob:
        return _parse_response(self._client.get(f"/v1/jobs/{quote(job_id, safe='')}"))

    def get_account(self) -> AccountSummary:
        return _parse_response(self._client.get("/v1/account"))


class AsyncMaximoMediaClient:
    """Asynchronous Maximo Media REST API client built on httpx.AsyncClient."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str = DEFAULT_BASE_URL,
        preview_token: str | None = None,
        timeout: float = DEFAULT_TIMEOUT,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self._base_url,
            timeout=timeout,
            transport=transport,
            headers=_build_headers(api_key, preview_token),
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    async def __aenter__(self) -> AsyncMaximoMediaClient:
        return self

    async def __aexit__(self, *args: object) -> None:
        await self.aclose()

    async def search(
        self,
        *,
        q: str | None = None,
        type: MediaType | None = None,
        licence: str = "no_credit",
        orientation: Orientation | None = None,
        min_width: int | None = None,
        min_height: int | None = None,
        duration_min: float | None = None,
        duration_max: float | None = None,
        bpm_min: float | None = None,
        bpm_max: float | None = None,
        mood: str | None = None,
        colour: str | None = None,
        source: str | None = None,
        sort: SearchSort | None = None,
        cursor: str | None = None,
        limit: int = 24,
        fields: Literal["compact", "default", "full"] | None = None,
    ) -> SearchResponse:
        params = _clean_params(
            {
                "q": q,
                "type": type,
                "licence": licence,
                "orientation": orientation,
                "min_width": min_width,
                "min_height": min_height,
                "duration_min": duration_min,
                "duration_max": duration_max,
                "bpm_min": bpm_min,
                "bpm_max": bpm_max,
                "mood": mood,
                "colour": colour,
                "source": source,
                "sort": sort,
                "cursor": cursor,
                "limit": limit,
                "fields": fields,
            }
        )
        return _parse_response(await self._client.get("/v1/search", params=params))

    async def get_asset(self, asset_id: str) -> AssetDetail:
        return _parse_response(await self._client.get(f"/v1/assets/{quote(asset_id, safe='')}"))

    async def download_asset(self, asset_id: str, *, rendition: str | None = None) -> DownloadResponse:
        params = _clean_params({"rendition": rendition})
        return _parse_response(await self._client.get(f"/v1/assets/{quote(asset_id, safe='')}/download", params=params))

    async def find_similar(self, asset_id: str, *, limit: int = 12) -> dict[str, Any]:
        return _parse_response(
            await self._client.get(f"/v1/assets/{quote(asset_id, safe='')}/similar", params={"limit": limit})
        )

    async def list_collections(self) -> dict[str, Any]:
        return _parse_response(await self._client.get("/v1/collections"))

    async def get_collection(self, slug: str, *, limit: int = 24) -> dict[str, Any]:
        return _parse_response(
            await self._client.get(f"/v1/collections/{quote(slug, safe='')}", params={"limit": limit})
        )

    async def list_new(
        self,
        *,
        type: MediaType | None = None,
        date: str | None = None,
        limit: int = 24,
    ) -> dict[str, Any]:
        params = _clean_params({"type": type, "date": date, "limit": limit})
        return _parse_response(await self._client.get("/v1/new", params=params))

    async def get_credits(self, ids: list[str], *, fmt: CreditFormat = "markdown") -> CreditsResponse:
        return _parse_response(await self._client.post("/v1/credits", json={"ids": ids, "format": fmt}))

    async def generate_image(
        self,
        *,
        prompt: str,
        max_cost_usd: float,
        size: ImageSize = "1k",
        aspect_ratio: str | None = None,
        idempotency_key: str | None = None,
    ) -> GenerationJob:
        idem = idempotency_key or f"py_{secrets.token_hex(10)}"
        body = _clean_params(
            {
                "prompt": prompt,
                "max_cost_usd": max_cost_usd,
                "size": size,
                "aspect_ratio": aspect_ratio,
            }
        )
        return _parse_response(
            await self._client.post("/v1/generate/image", json=body, headers={"Idempotency-Key": idem})
        )

    async def generate_music(
        self,
        *,
        prompt: str,
        max_cost_usd: float,
        style: str | None = None,
        title: str | None = None,
        instrumental: bool | None = None,
        idempotency_key: str | None = None,
    ) -> GenerationJob:
        idem = idempotency_key or f"py_{secrets.token_hex(10)}"
        body = _clean_params(
            {
                "prompt": prompt,
                "max_cost_usd": max_cost_usd,
                "style": style,
                "title": title,
                "instrumental": instrumental,
            }
        )
        return _parse_response(
            await self._client.post("/v1/generate/music", json=body, headers={"Idempotency-Key": idem})
        )

    async def get_job(self, job_id: str) -> GenerationJob:
        return _parse_response(await self._client.get(f"/v1/jobs/{quote(job_id, safe='')}"))

    async def get_account(self) -> AccountSummary:
        return _parse_response(await self._client.get("/v1/account"))
