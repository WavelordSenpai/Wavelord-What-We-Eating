const express = require("express");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

app.use(express.json({ limit: "15mb" }));

// Route Netlify-style serverless function endpoints to local handlers
const functionHandlers = {
  "vote": require("./netlify/functions/vote.js").handler,
  "groq-chat": require("./netlify/functions/groq-chat.js").handler,
  "scan-menu": require("./netlify/functions/scan-menu.js").handler,
  "transcribe": require("./netlify/functions/transcribe.js").handler,
};

app.all("/.netlify/functions/:fn", async (req, res) => {
  const fnName = req.params.fn;
  const handler = functionHandlers[fnName];
  if (!handler) {
    return res.status(404).json({ error: `Function '${fnName}' not found` });
  }
  try {
    const event = {
      httpMethod: req.method,
      headers: req.headers,
      queryStringParameters: req.query || {},
      body: req.method === "GET" || req.method === "HEAD" ? "" : JSON.stringify(req.body || {}),
    };
    const result = await handler(event);
    const status = result?.statusCode || 200;
    const headers = result?.headers || {};
    for (const [k, v] of Object.entries(headers)) {
      res.setHeader(k, v);
    }
    res.status(status).send(result?.body ?? "");
  } catch (err) {
    res.status(500).json({ error: String(err?.message || err) });
  }
});

// Icon shortcut so /icon-192.png resolves cleanly
app.get("/icon-192.png", (req, res) => {
  res.sendFile(path.join(__dirname, "assets", "icon-192.png"));
});

// Block direct static access to server/config/backend directories
app.use((req, res, next) => {
  const blocked = ["/server.js", "/package.json", "/package-lock.json", "/.env", "/netlify.toml", "/capacitor.config.js", "/AndroidManifest.xml", "/metadata.json"];
  if (
    blocked.includes(req.path) ||
    req.path.startsWith("/netlify/") ||
    req.path.startsWith("/overlay/") ||
    req.path.startsWith("/.github/") ||
    req.path.startsWith("/node_modules/")
  ) {
    return res.status(404).send("Not found");
  }
  next();
});

app.use(express.static(__dirname, { index: "index.html" }));

// SPA fallback
app.get("/{*splat}", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`What We Eating? server running on http://${HOST}:${PORT}`);
});
