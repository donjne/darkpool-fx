/**
 * WSL2 IPv6 workaround — loaded via NODE_OPTIONS=--require before any module.
 *
 * Root cause: Node.js 24 Happy Eyeballs v2 tries IPv6 in parallel with IPv4.
 * WSL2 has no IPv6 route, so any host with AAAA records causes AggregateError
 * ETIMEDOUT. This affects:
 *   - globalThis.fetch (backed by undici) → relayer SDK calls
 *   - undici.Pool (used by Hardhat's HttpProvider) → eth_call / eth_sendTransaction
 *
 * Fix 1: dns.setDefaultResultOrder('ipv4first') — resolver returns IPv4 first,
 *         Happy Eyeballs only tries IPv4.
 * Fix 2: Patch undici.Pool to pass connect:{family:4} — belt-and-suspenders for
 *         pools created before DNS resolution returns.
 * Fix 3: Replace globalThis.fetch with https.request-based implementation that
 *         also passes family:4 explicitly.
 *
 * Usage:
 *   NODE_OPTIONS="--require ./scripts/fetch-patch.cjs" npx hardhat run ...
 */
"use strict";

const dns   = require("dns");
const https = require("https");
const http  = require("http");

// ─── Fix 1: IPv4-first DNS ───────────────────────────────────────────────────
dns.setDefaultResultOrder("ipv4first");

// ─── Fix 2: Patch undici.Pool to force IPv4 connections ──────────────────────
// Hardhat's HttpProvider does: const { Pool } = require("undici"); new Pool(origin)
// We replace Pool in the module cache so Hardhat gets our version.
try {
    const undici = require("undici");
    const OriginalPool = undici.Pool;
    class Ipv4Pool extends OriginalPool {
        constructor(origin, opts) {
            super(origin, Object.assign({}, opts || {}, {
                connect: Object.assign({ family: 4 }, (opts || {}).connect || {}),
            }));
        }
    }
    undici.Pool = Ipv4Pool;

    // Also patch the global dispatcher so undici.fetch / undici.request use IPv4
    const { Agent, setGlobalDispatcher } = undici;
    setGlobalDispatcher(new Agent({ connect: { family: 4 } }));

    console.log("[fetch-patch] undici.Pool patched + global dispatcher set to IPv4");
} catch (e) {
    console.warn("[fetch-patch] undici patch skipped:", e.message);
}

// ─── Fix 3: Replace globalThis.fetch ─────────────────────────────────────────
// The relayer SDK uses the bare `fetch` global in its CJS bundle.
// Patching globalThis.fetch gives us a fallback that definitely uses IPv4.
function normalizeHeaders(init) {
    if (!init || !init.headers) return {};
    const h = init.headers;
    if (typeof h.entries === "function") {
        const out = {};
        for (const [k, v] of h.entries()) out[k] = v;
        return out;
    }
    if (Array.isArray(h)) {
        const out = {};
        for (const [k, v] of h) out[k] = v;
        return out;
    }
    return h;
}

function toBuffer(body) {
    if (!body) return null;
    if (Buffer.isBuffer(body)) return body;
    if (typeof body === "string") return Buffer.from(body, "utf8");
    if (body instanceof Uint8Array) return Buffer.from(body);
    return Buffer.from(String(body), "utf8");
}

globalThis.fetch = function wsl2Fetch(url, init) {
    return new Promise(function (resolve, reject) {
        const u = new URL(url.toString());
        const lib = u.protocol === "https:" ? https : http;
        const bodyBuf = toBuffer(init && init.body);
        const headers = normalizeHeaders(init);
        if (bodyBuf && !headers["content-length"] && !headers["Content-Length"]) {
            headers["content-length"] = String(bodyBuf.length);
        }
        const opts = {
            hostname: u.hostname,
            port:     u.port ? Number(u.port) : (u.protocol === "https:" ? 443 : 80),
            path:     (u.pathname || "/") + (u.search || ""),
            method:   (init && init.method ? init.method : "GET").toUpperCase(),
            headers:  headers,
            family:   4,
        };
        const req = lib.request(opts, function (res) {
            const chunks = [];
            res.on("data", function (c) { chunks.push(c); });
            res.on("end",  function () {
                const body = Buffer.concat(chunks);
                const status = res.statusCode || 200;
                const responseHeaders = new Headers(res.headers);
                try {
                    resolve(new Response(body, { status: status, headers: responseHeaders }));
                } catch (_) {
                    resolve({
                        ok:      status >= 200 && status < 300,
                        status:  status,
                        headers: responseHeaders,
                        text:    function () { return Promise.resolve(body.toString("utf8")); },
                        json:    function () { return Promise.resolve(JSON.parse(body.toString("utf8"))); },
                    });
                }
            });
        });
        req.on("error", reject);
        if (bodyBuf) req.write(bodyBuf);
        req.end();
    });
};

console.log("[fetch-patch] dns ipv4first + undici.Pool patched + globalThis.fetch replaced");
