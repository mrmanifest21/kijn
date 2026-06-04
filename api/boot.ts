import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "./router";
import { createContext } from "./context";
import { createOAuthCallbackHandler } from "./kimi/auth";
import { Paths } from "@contracts/constants";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const publicDir = path.resolve(__dirname, "../dist/public");

const app = new Hono();

app.use(bodyLimit({ maxSize: 50 * 1024 * 1024 }));



// OAuth callback
app.get(Paths.oauthCallback, createOAuthCallbackHandler());

// Health check
app.get("/health", (c) => {
  return c.json({
    ok: true,
    ts: Date.now(),
    env: process.env.NODE_ENV || "development",
    publicDirExists: fs.existsSync(publicDir),
    publicDir: publicDir,
  });
});

// API routes - tRPC handler
app.use("/api/trpc/*", async (c) => {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: c.req.raw,
    router: appRouter,
    createContext,
  });
});

// API 404
app.all("/api/*", (c) => c.json({ error: "API Not Found", path: c.req.path }, 404));

// Static files
if (fs.existsSync(publicDir)) {
  const relativePublic = path.relative(process.cwd(), publicDir) || "dist/public";
  app.use("/assets/*", serveStatic({ root: relativePublic }));
  app.use("/*.ico", serveStatic({ root: relativePublic }));
  app.use("/*.png", serveStatic({ root: relativePublic }));
  app.use("/*.svg", serveStatic({ root: relativePublic }));

  // SPA fallback - serve index.html for all non-API routes
  app.get("*", (c) => {
    const indexPath = path.join(publicDir, "index.html");
    if (fs.existsSync(indexPath)) {
      const content = fs.readFileSync(indexPath, "utf-8");
      return c.html(content);
    }
    return c.json({ error: "index.html not found", publicDir, cwd: process.cwd() }, 500);
  });
} else {
  app.get("*", (c) => c.json({ error: "Frontend not built", publicDir, cwd: process.cwd() }, 500));
}

// Start server
const port = parseInt(process.env.PORT || "3000");
serve({ fetch: app.fetch, port }, () => {
  console.log(`OmegaElz CRM running on port ${port}`);
  console.log(`Public dir: ${publicDir}, exists: ${fs.existsSync(publicDir)}`);
});

export default app;
