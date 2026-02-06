# CLAUDE.md - Coda MCP Server

## Project Overview

This is a Model Context Protocol (MCP) server that connects AI assistants (Claude) to the Coda API v1. It enables full read/write access to Coda docs, pages, tables, rows, columns, formulas, controls, and automations.

## Architecture

- **Single-file implementation**: `index.js` (~1200 lines)
- **Language**: JavaScript (ES6 modules, `"type": "module"`)
- **Runtime**: Node.js >= 18.0.0
- **Transport**: Stdio (standard input/output for MCP communication)
- **Dependencies**: `@modelcontextprotocol/sdk` (MCP protocol), `turndown` (HTML-to-Markdown, reserved for future use)

## Key Components

### CodaClient Class
- Centralized API abstraction layer
- Bearer token authentication via `CODA_API_TOKEN` env var
- Base URL: `https://coda.io/apis/v1`
- Generic `request()` method handles auth headers, error handling, 202 async mutations
- Handles URL encoding for resource names in paths
- Async page content export with polling (up to 30s)

### Tool Categories (40 tools total)

1. **Doc Operations** (5): list, get, create, update, delete docs
2. **Page Operations** (6): list, get, create, update, delete pages + content export
3. **Table Operations** (2): list tables, get table details
4. **Column Operations** (2): list columns, get column details
5. **Row Operations** (7): list, get, upsert, update, delete (single/bulk), push button
6. **Formula Operations** (2): list formulas, get formula value
7. **Control Operations** (2): list controls, get control value
8. **Utility Operations** (3): resolve browser link, mutation status, whoami
9. **Analytics Operations** (2): doc analytics, page analytics
10. **Automation Operations** (1): trigger automation rule
11. **Knowledge Base Helpers** (5): search docs, doc structure, search table, page+content, bulk rows

### Knowledge Base Helpers
These are composite tools designed for AI-driven knowledge base scenarios:
- `getDocStructure()` - Parallel fetch of doc + pages + tables
- `getPageWithContent()` - Parallel fetch of page metadata + exported content
- `listAllRows()` - Auto-paginated bulk row retrieval
- `searchDocs()` / `searchTable()` - Convenience search wrappers

## Coda API Notes

- Write operations return HTTP 202 with a `requestId` (async processing)
- Page content reading requires async export (POST export → poll status → download)
- Page content writing supports replace or append modes only (no arbitrary insertion)
- Resources can be referenced by ID or name (names are URL-encoded)
- Rate limits: 100 reads/6s, 10 writes/6s, 5 doc content writes/10s
- Row upsert supports key columns for matching existing rows

## File Structure

```
coda-mcp/
├── index.js        # Complete MCP server implementation
├── package.json    # Dependencies and npm metadata
├── README.md       # User-facing documentation
├── CLAUDE.md       # This file - AI assistant context
└── .claude/        # Claude Code settings
```

## Development

```bash
npm install          # Install dependencies
npm start           # Run the server
CODA_API_TOKEN=xxx node index.js  # Run with token
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `CODA_API_TOKEN` | Yes | Coda API token from https://coda.io/account#apiSettings |
