import { jest } from '@jest/globals';
import crypto from 'crypto';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';

const mockRazorpayOrdersCreate = jest.fn();

jest.unstable_mockModule('razorpay', () => ({
  __esModule: true,
  default: class MockRazorpay {
    constructor() {
      this.orders = {
        create: mockRazorpayOrdersCreate,
      };
    }
  },
}));

import subscriptionRepository from '../../src/repositories/subscription.repository.js';
import subscriptionPlanRepository from '../../src/repositories/subscriptionPlan.repository.js';
import subscriptionPaymentRepository from '../../src/repositories/subscriptionPayment.repository.js';
import tenantRepository from '../../src/repositories/tenant.repository.js';
import notificationService from '../../src/services/notification.service.js';
import SubscriptionPlan from '../../src/models/SubscriptionPlan.js';
import { createPaymentOrderSchema } from '../../src/validators/subscriptionPayment.validator.js';

let paymentProvider;
let subscriptionPaymentService;
let subscriptionPlanService;
let seedSubscriptionPlans;
let subscriptionPaymentController;
let validate;
let errorMiddleware;

beforeAll(async () => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
  process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret';

  paymentProvider = (await import('../../src/services/paymentProvider.js')).default;
  subscriptionPaymentService = (await import('../../src/services/subscriptionPayment.service.js')).default;
  subscriptionPlanService = (await import('../../src/services/subscriptionPlan.service.js')).default;
  seedSubscriptionPlans = (await import('../../src/seeders/subscriptionPlan.seeder.js')).default;
  subscriptionPaymentController = (await import('../../src/controllers/subscriptionPayment.controller.js')).default;
  validate = (await import('../../src/middlewares/validate.middleware.js')).default;
  errorMiddleware = (await import('../../src/middlewares/error.middleware.js')).default;
});

