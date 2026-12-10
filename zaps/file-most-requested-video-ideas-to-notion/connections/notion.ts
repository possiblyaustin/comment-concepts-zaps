// The account this zap uses as "notion"; workflow.ts refers to it by that alias.
export default {
  app: "notion",
  description:
    "The Notion connection for the workspace that holds NOTION_PARENT_PAGE, with that page shared to it so the zap can create a database and add pages under it",
};
