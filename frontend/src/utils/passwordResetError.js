import { hasTechnicalDetails, sanitizeFieldErrors } from "./errorMapper";

export const PASSWORD_RESET_MESSAGES = {
  MISSING_TOKEN: "This password reset link is invalid or missing.",
  INVALID_OR_EXPIRED: "This password reset link is invalid or has expired.",
  EXPIRED_TOKEN: "This password reset link has expired. Please request a new one.",
  NETWORK_ERROR: "Unable to connect. Check your internet connection and try again.",
  SERVER_ERROR: "We're having trouble processing your request. Please try again later.",
  RATE_LIMIT: "Too many attempts. Please wait before trying again.",
  VALIDATE_TIMEOUT: "The verification request timed out. Please try again.",
  SUBMIT_TIMEOUT_UNCERTAIN:
    "Your request timed out before we could confirm whether your password was updated. Please wait a moment and try signing in, or request a new reset link if needed.",
  CANCELLED: "The request was cancelled. Please try again.",
  PASSWORD_POLICY_FALLBACK:
    "Password must be 8-20 characters and include uppercase, lowercase, number, and special character (@$!%*?&).",
  UNKNOWN_ERROR: "Something went wrong. Please try again later.",
};

const extractServerMessage = (error) => {
  const data = error?.response?.data;
  if (typeof data === "string") return data.trim();
  if (!data || typeof data !== "object") return "";
  const raw = data.message || data.error || data.title || data.detail || "";
  return typeof raw === "string" ? raw.trim() : "";
};

const isCancelledError = (error) =>
  error?.code === "ERR_CANCELED" ||
  error?.name === "CanceledError" ||
  error?.name === "AbortError";

const isTimeoutError = (error) => {
  if (error?.code === "ECONNABORTED" || error?.code === "ETIMEDOUT") {
    return true;
  }
  const msg = typeof error?.message === "string" ? error.message.toLowerCase() : "";
  return msg.includes("timeout") || msg.includes("timed out");
};

const classifyTransportOrStatusError = (error) => {
  if (isCancelledError(error)) {
    return "cancelled";
  }

  if (!error?.response) {
    return isTimeoutError(error) ? "timeout" : "network";
  }

  const status = error.response.status;
  if (status === 429) return "rate_limit";
  if (status >= 500) return "server";
  if (status === 401 || status === 403 || status === 404) return "endpoint_error";
  return null;
};

/**
 * Classifies errors from non-consuming reset token verification.
 * Transient failures allow safe retry; only confirmed token errors invalidate the link.
 */
export const classifyValidateTokenError = (error) => {
  const transportKind = classifyTransportOrStatusError(error);

  if (transportKind === "cancelled") {
    return {
      category: "cancelled",
      message: PASSWORD_RESET_MESSAGES.CANCELLED,
      canRetry: true,
      canRequestNewLink: false,
      isTokenInvalid: false,
    };
  }

  if (transportKind === "timeout") {
    return {
      category: "timeout",
      message: PASSWORD_RESET_MESSAGES.VALIDATE_TIMEOUT,
      canRetry: true,
      canRequestNewLink: true,
      isTokenInvalid: false,
    };
  }

  if (transportKind === "network") {
    return {
      category: "network",
      message: PASSWORD_RESET_MESSAGES.NETWORK_ERROR,
      canRetry: true,
      canRequestNewLink: false,
      isTokenInvalid: false,
    };
  }

  if (transportKind === "rate_limit") {
    return {
      category: "rate_limit",
      message: PASSWORD_RESET_MESSAGES.RATE_LIMIT,
      canRetry: true,
      canRequestNewLink: false,
      isTokenInvalid: false,
    };
  }

  if (transportKind === "server" || transportKind === "endpoint_error") {
    return {
      category: transportKind,
      message: PASSWORD_RESET_MESSAGES.SERVER_ERROR,
      canRetry: true,
      canRequestNewLink: true,
      isTokenInvalid: false,
    };
  }

  const status = error?.response?.status;
  const serverMessage = extractServerMessage(error);
  const lowerMessage = serverMessage.toLowerCase();
  const fieldErrors = sanitizeFieldErrors(error?.response?.data?.errors);

  if (status === 400 || status === 422) {
    if (lowerMessage.includes("expired")) {
      return {
        category: "expired",
        message: PASSWORD_RESET_MESSAGES.EXPIRED_TOKEN,
        canRetry: false,
        canRequestNewLink: true,
        isTokenInvalid: true,
      };
    }

    if (
      Boolean(fieldErrors.token) ||
      lowerMessage.includes("invalid") ||
      lowerMessage.includes("token") ||
      lowerMessage.includes("used")
    ) {
      return {
        category: "invalid_token",
        message: PASSWORD_RESET_MESSAGES.INVALID_OR_EXPIRED,
        canRetry: false,
        canRequestNewLink: true,
        isTokenInvalid: true,
      };
    }
  }

  return {
    category: "unknown",
    message: PASSWORD_RESET_MESSAGES.SERVER_ERROR,
    canRetry: true,
    canRequestNewLink: true,
    isTokenInvalid: false,
  };
};

export const classifyMalformedValidateResponse = () => ({
  category: "malformed",
  message: PASSWORD_RESET_MESSAGES.SERVER_ERROR,
  canRetry: true,
  canRequestNewLink: true,
  isTokenInvalid: false,
});

