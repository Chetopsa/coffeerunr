import { FastifyInstance } from 'fastify';
import { db } from '../db.js';

export default async function authRoutes(app: FastifyInstance) {
  const {
    STRAVA_CLIENT_ID,
    STRAVA_CLIENT_SECRET,
    STRAVA_REDIRECT_URI,
  } = process.env;
  const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
  const isProduction = process.env.NODE_ENV === 'production';

  // --- Redirect to Strava ---
  app.get('/strava', async (_req, reply) => {
    if (!STRAVA_CLIENT_ID || !STRAVA_REDIRECT_URI) {
      return reply.code(500).send({ error: 'Missing Strava configuration' });
    }

    const url = new URL('https://www.strava.com/oauth/authorize');
    url.searchParams.set('client_id', STRAVA_CLIENT_ID);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', STRAVA_REDIRECT_URI);
    url.searchParams.set('approval_prompt', 'auto');
    url.searchParams.set('scope', 'read,activity:read_all');

    return reply.redirect(url.toString());
  });

  // --- OAuth Callback ---
  app.get('/strava/callback', async (request, reply) => {
    const { code } = request.query as { code: string };

    if (!code) {
      return reply.code(400).send({ error: 'Missing code' });
    }

    // Exchange code for token
    const tokenRes = await fetch('https://www.strava.com/api/v3/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: STRAVA_CLIENT_ID,
        client_secret: STRAVA_CLIENT_SECRET,
        code,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      const errorText = await tokenRes.text();
      return reply.code(502).send({
        error: 'Strava token exchange failed',
        details: errorText,
      });
    }

    const tokenData = await tokenRes.json();

    const {
      access_token,
      refresh_token,
      expires_at,
      athlete,
    } = tokenData;

    if (!athlete?.id) {
      return reply.code(500).send({ error: 'Invalid Strava response' });
    }

    const stravaAthleteId = String(athlete.id);

    // Use internal UUID for user identity and keep Strava id in its dedicated column.
    const existingUser = await db
      .selectFrom('users')
      .select(['id'])
      .where('strava_athlete_id', '=', stravaAthleteId)
      .executeTakeFirst();

    let userId: string;

    if (existingUser) {
      userId = existingUser.id;

      await db
        .updateTable('users')
        .set({
          first_name: athlete.firstname,
          last_name: athlete.lastname,
          strava_access_token: access_token,
          strava_refresh_token: refresh_token,
          token_expires_at: new Date(expires_at * 1000),
        })
        .where('id', '=', userId)
        .execute();
    } else {
      const insertedUser = await db
        .insertInto('users')
        .values({
          strava_athlete_id: stravaAthleteId,
          first_name: athlete.firstname,
          last_name: athlete.lastname,
          strava_access_token: access_token,
          strava_refresh_token: refresh_token,
          token_expires_at: new Date(expires_at * 1000),
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      userId = insertedUser.id;
    }

    // --- Sign JWT ---
    const token = app.jwt.sign({
      user_id: userId,
    });

    return reply
      .setCookie('token', token, {
        httpOnly: true,
        secure: isProduction,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      })
      .redirect(FRONTEND_URL);
  });

  app.post('/logout', async (_request, reply) => {
    return reply.clearCookie('token', { path: '/' }).send({ ok: true });
  });

  // --- Get current user ---
  app.get('/me', {
    onRequest: [app.authenticate],
  }, async (request) => {
    const userId = (request.user as any).user_id;

    const user = await db
      .selectFrom('users')
      .select(['id', 'first_name', 'last_name'])
      .where('id', '=', userId)
      .executeTakeFirst();

    return user;
  });
}