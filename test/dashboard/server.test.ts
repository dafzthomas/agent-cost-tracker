import { describe, expect, it } from "vitest";
import { startDashboard } from "../../src/dashboard/server.js";

describe("startDashboard", () => {
  it("reports a controlled error when the port is already in use", async () => {
    const firstServer = await startDashboard({ port: 0 });
    const address = firstServer.address();
    const port = typeof address === "object" && address ? address.port : 0;

    try {
      await expect(startDashboard({ port })).rejects.toThrow(`Port ${port} is unavailable`);
    } finally {
      await new Promise<void>((resolve, reject) => {
        firstServer.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});
