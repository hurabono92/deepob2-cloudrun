import { PrismaClient } from "@/app/generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { createClient } from "@libsql/client";

const globalForPrisma = globalThis as unknown as {
  prisma: any;
};

// 빌드 타임인지 확인 (DATABASE_URL이 없고 프로덕션 모드가 아님)
const isBuildTime = !process.env.DATABASE_URL && process.env.NODE_ENV !== "production";

// 빌드 타임용 가짜 Prisma 클라이언트
const mockPrisma = new Proxy(
  {},
  {
    get: (target, prop) => {
      // 모델 이름(post, user 등)에 접근할 때 재귀적으로 Proxy 반환
      return new Proxy(
        {},
        {
          get: (model, method) => {
            // findMany, count 등의 메소드 호출 시 가짜 결과 반환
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
        url: process.env.DATABASE_URL!,
        authToken: process.env.DATABASE_AUTH_TOKEN!,
      }),
    }
  : { accelerateUrl: "dummy" };

export const prisma = (globalForPrisma.prisma ?? (isBuildTime ? mockPrisma : new PrismaClient(prismaConfig as any))) as PrismaClient;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
