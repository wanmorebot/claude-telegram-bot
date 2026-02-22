/**
 * Scheduler for Claude Telegram Bot.
 *
 * Runs cron-based scheduled tasks that send prompts to Claude
 * and deliver results via Telegram.
 */

import { CronJob } from "cron";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname } from "path";

interface ScheduledTask {
  id: string;
  cronExpr: string;
  prompt: string;
  chatId: number;
  description: string;
  createdAt: string;
}

export class Scheduler {
  private tasks: Map<string, { config: ScheduledTask; job: CronJob }> =
    new Map();
  private storePath: string;
  private onExecute: (
    prompt: string,
    chatId: number,
    taskId: string
  ) => Promise<void>;

  constructor(
    storePath: string,
    onExecute: (
      prompt: string,
      chatId: number,
      taskId: string
    ) => Promise<void>
  ) {
    this.storePath = storePath;
    this.onExecute = onExecute;
    this.loadTasks();
  }

  add(task: Omit<ScheduledTask, "createdAt">): string {
    if (this.tasks.has(task.id)) this.remove(task.id);

    const config: ScheduledTask = {
      ...task,
      createdAt: new Date().toISOString(),
    };

    const job = new CronJob(
      task.cronExpr,
      async () => {
        console.log(`[Scheduler] Executing: ${task.id}`);
        try {
          await this.onExecute(task.prompt, task.chatId, task.id);
        } catch (err) {
          console.error(`[Scheduler] Task ${task.id} failed:`, err);
        }
      },
      null,
      true,
      "Asia/Taipei"
    );

    this.tasks.set(task.id, { config, job });
    this.saveTasks();
    return task.id;
  }

  remove(id: string): boolean {
    const entry = this.tasks.get(id);
    if (entry) {
      entry.job.stop();
      this.tasks.delete(id);
      this.saveTasks();
      return true;
    }
    return false;
  }

  list(): ScheduledTask[] {
    return Array.from(this.tasks.values()).map((t) => t.config);
  }

  private saveTasks() {
    const data = Array.from(this.tasks.values()).map((t) => t.config);
    const dir = dirname(this.storePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(this.storePath, JSON.stringify(data, null, 2));
  }

  private loadTasks() {
    try {
      if (!existsSync(this.storePath)) return;
      const data: ScheduledTask[] = JSON.parse(
        readFileSync(this.storePath, "utf-8")
      );
      for (const task of data) this.add(task);
      console.log(`[Scheduler] Loaded ${data.length} tasks`);
    } catch (err) {
      console.error("[Scheduler] Failed to load tasks:", err);
    }
  }

  destroy() {
    for (const entry of this.tasks.values()) entry.job.stop();
    this.tasks.clear();
  }
}
