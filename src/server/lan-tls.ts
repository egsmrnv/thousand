import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ServerOptions } from "node:https";

// The development certificate is local to this computer. Never install a trust root.
// Тестовый сертификат остаётся на компьютере. Системное доверие не меняем.
export function lanCredentials(address: string): ServerOptions {
    const { LAN_TLS_KEY, LAN_TLS_CERT } = process.env;
    if (LAN_TLS_KEY || LAN_TLS_CERT) {
        if (!LAN_TLS_KEY || !LAN_TLS_CERT)
            throw new Error("Set both LAN_TLS_KEY and LAN_TLS_CERT.");
        return { key: readFileSync(LAN_TLS_KEY), cert: readFileSync(LAN_TLS_CERT) };
    }

    const directory = join(homedir(), ".thousand", "tls");
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const key = join(directory, address + ".key");
    const cert = join(directory, address + ".crt");
    if (!existsSync(key) || !existsSync(cert) || new X509Certificate(readFileSync(cert)).validToDate.getTime() <= Date.now()) {
        execFileSync("openssl", [
            "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "90",
            "-subj", "/CN=" + address, "-addext", "subjectAltName=IP:" + address,
            "-addext", "basicConstraints=critical,CA:FALSE", "-addext", "extendedKeyUsage=serverAuth",
            "-keyout", key, "-out", cert
        ], { stdio: "pipe" });
    }
    const certificate = readFileSync(cert);
    console.log("LAN · self-signed certificate · " + cert);
    console.log("SHA-256 · " + new X509Certificate(certificate).fingerprint256);
    return { key: readFileSync(key), cert: certificate };
}
