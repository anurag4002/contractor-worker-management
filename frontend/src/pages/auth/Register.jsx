import { useRef, useState } from "react";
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
import { showSuccess, showError, showInfo } from "../../components/common/toast";
import { hasTechnicalDetails } from "../../utils/errorMapper";
import FormError from "../../components/ui/FormError";

import RegisterIntro from "./RegisterIntro";

import {
  validateEmail,
} from "../../validators/auth.validator";

import { PLAN } from "../../constants/subscription";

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

  const billingCycleParam = searchParams.get("billingCycle");
  const billingCycle = billingCycleParam === "YEARLY" || billingCycleParam === "MONTHLY"
    ? billingCycleParam
    : "MONTHLY";

  const [loading, setLoading] = useState(false);
  const submitLockRef = useRef(false);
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

  const handleChange = ({ target }) => {
    if (isGoogleRegistration && target.name === "email") {
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [target.name]: target.value,
    }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[target.name];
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
    showInfo("Google account cleared. You can register with another account.");
  };

  const validateForm = () => {
    const errors = {};

    if (!formData.fullName.trim() || formData.fullName.trim().length < 2) {
      errors.fullName = "Full name is required (min 2 characters).";
    }

    const emailError = validateEmail(formData.email);
    if (emailError) errors.email = emailError;

    if (!/^[6-9]\d{9}$/.test(formData.mobileNumber)) {
      errors.mobileNumber = "Please enter a valid 10-digit Indian mobile number.";
    }

    if (formData.username && !/^[a-zA-Z0-9._]{3,30}$/.test(formData.username)) {
      errors.username = "Username can only contain letters, numbers, dots and underscores (3-30 characters).";
    }

    if (!formData.password || formData.password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    }

    if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = "Passwords do not match.";
    }

    if (formData.companyName.trim().length < 2) {
      errors.companyName = "Company name must contain at least 2 characters.";
    }

    if (formData.pincode && !/^\d{6}$/.test(formData.pincode)) {
      errors.pincode = "Pincode must be a 6-digit number.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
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
          setFieldErrors((prev) => ({ ...prev, mobileNumber: conflictMessage }));
        } else if (lower.includes("username")) {
          conflictMessage = "This username is already taken.";
          setFieldErrors((prev) => ({ ...prev, username: conflictMessage }));
        } else if (lower.includes("email")) {
          conflictMessage = "An account with this email is already registered.";
          setFieldErrors((prev) => ({ ...prev, email: conflictMessage }));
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
        Object.keys(serverFieldErrors).length > 0
      ) {
        setFieldErrors((prev) => ({ ...prev, ...serverFieldErrors }));
        const messages = Object.values(serverFieldErrors).filter(Boolean);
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
                Start your 7-day free trial of Contractor Pro.
              </CardSubtitle>
            </CardHeader>

            <PlanBadge>
              <PlanName>{PLAN.name}</PlanName>
              <PlanPrice>
                {billingCycle === "MONTHLY"
                  ? `₹${PLAN.monthlyPrice.toLocaleString("en-IN")}/month`
                  : `₹${PLAN.yearlyPrice.toLocaleString("en-IN")}/year`}
              </PlanPrice>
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

            <RegisterForm onSubmit={handleSubmit}>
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
                    aria-invalid={Boolean(fieldErrors.companyName)}
                    aria-describedby={
                      fieldErrors.companyName
                        ? "register-companyName-error"
                        : undefined
                    }
                    required
                    disabled={loading}
                  />
                </InputWrapper>
                {fieldErrors.companyName && (
                  <FormError
                    id="register-companyName-error"
                    error={fieldErrors.companyName}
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
                    aria-invalid={Boolean(fieldErrors.fullName)}
                    aria-describedby={
                      fieldErrors.fullName
                        ? "register-fullName-error"
                        : undefined
                    }
                    required
                    disabled={loading}
                  />
                </InputWrapper>
                {fieldErrors.fullName && (
                  <FormError
                    id="register-fullName-error"
                    error={fieldErrors.fullName}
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
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={
                      [
                        isGoogleRegistration ? "register-email-helper" : null,
                        fieldErrors.email ? "register-email-error" : null,
                      ]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                    required
                    readOnly={isGoogleRegistration}
                    aria-readonly={isGoogleRegistration}
                    disabled={loading}
                  />
                </InputWrapper>
                {fieldErrors.email && (
                  <FormError
                    id="register-email-error"
                    error={fieldErrors.email}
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
                    aria-invalid={Boolean(fieldErrors.mobileNumber)}
                    aria-describedby={
                      fieldErrors.mobileNumber
                        ? "register-mobileNumber-error"
                        : undefined
                    }
                    required
                    disabled={loading}
                  />
                </InputWrapper>
                {fieldErrors.mobileNumber && (
                  <FormError
                    id="register-mobileNumber-error"
                    error={fieldErrors.mobileNumber}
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
                    aria-invalid={Boolean(fieldErrors.username)}
                    aria-describedby={
                      fieldErrors.username
                        ? "register-username-error"
                        : undefined
                    }
                    disabled={loading}
                  />
                </InputWrapper>
                {fieldErrors.username && (
                  <FormError
                    id="register-username-error"
                    error={fieldErrors.username}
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
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password
                        ? "register-password-error"
                        : undefined
                    }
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
                {fieldErrors.password && (
                  <FormError
                    id="register-password-error"
                    error={fieldErrors.password}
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
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                    aria-describedby={
                      fieldErrors.confirmPassword
                        ? "register-confirmPassword-error"
                        : undefined
                    }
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
                {fieldErrors.confirmPassword && (
                  <FormError
                    id="register-confirmPassword-error"
                    error={fieldErrors.confirmPassword}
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
                    aria-invalid={Boolean(fieldErrors.pincode)}
                    aria-describedby={
                      fieldErrors.pincode
                        ? "register-pincode-error"
                        : undefined
                    }
                    disabled={loading}
                  />
                  {fieldErrors.pincode && (
                    <FormError
                      id="register-pincode-error"
                      error={fieldErrors.pincode}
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
