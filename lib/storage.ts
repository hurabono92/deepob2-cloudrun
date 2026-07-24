import { Storage } from "@google-cloud/storage";

// Cloud Run에서는 서비스 계정이 자동으로 인증되므로 별도 키 파일이 필요 없다.
const storage = new Storage();
const bucketName = process.env.GCS_BUCKET_NAME;

function getBucket() {
  if (!bucketName) throw new Error("GCS_BUCKET_NAME is not set");
  return storage.bucket(bucketName);
}

export async function uploadBuffer(
  filename: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const bucket = getBucket();
  const blob = bucket.file(`uploads/${filename}`);
  await blob.save(buffer, { contentType });
  return `https://storage.googleapis.com/${bucketName}/uploads/${filename}`;
}
