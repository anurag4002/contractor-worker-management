import { useEffect, useRef, useState } from "react";
import { FiAlertCircle, FiArrowLeft, FiMail } from "react-icons/fi";
import { Link } from "react-router-dom";

import authService from "../../services/auth.service";
import { validateForgotPassword } from "../../validators/auth.validator";
import { classifyForgotPasswordError } from "../../utils/passwordResetError";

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
  Button,
  Footer,
  SuccessMessage,
  ErrorMessage,
} from "./ForgotPassword.style";
import { FieldErrorText } from "./passwordRecovery.style";

const ForgotPassword = () => {
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const emailInputRef = useRef(null);
  const hasSubmittedRef = useRef(false);
  const submitLockRef = useRef(false);
  const isMountedRef = useRef(true);
  const abortControllerRef = useRef(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleEmailChange = (e) => {
    const nextEmail = e.target.value;
    setEmail(nextEmail);
    if (submitError) setSubmitError("");
    if (successMessage) setSuccessMessage("");

    if (hasSubmittedRef.current || fieldError) {
      const { email: nextError } = validateForgotPassword({ email: nextEmail });
      setFieldError(nextError);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading || submitLockRef.current) return;

    hasSubmittedRef.current = true;
    const { email: emailValidationError } = validateForgotPassword({ email });
    if (emailValidationError) {
      setFieldError(emailValidationError);
      setSubmitError("");
      setSuccessMessage("");
      emailInputRef.current?.focus();
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    setFieldError("");
    setSubmitError("");
    setSuccessMessage("");

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      await authService.forgotPassword(email.trim(), { signal: controller.signal });
      if (!isMountedRef.current) return;
      setSuccessMessage(
        "If an account exists with this email, a password reset link has been sent."
      );
    } catch (error) {
      if (!isMountedRef.current) return;
      const classified = classifyForgotPasswordError(error);
      if (classified.category === "cancelled") {
        return;
      }
      if (classified.fieldErrors.email) {
        setFieldError(classified.fieldErrors.email);
        emailInputRef.current?.focus();
      } else {
        setSubmitError(classified.message);
      }
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  return (
    <Page>
      <Card>
        <Title>Forgot Password</Title>

        <Subtitle>Enter your registered email address.</Subtitle>

        {successMessage && (
          <SuccessMessage role="status" aria-live="polite">
            {successMessage}
          </SuccessMessage>
        )}

        {submitError && (
          <ErrorMessage role="alert">{submitError}</ErrorMessage>
        )}

        <Form onSubmit={handleSubmit} noValidate>
          <FieldGroup>
            <FieldLabel htmlFor="forgot-email" $required>
              Email Address
            </FieldLabel>
            <InputGroup>
              <Icon aria-hidden="true">
                <FiMail />
              </Icon>
              <Input
                ref={emailInputRef}
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={handleEmailChange}
                disabled={loading}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? "forgot-email-error" : undefined}
                required
              />
            </InputGroup>
            {fieldError && (
              <FieldErrorText id="forgot-email-error" role="alert">
                <FiAlertCircle size={14} aria-hidden="true" />
                <span>{fieldError}</span>
              </FieldErrorText>
            )}
          </FieldGroup>

          <Button type="submit" disabled={loading} aria-busy={loading}>
            {loading ? "Sending..." : "Send Reset Link"}
          </Button>
        </Form>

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

export default ForgotPassword;
