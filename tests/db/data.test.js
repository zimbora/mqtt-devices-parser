jest.mock('../../src/logger', () => {
  const logger = { child: jest.fn(() => logger), info: jest.fn(), error: jest.fn() };
  return logger;
});

jest.mock('mysql2', () => ({ format: jest.fn((query) => query) }));

const parser = require('../../src/aux/parser');

describe('database data helpers', () => {
  let data;

  beforeEach(() => {
    global.$ = {
      db: {
        queryRow: jest.fn().mockResolvedValue([{ id: 1 }]),
        insert: jest.fn().mockResolvedValue([{ id: 1 }]),
        update: jest.fn().mockResolvedValue([{ affectedRows: 1 }]),
        delete: jest.fn().mockResolvedValue([{ affectedRows: 1 }])
      },
      models: { get: jest.fn(() => ({
        status: {},
        nested: {},
        payload: {}
      })) },
      parser
    };
    data = require('../../src/db/data');
  });

  afterEach(() => { delete global.$; jest.clearAllMocks(); });

  test('checkEntry handles existing and missing rows', async () => {
    await expect(data.checkEntry('measurements', 1)).resolves.toEqual({ id: 1 });
    $.db.queryRow.mockResolvedValueOnce([]);
    await expect(data.checkEntry('measurements', 1)).resolves.toBeNull();
  });

  test('update handles JSON and scalar payloads', async () => {
    await expect(data.update('measurements', 1, 'status', 'online')).resolves.toBeTruthy();
    await expect(data.update('measurements', 1, 'nested/value', JSON.stringify({ temp: 20 }))).resolves.toBeTruthy();
    await expect(data.update('measurements', 1, 'nested/value', '20')).resolves.toBeTruthy();
    $.models.get.mockReturnValueOnce(null);
    await expect(data.update('unknown', 1, 'status', 'online')).resolves.toBeUndefined();
    await expect(data.update('measurements', 1, 'status', '')).resolves.toBeUndefined();

    $.db.queryRow.mockResolvedValueOnce([]);
    await expect(data.update('measurements', 1, 'status', 'online')).resolves.toBeTruthy();
  });

  test('json, logs and delete helpers execute', async () => {
    await data.updateJson('measurements', 1, { status: 'online' });
    $.db.queryRow.mockResolvedValueOnce([]);
    $.db.insert.mockRejectedValueOnce(new Error('insert failed'));
    await expect(data.updateJson('measurements', 1, { status: 'offline' })).rejects.toThrow('insert failed');
    await expect(data.updateJson('measurements', 1, 'bad')).rejects.toBe('Not object');
    await data.addLog('measurements', 1, 'status', 'online');
    await data.addLog('measurements', 1, 'nested/value', '20');
    await data.addJsonLog('measurements', 1, { value: 20 }, 'status');
    await expect(data.addJsonLog('measurements', 1, 'bad')).rejects.toBe('Not an object');

    $.models.get.mockReturnValueOnce(null);
    await expect(data.addJsonLog('unknown', 1, { value: 20 })).rejects.toContain('No columns');

    await data.deleteLogs('measurements', 1, 'status', 'old');
    await data.deleteLogs('measurements', 1, 'nested/value', JSON.stringify({ temp: 20 }));
    await data.deleteLogs('measurements', 1, 'unknown/status', 'old');
    $.models.get.mockReturnValueOnce(null);
    await data.deleteLogs('unknown', 1, 'status', 'old');
  });
});
