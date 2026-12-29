import type { FastifyPluginAsync } from 'fastify';

export interface MetricsRegistryLike {
  readonly contentType: string;
  metrics(): Promise<string>;
}

export interface MetricsRouteOptions {
  registry: MetricsRegistryLike;
}

const metricsRoute: FastifyPluginAsync<MetricsRouteOptions> = async (app, { registry }) => {
  app.get('/metrics', { config: { rateLimit: false } }, async (_request, reply) => {
    const payload = await registry.metrics();
    return reply.type(registry.contentType).send(payload);
  });
};

export default metricsRoute;
