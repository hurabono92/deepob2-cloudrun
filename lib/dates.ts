// 원본 사이트의 날짜 표기 형식(예: "26.01.02")과 맞춘 포맷 유틸
// unstable_cache를 거친 값은 Date가 아니라 직렬화된 문자열로 오므로 Date | string 둘 다 받는다.
export function formatShortDate(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yy}.${mm}.${dd}`;
}

// "26.01.02" 형식의 2자리 연도를 20xx년으로 해석해 Date로 변환
export function parseShortDate(value: string): Date {
  const [yy, mm, dd] = value.split(".").map(Number);
  return new Date(2000 + yy, mm - 1, dd);
}
