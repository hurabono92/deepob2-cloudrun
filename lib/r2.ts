import { S3Client } from "@aws-sdk/client-s3";

const sanitize = (val: string | undefined) => val?.trim().replace(/[^\x20-\x7E]/g, '');

export const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${sanitize(process.env.R2_ACCOUNT_ID)}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: sanitize(process.env.R2_ACCESS_KEY_ID)!,
    secretAccessKey: sanitize(process.env.R2_SECRET_ACCESS_KEY)!,
  },
});

export const R2_BUCKET = sanitize(process.env.R2_BUCKET_NAME)!;
