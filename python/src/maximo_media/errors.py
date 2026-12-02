"""Error types for the Maximo Media Python SDK."""

from __future__ import annotations


class MaximoMediaError(Exception):
    """Structured error returned by the Maximo Media REST API."""

    def __init__(
        self,
        message: str,
        *,
        status: int,
        code: str,
        retry_after: int | None = None,
        upgrade_url: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.retry_after = retry_after
        self.upgrade_url = upgrade_url

    def __repr__(self) -> str:
        return (
            f"MaximoMediaError(status={self.status!r}, code={self.code!r}, "
            f"message={str(self)!r}, retry_after={self.retry_after!r}, "
            f"upgrade_url={self.upgrade_url!r})"
        )
