import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import {
  fetchWithProxy,
  fetchText,
  fetchBuffer,
  rotator,
  ProxyRotator,
} from "./proxy.js";
import { tor, TorStatus } from "./tor.js";
import {
  extractText,
  extractLinks,
  extractImages,
  extractMetadata,
  toMarkdown,
  extractTables,
  extractStructured,
  extractTextBlocks,
} from "./extraction.js";
import { load } from "cheerio";

type ToolHandler = (args: any) => Promise<{ content: any[]; isError?: boolean }>;

const handlers: Record<string, ToolHandler> = {};

function register(name: string, description: string, inputSchema: any, handler: ToolHandler): Tool {
  handlers[name] = handler;
  return { name, description, inputSchema };
}

const tools: Tool[] = [];

// ---------- Proxy / HTTP rotation ----------
tools.push(register("web_proxy_status", "Show current proxy/VPN rotation status", {
  type: "object",
  properties: {},
}, async () => {
  return { content: [{ type: "text", text: JSON.stringify(rotator.status(), null, 2) }] };
}));

tools.push(register("web_proxy_add", "Add an outbound proxy (http/https/socks5)", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  rotator.addProxy(args.url);
  return { content: [{ type: "text", text: `Added proxy: ${args.url}` }] };
}));

tools.push(register("web_proxy_set", "Set proxy list (replaces all)", {
  type: "object",
  properties: {
    proxies: { type: "array", items: { type: "string" } },
    intervalMs: { type: "number", description: "Rotation interval in ms (default 300000 = 5 min)" },
  },
  required: ["proxies"],
}, async (args) => {
  rotator.setProxies(args.proxies, args.intervalMs ?? 300000);
  return { content: [{ type: "text", text: `Set ${args.proxies.length} proxies. Rotating every ${args.intervalMs ?? 300000}ms` }] };
}));

tools.push(register("web_proxy_rotate", "Force rotate to the next HTTP proxy now", {
  type: "object",
  properties: {},
}, async () => {
  rotator.rotate();
  return { content: [{ type: "text", text: `Rotated to: ${rotator.current()?.url ?? "direct"}` }] };
}));

tools.push(register("web_proxy_interval", "Set rotation interval in milliseconds", {
  type: "object",
  properties: { ms: { type: "number", description: "Interval in ms (300000 = 5 minutes)" } },
  required: ["ms"],
}, async (args) => {
  rotator.setIntervalMs(args.ms);
  return { content: [{ type: "text", text: `Rotation interval set to ${args.ms}ms` }] };
}));

// ---------- Tor (better IP rotation) ----------
tools.push(register("web_tor_connect", "Connect to local Tor control port for circuit-based IP rotation", {
  type: "object",
  properties: {
    controlPort: { type: "number", default: 9051 },
    authPassword: { type: "string" },
  },
}, async (args) => {
  tor.controlPort = args.controlPort ?? 9051;
  if (args.authPassword) tor.authPassword = args.authPassword;
  const ok = await tor.connect();
  if (!ok) {
    return { content: [{ type: "text", text: `Failed to connect to Tor control port ${tor.controlPort}. Is Tor running?` }], isError: true };
  }
  return { content: [{ type: "text", text: `Connected to Tor control port ${tor.controlPort}` }] };
}));

tools.push(register("web_tor_rotate", "Signal Tor NEWNYM to rotate exit-node IP (new circuit)", {
  type: "object",
  properties: {},
}, async () => {
  const ok = await tor.signalNewnym();
  if (!ok) {
    return { content: [{ type: "text", text: "Failed to rotate Tor circuit. Connect first with web_tor_connect." }], isError: true };
  }
  return { content: [{ type: "text", text: "Tor circuit rotated (NEWNYM). Exit IP changed." }] };
}));

tools.push(register("web_tor_status", "Show Tor connection and IP status", {
  type: "object",
  properties: {},
}, async () => {
  const st = await tor.status();
  const proxySt = rotator.status();
  return {
    content: [{ type: "text", text: JSON.stringify({
      tor: st,
      proxyRotation: proxySt,
      activeMethod: st.connected ? "tor-circuit" : (proxySt.total > 0 ? "http-proxy" : "direct"),
    }, null, 2) }],
  };
}));

tools.push(register("web_tor_disconnect", "Disconnect from Tor control port", {
  type: "object",
  properties: {},
}, async () => {
  tor.disconnect();
  return { content: [{ type: "text", text: "Disconnected from Tor" }] };
}));

