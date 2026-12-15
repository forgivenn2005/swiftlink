import { describe, it, expect } from "vitest";
import request from "supertest";
import app from "../src/app.js";

describe("Health API", () => {
  it("returns healthy server status", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("rejects unknown routes", async () => {
    const res = await request(app).get("/unknown");

    expect(res.status).toBe(404);
  });
});