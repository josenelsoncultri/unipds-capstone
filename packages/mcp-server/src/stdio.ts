#!/usr/bin/env node
import { getDefaultGraph } from '@hero/agent';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcpServer } from './server.js';

// Passa a referência `getDefaultGraph` sem executá-la: o grafo real (Postgres + Vertex AI)
// só é construído na primeira chamada à tool `perguntar`.
const server = createMcpServer(getDefaultGraph);
const transport = new StdioServerTransport();

await server.connect(transport);
