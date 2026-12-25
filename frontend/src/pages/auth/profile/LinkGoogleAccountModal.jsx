import { useEffect, useId, useRef, useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import {
  FiAlertCircle,
  FiCheckCircle,
  FiEye,
  FiEyeOff,
  FiLoader,
  FiX,
} from "react-icons/fi";
import styled from "styled-components";

import { useTheme } from "../../../context/ThemeContext";
import { hasTechnicalDetails, sanitizeFieldErrors } from "../../../utils/errorMapper";
import {
  ModalOverlay,
  ModalContainer,
  ModalHeader,
  ModalTitle,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  ModalForm,
  FormLabel,
  FormInput,
  FormError,
  PrimaryButton,
  SecondaryButton,
} from "../../../components/ui/form";
import {
  ModalNotice,
  ModalAlert,
  ModalStepGroup,
  GoogleSignInBox,
  GoogleVerifiedBox,
  GoogleVerifiedText,
  TextActionButton,
  SpinnerIcon,
} from "./Profile.style";

const PasswordWrapper = styled.div`
  position: relative;
`;

const PasswordToggle = styled.button`
  position: absolute;
  right: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 1.1rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.2rem;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), iframe, [tabindex]:not([tabindex="-1"])';

const getSafeMessage = (message, fallback) => {
  const normalized = typeof message === "string" ? message.trim() : "";
  if (normalized && !hasTechnicalDetails(normalized)) {
    return normalized;
  }
  return fallback;
};

const mapGoogleLinkError = (error) => {
  if (!error || typeof error !== "object" || !error.response) {
    return {
      banner:
        "Unable to connect to the server. Please check your internet connection and try again.",
      fieldErrors: {},
      clearCredential: false,
      shouldRefreshProfile: false,
    };
  }

  const status = error.response.status;
  const data = error.response.data;
  const serverMessage =
    typeof data === "string"
      ? data.trim()
      : typeof data?.message === "string"
        ? data.message.trim()
        : "";
  const lowerMessage = serverMessage.toLowerCase();
  const sanitizedFields = sanitizeFieldErrors(
    data?.errors && typeof data.errors === "object" && !Array.isArray(data.errors)
      ? data.errors
      : {}
  );

  if (status === 400) {
    const firstFieldError =
      sanitizedFields.credential || sanitizedFields.currentPassword || "";
    const banner =
      lowerMessage === "validation failed" || lowerMessage === "validation failed."
        ? firstFieldError || "Please check the highlighted fields and try again."
        : getSafeMessage(
            serverMessage,
            firstFieldError || "Please check the highlighted fields and try again."
          );

    return {
      banner,
      fieldErrors: {
        credential: sanitizedFields.credential || "",
        currentPassword: sanitizedFields.currentPassword || "",
      },
      clearCredential: Boolean(sanitizedFields.credential),
      shouldRefreshProfile: false,
    };
  }

  if (status === 401) {
    if (error._sessionExpiredHandled) {
      return {
        banner: "Your session has expired. Please log in again to continue.",
        fieldErrors: {},
        clearCredential: false,
        shouldRefreshProfile: false,
      };
    }

    if (lowerMessage.includes("password")) {
      const msg = getSafeMessage(serverMessage, "Current password is incorrect.");
      return {
        banner: msg,
        fieldErrors: { currentPassword: msg },
        clearCredential: false,
        shouldRefreshProfile: false,
      };
    }

    if (lowerMessage.includes("google") || lowerMessage.includes("credential")) {
      const msg = getSafeMessage(
        serverMessage,
        "Your Google verification is invalid or has expired. Please sign in with Google again."
      );
      return {
        banner: msg,
        fieldErrors: { credential: msg },
        clearCredential: true,
        shouldRefreshProfile: false,
      };
    }

    if (
      lowerMessage.includes("token") ||
      lowerMessage.includes("authentication") ||
      lowerMessage.includes("session") ||
      lowerMessage.includes("user not found") ||
      lowerMessage.includes("unauthorized")
    ) {
      return {
        banner: "Your session is invalid or has expired. Please sign in again.",
        fieldErrors: {},
        clearCredential: false,
        shouldRefreshProfile: false,
      };
    }

    return {
      banner: getSafeMessage(
        serverMessage,
        "Authentication failed. Please check your current password or sign in with Google again."
      ),
      fieldErrors: {},
      clearCredential: false,
      shouldRefreshProfile: false,
    };
  }

  if (status === 403) {
    const isEmailMismatch =
      lowerMessage.includes("email") || lowerMessage.includes("mismatch");

    const msg = getSafeMessage(
      serverMessage,
      isEmailMismatch
        ? "The Google account email must match your current account email."
        : "Your account is restricted from linking a Google account right now."
    );

    return {
      banner: msg,
      fieldErrors: isEmailMismatch ? { credential: msg } : {},
      clearCredential: isEmailMismatch,
      shouldRefreshProfile: false,
    };
  }

  if (status === 409) {
    const msg = getSafeMessage(
      serverMessage,
      "This Google account could not be linked due to an account conflict."
    );
    const isAlreadyLinkedToSelf =
      lowerMessage.includes("already linked to your account");

    return {
      banner: msg,
      fieldErrors: {},
      clearCredential: true,
      shouldRefreshProfile: isAlreadyLinkedToSelf,
    };
  }

  if (status === 429) {
    return {
      banner: getSafeMessage(
        serverMessage,
        "Too many attempts. Please wait a moment and try again."
      ),
      fieldErrors: {},
      clearCredential: false,
      shouldRefreshProfile: false,
    };
  }

  if (status >= 500) {
    return {
      banner: "An unexpected server error occurred. Please try again later.",
      fieldErrors: {},
      clearCredential: false,
      shouldRefreshProfile: false,
    };
  }

  return {
    banner: getSafeMessage(
      serverMessage,
      "Unable to link Google account. Please try again."
    ),
    fieldErrors: {},
    clearCredential: false,
    shouldRefreshProfile: false,
  };
};

const LinkGoogleAccountModal = ({
  open,
  accountEmail,
  onClose,
  onLinkAccount,
  onLinked,
  onRefreshProfile,
  returnFocusRef,
}) => {
  const { theme } = useTheme();
  const titleId = useId();
  const descId = useId();
  const passwordInputId = useId();

  const modalRef = useRef(null);
  const previousFocusRef = useRef(null);
  const submitLockRef = useRef(false);

  const [credential, setCredential] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [fieldErrors, setFieldErrors] = useState({
    credential: "",
    currentPassword: "",
  });

  const resetSensitiveState = () => {
    setCredential("");
    setCurrentPassword("");
    setShowPassword(false);
    setSubmitting(false);
    setErrorBanner("");
    setFieldErrors({ credential: "", currentPassword: "" });
    submitLockRef.current = false;
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const previousFocus = document.activeElement;
    previousFocusRef.current = previousFocus;
    const returnButton = returnFocusRef?.current;

    const frameId = requestAnimationFrame(() => {
      modalRef.current?.focus();
    });

    return () => {
      cancelAnimationFrame(frameId);
      const targetToFocus = returnButton || previousFocus;
      if (
        targetToFocus &&
        typeof targetToFocus.focus === "function" &&
        targetToFocus.isConnected
      ) {
        targetToFocus.focus();
      }
      previousFocusRef.current = null;
    };
  }, [open, returnFocusRef]);

  if (!open) {
    return null;
  }

  const handleClose = () => {
    if (submitting || submitLockRef.current) {
      return;
    }
    resetSensitiveState();
    onClose();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      handleClose();
      return;
    }

    if (e.key !== "Tab" || !modalRef.current) {
      return;
    }

    const focusable = Array.from(
      modalRef.current.querySelectorAll(FOCUSABLE_SELECTOR)
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);

    if (focusable.length === 0) {
      e.preventDefault();
      modalRef.current.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (e.shiftKey) {
      if (document.activeElement === first || document.activeElement === modalRef.current) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const handleGoogleSuccess = (credentialResponse) => {
    const token =
      typeof credentialResponse?.credential === "string"
        ? credentialResponse.credential.trim()
        : "";

    if (!token) {
      setErrorBanner("Google sign-in did not return a valid credential. Please try again.");
      setFieldErrors((prev) => ({
        ...prev,
        credential: "Google verification failed. Please try again.",
      }));
      return;
    }

    setCredential(token);
    setErrorBanner("");
    setFieldErrors((prev) => ({ ...prev, credential: "" }));
  };

  const handleGoogleError = () => {
    setCredential("");
    setErrorBanner("Google sign-in failed. Please try again.");
    setFieldErrors((prev) => ({
      ...prev,
      credential: "Google sign-in could not be completed.",
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (submitting || submitLockRef.current) {
      return;
    }

    const nextFieldErrors = { credential: "", currentPassword: "" };
    if (!credential) {
      nextFieldErrors.credential = "Please complete Google Sign-In before confirming.";
    }
    if (!currentPassword) {
      nextFieldErrors.currentPassword = "Current password is required.";
    }

    if (nextFieldErrors.credential || nextFieldErrors.currentPassword) {
      setFieldErrors(nextFieldErrors);
      setErrorBanner(
        nextFieldErrors.credential || nextFieldErrors.currentPassword
      );
      return;
    }

    try {
      submitLockRef.current = true;
      setSubmitting(true);
      setErrorBanner("");
      setFieldErrors({ credential: "", currentPassword: "" });

      const result = await onLinkAccount(credential, currentPassword);
      resetSensitiveState();
      onLinked(result);
    } catch (error) {
      const mapped = mapGoogleLinkError(error);
      if (mapped.clearCredential) {
        setCredential("");
      }
      setErrorBanner(mapped.banner);
      setFieldErrors(mapped.fieldErrors);

      if (mapped.shouldRefreshProfile && onRefreshProfile) {
        onRefreshProfile();
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const canConfirm = Boolean(credential && currentPassword) && !submitting;

  return (
    <ModalOverlay
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <ModalContainer
        ref={modalRef}
        tabIndex={-1}
        style={{ maxWidth: "34rem" }}
        onKeyDown={handleKeyDown}
      >
        <ModalHeader>
          <ModalTitle id={titleId}>Link Google Account</ModalTitle>
          <ModalCloseButton
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close modal"
          >
            <FiX />
          </ModalCloseButton>
        </ModalHeader>

        <ModalForm onSubmit={handleSubmit} noValidate>
          <ModalBody>
            <ModalNotice id={descId}>
              Your Google account email must match your registered account email
              {accountEmail ? (
                <>
                  {" "}
                  (<strong>{accountEmail}</strong>)
                </>
              ) : null}
              . Sign in with Google and confirm with your current password to
              complete linking.
            </ModalNotice>

            {errorBanner && (
              <ModalAlert role="alert" aria-live="assertive">
                <FiAlertCircle size={18} style={{ flexShrink: 0, marginTop: "0.1rem" }} />
                <span>{errorBanner}</span>
              </ModalAlert>
            )}

            <ModalStepGroup>
              <FormLabel $required>1. Verify with Google</FormLabel>
              {!credential ? (
                <GoogleSignInBox $disabled={submitting} data-testid="google-signin-container">
                  <GoogleLogin
                    onSuccess={handleGoogleSuccess}
                    onError={handleGoogleError}
                    theme={theme === "dark" ? "filled_black" : "outline"}
                    size="large"
                    shape="rectangular"
                    text="continue_with"
                    login_hint={accountEmail || undefined}
                  />
                </GoogleSignInBox>
              ) : (
                <GoogleVerifiedBox>
                  <GoogleVerifiedText>
                    <FiCheckCircle size={17} />
                    <span>Google verification received</span>
                  </GoogleVerifiedText>
                  <TextActionButton
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setCredential("");
                      setFieldErrors((prev) => ({ ...prev, credential: "" }));
                    }}
                  >
                    Use another account
                  </TextActionButton>
                </GoogleVerifiedBox>
              )}
              {fieldErrors.credential && (
                <FormError>{fieldErrors.credential}</FormError>
              )}
            </ModalStepGroup>

            <ModalStepGroup>
              <FormLabel htmlFor={passwordInputId} $required>
                2. Current Password
              </FormLabel>
              <PasswordWrapper>
                <FormInput
                  id={passwordInputId}
                  type={showPassword ? "text" : "password"}
                  name="currentPassword"
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    setErrorBanner("");
                    setFieldErrors((prev) => ({ ...prev, currentPassword: "" }));
                  }}
                  placeholder="Enter your current password"
                  autoComplete="current-password"
                  disabled={submitting}
                  style={{ paddingRight: "2.75rem" }}
                />
                <PasswordToggle
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={submitting}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <FiEyeOff /> : <FiEye />}
                </PasswordToggle>
              </PasswordWrapper>
              {fieldErrors.currentPassword && (
                <FormError>{fieldErrors.currentPassword}</FormError>
              )}
            </ModalStepGroup>
          </ModalBody>

          <ModalFooter>
            <SecondaryButton
              type="button"
              onClick={handleClose}
              disabled={submitting}
            >
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={!canConfirm}>
              {submitting ? (
                <>
                  <SpinnerIcon>
                    <FiLoader size={16} />
                  </SpinnerIcon>
                  Linking...
                </>
              ) : (
                "Confirm Linking"
              )}
            </PrimaryButton>
          </ModalFooter>
        </ModalForm>
      </ModalContainer>
    </ModalOverlay>
  );
};

export default LinkGoogleAccountModal;