// ---------- Core fetch / read ----------
tools.push(register("web_fetch", "Fetch any URL (GET/POST) through Tor or rotating proxy", {
  type: "object",
  properties: {
    url: { type: "string" },
    method: { type: "string", default: "GET" },
    headers: { type: "object" },
    body: { type: "string" },
  },
  required: ["url"],
}, async (args) => {
  const r = await fetchWithProxy(args.url, {
    method: args.method ?? "GET",
    headers: args.headers ?? {},
    body: args.body,
  });
  return {
    content: [
      { type: "text", text: `Status: ${r.status} ${r.statusText}\nURL: ${r.url}\n\n${r.body.slice(0, 5000)}` },
    ],
  };
}));

tools.push(register("web_read", "Fetch URL and extract readable text", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: extractText($) }] };
}));

tools.push(register("web_title", "Get page title", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: $("title").text().trim() || "(no title)" }] };
}));

tools.push(register("web_markdown", "Convert page to Markdown", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: toMarkdown($) }] };
}));

// ---------- Extraction ----------
tools.push(register("web_links", "List all links on a page", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: JSON.stringify(extractLinks($, args.url), null, 2) }] };
}));

tools.push(register("web_images", "List all images on a page", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: JSON.stringify(extractImages($, args.url), null, 2) }] };
}));

tools.push(register("web_tables", "Extract HTML tables as JSON", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: JSON.stringify(extractTables($), null, 2) }] };
}));

tools.push(register("web_metadata", "Extract page metadata (Open Graph, JSON-LD)", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: JSON.stringify(extractMetadata($), null, 2) }] };
}));

tools.push(register("web_structured", "Extract products, contacts, events from page", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: JSON.stringify(extractStructured($), null, 2) }] };
}));

tools.push(register("web_text_blocks", "Extract text grouped by section", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const html = await fetchText(args.url);
  const $ = load(html);
  return { content: [{ type: "text", text: JSON.stringify(extractTextBlocks($), null, 2) }] };
}));

// ---------- Download ----------
tools.push(register("web_download", "Download a file and return base64", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const buf = await fetchBuffer(args.url);
  return {
    content: [
      { type: "text", text: `Downloaded ${buf.length} bytes from ${args.url}` },
      { type: "image", data: buf.toString("base64"), mimeType: "application/octet-stream" },
    ],
  };
}));

// ---------- POST / JSON ----------
tools.push(register("web_post", "POST JSON or form data to a URL", {
  type: "object",
  properties: {
    url: { type: "string" },
    json: { type: "object" },
    form: { type: "object" },
    headers: { type: "object" },
  },
  required: ["url"],
}, async (args) => {
  let body: any = undefined;
  const headers: Record<string, string> = args.headers ?? {};
  if (args.json) {
    body = JSON.stringify(args.json);
    headers["Content-Type"] = "application/json";
  } else if (args.form) {
    body = new URLSearchParams(args.form).toString();
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  const r = await fetchWithProxy(args.url, { method: "POST", headers, body });
  return {
    content: [{ type: "text", text: `Status: ${r.status}\n${r.body.slice(0, 5000)}` }],
  };
}));

tools.push(register("web_get_json", "GET a URL and return parsed JSON", {
  type: "object",
  properties: { url: { type: "string" } },
  required: ["url"],
}, async (args) => {
  const r = await fetchWithProxy(args.url, { headers: { Accept: "application/json" } });
  try {
    return { content: [{ type: "text", text: JSON.stringify(JSON.parse(r.body), null, 2) }] };
  } catch {
    return { content: [{ type: "text", text: r.body.slice(0, 5000) }] };
  }
}));

// ---------- IP / echo ----------
tools.push(register("web_my_ip", "Show the IP address the agent is using (Tor exit node or proxy)", {
  type: "object",
  properties: {},
}, async () => {
  if (tor.connected) {
    const ip = await tor.getInfo("address");
    return { content: [{ type: "text", text: ip ?? "unknown" }] };
  }
  const r = await fetchText("https://api.ipify.org?format=json");
  return { content: [{ type: "text", text: r }] };
}));

tools.push(register("web_echo", "Echo back input (connectivity test)", {
  type: "object",
  properties: { message: { type: "string" } },
}, async (args) => {
  return { content: [{ type: "text", text: args.message ?? "" }] };
}));

export function registerAllTools(server: Server): Tool[] {
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const handler = handlers[name];
    if (!handler) {
      return {
        content: [{ type: "text", text: `Unknown tool: ${name}` }],
        isError: true,
      };
    }
    try {
      return await handler(args ?? {});
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Error: ${err.message}` }],
        isError: true,
      };
    }
  });

  return tools;
}
