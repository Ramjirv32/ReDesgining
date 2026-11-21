import { NextRequest, NextResponse } from "next/server";

const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || "http://localhost:5678/webhook/tickpin-customer-agent/chat";
const N8N_INSTANCE_ID = "aa2f356811f2225a6042589b184a6eb48abe71495734f16c1108ceb1fba38b54";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { message, sessionId = "default_session", userState } = body;

    if (!message || typeof message !== "string") {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    // Enhance prompt with user's authentication context so the agent knows whether user is logged in
    const authContext = userState?.isLoggedIn
      ? `[AUTHENTICATION CONTEXT: User is LOGGED IN. Name: ${userState.name}, Phone: ${userState.phone}, Email: ${userState.email}, Verified: true]`
      : `[AUTHENTICATION CONTEXT: User is a GUEST / NOT LOGGED IN. Do NOT reveal active QR codes or private attendee data without login]`;

    const chatInputWithContext = `${authContext}\nCustomer query: ${message.trim()}`;

    // Forward to n8n AI Agent (Powered by Amazon Bedrock Qwen3 32B)
    const n8nResponse = await fetch(N8N_WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Instance-Id": N8N_INSTANCE_ID,
      },
      body: JSON.stringify({
        action: "sendMessage",
        chatInput: chatInputWithContext,
        sessionId: sessionId,
      }),
    });

    if (!n8nResponse.ok) {
      const errorText = await n8nResponse.text();
      console.error("n8n webhook error:", n8nResponse.status, errorText);
      return NextResponse.json(
        { error: "AI Agent service temporarily unavailable", details: errorText },
        { status: 502 }
      );
    }

    const data = await n8nResponse.json();
    return NextResponse.json({
      reply: data.output || data.response || "I have received your request.",
      sessionId,
      timestamp: new Date().toISOString(),
      agentModel: "Amazon Bedrock (Qwen3 32B)",
    });
  } catch (err: unknown) {
    console.error("Agent chat API error:", err);
    return NextResponse.json(
      { error: "Internal server error connecting to AI agent", message: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
