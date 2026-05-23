import { FastifyInstance } from 'fastify';

export default async function workoutsRoutes(app: FastifyInstance) {
  // Get workouts (calendar view)
  app.get('/', {
    onRequest: [app.authenticate],
  }, async (request) => {
    return { message: 'GET /workouts (stub)' };
  });

  // Mark workout complete / modify
  app.patch('/:id', {
    onRequest: [app.authenticate],
  }, async (request) => {
    const { id } = request.params as { id: string };
    return { message: `PATCH /workouts/${id} (stub)` };
  });
}