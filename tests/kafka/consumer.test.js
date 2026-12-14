jest.mock('kafkajs', () => ({
  Kafka: jest.fn(),
  logLevel: { INFO: 1 }
}));

jest.mock('../../src/logger', () => {
  const logger = {
    child: jest.fn(() => logger),
    info: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    trace: jest.fn()
  };
  return logger;
});

const { Kafka } = require('kafkajs');
const kafkaConsumer = require('../../src/kafka/consumer');

describe('Kafka consumer recovery', () => {
  let consumer;
  let crash;
  let createConsumer;
  const config = {
    kafka: {
      enabled: true,
      clientId: 'test',
      groupId: 'test',
      brokers: ['localhost:9092'],
      ssl: { enabled: false },
      sasl: {}
    }
  };
  const connectionError = () => Object.assign(new Error('broker unavailable'), {
    name: 'KafkaJSNumberOfRetriesExceeded'
  });

  beforeEach(async () => {
    jest.useFakeTimers();
    global.$ = { device: { parseMessage: jest.fn() } };
    consumer = {
      events: { CRASH: 'consumer.crash' },
      on: jest.fn((event, listener) => { crash = listener; }),
      subscribe: jest.fn().mockResolvedValue(),
      run: jest.fn().mockResolvedValue(),
      stop: jest.fn().mockResolvedValue(),
      disconnect: jest.fn().mockResolvedValue()
    };
    createConsumer = jest.fn(() => consumer);
    Kafka.mockImplementation(() => ({ consumer: createConsumer }));
    await kafkaConsumer.init(config, ['project-a', 'project-b']);
  });

  afterEach(async () => {
    await kafkaConsumer.stop();
    jest.useRealTimers();
    delete global.$;
  });

  it('resubscribes and processes messages after a broker crash', async () => {
    await kafkaConsumer.start();
    expect(await createConsumer.mock.calls[0][0].retry.restartOnFailure(connectionError())).toBe(false);
    crash({ payload: { error: connectionError(), restart: false } });
    await jest.advanceTimersByTimeAsync(5000);

    expect(consumer.subscribe).toHaveBeenCalledTimes(2);
    expect(consumer.subscribe).toHaveBeenLastCalledWith({
      topics: ['project-a', 'project-b'], fromBeginning: false
    });
    expect(consumer.run).toHaveBeenCalledTimes(2);
    const eachMessage = consumer.run.mock.calls[1][0].eachMessage;
    await eachMessage({
      topic: 'project-a',
      partition: 0,
      message: {
        key: null,
        headers: { device_path: Buffer.from('device') },
        value: Buffer.from(JSON.stringify({ client: { id: 'client' }, mqtt: { payload: 'hello', retain: false } }))
      }
    });
    expect($.device.parseMessage).toHaveBeenCalledWith('client', 'project-a/device', '"hello"', false);
  });

  it('retries failed initial subscriptions until the broker returns', async () => {
    consumer.subscribe.mockRejectedValueOnce(connectionError()).mockRejectedValueOnce(connectionError());
    await kafkaConsumer.start();
    expect(consumer.run).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(10000);
    expect(consumer.subscribe).toHaveBeenCalledTimes(3);
    expect(consumer.run).toHaveBeenCalledTimes(1);
  });

  it('cancels retries on stop and can be started again', async () => {
    await kafkaConsumer.start();
    crash({ payload: { error: connectionError(), restart: false } });
    await kafkaConsumer.stop();
    await jest.advanceTimersByTimeAsync(10000);
    expect(consumer.run).toHaveBeenCalledTimes(1);
    expect(kafkaConsumer.isRunning()).toBe(false);

    await kafkaConsumer.start();
    expect(consumer.subscribe).toHaveBeenCalledTimes(2);
    expect(consumer.run).toHaveBeenCalledTimes(2);
  });

  it('does not retry non-retriable errors', async () => {
    await kafkaConsumer.start();
    crash({ payload: { error: Object.assign(new Error('unauthorized'), { retriable: false }), restart: false } });
    await jest.advanceTimersByTimeAsync(10000);
    expect(kafkaConsumer.isRunning()).toBe(false);
    expect(consumer.run).toHaveBeenCalledTimes(1);
  });

  it('propagates non-retriable subscription errors', async () => {
    const error = Object.assign(new Error('unauthorized'), { retriable: false });
    consumer.subscribe.mockRejectedValueOnce(error);
    await expect(kafkaConsumer.start()).rejects.toBe(error);
    await jest.advanceTimersByTimeAsync(10000);
    expect(kafkaConsumer.isRunning()).toBe(false);
    expect(consumer.subscribe).toHaveBeenCalledTimes(1);
  });

  it('waits for an in-flight subscription to finish before disconnecting', async () => {
    let finishSubscription;
    consumer.subscribe.mockImplementationOnce(() => new Promise(resolve => { finishSubscription = resolve; }));
    const start = kafkaConsumer.start();
    const stop = kafkaConsumer.stop();
    expect(consumer.disconnect).not.toHaveBeenCalled();
    finishSubscription();
    await Promise.all([start, stop]);
    expect(consumer.run).not.toHaveBeenCalled();
    expect(consumer.disconnect).toHaveBeenCalledTimes(1);
  });

  it('starts only after a concurrent stop has disconnected', async () => {
    await kafkaConsumer.start();
    let finishDisconnect;
    consumer.disconnect.mockImplementationOnce(() => new Promise(resolve => { finishDisconnect = resolve; }));
    const stop = kafkaConsumer.stop();
    await Promise.resolve();
    const start = kafkaConsumer.start();
    expect(consumer.run).toHaveBeenCalledTimes(1);
    finishDisconnect();
    await Promise.all([stop, start]);
    expect(consumer.run).toHaveBeenCalledTimes(2);
    expect(kafkaConsumer.isRunning()).toBe(true);
  });

  it('stops and clears the consumer when reinitialized as disabled', async () => {
    await kafkaConsumer.start();
    crash({ payload: { error: connectionError(), restart: false } });
    await kafkaConsumer.init({ kafka: { enabled: false } }, []);
    await jest.advanceTimersByTimeAsync(10000);
    await kafkaConsumer.start();
    expect(consumer.disconnect).toHaveBeenCalledTimes(1);
    expect(consumer.run).toHaveBeenCalledTimes(1);
    expect(kafkaConsumer.isRunning()).toBe(false);
  });

  it('does not start without topics', async () => {
    await kafkaConsumer.init(config, []);
    await kafkaConsumer.start();
    expect(consumer.subscribe).not.toHaveBeenCalled();
    expect(consumer.run).not.toHaveBeenCalled();
  });
});