describe('Subscription Payment Pricing Consistency', () => {
  const TENANT_ID = '507f1f77bcf86cd799439011';
  const SUB_ID = '507f1f77bcf86cd799439022';
  const PLAN_ID = '507f1f77bcf86cd799439033';
  const USER = { userId: '507f1f77bcf86cd799439044', email: 'contractor@example.com', tenantId: TENANT_ID };

  let plansStore;
  let subscriptionsStore;
  let paymentsStore;
  let orderCounter;

  const seedDefaultStores = (planOverrides = {}, subOverrides = {}) => {
    const plan = {
      _id: PLAN_ID,
      name: 'Contractor Pro',
      code: 'CONTRACTOR_PRO',
      description: 'Complete workforce management solution',
      pricing: {
        monthly: 2000,
        annual: 22999,
      },
      currency: 'INR',
      features: ['Unlimited Workers', 'Payroll'],
      limits: { maxWorkers: null, maxSites: null, maxAdmins: null },
      status: 'ACTIVE',
      isDeleted: false,
      ...planOverrides,
    };

    const subscription = {
      _id: SUB_ID,
      tenant: TENANT_ID,
      plan: PLAN_ID,
      status: 'TRIAL',
      billingCycle: 'MONTHLY',
      trialStart: new Date('2026-12-27T00:00:00.000Z'),
      trialEndDate: new Date('2027-01-03T00:00:00.000Z'),
      startDate: null,
      endDate: null,
      isDeleted: false,
      ...subOverrides,
    };

    plansStore = new Map([[String(plan._id), plan]]);
    subscriptionsStore = new Map([[String(subscription._id), subscription]]);
    paymentsStore = new Map();
  };

  beforeEach(() => {
    orderCounter = 1;
    seedDefaultStores();

    mockRazorpayOrdersCreate.mockReset().mockImplementation(async (params) => ({
      id: `order_mock_${orderCounter++}`,
      amount: params.amount,
      currency: params.currency,
      receipt: params.receipt,
      notes: params.notes,
    }));

    subscriptionPlanRepository.findById = jest.fn(async (id) => {
      const plan = plansStore.get(String(id));
      if (!plan || plan.isDeleted) return null;
      return plan;
    });

    subscriptionPlanRepository.findByCode = jest.fn(async (code) => {
      for (const plan of plansStore.values()) {
        if (plan.code === code && !plan.isDeleted) return plan;
      }
      return null;
    });

    subscriptionPlanRepository.findAll = jest.fn(async (filter = {}) => {
      return [...plansStore.values()].filter((p) => {
        if (filter.status && p.status !== filter.status) return false;
        if (filter.isDeleted === false && p.isDeleted) return false;
        return true;
      });
    });

    subscriptionRepository.findByTenant = jest.fn(async (tenantId) => {
      for (const sub of subscriptionsStore.values()) {
        if (String(sub.tenant) === String(tenantId) && !sub.isDeleted) return sub;
      }
      return null;
    });

    subscriptionRepository.findById = jest.fn(async (id) => {
      const sub = subscriptionsStore.get(String(id));
      if (!sub || sub.isDeleted) return null;
      return sub;
    });

    subscriptionRepository.create = jest.fn(async (data) => {
      const created = { _id: SUB_ID, isDeleted: false, ...data };
      subscriptionsStore.set(String(created._id), created);
      return created;
    });

    subscriptionRepository.update = jest.fn(async (id, updateData) => {
      const existing = subscriptionsStore.get(String(id));
      if (!existing) return null;
      const updated = { ...existing, ...updateData };
      subscriptionsStore.set(String(id), updated);
      return updated;
    });

    subscriptionPaymentRepository.create = jest.fn(async (data) => {
      const created = { _id: `pay_${paymentsStore.size + 1}`, isDeleted: false, ...data };
      paymentsStore.set(created.providerOrderId, created);
      return created;
    });

    subscriptionPaymentRepository.findByOrderId = jest.fn(async (orderId) => {
      return paymentsStore.get(orderId) || null;
    });

    subscriptionPaymentRepository.update = jest.fn(async (id, updateData) => {
      for (const [key, payment] of paymentsStore.entries()) {
        if (payment._id === id) {
          const updated = { ...payment, ...updateData };
          paymentsStore.set(key, updated);
          return updated;
        }
      }
      return null;
    });

    tenantRepository.findById = jest.fn(async () => ({ _id: TENANT_ID, owner: null }));
    notificationService.createSubscriptionNotification = jest.fn().mockResolvedValue(undefined);

    jest.spyOn(mongoose, 'startSession').mockResolvedValue({
      startTransaction: jest.fn(),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      abortTransaction: jest.fn().mockResolvedValue(undefined),
      endSession: jest.fn(),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('1. computes MONTHLY payment amount from the database SubscriptionPlan', async () => {
    const payment = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER);

    expect(payment.amount).toBe(2000);
    expect(payment.currency).toBe('INR');
    expect(payment.billingCycle).toBe('MONTHLY');
    expect(mockRazorpayOrdersCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 200000, currency: 'INR' })
    );
  });

  it('2. computes YEARLY payment amount from the database SubscriptionPlan', async () => {
    const payment = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'YEARLY', USER);

    expect(payment.amount).toBe(22999);
    expect(payment.currency).toBe('INR');
    expect(payment.billingCycle).toBe('YEARLY');
    expect(mockRazorpayOrdersCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 2299900, currency: 'INR' })
    );
  });

  it('3. reflects dynamic monthly price updates immediately in new payment orders', async () => {
    plansStore.get(PLAN_ID).pricing.monthly = 3499;

    const payment = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER);

    expect(payment.amount).toBe(3499);
    expect(mockRazorpayOrdersCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 349900, currency: 'INR' })
    );
  });

  it('4. reflects dynamic annual price updates immediately in new payment orders', async () => {
    plansStore.get(PLAN_ID).pricing.annual = 34999;

    const payment = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'YEARLY', USER);

    expect(payment.amount).toBe(34999);
    expect(mockRazorpayOrdersCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 3499900, currency: 'INR' })
    );
  });

  it('5. converts rupees to paise exactly once (including decimal rupee values)', async () => {
    plansStore.get(PLAN_ID).pricing.monthly = 1999.5;

    const payment = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER);

    expect(payment.amount).toBe(1999.5);
    expect(mockRazorpayOrdersCreate).toHaveBeenCalledTimes(1);
    expect(mockRazorpayOrdersCreate.mock.calls[0][0].amount).toBe(199950);
  });

  it('6. stores payment amount and currency matching the generated Razorpay order', async () => {
    const payment = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'YEARLY', USER);
    const stored = paymentsStore.get(payment.providerOrderId);

    expect(stored).toBeDefined();
    expect(stored.amount).toBe(22999);
    expect(stored.currency).toBe('INR');
    expect(stored.status).toBe('PENDING');
    expect(stored.metadata.planCode).toBe('CONTRACTOR_PRO');
  });

  it('7. rejects invalid or missing billing cycles without creating orders', async () => {
    await expect(
      subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'WEEKLY', USER)
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      subscriptionPaymentService.createPaymentOrder(TENANT_ID, '', USER)
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      subscriptionPaymentService.createPaymentOrder(TENANT_ID, null, USER)
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(mockRazorpayOrdersCreate).not.toHaveBeenCalled();
    expect(paymentsStore.size).toBe(0);
  });

  it('8. rejects missing subscription plan with 404', async () => {
    plansStore.clear();

    await expect(
      subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER)
    ).rejects.toMatchObject({ statusCode: 404 });

    subscriptionsStore.clear();
    await expect(
      subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER)
    ).rejects.toMatchObject({ statusCode: 404 });

    expect(mockRazorpayOrdersCreate).not.toHaveBeenCalled();
  });

  it('9. prevents inactive or deleted subscription plans from generating orders', async () => {
    plansStore.get(PLAN_ID).status = 'INACTIVE';

    await expect(
      subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER)
    ).rejects.toMatchObject({ statusCode: 404 });

    plansStore.get(PLAN_ID).status = 'ACTIVE';
    plansStore.get(PLAN_ID).isDeleted = true;

    await expect(
      subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'YEARLY', USER)
    ).rejects.toMatchObject({ statusCode: 404 });

    expect(mockRazorpayOrdersCreate).not.toHaveBeenCalled();
  });

  it('10. rejects missing, zero, negative, or malformed pricing values without fallback', async () => {
    for (const badPrice of [0, -100, null, undefined, Number.NaN, '2000']) {
      plansStore.get(PLAN_ID).pricing.monthly = badPrice;
      await expect(
        subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER)
      ).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(mockRazorpayOrdersCreate).not.toHaveBeenCalled();
    expect(() => paymentProvider.getAmount('MONTHLY')).toThrow();
  });

  it('11. rejects unsupported or malformed plan currencies', async () => {
    for (const badCurrency of ['USD', 'EUR', 'XYZ', '', null]) {
      plansStore.get(PLAN_ID).currency = badCurrency;
      await expect(
        subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER)
      ).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(mockRazorpayOrdersCreate).not.toHaveBeenCalled();
  });

  it('12. preserves historical completed payment records when plan pricing changes', async () => {
    const firstOrder = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER);
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${firstOrder.providerOrderId}|pay_hist_1`)
      .digest('hex');

    await subscriptionPaymentService.verifyPaymentAndActivateSubscription({
      providerOrderId: firstOrder.providerOrderId,
      providerPaymentId: 'pay_hist_1',
      providerSignature: sig,
      billingCycle: 'MONTHLY',
      amount: 2000,
      currency: 'INR',
    });

    plansStore.get(PLAN_ID).pricing.monthly = 4500;
    const historicalPayment = paymentsStore.get(firstOrder.providerOrderId);

    expect(historicalPayment.status).toBe('COMPLETED');
    expect(historicalPayment.amount).toBe(2000);
  });

  it('13. preserves existing pending order amount and verifies against stored order amount after catalog update', async () => {
    plansStore.get(PLAN_ID).pricing.monthly = 2499;
    const pendingOrder = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER);
    expect(pendingOrder.amount).toBe(2499);

    // Admin subsequently lowers catalog price
    plansStore.get(PLAN_ID).pricing.monthly = 2000;
    expect(paymentsStore.get(pendingOrder.providerOrderId).amount).toBe(2499);

    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${pendingOrder.providerOrderId}|pay_pending_1`)
      .digest('hex');

    // Verification checks against stored pending order amount (2499), not tampered/new catalog amount
    await expect(
      subscriptionPaymentService.verifyPaymentAndActivateSubscription({
        providerOrderId: pendingOrder.providerOrderId,
        providerPaymentId: 'pay_pending_1',
        providerSignature: sig,
        billingCycle: 'MONTHLY',
        amount: 2000,
        currency: 'INR',
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    const verified = await subscriptionPaymentService.verifyPaymentAndActivateSubscription({
      providerOrderId: pendingOrder.providerOrderId,
      providerPaymentId: 'pay_pending_1',
      providerSignature: sig,
      billingCycle: 'MONTHLY',
      amount: 2499,
      currency: 'INR',
    });

    expect(verified.status).toBe('COMPLETED');
    expect(verified.amount).toBe(2499);
  });

  it('14. prevents frontend-supplied amount or currency from overriding server pricing', async () => {
    const { error } = createPaymentOrderSchema.validate({
      billingCycle: 'MONTHLY',
      amount: 1,
      currency: 'USD',
    });
    expect(error).toBeDefined();

    const app = express();
    app.use(express.json());
    app.post(
      '/api/v1/subscription-payments/orders',
      (req, _res, next) => {
        req.user = USER;
        next();
      },
      validate(createPaymentOrderSchema),
      subscriptionPaymentController.createPaymentOrder
    );
    app.use(errorMiddleware);

    const tamperedRes = await request(app)
      .post('/api/v1/subscription-payments/orders')
      .send({ billingCycle: 'MONTHLY', amount: 1, currency: 'USD' });
    expect(tamperedRes.status).toBe(201);
    expect(tamperedRes.body.data.amount).toBe(2000);
    expect(tamperedRes.body.data.currency).toBe('INR');
    expect(mockRazorpayOrdersCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 200000, currency: 'INR' })
    );

    const validRes = await request(app)
      .post('/api/v1/subscription-payments/orders')
      .send({ billingCycle: 'YEARLY' });
    expect(validRes.status).toBe(201);
    expect(validRes.body.data.amount).toBe(22999);
    expect(mockRazorpayOrdersCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 2299900, currency: 'INR' })
    );
  });

  it('15. seeder uses $setOnInsert so existing administrator-configured prices are preserved', async () => {
    const existingConfiguredPlan = {
      code: 'CONTRACTOR_PRO',
      pricing: { monthly: 2000, annual: 22999 },
      status: 'ACTIVE',
    };
    const dbRecords = new Map([['CONTRACTOR_PRO', existingConfiguredPlan]]);

    const spy = jest.spyOn(SubscriptionPlan, 'findOneAndUpdate').mockImplementation(
      async (filter, update, options) => {
        expect(options.upsert).toBe(true);
        expect(update.$setOnInsert).toBeDefined();
        expect(update.pricing).toBeUndefined();

        if (!dbRecords.has(filter.code)) {
          dbRecords.set(filter.code, update.$setOnInsert);
        }
        return dbRecords.get(filter.code);
      }
    );

    await seedSubscriptionPlans();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(dbRecords.get('CONTRACTOR_PRO').pricing).toEqual({
      monthly: 2000,
      annual: 22999,
    });

    // Fresh DB without CONTRACTOR_PRO initializes default plan
    dbRecords.clear();
    await seedSubscriptionPlans();
    expect(dbRecords.get('CONTRACTOR_PRO')).toBeDefined();
    expect(dbRecords.get('CONTRACTOR_PRO').code).toBe('CONTRACTOR_PRO');
  });

  it('16. payment order amount matches the public catalog price for a new subscription', async () => {
    subscriptionsStore.clear();

    const publicPlans = await subscriptionPlanService.getPublicPlans();
    const catalogPlan = publicPlans.find((p) => p.code === 'CONTRACTOR_PRO');

    const monthlyPayment = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'MONTHLY', USER);
    expect(monthlyPayment.amount).toBe(catalogPlan.monthlyPrice);

    const yearlyPayment = await subscriptionPaymentService.createPaymentOrder(TENANT_ID, 'YEARLY', USER);
    expect(yearlyPayment.amount).toBe(catalogPlan.yearlyPrice);
  });
});
