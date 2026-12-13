"""Import the Kaggle Parquet file with the backend DATABASE_URL in the environment."""
import argparse
import math
import os
from pathlib import Path
from uuid import UUID

import psycopg
import pyarrow.parquet as pq

MODEL = (
    "google/siglip2-base-patch16-224@75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2"
    ":siglip2-rgb-exif-l2-v1"
)
COLUMNS = ["image_id", "storage_path", "content_sha256", "download_sha256", "model", "embedding"]


def read_vectors(path: Path) -> dict:
    records = {}
    for batch in pq.ParquetFile(path).iter_batches(columns=COLUMNS):
        for row in batch.to_pylist():
            image_id = str(UUID(row["image_id"]))
            values = row["embedding"]
            if (
                image_id in records
                or row["model"] != MODEL
                or values is None
                or len(values) != 768
                or any(value is None or not math.isfinite(value) for value in values)
                or not math.isclose(math.hypot(*values), 1, abs_tol=0.0001)
            ):
                raise ValueError(f"Invalid or duplicate vector for image {image_id}")
            records[image_id] = row
    if not records:
        raise ValueError("Parquet has no embeddings")
    return records


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("parquet", type=Path)
    args = parser.parse_args()
    rows = read_vectors(args.parquet)
    eligibility_sql = Path(__file__).with_name("portfolio_embedding_manifest.sql").read_text(
        encoding="utf-8"
    )
    with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
        with connection.cursor() as cursor:
            manifest = cursor.execute(eligibility_sql).fetchone()[0]
            eligible = {str(row["image_id"]): row for row in manifest}
            inputs = []
            for image_id, row in rows.items():
                source = eligible.get(image_id)
                if (
                    source
                    and row["content_sha256"]
                    and source["content_sha256"] == row["content_sha256"] == row.get("download_sha256")
                    and source["storage_path"] == row["storage_path"]
                ):
                    inputs.append((
                        source["caption"], MODEL, str(row["embedding"]), source["content_sha256"],
                        image_id, source["storage_path"], source["content_sha256"],
                    ))
            cursor.executemany(
                """
                insert into public.image_embeddings
                    (description, model, embedding, source_sha256, image_id)
                select %s, %s, %s::extensions.vector, %s, i.id
                from public.portfolio_images i
                where i.id=%s and i.storage_path=%s and i.stored_sha256=%s and not i.is_hidden
                on conflict (image_id) do update set
                  description=excluded.description, model=excluded.model,
                  embedding=excluded.embedding, source_sha256=excluded.source_sha256
                """,
                inputs,
            )
            imported = max(cursor.rowcount, 0)
    print(f"Imported {imported} vector(s). Skipped {len(rows) - imported} ineligible or changed image(s).")


if __name__ == "__main__":
    main()
