import { createServer } from "node:http";
import { isIP } from "node:net";
import { isAbsolute } from "node:path";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { Server as SecureServer } from "node:https";
import { TLSSocket } from "node:tls";
import type { AddressInfo } from "node:net";
import { attachRooms } from "./rooms.ts";
import { createAccounts } from "./accounts.ts";

export function attachNetwork(server: Server, lan?: string, directory?: string, secureServer?: SecureServer, env = process.env) {
    return mountNetwork(server, createAccounts(directory, env), { lan, secureServer });
}

// ##############
// Single-host deployment behind a TLS reverse proxy.
// Один сервер за локальным обратным прокси с TLS.
// ##############

export function createOnlineServer(env = process.env): Server {
    const origin = env.PUBLIC_ORIGIN;
    if (!origin || !URL.canParse(origin) || !origin.startsWith("https://") || new URL(origin).origin !== origin)
        throw new Error("PUBLIC_ORIGIN must be a canonical HTTPS origin without a trailing slash.");
    if (!env.DATA_DIR || !isAbsolute(env.DATA_DIR))
        throw new Error("DATA_DIR must be an absolute path outside the web root.");
    if (!env.SMTP_FROM?.trim() || !env.SMTP_URL || !URL.canParse(env.SMTP_URL) || !/^smtps?:\/\//.test(env.SMTP_URL) || !new URL(env.SMTP_URL).hostname)
        throw new Error("Configure SMTP_FROM and SMTP_URL. Online mode has no test mailbox.");
    if (env.YANDEX_CLIENT_ID || env.YANDEX_CLIENT_SECRET || env.YANDEX_REDIRECT_URI) {
        if (!env.YANDEX_CLIENT_ID?.trim() || !env.YANDEX_CLIENT_SECRET?.trim() || env.YANDEX_REDIRECT_URI !== origin + "/api/account/callback")
            throw new Error("Configure all YANDEX credentials with the exact HTTPS callback or omit them all.");
    }

    const server = createServer();
    const api = mountNetwork(server, createAccounts(env.DATA_DIR, env), { proxyOrigin: origin });
    server.on("request", (req, res) => api(req, res, () => {
        res.writeHead(404);
        res.end();
    }));
    return server;
}

type NetworkOptions = { lan?: string; secureServer?: SecureServer; proxyOrigin?: string };

function mountNetwork(server: Server, accounts: ReturnType<typeof createAccounts>, { lan, secureServer, proxyOrigin }: NetworkOptions) {
    const address = lan ? new URL(lan).hostname : undefined;

    function local(req: IncomingMessage): boolean {
        const address = req.socket.remoteAddress;
        const port = (server.address() as AddressInfo)?.port;
        return (address === "::1" || address === "127.0.0.1" || address === "::ffff:127.0.0.1") && ["localhost", "127.0.0.1", "[::1]"].some(host => req.headers.host === host + ":" + port);
    }

    function permitted(req: IncomingMessage): boolean {
        // Only the dedicated loopback listener accepts headers overwritten by the proxy.
        // Только отдельный локальный порт принимает заголовки, заменённые прокси.
        if (proxyOrigin) {
            const ip = req.headers["x-real-ip"];
            return req.socket.localAddress === "127.0.0.1" && req.socket.remoteAddress === "127.0.0.1" &&
                "https://" + req.headers.host === proxyOrigin && req.headers["x-forwarded-proto"] === "https" &&
                typeof ip === "string" && isIP(ip) !== 0;
        }
        if (req.socket instanceof TLSSocket)
            return !!secureServer && !!lan && req.socket.encrypted && req.socket.localAddress === address && "https://" + req.headers.host + "/" === lan;
        return local(req);
    }

    const rooms = attachRooms(server, {
        inviteBase: proxyOrigin ? proxyOrigin + "/" : lan,
        allowed: req => permitted(req) && req.headers.origin === (proxyOrigin ?? (req.socket instanceof TLSSocket ? "https://" : "http://") + req.headers.host),
        store: accounts.store,
        account: accounts.account,
        recordRoom: accounts.recordRoom
    });
    secureServer?.on("upgrade", rooms.upgrade);

    const listeners = secureServer ? [server, secureServer] : [server];
    let stopping = false;
    let listenersLeft = listeners.length;
    let requests = 0;

    function disposeAccountsWhenIdle(): void {
        if (listenersLeft === 0 && requests === 0)
            accounts.dispose();
    }

    // HTTP close waits for upgraded sockets. Dispose the shared room transport first,
    // then close both LAN listeners and keep SQLite alive until account requests settle.
    // HTTP close ждёт закрытия WebSocket. Сначала освобождаем общий транспорт комнат,
    // затем закрываем оба LAN-слушателя и ждём завершения запросов к SQLite.
    for (const listener of listeners) {
        const close = listener.close.bind(listener);
        listener.close = callback => {
            if (!stopping) {
                stopping = true;
                secureServer?.off("upgrade", rooms.upgrade);
                rooms.dispose();
                for (const other of listeners)
                    if (other !== listener) other.close();
            }
            return close(callback);
        };
        listener.once("close", () => {
            listenersLeft--;
            disposeAccountsWhenIdle();
        });
    }

    return function api(req: IncomingMessage, res: ServerResponse, next: () => void): void {
        if (!req.url?.startsWith("/api/account"))
            return next();
        if (stopping) {
            res.writeHead(503);
            res.end();
        } else if (permitted(req)) {
            res.once("finish", () => {
                if (res.hasHeader("Set-Cookie")) rooms.revalidate();
            });
            requests++;
            void accounts.handle(req, res, rooms.active, proxyOrigin, rooms.activeRoom).catch(() => res.destroy()).finally(() => {
                requests--;
                disposeAccountsWhenIdle();
            });
        } else {
            res.writeHead(403);
            res.end();
        }
    };
}
