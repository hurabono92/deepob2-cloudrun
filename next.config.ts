import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    // middleware.ts가 /api/upload 요청을 거치는데, 기본 바디 복사 제한은 10MB라
    // 카메라 원본 사진(약 10MB대)이 막혔다. 업로드 라우트의 20MB 제한보다 여유
    // 있게 뒀는다.
    proxyClientMaxBodySize: "25mb",
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
        pathname: "/**",
      },
    ],
  },
};

export default nextConfig;
