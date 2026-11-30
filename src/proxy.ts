import http from "http";
import https from "https";
import fetch from "node-fetch";
import { HttpProxyAgent } from "http-proxy-agent";
import { HttpsProxyAgent } from "https-proxy-agent";
import { SocksProxyAgent } from "socks-proxy-agent";
import { tor } from "./tor.js";

export interface ProxyEntry {
  url: string;
  type: "http" | "https" | "socks5";
}

export interface FetchResult {
  status: number;
  statusText: string;
  url: string;
  headers: Record<string, string>;
  body: string;
  ok: boolean;
}

export class ProxyRotator {
  private proxies: ProxyEntry[] = [];
  private currentIndex = -1;
  private intervalMs = 300000;
  private timer: NodeJS.Timeout | null = null;
  private lastRotate = 0;

  constructor(proxies: string[] = [], intervalMs = 300000) {
    this.intervalMs = intervalMs;
    if (proxies.length) this.setProxies(proxies);
  }

  setProxies(list: string[], intervalMs?: number) {
    this.proxies = list.map((u) => ({
      url: u,
      type: u.startsWith("socks5://") ? "socks5" : u.startsWith("https://") ? "https" : "http",
    }));
    this.currentIndex = -1;
    this.rotate();
    if (intervalMs !== undefined) this.intervalMs = intervalMs;
    this.startTimer();
  }

  setIntervalMs(ms: number) {
    this.intervalMs = ms;
    this.startTimer();
  }

  addProxy(url: string) {
    this.proxies.push({
      url,
      type: url.startsWith("socks5://") ? "socks5" : url.startsWith("https://") ? "https" : "http",
    });
  }

  private startTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.rotate(), this.intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  rotate() {
    if (this.proxies.length === 0) {
      this.currentIndex = -1;
      this.lastRotate = Date.now();
      return;
    }
    this.currentIndex = (this.currentIndex + 1) % this.proxies.length;
    this.lastRotate = Date.now();
  }

  current(): ProxyEntry | null {
    return this.currentIndex >= 0 ? this.proxies[this.currentIndex] : null;
  }

  status() {
    return {
      total: this.proxies.length,
      current: this.current()?.url ?? "direct (no proxy)",
      index: this.currentIndex,
      nextRotateInMs: Math.max(0, this.intervalMs - (Date.now() - this.lastRotate)),
      intervalMs: this.intervalMs,
    };
  }

  agentFor(targetUrl: string) {
    // Prefer Tor SOCKS if connected (rotates IP via NEWNYM circuits)
    if (tor.connected) {
      return new SocksProxyAgent("socks5://127.0.0.1:9050");
    }
    const proxy = this.current();
    if (!proxy) return undefined;
    const isHttps = targetUrl.startsWith("https:");
    switch (proxy.type) {
      case "socks5":
        return new SocksProxyAgent(proxy.url);
      case "https":
        return new HttpsProxyAgent(proxy.url);
      default:
        return isHttps ? new HttpsProxyAgent(proxy.url) : new HttpProxyAgent(proxy.url);
    }
  }
}

export const rotator = new ProxyRotator();

export async function fetchWithProxy(
  input: string,
  init: any = {}
): Promise<FetchResult> {
  const agent = rotator.agentFor(input);
  if (agent) init.agent = agent;

  const res = await fetch(input, init);
  const body = await res.text();
  const headers: Record<string, string> = {};
  res.headers.forEach((val, key) => {
    headers[key] = val;
  });

  return {
    status: res.status,
    statusText: res.statusText,
    url: res.url || input,
    headers,
    body,
    ok: res.ok,
  };
}

export async function fetchText(input: string, init?: any): Promise<string> {
  const r = await fetchWithProxy(input, init);
  return r.body;
}

export async function fetchBuffer(input: string, init?: any): Promise<Buffer> {
  const agent = rotator.agentFor(input);
  if (agent) init.agent = agent;
  const res = await fetch(input, init);
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}
