import { createOnlineServer } from "./network.ts";

const port = Number(process.env.ONLINE_PORT ?? 8081);
if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid ONLINE_PORT.");

const server = createOnlineServer();
server.listen(port, "127.0.0.1", () => console.log("Thousand · " + process.env.PUBLIC_ORIGIN + " · 127.0.0.1:" + port));

for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => server.close());
