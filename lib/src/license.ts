/**
 * Client-side license key verification for @firecms/neat.
 *
 * License keys are ECDSA P-256 signatures over a JSON payload.
 * Format: NEAT-<base64url(payload)>.<base64url(signature)>
 *
 * The public key is embedded here; the private key lives on the server.
 * Verification uses the Web Crypto API — zero dependencies.
 */

// ── Public key (ECDSA P-256) ──
// This will be replaced with the real key after running keygen/generate-keypair.ts
const NEAT_PUBLIC_KEY_JWK: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x: "n9A9jNvLNR6QJaPP4ZdpbXtPFz3ASUfeeQm11Jd53Rg",
    y: "EoG5ezJ3hr4c62JjpsyabotdFeU-A1LyH-qHyabnKc0",
    key_ops: ["verify"],
    ext: true,
};

export interface LicensePayload {
    /** The licensed domain. A key that covers several keeps the first here,
     *  so a Neat build from before `domains` existed still accepts it there. */
    domain: string;
    /** Every domain the key covers, `domain` included. Optional: older keys
     *  name a single domain. */
    domains?: string[];
    email: string;
    iat: number;
}

/** The domains a payload covers: `domains` when present, else `domain`. */
function licensedDomains(payload: LicensePayload): string[] {
    const listed = Array.isArray(payload.domains)
        ? payload.domains.filter((d): d is string => typeof d === "string" && d.length > 0)
        : [];
    return listed.length > 0 ? listed : [payload.domain];
}

export interface LicenseResult {
    valid: boolean;
    payload?: LicensePayload;
    reason?: string;
}

/**
 * Decodes a base64url string to a Uint8Array.
 */
// Uint8Array is generic over its backing store since TypeScript 5.7 and defaults
// to ArrayBufferLike, which admits SharedArrayBuffer and so is not a BufferSource.
// This one is always backed by a plain ArrayBuffer, so say so and it can be passed
// straight to TextDecoder and WebCrypto.
function base64urlToBytes(b64url: string): Uint8Array<ArrayBuffer> {
    // Restore standard base64 characters
    let b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
    // Add padding if needed
    while (b64.length % 4 !== 0) b64 += "=";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

// The Neat editor, where buyers export their gradients as PNGs and videos. It
// lives at neat.corabase.dev; it moved there from neat.rebase.pro, and before
// that from neat.firecms.co. Both old names redirect and stay accepted.
const NEAT_EDITOR_HOSTNAMES = ["neat.corabase.dev", "neat.rebase.pro", "neat.firecms.co"];

/**
 * Checks whether the current hostname matches the licensed domain.
 * - Exact match: hostname === domain
 * - Subdomain match: hostname ends with .domain
 * - Development hosts are always allowed.
 * - The Neat editor accepts a key for any domain, so a buyer can export
 *   without the watermark. No other site can claim those hostnames.
 */
function isDomainMatch(licenseDomain: string): boolean {
    // In non-browser environments (SSR, Node), skip domain check
    if (typeof window === "undefined" || !window.location) return true;

    const hostname = window.location.hostname.toLowerCase();
    const domain = licenseDomain.toLowerCase();

    // Development hosts — always allowed
    if (
        hostname === "localhost" ||
        hostname === "127.0.0.1" ||
        hostname === "0.0.0.0" ||
        hostname === "[::1]" ||
        hostname.endsWith(".localhost")
    ) {
        return true;
    }

    if (NEAT_EDITOR_HOSTNAMES.includes(hostname)) return true;

    // Exact match
    if (hostname === domain) return true;

    // Subdomain match: hostname ends with ".domain"
    if (hostname.endsWith("." + domain)) return true;

    return false;
}

/**
 * Verifies a Neat license key.
 *
 * Returns `{ valid: true, payload }` if the signature is valid AND the
 * current hostname matches the licensed domain.
 *
 * This function never throws — it returns `{ valid: false }` on any error.
 */
export async function verifyLicenseKey(licenseKey: string): Promise<LicenseResult> {
    try {
        // Check Web Crypto availability
        if (
            typeof crypto === "undefined" ||
            !crypto.subtle ||
            typeof crypto.subtle.verify !== "function"
        ) {
            return { valid: false, reason: "Web Crypto API not available (page must be served over HTTPS)" };
        }

        // Parse key format: NEAT-<payload>.<signature>
        const cleanKey = licenseKey.trim();
        if (!cleanKey.startsWith("NEAT-")) return { valid: false, reason: "Key must start with \"NEAT-\" prefix" };

        const rest = cleanKey.slice(5); // Remove "NEAT-" prefix
        const dotIndex = rest.indexOf(".");
        if (dotIndex === -1) return { valid: false, reason: "Invalid key format: missing separator" };

        const payloadB64 = rest.slice(0, dotIndex);
        const signatureB64 = rest.slice(dotIndex + 1);

        if (!payloadB64 || !signatureB64) return { valid: false, reason: "Invalid key format: empty payload or signature" };

        // Decode payload
        // base64urlToBytes allocates a Uint8Array that exactly owns its buffer, so
        // the bytes can be handed to TextDecoder and WebCrypto directly. Copying out
        // .buffer was redundant, and its type widened to ArrayBufferLike — which
        // includes SharedArrayBuffer and so is not assignable to BufferSource.
        const payloadBytes = base64urlToBytes(payloadB64);
        const payloadJson = new TextDecoder().decode(payloadBytes);
        const payload: LicensePayload = JSON.parse(payloadJson);

        // Validate payload structure
        if (!payload.domain || typeof payload.domain !== "string") return { valid: false, reason: "Invalid payload: missing domain" };

        // Check domain match against every domain the key covers
        const domains = licensedDomains(payload);
        if (!domains.some(isDomainMatch)) {
            const hostname = typeof window !== "undefined" && window.location ? window.location.hostname : "unknown";
            const named = domains.map((d) => `"${d}"`).join(", ");
            return { valid: false, reason: `Domain mismatch: key is for ${named} but current hostname is "${hostname}"` };
        }

        // Decode signature
        const signatureBytes = base64urlToBytes(signatureB64);

        // Import public key
        const publicKey = await crypto.subtle.importKey(
            "jwk",
            NEAT_PUBLIC_KEY_JWK,
            { name: "ECDSA", namedCurve: "P-256" },
            false,
            ["verify"]
        );

        // Verify signature over the raw payload bytes (UTF-8 JSON)
        const valid = await crypto.subtle.verify(
            { name: "ECDSA", hash: "SHA-256" },
            publicKey,
            signatureBytes,
            payloadBytes
        );

        return valid ? { valid: true, payload } : { valid: false, reason: "Signature verification failed" };
    } catch (e) {
        return { valid: false, reason: `Unexpected error: ${e instanceof Error ? e.message : String(e)}` };
    }
}

/**
 * Updates the embedded public key at build time.
 * This is a convenience for the keygen tooling — not called at runtime.
 */
export function _getPublicKeyJwk(): JsonWebKey {
    return NEAT_PUBLIC_KEY_JWK;
}
