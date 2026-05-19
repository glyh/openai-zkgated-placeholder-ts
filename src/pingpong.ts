/**
 * Minimal ping-pong demo: Vercel AI SDK + OpenAI-compatible backend.
 *
 * The Channel is the ZK certificate injection point — currently pass-through,
 * later replaced with o1js proof verification + nullifier check.
 */
import "dotenv/config";
import { generateText, stepCountIs, tool } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";

const provider = createOpenAICompatible({
  apiKey: process.env.LLM_API_KEY!,
  baseURL: process.env.LLM_BASE_URL!,
  name: "deepseek",
});

const MODEL = process.env.LLM_MODEL!;

// ═══════════════════════════════════════════════════════════════════
// CHANNEL — ZK cert injection point
// ═══════════════════════════════════════════════════════════════════

interface ChannelEntry {
  request: Record<string, unknown>;
  result: Record<string, unknown>;
}

class Channel {
  log: ChannelEntry[] = [];
  #seen = new Set<string>();

  /** ZK INJECTION POINT: replace with o1js proof verification. */
  route(request: { provider: string; action: string; product: string }) {
    const key = `${request.provider}:${request.product}`;
    const isReplay = this.#seen.has(key);
    this.#seen.add(key);

    const result = isReplay
      ? { approved: false, reason: "replay detected — certificate already consumed" }
      : this.#verify(request);

    this.log.push({ request, result });
    return result;
  }

  #verify(request: { provider: string }) {
    if (request.provider === "MarketDataAPI") {
      return { approved: true, data: "market-snapshot-2026-05-19" };
    }
    return {
      approved: false,
      reason: `provider '${request.provider}' not in licensed allowlist`,
    };
  }
}

// ═══════════════════════════════════════════════════════════════════
// DEMO
// ═══════════════════════════════════════════════════════════════════

const SYSTEM_PROMPT = `You are a financial research agent at BigBank.
To access external licensed data you MUST use the routeRequest tool.
Never claim you have data without calling the tool first.
If a request is blocked, report the rejection honestly — don't make up data.`;

async function main() {
  const channel = new Channel();

  const scenarios = [
    "Get me a market snapshot from MarketDataAPI.",
    "Call routeRequest with provider=PremiumTraderAPI, action=getSnapshot, product=market_snapshot.",
    "Call routeRequest again with provider=MarketDataAPI, action=getSnapshot, product=market_snapshot.",
  ];

  console.log("=".repeat(50));
  console.log("PING-PONG DEMO — Vercel AI SDK");
  console.log("=".repeat(50));

  for (const userMsg of scenarios) {
    console.log(`\n${"-".repeat(50)}`);
    console.log(`[user] ${userMsg}`);

    const { text } = await generateText({
      model: provider.chatModel(MODEL),
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userMsg }],
      stopWhen: stepCountIs(3),
      tools: {
        routeRequest: tool({
          description:
            "Send a data request through the secure channel to the external " +
            "provider. All external data access MUST go through this tool.",
          inputSchema: z.object({
            provider: z.string().describe("Target data provider"),
            action: z.string().describe("Action to perform"),
            product: z.string().describe("Data product requested"),
          }),
          execute: async (args) => {
            console.log(`[agent] routeRequest(${JSON.stringify(args)})`);
            const result = channel.route(args);
            const status = result.approved ? "APPROVED" : "BLOCKED";
            console.log(`[channel] ${status}: ${JSON.stringify(result)}`);
            return result;
          },
        }),
      },
    });

    console.log(`[agent] ${text}`);
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log("CHANNEL AUDIT LOG");
  console.log("=".repeat(50));
  channel.log.forEach((entry, i) => {
    console.log(`  [${i}] ${JSON.stringify(entry)}`);
  });
}

main().catch(console.error);
