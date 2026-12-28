import { createServer } from "node:http";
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
const lan = "http://" + address + ":" + port + "/";
const root = fileURLToPath(new URL("../web/dist-lan/", import.meta.url));
const types: Record<string, string> = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", woff2: "font/woff2", png: "image/png", webp: "image/webp", wav: "audio/wav", ico: "image/x-icon" };
const files = new Map<string, string>();
for (const name of readdirSync(root, { recursive: true, withFileTypes: true }))
    if (name.isFile()) {
        const file = join(name.parentPath, name.name);
        files.set("/" + file.slice(root.length).replaceAll("\\", "/"), file);
    }

const server = createServer((req, res) => {
    const local = req.socket.localAddress;
    if (local !== address && local !== "127.0.0.1") {
        res.writeHead(403);
        res.end();
        return;
    }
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
});
const api = attachNetwork(server, lan);
server.listen(port, "0.0.0.0", () => {
    console.log("Thousand · http://localhost:" + port + "/");
    console.log("Wi-Fi · " + lan);
});
