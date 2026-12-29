"""Application settings, loaded from environment variables."""
import os
import secrets
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://gametable:gametable@localhost:5433/gametable"
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7  # 7 days

    media_dir: str = "media"
    cors_origins: str = "http://localhost:3000"
    # Also accept pages opened from a private/home-network address (192.168.x, 10.x,
    # 172.16-31.x, *.local) on any port, so phones on the same Wi-Fi can join.
    cors_allow_lan: bool = True
    # This computer's address on the home network, for share links. Docker can't see
    # it, so set it in .env (e.g. HOST_LAN_IP=192.168.1.20). Comma-separated is fine.
    host_lan_ip: str = ""

    # Who can create a DM account until the house page says otherwise:
    # "open" | "invite" (with the house code) | "closed"
    allow_registration: str = "invite"

    # Adventures anybody here can start with one click (the ones that come with GameTable).
    library_dir: str = "/content/adventures"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


def _own_secret(s: Settings) -> str:
    """With the example secret, which anybody can read on GitHub, a stranger could sign in
    as any DM. So this server makes its own and keeps it beside the media."""
    path = os.path.join(s.media_dir, ".secret")
    try:
        with open(path) as fh:
            if len(kept := fh.read().strip()) >= 32:
                return kept
    except OSError:
        pass
    new = secrets.token_hex(32)
    try:
        os.makedirs(s.media_dir, exist_ok=True)
        with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as fh:
            fh.write(new)
    except OSError:
        pass  # it still works; people sign in again after a restart
    return new


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if not s.jwt_secret or s.jwt_secret.startswith("change-me"):
        s.jwt_secret = _own_secret(s)
    return s


settings = get_settings()
