import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import path from "path";
import { isAllowedAttachment } from "@/lib/files";
import { uploadBuffer } from "@/lib/storage";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 20 * 1024 * 1024; // 20MB — 카메라/스캔 원본 사진도 올릴 수 있도록 여유 있게 설정

// Cloud Run 컨테이너는 재시작/스케일링 시 로컬 디스크가 휘발되므로
// Google Cloud Storage 버킷에 저장하고 공개 URL을 반환한다.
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
  const buffer = Buffer.from(await file.arrayBuffer());
  const url = await uploadBuffer(filename, buffer, file.type || "application/octet-stream");

  return NextResponse.json(
    { url, originalName: file.name },
    { status: 201 }
  );
}
