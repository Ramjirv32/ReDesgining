import { Container } from "@cloudflare/containers";

export class GoBackend extends Container {
  defaultPort = 9000;
  sleepAfter = "10h";
}

export default {
  async fetch(request, env) {
    const id = env.GO_BACKEND.idFromName("default");
    const container = env.GO_BACKEND.get(id);
    const url = new URL(request.url);
    const path = url.pathname;

    const isPublicGet = request.method === "GET" && (
      path.startsWith("/api/events") ||
      path.startsWith("/api/play") ||
      path.startsWith("/api/dining") ||
      path.startsWith("/api/mobile")
    );

    if (path !== "/health" && path !== "/api/health" && request.method !== "OPTIONS" && request.headers.get("X-Ticpin-Internal") !== "ticpin-ssr-secret" && !isPublicGet) {
      const origin = request.headers.get("Origin");
      const referer = request.headers.get("Referer");

      const isAllowedOrigin = (urlStr) => {
        if (!urlStr) return false;
        try {
          const parsed = new URL(urlStr);
          const host = parsed.hostname;
          return host === "ticpin.in" || host === "www.ticpin.in" || host.endsWith(".ticpin.in") ||
            host === "ticpin.io" || host === "www.ticpin.io" || host.endsWith(".ticpin.io") ||
            host === "localhost" || host === "127.0.0.1" || host === "re-desgining.vercel.app" ||
            host === "new.itzrvm2337.workers.dev";
        } catch (e) {
          return false;
        }
      };

      const userAgent = request.headers.get("User-Agent") || "";
      if (userAgent.toLowerCase().startsWith("curl/") || userAgent.toLowerCase().includes("libcurl")) {
        return new Response("Forbidden: Direct API access blocked", { status: 403 });
      }

      const secFetchMode = request.headers.get("Sec-Fetch-Mode");
      // If Origin or Referer are present, they must be allowed.
      if (origin || referer) {
        if (!isAllowedOrigin(origin) && !isAllowedOrigin(referer)) {
          return new Response("Forbidden: Access Denied", { status: 403 });
        }
      } else if (!secFetchMode) {
        // If neither Origin/Referer nor Sec-Fetch-Mode is present, and it's not a browser request (e.g. server components fetch),
        // we can allow it as a server-to-server request, provided it doesn't match a blocked user agent.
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

    // Explicitly copy non-enumerable secrets from env
    const explicitSecrets = [
      "DATABASE_URL", "JWT_SECRET", "CLOUDINARY_URL", "FIREBASE_API_KEY", "FIREBASE_APP_ID",
      "RAZORPAY_KEY_ID", "NEXT_PUBLIC_RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET",
      "CASHFREE_CLIENT_ID", "CASHFREE_CLIENT_SECRET", "CASHFREE_VERIFICATION_CLIENT_ID", "CASHFREE_VERIFICATION_CLIENT_SECRET",
      "PLAY_APP_PASSWORD", "DINING_APP_PASSWORD", "EVENTS_APP_PASSWORD", "ADMIN_APP_PASSWORD", "WHATSAPP_BEARER_TOKEN",
      "TWILIO_ACCOUNT_SID", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET", "TWILIO_SERVICE_SID"
    ];
    for (const key of explicitSecrets) {
      if (env[key] !== undefined) {
        envVars[key] = String(env[key]);
      }
    }

    await container.start({ envVars });
    return await container.fetch(request);
  },
};
