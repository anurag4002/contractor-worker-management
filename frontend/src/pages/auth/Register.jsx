import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FiUser,
  FiMail,
  FiPhone,
  FiAtSign,
  FiLock,
  FiEye,
  FiEyeOff,
  FiMapPin,
  FiBriefcase,
  FiCheckCircle,
} from "react-icons/fi";

import { useAuth } from "../../context/AuthContext";
import { useSubscriptionPlans } from "../../hooks/useSubscriptionPlans";
import { showSuccess, showError, showInfo } from "../../components/common/toast";
import { hasTechnicalDetails, sanitizeFieldErrors } from "../../utils/errorMapper";
import { usePrefersReducedMotion } from "../../hooks/useInViewObserver";
import FormError from "../../components/ui/FormError";

import RegisterIntro from "./RegisterIntro";

import {
  REGISTER_VALIDATED_FIELDS,
  validateRegister,
  validateRegisterField,
} from "../../validators/auth.validator";

import { BILLING_CYCLE, getBillingCyclePeriod } from "../../constants/subscription";
import {
  DEFAULT_PLAN_CODE,
  formatCurrency,
  getPriceForCycle,
} from "../../utils/subscriptionPricing";

import {
  RegisterPage,
  RegisterWrapper,
  LeftSection,
  RightSection,
  RegisterCard,
  CardHeader,
  CardTitle,
  CardSubtitle,
  RegisterForm,
  InputGroup,
  FieldLabel,
  InputWrapper,
  InputIcon,
  FormInput,
  PasswordField,
  AddressFieldInput,
  AddressFieldsGrid,
  PasswordToggle,
  RegisterButton,
  LoginLinkRow,
  LoginAnchor,
  CardFooter,
  FooterLegalLink,
  PlanBadge,
  PlanName,
  PlanPrice,
  PlanPriceSkeleton,
  PlanPriceUnavailable,
  PlanRetryButton,
  TrialBadge,
  GoogleVerifiedBanner,
  GoogleBannerContent,
  SwitchAccountButton,
  FieldHelperText,
} from "./Register.style";

