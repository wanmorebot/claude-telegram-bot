/**
 * Scheduler initialization for Claude Telegram Bot.
 *
 * Separated from index.ts to avoid circular dependencies.
 * The scheduler uses a standalone Claude query for each task
 * (independent of the interactive session).
 */

import { query } from "@anthropic-ai/claude-agent-sdk";
import { join } from "path";
import type { Bot } from "grammy";
import { Scheduler } from "./scheduler";
import { WORKING_DIR, MCP_SERVERS, ALLOWED_PATHS } from "./config";

let scheduler: Scheduler | null = null;

/**
 * Initialize the scheduler with the bot instance.
 */
export function initScheduler(bot: Bot): Scheduler {
  scheduler = new Scheduler(
    join(WORKING_DIR, "data", "schedules.json"),
    async (prompt: string, chatId: number, taskId: string) => {
      console.log(`[Scheduler] Running task ${taskId}: ${prompt.slice(0, 50)}`);

      try {
        // Use a standalone query — does not interfere with the interactive session
        const queryInstance = query({
          prompt,
          options: {
            model: "claude-sonnet-4-5",
            cwd: WORKING_DIR,
            permissionMode: "bypassPermissions",
            allowDangerouslySkipPermissions: true,
            mcpServers: MCP_SERVERS,
            additionalDirectories: ALLOWED_PATHS,
          },
        });

        // Collect the response
        const responseParts: string[] = [];
        for await (const event of queryInstance) {
          if (event.type === "assistant") {
            for (const block of event.message.content) {
              if (block.type === "text") {
                responseParts.push(block.text);
              }
            }
          }
        }

        const result = responseParts.join("") || "（無回應）";

        // Truncate to fit Telegram message limit
        const maxLen = 3900;
        const truncated =
          result.length > maxLen ? result.slice(0, maxLen) + "\n\n…（已截斷）" : result;

        await bot.api.sendMessage(chatId, `⏰ [${taskId}]\n\n${truncated}`);
      } catch (err) {
        console.error(`[Scheduler] Task ${taskId} error:`, err);
        await bot.api.sendMessage(
          chatId,
          `⏰ [${taskId}] ❌ 執行失敗：${String(err).slice(0, 200)}`
        );
      }
    }
  );

  return scheduler;
}

/**
 * Get the scheduler instance (must call initScheduler first).
 */
export function getScheduler(): Scheduler {
  if (!scheduler) {
    throw new Error("Scheduler not initialized. Call initScheduler() first.");
  }
  return scheduler;
}
