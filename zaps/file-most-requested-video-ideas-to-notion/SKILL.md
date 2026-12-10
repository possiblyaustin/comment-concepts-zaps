---
name: file-most-requested-video-ideas-to-notion
description: Use when a creator wants the video ideas their viewers keep asking for filed into a ranked "Most Requested" Notion database, with the top five posted to Slack. Builds the Zap with Zapier MCP.
license: MIT
---

# File most-requested video ideas to Notion

| | |
|---|---|
| Summary | Ranks viewer video requests and files them in Notion, then posts the top five to Slack |
| Apps | Webhooks by Zapier, Notion, Slack (optional) |
| Category | Content & Media |
| Source | `https://github.com/possiblyaustin/comment-concepts-zaps/tree/main/zaps/file-most-requested-video-ideas-to-notion`: read the files there if this skill was installed on its own |

## What it does

1. **Trigger:** a list of video ideas arrives, either as a JSON POST to the Zap's webhook or from the user's agent running the Zap with that list. Each idea has a title, a pitch, a request count and (optionally) likes, how many videos it was asked under, example comments and the source videos.
2. **Rank:** plain sorting, with no AI: most videos asked first, then total requests, then likes.
3. **Notion:** finds or creates a "Most Requested" database under the user's chosen page, and files one row per idea in rank order. Each row's page holds the pitch, what viewers wrote and links to the videos. With `replace_previous: true`, rows this Zap filed earlier are moved to Notion's trash first. Rows the user added by hand are never touched.
4. **Slack (optional):** posts the top five to one channel as plain text.

The Zap doesn't read comments itself. The ideas come from whatever finds them: the user's agent reading their comments, a script, or a list the user writes.

## Ask the user

| Value | Lives in | How to get it |
|---|---|---|
| `NOTION_PARENT_PAGE` | `config.ts` | Ask which Notion page should hold the database. Take its link or ID. The page must be shared with their Notion connection (page menu → Connections). |
| `SLACK_CHANNEL` | `config.ts` | Ask which channel gets the top five, then look up its channel ID with their Slack connection. Set `""` to skip Slack and don't bind a Slack account. |

## Build it (with Zapier MCP)

1. Bind the user's own accounts to the aliases `notion` (and `slack`, if used) with their existing Zapier connections, or help them connect one. Never use anyone else's account.
2. Load `get_zapier_skill("zapier:build-workflows")` and follow it to create the workflow from `workflow.ts` and the filled-in `config.ts`.
3. Trigger: Catch Hook. Find `selected_api` with `search_triggers` for `webhook` (`hook_v2`).
4. The webhook URL is a secret. Give it to the user only, and never write it into these files or anywhere public.
5. Before publishing, check that agentic management or auto-fix settings are set the way the user wants.

## Test it

Ask the user first, then run the draft once with this sample. It files three test rows that are easy to spot and delete.

```json
{
  "run_id": "install-test",
  "period": "install test",
  "post_slack": false,
  "ideas": [
    { "title": "[install-test] Budget vs Premium Build", "pitch": "Build the same setup twice, at two price points, and compare.", "requests": 12, "likes": 40, "videos": 4, "examples": ["Please do a budget vs premium build again!"] },
    { "title": "[install-test] One Year Later Review", "pitch": "Revisit a product from last year and see how it held up.", "requests": 8, "likes": 15, "videos": 2 },
    { "title": "[install-test] Viewer Setup Tour", "pitch": "Tour setups that viewers send in.", "requests": 5, "videos": 1 }
  ]
}
```

Check the three rows in Notion: Budget vs Premium should be #1, One Year Later #2, Viewer Setup Tour #3. Delete them afterwards.

## Notes

- **Running it for real:** the user can ask their agent to run the Zap with their list of ideas, or have a script POST the JSON to the webhook. Up to 25 ideas per run.
- **Repeat runs:** use `replace_previous: true` to keep one current ranking.
- **Keep the database on the page:** the Zap looks for its database directly on `NOTION_PARENT_PAGE`. If the database is moved, the next run creates a new one there.
- **Who can add rows:** anyone with the webhook URL. Keep it private.
- **Text is cleaned:** links in comment text are removed, and Slack text can't ping anyone.
