jest.mock('../../src/logger', () => {
  const logger = { child: jest.fn(() => logger), info: jest.fn(), error: jest.fn() };
  return logger;
});

jest.mock('mysql2', () => {
  const connection = {
    query: jest.fn((query, callback) => callback(null, { affectedRows: 1, changedRows: 1, insertId: 7 })),
    ping: jest.fn((callback) => callback(null)),
    release: jest.fn(),
    on: jest.fn()
  };
  const pool = {
    getConnection: jest.fn((callback) => callback(null, connection)),
  };
  return {
    createPool: jest.fn(() => pool),
    format: jest.fn((query) => query),
    mockConnection: connection,
    mockPool: pool
  };
});

const mysql = require('mysql2');

describe('database core', () => {
  let db;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    global.config = { mysqldb: { host: 'localhost', user: 'test', pwd: 'test' } };
    global.$ = {
      db: null,
      models: { get: jest.fn(() => ({ status: {} })) }
    };
    db = require('../../src/db/db');
    global.$.db = db;
    mysql.createPool.mockImplementation(() => mysql.mockPool);
    mysql.mockPool.getConnection.mockImplementation((callback) => callback(null, mysql.mockConnection));
    mysql.mockConnection.query.mockImplementation((query, callback) => callback(null, { affectedRows: 1, changedRows: 1, insertId: 7 }));
    db.connect({ mysqldb: { conn_limit: 5, host: 'localhost', port: 3306, user: 'test', pwd: 'test', name: 'test' } }, jest.fn());
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    delete global.$;
    delete global.config;
  });

  test('executes insert, update, delete and query helpers', async () => {
    await expect(db.queryRow('SELECT 1')).resolves.toBeTruthy();
    await expect(db.insert('devices', { status: 'online' })).resolves.toBeTruthy();
    await expect(db.insert('devices', 'bad')).rejects.toBe('data passed is not an object');
    await expect(db.update('devices', { status: 'online' }, { id: 1 })).resolves.toBeTruthy();
    await expect(db.update('devices', 'bad', { id: 1 })).rejects.toBe('data passed is not an object');
    await expect(db.update('devices', {}, 'bad')).rejects.toBe('filter passed is not an object');
    await expect(db.updateOrInsert('devices', { status: 'online' }, { id: 1 })).resolves.toBeTruthy();
    await expect(db.updateOrInsert('devices', 'bad', { id: 1 })).rejects.toBe('data passed is not an object');
    await expect(db.updateOrInsert('devices', {}, 'bad')).rejects.toBe('filter passed is not an object');
    await expect(db.updateJSON('devices', 'settings', { a: 1 }, { id: 1 })).resolves.toBeTruthy();
    await expect(db.updateJSON('devices', 'settings', 'bad', { id: 1 })).rejects.toBe('data passed is not an object');
    await expect(db.updateJSON('devices', 'settings', { a: 1 }, 'bad')).rejects.toBe('filter passed is not an object');
    await expect(db.insertJSON('devices', 'settings', { a: 1 }, { id: 1 })).resolves.toBeTruthy();
    await expect(db.delete('devices', { id: 1 })).resolves.toBeTruthy();
    await expect(db.getTables()).resolves.toBeTruthy();
    await expect(db.deleteOldEntries('devices', { createdAt: '2024-01-01' })).resolves.toBeTruthy();
  });

  test('handles get, ping, close and invalid helper inputs', async () => {
    db.pingMySQL({ ping: jest.fn((cb) => cb(null)) });
    db.close_db_connection(null);
    db.close_db_connection({ release: jest.fn() });
    db.getConnection(jest.fn());
    mysql.mockConnection.query.mockImplementationOnce((query, callback) => callback(null, [{ status: 'online' }]));
    await expect(db.getDataFromDeviceId('devices', 1)).resolves.toEqual({ status: 'online' });
    db.get_non_persistent_db_connection('archive', jest.fn());
    expect(() => db.pingMySQL({ ping: jest.fn((callback) => callback(new Error('ping failed'))) })).toThrow('ping failed');

    await expect(db.getFieldFromDeviceId('devices', 1, 'status')).resolves.toBeNull();
    await expect(db.getPropertyFromDeviceId('devices', 1, 'settings', 'a')).resolves.toBeNull();

    await expect(db.delete('devices', 'bad')).rejects.toBe('filter passed is not an object');
    await expect(db.deleteOldEntries('devices', 'bad')).rejects.toBe('filter passed is not an object');
  });

  test('propagates connection and query errors', async () => {
    mysql.mockPool.getConnection.mockImplementationOnce((callback) => callback(new Error('no connection')));
    await expect(db.queryRow('SELECT 1')).rejects.toThrow('no connection');

    mysql.mockConnection.query.mockImplementationOnce((query, callback) => callback(new Error('bad query'), null));
    await expect(db.insert('devices', { status: 'online' })).rejects.toThrow('bad query');

    mysql.mockConnection.query.mockImplementationOnce((query, callback) => callback(null, { affectedRows: 0, changedRows: 0 }));
    await expect(db.updateOrInsert('devices', { status: 'online' }, { id: 1 })).resolves.toBeTruthy();
  });
});
