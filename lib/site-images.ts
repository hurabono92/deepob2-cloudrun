import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db";

export const ORG_CHART_BANNER_KEY = "org-chart-banner";

export async function getSiteImage(key: string) {
  if (!(process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL)) {
    return null;
  }
  return prisma.siteImage.findUnique({ where: { key } });
}

// 홈페이지 전용 캐시본 (관리자 페이지는 원본 getSiteImage를 그대로 사용)
export const getSiteImageCached = unstable_cache(
  (key: string) => getSiteImage(key),
  ["site-image"],
  { revalidate: 60 }
);

export async function setSiteImage(key: string, imageUrl: string) {
  return prisma.siteImage.upsert({
    where: { key },
    update: { imageUrl },
    create: { key, imageUrl },
  });
}
