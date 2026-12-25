import { jest } from '@jest/globals';

jest.mock('mongoose', () => jest.requireActual('mongoose'));

let mongoose;
let User;
let registerSchema;
let updateProfileSchema;
let userService;
let authService;
let userRepository;
let authRepository;

const buildUserData = (overrides = {}) => ({
  fullName: 'Test User',
  email: 'user@example.com',
  mobileNumber: '9876543210',
  password: 'hashed-password-value',
  role: new mongoose.Types.ObjectId(),
  ...overrides,
});

describe('User schema, validation, index definition & mass-assignment protection', () => {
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
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('configures googleId as an optional trimmed String with select:false and no default', () => {
    const path = User.schema.path('googleId');

    expect(path).toBeDefined();
    expect(path.instance).toBe('String');
    expect(path.options.trim).toBe(true);
    expect(path.options.select).toBe(false);
    expect(path.options.required).toBeFalsy();
    expect(Object.prototype.hasOwnProperty.call(path.options, 'default')).toBe(false);
  });

  it('defines a unique partial index on googleId covering string values only', () => {
    const indexes = User.schema.indexes();
    const googleIdEntry = indexes.find(([fields]) => fields.googleId === 1);

    expect(googleIdEntry).toBeDefined();
    const [, options] = googleIdEntry;
    expect(options.unique).toBe(true);
    expect(options.partialFilterExpression).toEqual({
      googleId: { $type: 'string' },
    });
  });

  it('validates existing users without googleId and omits the field', async () => {
    const doc = new User(buildUserData());

    await expect(doc.validate()).resolves.toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(doc.toObject(), 'googleId')).toBe(false);
  });

  it('validates a user with a valid googleId and trims whitespace', async () => {
    const doc = new User(buildUserData({ googleId: '  google-sub-12345  ' }));

    await expect(doc.validate()).resolves.toBeUndefined();
    expect(doc.googleId).toBe('google-sub-12345');
  });

  it.each(['', '   ', null])('rejects invalid googleId value (%p)', async (invalidGoogleId) => {
    const doc = new User(buildUserData({ googleId: invalidGoogleId }));

    await expect(doc.validate()).rejects.toThrow(/Google ID must be a non-empty string/);
  });

  it('keeps password and mobileNumber required', async () => {
    const withoutPassword = buildUserData();
    delete withoutPassword.password;
    await expect(new User(withoutPassword).validate()).rejects.toThrow(/Password is required/);

    const withoutMobile = buildUserData();
    delete withoutMobile.mobileNumber;
    await expect(new User(withoutMobile).validate()).rejects.toThrow(/Mobile number is required/);
  });

  it('strips googleId from register and updateProfile Joi schemas', () => {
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

  it('prevents mass assignment of googleId in authService.updateProfile', async () => {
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

  it('prevents mass assignment of googleId and password in userService.updateUser', async () => {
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
