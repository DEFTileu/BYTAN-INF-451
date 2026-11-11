from alembic import context
from sqlalchemy import create_engine

from bytan.config import assert_local_db, settings
from bytan.db import Base

# The URL always comes from BYTAN_DB_URL (default: the local bytan-v2-db container).
url = context.config.get_main_option("sqlalchemy.url") or settings().db_url
assert_local_db(url, test=settings().env == "test")

connectable = create_engine(url)
with connectable.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()
