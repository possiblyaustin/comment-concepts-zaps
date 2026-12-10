import { defineDurable } from "@zapier/zapier-durable";
import { createZapierSdk } from "@zapier/zapier-sdk";
import { z } from "zod";
import { DB_TITLE, MAX_IDEAS, NOTION_PARENT_PAGE, SLACK_CHANNEL } from "./config.ts";

// Files a list of viewer-requested video ideas into a "Most Requested" Notion database in rank order, then posts
// the top five to Slack. No AI in here: it checks, sorts, files and notifies. Finding the ideas happens before this
// zap, in whatever reads the comments (a script, or the user's own AI agent).
const sdk = createZapierSdk();

const NOTION_HEADERS = { "Notion-Version": "2025-09-03", "Content-Type": "application/json" };

const Idea = z.object({
  title: z.string().min(3).max(90),
  pitch: z.string().min(10).max(320),
  requests: z.number().int().min(1).max(100000),
  likes: z.number().int().min(0).default(0),
  videos: z.number().int().min(1).max(1000).default(1),
  first_requested: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  last_requested: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  examples: z.array(z.string().max(300)).max(3).default([]),
  source_videos: z.array(z.object({
    id: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
    title: z.string().max(200),
  })).max(200).default([]),
});

const InputSchema = z.object({
  run_id: z.string().max(64).optional(),
  period: z.string().max(80).optional(),
  // Optional totals for the Slack summary.
  funnel: z.object({
    videos: z.number().int(),
    comments: z.number().int(),
    requests: z.number().int(),
  }).loose().optional(),
  // true: move rows this zap filed earlier to Notion's trash first, so the database shows one ranking.
  replace_previous: z.boolean().nullable().optional(),
  post_slack: z.boolean().nullable().optional(),
  ideas: z.array(Idea).min(1).max(MAX_IDEAS),
}).loose();
type IdeaT = z.infer<typeof Idea>;

// Comment text is outside text: no links in the filed pages.
function clean(text: string, max = 2000): string {
  return text.replace(/https?:\/\/\S+/g, "(link removed)").slice(0, max);
}

// Keep Slack text from pinging anyone or adding links.
function slackText(text: string): string {
  return text.replace(/[<>&]/g, " ").replace(/@/g, "@​");
}

function plural(n: number, word: string): string {
  return `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
}

const rt = (text: string) => [{ type: "text", text: { content: clean(text) } }];
const para = (text: string) => ({ object: "block", type: "paragraph", paragraph: { rich_text: rt(text) } });
const heading = (text: string) => ({ object: "block", type: "heading_2", heading_2: { rich_text: rt(text) } });
const bullet = (text: string) => ({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: rt(text) } });
const linkBullet = (text: string, url: string) => ({
  object: "block", type: "bulleted_list_item",
  bulleted_list_item: { rich_text: [{ type: "text", text: { content: clean(text, 200), link: { url } } }] },
});

function pageBlocks(idea: IdeaT, rank: number): unknown[] {
  const blocks: unknown[] = [
    para(`#${rank} · ${plural(idea.videos, "video")} · ${plural(idea.requests, "request")} · ${plural(idea.likes, "like")}`),
    heading("Pitch"), para(idea.pitch),
    heading("What viewers wrote"), ...(idea.examples.length ? idea.examples.map(bullet) : [bullet("(none)")]),
  ];
  if (idea.source_videos.length) {
    blocks.push(
      heading(`Asked for under ${plural(idea.source_videos.length, "video")}`),
      ...idea.source_videos.slice(0, 50).map((v) => linkBullet(v.title, `https://youtu.be/${v.id}`)),
    );
  }
  return blocks;
}

const PROPERTIES = {
  Idea: { title: {} },
  Rank: { number: {} },
  Requests: { number: {} },
  Likes: { number: {} },
  Videos: { number: {} },
  Pitch: { rich_text: {} },
  "First requested": { date: {} },
  "Last requested": { date: {} },
  Run: { rich_text: {} },
};

