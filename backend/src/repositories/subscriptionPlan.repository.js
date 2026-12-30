import SubscriptionPlan from '../models/SubscriptionPlan.js';

class SubscriptionPlanRepository {
  async create(planData) {
    return await SubscriptionPlan.create(planData);
  }

  async findById(planId) {
    return await SubscriptionPlan.findOne({
      _id: planId,
      isDeleted: false,
    });
  }

  async findByCode(code) {
    return await SubscriptionPlan.findOne({
      code,
      isDeleted: false,
    });
  }

  async findActivePlans() {
    return await SubscriptionPlan.find({
      status: 'ACTIVE',
      isDeleted: false,
    }).sort({ createdAt: 1 });
  }

  async findAll(filter, options = {}) {
    let query = SubscriptionPlan.find(filter);

    if (options.select) {
      query = query.select(options.select);
    }

    if (options.sort) {
      query = query.sort(options.sort);
    }

    if (typeof options.skip === 'number' && options.skip > 0) {
      query = query.skip(options.skip);
    }

    if (typeof options.limit === 'number') {
      query = query.limit(options.limit);
    }

    if (options.lean) {
      query = query.lean();
    }

    return await query;
  }

  async count(filter) {
    return await SubscriptionPlan.countDocuments(filter);
  }

  async update(planId, updateData) {
    return await SubscriptionPlan.findByIdAndUpdate(
      planId,
      updateData,
      {
        returnDocument: 'after',
        runValidators: true,
      }
    );
  }

  async softDelete(planId) {
    return await SubscriptionPlan.findByIdAndUpdate(
      planId,
      {
        isDeleted: true,
        deletedAt: new Date(),
      },
      {
        returnDocument: 'after',
      }
    );
  }
}

export default new SubscriptionPlanRepository();
