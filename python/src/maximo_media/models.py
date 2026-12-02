"""Typed models matching the Maximo Media OpenAPI 3.1 contract."""

from __future__ import annotations

from typing import Any, Literal, TypedDict

MediaType = Literal["image", "video", "music", "sound", "voice"]
Orientation = Literal["landscape", "portrait", "square"]
SearchSort = Literal["relevant", "popular", "new"]
CreditFormat = Literal["plain", "markdown", "html", "json", "end_card"]
ImageSize = Literal["768", "1k", "1.5k", "2k", "4k"]


class LicenceInfo(TypedDict):
    code: str
    label: str
    url: str
    credit_required: bool
    share_alike: bool


class AssetSummary(TypedDict, total=False):
    id: str
    type: MediaType
    title: str
    url: str
    licence: LicenceInfo
    credit_text: str
    ai_generated: bool
    width: int | None
    height: int | None
    duration_s: float | None
    bpm: float | None
    preview_url: str | None
    thumbnail_url: str | None
    creator_name: str | None
    source_id: str | None


class SearchResponse(TypedDict):
    items: list[AssetSummary]
    next_cursor: str | None
    total_estimate: int | None
    licence_filter: str
    query_ms: int


class AssetDetail(AssetSummary, total=False):
    slug: str
    description: str | None
    usage_notes: list[str]
    tags: list[str]
    moods: list[str]
    colours: list[str]
    source: dict[str, Any]
    creator: dict[str, Any]
    credits: dict[str, Any]
    renditions: list[dict[str, Any]]
    published_at: str | None


class DownloadResponse(TypedDict):
    asset_id: str
    rendition: str
    url: str
    expires_at: str
    filename: str
    bytes: int | None
    mime: str
    sha256: str | None
    credit: str
    licence: LicenceInfo


class CreditsResponse(TypedDict):
    format: CreditFormat
    count: int
    credit_block: str
    items: list[dict[str, Any]]


class GenerationJob(TypedDict, total=False):
    id: str
    kind: Literal["image", "music", "video", "voice"]
    status: Literal["queued", "running", "succeeded", "failed", "cancelled"]
    prompt: str
    price_usd: float
    settled_usd: float | None
    outputs: list[dict[str, Any]]
    error: str | None
    created_at: str
    updated_at: str


class AccountSummary(TypedDict):
    user_id: str
    tier: Literal["visitor", "free", "builder"]
    plan: str
    wallet_usd: float
    limits: dict[str, int]
    usage_today: dict[str, int]
    spending_caps: dict[str, float]
    prices: dict[str, Any]
