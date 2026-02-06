#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

// ============================================================================
// Configuration
// ============================================================================

const CODA_API_TOKEN = process.env.CODA_API_TOKEN;
const CODA_BASE_URL = "https://coda.io/apis/v1";

function getToken() {
  if (!CODA_API_TOKEN) {
    throw new Error(
      "Missing required environment variable: CODA_API_TOKEN. Generate one at https://coda.io/account#apiSettings"
    );
  }
  return CODA_API_TOKEN;
}

// ============================================================================
// Coda API Client
// ============================================================================

class CodaClient {
  constructor() {
    this.baseUrl = CODA_BASE_URL;
    this.token = getToken();
  }

  async request(endpoint, options = {}) {
    const url = endpoint.startsWith("http")
      ? endpoint
      : `${this.baseUrl}${endpoint}`;

    const response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...options.headers,
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Coda API error (${response.status}): ${errorText}`);
    }

    // Handle 204 No Content
    if (response.status === 204) {
      return null;
    }

    // Handle 202 Accepted (async mutations)
    const data = await response.json();
    if (response.status === 202 && data.requestId) {
      return {
        ...data,
        _accepted: true,
        _message:
          "Edit accepted and queued for processing. Use getMutationStatus to check progress.",
      };
    }

    return data;
  }

  // -------------------------------------------------------------------------
  // Doc Operations
  // -------------------------------------------------------------------------

  async listDocs(query = null, isOwner = null, limit = 25) {
    const params = new URLSearchParams();
    if (query) params.set("query", query);
    if (isOwner !== null) params.set("isOwner", String(isOwner));
    params.set("limit", String(limit));

    const data = await this.request(`/docs?${params.toString()}`);
    return data.items.map((doc) => ({
      id: doc.id,
      name: doc.name,
      type: doc.type,
      owner: doc.owner,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      browserLink: doc.browserLink,
      folder: doc.folder,
      workspace: doc.workspace,
    }));
  }

  async getDoc(docId) {
    const data = await this.request(`/docs/${docId}`);
    return {
      id: data.id,
      name: data.name,
      type: data.type,
      owner: data.owner,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
      browserLink: data.browserLink,
      folder: data.folder,
      workspace: data.workspace,
    };
  }

  async createDoc(title, sourceDoc = null, folderId = null) {
    const body = { title };
    if (sourceDoc) body.sourceDoc = sourceDoc;
    if (folderId) body.folderId = folderId;

    const data = await this.request("/docs", {
      method: "POST",
      body: JSON.stringify(body),
    });

    return {
      id: data.id,
      name: data.name,
      browserLink: data.browserLink,
    };
  }

  async updateDoc(docId, title = null, iconUrl = null) {
    const body = {};
    if (title) body.title = title;
    if (iconUrl) body.icon = { type: "image", imageUrl: iconUrl };

    const data = await this.request(`/docs/${docId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });

