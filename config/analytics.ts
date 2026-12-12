export default ({ env }: { env: any }) => ({
  enabled: env.bool('ANALYTICS_ENABLED', true),
  // Limits are per server process; apply an ingress limit too when scaling out.
  collectPerMinute: env.int('ANALYTICS_COLLECT_PER_MINUTE', 120),
});
