import { Hono } from "hono";

const app = new Hono();

app.get("/", (c) => c.html("<h1>Welcome to Deno!</h1>"));

app.get("/api", (c) =>
  c.json({
    message: "Hello, world!",
    time: new Date().toISOString(),
  }));

export default app;
