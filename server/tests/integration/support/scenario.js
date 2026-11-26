import request from 'supertest';

const CALLBACK = '/api/v1/google-accounts/oauth/callback';
let userCounter = 0;

/**
 * Registers a fresh user (its own cookie-keeping "browser") and links one Google account through
 * the real OAuth flow against the fake Google. Waits until the initial sync has finished.
 *
 * @param {{ app: import('express').Express, container: object, google: import('../../support/fakeGoogle.js').FakeGoogleOAuthClient }} ctx
 * @param {{ code?: string, sub?: string }} [options]
 * @returns {Promise<{ agent: import('supertest').Agent, accountId: string }>}
 */
export async function registerAndLinkAccount(
  ctx,
  { code = 'good-code', sub = 'google-sub-1' } = {},
) {
  userCounter += 1;
  const agent = request.agent(ctx.app);
  await agent
    .post('/api/v1/auth/register')
    .send({
      email: `user${userCounter}-${sub}@example.com`,
      password: 'correct horse battery staple',
      displayName: `User ${userCounter}`,
    })
    .expect(201);

  const accountId = await linkAccount(ctx, agent, { code, sub });
  return { agent, accountId };
}

/** Links another Google account to an already logged-in browser. */
export async function linkAccount(ctx, agent, { code, sub }) {
  ctx.google.willGrant(code, { profile: { googleSub: sub, email: `${sub}@gmail.com` } });
  const res = await agent.post('/api/v1/google-accounts/connect').send({});
  const state = new URL(res.body.data.authorizationUrl).searchParams.get('state');
  await agent.get(`${CALLBACK}?state=${state}&code=${code}`).expect(303);
  await ctx.container.backgroundTasks.drain();

  const { body } = await agent.get('/api/v1/google-accounts');
  return body.data.accounts.find((a) => a.email === `${sub}@gmail.com`).id;
}