async function notion(path: string, method: string, body?: unknown): Promise<any> {
  const res = await sdk.fetch(`https://api.notion.com/v1/${path}`, {
    connection: "notion", method, headers: NOTION_HEADERS,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Notion returned ${res.status} on ${method} ${path.split("/")[0]}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const plainTitle = (t: any): string => (Array.isArray(t) ? t.map((x: any) => x.plain_text ?? "").join("") : "");

// Accepts a Notion page link or a bare ID; returns the 32-hex ID with dashes.
function pageId(input: string): string {
  const hex = input.startsWith("REPLACE_") ? undefined
    : input.replace(/-/g, "").match(/[0-9a-f]{32}(?=[^0-9a-f]*$)/i)?.[0];
  if (!hex) throw new Error("Set NOTION_PARENT_PAGE in config.ts to your Notion page link or ID.");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Only reuse a database this zap made: right title, under your page, with the Rank and Run columns.
const isOurs = (ds: any, parentId: string): boolean =>
  plainTitle(ds.title) === DB_TITLE && !ds.in_trash && !ds.archived &&
  ds.database_parent?.page_id?.replace(/-/g, "") === parentId.replace(/-/g, "") &&
  ds.properties?.Rank?.type === "number" && ds.properties?.Run?.type === "rich_text";

const slackOn = SLACK_CHANNEL !== "" && !SLACK_CHANNEL.startsWith("REPLACE_");

const workflow = defineDurable("file-most-requested-video-ideas-to-notion", async (ctx, rawInput) => {
  const p = InputSchema.parse(typeof rawInput === "string" ? JSON.parse(rawInput) : rawInput);
  const parentId = pageId(NOTION_PARENT_PAGE);

  const runId = p.run_id ?? (await ctx.step("make-run-id", async () => new Date().toISOString()));

  // Plain-automation sort: how many different videos asked first, then total requests, then likes.
  const ranked = [...p.ideas].sort((a, b) =>
    b.videos - a.videos || b.requests - a.requests || b.likes - a.likes);

  // Look among the page's own children, not Notion search: search can take minutes to list a new database.
  const found = await ctx.step("find-most-requested-database", async () => {
    let cursor: string | undefined;
    do {
      const res = await notion(
        `blocks/${parentId}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ""}`, "GET");
      for (const block of res.results ?? []) {
        if (block.type !== "child_database" || block.in_trash || block.child_database?.title !== DB_TITLE) continue;
        const db = await notion(`databases/${block.id}`, "GET");
        for (const ref of db.data_sources ?? []) {
          const ds = await notion(`data_sources/${ref.id}`, "GET");
          if (isOurs(ds, parentId)) return { dataSourceId: ds.id as string };
        }
      }
      cursor = res.has_more ? res.next_cursor : undefined;
    } while (cursor);
    return { dataSourceId: null as string | null };
  });

  let dataSourceId = found.dataSourceId;
  if (!dataSourceId) {
    const made = await ctx.step("create-most-requested-database", async () => {
      const db = await notion("databases", "POST", {
        parent: { type: "page_id", page_id: parentId },
        title: [{ type: "text", text: { content: DB_TITLE } }],
        initial_data_source: { title: [{ type: "text", text: { content: DB_TITLE } }], properties: PROPERTIES },
      });
      return { dataSourceId: db.data_sources?.[0]?.id as string };
    });
    dataSourceId = made.dataSourceId;
  }

  let removed = 0;
  if (p.replace_previous) {
    const old = await ctx.step("list-previous-rows", async () => {
      const ids: string[] = [];
      let cursor: string | undefined;
      do {
        const res = await notion(`data_sources/${dataSourceId}/query`, "POST",
          { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
        // Only rows this zap filed (they carry a Run value); anything added by hand is left alone.
        ids.push(...(res.results ?? [])
          .filter((r: any) => (r.properties?.Run?.rich_text ?? []).length > 0)
          .map((r: any) => r.id as string));
        cursor = res.has_more ? res.next_cursor : undefined;
      } while (cursor && ids.length < 500);
      return { ids };
    });
    for (const id of old.ids) {
      await ctx.step(`trash-previous-row-${id}`, async () => {
        await notion(`pages/${id}`, "PATCH", { in_trash: true });
        return { ok: true };
      });
    }
    removed = old.ids.length;
  }

  // One row per idea, filed in rank order.
  const created: string[] = [];
  for (const [i, idea] of ranked.entries()) {
    const rank = i + 1;
    const page = await ctx.step(`file-idea-rank-${rank}`, async () => {
      const res = await notion("pages", "POST", {
        parent: { type: "data_source_id", data_source_id: dataSourceId },
        properties: {
          Idea: { title: rt(idea.title) },
          Rank: { number: rank },
          Requests: { number: idea.requests },
          Likes: { number: idea.likes },
          Videos: { number: idea.videos },
          Pitch: { rich_text: rt(idea.pitch) },
          "First requested": idea.first_requested ? { date: { start: idea.first_requested } } : { date: null },
          "Last requested": idea.last_requested ? { date: { start: idea.last_requested } } : { date: null },
          Run: { rich_text: rt(runId) },
        },
        children: pageBlocks(idea, rank),
      });
      return { id: res.id as string };
    });
    created.push(page.id);
  }

  const top = ranked.slice(0, 5).map((idea, i) =>
    `${i + 1}. ${idea.title} (${plural(idea.videos, "video")}, ${plural(idea.requests, "request")})`);
  const headline = p.funnel
    ? `Most requested${p.period ? `, ${p.period}` : ""}: ${plural(p.funnel.requests, "request")} for videos, ` +
      `found in ${plural(p.funnel.comments, "comment")} on ${plural(p.funnel.videos, "video")}.`
    : `Most requested${p.period ? `, ${p.period}` : ""}: the top five.`;
  const message = [headline, ...top, `${plural(ranked.length, "idea")} filed in Notion under ${DB_TITLE}.`].join("\n");

  const postSlack = slackOn && (p.post_slack ?? true);
  if (postSlack) {
    await ctx.step("post-top-five", async () =>
      sdk.runAction({
        appKey: "slack",
        actionType: "write",
        actionKey: "channel_message",
        connection: "slack",
        // Plain text only: no @mentions, no link previews, no edit link.
        inputs: {
          channel: SLACK_CHANNEL, text: slackText(message), as_bot: "yes",
          link_names: "no", unfurl: "no", add_edit_link: "no",
        },
      }),
    );
  }

  return { filed: created.length, removed, slack_posted: postSlack, message, dataSourceId };
});

export default workflow;
