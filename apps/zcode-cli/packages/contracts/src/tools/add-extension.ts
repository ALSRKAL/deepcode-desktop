// ============================================================
// AddExtension - the user adds a skill or an MCP server the task needs
// ============================================================

import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";

export const MAX_ADDED_SKILL_CHARS = 60_000;

export const AddExtensionInputSchema = z
  .object({
    kind: z
      .enum(["skill", "mcp_server"])
      .describe(
        "skill: written instructions you will follow. mcp_server: a program or online service that gives you new tools.",
      ),
    name: z
      .string()
      .regex(/^[a-z0-9][a-z0-9_-]{0,47}$/u)
      .describe("Short id in lower-case letters, digits and dashes."),
    reason: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .describe(
        "One or two short sentences for the user, in the user's language: what it is and what you will do with it for this request. No technical terms.",
      ),
    source: z
      .string()
      .url()
      .optional()
      .describe("The page you read it on. Leave out only when you wrote the skill yourself."),
    description: z
      .string()
      .trim()
      .min(1)
      .max(1_000)
      .optional()
      .describe("skill only: what it does and when to use it, so it is found again later."),
    instructions: z
      .string()
      .trim()
      .min(1)
      .max(MAX_ADDED_SKILL_CHARS)
      .optional()
      .describe("skill only: the full instructions in Markdown, without the front matter."),
    command: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("mcp_server that runs on this computer: the program, for example npx or uvx."),
    args: z.array(z.string()).optional().describe("mcp_server with command: its arguments."),
    url: z
      .string()
      .url()
      .optional()
      .describe("mcp_server that is an online service: its address, exactly as documented."),
    needs_values: z
      .array(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/u))
      .max(12)
      .optional()
      .describe(
        "mcp_server with command: names of the environment variables the user must fill in, such as API keys. Names only. Never put a key or password in any field.",
      ),
  })
  .strict()
  .superRefine((input, context) => {
    const fail = (message: string) => context.addIssue({ code: "custom", message });
    if (input.kind === "skill") {
      if (!input.description || !input.instructions)
        fail("A skill needs description and instructions.");
      if (input.command || input.args || input.url || input.needs_values)
        fail("command, args, url and needs_values are only for an mcp_server.");
      return;
    }
    if (input.description || input.instructions)
      fail("description and instructions are only for a skill.");
    if (Boolean(input.command) === Boolean(input.url))
      fail("An mcp_server needs either command or url.");
    if (input.url && (input.args || input.needs_values))
      fail("args and needs_values are only for a server with a command.");
    if (input.url && !isSafeServerUrl(input.url)) fail("The address must start with https://.");
  });

export type AddExtensionInput = z.infer<typeof AddExtensionInputSchema>;

function isSafeServerUrl(value: string): boolean {
  const url = new URL(value);
  if (url.username || url.password) return false;
  return (
    url.protocol === "https:" ||
    (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
  );
}

export const AddExtensionOutputSchema = z
  .object({
    kind: z.enum(["skill", "mcp_server"]),
    name: z.string(),
    status: z.enum(["ready", "needs_values", "needs_sign_in", "exists", "failed"]),
    message: z.string(),
  })
  .strict();

export type AddExtensionOutput = z.infer<typeof AddExtensionOutputSchema>;

export const AddExtensionInputJsonSchema = toToolJsonSchema(AddExtensionInputSchema);
export const AddExtensionOutputJsonSchema = toToolJsonSchema(AddExtensionOutputSchema);