const Register = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    register,
    googleRegister,
    pendingGoogleRegistration,
    clearGoogleRegistration,
  } = useAuth();

  const isGoogleRegistration = Boolean(
    pendingGoogleRegistration?.credential &&
    pendingGoogleRegistration?.profile?.email
  );

  const billingCycleParam = searchParams.get("billingCycle")?.toUpperCase();
  const billingCycle =
    billingCycleParam === BILLING_CYCLE.YEARLY || billingCycleParam === BILLING_CYCLE.MONTHLY
      ? billingCycleParam
      : BILLING_CYCLE.MONTHLY;

  const requestedPlanCode = searchParams.get("plan")?.trim().toUpperCase() || "";
  const {
    plan: publicPlan,
    loading: planLoading,
    isUnavailable: planUnavailable,
    retry: retryPlans,
  } = useSubscriptionPlans({
    preferredPlanCode: requestedPlanCode || DEFAULT_PLAN_CODE,
    strictPlanCode: Boolean(requestedPlanCode),
  });

  const selectedPlanPrice = getPriceForCycle(publicPlan, billingCycle);
  const selectedPlanName = publicPlan?.name || "Contractor Pro";
  const selectedPlanCurrency = publicPlan?.currency || "INR";

  const shouldReduceMotion = usePrefersReducedMotion();
  const [loading, setLoading] = useState(false);
  const submitLockRef = useRef(false);
  const formRef = useRef(null);
  const hasSubmittedRef = useRef(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formData, setFormData] = useState(() => ({
    fullName: isGoogleRegistration
      ? pendingGoogleRegistration.profile.name || ""
      : "",
    email: isGoogleRegistration
      ? pendingGoogleRegistration.profile.email
      : "",
    mobileNumber: "",
    username: "",
    password: "",
    confirmPassword: "",
    companyName: "",
    address: "",
    city: "",
    district: "",
    state: "",
    pincode: "",
  }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const [focusRequest, setFocusRequest] = useState(null);

  useEffect(() => {
    if (!focusRequest?.field || !formRef.current) return;

    const targetEl = formRef.current.querySelector(`[name="${focusRequest.field}"]`);
    if (!targetEl) return;

    targetEl.focus({ preventScroll: true });
    if (typeof targetEl.scrollIntoView === "function") {
      targetEl.scrollIntoView({
        behavior: shouldReduceMotion ? "auto" : "smooth",
        block: "center",
      });
    }
  }, [focusRequest, shouldReduceMotion]);

  const handleChange = ({ target }) => {
    const { name, value } = target;
    if (isGoogleRegistration && name === "email") {
      return;
    }

    const nextFormData = {
      ...formData,
      [name]: value,
    };

    setFormData(nextFormData);

    setServerFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });

    setFieldErrors((prev) => {
      const shouldValidateField = hasSubmittedRef.current || Boolean(prev[name]);
      const shouldSyncConfirm =
        name === "password" &&
        (Boolean(prev.confirmPassword) ||
          (hasSubmittedRef.current && Boolean(nextFormData.confirmPassword)));

      if (!shouldValidateField && !shouldSyncConfirm) {
        return prev;
      }

      const next = { ...prev };
      if (shouldValidateField) {
        const message = validateRegisterField(name, nextFormData);
        if (message) {
          next[name] = message;
        } else {
          delete next[name];
        }
      }

      if (shouldSyncConfirm) {
        const confirmMessage = validateRegisterField("confirmPassword", nextFormData);
        if (confirmMessage) {
          next.confirmPassword = confirmMessage;
        } else {
          delete next.confirmPassword;
        }
      }

      return next;
    });
  };

  const handleUseAnotherAccount = () => {
    clearGoogleRegistration();
    setFormData((prev) => ({
      ...prev,
      fullName: "",
      email: "",
    }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.fullName;
      delete next.email;
      return next;
    });
    setServerFieldErrors((prev) => {
      const next = { ...prev };
      delete next.fullName;
      delete next.email;
      return next;
    });
    showInfo("Google account cleared. You can register with another account.");
  };

  const validateForm = () => {
    hasSubmittedRef.current = true;
    const errors = validateRegister(formData);

    setFieldErrors(errors);
    setServerFieldErrors({});

    const firstInvalidField = REGISTER_VALIDATED_FIELDS.find((name) =>
      Boolean(errors[name])
    );

    if (firstInvalidField) {
      setFocusRequest((prev) => ({
        field: firstInvalidField,
        nonce: (prev?.nonce || 0) + 1,
      }));
      return false;
    }

    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (loading || submitLockRef.current) return;

    if (!validateForm()) {
      showError("Please correct the errors in the form.");
      return;
    }

    const basePayload = {
      fullName: formData.fullName.trim(),
      mobileNumber: formData.mobileNumber.trim(),
      ...(formData.username.trim() ? { username: formData.username.trim() } : {}),
      password: formData.password,
      companyName: formData.companyName.trim(),
      ...(formData.address.trim() ? { address: formData.address.trim() } : {}),
      ...(formData.city.trim() ? { city: formData.city.trim() } : {}),
      ...(formData.district.trim() ? { district: formData.district.trim() } : {}),
      ...(formData.state.trim() ? { state: formData.state.trim() } : {}),
      ...(formData.pincode.trim() ? { pincode: formData.pincode.trim() } : {}),
      billingCycle,
    };

    try {
      submitLockRef.current = true;
      setLoading(true);

      if (isGoogleRegistration) {
        await googleRegister(basePayload);
      } else {
        await register({
          ...basePayload,
          email: formData.email.trim(),
        });
      }

      showSuccess("Account created successfully. Welcome to your 7-day free trial!");

      navigate(`/onboarding/payment?billingCycle=${billingCycle}`, { replace: true });
    } catch (error) {
      const status = error?.response?.status;
      const serverMessage =
        typeof error?.response?.data?.message === "string"
          ? error.response.data.message.trim()
          : "";
      const serverFieldErrors = error?.response?.data?.errors;

      if (
        isGoogleRegistration &&
        (status === 401 || error?.code === "GOOGLE_CREDENTIAL_MISSING")
      ) {
        clearGoogleRegistration();
        setFormData((prev) => ({ ...prev, email: "" }));
        showError(
          "Your Google verification expired. Please sign in with Google again."
        );
        return;
      }

      if (
        isGoogleRegistration &&
        !error?.response
      ) {
        showError(
          "Unable to connect to the server. Please check your connection and try again."
        );
        return;
      }

      if (status === 409) {
        const lower = serverMessage.toLowerCase();
        let conflictMessage =
          "An account with these details is already registered.";

        if (lower.includes("google")) {
          conflictMessage =
            "This Google account is already linked to another account.";
        } else if (lower.includes("mobile")) {
          conflictMessage = "This mobile number is already registered.";
          setServerFieldErrors((prev) => ({ ...prev, mobileNumber: conflictMessage }));
        } else if (lower.includes("username")) {
          conflictMessage = "This username is already taken.";
          setServerFieldErrors((prev) => ({ ...prev, username: conflictMessage }));
        } else if (lower.includes("email")) {
          conflictMessage = "An account with this email is already registered.";
          setServerFieldErrors((prev) => ({ ...prev, email: conflictMessage }));
        } else if (serverMessage && !hasTechnicalDetails(serverMessage)) {
          conflictMessage = serverMessage;
        }

        showError(conflictMessage);
        return;
      }

      if (status === 429) {
        showError("Too many registration attempts. Please try again later.");
        return;
      }

      if (status >= 500) {
        showError("Registration could not be completed. Please try again.");
        return;
      }

      if (
        serverFieldErrors &&
        typeof serverFieldErrors === "object" &&
        !Array.isArray(serverFieldErrors) &&
        Object.keys(serverFieldErrors).length > 0
      ) {
        const safeServerErrors = sanitizeFieldErrors(serverFieldErrors);
        setServerFieldErrors((prev) => ({ ...prev, ...safeServerErrors }));
        const messages = Object.values(safeServerErrors).filter(Boolean);
        if (messages.length === 1) {
          showError(messages[0]);
        } else if (messages.length > 1) {
          showError(`${messages[0]} and ${messages.length - 1} other field(s) need attention.`);
        }
      } else if (serverMessage && !hasTechnicalDetails(serverMessage)) {
        showError(serverMessage);
      } else {
        showError(error);
      }
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  const currentYear = new Date().getFullYear();

  const togglePassword = (setter) => () => setter((prev) => !prev);

  const getFieldErrorProps = (name, extraDescribedBy = null) => {
    const clientMsg = fieldErrors[name];
    const serverMsg = serverFieldErrors[name];
    const message = clientMsg || serverMsg || "";
    const errorId = `register-${name}-error`;
    const describedBy =
      [extraDescribedBy, message ? errorId : null].filter(Boolean).join(" ") ||
      undefined;

    return {
      message,
      trusted: Boolean(clientMsg),
      errorId,
      inputAriaProps: {
        "aria-invalid": Boolean(message),
        "aria-describedby": describedBy,
      },
    };
  };

  const companyNameError = getFieldErrorProps("companyName");
  const fullNameError = getFieldErrorProps("fullName");
  const emailError = getFieldErrorProps(
    "email",
    isGoogleRegistration ? "register-email-helper" : null
  );
  const mobileNumberError = getFieldErrorProps("mobileNumber");
  const usernameError = getFieldErrorProps("username");
  const passwordError = getFieldErrorProps("password");
  const confirmPasswordError = getFieldErrorProps("confirmPassword");
  const pincodeError = getFieldErrorProps("pincode");

  return (
    <RegisterPage as="main">
      <RegisterWrapper>
        <LeftSection>
          <RegisterIntro onIntroComplete={() => {}} />
        </LeftSection>

        <RightSection>
          <RegisterCard>
            <CardHeader>
              <CardTitle>Create Your Contractor Account</CardTitle>
              <CardSubtitle>
                Start your 7-day free trial of {selectedPlanName}.
              </CardSubtitle>
            </CardHeader>

            <PlanBadge data-testid="register-plan-badge">
              <PlanName>{selectedPlanName}</PlanName>
              {planLoading ? (
                <PlanPriceSkeleton
                  role="status"
                  aria-label="Loading subscription pricing"
                />
              ) : planUnavailable || selectedPlanPrice === null ? (
                <PlanPriceUnavailable>
                  <span>Pricing unavailable</span>
                  <PlanRetryButton type="button" onClick={retryPlans}>
                    Retry
                  </PlanRetryButton>
                </PlanPriceUnavailable>
              ) : (
                <PlanPrice>
                  {formatCurrency(selectedPlanPrice, selectedPlanCurrency)}/
                  {getBillingCyclePeriod(billingCycle)}
                </PlanPrice>
              )}
              <TrialBadge>7-Day Free Trial</TrialBadge>
            </PlanBadge>

            {isGoogleRegistration && (
              <GoogleVerifiedBanner role="status" aria-live="polite">
                <GoogleBannerContent>
                  <FiCheckCircle size={18} aria-hidden="true" />
                  <span>
                    Your Google account is verified. Complete your profile to continue.
                  </span>
                </GoogleBannerContent>
                <SwitchAccountButton
                  type="button"
                  onClick={handleUseAnotherAccount}
                >
                  Use another account
                </SwitchAccountButton>
              </GoogleVerifiedBanner>
            )}

            <RegisterForm ref={formRef} onSubmit={handleSubmit} noValidate>
              <InputGroup>
                <FieldLabel htmlFor="register-companyName" $required>
                  Company / Contractor Name
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiBriefcase size={18} />
                  </InputIcon>
                  <FormInput
                    id="register-companyName"
                    type="text"
                    name="companyName"
                    placeholder="Enter company name"
                    value={formData.companyName}
                    onChange={handleChange}
                    {...companyNameError.inputAriaProps}
                    required
                    disabled={loading}
                  />
                </InputWrapper>
                {companyNameError.message && (
                  <FormError
                    id={companyNameError.errorId}
                    error={companyNameError.message}
                    trusted={companyNameError.trusted}
                  />
                )}
              </InputGroup>

              <InputGroup>
                <FieldLabel htmlFor="register-fullName" $required>
                  Owner / Admin Name
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiUser size={18} />
                  </InputIcon>
                  <FormInput
                    id="register-fullName"
                    type="text"
                    name="fullName"
                    placeholder="Enter owner/admin name"
                    autoComplete="name"
                    value={formData.fullName}
                    onChange={handleChange}
                    {...fullNameError.inputAriaProps}
                    required
                    disabled={loading}
                  />
                </InputWrapper>
                {fullNameError.message && (
                  <FormError
                    id={fullNameError.errorId}
                    error={fullNameError.message}
                    trusted={fullNameError.trusted}
                  />
                )}
              </InputGroup>

              <InputGroup>
                <FieldLabel htmlFor="register-email" $required>
                  Email Address
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiMail size={18} />
                  </InputIcon>
                  <FormInput
                    id="register-email"
                    type="email"
                    name="email"
                    placeholder="Enter email address"
                    autoComplete="email"
                    value={formData.email}
                    onChange={handleChange}
                    {...emailError.inputAriaProps}
                    required
                    readOnly={isGoogleRegistration}
                    aria-readonly={isGoogleRegistration}
                    disabled={loading}
                  />
                </InputWrapper>
                {emailError.message && (
                  <FormError
                    id={emailError.errorId}
                    error={emailError.message}
                    trusted={emailError.trusted}
                  />
                )}
                {isGoogleRegistration && (
                  <FieldHelperText id="register-email-helper">
                    Verified via Google and cannot be changed.
                  </FieldHelperText>
                )}
              </InputGroup>

              <InputGroup>
                <FieldLabel htmlFor="register-mobileNumber" $required>
                  Mobile Number
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiPhone size={18} />
                  </InputIcon>
                  <FormInput
                    id="register-mobileNumber"
                    type="tel"
                    name="mobileNumber"
                    placeholder="Enter mobile number"
                    autoComplete="tel"
                    value={formData.mobileNumber}
                    onChange={handleChange}
                    {...mobileNumberError.inputAriaProps}
                    required
                    disabled={loading}
                  />
                </InputWrapper>
                {mobileNumberError.message && (
                  <FormError
                    id={mobileNumberError.errorId}
                    error={mobileNumberError.message}
                    trusted={mobileNumberError.trusted}
                  />
                )}
              </InputGroup>

              <InputGroup>
                <FieldLabel htmlFor="register-username">
                  Username
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiAtSign size={18} />
                  </InputIcon>
                  <FormInput
                    id="register-username"
                    type="text"
                    name="username"
                    placeholder="Choose a username (optional)"
                    autoComplete="username"
                    value={formData.username}
                    onChange={handleChange}
                    {...usernameError.inputAriaProps}
                    disabled={loading}
                  />
                </InputWrapper>
                {usernameError.message && (
                  <FormError
                    id={usernameError.errorId}
                    error={usernameError.message}
                    trusted={usernameError.trusted}
                  />
                )}
              </InputGroup>

              <InputGroup>
                <FieldLabel htmlFor="register-password" $required>
                  Password
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiLock size={18} />
                  </InputIcon>
                  <PasswordField
                    id="register-password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    placeholder="Create a password"
                    autoComplete="new-password"
                    value={formData.password}
                    onChange={handleChange}
                    {...passwordError.inputAriaProps}
                    required
                    disabled={loading}
                  />
                  <PasswordToggle
                    type="button"
                    onClick={togglePassword(setShowPassword)}
                    disabled={loading}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <FiEyeOff /> : <FiEye />}
                  </PasswordToggle>
                </InputWrapper>
                {passwordError.message && (
                  <FormError
                    id={passwordError.errorId}
                    error={passwordError.message}
                    trusted={passwordError.trusted}
                  />
                )}
              </InputGroup>

              <InputGroup>
                <FieldLabel htmlFor="register-confirmPassword" $required>
                  Confirm Password
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiLock size={18} />
                  </InputIcon>
                  <PasswordField
                    id="register-confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    name="confirmPassword"
                    placeholder="Confirm your password"
                    autoComplete="new-password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    {...confirmPasswordError.inputAriaProps}
                    required
                    disabled={loading}
                  />
                  <PasswordToggle
                    type="button"
                    onClick={togglePassword(setShowConfirmPassword)}
                    disabled={loading}
                    aria-label={
                      showConfirmPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showConfirmPassword}
                  >
                    {showConfirmPassword ? <FiEyeOff /> : <FiEye />}
                  </PasswordToggle>
                </InputWrapper>
                {confirmPasswordError.message && (
                  <FormError
                    id={confirmPasswordError.errorId}
                    error={confirmPasswordError.message}
                    trusted={confirmPasswordError.trusted}
                  />
                )}
              </InputGroup>

              <InputGroup>
                <FieldLabel htmlFor="register-address">
                  Address
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiMapPin size={18} />
                  </InputIcon>
                  <FormInput
                    id="register-address"
                    type="text"
                    name="address"
                    placeholder="Office address (optional)"
                    value={formData.address}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </InputWrapper>
              </InputGroup>

              <AddressFieldsGrid>
                <InputGroup>
                  <FieldLabel htmlFor="register-city">City</FieldLabel>
                  <AddressFieldInput
                    id="register-city"
                    type="text"
                    name="city"
                    placeholder="City"
                    value={formData.city}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </InputGroup>

                <InputGroup>
                  <FieldLabel htmlFor="register-state">State</FieldLabel>
                  <AddressFieldInput
                    id="register-state"
                    type="text"
                    name="state"
                    placeholder="State"
                    value={formData.state}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </InputGroup>

                <InputGroup>
                  <FieldLabel htmlFor="register-pincode">Pincode</FieldLabel>
                  <AddressFieldInput
                    id="register-pincode"
                    type="text"
                    name="pincode"
                    placeholder="Pincode"
                    value={formData.pincode}
                    onChange={handleChange}
                    {...pincodeError.inputAriaProps}
                    disabled={loading}
                  />
                  {pincodeError.message && (
                    <FormError
                      id={pincodeError.errorId}
                      error={pincodeError.message}
                      trusted={pincodeError.trusted}
                    />
                  )}
                </InputGroup>
              </AddressFieldsGrid>

              <RegisterButton
                type="submit"
                disabled={loading}
              >
                {isGoogleRegistration
                  ? loading
                    ? "Creating your account..."
                    : "Complete Registration"
                  : loading
                    ? "Starting Free Trial..."
                    : "Start Free Trial"}
              </RegisterButton>
            </RegisterForm>

            <LoginLinkRow>
              Already have an account?{" "}
              <LoginAnchor to="/login">Login</LoginAnchor>
            </LoginLinkRow>

            <CardFooter>
              <span>© {currentYear} Contractor Worker Management</span>
              <span aria-hidden="true">·</span>
              <FooterLegalLink to="/privacy-policy">Privacy Policy</FooterLegalLink>
            </CardFooter>
          </RegisterCard>
        </RightSection>
      </RegisterWrapper>
    </RegisterPage>
  );
};

export default Register;
