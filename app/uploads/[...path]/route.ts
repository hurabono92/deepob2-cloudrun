import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand, NoSuchKey } from "@aws-sdk/client-s3";
import { r2, R2_BUCKET } from "@/lib/r2";
import fs from "fs/promises";
import nodePath from "path";

// public/uploads의 로컬 파일 서빙을 대신한다 — 업로드 라우트가 R2에 저장한 파일을
// 같은 `/uploads/<key>` 경로로 그대로 내려준다.
//
// 예외: seed-*.jpg는 R2 객체가 아니라 저장소에 커밋된 정적 플레이스홀더라서,
// 이 동적 라우트가 public/의 같은 이름 파일보다 먼저 매칭돼버리는 경우
// (self-hosted Next.js standalone 서버에서 확인됨, Vercel과 다름) 여기서
// 직접 로컬 파일을 읽어 내려준다.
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
    } catch (e) {
      console.error("seed static read failed", nodePath.join(process.cwd(), "public", "uploads", key), e);
    }
  }

  let object;
  try {
    object = await r2.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }));
  } catch (err) {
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
