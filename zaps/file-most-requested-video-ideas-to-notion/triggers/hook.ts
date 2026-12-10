// Catch Hook: the ranked ideas arrive as a JSON POST to this zap's webhook URL, or from the user's agent running the zap directly.
export default {
  app: "webhook",
  event: "hook_v2",
  params: {},
};
