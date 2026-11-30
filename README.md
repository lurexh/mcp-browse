# mcp-browse

Cross-platform MCP web browsing server with **Tor circuit-based IP rotation** and HTTP proxy fallback. Works on Termux/Android, Linux, macOS, and Windows — **no Chromium/Playwright required**.

## How it works

Instead of a headless browser (which doesn't run on Android/Termux), `mcp-browse` uses plain HTTP requests (`node-fetch`) with `cheerio` for parsing. Every outgoing request goes through Tor or a rotating proxy, so the IP address the agent appears as changes automatically.

## IP rotation methods (in priority order)

1. **Tor (recommended)** — Connects to your local Tor control port and sends `SIGNAL NEWNYM` to build a new circuit. This changes the exit-node IP that websites see. Much harder to detect than HTTP proxies.
2. **HTTP/SOCKS proxy rotation** — Cycles through your proxy list on a timer (default 5 minutes).
3. **Direct** — No proxy (your real IP).

## Tor setup

You need Tor installed and running on the host:

```bash
# Termux/Android
pkg install tor
tor

# Linux
sudo apt install tor
sudo systemctl start tor

# macOS
brew install tor
tor
```

Then via MCP:
```
web_tor_connect({ controlPort: 9051 })
web_tor_rotate()          # new circuit, new exit IP
web_tor_status()          # check current Tor IP
web_my_ip()               # shows Tor exit IP
web_read({ url: "https://example.com" })  # routes through Tor
```

## Features

| Category | Tools |
|----------|-------|
| Tor / IP | `web_tor_connect`, `web_tor_rotate`, `web_tor_status`, `web_tor_disconnect`, `web_my_ip` |
| Proxy / IP | `web_proxy_status`, `web_proxy_add`, `web_proxy_set`, `web_proxy_rotate`, `web_proxy_interval` |
| Fetch / Read | `web_fetch`, `web_read`, `web_title`, `web_markdown`, `web_post`, `web_get_json`, `web_download`, `web_echo` |
| Extraction | `web_links`, `web_images`, `web_tables`, `web_metadata`, `web_structured`, `web_text_blocks` |

## Install

```bash
git clone https://github.com/lurexh/mcp-browse.git
cd mcp-browse
npm install
node node_modules/typescript/bin/tsc   # build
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

## Example usage

```
web_tor_connect()
web_tor_rotate()
web_my_ip()                      # Tor exit IP
web_read({ url: "https://httpbin.org/ip" })
web_tor_rotate()                 # rotate again
web_read({ url: "https://httpbin.org/ip" })  # different IP
```

## License

MIT
