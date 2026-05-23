import { FastifyInstance } from 'fastify';

export default async function plansRoutes(app: FastifyInstance) {
  // Get all plans
  app.get('/', {
    onRequest: [app.authenticate],
  }, async () => {
    return { message: 'GET /plans (stub)' };
  });

  // Generate new plan
  app.post('/', {
    onRequest: [app.authenticate],
  }, async (request) => {
    return { message: 'POST /plans (generate plan stub)' };
  });

  // Get specific plan
  app.get('/:id', {
    onRequest: [app.authenticate],
  }, async (request) => {
    const { id } = request.params as { id: string };
    return { message: `GET /plans/${id} (stub)` };
  });
}