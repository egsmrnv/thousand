import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { Server as SecureServer } from "node:https";
import { TLSSocket } from "node:tls";
import type { AddressInfo } from "node:net";
import { attachRooms } from "./rooms.ts";
import { createAccounts } from "./accounts.ts";

export function attachNetwork(server: Server, lan?: string, directory?: string, secureServer?: SecureServer) {
    const accounts = createAccounts(directory);
    const address = lan ? new URL(lan).hostname : undefined;

    function local(req: IncomingMessage): boolean {
        const address = req.socket.remoteAddress;
        const port = (server.address() as AddressInfo)?.port;
        return (address === "::1" || address === "127.0.0.1" || address === "::ffff:127.0.0.1") && ["localhost", "127.0.0.1", "[::1]"].some(host => req.headers.host === host + ":" + port);
    }

    function permitted(req: IncomingMessage): boolean {
        if (req.socket instanceof TLSSocket)
            return !!secureServer && !!lan && req.socket.encrypted && req.socket.localAddress === address && "https://" + req.headers.host + "/" === lan;
        return local(req);
    }

    const rooms = attachRooms(server, {
        lan,
        allowed: req => permitted(req) && req.headers.origin === (req.socket instanceof TLSSocket ? "https://" : "http://") + req.headers.host,
        account: accounts.account,
        recordRoom: accounts.recordRoom
    });
    secureServer?.on("upgrade", rooms.upgrade);

    server.once("close", () => {
        secureServer?.off("upgrade", rooms.upgrade);
        rooms.dispose();
        accounts.dispose();
    });

    return function api(req: IncomingMessage, res: ServerResponse, next: () => void): void {
        if (!req.url?.startsWith("/api/account"))
            return next();
        if (permitted(req)) {
            res.once("finish", () => {
                if (res.hasHeader("Set-Cookie")) rooms.revalidate();
            });
            void accounts.handle(req, res, rooms.active);
        } else {
            res.writeHead(403);
            res.end();
        }
    };
}
