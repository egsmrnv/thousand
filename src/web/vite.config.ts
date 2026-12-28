import { Server } from "node:http";
import { defineConfig } from "vite";
import { attachNetwork } from "../server/network.ts";

export default defineConfig({
    plugins: [{
        name: "local-rooms",
        apply: "serve",
        configureServer(server) {
            if (server.httpServer instanceof Server)
                server.middlewares.use(attachNetwork(server.httpServer));
        }
    }],
    build: {
        rolldownOptions: {
            output: {
                codeSplitting: {
                    groups: [
                        { name: "react", test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ }
                    ]
                }
            }
        }
    }
});
