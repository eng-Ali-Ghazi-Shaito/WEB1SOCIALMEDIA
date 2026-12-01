import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const inbox = new Map();
const images = new Map();
const bucket = "/storage/v1/object/qa";
const publicBucket = "/storage/v1/object/public/qa/";

createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    const json = (status, payload) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    if (path === "/ready") return json(200, { ready: true });
    if (req.method === "GET" && path.startsWith("/inbox/")) {
      const code = inbox.get(decodeURIComponent(path.slice(7)));
      return json(code ? 200 : 404, { code });
    }
    if (req.method === "GET" && path.startsWith(publicBucket)) {
      const image = images.get(path.slice(publicBucket.length));
      if (!image) return json(404, {});
      res.writeHead(200, { "Content-Type": image.type });
      return res.end(image.bytes);
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    if (path === "/emails" && req.method === "POST") {
      const message = JSON.parse(bytes.toString());
      const code = message.text.match(/\b\d{6}\b/)?.[0];
      if (!code) return json(400, { message: "Expected a verification code" });
      inbox.set(message.to[0], code);
      return json(200, { id: randomUUID() });
    }
    if (path.startsWith(bucket + "/") && req.method === "POST") {
      const key = path.slice(bucket.length + 1);
      images.set(key, { type: req.headers["content-type"], bytes });
      return json(200, { Key: "qa/" + key });
    }
    if (path === bucket && req.method === "DELETE") {
      for (const key of JSON.parse(bytes.toString()).prefixes) images.delete(key);
      return json(200, []);
    }
    if (path.endsWith("/_bulk")) {
      const actions = bytes.toString().trimEnd().split("\n").filter((_, index) => index % 2 === 0);
      return json(200, { errors: false, items: actions.map(() => ({ create: { status: 201 } })) });
    }
    return json(404, {});
  } catch {
    res.writeHead(400).end();
  }
}).listen(3484, "127.0.0.1");
