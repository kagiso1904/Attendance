import { build } from "vite";
await build({
  configFile: false,
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    outDir: "public/vendor",
    emptyOutDir: false,
    copyPublicDir: false,
    lib: {
      entry: "ui/workspace.tsx",
      name: "Five",
      formats: ["iife"],
      fileName: () => "workspace.js",
    },
  },
});
