import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand, NoSuchKey } from "@aws-sdk/client-s3";
import { r2, R2_BUCKET } from "@/lib/r2";
import fs from "fs/promises";
import nodePath from "path";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;
  const key = segments.join("/");

  if (/^seed-[\w.-]+$/.test(key)) {
    try {
      const filePath = nodePath.join(process.cwd(), "public", "uploads", key);
      const buffer = await fs.readFile(filePath);
      const ext = nodePath.extname(key).toLowerCase();
      const contentType =
        ext === ".png" ? "image/png" : ext === ".jpeg" || ext === ".jpg" ? "image/jpeg" : "application/octet-stream";
      return new NextResponse(new Uint8Array(buffer), {
        headers: { "content-type": contentType, "cache-control": "public, max-age=31536000, immutable" },
      });
    } catch {
      // 로컬 시드 파일이 없으면 R2에서 찾는다
    }
  }

  let object;
  try {
    object = await r2.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }));
  } catch (err) {
    console.error("R2 Error Details:", {
      message: err instanceof Error ? err.message : "Unknown error",
      bucket: R2_BUCKET,
      key: key,
    });
    if (err instanceof NoSuchKey) {
      return NextResponse.json({ error: "not found" }, { status: 404 });
    }
    throw err;
  }

  const headers = new Headers();
  if (object.ContentType) headers.set("content-type", object.ContentType);
  if (object.ETag) headers.set("etag", object.ETag);
  headers.set("cache-control", "public, max-age=31536000, immutable");

  return new NextResponse(object.Body as unknown as ReadableStream, { headers });
}
