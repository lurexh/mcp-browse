# mcp-browse

Cross-platform MCP web browsing server with a built-in **rotating proxy/VPN IP changer**. Works on Termux/Android, Linux, macOS, and Windows — **no Chromium/Playwright required**.

## How it works

Instead of a headless browser (which doesn't run on Android/Termux), `mcp-browse` uses plain HTTP requests (`node-fetch`) with `cheerio` for parsing. Every outgoing request goes through a rotating proxy, so the IP address the agent appears as changes automatically.

### VPN / proxy rotation (every 5 minutes)

A `ProxyRotator` cycles through your proxy list on a timer (default 300000 ms = 5 minutes). When the interval elapses, the next proxy becomes active for all new outbound requests.

**Note:** This changes the IP that *websites see* via HTTP proxy rotation. It cannot toggle your system-level VPN without root/admin, which isn't possible cross-platform from a Node app.

## Features

| Category | Tools |
|----------|-------|
| Proxy / IP | `web_proxy_status`, `web_proxy_add`, `web_proxy_set`, `web_proxy_rotate`, `web_proxy_interval`, `web_my_ip` |
| Fetch / Read | `web_fetch`, `web_read`, `web_title`, `web_markdown`, `web_post`, `web_get_json`, `web_download`, `web_echo` |
| Extraction | `web_links`, `web_images`, `web_tables`, `web_metadata`, `web_structured`, `web_text_blocks` |

## Install

```bash
git clone https://github.com/lurexh/mcp-browse.git
cd mcp-browse
npm install
npm run build
```

## Run

```bash
npm start
```

## MCP Client Config

```json
{
  "mcpServers": {
    "browse": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-browse/dist/index.js"]
    }
  }
}
```

## Example usage (via MCP client)

```
web_proxy_set({ proxies: ["http://proxy1:8080", "socks5://proxy2:1080"], intervalMs: 300000 })
web_my_ip()                    // see current exit IP
web_read({ url: "https://example.com" })
web_links({ url: "https://news.ycombinator.com" })
web_proxy_rotate()             // force immediate IP change
```

## License

MIT
