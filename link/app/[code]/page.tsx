import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

interface ShortLinkData {
  destination_url?: string;
  event_name?: string;
  city?: string;
  venue_name?: string;
  image_url?: string;
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const backend = (process.env.BACKEND_API_URL || process.env.BACKEND_URL || "https://consolebackendserver.ticpin.in").replace(/\/$/, "");
  try {
    const response = await fetch(`${backend}/api/short-links/${encodeURIComponent(code)}`, { cache: "no-store" });
    if (!response.ok) return { title: "Ticpin" };
    const data = (await response.json()) as ShortLinkData;
    const eventName = data.event_name?.trim();
    if (!eventName) return { title: "Ticpin" };

    const location = (data.city || data.venue_name || "").trim();
    const title = location ? `${eventName} | ${location}` : eventName;
    const description = location
      ? `Buy Tickets for ${eventName} | ${location} on Ticpin`
      : `Buy Tickets for ${eventName} on Ticpin`;
    const image = data.image_url;

    return {
      title: `${title} | Ticpin`,
      description,
      openGraph: {
        title,
        description,
        images: image ? [{ url: image }] : [],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: image ? [image] : [],
      },
    };
  } catch {
    return { title: "Ticpin" };
  }
}

export default async function ShortLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const backend = (process.env.BACKEND_API_URL || process.env.BACKEND_URL || "https://consolebackendserver.ticpin.in").replace(/\/$/, "");
  const response = await fetch(`${backend}/api/short-links/${encodeURIComponent(code)}`, { cache: "no-store" });
  if (!response.ok) notFound();
  const data = (await response.json()) as ShortLinkData;
  if (!data.destination_url) notFound();
  let targetUrl = data.destination_url;
  if (targetUrl.startsWith("http://localhost:3000")) {
    targetUrl = targetUrl.replace("http://localhost:3000", "https://ticpin.in");
  } else if (targetUrl.startsWith("http://127.0.0.1:3000")) {
    targetUrl = targetUrl.replace("http://127.0.0.1:3000", "https://ticpin.in");
  }

  const headersList = await headers();
  const userAgent = headersList.get("user-agent") || "";
  const isBot = /bot|crawler|spider|whatsapp|facebookexternalhit|twitterbot|telegrambot|slackbot|discordbot/i.test(userAgent);
  if (!isBot) {
    redirect(targetUrl);
  }

  return (
    <div style={{ padding: "2rem", fontFamily: "sans-serif", textAlign: "center" }}>
      <p>Redirecting to <a href={targetUrl}>{targetUrl}</a>...</p>
      <script dangerouslySetInnerHTML={{ __html: `window.location.href = ${JSON.stringify(targetUrl)};` }} />
    </div>
  );
}
