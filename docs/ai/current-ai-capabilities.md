# Project AI and catalog search

The photo catalog searches caption and tag text in `GET /v1/photos`. When a SigLIP 2 text encoder is configured, the API also searches compatible portfolio vectors and combines the rankings. The catalog uses the same SQL function with the Postgres and Supabase HTTP adapters. Caption and tag search remains available if the encoder is unavailable.

The TypeScript API and worker contain the project assistant, proposed actions, concept generation, editing and culling suggestions. Culling helps a person select proofs for a project. These operations require model credentials and project permissions. Jobs record reservations and execution status. The user confirms proposed changes before they are applied.

The Fastify server processes similar photo groups after preview uploads. It uses pixel color and perceptual difference hashes on private previews, grouped by booking and proof round. The gallery exposes the completed groups through the existing booking workspace, where customers can compare and select the individual images.

## Enable portfolio vector search

1. Apply the ordered migrations, including [photo search and gallery grouping](../../supabase/migrations/20261203000600_photo_search_and_gallery_groups.sql).
2. Install `pyarrow` and `psycopg[binary]` for the import command. Run `python notebooks/import_portfolio_embeddings.py portfolio_embeddings.parquet` with the target `DATABASE_URL` provided in the environment. The importer requires at least two distinct active tags outside the genre category and skips rejected images and images whose source has changed.
3. From `apps/ai-service`, install `requirements.txt` and run `python -m uvicorn app.main:app --host 127.0.0.1 --port 8001`. The service loads the same checkpoint revision as the notebook and encodes queries on CPU. Set `PHOTO_ENCODER_URL=http://127.0.0.1:8001` in the Fastify environment.

The normal API startup processes gallery grouping when Postgres and Supabase Storage credentials are configured. The existing [TypeScript worker](../../apps/api/src/worker.ts) runs the other queued AI operations.
