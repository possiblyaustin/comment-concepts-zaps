// This zap's settings. Each "REPLACE_…" value is set per person before deploying; its comment says how to get it.
// The other values are defaults you can change.
export const NOTION_PARENT_PAGE = "REPLACE_NOTION_PARENT_PAGE"; // Ask the user which Notion page should hold the "Most Requested" database; take its link or ID, and make sure the page is shared with their Notion connection.
export const SLACK_CHANNEL = "REPLACE_SLACK_CHANNEL"; // Ask the user which Slack channel gets the top-five summary, then look up its channel ID with their Slack connection. Set "" to skip Slack.
// Title of the Notion database the ideas are filed into. It is created under NOTION_PARENT_PAGE on the first run.
export const DB_TITLE = "Most Requested";
// Most ideas filed per run.
export const MAX_IDEAS = 25;
