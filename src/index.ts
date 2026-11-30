import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerAllTools } from "./tools.js";

const server = new Server(
  { name: "mcp-browse", version: "2.0.0" },
  { capabilities: { tools: {} } }
);

registerAllTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);

console.error("[mcp-browse] connected via stdio");
console.error("[mcp-browse] proxy rotation: every 5 minutes (300000ms)");
