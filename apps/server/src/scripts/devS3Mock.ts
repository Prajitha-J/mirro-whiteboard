import S3rver from "s3rver";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", ".s3rver-data");

new S3rver({
  port: 9000,
  address: "localhost",
  silent: false,
  directory: dir,
  configureBuckets: [{ name: process.env.MINIO_BUCKET ?? "mirro-exports", configs: [] }],
}).run((err) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.log("s3rver mock listening on http://localhost:9000");
});
