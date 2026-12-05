import { defineConfig } from "vite";
import { createCampusApp } from "./backend/server.ts";

export default defineConfig({
  plugins: [{
    name: "campus-api",
    configureServer(server) {
      const app = createCampusApp(process.env.CAMPUS_DB ?? "campus.db");
      server.httpServer?.once("close", app.close);
      server.middlewares.use((request, response, next) => {
        if (request.url?.startsWith("/api/")) return void app.handle(request, response);
        next();
      });
    },
  }],
});
