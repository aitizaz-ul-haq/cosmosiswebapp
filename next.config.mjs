/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ["pdfkit"],
    outputFileTracingIncludes: { "/api/client-onboarding": ["./public/fonts/onboarding-pdf/**/*"], "/api/client-onboarding/pdf": ["./public/fonts/onboarding-pdf/**/*"], "/api/onboarding-verification": ["./public/fonts/onboarding-pdf/**/*"] },
  },
};

export default nextConfig;
