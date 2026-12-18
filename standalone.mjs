import { build } from "vite";
import { writeFileSync } from "node:fs";
const { output } = await build({
  logLevel: "error",
  build: {
    rollupOptions: { input: "offline.html" },
    write: false,
    assetsInlineLimit: Infinity,
  },
});
const js = output.find((f) => f.type === "chunk").code;
const css = output.find((f) => f.fileName.endsWith(".css")).source;
writeFileSync(
  "orbita.html",
  '<!doctype html><html lang="ru"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>ОРБИТА</title><style>' +
    css +
    '</style><div id="root"></div><script type="module">' +
    js.replaceAll("</script", "<\\/script") +
    "</script></html>",
);
