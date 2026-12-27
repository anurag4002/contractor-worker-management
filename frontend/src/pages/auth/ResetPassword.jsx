import { useCallback, useEffect, useRef, useState } from "react";
import {
  FiAlertCircle,
  FiArrowLeft,
  FiEye,
  FiEyeOff,
  FiLock,
  FiRefreshCw,
} from "react-icons/fi";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import authService from "../../services/auth.service";
import { showSuccess } from "../../components/common/toast";
import {
  validateConfirmPassword,
  validatePasswordPolicy,
  validateResetPassword,
} from "../../validators/auth.validator";
import {
  classifyMalformedValidateResponse,
  classifyResetSubmitError,
  classifyValidateTokenError,
  PASSWORD_RESET_MESSAGES,
} from "../../utils/passwordResetError";

import {
  Page,
  Card,
  Title,
  Subtitle,
  Form,
  FieldGroup,
  FieldLabel,
  InputGroup,
  Icon,
  Input,
  ToggleButton,
  PasswordStrength,
  ErrorMessage,
  Button,
  SecondaryButton,
  StatusBox,
  HelperText,
  ActionStack,
  Footer,
} from "./ResetPassword.style";
import { FieldErrorText } from "./passwordRecovery.style";

const getPasswordStrength = (pwd) => {
  if (!pwd) return null;
  if (validatePasswordPolicy(pwd)) {
    return { text: "Weak", tone: "weak" };
  }
  if (pwd.length >= 12) {
    return { text: "Strong", tone: "strong" };
  }
  return { text: "Medium", tone: "medium" };
};

