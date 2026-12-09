/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  // Browser tests build separately so a running development server keeps its cache.
  distDir: process.env.CHARACTER_CHAT_DIST_DIR || ".next",
};

export default nextConfig;
