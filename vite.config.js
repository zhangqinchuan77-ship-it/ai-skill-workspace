import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { attachDbPing } from "./server/db-ping.js";
import { attachVectorPing } from "./server/vector-ping.js";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "db-ping",
      configureServer(server) {
        attachDbPing(server.middlewares);
        attachVectorPing(server.middlewares);
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    headers: {
      "Access-Control-Allow-Private-Network": "true",
    },
  },
});
