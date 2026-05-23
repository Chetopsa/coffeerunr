import { StringValidation } from 'zod/v3';
import { db } from '../db.js';

const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';

export async function getValidToken(userId: string): Promise<string> {
    const user = await db
        .selectFrom('users')
        .select(['strava_access_token', 'strava_refresh_token', 'token_expires_at'])
        .where('id', '=', userId)
        .executeTakeFirstOrThrow();

    // if token still valid, return as is
    const expiresAt = new Date(user.token_expires_at).getTime();
    if (expiresAt > Date.now() + 5* 60 * 1000) {
        return user.strava_access_token;
    }
    // otherwise refresh the token
    const res = await fetch(STRAVA_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            client_id: process.env.STRAVA_CLIENT_ID,
            client_secret: process.env.STRAVA_CLIENT_SECRET,
            grant_type: 'refresh_token',
            refresh_token: user.strava_refresh_token,
        }),
    });

    const tokens = await res.json() as {
        access_token: string
        refresh_token: string
        expires_at: number
    }

    // persist new tokens in db
    await db
        .updateTable('users')
        .set({
            strava_access_token: tokens.access_token,
            strava_refresh_token: tokens.refresh_token,
            token_expires_at: new Date(tokens.expires_at * 1000).toISOString(),
        })
        .where('id', '=', userId)
        .execute();

    return tokens.access_token;
}