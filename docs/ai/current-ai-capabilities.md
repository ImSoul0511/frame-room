# Project AI and catalog search

The photo catalog searches captions, tags and their aliases, album titles and descriptions, provider names, and genres in `GET /v1/photos`. When a SigLIP 2 text encoder is configured, the API also searches compatible portfolio vectors and combines the rankings. The catalog uses the same SQL function with the Postgres and Supabase HTTP adapters. Text search remains available if the encoder is unavailable.

The TypeScript API and worker contain the project assistant, proposed actions, concept generation, editing and culling suggestions. Culling helps a person select proofs for a project. These operations require model credentials and project permissions. Jobs record reservations and execution status. The user confirms proposed changes before they are applied.

The Fastify server processes similar photo groups after preview uploads. It uses pixel color and perceptual difference hashes on private previews, grouped by booking and proof round. The gallery exposes the completed groups through the existing booking workspace, where customers can compare and select the individual images.

## Enable portfolio vector search

1. Apply the ordered migrations, through [portfolio search and fingerprints](../../supabase/migrations/20261213000100_portfolio_search_and_fingerprints.sql).
2. Install `pyarrow` and `psycopg[binary]` for the import command. Run `python notebooks/import_portfolio_embeddings.py portfolio_embeddings.parquet` with the target `DATABASE_URL` provided in the environment. Generate the manifest with `notebooks/portfolio_embedding_manifest.sql` and run `notebooks/portfolio_image_embeddings.ipynb` to produce the Parquet file. Visible uploads are eligible even without tags. The importer matches the image ID, storage path and content hash before accepting a vector. For existing photos missing fingerprints, `pnpm media:fingerprints` shows the pending count and `pnpm media:fingerprints --apply` indexes them.
3. From `apps/ai-service`, install `requirements.txt` and run `python -m uvicorn app.main:app --host 127.0.0.1 --port 8001`. The service loads the same checkpoint revision as the notebook and encodes queries on CPU. Set `PHOTO_ENCODER_URL=http://127.0.0.1:8001` in the Fastify environment.

The normal API startup processes gallery grouping when Postgres and Supabase Storage credentials are configured. The existing [TypeScript worker](../../apps/api/src/worker.ts) runs the other queued AI operations.
