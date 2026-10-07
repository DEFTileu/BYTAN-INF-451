# Railway API deployment

The production API at `api-bytan.javazhan.tech` runs in Railway's `bytan` project,
`production` environment, `api` service. The frontend's `/api` requests proxy to that API.
The older GitHub SSH workflow targets the separate EC2 deployment.

`railway.toml` builds `Dockerfile.api` and runs `alembic upgrade head` before starting
each deployment. The image's working directory is `/srv/bytan/backend`, which contains
the Alembic configuration and migrations. Railway supplies the service's `DATABASE_URL`;
never put the connection string in this file or command output.

A failed migration must fail deployment before the new API is promoted. `/health` is
only a liveness check: a healthy process does not establish that its database schema
is current. After a schema change, also verify the migration version and the affected
authenticated endpoint.

On 2026-10-07, the canvas deployment started without its pre-deploy migration. The
database remained at `e5b7d9f1a3c6`, and `/api/v1/assistant/drafts` failed with
`relation "assistant_drafts" does not exist`. Applying the reviewed additive migration
`f6c8e0a2b4d7` created the table and its account index. Future deployments must retain
the pre-deploy command; GitHub merging and Railway liveness alone do not apply migrations.
