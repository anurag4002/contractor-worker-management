import {
  buildPasswordResetEmailTemplate,
} from '../templates/passwordReset.template.js';

export const BREVO_SMTP_EMAIL_URL = 'https://api.brevo.com/v3/smtp/email';
export const BREVO_REQUEST_TIMEOUT_MS = 5000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isValidEmailAddress = (value) => {
  if (typeof value !== 'string') {
    return false;
  }

  const trimmed = value.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) {
    return false;
  }

  return EMAIL_PATTERN.test(trimmed);
};

export class EmailDeliveryError extends Error {
  constructor(
    message,
    { code = 'EMAIL_DELIVERY_FAILED', statusCode = null, timedOut = false } = {}
  ) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.code = code;
    this.statusCode = statusCode;
    this.timedOut = timedOut;
  }
}

export const getBrevoConfigurationStatus = () => {
  const apiKey =
    typeof process.env.BREVO_API_KEY === 'string'
      ? process.env.BREVO_API_KEY.trim()
      : '';
  const senderEmail =
    typeof process.env.BREVO_SENDER_EMAIL === 'string'
      ? process.env.BREVO_SENDER_EMAIL.trim()
      : '';
  const senderName =
    typeof process.env.BREVO_SENDER_NAME === 'string'
      ? process.env.BREVO_SENDER_NAME.trim()
      : '';

  if (!apiKey && !senderEmail && !senderName) {
    return { status: 'unconfigured', config: null };
  }

  if (
    !apiKey ||
    !senderEmail ||
    !senderName ||
    /[\r\n]/.test(apiKey) ||
    /[\r\n]/.test(senderName) ||
    !isValidEmailAddress(senderEmail)
  ) {
    return { status: 'invalid', config: null };
  }

  return {
    status: 'configured',
    config: {
      apiKey,
      senderEmail,
      senderName,
    },
  };
};

const mapBrevoErrorStatus = (statusCode) => {
  if (statusCode === 400) {
    return {
      code: 'BREVO_BAD_REQUEST',
      message: 'Brevo rejected the email request payload or sender.',
    };
  }
  if (statusCode === 401) {
    return {
      code: 'BREVO_UNAUTHORIZED',
      message: 'Brevo API authentication failed.',
    };
  }
  if (statusCode === 403) {
    return {
      code: 'BREVO_FORBIDDEN',
      message: 'Brevo denied permission for email delivery.',
    };
  }
  if (statusCode === 429) {
    return {
      code: 'BREVO_RATE_LIMITED',
      message: 'Brevo rate limit exceeded.',
    };
  }
  if (statusCode >= 500) {
    return {
      code: 'BREVO_SERVER_ERROR',
      message: 'Brevo service encountered a server error.',
    };
  }
  return {
    code: 'BREVO_UNEXPECTED_STATUS',
    message: 'Brevo returned an unexpected HTTP status.',
  };
};

export const sendEmail = async ({
  to,
  subject,
  htmlContent,
  textContent,
}) => {
  const { status, config } = getBrevoConfigurationStatus();
  if (status !== 'configured' || !config) {
    throw new EmailDeliveryError(
      'Brevo email configuration is missing or invalid.',
      { code: 'BREVO_CONFIG_INVALID' }
    );
  }

  if (
    !isValidEmailAddress(to) ||
    typeof subject !== 'string' ||
    !subject.trim() ||
    typeof htmlContent !== 'string' ||
    !htmlContent.trim() ||
    typeof textContent !== 'string' ||
    !textContent.trim()
  ) {
    throw new EmailDeliveryError('Invalid email delivery payload.', {
      code: 'BREVO_INVALID_INPUT',
    });
  }

  const payload = {
    sender: {
      name: config.senderName,
      email: config.senderEmail,
    },
    to: [
      {
        email: to.trim(),
      },
    ],
    subject: subject.trim(),
    htmlContent,
    textContent,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    BREVO_REQUEST_TIMEOUT_MS
  );

  let response;
  try {
    response = await fetch(BREVO_SMTP_EMAIL_URL, {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        'api-key': config.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    const timedOut = error?.name === 'AbortError';
    throw new EmailDeliveryError(
      timedOut ? 'Brevo email request timed out.' : 'Brevo network request failed.',
      {
        code: timedOut ? 'BREVO_TIMEOUT' : 'BREVO_NETWORK_ERROR',
        timedOut,
      }
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (response?.status !== 201) {
    const mapped = mapBrevoErrorStatus(response?.status ?? 0);
    throw new EmailDeliveryError(mapped.message, {
      code: mapped.code,
      statusCode: response?.status ?? null,
    });
  }

  let data;
  try {
    data = typeof response.json === 'function' ? await response.json() : null;
  } catch {
    throw new EmailDeliveryError('Invalid JSON response from Brevo.', {
      code: 'BREVO_UNEXPECTED_RESPONSE',
      statusCode: 201,
    });
  }

  const messageId =
    typeof data?.messageId === 'string' ? data.messageId.trim() : '';

  if (!messageId) {
    throw new EmailDeliveryError(
      'Brevo response did not include a valid messageId.',
      {
        code: 'BREVO_UNEXPECTED_RESPONSE',
        statusCode: 201,
      }
    );
  }

  return {
    messageId,
    statusCode: 201,
  };
};

export const sendPasswordResetEmail = async ({
  to,
  userName,
  resetLink,
  expiryMinutes,
}) => {
  const { subject, htmlContent, textContent } =
    buildPasswordResetEmailTemplate({
      userName,
      resetLink,
      expiryMinutes,
    });

  return await sendEmail({
    to,
    subject,
    htmlContent,
    textContent,
  });
};

export default {
  getBrevoConfigurationStatus,
  sendEmail,
  sendPasswordResetEmail,
};
