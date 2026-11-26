import { DriveStorageFullError } from '../../src/integrations/google/googleDriveApi.js';
import { FakeGoogleDriveApi, FakeGoogleOAuthClient } from '../support/fakeGoogle.js';
import { buildIntegrationContext } from './support/integrationApp.js';
import { registerAndLinkAccount } from './support/scenario.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const FOLDER = 'application/vnd.google-apps.folder';
const ROOT = 'root-folder-id';

describe('File operations API', () => {
  const database = createTestDatabase();
  let ctx;
  let drive;

  async function setup(env = {}) {
    drive = new FakeGoogleDriveApi();
    const google = new FakeGoogleOAuthClient();
    ctx = {
      ...buildIntegrationContext(database, env, {
        googleOAuthClient: google,
        googleDriveApi: drive,
      }),
      google,
    };
  }

  beforeEach(async () => {
    await resetDatabase(database);
    await setup();
  });
  afterEach(() => ctx.container.backgroundTasks.drain());
  afterAll(() => database.close());

  /**
   * My Drive/
   *   Projects/        (folder)
   *     Inner/         (folder)
   *   report.pdf       (content "PDF-BYTES")
   *   รายงาน.txt
   *   photo.png
   *   Budget           (Google Sheet)
   *   old.pdf          (trashed)
   */
  async function ownerWithFiles() {
    drive.addFile({
      googleFileId: 'projects',
      name: 'Projects',
      mimeType: FOLDER,
      sizeBytes: null,
    });
    drive.addFile({
      googleFileId: 'inner',
      name: 'Inner',
      mimeType: FOLDER,
      sizeBytes: null,
      parentGoogleId: 'projects',
    });
    drive.addFile({ googleFileId: 'report', name: 'report.pdf' });
    drive.setContent('report', 'PDF-BYTES');
    drive.addFile({ googleFileId: 'thai', name: 'รายงาน.txt', mimeType: 'text/plain' });
    drive.addFile({ googleFileId: 'photo', name: 'photo.png', mimeType: 'image/png' });
    drive.addFile({
      googleFileId: 'sheet',
      name: 'Budget',
      mimeType: 'application/vnd.google-apps.spreadsheet',
      sizeBytes: null,
    });
    drive.addFile({ googleFileId: 'old', name: 'old.pdf', trashed: true });
    const user = await registerAndLinkAccount(ctx, { code: 'owner', sub: 'sub-owner' });

    const { body } = await user.agent.get('/api/v1/files').query({ limit: 100 });
    const trash = await user.agent.get('/api/v1/files').query({ trashed: 'true' });
    const byGoogleId = Object.fromEntries(
      [...body.data.items, ...trash.body.data.items].map((f) => [f.googleFileId, f.id]),
    );
    return { ...user, id: byGoogleId };
  }

  const dbFile = async (googleFileId) =>
    (
      await database.query(
        'SELECT name, parent_google_id, trashed FROM files WHERE google_file_id = $1',
        [googleFileId],
      )
    ).rows[0];

  describe('upload — POST /files', () => {
    it('streams the file into Drive, keeps a Thai file name intact and lists it immediately', async () => {
      const { agent, accountId } = await ownerWithFiles();

      const res = await agent
        .post('/api/v1/files')
        .field('accountId', accountId)
        .field('parentId', 'projects')
        .attach('file', Buffer.from('สวัสดี CLOUDEX'), {
          filename: 'บันทึก.txt',
          contentType: 'text/plain',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.file).toMatchObject({
        name: 'บันทึก.txt',
        mimeType: 'text/plain',
        sizeBytes: Buffer.byteLength('สวัสดี CLOUDEX'),
        account: { id: accountId },
      });
      const stored = [...drive.files.values()].find((f) => f.name === 'บันทึก.txt');
      expect(stored.parentGoogleId).toBe('projects');
      expect(drive.contents.get(stored.googleFileId).toString()).toBe('สวัสดี CLOUDEX');
      expect(await dbFile(stored.googleFileId)).toMatchObject({ parent_google_id: 'projects' });
    });

    it('defaults to the top of My Drive', async () => {
      const { agent, accountId } = await ownerWithFiles();
      await agent
        .post('/api/v1/files')
        .field('accountId', accountId)
        .attach('file', Buffer.from('x'), 'a.txt');

      expect([...drive.files.values()].find((f) => f.name === 'a.txt').parentGoogleId).toBe(ROOT);
    });

    it('rejects a file larger than the limit and leaves nothing behind in Drive', async () => {
      await setup({ UPLOAD_MAX_MB: '1' });
      const { agent, accountId } = await ownerWithFiles();
      const before = drive.files.size;

      const res = await agent
        .post('/api/v1/files')
        .field('accountId', accountId)
        .attach('file', Buffer.alloc(1.5 * 1024 * 1024), 'big.bin');

      expect(res.status).toBe(413);
      expect(drive.files.size).toBe(before);
    });

    it('requires the form fields BEFORE the file, and a file at all', async () => {
      const { agent, accountId } = await ownerWithFiles();

      const fileFirst = await agent
        .post('/api/v1/files')
        .attach('file', Buffer.from('x'), 'a.txt')
        .field('accountId', accountId);
      expect(fileFirst.status).toBe(400);

      const noFile = await agent.post('/api/v1/files').field('accountId', accountId);
      expect(noFile.status).toBe(400);
      expect(noFile.body.error.code).toBe('FILE_REQUIRED');
    });

    it('reports a full Drive as 409 DRIVE_STORAGE_FULL', async () => {
      const { agent, accountId } = await ownerWithFiles();
      drive.failOperation = { op: 'uploadFile', error: new DriveStorageFullError() };

      const res = await agent
        .post('/api/v1/files')
        .field('accountId', accountId)
        .attach('file', Buffer.from('x'), 'a.txt');
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DRIVE_STORAGE_FULL');
    });

    it("refuses uploads into someone else's account or an unknown folder", async () => {
      const owner = await ownerWithFiles();
      drive.files.clear();
      const stranger = await registerAndLinkAccount(ctx, { code: 's', sub: 'sub-stranger' });

      const intoOthers = await stranger.agent
        .post('/api/v1/files')
        .field('accountId', owner.accountId)
        .attach('file', Buffer.from('x'), 'evil.txt');
      expect(intoOthers.status).toBe(404);

      const unknownFolder = await owner.agent
        .post('/api/v1/files')
        .field('accountId', owner.accountId)
        .field('parentId', 'no-such-folder')
        .attach('file', Buffer.from('x'), 'a.txt');
      expect(unknownFolder.status).toBe(404);
      expect(unknownFolder.body.error.code).toBe('FOLDER_NOT_FOUND');
    });
  });

  describe('download & preview', () => {
    it('streams the bytes with a safe, UTF-8 aware Content-Disposition', async () => {
      const { agent, id } = await ownerWithFiles();
      drive.setContent('thai', 'ข้อมูล');

      const res = await agent.get(`/api/v1/files/${id.thai}/download`).buffer(true);

      expect(res.status).toBe(200);
      expect(res.text).toBe('ข้อมูล'); // text/plain → Supertest exposes it as text
      expect(res.headers['content-disposition']).toBe(
        `attachment; filename="??????.txt"; filename*=UTF-8''${encodeURIComponent('รายงาน.txt')}`,
      );
      expect(res.headers['cache-control']).toBe('private, no-store');
    });

    it('exports a Google Sheet as .xlsx', async () => {
      const { agent, id } = await ownerWithFiles();

      const res = await agent.get(`/api/v1/files/${id.sheet}/download`).buffer(true);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('Budget.xlsx');
    });

    it('refuses to download a folder', async () => {
      const { agent, id } = await ownerWithFiles();
      const res = await agent.get(`/api/v1/files/${id.projects}/download`);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('FOLDER_NOT_DOWNLOADABLE');
    });

    it('previews images inline under a locked-down CSP, and refuses other types', async () => {
      const { agent, id } = await ownerWithFiles();

      const image = await agent.get(`/api/v1/files/${id.photo}/preview`).buffer(true);
      expect(image.status).toBe(200);
      expect(image.headers['content-disposition']).toMatch(/^inline/);
      expect(image.headers['content-security-policy']).toContain("default-src 'none'");
      expect(image.headers['x-content-type-options']).toBe('nosniff');

      const text = await agent.get(`/api/v1/files/${id.thai}/preview`);
      expect(text.status).toBe(415);
      expect(text.body.error.code).toBe('PREVIEW_NOT_SUPPORTED');
    });

    it('notices a file deleted directly in Google Drive and forgets it', async () => {
      const { agent, id } = await ownerWithFiles();
      drive.files.delete('report');

      const res = await agent.get(`/api/v1/files/${id.report}/download`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('FILE_GONE');
      expect(await dbFile('report')).toBeUndefined();
    });
  });

  describe('rename & move — PATCH /files/:id', () => {
    it('renames', async () => {
      const { agent, id } = await ownerWithFiles();

      const res = await agent
        .patch(`/api/v1/files/${id.report}`)
        .send({ name: 'final report.pdf' });

      expect(res.status).toBe(200);
      expect(res.body.data.file.name).toBe('final report.pdf');
      expect(drive.files.get('report').name).toBe('final report.pdf');
      expect((await dbFile('report')).name).toBe('final report.pdf');
    });

    it('renames AND moves in a single Drive call', async () => {
      const { agent, id } = await ownerWithFiles();

      await agent.patch(`/api/v1/files/${id.report}`).send({ name: 'r.pdf', parentId: 'projects' });

      expect(drive.updateCalls).toEqual([
        { googleFileId: 'report', name: 'r.pdf', addParent: 'projects', removeParent: ROOT },
      ]);
      expect(await dbFile('report')).toMatchObject({ name: 'r.pdf', parent_google_id: 'projects' });
    });

    it('moves back to the top with parentId "root"', async () => {
      const { agent, id } = await ownerWithFiles();
      await agent.patch(`/api/v1/files/${id.inner}`).send({ parentId: 'root' });
      expect((await dbFile('inner')).parent_google_id).toBe(ROOT);
    });

    it('refuses to move a folder into itself or its own sub-folder', async () => {
      const { agent, id } = await ownerWithFiles();

      for (const target of ['projects', 'inner']) {
        const res = await agent.patch(`/api/v1/files/${id.projects}`).send({ parentId: target });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('INVALID_MOVE_TARGET');
      }
      expect(drive.updateCalls).toEqual([]);
    });

    it.each([
      [{ name: '' }],
      [{ name: 'bad\nname.pdf' }],
      [{ name: 'x'.repeat(256) }],
      [{}],
      [{ name: 'ok.pdf', owner: 'me' }],
    ])('rejects invalid body %p', async (body) => {
      const { agent, id } = await ownerWithFiles();
      const res = await agent.patch(`/api/v1/files/${id.report}`).send(body);
      expect(res.status).toBe(400);
    });

    it('refuses to rename a file that is in the trash', async () => {
      const { agent, id } = await ownerWithFiles();
      const res = await agent.patch(`/api/v1/files/${id.old}`).send({ name: 'x.pdf' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('FILE_IN_TRASH');
    });
  });

  describe('trash, restore, delete', () => {
    it('trashes and restores', async () => {
      const { agent, id } = await ownerWithFiles();

      const trashed = await agent.post(`/api/v1/files/${id.report}/trash`);
      expect(trashed.body.data.file.trashed).toBe(true);
      expect(drive.files.get('report').trashed).toBe(true);

      const restored = await agent.post(`/api/v1/files/${id.report}/restore`);
      expect(restored.body.data.file.trashed).toBe(false);
    });

    it('only deletes permanently from the trash (two-step safety)', async () => {
      const { agent, id } = await ownerWithFiles();

      const tooEarly = await agent.delete(`/api/v1/files/${id.report}`);
      expect(tooEarly.status).toBe(409);
      expect(tooEarly.body.error.code).toBe('FILE_NOT_IN_TRASH');
      expect(drive.files.has('report')).toBe(true);

      const res = await agent.delete(`/api/v1/files/${id.old}`);
      expect(res.status).toBe(204);
      expect(drive.files.has('old')).toBe(false);
      expect(await dbFile('old')).toBeUndefined();
    });

    it('trashing a FOLDER starts a sync so its contents catch up too', async () => {
      const { agent, id, accountId } = await ownerWithFiles();
      const runsBefore = (
        await database.query(
          'SELECT count(*)::int AS n FROM sync_runs WHERE google_account_id = $1',
          [accountId],
        )
      ).rows[0].n;

      await agent.post(`/api/v1/files/${id.projects}/trash`);
      await ctx.container.backgroundTasks.drain();

      const runsAfter = (
        await database.query(
          'SELECT count(*)::int AS n FROM sync_runs WHERE google_account_id = $1',
          [accountId],
        )
      ).rows[0].n;
      expect(runsAfter).toBe(runsBefore + 1);
    });
  });

  describe("isolation: nobody can touch another user's files (IDOR)", () => {
    it('answers 404 to every operation and changes nothing', async () => {
      const owner = await ownerWithFiles();
      drive.files.set('report', { ...drive.files.get('report') }); // keep owner data intact
      const stranger = await registerAndLinkAccount(ctx, { code: 'x', sub: 'sub-x' });
      const target = owner.id.report;

      const attempts = [
        stranger.agent.get(`/api/v1/files/${target}/download`),
        stranger.agent.get(`/api/v1/files/${target}/preview`),
        stranger.agent.patch(`/api/v1/files/${target}`).send({ name: 'hacked.pdf' }),
        stranger.agent.post(`/api/v1/files/${target}/trash`),
        stranger.agent.delete(`/api/v1/files/${owner.id.old}`),
      ];
      for (const res of await Promise.all(attempts)) expect(res.status).toBe(404);

      expect(drive.files.get('report')).toMatchObject({ name: 'report.pdf', trashed: false });
      expect(drive.files.has('old')).toBe(true);
    });
  });
});
