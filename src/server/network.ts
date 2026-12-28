import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { attachRooms } from "./rooms.ts";
import { createAccounts } from "./accounts.ts";

export function attachNetwork(server: Server, lan?: string, directory?: string) {
    const accounts = createAccounts(directory);
    const address = lan ? new URL(lan).hostname : undefined;

    function local(req: IncomingMessage): boolean {
        const address = req.socket.remoteAddress;
        const port = (server.address() as AddressInfo)?.port;
        return (address === "::1" || address === "127.0.0.1" || address === "::ffff:127.0.0.1") && ["localhost", "127.0.0.1", "[::1]"].some(host => req.headers.host === host + ":" + port);
    }

    const rooms = attachRooms(server, {
        lan,
        allowed: req => req.headers.origin === "http://" + req.headers.host && (local(req) || (!!lan && req.socket.localAddress === address && req.headers.origin + "/" === lan)),
        account: req => local(req) ? accounts.account(req) : undefined,
        recordRoom: accounts.recordRoom,
        reserved: accounts.reserved
    });

    server.once("close", () => {
        rooms.dispose();
        accounts.dispose();
    });

    return function api(req: IncomingMessage, res: ServerResponse, next: () => void): void {
        if (!req.url?.startsWith("/api/account"))
            return next();
        if (local(req))
            void accounts.handle(req, res, rooms.active);
        else {
            res.writeHead(403);
            res.end();
        }
    };
}
