import { Container } from "@cloudflare/containers";

export class GoBackend extends Container {
  defaultPort = 9000;
}

export default {
  async fetch(request, env) {
    const id = env.GO_BACKEND.idFromName("default");
    const container = env.GO_BACKEND.get(id);
    const url = new URL(request.url);
    const path = url.pathname;

    if (path !== "/health" && path !== "/api/health" && request.method !== "OPTIONS") {
      const origin = request.headers.get("Origin");
      const referer = request.headers.get("Referer");

      const isAllowedOrigin = (urlStr) => {
        if (!urlStr) return false;
        try {
          const parsed = new URL(urlStr);
          return parsed.hostname === "ticpin.in" || parsed.hostname === "www.ticpin.in" || parsed.hostname.endsWith(".ticpin.in");
        } catch (e) {
          return false;
        }
      };

      const userAgent = request.headers.get("User-Agent") || "";
      if (userAgent.toLowerCase().startsWith("curl/") || userAgent.toLowerCase().includes("libcurl")) {
        return new Response("Forbidden: Direct API access blocked", { status: 403 });
      }

      const secFetchMode = request.headers.get("Sec-Fetch-Mode");
      if (!secFetchMode) {
        return new Response("Forbidden: Browser request expected", { status: 403 });
      }

      if (!isAllowedOrigin(origin) && !isAllowedOrigin(referer)) {
        return new Response("Forbidden: Access Denied", { status: 403 });
      }
    }

    // Extract and map all environment variables to the container
    const envVars = {};
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        envVars[key] = String(value);
      } else if (value && typeof value === "object" && key === "FIREBASE_SERVICE_ACCOUNT_JSON") {
        envVars[key] = JSON.stringify(value);
      }
    }

    await container.start({ envVars });
    return await container.fetch(request);
  },
};
