"""Publish one unique R2 release from a verified manifest, without listing the bucket."""
import hashlib
import json
import mimetypes
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys


def publish(client, bucket, prefix, root, manifest):
    objects = manifest["objects"]
    if not objects or not any(obj["key"] == "index.json" for obj in objects):
        raise ValueError("Missing catalogue")

    def transfer(obj):
        path = (root / obj["key"]).resolve()
        path.relative_to(root.resolve())
        data = path.read_bytes()
        if len(data) != obj["size"] or hashlib.sha256(data).hexdigest() != obj["sha256"]:
            raise ValueError(f"Build mismatch: {obj['key']}")
        target = dict(Bucket=bucket, Key=f"{prefix}/data/{obj['key']}")
        client.put_object(**target, Body=data, ContentType=mimetypes.guess_type(path)[0] or "application/octet-stream")
        stream = client.get_object(**target)["Body"]
        try:
            if stream.read() != data:
                raise ValueError(f"R2 mismatch: {obj['key']}")
        finally:
            stream.close()

    # Check access on one object before scheduling the whole release.
    transfer(objects[0])
    with ThreadPoolExecutor(max_workers=12) as pool:
        for count, _ in enumerate(pool.map(transfer, objects[1:]), 2):
            if count % 1000 == 0:
                print(f"Verified {count}/{len(objects)}", flush=True)
    print(f"Verified {len(objects)} R2 objects")


if __name__ == "__main__":
    import boto3
    from botocore.config import Config

    account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
    client = boto3.client("s3", endpoint_url=f"https://{account}.r2.cloudflarestorage.com",
                          region_name="auto", config=Config(max_pool_connections=12,
                          retries={"mode": "standard", "max_attempts": 5}, s3={"addressing_style": "path"}))
    publish(client, os.environ["BUCKET"], os.environ["RELEASE_PREFIX"],
            Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text()))
