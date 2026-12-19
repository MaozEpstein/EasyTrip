// Stands in for @anthropic-ai/claude-agent-sdk in the Vercel build: that SDK drives a local Claude login,
// which does not exist on a server. server/index.ts never calls these on Vercel; they only make the bundle complete.
const unavailable = () => {
  throw new Error('The Claude subscription is only available when EasyTrip runs on your own computer.');
};
export const query = unavailable;
export const tool = unavailable;
export const createSdkMcpServer = unavailable;