    return {
      id: data.id,
      name: data.name,
      browserLink: data.browserLink,
    };
  }

  async deleteDoc(docId) {
    await this.request(`/docs/${docId}`, { method: "DELETE" });
    return { success: true, deletedDocId: docId };
  }

  // -------------------------------------------------------------------------
  // Page Operations
  // -------------------------------------------------------------------------

  async listPages(docId, limit = 50) {
    const data = await this.request(`/docs/${docId}/pages?limit=${limit}`);
    return data.items.map((page) => ({
      id: page.id,
      name: page.name,
      type: page.type,
      browserLink: page.browserLink,
      subtitle: page.subtitle,
      icon: page.icon,
      image: page.image,
      parent: page.parent,
      children: page.children,
    }));
  }

  async getPage(docId, pageIdOrName) {
    const encoded = encodeURIComponent(pageIdOrName);
    const data = await this.request(`/docs/${docId}/pages/${encoded}`);
    return {
      id: data.id,
      name: data.name,
      type: data.type,
      browserLink: data.browserLink,
      subtitle: data.subtitle,
      icon: data.icon,
      image: data.image,
      parent: data.parent,
      children: data.children,
      contentType: data.contentType,
    };
  }

  async createPage(
    docId,
    name,
    subtitle = null,
    parentPageIdOrName = null,
    pageContent = null,
    contentType = "canvas"
  ) {
    const body = { name };
    if (subtitle) body.subtitle = subtitle;
    if (parentPageIdOrName) body.parentPageIdOrName = parentPageIdOrName;
    if (pageContent) {
      body.pageContent = pageContent;
      body.contentType = contentType;
    }

    const data = await this.request(`/docs/${docId}/pages`, {
      method: "POST",
      body: JSON.stringify(body),
    });

    return {
      id: data.id,
      name: data.name,
      browserLink: data.browserLink,
      requestId: data.requestId,
    };
  }

  async updatePage(
    docId,
    pageIdOrName,
    name = null,
    subtitle = null,
    iconUrl = null,
    imageUrl = null,
    contentUpdate = null
  ) {
    const encoded = encodeURIComponent(pageIdOrName);
    const body = {};
    if (name) body.name = name;
    if (subtitle !== null) body.subtitle = subtitle;
    if (iconUrl) body.icon = { type: "image", imageUrl: iconUrl };
    if (imageUrl) body.image = { type: "image", imageUrl: imageUrl };
    if (contentUpdate) body.contentUpdate = contentUpdate;

    const data = await this.request(`/docs/${docId}/pages/${encoded}`, {
      method: "PUT",
      body: JSON.stringify(body),
    });

    return {
      id: data.id,
      name: data.name,
      browserLink: data.browserLink,
      requestId: data.requestId,
    };
  }

  async deletePage(docId, pageIdOrName) {
    const encoded = encodeURIComponent(pageIdOrName);
    await this.request(`/docs/${docId}/pages/${encoded}`, {
      method: "DELETE",
    });
    return { success: true, deletedPageIdOrName: pageIdOrName };
  }

  async beginPageContentExport(docId, pageIdOrName, outputFormat = "html") {
    const encoded = encodeURIComponent(pageIdOrName);
    const data = await this.request(
      `/docs/${docId}/pages/${encoded}/export`,
      {
        method: "POST",
        body: JSON.stringify({ outputFormat }),
      }
    );
    return {
      id: data.id,
      status: data.status,
      href: data.href,
    };
  }

  async getPageContentExportStatus(docId, pageIdOrName, requestId) {
    const encoded = encodeURIComponent(pageIdOrName);
    const data = await this.request(
      `/docs/${docId}/pages/${encoded}/export/${requestId}`
    );
    return {
      id: data.id,
      status: data.status,
      downloadLink: data.downloadLink,
      error: data.error,
    };
  }

  // Helper: export page content and poll until complete, then fetch content
  async getPageContent(docId, pageIdOrName, outputFormat = "html") {
    // Start export
    const exportResult = await this.beginPageContentExport(
      docId,
      pageIdOrName,
      outputFormat
    );

    // Poll for completion (max 30 seconds, 1s intervals)
    let status = exportResult;
    let attempts = 0;
    const maxAttempts = 30;

    while (status.status !== "complete" && attempts < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      status = await this.getPageContentExportStatus(
        docId,
        pageIdOrName,
        exportResult.id
      );
      attempts++;

      if (status.status === "failed") {
        throw new Error(
          `Page content export failed: ${status.error || "Unknown error"}`
        );
      }
    }

    if (status.status !== "complete") {
      throw new Error("Page content export timed out after 30 seconds");
    }

    // Download the content
    if (status.downloadLink) {
      const response = await fetch(status.downloadLink);
      if (!response.ok) {
        throw new Error(`Failed to download exported content: ${response.status}`);
      }
      const content = await response.text();
      return {
        pageIdOrName,
        format: outputFormat,
        content,
      };
    }

    return {
      pageIdOrName,
      format: outputFormat,
      content: null,
      message: "Export completed but no download link available",
    };
  }

  // -------------------------------------------------------------------------
  // Table Operations
  // -------------------------------------------------------------------------

  async listTables(docId, limit = 50) {
    const data = await this.request(`/docs/${docId}/tables?limit=${limit}`);
    return data.items.map((table) => ({
      id: table.id,
      name: table.name,
      type: table.type,
      tableType: table.tableType,
      browserLink: table.browserLink,
      rowCount: table.rowCount,
      parent: table.parent,
    }));
  }

  async getTable(docId, tableIdOrName) {
    const encoded = encodeURIComponent(tableIdOrName);
    const data = await this.request(`/docs/${docId}/tables/${encoded}`);
    return {
      id: data.id,
      name: data.name,
      type: data.type,
      tableType: data.tableType,
      browserLink: data.browserLink,
      rowCount: data.rowCount,
      parent: data.parent,
      filter: data.filter,
      sorts: data.sorts,
      displayColumn: data.displayColumn,
    };
  }

  // -------------------------------------------------------------------------
  // Column Operations
  // -------------------------------------------------------------------------

  async listColumns(docId, tableIdOrName, limit = 100) {
    const encoded = encodeURIComponent(tableIdOrName);
    const data = await this.request(
      `/docs/${docId}/tables/${encoded}/columns?limit=${limit}`
    );
    return data.items.map((col) => ({
      id: col.id,
      name: col.name,
      type: col.type,
      format: col.format,
      display: col.display,
      calculated: col.calculated,
    }));
  }

  async getColumn(docId, tableIdOrName, columnIdOrName) {
    const tableEncoded = encodeURIComponent(tableIdOrName);
    const colEncoded = encodeURIComponent(columnIdOrName);
    const data = await this.request(
      `/docs/${docId}/tables/${tableEncoded}/columns/${colEncoded}`
    );
    return {
      id: data.id,
      name: data.name,
      type: data.type,
      format: data.format,
      display: data.display,
      calculated: data.calculated,
    };
  }

  // -------------------------------------------------------------------------
  // Row Operations
  // -------------------------------------------------------------------------

  async listRows(
    docId,
    tableIdOrName,
    query = null,
    sortBy = null,
    useColumnNames = true,
    limit = 100
  ) {
    const encoded = encodeURIComponent(tableIdOrName);
    const params = new URLSearchParams();
    params.set("limit", String(limit));
    params.set("useColumnNames", String(useColumnNames));
    if (query) params.set("query", query);
    if (sortBy) params.set("sortBy", sortBy);

    const data = await this.request(
      `/docs/${docId}/tables/${encoded}/rows?${params.toString()}`
    );
    return {
      items: data.items.map((row) => ({
        id: row.id,
        name: row.name,
        index: row.index,
        browserLink: row.browserLink,
        values: row.values,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      nextPageToken: data.nextPageToken,
      nextPageLink: data.nextPageLink
        ? data.nextPageLink.replace(this.baseUrl, "")
        : null,
    };
  }

  async getRow(docId, tableIdOrName, rowIdOrName, useColumnNames = true) {
    const tableEncoded = encodeURIComponent(tableIdOrName);
    const rowEncoded = encodeURIComponent(rowIdOrName);
    const data = await this.request(
      `/docs/${docId}/tables/${tableEncoded}/rows/${rowEncoded}?useColumnNames=${useColumnNames}`
    );
    return {
      id: data.id,
      name: data.name,
      index: data.index,
      browserLink: data.browserLink,
      values: data.values,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  }

  async upsertRows(docId, tableIdOrName, rows, keyColumns = []) {
    const encoded = encodeURIComponent(tableIdOrName);
    const body = {
      rows: rows.map((row) => ({
        cells: row.cells || row,
      })),
    };
    if (keyColumns.length > 0) {
      body.keyColumns = keyColumns;
    }

    const data = await this.request(
      `/docs/${docId}/tables/${encoded}/rows`,
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    );

    return {
      requestId: data.requestId,
      addedRowIds: data.addedRowIds,
    };
  }

  async updateRow(docId, tableIdOrName, rowIdOrName, rowData) {
    const tableEncoded = encodeURIComponent(tableIdOrName);
    const rowEncoded = encodeURIComponent(rowIdOrName);
    const body = {
      row: {
        cells: rowData.cells || rowData,
      },
    };

    const data = await this.request(
      `/docs/${docId}/tables/${tableEncoded}/rows/${rowEncoded}`,
      {
        method: "PUT",
        body: JSON.stringify(body),
      }
    );

    return {
      requestId: data.requestId,
      id: data.id,
    };
  }

  async deleteRow(docId, tableIdOrName, rowIdOrName) {
    const tableEncoded = encodeURIComponent(tableIdOrName);
    const rowEncoded = encodeURIComponent(rowIdOrName);
    await this.request(
      `/docs/${docId}/tables/${tableEncoded}/rows/${rowEncoded}`,
      { method: "DELETE" }
    );
    return { success: true, deletedRowIdOrName: rowIdOrName };
  }

  async deleteRows(docId, tableIdOrName, rowIds) {
    const encoded = encodeURIComponent(tableIdOrName);
    const data = await this.request(
      `/docs/${docId}/tables/${encoded}/rows`,
      {
        method: "DELETE",
        body: JSON.stringify({ rowIds }),
      }
    );
    return {
      requestId: data.requestId,
      rowIds,
    };
  }

  async pushButton(docId, tableIdOrName, rowIdOrName, columnIdOrName) {
    const tableEncoded = encodeURIComponent(tableIdOrName);
    const rowEncoded = encodeURIComponent(rowIdOrName);
    const colEncoded = encodeURIComponent(columnIdOrName);
    const data = await this.request(
      `/docs/${docId}/tables/${tableEncoded}/rows/${rowEncoded}/buttons/${colEncoded}`,
      { method: "POST" }
    );
    return {
      requestId: data.requestId,
    };
  }

  // -------------------------------------------------------------------------
  // Formula Operations
  // -------------------------------------------------------------------------

  async listFormulas(docId, limit = 50) {
    const data = await this.request(`/docs/${docId}/formulas?limit=${limit}`);
    return data.items.map((formula) => ({
      id: formula.id,
      name: formula.name,
      type: formula.type,
      value: formula.value,
      parent: formula.parent,
    }));
  }

  async getFormula(docId, formulaIdOrName) {
    const encoded = encodeURIComponent(formulaIdOrName);
    const data = await this.request(`/docs/${docId}/formulas/${encoded}`);
    return {
      id: data.id,
      name: data.name,
      type: data.type,
      value: data.value,
      parent: data.parent,
    };
  }

  // -------------------------------------------------------------------------
  // Control Operations
  // -------------------------------------------------------------------------

  async listControls(docId, limit = 50) {
    const data = await this.request(`/docs/${docId}/controls?limit=${limit}`);
    return data.items.map((control) => ({
      id: control.id,
      name: control.name,
      type: control.type,
      controlType: control.controlType,
      value: control.value,
      parent: control.parent,
    }));
  }

  async getControl(docId, controlIdOrName) {
    const encoded = encodeURIComponent(controlIdOrName);
    const data = await this.request(`/docs/${docId}/controls/${encoded}`);
    return {
      id: data.id,
      name: data.name,
      type: data.type,
      controlType: data.controlType,
      value: data.value,
      parent: data.parent,
    };
  }

  // -------------------------------------------------------------------------
  // Search & Resolve Operations
  // -------------------------------------------------------------------------

  async resolveBrowserLink(url) {
    const params = new URLSearchParams({ url });
    const data = await this.request(
      `/resolveBrowserLink?${params.toString()}`
    );
    return {
      type: data.type,
      resource: data.resource,
      browserLink: data.browserLink,
    };
  }

  // -------------------------------------------------------------------------
  // Mutation Status
  // -------------------------------------------------------------------------

  async getMutationStatus(requestId) {
    const data = await this.request(`/mutationStatus/${requestId}`);
    return {
      completed: data.completed,
      warning: data.warning,
    };
  }

  // -------------------------------------------------------------------------
  // Account Operations
  // -------------------------------------------------------------------------

  async whoAmI() {
    const data = await this.request("/whoami");
    return {
      name: data.name,
      loginId: data.loginId,
      type: data.type,
      tokenName: data.tokenName,
      scpiped: data.scpiped,
      href: data.href,
      workspace: data.workspace,
    };
  }

  // -------------------------------------------------------------------------
  // Analytics Operations
  // -------------------------------------------------------------------------

  async listDocAnalytics(docId, days = 7, limit = 100) {
    const data = await this.request(
      `/analytics/docs/${docId}?days=${days}&limit=${limit}`
    );
    return data;
  }

  async listPageAnalytics(docId, days = 7, limit = 100) {
    const data = await this.request(
      `/analytics/docs/${docId}/pages?days=${days}&limit=${limit}`
    );
    return data;
  }

  // -------------------------------------------------------------------------
  // Automation Operations
  // -------------------------------------------------------------------------

  async triggerAutomation(docId, ruleId) {
    const data = await this.request(
      `/docs/${docId}/hooks/automation/${ruleId}`,
      { method: "POST", body: JSON.stringify({}) }
    );
    return {
      requestId: data.requestId,
    };
  }

  // -------------------------------------------------------------------------
  // Knowledge Base Helpers
  // -------------------------------------------------------------------------

  // Search across all docs by query
  async searchDocs(query, limit = 25) {
    return this.listDocs(query, null, limit);
  }

  // Get full doc structure: pages + tables for knowledge base overview
  async getDocStructure(docId) {
    const [doc, pages, tables] = await Promise.all([
      this.getDoc(docId),
      this.listPages(docId, 200),
      this.listTables(docId, 200),
    ]);

    return {
      doc,
      pages: {
        count: pages.length,
        items: pages,
      },
      tables: {
        count: tables.length,
        items: tables,
      },
    };
  }

  // Search rows across a table (knowledge base query)
  async searchTable(docId, tableIdOrName, query, limit = 50) {
    return this.listRows(docId, tableIdOrName, query, null, true, limit);
  }

  // Get page with its content (convenience helper for knowledge base reading)
  async getPageWithContent(docId, pageIdOrName, outputFormat = "markdown") {
    const [pageInfo, content] = await Promise.all([
      this.getPage(docId, pageIdOrName),
      this.getPageContent(docId, pageIdOrName, outputFormat).catch(() => null),
    ]);

    return {
      ...pageInfo,
      content: content?.content || null,
      contentFormat: outputFormat,
    };
  }

  // Bulk read multiple rows (knowledge base bulk retrieval)
  async listAllRows(docId, tableIdOrName, useColumnNames = true, maxRows = 500) {
    const allRows = [];
    let pageToken = null;

    while (allRows.length < maxRows) {
      const encoded = encodeURIComponent(tableIdOrName);
      const params = new URLSearchParams();
      params.set("limit", "200");
      params.set("useColumnNames", String(useColumnNames));
      if (pageToken) params.set("pageToken", pageToken);

      const data = await this.request(
        `/docs/${docId}/tables/${encoded}/rows?${params.toString()}`
      );

      if (data.items) {
        allRows.push(
          ...data.items.map((row) => ({
            id: row.id,
            name: row.name,
            index: row.index,
            values: row.values,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
          }))
        );
      }

      if (!data.nextPageToken || allRows.length >= maxRows) break;
      pageToken = data.nextPageToken;
    }

    return {
      totalRows: allRows.length,
      rows: allRows.slice(0, maxRows),
    };
  }
}

// ============================================================================
// MCP Server Setup
// ============================================================================

const server = new Server(
  {
    name: "coda-mcp",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

const client = new CodaClient();

// ============================================================================
// Tool Definitions
// ============================================================================

const TOOLS = [
  // ---- Doc Operations ----
  {
    name: "coda_list_docs",
    description:
      "List accessible Coda docs. Optionally filter by search query or ownership.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search query to filter docs by name",
        },
        isOwner: {
          type: "boolean",
          description: "If true, only return docs owned by the API token owner",
        },
        limit: {
          type: "number",
          description: "Maximum number of docs to return (default: 25)",
        },
      },
    },
  },
  {
    name: "coda_get_doc",
    description:
      "Get metadata about a specific Coda doc, including name, owner, timestamps, and browser link.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc to retrieve",
        },
      },
      required: ["docId"],
    },
  },
  {
    name: "coda_create_doc",
    description:
      "Create a new Coda doc. Optionally copy from an existing doc or place in a specific folder.",
    inputSchema: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Title of the new doc",
        },
        sourceDoc: {
          type: "string",
          description:
            "Optional: ID of an existing doc to copy as a template",
        },
        folderId: {
          type: "string",
          description: "Optional: ID of the folder to place the new doc in",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "coda_update_doc",
    description: "Update a Coda doc's title or icon.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc to update",
        },
        title: {
          type: "string",
          description: "New title for the doc",
        },
        iconUrl: {
          type: "string",
          description: "URL of an image to use as the doc icon",
        },
      },
      required: ["docId"],
    },
  },
  {
    name: "coda_delete_doc",
    description: "Delete a Coda doc by ID.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc to delete",
        },
      },
      required: ["docId"],
    },
  },

  // ---- Page Operations ----
  {
    name: "coda_list_pages",
    description:
      "List all pages in a Coda doc. Returns page hierarchy, names, and links.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        limit: {
          type: "number",
          description: "Maximum number of pages to return (default: 50)",
        },
      },
      required: ["docId"],
    },
  },
  {
    name: "coda_get_page",
    description:
      "Get details about a specific page in a Coda doc, including name, subtitle, icon, parent/children info.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        pageIdOrName: {
          type: "string",
          description: "The ID or name of the page",
        },
      },
      required: ["docId", "pageIdOrName"],
    },
  },
  {
    name: "coda_create_page",
    description:
      "Create a new page in a Coda doc. Supports setting name, subtitle, parent page, and initial content (HTML or Markdown).",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        name: {
          type: "string",
          description: "Name of the new page",
        },
        subtitle: {
          type: "string",
          description: "Optional subtitle for the page",
        },
        parentPageIdOrName: {
          type: "string",
          description: "Optional: ID or name of the parent page to nest under",
        },
        pageContent: {
          type: "object",
          description:
            'Optional: Initial content. Object with "type" (html or markdown) and "body" fields. E.g. {"type": "markdown", "body": "# Hello\\nWorld"}',
          properties: {
            type: {
              type: "string",
              enum: ["html", "markdown"],
            },
            body: {
              type: "string",
            },
          },
          required: ["type", "body"],
        },
      },
      required: ["docId", "name"],
    },
  },
  {
    name: "coda_update_page",
    description:
      "Update a page's name, subtitle, icon, cover image, or content. Content can be replaced or appended.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        pageIdOrName: {
          type: "string",
          description: "The ID or name of the page to update",
        },
        name: {
          type: "string",
          description: "New name for the page",
        },
        subtitle: {
          type: "string",
          description: "New subtitle for the page",
        },
        iconUrl: {
          type: "string",
          description: "URL of an image to use as page icon",
        },
        imageUrl: {
          type: "string",
          description: "URL of an image to use as page cover",
        },
        contentUpdate: {
          type: "object",
          description:
            'Content update object with "insertionMode" (replace or append), "canvasContent" with "type" (html or markdown) and "body"',
          properties: {
            insertionMode: {
              type: "string",
              enum: ["replace", "append"],
            },
            canvasContent: {
              type: "object",
              properties: {
                type: { type: "string", enum: ["html", "markdown"] },
                body: { type: "string" },
              },
              required: ["type", "body"],
            },
          },
          required: ["insertionMode", "canvasContent"],
        },
      },
      required: ["docId", "pageIdOrName"],
    },
  },
  {
    name: "coda_delete_page",
    description: "Delete a page from a Coda doc.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        pageIdOrName: {
          type: "string",
          description: "The ID or name of the page to delete",
        },
      },
      required: ["docId", "pageIdOrName"],
    },
  },
  {
    name: "coda_get_page_content",
    description:
      "Export and retrieve the content of a Coda page as HTML or Markdown. Uses async export with automatic polling.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        pageIdOrName: {
          type: "string",
          description: "The ID or name of the page",
        },
        outputFormat: {
          type: "string",
          enum: ["html", "markdown"],
          description: "Output format: 'html' or 'markdown' (default: 'html')",
        },
      },
      required: ["docId", "pageIdOrName"],
    },
  },

  // ---- Table Operations ----
  {
    name: "coda_list_tables",
    description:
      "List all tables and views in a Coda doc. Returns table names, types, row counts, and links.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        limit: {
          type: "number",
          description: "Maximum number of tables to return (default: 50)",
        },
      },
      required: ["docId"],
    },
  },
  {
    name: "coda_get_table",
    description:
      "Get details about a specific table or view, including schema info, row count, and filters.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
      },
      required: ["docId", "tableIdOrName"],
    },
  },

  // ---- Column Operations ----
  {
    name: "coda_list_columns",
    description:
      "List all columns in a table, including their types and formats.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        limit: {
          type: "number",
          description: "Maximum number of columns to return (default: 100)",
        },
      },
      required: ["docId", "tableIdOrName"],
    },
  },
  {
    name: "coda_get_column",
    description: "Get details about a specific column in a table.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        columnIdOrName: {
          type: "string",
          description: "The ID or name of the column",
        },
      },
      required: ["docId", "tableIdOrName", "columnIdOrName"],
    },
  },

  // ---- Row Operations ----
  {
    name: "coda_list_rows",
    description:
      "List rows in a table with optional filtering and sorting. Returns cell values with column names by default.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        query: {
          type: "string",
          description:
            "Optional: Filter query to search row content",
        },
        sortBy: {
          type: "string",
          description:
            "Optional: Sort order. Format: 'column:direction' e.g. 'Name:asc'",
        },
        useColumnNames: {
          type: "boolean",
          description:
            "Use column names instead of IDs in results (default: true)",
        },
        limit: {
          type: "number",
          description: "Maximum number of rows to return (default: 100)",
        },
      },
      required: ["docId", "tableIdOrName"],
    },
  },
  {
    name: "coda_get_row",
    description: "Get a specific row from a table with all its cell values.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        rowIdOrName: {
          type: "string",
          description: "The ID or name of the row",
        },
        useColumnNames: {
          type: "boolean",
          description:
            "Use column names instead of IDs in results (default: true)",
        },
      },
      required: ["docId", "tableIdOrName", "rowIdOrName"],
    },
  },
  {
    name: "coda_upsert_rows",
    description:
      "Insert new rows or update existing rows in a table. If keyColumns are provided, existing rows matching those columns will be updated instead of inserted.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        rows: {
          type: "array",
          description:
            'Array of row objects. Each row has a "cells" array of {column, value} objects. E.g. [{"cells": [{"column": "Name", "value": "Alice"}, {"column": "Age", "value": 30}]}]',
          items: {
            type: "object",
            properties: {
              cells: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    column: { type: "string" },
                    value: {},
                  },
                  required: ["column", "value"],
                },
              },
            },
            required: ["cells"],
          },
        },
        keyColumns: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional: Column names to use for upserting (matching existing rows). If omitted, new rows are always inserted.",
        },
      },
      required: ["docId", "tableIdOrName", "rows"],
    },
  },
  {
    name: "coda_update_row",
    description: "Update a specific row in a table.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        rowIdOrName: {
          type: "string",
          description: "The ID or name of the row to update",
        },
        cells: {
          type: "array",
          description:
            'Array of {column, value} objects. E.g. [{"column": "Status", "value": "Done"}]',
          items: {
            type: "object",
            properties: {
              column: { type: "string" },
              value: {},
            },
            required: ["column", "value"],
          },
        },
      },
      required: ["docId", "tableIdOrName", "rowIdOrName", "cells"],
    },
  },
  {
    name: "coda_delete_row",
    description: "Delete a specific row from a table.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        rowIdOrName: {
          type: "string",
          description: "The ID or name of the row to delete",
        },
      },
      required: ["docId", "tableIdOrName", "rowIdOrName"],
    },
  },
  {
    name: "coda_delete_rows",
    description: "Delete multiple rows from a table by their IDs.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        rowIds: {
          type: "array",
          items: { type: "string" },
          description: "Array of row IDs to delete",
        },
      },
      required: ["docId", "tableIdOrName", "rowIds"],
    },
  },
  {
    name: "coda_push_button",
    description:
      "Trigger a button column on a specific row. Useful for running automations tied to buttons.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        rowIdOrName: {
          type: "string",
          description: "The ID or name of the row",
        },
        columnIdOrName: {
          type: "string",
          description: "The ID or name of the button column",
        },
      },
      required: ["docId", "tableIdOrName", "rowIdOrName", "columnIdOrName"],
    },
  },

  // ---- Formula Operations ----
  {
    name: "coda_list_formulas",
    description: "List all named formulas in a Coda doc.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        limit: {
          type: "number",
          description: "Maximum number of formulas to return (default: 50)",
        },
      },
      required: ["docId"],
    },
  },
  {
    name: "coda_get_formula",
    description:
      "Get a specific named formula and its current value.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        formulaIdOrName: {
          type: "string",
          description: "The ID or name of the formula",
        },
      },
      required: ["docId", "formulaIdOrName"],
    },
  },

  // ---- Control Operations ----
  {
    name: "coda_list_controls",
    description:
      "List all controls (sliders, buttons, date pickers, etc.) in a Coda doc.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        limit: {
          type: "number",
          description: "Maximum number of controls to return (default: 50)",
        },
      },
      required: ["docId"],
    },
  },
  {
    name: "coda_get_control",
    description:
      "Get a specific control and its current value.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        controlIdOrName: {
          type: "string",
          description: "The ID or name of the control",
        },
      },
      required: ["docId", "controlIdOrName"],
    },
  },

  // ---- Utility Operations ----
  {
    name: "coda_resolve_browser_link",
    description:
      "Resolve a Coda browser link (URL) to identify the underlying resource (doc, page, table, row, etc.).",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "The Coda browser URL to resolve",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "coda_get_mutation_status",
    description:
      "Check the status of an async mutation (write operation). Useful after upsert/update/delete operations that return a requestId.",
    inputSchema: {
      type: "object",
      properties: {
        requestId: {
          type: "string",
          description: "The requestId returned by a mutation operation",
        },
      },
      required: ["requestId"],
    },
  },
  {
    name: "coda_whoami",
    description:
      "Get information about the API token owner (current user).",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },

  // ---- Analytics Operations ----
  {
    name: "coda_list_doc_analytics",
    description:
      "Get analytics data for a specific doc (views, copies, etc.).",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        days: {
          type: "number",
          description: "Number of days to look back (default: 7)",
        },
        limit: {
          type: "number",
          description: "Maximum results (default: 100)",
        },
      },
      required: ["docId"],
    },
  },
  {
    name: "coda_list_page_analytics",
    description:
      "Get analytics data for pages in a doc (page views, etc.).",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        days: {
          type: "number",
          description: "Number of days to look back (default: 7)",
        },
        limit: {
          type: "number",
          description: "Maximum results (default: 100)",
        },
      },
      required: ["docId"],
    },
  },

  // ---- Automation Operations ----
  {
    name: "coda_trigger_automation",
    description:
      "Trigger an automation rule in a doc by its rule ID.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        ruleId: {
          type: "string",
          description: "The ID of the automation rule to trigger",
        },
      },
      required: ["docId", "ruleId"],
    },
  },

  // ---- Knowledge Base Helper Operations ----
  {
    name: "coda_search_docs",
    description:
      "Search across all accessible Coda docs by name. Ideal for finding knowledge base documents.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search query to match doc names",
        },
        limit: {
          type: "number",
          description: "Maximum number of results (default: 25)",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "coda_get_doc_structure",
    description:
      "Get the full structure of a Coda doc: metadata, all pages, and all tables in a single call. Perfect for understanding a knowledge base layout.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
      },
      required: ["docId"],
    },
  },
  {
    name: "coda_search_table",
    description:
      "Search rows in a table by a query string. Useful for querying knowledge base entries stored in tables.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table to search",
        },
        query: {
          type: "string",
          description: "Search query to filter rows",
        },
        limit: {
          type: "number",
          description: "Maximum number of rows to return (default: 50)",
        },
      },
      required: ["docId", "tableIdOrName", "query"],
    },
  },
  {
    name: "coda_get_page_with_content",
    description:
      "Get a page's metadata AND its full content (exported as Markdown or HTML) in one call. Best for reading knowledge base articles.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        pageIdOrName: {
          type: "string",
          description: "The ID or name of the page",
        },
        outputFormat: {
          type: "string",
          enum: ["html", "markdown"],
          description:
            "Output format for the content: 'html' or 'markdown' (default: 'markdown')",
        },
      },
      required: ["docId", "pageIdOrName"],
    },
  },
  {
    name: "coda_list_all_rows",
    description:
      "Retrieve all rows from a table with automatic pagination. Useful for bulk-reading knowledge base data stored in tables.",
    inputSchema: {
      type: "object",
      properties: {
        docId: {
          type: "string",
          description: "The ID of the doc",
        },
        tableIdOrName: {
          type: "string",
          description: "The ID or name of the table",
        },
        useColumnNames: {
          type: "boolean",
          description:
            "Use column names instead of IDs in results (default: true)",
        },
        maxRows: {
          type: "number",
          description: "Maximum total rows to retrieve (default: 500)",
        },
      },
      required: ["docId", "tableIdOrName"],
    },
  },
];

