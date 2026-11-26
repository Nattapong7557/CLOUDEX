import request from 'supertest';

import { FakeGoogleDriveApi, FakeGoogleOAuthClient } from '../support/fakeGoogle.js';
import { buildIntegrationContext } from './support/integrationApp.js';
import { linkAccount, registerAndLinkAccount } from './support/scenario.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const ROOT = 'root-folder-id';
const FOLDER = 'application/vnd.google-apps.folder';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/** modifiedTime helper: higher n = more recent */
const day = (n) => `2026-11-${String(n).padStart(2, '0')}T09:00:00.000Z`;

describe('Files API', () => {
  const database = createTestDatabase();
  let ctx;
  let drive;

  beforeEach(async () => {
    await resetDatabase(database);
    drive = new FakeGoogleDriveApi();
    const google = new FakeGoogleOAuthClient();
    const built = buildIntegrationContext(
      database,
      {},
      { googleOAuthClient: google, googleDriveApi: drive },
    );
    ctx = { ...built, google };
  });
  afterEach(() => ctx.container.backgroundTasks.drain());
  afterAll(() => database.close());

  /**
   * Drive A (owned by the main user):
   *   My Drive/
   *     Projects/            (folder)
   *       cloudex.pptx
   *       2026/              (folder)
   *         plan.txt
   *     report.pdf, budget.xlsx, photo.jpg, "draft 100%.docx", รายงานโปรเจกต์.pdf
   *     old.pptx             (trashed)
   */
  function seedDriveA() {
    drive.addFile({
      googleFileId: 'projects',
      name: 'Projects',
      mimeType: FOLDER,
      sizeBytes: null,
      modifiedTime: day(1),
    });
    drive.addFile({
      googleFileId: 'y2026',
      name: '2026',
      mimeType: FOLDER,
      sizeBytes: null,
      parentGoogleId: 'projects',
      modifiedTime: day(2),
    });
    drive.addFile({
      googleFileId: 'plan',
      name: 'plan.txt',
      mimeType: 'text/plain',
      parentGoogleId: 'y2026',
      modifiedTime: day(3),
    });
    drive.addFile({
      googleFileId: 'slides',
      name: 'cloudex.pptx',
      mimeType: PPTX,
      parentGoogleId: 'projects',
      modifiedTime: day(4),
    });
    drive.addFile({
      googleFileId: 'report',
      name: 'report.pdf',
      mimeType: 'application/pdf',
      modifiedTime: day(5),
    });
    drive.addFile({
      googleFileId: 'budget',
      name: 'Budget.xlsx',
      mimeType: XLSX,
      modifiedTime: day(6),
    });
    drive.addFile({
      googleFileId: 'photo',
      name: 'photo.jpg',
      mimeType: 'image/jpeg',
      modifiedTime: day(7),
    });
    drive.addFile({
      googleFileId: 'draft',
      name: 'draft 100%.docx',
      mimeType: DOCX,
      modifiedTime: day(8),
    });
    drive.addFile({
      googleFileId: 'thai',
      name: 'รายงานโปรเจกต์.pdf',
      mimeType: 'application/pdf',
      modifiedTime: day(9),
    });
    drive.addFile({
      googleFileId: 'old',
      name: 'old.pptx',
      mimeType: PPTX,
      trashed: true,
      modifiedTime: day(10),
    });
  }

  async function userWithTwoDrives() {
    seedDriveA();
    const { agent, accountId } = await registerAndLinkAccount(ctx, {
      code: 'code-a',
      sub: 'sub-a',
    });
    drive.files.clear(); // the second Google account has different content
    drive.addFile({
      googleFileId: 'budget-b',
      name: 'budget 2027.xlsx',
      mimeType: XLSX,
      modifiedTime: day(11),
    });
    const accountB = await linkAccount(ctx, agent, { code: 'code-b', sub: 'sub-b' });
    return { agent, accountA: accountId, accountB };
  }

  const names = (res) => res.body.data.items.map((item) => item.name);

  describe('GET /files — unified view', () => {
    it('merges files from every linked account, newest first, with the source account', async () => {
      const { agent, accountB } = await userWithTwoDrives();

      const res = await agent.get('/api/v1/files');

      expect(res.status).toBe(200);
      expect(names(res)).toEqual([
        'budget 2027.xlsx',
        'รายงานโปรเจกต์.pdf',
        'draft 100%.docx',
        'photo.jpg',
        'Budget.xlsx',
        'report.pdf',
        'cloudex.pptx',
        'plan.txt',
        '2026',
        'Projects',
      ]);
      expect(res.body.data.items[0]).toMatchObject({
        account: { id: accountB, email: 'sub-b@gmail.com' },
        category: 'spreadsheet',
        isFolder: false,
        trashed: false,
      });
      expect(res.body.data.nextCursor).toBeNull();
    });

    it('searches names case-insensitively across accounts (incl. Thai)', async () => {
      const { agent } = await userWithTwoDrives();

      expect(names(await agent.get('/api/v1/files').query({ q: 'budget' }))).toEqual([
        'budget 2027.xlsx',
        'Budget.xlsx',
      ]);
      expect(names(await agent.get('/api/v1/files').query({ q: 'รายงาน' }))).toEqual([
        'รายงานโปรเจกต์.pdf',
      ]);
    });

    it('treats % and _ in the search text literally (LIKE-injection)', async () => {
      const { agent } = await userWithTwoDrives();

      expect(names(await agent.get('/api/v1/files').query({ q: '%' }))).toEqual([
        'draft 100%.docx',
      ]);
      expect(names(await agent.get('/api/v1/files').query({ q: '_' }))).toEqual([]);
    });

    it('filters by type, account, and folders on/off (the Recent view)', async () => {
      const { agent, accountA } = await userWithTwoDrives();

      expect(names(await agent.get('/api/v1/files').query({ type: 'spreadsheet' }))).toEqual([
        'budget 2027.xlsx',
        'Budget.xlsx',
      ]);
      expect(
        names(await agent.get('/api/v1/files').query({ type: 'pdf', accountId: accountA })),
      ).toEqual(['รายงานโปรเจกต์.pdf', 'report.pdf']);
      const recent = await agent.get('/api/v1/files').query({ includeFolders: 'false', limit: 3 });
      expect(names(recent)).toEqual(['budget 2027.xlsx', 'รายงานโปรเจกต์.pdf', 'draft 100%.docx']);
    });

    it('shows only trashed files in the Trash view', async () => {
      const { agent } = await userWithTwoDrives();
      expect(names(await agent.get('/api/v1/files').query({ trashed: 'true' }))).toEqual([
        'old.pptx',
      ]);
    });

    it('sorts by name', async () => {
      const { agent } = await userWithTwoDrives();
      const res = await agent
        .get('/api/v1/files')
        .query({ sort: 'name', includeFolders: 'false', limit: 3 });
      expect(names(res)).toEqual(['budget 2027.xlsx', 'Budget.xlsx', 'cloudex.pptx']);
    });
  });

  describe('cursor pagination', () => {
    it('walks every page without gaps or duplicates', async () => {
      const { agent } = await userWithTwoDrives();
      const all = names(await agent.get('/api/v1/files'));

      const collected = [];
      let cursor;
      do {
        const res = await agent.get('/api/v1/files').query({ limit: 3, ...(cursor && { cursor }) });
        collected.push(...names(res));
        cursor = res.body.data.nextCursor;
      } while (cursor);

      expect(collected).toEqual(all);
    });

    it('rejects a tampered cursor with 400 instead of crashing', async () => {
      const { agent } = await userWithTwoDrives();
      const forged = Buffer.from(
        JSON.stringify({ s: 'modified', v: ['not-a-date', 'x'] }),
      ).toString('base64url');

      for (const cursor of [
        forged,
        'garbage!!',
        Buffer.from('{"s":"name","v":[1]}').toString('base64url'),
      ]) {
        const res = await agent.get('/api/v1/files').query({ cursor });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
    });
  });

  describe('GET /files/browse — folder view', () => {
    it('shows the top of My Drive with folders first', async () => {
      const { agent, accountA } = await userWithTwoDrives();

      const res = await agent.get('/api/v1/files/browse').query({ accountId: accountA });

      expect(res.status).toBe(200);
      expect(res.body.data.folder).toEqual({ googleFileId: ROOT, name: 'My Drive', isRoot: true });
      expect(names(res)).toEqual([
        'Projects',
        'Budget.xlsx',
        'draft 100%.docx',
        'photo.jpg',
        'report.pdf',
        'รายงานโปรเจกต์.pdf',
      ]);
    });

    it('opens a nested folder with its breadcrumb', async () => {
      const { agent, accountA } = await userWithTwoDrives();

      const res = await agent
        .get('/api/v1/files/browse')
        .query({ accountId: accountA, folderId: 'y2026' });

      expect(res.body.data.breadcrumb.map((crumb) => crumb.name)).toEqual([
        'My Drive',
        'Projects',
        '2026',
      ]);
      expect(names(res)).toEqual(['plan.txt']);
    });

    it('returns 404 for an unknown folder', async () => {
      const { agent, accountA } = await userWithTwoDrives();
      const res = await agent
        .get('/api/v1/files/browse')
        .query({ accountId: accountA, folderId: 'nope' });
      expect(res.status).toBe(404);
    });
  });

  describe('isolation between users (IDOR)', () => {
    it("never lists, browses or returns another user's files", async () => {
      const owner = await userWithTwoDrives();
      drive.files.clear();
      const stranger = await registerAndLinkAccount(ctx, { code: 'code-s', sub: 'sub-s' });

      expect(names(await stranger.agent.get('/api/v1/files'))).toEqual([]);
      expect(names(await stranger.agent.get('/api/v1/files').query({ q: 'budget' }))).toEqual([]);
      expect(
        names(await stranger.agent.get('/api/v1/files').query({ accountId: owner.accountA })),
      ).toEqual([]);

      const browse = await stranger.agent
        .get('/api/v1/files/browse')
        .query({ accountId: owner.accountA });
      expect(browse.status).toBe(404);

      const ownerFile = (await owner.agent.get('/api/v1/files')).body.data.items[0];
      expect((await owner.agent.get(`/api/v1/files/${ownerFile.id}`)).status).toBe(200);
      expect((await stranger.agent.get(`/api/v1/files/${ownerFile.id}`)).status).toBe(404);
    });

    it('requires login', async () => {
      expect((await request(ctx.app).get('/api/v1/files')).status).toBe(401);
    });
  });

  describe('input validation', () => {
    it.each([
      [{ type: 'bogus' }],
      [{ limit: '1000' }],
      [{ accountId: 'not-a-uuid' }],
      [{ unexpected: 'param' }],
    ])('rejects %p with 400', async (query) => {
      const { agent } = await registerAndLinkAccount(ctx, { code: 'v', sub: 'sub-v' });
      const res = await agent.get('/api/v1/files').query(query);
      expect(res.status).toBe(400);
    });
  });
});
