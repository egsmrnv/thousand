import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { lanCredentials } from "./lan-tls.ts";
import { networkInterfaces } from "node:os";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { attachNetwork } from "./network.ts";

// Serve only the LAN build. Never expose the development server or the source tree.
// Раздаём только LAN-сборку. Сервер разработки и исходники остаются на компьютере.
const addresses = Object.entries(networkInterfaces()).sort(([a], [b]) => Number(b === "en0") - Number(a === "en0")).flatMap(([, list]) => list ?? []).filter(item => item.family === "IPv4" && !item.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address));
const address = process.env.LAN_ADDRESS ?? addresses[0]?.address;
if (!address || !addresses.some(item => item.address === address))
    throw new Error("Set LAN_ADDRESS to the private IPv4 address of your Wi-Fi interface.");

const port = Number(process.env.LAN_PORT ?? 8080);
const lan = "https://" + address + ":" + port + "/";
const root = fileURLToPath(new URL("../web/dist-lan/", import.meta.url));
const types: Record<string, string> = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", woff2: "font/woff2", png: "image/png", webp: "image/webp", wav: "audio/wav", ico: "image/x-icon" };
const files = new Map<string, string>();
for (const name of readdirSync(root, { recursive: true, withFileTypes: true }))
    if (name.isFile()) {
        const file = join(name.parentPath, name.name);
        files.set("/" + file.slice(root.length).replaceAll("\\", "/"), file);
    }

function serve(req: IncomingMessage, res: ServerResponse): void {
    api(req, res, () => {
        const path = req.url?.split("?")[0] ?? "";
        const file = files.get(path === "/" ? "/index.html" : path);
        if (!file || req.method !== "GET" && req.method !== "HEAD") {
            res.writeHead(404);
            res.end();
            return;
        }

        const content = readFileSync(file);
        res.writeHead(200, {
            "Content-Type": types[file.split(".").at(-1) ?? ""] ?? "application/octet-stream",
            "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"
        });
        res.end(content);
    });
}

const server = createServer(serve);
const wifi = createSecureServer(lanCredentials(address), serve);
const api = attachNetwork(server, lan, undefined, wifi);
server.listen(port, "127.0.0.1", () => console.log("Thousand · http://localhost:" + port + "/"));
wifi.listen(port, address, () => console.log("Wi-Fi · " + lan));

for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => server.close());