/**
 * Classifies errors from non-idempotent password update submission.
 * Never recommends automatic retries; surfaces safe guidance for uncertain timeouts.
 */
export const classifyResetSubmitError = (error) => {
  const transportKind = classifyTransportOrStatusError(error);

  if (transportKind === "cancelled") {
    return {
      category: "cancelled",
      message: PASSWORD_RESET_MESSAGES.CANCELLED,
      isTokenInvalid: false,
      isUncertainOutcome: false,
      fieldErrors: {},
    };
  }

  if (transportKind === "timeout") {
    return {
      category: "timeout",
      message: PASSWORD_RESET_MESSAGES.SUBMIT_TIMEOUT_UNCERTAIN,
      isTokenInvalid: false,
      isUncertainOutcome: true,
      fieldErrors: {},
    };
  }

  if (transportKind === "network") {
    return {
      category: "network",
      message: PASSWORD_RESET_MESSAGES.NETWORK_ERROR,
      isTokenInvalid: false,
      isUncertainOutcome: false,
      fieldErrors: {},
    };
  }

  if (transportKind === "rate_limit") {
    return {
      category: "rate_limit",
      message: PASSWORD_RESET_MESSAGES.RATE_LIMIT,
      isTokenInvalid: false,
      isUncertainOutcome: false,
      fieldErrors: {},
    };
  }

  if (transportKind === "server" || transportKind === "endpoint_error") {
    return {
      category: transportKind,
      message: PASSWORD_RESET_MESSAGES.SERVER_ERROR,
      isTokenInvalid: false,
      isUncertainOutcome: error?.response?.status === 504,
      fieldErrors: {},
    };
  }

  const status = error?.response?.status;
  const serverMessage = extractServerMessage(error);
  const lowerMessage = serverMessage.toLowerCase();
  const fieldErrors = sanitizeFieldErrors(error?.response?.data?.errors);

  if (status === 400 || status === 422) {
    if (lowerMessage.includes("expired")) {
      return {
        category: "expired",
        message: PASSWORD_RESET_MESSAGES.EXPIRED_TOKEN,
        isTokenInvalid: true,
        isUncertainOutcome: false,
        fieldErrors: {},
      };
    }

    if (
      Boolean(fieldErrors.token) ||
      lowerMessage.includes("token") ||
      lowerMessage.includes("invalid") ||
      lowerMessage.includes("used")
    ) {
      return {
        category: "invalid_token",
        message: PASSWORD_RESET_MESSAGES.INVALID_OR_EXPIRED,
        isTokenInvalid: true,
        isUncertainOutcome: false,
        fieldErrors: {},
      };
    }

    const passwordError =
      fieldErrors.password ||
      (!hasTechnicalDetails(serverMessage) && lowerMessage.includes("password")
        ? serverMessage
        : PASSWORD_RESET_MESSAGES.PASSWORD_POLICY_FALLBACK);

    return {
      category: "validation",
      message: passwordError,
      isTokenInvalid: false,
      isUncertainOutcome: false,
      fieldErrors: { password: passwordError },
    };
  }

  return {
    category: "unknown",
    message: PASSWORD_RESET_MESSAGES.UNKNOWN_ERROR,
    isTokenInvalid: false,
    isUncertainOutcome: false,
    fieldErrors: {},
  };
};

/**
 * Classifies errors from Forgot Password requests without exposing technical details.
 */
export const classifyForgotPasswordError = (error) => {
  const transportKind = classifyTransportOrStatusError(error);

  if (transportKind === "cancelled") {
    return {
      category: "cancelled",
      message: PASSWORD_RESET_MESSAGES.CANCELLED,
      fieldErrors: {},
    };
  }

  if (transportKind === "timeout") {
    return {
      category: "timeout",
      message: PASSWORD_RESET_MESSAGES.VALIDATE_TIMEOUT,
      fieldErrors: {},
    };
  }

  if (transportKind === "network") {
    return {
      category: "network",
      message: PASSWORD_RESET_MESSAGES.NETWORK_ERROR,
      fieldErrors: {},
    };
  }

  if (transportKind === "rate_limit") {
    return {
      category: "rate_limit",
      message: PASSWORD_RESET_MESSAGES.RATE_LIMIT,
      fieldErrors: {},
    };
  }

  if (transportKind === "server" || transportKind === "endpoint_error") {
    return {
      category: transportKind,
      message: PASSWORD_RESET_MESSAGES.SERVER_ERROR,
      fieldErrors: {},
    };
  }

  const status = error?.response?.status;
  const fieldErrors = sanitizeFieldErrors(error?.response?.data?.errors);

  if ((status === 400 || status === 422) && fieldErrors.email) {
    return {
      category: "validation",
      message: fieldErrors.email,
      fieldErrors: { email: fieldErrors.email },
    };
  }

  if (status === 400 || status === 422) {
    return {
      category: "validation",
      message: "Please enter a valid email address.",
      fieldErrors: { email: "Please enter a valid email address." },
    };
  }

  return {
    category: "unknown",
    message: PASSWORD_RESET_MESSAGES.UNKNOWN_ERROR,
    fieldErrors: {},
  };
};
