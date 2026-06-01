import { createServer, type Server } from "node:http";
import { aggregateReport } from "../reports/aggregate.js";
import { renderMarkdownReport } from "../reports/markdown.js";
import { openConfiguredDatabase } from "../storage/config.js";
import { renderDashboardHtml } from "./view.js";

export interface DashboardOptions {
  port: number;
  cwd?: string;
  dbPath?: string;
}

export async function startDashboard(options: DashboardOptions): Promise<Server> {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", `http://localhost:${options.port}`);
      const since = url.searchParams.get("since") || undefined;
      const project = url.searchParams.get("project") || undefined;
      const db = await openConfiguredDatabase({ cwd: options.cwd, dbPath: options.dbPath, init: true });
      const [records, prices] = await Promise.all([db.listRecords(), db.listPrices()]);
      db.close();
      const report = aggregateReport(records, prices, { since, project });

      if (url.pathname === "/export") {
        response.writeHead(200, {
          "content-type": "text/markdown; charset=utf-8",
          "content-disposition": "attachment; filename=agent-cost-report.md"
        });
        response.end(renderMarkdownReport(report));
        return;
      }

      if (url.pathname !== "/") {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("Not found");
        return;
      }

      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(renderDashboardHtml(report, { port: options.port, since, project }));
    } catch (error) {
      response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      response.end(error instanceof Error ? error.message : "Unknown error");
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE") {
        reject(new Error(`Port ${options.port} is unavailable; choose another port with --port.`));
        return;
      }
      reject(error);
    });
    server.listen(options.port, "127.0.0.1", resolve);
  });
  console.log(`Agent Cost Tracker dashboard: http://localhost:${options.port}`);
  return server;
}