// ============================================================================
// Tool Handlers
// ============================================================================

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools: TOOLS };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    let result;

    switch (name) {
      // Doc Operations
      case "coda_list_docs":
        result = await client.listDocs(args.query, args.isOwner, args.limit);
        break;

      case "coda_get_doc":
        result = await client.getDoc(args.docId);
        break;

      case "coda_create_doc":
        result = await client.createDoc(
          args.title,
          args.sourceDoc,
          args.folderId
        );
        break;

      case "coda_update_doc":
        result = await client.updateDoc(args.docId, args.title, args.iconUrl);
        break;

      case "coda_delete_doc":
        result = await client.deleteDoc(args.docId);
        break;

      // Page Operations
      case "coda_list_pages":
        result = await client.listPages(args.docId, args.limit);
        break;

      case "coda_get_page":
        result = await client.getPage(args.docId, args.pageIdOrName);
        break;

      case "coda_create_page":
        result = await client.createPage(
          args.docId,
          args.name,
          args.subtitle,
          args.parentPageIdOrName,
          args.pageContent
        );
        break;

      case "coda_update_page":
        result = await client.updatePage(
          args.docId,
          args.pageIdOrName,
          args.name,
          args.subtitle,
          args.iconUrl,
          args.imageUrl,
          args.contentUpdate
        );
        break;

      case "coda_delete_page":
        result = await client.deletePage(args.docId, args.pageIdOrName);
        break;

      case "coda_get_page_content":
        result = await client.getPageContent(
          args.docId,
          args.pageIdOrName,
          args.outputFormat || "html"
        );
        break;

      // Table Operations
      case "coda_list_tables":
        result = await client.listTables(args.docId, args.limit);
        break;

      case "coda_get_table":
        result = await client.getTable(args.docId, args.tableIdOrName);
        break;

      // Column Operations
      case "coda_list_columns":
        result = await client.listColumns(
          args.docId,
          args.tableIdOrName,
          args.limit
        );
        break;

      case "coda_get_column":
        result = await client.getColumn(
          args.docId,
          args.tableIdOrName,
          args.columnIdOrName
        );
        break;

      // Row Operations
      case "coda_list_rows":
        result = await client.listRows(
          args.docId,
          args.tableIdOrName,
          args.query,
          args.sortBy,
          args.useColumnNames !== undefined ? args.useColumnNames : true,
          args.limit
        );
        break;

      case "coda_get_row":
        result = await client.getRow(
          args.docId,
          args.tableIdOrName,
          args.rowIdOrName,
          args.useColumnNames !== undefined ? args.useColumnNames : true
        );
        break;

      case "coda_upsert_rows":
        result = await client.upsertRows(
          args.docId,
          args.tableIdOrName,
          args.rows,
          args.keyColumns || []
        );
        break;

      case "coda_update_row":
        result = await client.updateRow(
          args.docId,
          args.tableIdOrName,
          args.rowIdOrName,
          { cells: args.cells }
        );
        break;

      case "coda_delete_row":
        result = await client.deleteRow(
          args.docId,
          args.tableIdOrName,
          args.rowIdOrName
        );
        break;

      case "coda_delete_rows":
        result = await client.deleteRows(
          args.docId,
          args.tableIdOrName,
          args.rowIds
        );
        break;

      case "coda_push_button":
        result = await client.pushButton(
          args.docId,
          args.tableIdOrName,
          args.rowIdOrName,
          args.columnIdOrName
        );
        break;

      // Formula Operations
      case "coda_list_formulas":
        result = await client.listFormulas(args.docId, args.limit);
        break;

      case "coda_get_formula":
        result = await client.getFormula(args.docId, args.formulaIdOrName);
        break;

      // Control Operations
      case "coda_list_controls":
        result = await client.listControls(args.docId, args.limit);
        break;

      case "coda_get_control":
        result = await client.getControl(args.docId, args.controlIdOrName);
        break;

      // Utility Operations
      case "coda_resolve_browser_link":
        result = await client.resolveBrowserLink(args.url);
        break;

      case "coda_get_mutation_status":
        result = await client.getMutationStatus(args.requestId);
        break;

      case "coda_whoami":
        result = await client.whoAmI();
        break;

      // Analytics Operations
      case "coda_list_doc_analytics":
        result = await client.listDocAnalytics(
          args.docId,
          args.days,
          args.limit
        );
        break;

      case "coda_list_page_analytics":
        result = await client.listPageAnalytics(
          args.docId,
          args.days,
          args.limit
        );
        break;

      // Automation Operations
      case "coda_trigger_automation":
        result = await client.triggerAutomation(args.docId, args.ruleId);
        break;

      // Knowledge Base Helpers
      case "coda_search_docs":
        result = await client.searchDocs(args.query, args.limit);
        break;

      case "coda_get_doc_structure":
        result = await client.getDocStructure(args.docId);
        break;

      case "coda_search_table":
        result = await client.searchTable(
          args.docId,
          args.tableIdOrName,
          args.query,
          args.limit
        );
        break;

      case "coda_get_page_with_content":
        result = await client.getPageWithContent(
          args.docId,
          args.pageIdOrName,
          args.outputFormat || "markdown"
        );
        break;

      case "coda_list_all_rows":
        result = await client.listAllRows(
          args.docId,
          args.tableIdOrName,
          args.useColumnNames !== undefined ? args.useColumnNames : true,
          args.maxRows || 500
        );
        break;

      default:
        throw new Error(`Unknown tool: ${name}`);
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: `Error: ${error.message}`,
        },
      ],
      isError: true,
    };
  }
});

// ============================================================================
// Start Server
// ============================================================================

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Coda MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
