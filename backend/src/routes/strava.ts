import { FastifyInstance } from 'fastify';

export default async function stravaRoutes(app: FastifyInstance) {
  // Webhook verification (Strava requires GET challenge response)
  app.get('/webhook', async (request) => {
    const query = request.query as {
      'hub.challenge'?: string;
    };

    return {
      'hub.challenge': query['hub.challenge'],
    };
  });

  // Webhook event handler
  app.post('/webhook', async (request) => {
    // TODO:
    // 1. Parse event
    // 2. Fetch activity from Strava API
    // 3. Insert into strava_activities
    // 4. Recompute training_weeks
    // 5. Mark llm_cache as stale

    return { message: 'POST /strava/webhook (stub)' };
  });
}