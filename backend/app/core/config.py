from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "vigil"
    postgres_user: str = "vigil"
    postgres_password: str = "vigil_dev_password"
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_password: str = ""
    google_api_key: str = ""
    aisstream_api_key: str = ""
    gnews_api_key: str = ""
    finnhub_api_key: str = ""
    backend_host: str = "0.0.0.0"
    backend_port: int = 8000
    frontend_url: str = "http://localhost:5173"
    log_level: str = "INFO"
    enable_finance_agent: bool = True
    enable_social_agent: bool = True

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )

    @property
    def redis_url(self) -> str:
        if self.redis_password:
            return f"redis://:{self.redis_password}@{self.redis_host}:{self.redis_port}"
        return f"redis://{self.redis_host}:{self.redis_port}"

    class Config:
        env_file = ".env"


settings = Settings()
