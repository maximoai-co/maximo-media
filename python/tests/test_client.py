"""Unit tests for sync and async Maximo Media Python SDK clients (no live calls)."""

from __future__ import annotations

import asyncio
import json
import unittest

import httpx

from maximo_media import AsyncMaximoMediaClient, MaximoMediaClient, MaximoMediaError


def _mock_handler(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path == "/v1/search":
        assert request.url.params.get("licence") == "no_credit"
        return httpx.Response(
            200,
            json={
                "items": [
                    {
                        "id": "nasaOrb001",
                        "type": "image",
                        "title": "Orbital Sunrise",
                        "url": "https://maximoai.co/media/photo/orbital-sunrise-nasaOrb001",
                        "licence": {
                            "code": "pd-us-gov",
                            "label": "Public Domain (US Gov)",
                            "url": "https://www.usa.gov/government-copyright",
                            "credit_required": False,
                            "share_alike": False,
                        },
                        "credit_text": '"Orbital Sunrise" by NASA (Public Domain)',
                        "ai_generated": False,
                    }
                ],
                "next_cursor": None,
                "total_estimate": 1,
                "licence_filter": "no_credit",
                "query_ms": 8,
            },
        )
    if path == "/v1/assets/nasaOrb001/download":
        return httpx.Response(
            200,
            json={
                "asset_id": "nasaOrb001",
                "rendition": "web_2400_avif",
                "url": "https://media-cdn.maximoai.co/pub/image/ab/abcd/web_2400_avif.avif?sig=1",
                "expires_at": "2026-12-02T15:00:00Z",
                "filename": "orbital-sunrise-nasaOrb001.avif",
                "bytes": 120400,
                "mime": "image/avif",
                "sha256": "a" * 64,
                "credit": '"Orbital Sunrise" by NASA (Public Domain)',
                "licence": {
                    "code": "pd-us-gov",
                    "label": "Public Domain (US Gov)",
                    "url": "https://www.usa.gov/government-copyright",
                    "credit_required": False,
                    "share_alike": False,
                },
            },
        )
    if path == "/v1/credits":
        body = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            200,
            json={
                "format": body["format"],
                "count": len(body["ids"]),
                "credit_block": '- "Orbital Sunrise" by NASA (Public Domain)',
                "items": [],
            },
        )
    if path == "/v1/generate/image":
        assert request.headers.get("idempotency-key")
        return httpx.Response(
            402,
            json={
                "error": {
                    "code": "insufficient_wallet_balance",
                    "message": "Top up your Maximo wallet to generate images.",
                    "upgrade_url": "https://maximoai.co/billing",
                }
            },
        )
    if path == "/v1/account":
        assert request.headers.get("authorization") == "Bearer test_key"
        return httpx.Response(
            200,
            json={
                "user_id": "42",
                "tier": "builder",
                "plan": "pro",
                "wallet_usd": 12.5,
                "limits": {"requests_per_day": 50000, "downloads_per_day": 5000},
                "usage_today": {"calls": 3, "downloads": 1},
                "spending_caps": {"max_cost_per_call_usd": 1.0, "max_cost_per_day_usd": 10.0},
                "prices": {"image": {"1k": 0.05}},
            },
        )
    return httpx.Response(404, json={"error": {"code": "not_found", "message": "Not found"}})


class TestMaximoMediaPythonSdk(unittest.TestCase):
    def test_sync_client(self) -> None:
        transport = httpx.MockTransport(_mock_handler)
        with MaximoMediaClient(api_key="test_key", transport=transport) as client:
            res = client.search(q="orbital sunrise", type="image")
            self.assertEqual(res["items"][0]["id"], "nasaOrb001")

            dl = client.download_asset("nasaOrb001", rendition="web_2400_avif")
            self.assertEqual(dl["mime"], "image/avif")

            creds = client.get_credits(["nasaOrb001"], fmt="markdown")
            self.assertIn("Orbital Sunrise", creds["credit_block"])

            acc = client.get_account()
            self.assertEqual(acc["tier"], "builder")

            with self.assertRaises(MaximoMediaError) as ctx:
                client.generate_image(prompt="Emerald rocket", max_cost_usd=0.10)
            self.assertEqual(ctx.exception.status, 402)
            self.assertEqual(ctx.exception.upgrade_url, "https://maximoai.co/billing")

    def test_async_client(self) -> None:
        async def _run() -> None:
            transport = httpx.MockTransport(_mock_handler)
            async with AsyncMaximoMediaClient(api_key="test_key", transport=transport) as client:
                res = await client.search(q="orbital sunrise", type="image")
                self.assertEqual(len(res["items"]), 1)
                acc = await client.get_account()
                self.assertEqual(acc["wallet_usd"], 12.5)

        asyncio.run(_run())


if __name__ == "__main__":
    unittest.main()
