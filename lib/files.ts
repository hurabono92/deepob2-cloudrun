const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp"];
const DOCUMENT_EXTENSIONS = [
  "pdf",
  "hwp",
  "hwpx",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "zip",
];

export const ATTACHMENT_EXTENSIONS = [...IMAGE_EXTENSIONS, ...DOCUMENT_EXTENSIONS];

export function isImageFile(url: string): boolean {
  const ext = url.split(".").pop()?.toLowerCase();
  return !!ext && IMAGE_EXTENSIONS.includes(ext);
}

export function isAllowedAttachment(filename: string): boolean {
  const ext = filename.split(".").pop()?.toLowerCase();
  return !!ext && ATTACHMENT_EXTENSIONS.includes(ext);
}

// 업로드 시 저장되는 공개 URL은 항상 `/uploads/<key>` 형태 — R2에는 접두어 없이
// <key>로만 저장하므로, 서빙/다운로드 라우트에서 URL을 다시 R2 key로 바꿀 때 사용.
export function uploadUrlToR2Key(url: string): string {
  return url.replace(/^\/?uploads\//, "");
}
