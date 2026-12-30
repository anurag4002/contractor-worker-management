import mongoose from 'mongoose';
import { StatusCodes } from 'http-status-codes';
import connectDatabase from '../database/mongodb.js';
import ApiError from '../common/errors/ApiError.js';

const ensureDatabaseConnection = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState === 1) {
      return next();
    }

    await connectDatabase();

    if (mongoose.connection.readyState !== 1) {
      throw new ApiError(
        StatusCodes.SERVICE_UNAVAILABLE,
        'Service temporarily unavailable. Please try again later.'
      );
    }

    return next();
  } catch (error) {
    if (error instanceof ApiError) {
      return next(error);
    }

    return next(
      new ApiError(
        StatusCodes.SERVICE_UNAVAILABLE,
        'Service temporarily unavailable. Please try again later.'
      )
    );
  }
};

export default ensureDatabaseConnection;
