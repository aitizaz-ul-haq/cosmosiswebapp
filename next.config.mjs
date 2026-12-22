/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack(config, { isServer }) {
    // The existing Next image codec locates WASM relative to its native file.
    // Keep that one implementation outside webpack rather than bundling paths
    // or using a dynamic createRequire that webpack rewrites to undefined.
    if (isServer) config.externals.push({ "next/dist/server/lib/squoosh/impl": "commonjs next/dist/server/lib/squoosh/impl" });
    return config;
  },
  experimental: {
    serverComponentsExternalPackages: ["pdfkit"],
    outputFileTracingIncludes: Object.fromEntries(["/api/client-onboarding", "/api/client-onboarding/pdf", "/api/onboarding-verification"].map((route) => [route, [
      "./public/fonts/onboarding-pdf/**/*", "./public/images/login_logo.png",
      "./node_modules/next/dist/server/lib/squoosh/**/*",
    ]])),
  },
};

export default nextConfig;
