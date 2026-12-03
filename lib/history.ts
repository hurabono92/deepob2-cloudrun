import { prisma } from "@/lib/db";

export async function getHistoryEntries() {
  if (!(process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL)) {
    return [];
  }

  return prisma.historyEntry.findMany({
    orderBy: [
      { year: "asc" },
      { order: "asc" },
      { id: "asc" },
    ],
  });
}

export async function getHistoryEntryById(id: number) {
  if (!(process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL)) {
    return null;
  }

  return prisma.historyEntry.findUnique({
    where: { id },
  });
}

export async function createHistoryEntry(data: {
  year: string;
  content: string;
  imageUrl?: string | null;
  order?: number;
}) {
  return prisma.historyEntry.create({
    data: {
      year: data.year,
      content: data.content,
      imageUrl: data.imageUrl ?? null,
      order: data.order ?? 0,
    },
  });
}

export async function updateHistoryEntry(
  id: number,
  data: {
    year?: string;
    content?: string;
    imageUrl?: string | null;
    order?: number;
  },
) {
  return prisma.historyEntry.update({
    where: { id },
    data: {
      ...(typeof data.year === "string" ? { year: data.year } : {}),
      ...(typeof data.content === "string" ? { content: data.content } : {}),
      ...(data.imageUrl !== undefined ? { imageUrl: data.imageUrl } : {}),
      ...(typeof data.order === "number" ? { order: data.order } : {}),
    },
  });
}

export async function deleteHistoryEntry(id: number) {
  return prisma.historyEntry.delete({
    where: { id },
  });
}

export function parseHistoryLines(content: string) {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}