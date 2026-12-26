export const PASSWORD_RESET_EMAIL_SUBJECT =
  'Reset Your Password – Contractor Worker Management';

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizeHttpUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('A valid reset link is required.');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('A valid reset link is required.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Reset link must use http or https protocol.');
  }

  return parsed.toString();
};

export const buildPasswordResetEmailTemplate = ({
  userName,
  resetLink,
  expiryMinutes,
  currentYear = new Date().getFullYear(),
}) => {
  const safeUserName =
    typeof userName === 'string' && userName.trim() ? userName.trim() : 'there';
  const validatedResetLink = sanitizeHttpUrl(resetLink);
  const parsedExpiry = Number(expiryMinutes);
  const safeExpiryMinutes =
    Number.isFinite(parsedExpiry) && parsedExpiry > 0 ? parsedExpiry : 15;
  const safeYear = Number.isInteger(Number(currentYear))
    ? Number(currentYear)
    : new Date().getFullYear();

  const escapedUserName = escapeHtml(safeUserName);
  const escapedResetLink = escapeHtml(validatedResetLink);
  const escapedExpiry = escapeHtml(safeExpiryMinutes);
  const escapedYear = escapeHtml(safeYear);

  const textContent = [
    `Hello ${safeUserName},`,
    '',
    'We received a request to reset your password for your Contractor Worker Management account.',
    '',
    'Click the link below to create a new password:',
    validatedResetLink,
    '',
    `This link will expire in ${safeExpiryMinutes} minutes.`,
    '',
    'If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.',
    '',
    'Contractor Worker Management System',
    `© ${safeYear} All rights reserved.`,
  ].join('\n');

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(PASSWORD_RESET_EMAIL_SUBJECT)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#F1F5F9;margin:0;padding:24px 12px;">
    <tr>
      <td align="center" style="padding:0;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#0F172A;padding:24px 32px;text-align:left;">
              <p style="margin:0;font-size:18px;line-height:26px;font-weight:700;color:#FFFFFF;letter-spacing:-0.01em;">
                Contractor Worker Management System
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#FFFFFF;padding:32px;">
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:30px;font-weight:700;color:#0F172A;">
                Reset Your Password
              </h1>
              <p style="margin:0 0 16px 0;font-size:15px;line-height:24px;color:#334155;">
                Hello ${escapedUserName},
              </p>
              <p style="margin:0 0 16px 0;font-size:15px;line-height:24px;color:#334155;">
                We received a request to reset your password for your Contractor Worker Management account.
              </p>
              <p style="margin:0 0 24px 0;font-size:15px;line-height:24px;color:#334155;">
                Click the button below to create a new password.
              </p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px 0;">
                <tr>
                  <td align="center" bgcolor="#3B82F6" style="border-radius:8px;">
                    <a href="${escapedResetLink}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;line-height:20px;font-weight:600;color:#FFFFFF;background-color:#3B82F6;text-decoration:none;border-radius:8px;">
                      Reset My Password
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:22px;font-weight:600;color:#0F172A;">
                This link will expire in ${escapedExpiry} minutes.
              </p>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:22px;color:#475569;">
                If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.
              </p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="margin:0 0 8px 0;font-size:13px;line-height:20px;font-weight:600;color:#334155;">
                      Button not working? Copy and paste or click the link below:
                    </p>
                    <p style="margin:0;font-size:13px;line-height:20px;word-break:break-all;">
                      <a href="${escapedResetLink}" target="_blank" rel="noopener noreferrer" style="color:#2563EB;text-decoration:underline;">${escapedResetLink}</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:20px 32px;text-align:center;">
              <p style="margin:0 0 4px 0;font-size:13px;line-height:20px;font-weight:600;color:#334155;">
                Contractor Worker Management System
              </p>
              <p style="margin:0;font-size:12px;line-height:18px;color:#64748B;">
                &copy; ${escapedYear} All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: PASSWORD_RESET_EMAIL_SUBJECT,
    htmlContent,
    textContent,
  };
};
