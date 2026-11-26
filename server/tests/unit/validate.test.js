import { jest } from '@jest/globals';
import { z } from 'zod';

import { validate } from '../../src/middlewares/validate.js';

const run = (middleware, req) => {
  const next = jest.fn();
  middleware(req, {}, next);
  return next.mock.calls[0][0];
};

describe('validate middleware', () => {
  it('keeps earlier results when a route validates params and body in separate steps', () => {
    const req = { params: { id: '7' }, body: { name: ' report ' } };

    run(validate({ params: z.object({ id: z.coerce.number() }) }), req);
    run(validate({ body: z.object({ name: z.string().trim() }) }), req);

    expect(req.valid).toEqual({ params: { id: 7 }, body: { name: 'report' } });
  });

  it('strips fields the schema does not declare', () => {
    const req = { body: { name: 'x', role: 'admin' } };
    run(validate({ body: z.object({ name: z.string() }) }), req);
    expect(req.valid.body).toEqual({ name: 'x' });
  });

  it('reports every failing field with its location', () => {
    const err = run(
      validate({ params: z.object({ id: z.uuid() }), body: z.object({ name: z.string() }) }),
      { params: { id: 'nope' }, body: {} },
    );

    expect(err).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
    expect(err.details.map((d) => `${d.location}.${d.path}`)).toEqual(['params.id', 'body.name']);
  });
});
