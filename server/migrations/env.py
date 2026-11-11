from alembic import context
from sqlalchemy import create_engine

from bytan.config import settings
from bytan.db import Base

# The URL always comes from BYTAN_DB_URL (default: the local bytan-v2-db container).
url = context.config.get_main_option("sqlalchemy.url") or settings().db_url
if "55432" in url or "5433" in url:
    raise SystemExit(f"Refusing to migrate {url}: that port is not this branch's database")

connectable = create_engine(url)
with connectable.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()
