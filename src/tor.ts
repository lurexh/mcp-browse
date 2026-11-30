import net from "net";

export interface TorStatus {
  enabled: boolean;
  connected: boolean;
  controlPort: number;
  currentIp?: string;
  circuitRotatedAt?: number;
}

export class TorController {
  private socket: net.Socket | null = null;
  private connected = false;
  private controlPort: number;
  private authPassword?: string;
  private buffer = "";
  private resolveQueue: Array<{ resolve: (val: string) => void; reject: (err: Error) => void }> = [];
  private lastRotate = 0;

  constructor(controlPort = 9051, authPassword?: string) {
    this.controlPort = controlPort;
    this.authPassword = authPassword;
  }

  async connect(timeoutMs = 5000): Promise<boolean> {
    return new Promise((resolve) => {
      const sock = new net.Socket();
      this.socket = sock;
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        sock.destroy();
        resolve(false);
      }, timeoutMs);

      sock.on("connect", () => {
        clearTimeout(timer);
        if (timedOut) return;
        this.connected = true;
        this.auth();
      });

      sock.on("data", (data) => {
        this.buffer += data.toString();
        this.processBuffer();
      });

      sock.on("error", () => {
        clearTimeout(timer);
        this.connected = false;
        resolve(false);
      });

      sock.on("close", () => {
        this.connected = false;
        this.socket = null;
      });

      sock.connect(this.controlPort, "127.0.0.1");
    });
  }

  private processBuffer() {
    let lines = this.buffer.split("\r\n");
    this.buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const match = line.match(/^(\d+)(?:\s+(.*))?$/);
      if (match && this.resolveQueue.length) {
        const { resolve } = this.resolveQueue.shift()!;
        resolve(line);
      }
    }
  }

  private send(cmd: string): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.connected) {
        reject(new Error("Tor control port not connected"));
        return;
      }
      this.resolveQueue.push({ resolve, reject });
      this.socket.write(cmd + "\r\n");
    });
  }

  private async auth() {
    if (this.authPassword) {
      const res = await this.send(`AUTHENTICATE "${this.authPassword}"`);
      if (!res.startsWith("250")) throw new Error(`Tor auth failed: ${res}`);
    } else {
      const res = await this.send("AUTHENTICATE");
      if (!res.startsWith("250")) throw new Error(`Tor auth failed: ${res}`);
    }
  }

  async signalNewnym(): Promise<boolean> {
    if (!this.connected) {
      const ok = await this.connect();
      if (!ok) return false;
    }
    try {
      const res = await this.send("SIGNAL NEWNYM");
      if (res.startsWith("250")) {
        this.lastRotate = Date.now();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async getInfo(query: string): Promise<string | null> {
    if (!this.connected) {
      const ok = await this.connect();
      if (!ok) return null;
    }
    try {
      const res = await this.send(`GETINFO ${query}`);
      const match = res.match(/=\s*(.+)$/);
      return match ? match[1].trim() : null;
    } catch {
      return null;
    }
  }

  async status(): Promise<TorStatus> {
    const connected = this.connected;
    let ip: string | undefined;
    if (connected) {
      ip = await this.getInfo("address");
    }
    return {
      enabled: true,
      connected,
      controlPort: this.controlPort,
      currentIp: ip,
      circuitRotatedAt: this.lastRotate || undefined,
    };
  }

  disconnect() {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    this.connected = false;
  }
}

export const tor = new TorController();
