import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // 보안 점검 A3: 모든 응답에 기본 보안 헤더를 붙인다.
  // 스크립트 제한(script-src)까지 넣으면 Next.js 동작과 충돌할 수 있어, CSP는 다른 사이트가
  // 이 앱을 액자(iframe)로 띄우지 못하게 하는 것과 위험한 태그를 막는 것만 넣는다.
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
          { key: "X-Frame-Options", value: "DENY" }, // 오래된 브라우저용 (액자 띄우기 막기)
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
