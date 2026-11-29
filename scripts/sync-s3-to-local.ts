import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import dotenv from "dotenv";
import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
} from "@aws-sdk/client-s3";

if (fs.existsSync(".env.local")) {
  dotenv.config({ path: ".env.local" });
}
dotenv.config();

interface SyncOptions {
  outDir: string;
  dryRun: boolean;
}

function parseArgs(argv: string[]): SyncOptions {
  let outDir = path.join(process.cwd(), "uploads", "posts");
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--out-dir" && argv[i + 1]) {
      outDir = path.resolve(argv[++i]);
    }
  }

  return { outDir, dryRun };
}

function resolveS3Config() {
  const endpoint =
    process.env.S3_ENDPOINT?.trim() ||
    process.env.AWS_ENDPOINT_URL_S3?.trim();
  const region =
    process.env.S3_REGION?.trim() ||
    process.env.AWS_REGION?.trim() ||
    "auto";
  const accessKeyId =
    process.env.S3_ACCESS_KEY_ID?.trim() ||
    process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey =
    process.env.S3_SECRET_ACCESS_KEY?.trim() ||
    process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const bucket =
    process.env.S3_BUCKET_NAME?.trim() ||
    (process.env.STORAGE_PROVIDER === "neon" ||
    (endpoint && endpoint.includes(".neon.tech"))
      ? "backstage-media"
      : "");

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Missing S3 credentials. Set S3_BUCKET_NAME, S3_ENDPOINT (or AWS_ENDPOINT_URL_S3), S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY."
    );
  }

  return { bucket, endpoint, region, accessKeyId, secretAccessKey };
}

function resolveSafeDestination(baseDir: string, rawKey: string): string {
  const cleanKey = rawKey.replace(/^[/\\]+/, "").replace(/\\/g, "/");
  if (!cleanKey || cleanKey.includes("..") || /^[a-zA-Z]:/.test(cleanKey)) {
    throw new Error(`Unsafe object key rejected: "${rawKey}"`);
  }

  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, cleanKey);
  if (!target.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Object key escapes output directory: "${rawKey}"`);
  }

  return target;
}

async function downloadToFile(
  client: S3Client,
  bucket: string,
  key: string,
  destPath: string
): Promise<void> {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const response = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key })
  );

  if (!response.Body) {
    throw new Error(`Empty response body for object "${key}"`);
  }

  const tmpPath = `${destPath}.part`;
  try {
    const bodyStream = response.Body as Readable;
    await pipeline(bodyStream, fs.createWriteStream(tmpPath));
    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
    throw err;
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cfg = resolveS3Config();

  const client = new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint || undefined,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
    forcePathStyle: true,
  });

  console.log(
    `[S3->Local Sync] Bucket="${cfg.bucket}" -> "${opts.outDir}"${opts.dryRun ? " (DRY RUN)" : ""}`
  );

  let continuationToken: string | undefined;
  let totalObjects = 0;
  let downloadedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let downloadedBytes = 0;

  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: cfg.bucket,
        ContinuationToken: continuationToken,
      })
    );

    for (const item of page.Contents || []) {
      const key = item.Key;
      if (!key || key.endsWith("/")) continue;

      totalObjects++;
      let destPath: string;
      try {
        destPath = resolveSafeDestination(opts.outDir, key);
      } catch (err) {
        failedCount++;
        console.error(`[Skip Unsafe Key] ${key}:`, err);
        continue;
      }

      const expectedSize = typeof item.Size === "number" ? item.Size : -1;
      if (fs.existsSync(destPath)) {
        const existingSize = fs.statSync(destPath).size;
        if (expectedSize >= 0 && existingSize === expectedSize) {
          skippedCount++;
          continue;
        }
      }

      if (opts.dryRun) {
        console.log(`[Dry Run] Would download ${key} (${expectedSize} bytes)`);
        downloadedCount++;
        if (expectedSize > 0) downloadedBytes += expectedSize;
        continue;
      }

      try {
        await downloadToFile(client, cfg.bucket, key, destPath);
        const actualSize = fs.statSync(destPath).size;
        downloadedCount++;
        downloadedBytes += actualSize;
        console.log(`[Downloaded] ${key} (${actualSize} bytes)`);
      } catch (err) {
        failedCount++;
        console.error(`[Failed] ${key}:`, err);
      }
    }

    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  const mb = (downloadedBytes / (1024 * 1024)).toFixed(2);
  console.log("-------------------------------------------------------------");
  console.log(
    `[Summary] Total=${totalObjects}, Downloaded=${downloadedCount} (${mb} MB), Skipped=${skippedCount}, Failed=${failedCount}`
  );

  if (failedCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[S3->Local Sync Error]", err);
  process.exit(1);
});
