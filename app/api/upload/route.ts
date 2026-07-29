import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import path from "path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { r2, R2_BUCKET } from "@/lib/r2";
import { isAllowedAttachment } from "@/lib/files";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 20 * 1024 * 1024; // 20MB — 카메라/스캔 원본 사진도 올릴 수 있도록 여유 있게 설정

// 서버에 영구 로컬 디스크를 두지 않고 R2(S3 호환 API)에 저장한다.
// 공개 URL은 항상 `/uploads/<key>` 형태로 유지하고, app/uploads/[...path]/route.ts가
// 그 경로로 들어온 요청을 R2에서 읽어 그대로 서빙한다.
export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const file = formData.get("file");
  const kind = formData.get("kind"); // "attachment"면 문서 파일도 허용, 그 외(기본값)는 이미지 전용

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "파일이 없습니다." }, { status: 400 });
  }

  const allowed =
    kind === "attachment" ? isAllowedAttachment(file.name) : IMAGE_TYPES.includes(file.type);
  if (!allowed) {
    return NextResponse.json(
      {
        error:
          kind === "attachment"
            ? "지원하지 않는 파일 형식입니다."
            : "jpg, png, webp 형식만 업로드할 수 있습니다.",
      },
      { status: 400 }
    );
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json(
      { error: "파일 크기는 20MB 이하여야 합니다." },
      { status: 400 }
    );
  }

  const ext = path.extname(file.name) || "";
  const filename = `${randomUUID()}${ext}`;

  const buffer = await file.arrayBuffer();
  await r2.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: filename,
      Body: new Uint8Array(buffer),
      ContentType: file.type || "application/octet-stream",
    })
  );

  return NextResponse.json(
    { url: `/uploads/${filename}`, originalName: file.name },
    { status: 201 }
  );
}
