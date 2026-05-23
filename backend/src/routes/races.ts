import { FastifyInstance } from 'fastify';

export default async function racesRoutes(app: FastifyInstance) {
  // Get all races for user
  app.get('/', {
    onRequest: [app.authenticate],
  }, async (request) => {
    return { message: 'GET /races (stub)' };
  });

  // Create race
  app.post('/', {
    onRequest: [app.authenticate],
  }, async (request) => {
    return { message: 'POST /races (stub)' };
  });

  // Update race
  app.put('/:id', {
    onRequest: [app.authenticate],
  }, async (request) => {
    const { id } = request.params as { id: string };
    return { message: `PUT /races/${id} (stub)` };
  });

  // Soft delete race
  app.delete('/:id', {
    onRequest: [app.authenticate],
  }, async (request) => {
    const { id } = request.params as { id: string };
    return { message: `DELETE /races/${id} (stub)` };
  });
}