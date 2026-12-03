// A custom PostCSS config replaces Next.js's defaults, so the first two entries reproduce them.
module.exports = {
  plugins: [
    "next/dist/compiled/postcss-flexbugs-fixes",
    [
      "next/dist/compiled/postcss-preset-env",
      {
        browsers: ["defaults"],
        autoprefixer: { flexbox: "no-2009" },
        stage: 3,
        features: { "custom-properties": false },
      },
    ],
    "./postcss-font-scale.cjs",
  ],
};
