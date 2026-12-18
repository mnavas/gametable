"""Application settings, loaded from environment variables."""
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

    # Registration policy: "open" | "invite" | "closed"
    allow_registration: str = "open"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
