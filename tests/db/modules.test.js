jest.mock('../../src/logger', () => {
  const logger = { child: jest.fn(() => logger), info: jest.fn(), error: jest.fn(), warn: jest.fn() };
  return logger;
});

jest.mock('mysql2', () => ({
  format: jest.fn((query) => query)
}));

describe('database wrapper modules', () => {
  beforeEach(() => {
    global.$ = {
      db: {
        queryRow: jest.fn().mockResolvedValue([{ id: 1, value: 42, settings: '{"a":1}' }]),
        insert: jest.fn().mockResolvedValue([{ id: 1 }]),
        update: jest.fn().mockResolvedValue([{ affectedRows: 1 }]),
        delete: jest.fn().mockResolvedValue([{ affectedRows: 1 }])
      },
      models: { get: jest.fn() }
    };
  });

  afterEach(() => { delete global.$; jest.clearAllMocks(); });

  test('project, model, firmware, sensor, actuator and fota wrappers', async () => {
    const project = require('../../src/db/project');
    const model = require('../../src/db/model');
    const firmware = require('../../src/db/firmware');
    const sensor = require('../../src/db/sensor');
    const actuator = require('../../src/db/actuator');
    const fota = require('../../src/db/fota');

    await expect(project.getById(1)).resolves.toEqual({ id: 1, value: 42, settings: '{"a":1}' });
    await expect(project.getByName('p')).resolves.toBeTruthy();
    await expect(project.getAll()).resolves.toBeTruthy();
    await expect(project.getSettings('p', 1)).resolves.toBe('{"a":1}');
    await project.updateSettings('p', '{}', 1);

    await expect(model.getById(1)).resolves.toBeTruthy();
    await expect(model.getByName('m')).resolves.toBeTruthy();
    await expect(model.getAll()).resolves.toBeTruthy();
    await model.getSensorsByRef(1, 'r');

    await expect(firmware.getById(1)).resolves.toBeTruthy();
    await expect(firmware.getLatestVersion(1, 'stable', 1)).resolves.toBeTruthy();
    await expect(firmware.getLatestAppVersion(1, 'stable', 1)).resolves.toBeTruthy();

    await sensor.getById(1);
    await sensor.getByRef('r');
    await sensor.getByName('temperature');
    await sensor.getAll();
    await sensor.insert('sensor_logs', 1, 2, { value: 20, error: null, object: {}, timestamp: 123 });
    await sensor.update('sensor_logs', { value: 21 }, { id: 1 });

    await actuator.getById(1);
    await actuator.getByRef('r');
    await actuator.getByName('relay');
    await actuator.getAll();
    await actuator.insert('actuator_logs', 1, 2, { value: true, error: null, object: {}, timestamp: 123 });
    await actuator.update('actuator_logs', { value: false }, { id: 1 });
    await actuator.getLastLogId('actuator_logs', 1);
    await actuator.confirmMessage('actuator_logs', 1);

    await fota.getEntry(1, {});
    await fota.getFirmwareId(1);
    await fota.getUpdatable('stable');
    await fota.update(1, { status: 'done' });
    await fota.getFotaLastLog(1);
    await fota.getDeviceLogs();
    await fota.newLog(1, { status: 'started' });
    await fota.updateLog(1, { status: 'done' });
  });

  test('model and project wrappers handle query failures', async () => {
    const model = require('../../src/db/model');
    const project = require('../../src/db/project');
    $.db.queryRow.mockRejectedValue(new Error('db down'));

    await expect(model.getByName('m')).resolves.toBeNull();
    await expect(model.getById(1)).resolves.toBeNull();
    await expect(model.getAll()).resolves.toBeNull();
    await expect(model.getSensorsByRef(1, 'r')).resolves.toBeNull();
    await expect(project.getSettings('p', 1)).rejects.toThrow('db down');
  });

  test('device wrapper methods cover common database operations', async () => {
    const device = require('../../src/db/device');

    await device.getById(1);
    await device.get('uid:1');
    await device.listOnline();
    await device.listByModel(2);
    await device.listOnlineByModel(2);
    await device.getField(1, 'status');
    await device.insert({ uid: 'uid:1' });
    await device.update(1, 'status', 'online');
    await device.updateObject(1, { status: 'online' });
    await device.addLog(1, 'status', 'online');
    await device.addMqttLog(1, 2, 'device', 'publish', 'hello');
    await device.addMqttMsgLog(1, 'status', 'online', false, 1);
    await device.addLogIfChanged(1, 'status', 'online');
    await device.getLocalSettings(1);
    await device.updateLocalSettings({ a: 1 }, 1);
    await device.getRemoteSettings(1);
    await device.updateRemoteSettings({ a: 1 }, 1);
    await device.getAssociatedDevice(1);
    await device.updateAssociatedDevice(1, 2);
    await device.getSensorsByRef(1, 'temperature');
    await device.getActuatorsByRef(1, 'relay');
    await device.getMqttTopic(1, 'status');
    await device.updateLocalTopic(1, { status: 'on' });
    await device.updateRemoteTopic(1, { status: 'on' });
    await device.setSynchedTopic(1, { status: 'on' });
  });

  test('empty and rejected wrapper responses are handled', async () => {
    const project = require('../../src/db/project');
    const firmware = require('../../src/db/firmware');
    $.db.queryRow.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('db down'));
    await expect(project.getById(404)).resolves.toBeNull();
    await expect(firmware.getById(1)).resolves.toBeNull();
  });
});
