import { jest } from '@jest/globals';
import { OAuth2Client } from 'google-auth-library';

jest.mock('mongoose', () => jest.requireActual('mongoose'));

const TEST_MONGODB_URI = process.env.TEST_MONGODB_URI?.trim() || '';
const PROD_MONGODB_URI = process.env.MONGODB_URI?.trim() || '';

const hasSafeTestDb = Boolean(
  TEST_MONGODB_URI && (!PROD_MONGODB_URI || TEST_MONGODB_URI !== PROD_MONGODB_URI)
);

const describeIfTestDb = hasSafeTestDb ? describe : describe.skip;

describeIfTestDb(
  'Google registration - real MongoDB replica-set integration (TEST_MONGODB_URI)',
  () => {
    let mongoose;
    let User;
    let Tenant;
    let Role;
    let Subscription;
    let SubscriptionPlan;
    let Notification;
    let authService;
    let subscriptionService;
    let env;

    const runId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const testClientId = 'integration-test-client.apps.googleusercontent.com';
    const createdEmails = [];
    const createdTenantIds = [];
    const createdUserIds = [];
    let seededRole = null;
    let seededPlan = null;
    let originalClientId;

    beforeAll(async () => {
      mongoose = (await import('mongoose')).default;
      User = (await import('../../src/models/User.js')).default;
      Tenant = (await import('../../src/models/Tenant.js')).default;
      Role = (await import('../../src/models/Role.js')).default;
      Subscription = (await import('../../src/models/Subscription.js')).default;
      SubscriptionPlan = (await import('../../src/models/SubscriptionPlan.js')).default;
      Notification = (await import('../../src/models/Notification.js')).default;
      authService = (await import('../../src/services/auth.service.js')).default;
      subscriptionService = (await import('../../src/services/subscription.service.js')).default;
      env = (await import('../../src/config/env.js')).default;

      if (!TEST_MONGODB_URI || TEST_MONGODB_URI === PROD_MONGODB_URI) {
        throw new Error('Refusing to run integration tests without a separate TEST_MONGODB_URI.');
      }

      originalClientId = env.GOOGLE_CLIENT_ID;
      env.GOOGLE_CLIENT_ID = testClientId;
      env.JWT_SECRET = env.JWT_SECRET || 'integration-jwt-secret-1234567890';
      env.JWT_REFRESH_SECRET = env.JWT_REFRESH_SECRET || 'integration-refresh-secret-1234567890';

      await mongoose.connect(TEST_MONGODB_URI);
      await Promise.all([
        User.init(),
        Tenant.init(),
        Role.init(),
        Subscription.init(),
        SubscriptionPlan.init(),
        Notification.init(),
      ]);

      seededRole = await Role.findOne({ code: 'TENANT_ADMIN', isDeleted: false });
      if (!seededRole) {
        seededRole = await Role.create({
          name: 'Tenant Admin',
          code: 'TENANT_ADMIN',
          status: 'ACTIVE',
          permissions: [],
        });
      }

      seededPlan = await SubscriptionPlan.findOne({ code: 'CONTRACTOR_PRO', isDeleted: false });
      if (!seededPlan) {
        seededPlan = await SubscriptionPlan.create({
          name: 'Contractor Pro',
          code: 'CONTRACTOR_PRO',
          monthlyPrice: 999,
          yearlyPrice: 9999,
          status: 'ACTIVE',
        });
      }
    });

    afterAll(async () => {
      if (env) {
        env.GOOGLE_CLIENT_ID = originalClientId;
      }

      if (mongoose && mongoose.connection.readyState === 1) {
        await Notification.deleteMany({ tenant: { $in: createdTenantIds } });
        await Subscription.deleteMany({ tenant: { $in: createdTenantIds } });
        await Tenant.deleteMany({ _id: { $in: createdTenantIds } });
        await User.deleteMany({
          $or: [{ _id: { $in: createdUserIds } }, { email: { $in: createdEmails } }],
        });
        await mongoose.disconnect();
      }
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const mockGoogle = (googleId, email) =>
      jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
        getPayload: () => ({
          iss: 'https://accounts.google.com',
          aud: testClientId,
          exp: Math.floor(Date.now() / 1000) + 3600,
          sub: googleId,
          email,
          email_verified: true,
          name: 'Replica Set User',
        }),
      });

    it('commits user, tenant, trial subscription, and one TRIAL_STARTED notification atomically', async () => {
      const email = `google.int.${runId}@example.com`;
      const googleId = `google-int-sub-${runId}`;
      createdEmails.push(email);
      mockGoogle(googleId, email);

      const result = await authService.googleRegister({
        credential: 'mocked-credential',
        fullName: 'Replica Set User',
        mobileNumber: `98${String(Date.now()).slice(-8)}`,
        password: 'Password@123',
        companyName: `Replica Test Co ${runId}`,
        billingCycle: 'MONTHLY',
      });

      const userId = result.user._id;
      const tenantId = result.user.tenant;
      createdUserIds.push(userId);
      createdTenantIds.push(tenantId);

      const storedUser = await User.findById(userId).select('+googleId');
      const storedTenant = await Tenant.findById(tenantId);
      const storedSub = await Subscription.findOne({ tenant: tenantId });
      const notifications = await Notification.find({
        tenant: tenantId,
        category: 'SUBSCRIPTION',
        eventType: 'TRIAL_STARTED',
      });

      expect(storedUser.googleId).toBe(googleId);
      expect(storedUser.email).toBe(email);
      expect(storedUser.isEmailVerified).toBe(true);
      expect(storedUser.tenant.toString()).toBe(tenantId.toString());
      expect(storedTenant.owner.toString()).toBe(userId.toString());
      expect(storedSub.status).toBe('TRIAL');
      expect(notifications).toHaveLength(1);

      // Retrying post-commit notification does not create a duplicate
      await subscriptionService.notifyTrialStarted(tenantId, storedSub);
      const notificationsAfterRetry = await Notification.find({
        tenant: tenantId,
        category: 'SUBSCRIPTION',
        eventType: 'TRIAL_STARTED',
      });
      expect(notificationsAfterRetry).toHaveLength(1);

      // Subsequent Google login succeeds with newly created account
      const loginResult = await authService.googleLogin('mocked-credential');
      expect(loginResult.outcome).toBe('AUTHENTICATED');
      expect(loginResult.accessToken).toBeDefined();
    });

    it('rolls back user and tenant and sends zero notifications when trial subscription creation fails', async () => {
      const email = `google.rollback.${runId}@example.com`;
      const googleId = `google-rollback-sub-${runId}`;
      createdEmails.push(email);
      mockGoogle(googleId, email);

      jest
        .spyOn(subscriptionService, 'createTrialSubscription')
        .mockRejectedValueOnce(new Error('Simulated trial subscription failure'));

      await expect(
        authService.googleRegister({
          credential: 'mocked-credential',
          fullName: 'Rollback User',
          mobileNumber: `97${String(Date.now()).slice(-8)}`,
          password: 'Password@123',
          companyName: `Rollback Co ${runId}`,
          billingCycle: 'MONTHLY',
        })
      ).rejects.toThrow('Simulated trial subscription failure');

      const orphanUser = await User.findOne({ email });
      const orphanTenant = await Tenant.findOne({ email });
      const orphanNotification = await Notification.findOne({
        category: 'SUBSCRIPTION',
        eventType: 'TRIAL_STARTED',
        title: 'Trial Started',
        tenant: orphanTenant?._id || null,
      });

      expect(orphanUser).toBeNull();
      expect(orphanTenant).toBeNull();
      expect(orphanNotification).toBeNull();
    });
  }
);