const ResetPassword = () => {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const [tokenStatus, setTokenStatus] = useState("checking");
  const [tokenErrorState, setTokenErrorState] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({
    password: "",
    confirmPassword: "",
  });
  const [submitErrorState, setSubmitErrorState] = useState(null);

  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const navigate = useNavigate();
  const { clearLocalSession } = useAuth();

  const tokenStatusRef = useRef(tokenStatus);
  const isMountedRef = useRef(true);
  const verifyRequestIdRef = useRef(0);
  const verifyControllerRef = useRef(null);
  const submitLockRef = useRef(false);
  const hasSubmittedRef = useRef(false);
  const passwordInputRef = useRef(null);
  const confirmPasswordInputRef = useRef(null);

  useEffect(() => {
    tokenStatusRef.current = tokenStatus;
  }, [tokenStatus]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      verifyControllerRef.current?.abort();
    };
  }, []);

  const verifyResetToken = useCallback(async () => {
    const normalizedToken = typeof token === "string" ? token.trim() : "";

    verifyControllerRef.current?.abort();
    verifyRequestIdRef.current += 1;
    const requestId = verifyRequestIdRef.current;

    if (!normalizedToken) {
      setTokenStatus("invalid");
      setTokenErrorState({
        category: "missing",
        message: PASSWORD_RESET_MESSAGES.MISSING_TOKEN,
        canRetry: false,
        canRequestNewLink: true,
      });
      return;
    }

    const controller = new AbortController();
    verifyControllerRef.current = controller;

    setTokenStatus("checking");
    setTokenErrorState(null);
    setSubmitErrorState(null);

    try {
      const response = await authService.validateResetToken(normalizedToken, {
        signal: controller.signal,
      });

      if (!isMountedRef.current || requestId !== verifyRequestIdRef.current) {
        return;
      }

      const validFlag = response?.data?.valid;
      if (typeof validFlag !== "boolean") {
        setTokenStatus("retryable");
        setTokenErrorState(classifyMalformedValidateResponse());
        return;
      }

      if (validFlag) {
        setTokenStatus("valid");
        setTokenErrorState(null);
      } else {
        setTokenStatus("invalid");
        setTokenErrorState({
          category: "invalid_token",
          message: PASSWORD_RESET_MESSAGES.INVALID_OR_EXPIRED,
          canRetry: false,
          canRequestNewLink: true,
        });
      }
    } catch (err) {
      if (!isMountedRef.current || requestId !== verifyRequestIdRef.current) {
        return;
      }

      const classified = classifyValidateTokenError(err);
      if (classified.isTokenInvalid) {
        setTokenStatus("invalid");
        setTokenErrorState(classified);
      } else {
        setTokenStatus("retryable");
        setTokenErrorState(classified);
      }
    }
  }, [token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    verifyResetToken();
  }, [verifyResetToken]);

  useEffect(() => {
    const handlePageHide = () => {
      if (tokenStatusRef.current === "consumed") {
        setPassword("");
        setConfirmPassword("");
        setShowPassword(false);
        setShowConfirmPassword(false);
      }
    };

    const handlePageShow = (event) => {
      if (event.persisted) {
        setPassword("");
        setConfirmPassword("");
        setShowPassword(false);
        setShowConfirmPassword(false);
        verifyResetToken();
      }
    };

    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [verifyResetToken]);

  const handlePasswordChange = (e) => {
    const nextPassword = e.target.value;
    setPassword(nextPassword);
    if (submitErrorState) setSubmitErrorState(null);

    if (hasSubmittedRef.current || fieldErrors.password || fieldErrors.confirmPassword) {
      setFieldErrors((prev) => ({
        password:
          hasSubmittedRef.current || prev.password
            ? validatePasswordPolicy(nextPassword)
            : "",
        confirmPassword:
          hasSubmittedRef.current || prev.confirmPassword
            ? validateConfirmPassword(nextPassword, confirmPassword)
            : "",
      }));
    }
  };

  const handleConfirmPasswordChange = (e) => {
    const nextConfirm = e.target.value;
    setConfirmPassword(nextConfirm);
    if (submitErrorState) setSubmitErrorState(null);

    if (hasSubmittedRef.current || fieldErrors.confirmPassword) {
      setFieldErrors((prev) => ({
        ...prev,
        confirmPassword: validateConfirmPassword(password, nextConfirm),
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading || submitLockRef.current) return;

    if (tokenStatus !== "valid") {
      return;
    }

    hasSubmittedRef.current = true;
    const validationErrors = validateResetPassword({
      password,
      confirmPassword,
    });

    if (validationErrors.password || validationErrors.confirmPassword) {
      setFieldErrors(validationErrors);
      setSubmitErrorState(null);
      if (validationErrors.password) {
        passwordInputRef.current?.focus();
      } else {
        confirmPasswordInputRef.current?.focus();
      }
      return;
    }

    const normalizedToken = typeof token === "string" ? token.trim() : "";
    if (!normalizedToken) {
      setTokenStatus("invalid");
      setTokenErrorState({
        category: "missing",
        message: PASSWORD_RESET_MESSAGES.MISSING_TOKEN,
        canRetry: false,
        canRequestNewLink: true,
      });
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    setFieldErrors({ password: "", confirmPassword: "" });
    setSubmitErrorState(null);

    try {
      await authService.resetPassword(normalizedToken, password);
      if (!isMountedRef.current) return;

      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setShowConfirmPassword(false);
      setTokenStatus("consumed");
      clearLocalSession();
      showSuccess("Password Reset Successfully");
      navigate("/login", { replace: true });
    } catch (err) {
      if (!isMountedRef.current) return;

      const classified = classifyResetSubmitError(err);

      if (classified.isTokenInvalid) {
        setPassword("");
        setConfirmPassword("");
        setShowPassword(false);
        setShowConfirmPassword(false);
        setTokenStatus("invalid");
        setTokenErrorState({
          ...classified,
          canRetry: false,
          canRequestNewLink: true,
        });
        return;
      }

      if (classified.category === "validation" && classified.fieldErrors.password) {
        setFieldErrors((prev) => ({
          ...prev,
          password: classified.fieldErrors.password,
        }));
        passwordInputRef.current?.focus();
        return;
      }

      setSubmitErrorState({
        message: classified.message,
        isUncertainOutcome: classified.isUncertainOutcome,
      });
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  const strength = getPasswordStrength(password);

  const getSubtitleText = () => {
    if (tokenStatus === "valid") return "Create your new password.";
    if (tokenStatus === "checking") return "Verifying your password reset link...";
    if (tokenStatus === "consumed") return "Your password has been updated.";
    if (tokenStatus === "retryable") return "Unable to verify reset link right now.";
    return "Password reset link unavailable.";
  };

  return (
    <Page>
      <Card>
        <Title>Reset Password</Title>

        <Subtitle>{getSubtitleText()}</Subtitle>

        {tokenStatus === "checking" && (
          <StatusBox role="status" aria-live="polite">
            Verifying reset link...
          </StatusBox>
        )}

        {tokenStatus === "consumed" && (
          <ErrorMessage $variant="success" role="status" aria-live="polite">
            Password reset complete. Redirecting to login...
          </ErrorMessage>
        )}

        {tokenStatus === "retryable" && (
          <ActionStack>
            <ErrorMessage $variant="warning" role="alert">
              {tokenErrorState?.message || PASSWORD_RESET_MESSAGES.SERVER_ERROR}
            </ErrorMessage>
            <Button type="button" onClick={verifyResetToken}>
              <FiRefreshCw aria-hidden="true" />
              Try Again
            </Button>
            {tokenErrorState?.canRequestNewLink && (
              <SecondaryButton
                type="button"
                onClick={() => navigate("/forgot-password", { replace: true })}
              >
                Request New Reset Link
              </SecondaryButton>
            )}
          </ActionStack>
        )}

        {tokenStatus === "invalid" && (
          <ActionStack>
            <ErrorMessage $variant="danger" role="alert">
              {tokenErrorState?.message ||
                PASSWORD_RESET_MESSAGES.INVALID_OR_EXPIRED}
            </ErrorMessage>
            <Button
              type="button"
              onClick={() => navigate("/forgot-password", { replace: true })}
            >
              Request New Reset Link
            </Button>
          </ActionStack>
        )}

        {tokenStatus === "valid" && (
          <Form onSubmit={handleSubmit} noValidate>
            {submitErrorState && (
              <ActionStack>
                <ErrorMessage
                  $variant={
                    submitErrorState.isUncertainOutcome ? "warning" : "danger"
                  }
                  role="alert"
                >
                  {submitErrorState.message}
                </ErrorMessage>
                {submitErrorState.isUncertainOutcome && (
                  <SecondaryButton
                    type="button"
                    onClick={() => navigate("/login", { replace: true })}
                  >
                    Try Signing In
                  </SecondaryButton>
                )}
              </ActionStack>
            )}

            <FieldGroup>
              <FieldLabel htmlFor="reset-new-password" $required>
                New Password
              </FieldLabel>
              <InputGroup>
                <Icon aria-hidden="true">
                  <FiLock />
                </Icon>
                <Input
                  ref={passwordInputRef}
                  id="reset-new-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Enter new password"
                  $hasTrailingButton
                  value={password}
                  onChange={handlePasswordChange}
                  disabled={loading}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={
                    fieldErrors.password
                      ? "reset-password-policy reset-new-password-error"
                      : "reset-password-policy"
                  }
                  required
                />
                <ToggleButton
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={loading}
                  aria-label={
                    showPassword ? "Hide new password" : "Show new password"
                  }
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <FiEyeOff aria-hidden="true" />
                  ) : (
                    <FiEye aria-hidden="true" />
                  )}
                </ToggleButton>
              </InputGroup>
              <HelperText id="reset-password-policy">
                8–20 characters with uppercase, lowercase, number, and special
                character (@$!%*?&amp;).
              </HelperText>
              {fieldErrors.password && (
                <FieldErrorText id="reset-new-password-error" role="alert">
                  <FiAlertCircle size={14} aria-hidden="true" />
                  <span>{fieldErrors.password}</span>
                </FieldErrorText>
              )}
            </FieldGroup>

            {strength && (
              <PasswordStrength $tone={strength.tone} aria-live="polite">
                Password Strength : {strength.text}
              </PasswordStrength>
            )}

            <FieldGroup>
              <FieldLabel htmlFor="reset-confirm-password" $required>
                Confirm Password
              </FieldLabel>
              <InputGroup>
                <Icon aria-hidden="true">
                  <FiLock />
                </Icon>
                <Input
                  ref={confirmPasswordInputRef}
                  id="reset-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Confirm new password"
                  $hasTrailingButton
                  value={confirmPassword}
                  onChange={handleConfirmPasswordChange}
                  disabled={loading}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={
                    fieldErrors.confirmPassword
                      ? "reset-confirm-password-error"
                      : undefined
                  }
                  required
                />
                <ToggleButton
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  disabled={loading}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? (
                    <FiEyeOff aria-hidden="true" />
                  ) : (
                    <FiEye aria-hidden="true" />
                  )}
                </ToggleButton>
              </InputGroup>
              {fieldErrors.confirmPassword && (
                <FieldErrorText id="reset-confirm-password-error" role="alert">
                  <FiAlertCircle size={14} aria-hidden="true" />
                  <span>{fieldErrors.confirmPassword}</span>
                </FieldErrorText>
              )}
            </FieldGroup>

            <Button type="submit" disabled={loading} aria-busy={loading}>
              {loading ? "Resetting..." : "Reset Password"}
            </Button>
          </Form>
        )}

        <Footer>
          <Link to="/login" replace>
            <FiArrowLeft aria-hidden="true" />
            Back to Login
          </Link>
        </Footer>
      </Card>
    </Page>
  );
};

export default ResetPassword;
