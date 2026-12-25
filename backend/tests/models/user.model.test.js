import { jest } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';

jest.mock('mongoose', () => jest.requireActual('mongoose'));

let mongoose;
let User;
let mongoServer;
let registerSchema;
let updateProfileSchema;
let userService;
let authService;
let userRepository;
let authRepository;

let counter = 0;

const buildUserData = (overrides = {}) => {
  counter += 1;
  return {
    fullName: `Test User ${counter}`,
    email: `user${counter}@example.com`,
    mobileNumber: `987654${String(counter).padStart(4, '0')}`,
    password: 'hashed-password-value',
    role: new mongoose.Types.ObjectId(),
    ...overrides,
  };
};

describe('User model - googleId support', () => {
  beforeAll(async () => {
    mongoose = (await import('mongoose')).default;
    User = (await import('../../src/models/User.js')).default;
    ({ registerSchema, updateProfileSchema } = await import(
      '../../src/validators/auth.validator.js'
    ));
    userService = (await import('../../src/services/user.service.js')).default;
    authService = (await import('../../src/services/auth.service.js')).default;
    userRepository = (await import('../../src/repositories/user.repository.js')).default;
    authRepository = (await import('../../src/repositories/auth.repository.js')).default;

    if (process.env.TEST_MONGODB_URI) {
      await mongoose.connect(process.env.TEST_MONGODB_URI);
    } else {
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());
    }
    await User.init();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('defines a unique partial index on googleId covering string values only', async () => {
    const indexes = await User.collection.indexes();
    const googleIdIndex = indexes.find((idx) => idx.key && idx.key.googleId === 1);

    expect(googleIdIndex).toBeDefined();
    expect(googleIdIndex.unique).toBe(true);
    expect(googleIdIndex.partialFilterExpression).toEqual({
      googleId: { $type: 'string' },
    });
  });

  it('allows creating an existing-style user without googleId and omits the field in storage', async () => {
    const user = await User.create(buildUserData());

    expect(user._id).toBeDefined();
    expect(user.googleId).toBeUndefined();

    const rawDoc = await User.collection.findOne({ _id: user._id });
    expect(Object.prototype.hasOwnProperty.call(rawDoc, 'googleId')).toBe(false);
  });

  it('allows multiple users without googleId without duplicate key errors', async () => {
    const first = await User.create(buildUserData());
    const second = await User.create(buildUserData());
    const third = await User.create(buildUserData());

    const count = await User.countDocuments({
      _id: { $in: [first._id, second._id, third._id] },
    });

    expect(count).toBe(3);
  });

  it('saves a valid googleId and trims surrounding whitespace', async () => {
    const user = await User.create(
      buildUserData({
        googleId: '  google-sub-123456  ',
      })
    );

    const fetched = await User.findById(user._id).select('+googleId');
    expect(fetched.googleId).toBe('google-sub-123456');
  });

  it('rejects duplicate googleId values with a MongoDB duplicate key error', async () => {
    await User.create(buildUserData({ googleId: 'google-sub-duplicate' }));

    await expect(
      User.create(buildUserData({ googleId: 'google-sub-duplicate' }))
    ).rejects.toMatchObject({
      code: 11000,
    });
  });

  it.each(['', '   ', null])(
    'rejects invalid googleId value (%p) on create',
    async (invalidGoogleId) => {
      await expect(
        User.create(buildUserData({ googleId: invalidGoogleId }))
      ).rejects.toThrow(/Google ID must be a non-empty string/);
    }
  );

  it.each(['', '   ', null])(
    'rejects invalid googleId value (%p) on validated update',
    async (invalidGoogleId) => {
      const user = await User.create(buildUserData({ googleId: 'google-sub-valid' }));

      await expect(
        User.findByIdAndUpdate(
          user._id,
          { googleId: invalidGoogleId },
          { returnDocument: 'after', runValidators: true }
        )
      ).rejects.toThrow(/Google ID must be a non-empty string/);
    }
  );

  it('excludes googleId from default queries and returns it only when explicitly selected', async () => {
    const user = await User.create(buildUserData({ googleId: 'google-sub-secret-id' }));

    const foundById = await User.findById(user._id);
    expect(foundById.googleId).toBeUndefined();

    const foundOne = await User.findOne({ _id: user._id });
    expect(foundOne.googleId).toBeUndefined();

    const foundList = await User.find({ _id: user._id });
    expect(foundList[0].googleId).toBeUndefined();

    const foundExplicit = await User.findById(user._id).select('+googleId');
    expect(foundExplicit.googleId).toBe('google-sub-secret-id');
  });

  it('keeps password and mobileNumber required', async () => {
    const withoutPassword = buildUserData();
    delete withoutPassword.password;
    await expect(User.create(withoutPassword)).rejects.toThrow(/Password is required/);

    const withoutMobile = buildUserData();
    delete withoutMobile.mobileNumber;
    await expect(User.create(withoutMobile)).rejects.toThrow(/Mobile number is required/);
  });

  it('strips googleId from register and updateProfile validation schemas', () => {
    const { value: registerValue } = registerSchema.validate(
      {
        fullName: 'New User',
        email: 'newuser@example.com',
        mobileNumber: '9876543210',
        password: 'Password@123',
        companyName: 'Test Co',
        googleId: 'injected-google-id',
      },
      { stripUnknown: true }
    );
    expect(registerValue.googleId).toBeUndefined();

    const { value: profileValue } = updateProfileSchema.validate(
      {
        fullName: 'Updated Name',
        googleId: 'injected-google-id',
      },
      { stripUnknown: true }
    );
    expect(profileValue.googleId).toBeUndefined();
  });

  it('does not forward googleId in authService.updateProfile even if validation is bypassed', async () => {
    const userId = new mongoose.Types.ObjectId();
    jest.spyOn(authRepository, 'findUserById').mockResolvedValue({
      _id: userId,
      username: 'existinguser',
    });
    const updateSpy = jest
      .spyOn(authRepository, 'updateUserById')
      .mockResolvedValue({ _id: userId, fullName: 'Updated Name' });

    await authService.updateProfile(userId, {
      fullName: 'Updated Name',
      googleId: 'attacker-google-id',
    });

    expect(updateSpy).toHaveBeenCalledWith(userId, {
      fullName: 'Updated Name',
    });
  });

  it('does not forward googleId in userService.updateUser even if validation is bypassed', async () => {
    const userId = new mongoose.Types.ObjectId();
    jest.spyOn(userRepository, 'findById').mockResolvedValue({
      _id: userId,
      email: 'existing@example.com',
      mobileNumber: '9876543210',
    });
    const updateSpy = jest
      .spyOn(userRepository, 'update')
      .mockResolvedValue({ _id: userId, fullName: 'Updated Name' });

    await userService.updateUser(
      userId,
      {
        fullName: 'Updated Name',
        googleId: 'attacker-google-id',
        password: 'hacked-password',
      },
      null
    );

    expect(updateSpy).toHaveBeenCalledWith(
      userId,
      {
        fullName: 'Updated Name',
      },
      null
    );
  });
});
