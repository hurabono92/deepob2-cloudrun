import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand, NoSuchKey } from "@aws-sdk/client-s3";
import { r2, R2_BUCKET } from "@/lib/r2";

// public/uploads의 로컬 파일 서빙을 대신한다 — 업로드 라우트가 R2에 저장한 파일을
// 같은 `/uploads/<key>` 경로로 그대로 내려준다.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  const key = path.join("/");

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
