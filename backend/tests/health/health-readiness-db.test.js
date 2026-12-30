import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';

import app, { resetReadinessStateForTests } from '../../src/app.js';
import connectDatabase, {
  disconnectDatabase,
  registerConnectionListeners,
  resetConnectionStateForTests,
} from '../../src/database/mongodb.js';
import SubscriptionPlan from '../../src/models/SubscriptionPlan.js';
import subscriptionPlanService from '../../src/services/subscriptionPlan.service.js';

describe('Phase 5.1 Health, Readiness, DB Lifecycle & Public Plans Optimization', () => {
  const originalReadyStateDescriptor = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    'readyState'
  );
  const originalDbDescriptor = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    'db'
  );

  const setReadyState = (state) => {
    Object.defineProperty(mongoose.connection, 'readyState', {
      configurable: true,
      get: () => state,
    });
  };

  const setConnectionDb = (dbObj) => {
    Object.defineProperty(mongoose.connection, 'db', {
      configurable: true,
      get: () => dbObj,
    });
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    if (mongoose.connect.mockClear) mongoose.connect.mockClear();
    resetConnectionStateForTests();
    resetReadinessStateForTests();
    process.env.VERCEL = '1';
    setReadyState(0);
    setConnectionDb(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.VERCEL;
    if (originalReadyStateDescriptor) {
      Object.defineProperty(
        mongoose.connection,
        'readyState',
        originalReadyStateDescriptor
      );
    }
    if (originalDbDescriptor) {
      Object.defineProperty(mongoose.connection, 'db', originalDbDescriptor);
    }
  });

  test('01-05: GET /api/v1/health returns 200 without DB, preserves contract, sets no-store', async () => {
    const connectSpy = jest.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);

    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Contractor Worker Management API is running.');
    expect(typeof res.body.timestamp).toBe('string');
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
    expect(connectSpy).not.toHaveBeenCalled();
  });

  test('06: GET /api/v1/ready returns 200 when connected and ping succeeds', async () => {
    setReadyState(1);
    const pingMock = jest.fn().mockResolvedValue({ ok: 1 });
    setConnectionDb({ admin: () => ({ ping: pingMock }) });

    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('ready');
    expect(pingMock).toHaveBeenCalledWith({ maxTimeMS: 3000 });
  });

  test('07 & 09: GET /api/v1/ready returns sanitized 503 when disconnected and reconnect fails', async () => {
    setReadyState(0);
    jest
      .spyOn(mongoose, 'connect')
      .mockRejectedValue(
        new Error('mongodb+srv://user:secret@cluster0.internal.net/prod failed')
      );

    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(503);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.success).toBe(false);
    expect(res.body.status).toBe('unavailable');
    expect(JSON.stringify(res.body)).not.toContain('mongodb+srv');
    expect(JSON.stringify(res.body)).not.toContain('secret');
    expect(JSON.stringify(res.body)).not.toContain('cluster0.internal.net');
  });

  test('08: GET /api/v1/ready handles database ping timeout cleanly with 503', async () => {
    setReadyState(1);
    setConnectionDb({
      admin: () => ({
        ping: () => new Promise(() => {}),
      }),
    });
    const realSetTimeout = globalThis.setTimeout;
    jest.spyOn(globalThis, 'setTimeout').mockImplementation((fn, ms, ...args) => {
      return realSetTimeout(fn, ms === 5000 ? 25 : ms, ...args);
    });

    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('unavailable');
  });

  test('10: Existing healthy connection is reused without calling mongoose.connect', async () => {
    setReadyState(1);
    const connectSpy = jest.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);

    await connectDatabase();

    expect(connectSpy).not.toHaveBeenCalled();
  });

  test('11: Concurrent connection calls share a single in-flight promise', async () => {
    setReadyState(0);
    let resolveConnect;
    const connectSpy = jest.spyOn(mongoose, 'connect').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConnect = () => {
            setReadyState(1);
            resolve({ connection: { host: 'mock-host' } });
          };
        })
    );

    const p1 = connectDatabase();
    const p2 = connectDatabase();
    const p3 = connectDatabase();
    resolveConnect();
    await Promise.all([p1, p2, p3]);

    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  test('12 & 15: Failed connection throws (never calls process.exit) and allows subsequent recovery', async () => {
    setReadyState(0);
    const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});
    const connectSpy = jest
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('transient'))
      .mockRejectedValueOnce(new Error('transient'))
      .mockImplementationOnce(async () => {
        setReadyState(1);
        return { connection: { host: 'recovered-host' } };
      });

    await expect(connectDatabase({ retryDelay: 1 })).rejects.toThrow('transient');
    expect(exitSpy).not.toHaveBeenCalled();

    const recovered = await connectDatabase({ retryDelay: 1 });
    expect(recovered.connection.host).toBe('recovered-host');
    expect(connectSpy).toHaveBeenCalledTimes(3);
  });

  test('13 & 23: Disconnected event clears stale connectionPromise so next call reconnects', async () => {
    setReadyState(0);
    const connectSpy = jest
      .spyOn(mongoose, 'connect')
      .mockImplementation(async () => {
        setReadyState(1);
        return { connection: { host: 'cluster-host' } };
      });

    await connectDatabase();
    expect(connectSpy).toHaveBeenCalledTimes(1);

    setReadyState(0);
    const discCall = mongoose.connection.on.mock.calls.find(
      ([evt]) => evt === 'disconnected'
    );
    expect(discCall).toBeDefined();
    discCall[1]();

    await connectDatabase();
    expect(connectSpy).toHaveBeenCalledTimes(2);
  });

  test('14: Connection event listeners are not duplicated across repeated calls', () => {
    registerConnectionListeners();
    const countAfterFirst = mongoose.connection.on.mock.calls.length;

    registerConnectionListeners();
    registerConnectionListeners();

    expect(mongoose.connection.on.mock.calls.length).toBe(countAfterFirst);
  });

  test('16 & 24: Bounded retry limits (VERCEL=1 uses 1 retry, ready uses 0)', async () => {
    setReadyState(0);
    const connectSpy = jest
      .spyOn(mongoose, 'connect')
      .mockRejectedValue(new Error('down'));

    await expect(connectDatabase({ retryDelay: 1 })).rejects.toThrow('down');
    expect(connectSpy).toHaveBeenCalledTimes(2); // initial + 1 serverless retry

    connectSpy.mockClear();
    await expect(
      connectDatabase({ maxRetries: 0, retryDelay: 1 })
    ).rejects.toThrow('down');
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  test('17-20: Public subscription plans query uses lean + select and preserves DTO & filtering', async () => {
    const leanMock = jest.fn().mockResolvedValue([
      {
        _id: 'plan-1',
        name: 'Starter',
        code: 'STARTER',
        description: 'Starter plan',
        pricing: { monthly: 499, annual: 4990 },
        currency: 'INR',
        features: ['Up to 25 workers'],
        limits: { maxWorkers: 25, maxSites: 3, maxAdmins: 1 },
      },
    ]);
    const limitMock = jest.fn().mockReturnValue({ lean: leanMock });
    const sortMock = jest.fn().mockReturnValue({ limit: limitMock });
    const selectMock = jest.fn().mockReturnValue({ sort: sortMock });
    const findSpy = jest.spyOn(SubscriptionPlan, 'find').mockReturnValue({
      select: selectMock,
    });

    const result = await subscriptionPlanService.getPublicPlans();

    expect(findSpy).toHaveBeenCalledWith({ status: 'ACTIVE', isDeleted: false });
    expect(selectMock).toHaveBeenCalledWith(
      'name code description pricing.monthly pricing.annual currency features limits'
    );
    expect(sortMock).toHaveBeenCalledWith({ createdAt: 1 });
    expect(limitMock).toHaveBeenCalledWith(100);
    expect(leanMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual([
      {
        id: 'plan-1',
        name: 'Starter',
        code: 'STARTER',
        description: 'Starter plan',
        monthlyPrice: 499,
        yearlyPrice: 4990,
        currency: 'INR',
        features: ['Up to 25 workers'],
        limits: { maxWorkers: 25, maxSites: 3, maxAdmins: 1 },
      },
    ]);
  });

  test('21 & 22: DB-dependent routes return 503 when DB fails, and protected routes enforce auth when ready', async () => {
    setReadyState(0);
    jest.spyOn(mongoose, 'connect').mockRejectedValue(new Error('db offline'));

    const dbFailRes = await request(app).get('/api/v1/subscription-plans/public');
    expect(dbFailRes.status).toBe(503);
    expect(JSON.stringify(dbFailRes.body)).not.toContain('db offline');

    setReadyState(1);
    const authRes = await request(app).get('/api/v1/subscriptions/current');
    expect(authRes.status).toBe(401);
  });

  test('25: Graceful database shutdown calls mongoose.disconnect and resets promise state', async () => {
    const disconnectSpy = jest
      .spyOn(mongoose, 'disconnect')
      .mockResolvedValue(undefined);

    await disconnectDatabase();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  test('26: Concurrent readiness and app requests share connection init and timeout recovers cleanly', async () => {
    setReadyState(0);
    let resolveConnect;
    let startedResolve;
    const connectStarted = new Promise((r) => {
      startedResolve = r;
    });
    const connectSpy = jest.spyOn(mongoose, 'connect').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConnect = () => {
            setReadyState(1);
            setConnectionDb({
              admin: () => ({ ping: jest.fn().mockResolvedValue({ ok: 1 }) }),
            });
            resolve({ connection: { host: 'shared-host' } });
          };
          startedResolve();
        })
    );

    const allDone = Promise.all([
      request(app).get('/api/v1/ready'),
      request(app).get('/api/v1/ready'),
      request(app).get('/api/v1/subscriptions/current'),
    ]);

    await connectStarted;
    resolveConnect();

    const [r1, r2, r3] = await allDone;
    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(401);
  });

  test('27: Readiness timeout followed by healthy ping succeeds without poisoning shared state', async () => {
    setReadyState(1);
    let resolveSlowPing;
    setConnectionDb({
      admin: () => ({
        ping: () =>
          new Promise((resolve) => {
            resolveSlowPing = () => resolve({ ok: 1 });
          }),
      }),
    });
    const realSetTimeout = globalThis.setTimeout;
    const timeoutSpy = jest.spyOn(globalThis, 'setTimeout').mockImplementation((fn, ms, ...args) => {
      return realSetTimeout(fn, ms === 5000 ? 20 : ms, ...args);
    });

    const res1 = await request(app).get('/api/v1/ready');
    expect(res1.status).toBe(503);
    timeoutSpy.mockRestore();

    resolveSlowPing();
    await new Promise((r) => realSetTimeout(r, 10));

    // Subsequent healthy ping recovers immediately
    setConnectionDb({
      admin: () => ({ ping: jest.fn().mockResolvedValue({ ok: 1 }) }),
    });
    const res2 = await request(app).get('/api/v1/ready');
    expect(res2.status).toBe(200);
  });

  test('28: Stale in-flight connection completion after disconnectDatabase does not overwrite newer state', async () => {
    setReadyState(0);
    let resolveStale;
    const connectSpy = jest.spyOn(mongoose, 'connect').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStale = () => resolve({ connection: { host: 'stale-host' } });
        })
    );
    jest.spyOn(mongoose, 'disconnect').mockResolvedValue(undefined);

    const stalePromise = connectDatabase();
    await disconnectDatabase();
    resolveStale();
    await stalePromise;

    connectSpy.mockImplementationOnce(async () => {
      setReadyState(1);
      return { connection: { host: 'fresh-host' } };
    });

    const fresh = await connectDatabase();
    expect(fresh.connection.host).toBe('fresh-host');
    expect(connectSpy).toHaveBeenCalledTimes(2);
  });

  test('29: Readiness timeout keeps activeReadinessOp coalesced across subsequent requests and recovers on late settle', async () => {
    setReadyState(1);
    let resolvePendingPing;
    const pingMock = jest.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePendingPing = () => resolve({ ok: 1 });
        })
    );
    setConnectionDb({ admin: () => ({ ping: pingMock }) });

    const realSetTimeout = globalThis.setTimeout;
    const timeoutSpy = jest.spyOn(globalThis, 'setTimeout').mockImplementation((fn, ms, ...args) => {
      return realSetTimeout(fn, ms === 5000 ? 20 : ms, ...args);
    });

    const r1 = await request(app).get('/api/v1/ready');
    expect(r1.status).toBe(503);
    expect(pingMock).toHaveBeenCalledTimes(1);

    // Additional readiness requests while original ping is still pending must NOT start new pings
    const [r2, r3] = await Promise.all([
      request(app).get('/api/v1/ready'),
      request(app).get('/api/v1/ready'),
    ]);
    expect(r2.status).toBe(503);
    expect(r3.status).toBe(503);
    expect(pingMock).toHaveBeenCalledTimes(1);

    // Late resolution of original pending ping clears activeReadinessOp without unhandled rejection
    resolvePendingPing();
    await new Promise((r) => realSetTimeout(r, 10));
    timeoutSpy.mockRestore();

    // Subsequent readiness recovers cleanly
    const healthyPing = jest.fn().mockResolvedValue({ ok: 1 });
    setConnectionDb({ admin: () => ({ ping: healthyPing }) });
    const r4 = await request(app).get('/api/v1/ready');
    expect(r4.status).toBe(200);
    expect(healthyPing).toHaveBeenCalledTimes(1);
  });

  test('30: Error and disconnected events during active retry cannot clear in-flight connectionPromise', async () => {
    setReadyState(0);
    let resolveSecondAttempt;
    const connectSpy = jest
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('first-fail'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecondAttempt = () => {
              setReadyState(1);
              resolve({ connection: { host: 'retry-host' } });
            };
          })
      );

    const p1 = connectDatabase({ retryDelay: 25 });
    // Fire error & disconnected events while p1 is mid-retry
    const errCall = mongoose.connection.on.mock.calls.find(([e]) => e === 'error');
    const discCall = mongoose.connection.on.mock.calls.find(([e]) => e === 'disconnected');
    if (errCall) errCall[1](new Error('spurious-error'));
    if (discCall) discCall[1]();

    const p2 = connectDatabase({ retryDelay: 25 });
    await new Promise((r) => setTimeout(r, 40));
    resolveSecondAttempt();

    const [res1, res2] = await Promise.all([p1, p2]);
    expect(res1.connection.host).toBe('retry-host');
    expect(res2.connection.host).toBe('retry-host');
    expect(connectSpy).toHaveBeenCalledTimes(2); // 1 initial + 1 retry, NOT duplicated
  });

  test('31: Readiness maxRetries:0 failure does not strip retry budget from concurrent normal connectDatabase()', async () => {
    setReadyState(0);
    const connectSpy = jest
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('transient-1'))
      .mockImplementationOnce(async () => {
        setReadyState(1);
        return { connection: { host: 'recovered-normal' } };
      });

    const readyPromise = connectDatabase({ maxRetries: 0, retryDelay: 1 });
    const normalPromise = connectDatabase({ retryDelay: 1 });

    await expect(readyPromise).rejects.toThrow('transient-1');
    const normalRes = await normalPromise;
    expect(normalRes.connection.host).toBe('recovered-normal');
    expect(connectSpy).toHaveBeenCalledTimes(2);
  });
});
