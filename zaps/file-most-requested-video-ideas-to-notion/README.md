# File most-requested video ideas to Notion

Ranks the video ideas your viewers keep asking for, files them in a "Most Requested" Notion database in rank order, and posts the top five to Slack.

**Apps:** Webhooks by Zapier, Notion, Slack (optional)

## Install

Connect Zapier to your AI (like Claude) through [Zapier MCP](https://mcp.zapier.com), then paste:

> Build me this Zap, read how here: https://github.com/possiblyaustin/comment-concepts-zaps/tree/main/zaps/file-most-requested-video-ideas-to-notion

Your agent follows `SKILL.md`. It asks for your Notion page and Slack channel, connects your own accounts, then builds and tests the Zap in your Zapier account. Nothing of ours is connected.

## Files

- `SKILL.md`: build and test steps for your agent
- `workflow.ts`: the Zap
- `config.ts`: your settings (`REPLACE_…` values)
- `connections/`: the accounts it uses (Notion, Slack)
- `triggers/hook.ts`: the webhook trigger

MIT licensed.
