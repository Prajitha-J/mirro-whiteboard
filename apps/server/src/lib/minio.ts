import { Client } from "minio";
import { env } from "../env.js";

export const minioClient = new Client({
  endPoint: env.minioEndpoint,
  port: env.minioPort,
  useSSL: env.minioUseSSL,
  accessKey: env.minioAccessKey,
  secretKey: env.minioSecretKey,
});

let bucketReady: Promise<void> | null = null;
const EXPORT_TTL_MS = 3 * 60 * 60 * 1000;

/**
 * S3/MinIO bucket lifecycle rules only support whole-day expiration
 * granularity, which can't express "3 hours". So instead of a lifecycle
 * rule, a periodic in-process sweep (started once, below) lists every
 * object in the bucket and deletes anything older than 3 hours — giving
 * exports an exact 3-hour lifetime rather than rounding up to a day.
 */
export function ensureExportBucket(): Promise<void> {
  if (!bucketReady) {
    bucketReady = (async () => {
      const exists = await minioClient.bucketExists(env.minioBucket).catch(() => false);
      if (!exists) {
        await minioClient.makeBucket(env.minioBucket);
      }
    })();
  }
  return bucketReady;
}

async function sweepExpiredExports(): Promise<void> {
  await ensureExportBucket();
  const cutoff = Date.now() - EXPORT_TTL_MS;
  const stream = minioClient.listObjectsV2(env.minioBucket, "", true);
  const expired: string[] = [];

  for await (const obj of stream) {
    if (obj.name && obj.lastModified && obj.lastModified.getTime() < cutoff) {
      expired.push(obj.name);
    }
  }
  if (expired.length > 0) {
    await minioClient.removeObjects(env.minioBucket, expired);
    console.log(`[exports] swept ${expired.length} expired export(s)`);
  }
}

export function startExportCleanupSweep(intervalMs = 30 * 60 * 1000): void {
  setInterval(() => {
    sweepExpiredExports().catch((err) => console.error("[exports] cleanup sweep failed:", err));
  }, intervalMs);
}

export async function uploadExport(key: string, data: Buffer, contentType: string): Promise<string> {
  await ensureExportBucket();
  await minioClient.putObject(env.minioBucket, key, data, data.byteLength, { "Content-Type": contentType });
  return minioClient.presignedGetObject(env.minioBucket, key, 60 * 60 * 3);
}
