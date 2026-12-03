import { PrismaClient } from "@/app/generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { createClient } from "@libsql/client";

const globalForPrisma = globalThis as unknown as {
  prisma: any;
};

// 鍮뚮뱶 ??꾩씤吏 ?뺤씤 (DATABASE_URL???녾굅???붾???寃쎌슦)
const isBuildTime = !(process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL) || (process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL) === "dummy";

// 鍮뚮뱶 ??꾩슜 媛吏?Prisma ?대씪?댁뼵??
const mockPrisma = new Proxy(
  {},
  {
    get: (target, prop) => {
      // 紐⑤뜽 ?대쫫(post, user ?????묎렐?????ш??곸쑝濡?Proxy 諛섑솚
      return new Proxy(
        {},
        {
          get: (model, method) => {
            // findMany, count ?깆쓽 硫붿냼???몄텧 ??媛吏?寃곌낵 諛섑솚
            return (...args: any[]) => {
              if (method === "count") return 0;
              return [];
            };
          },
        }
      );
    },
  }
);

const prismaConfig = !isBuildTime
  ? {
      adapter: new PrismaLibSql({
        url: (process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL)!,
        authToken: (process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN)!,
      }),
    }
  : { accelerateUrl: "dummy" };

export const prisma = (globalForPrisma.prisma ?? (isBuildTime ? mockPrisma : new PrismaClient(prismaConfig as any))) as PrismaClient;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
