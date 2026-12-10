// The account this zap uses as "slack"; workflow.ts refers to it by that alias. Optional: not needed when SLACK_CHANNEL is "".
export default {
  app: "slack",
  description: "The Slack connection for the workspace with SLACK_CHANNEL, able to post a message to that channel",
};
