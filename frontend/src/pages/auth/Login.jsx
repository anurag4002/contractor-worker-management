import { useEffect, useRef, useState } from "react";
import {
  FiEye,
  FiEyeOff,
  FiLock,
  FiMail,
} from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { useGoogleOAuth } from "@react-oauth/google";

import { useAuth } from "../../context/AuthContext";
import useForm from "../../hooks/useForm";
import useFormErrors from "../../hooks/useFormErrors";
import { validateLogin } from "../../validators/auth.validator";
import {
  showSuccess,
  showError,
  showWarning,
} from "../../components/common/toast";
import { getFriendlyMessage, hasTechnicalDetails } from "../../utils/errorMapper";
import FormError from "../../components/ui/FormError";

import LoginIntro from "./LoginIntro";

import {
  LoginPage,
  LoginWrapper,
  LeftSection,
  RightSection,
  LoginCard,
  CardHeader,
  CardTitle,
  CardSubtitle,
  LoginForm,
  InputGroup,
  FieldLabel,
  InputWrapper,
  InputIcon,
  LoginInput,
  PasswordInput,
  PasswordToggle,
  OptionsRow,
  RememberLabel,
  ForgotLink,
  SignInButton,
  OrDivider,
  GoogleLoginWrapper,
  GoogleLoadingText,
  RegisterLink,
  RegisterAnchor,
  CardFooter,
  FooterLegalLink,
} from "./Login.style";

const getGoogleLoginFeedback = (error) => {
  const status = error?.response?.status;
  const responseData = error?.response?.data;
  const code = responseData?.code || responseData?.data?.code;
  const serverMessage =
    typeof responseData?.message === "string"
      ? responseData.message.trim()
      : "";

  if (status === 409 && code === "ACCOUNT_LINK_REQUIRED") {
    return {
      type: "warning",
      message:
        "An account with this email already exists. Please sign in with your password to link Google.",
    };
  }

  if (status === 400) {
    return {
      type: "error",
      message:
        serverMessage && !hasTechnicalDetails(serverMessage)
          ? serverMessage
          : "Invalid Google sign-in request. Please try again.",
    };
  }

  if (status === 401) {
    return {
      type: "error",
      message: "Google authentication failed. Please try again.",
    };
  }

  if (status === 403) {
    return {
      type: "error",
      message:
        serverMessage && !hasTechnicalDetails(serverMessage)
          ? serverMessage
          : "Your account cannot access this workspace right now. Please contact the administrator.",
    };
  }

  if (status === 429) {
    return {
      type: "error",
      message: "Too many login attempts. Please try again later.",
    };
  }

  return {
    type: "error",
    message: getFriendlyMessage(error),
  };
};

const Login = () => {
  const navigate = useNavigate();

  const {
    login,
    googleLogin,
    startGoogleRegistration,
    isAuthenticated,
    loading: authLoading,
    user,
  } = useAuth();
  const { clientId, locale, scriptLoadedSuccessfully } = useGoogleOAuth();

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [googleButtonWidth, setGoogleButtonWidth] = useState(0);
  const googleSubmitLockRef = useRef(false);
  const googleWrapperRef = useRef(null);
  const googleButtonRef = useRef(null);
  const initializedGoogleClientRef = useRef(null);
  const isBusy = isSubmitting || isGoogleSubmitting;

  useEffect(() => {
    if (authLoading || !isAuthenticated || !user) {
      return;
    }

    const role = user?.role?.code || user?.role;
    if (role === "SUPER_ADMIN") {
      navigate("/super-admin/dashboard", { replace: true });
    } else {
      navigate("/dashboard", { replace: true });
    }
  }, [authLoading, isAuthenticated, user, navigate]);

  const {
    values,
    errors,
    handleChange,
    validateForm,
  } = useForm(
    {
      email: "",
      password: "",
      remember: false,
    },
    validateLogin
  );

  const { errors: apiErrors, clearFieldError, handleError } = useFormErrors();

  const handleInputChange = (e) => {
    handleChange(e);
    clearFieldError(e.target.name);
  };

  const completeLoginRedirect = (response) => {
    const user = response?.data?.data?.user || response?.data?.user || {};
    const role = user?.role?.code || user?.role;

    showSuccess("Logged in successfully.");

    if (role === "SUPER_ADMIN") {
      navigate("/super-admin/dashboard", {
        replace: true,
      });
    } else {
      navigate("/dashboard", {
        replace: true,
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isBusy || !validateForm()) {
      return;
    }

    try {
      setIsSubmitting(true);

      const response = await login(
        {
          email: values.email,
          password: values.password,
        },
        { remember: values.remember }
      );

      if (!response || response.error) {
        showError("Unable to log in. Please check your details and try again.");
        return;
      }

      completeLoginRedirect(response);
    } catch (error) {
      handleError(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    const credential =
      typeof credentialResponse?.credential === "string"
        ? credentialResponse.credential.trim()
        : "";

    if (!credential) {
      showError("Google sign-in failed. No credential received.");
      return;
    }

    if (googleSubmitLockRef.current || isBusy) {
      return;
    }

    try {
      googleSubmitLockRef.current = true;
      setIsGoogleSubmitting(true);

      const response = await googleLogin(credential, {
        remember: values.remember,
      });

      completeLoginRedirect(response);
    } catch (error) {
      const status = error?.response?.status;
      const responseData = error?.response?.data;
      const code = responseData?.code || responseData?.data?.code;

      if (status === 404 && code === "REGISTRATION_REQUIRED") {
        const googleProfile = responseData?.data?.profile;
        const email =
          typeof googleProfile?.email === "string"
            ? googleProfile.email.trim()
            : "";

        if (!email) {
          showError(
            "Unable to start Google registration. Missing profile email."
          );
          return;
        }

        const started = startGoogleRegistration({
          credential,
          profile: {
            email,
            name:
              typeof googleProfile?.name === "string"
                ? googleProfile.name.trim()
                : "",
            avatar:
              typeof googleProfile?.avatar === "string"
                ? googleProfile.avatar
                : "",
          },
        });

        if (!started) {
          showError(
            "Unable to start Google registration. Missing Google verification."
          );
          return;
        }

        navigate("/register", { replace: true });
        return;
      }

      const feedback = getGoogleLoginFeedback(error);

      if (feedback.type === "warning") {
        showWarning(feedback.message);
      } else {
        showError(feedback.message);
      }
    } finally {
      googleSubmitLockRef.current = false;
      setIsGoogleSubmitting(false);
    }
  };

  const handleGoogleError = () => {
    showError("Google sign-in failed. Please try again.");
  };

  const handleGoogleSuccessRef = useRef(handleGoogleSuccess);
  const handleGoogleErrorRef = useRef(handleGoogleError);

  useEffect(() => {
    handleGoogleSuccessRef.current = handleGoogleSuccess;
    handleGoogleErrorRef.current = handleGoogleError;
  });

  useEffect(() => {
    const wrapper = googleWrapperRef.current;
    if (!wrapper || typeof window === "undefined") {
      return undefined;
    }

    let frameId = null;

    const measureWidth = () => {
      const styles = window.getComputedStyle(wrapper);
      const horizontalPadding =
        (parseFloat(styles.paddingLeft) || 0) +
        (parseFloat(styles.paddingRight) || 0);
      const availableWidth = wrapper.clientWidth - horizontalPadding;
      const calculatedWidth = Math.min(400, Math.max(0, Math.floor(availableWidth)));
      setGoogleButtonWidth((prev) =>
        prev === calculatedWidth ? prev : calculatedWidth
      );
    };

    const scheduleMeasure = () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }
      frameId = requestAnimationFrame(() => {
        frameId = null;
        measureWidth();
      });
    };

    scheduleMeasure();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", scheduleMeasure);
      return () => {
        if (frameId !== null) {
          cancelAnimationFrame(frameId);
        }
        window.removeEventListener("resize", scheduleMeasure);
      };
    }

    const observer = new ResizeObserver(() => {
      scheduleMeasure();
    });
    observer.observe(wrapper);

    return () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!scriptLoadedSuccessfully || !clientId) {
      return;
    }

    const googleAccountsId = window?.google?.accounts?.id;
    if (
      !googleAccountsId ||
      initializedGoogleClientRef.current === clientId
    ) {
      return;
    }

    googleAccountsId.initialize({
      client_id: clientId,
      callback: (credentialResponse) => {
        if (!credentialResponse?.credential) {
          handleGoogleErrorRef.current();
          return;
        }
        handleGoogleSuccessRef.current({
          credential: credentialResponse.credential,
          clientId:
            credentialResponse.clientId ?? credentialResponse.client_id,
          select_by: credentialResponse.select_by,
        });
      },
    });

    initializedGoogleClientRef.current = clientId;
  }, [scriptLoadedSuccessfully, clientId]);

  useEffect(() => {
    if (!scriptLoadedSuccessfully || !clientId || googleButtonWidth <= 0) {
      return undefined;
    }

    const container = googleButtonRef.current;
    const googleAccountsId = window?.google?.accounts?.id;
    if (!container || !googleAccountsId) {
      return undefined;
    }

    container.innerHTML = "";
    googleAccountsId.renderButton(container, {
      type: "standard",
      theme: "outline",
      shape: "rectangular",
      size: "large",
      text: "continue_with",
      logo_alignment: "left",
      width: String(googleButtonWidth),
      ...(locale ? { locale } : {}),
    });

    return () => {
      container.innerHTML = "";
    };
  }, [scriptLoadedSuccessfully, clientId, locale, googleButtonWidth]);

  const currentYear = new Date().getFullYear();

  return (
    <LoginPage as="main">
      <LoginWrapper>
        <LeftSection>
          <LoginIntro />
        </LeftSection>

        <RightSection>
          <LoginCard>
            <CardHeader>
              <CardTitle>Welcome Back</CardTitle>
              <CardSubtitle>
                Sign in to continue to your workspace.
              </CardSubtitle>
            </CardHeader>

            <LoginForm onSubmit={handleSubmit} noValidate>
              <InputGroup>
                <FieldLabel htmlFor="login-email" $required>
                  Email
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiMail size={18} />
                  </InputIcon>
                  <LoginInput
                    id="login-email"
                    type="email"
                    name="email"
                    placeholder="Enter your email address"
                    autoComplete="email"
                    value={values.email}
                    onChange={handleInputChange}
                    disabled={isBusy}
                  />
                </InputWrapper>
                <FormError error={errors.email || apiErrors.email} />
              </InputGroup>

              <InputGroup>
                <FieldLabel htmlFor="login-password" $required>
                  Password
                </FieldLabel>
                <InputWrapper>
                  <InputIcon>
                    <FiLock size={18} />
                  </InputIcon>
                  <PasswordInput
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    value={values.password}
                    onChange={handleInputChange}
                    disabled={isBusy}
                  />
                  <PasswordToggle
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={isBusy}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <FiEyeOff /> : <FiEye />}
                  </PasswordToggle>
                </InputWrapper>
                <FormError error={errors.password || apiErrors.password} />
              </InputGroup>

              <OptionsRow>
                <RememberLabel>
                  <input
                    type="checkbox"
                    name="remember"
                    checked={values.remember}
                    onChange={handleInputChange}
                    disabled={isBusy}
                  />
                  Remember me
                </RememberLabel>
                <ForgotLink to="/forgot-password">
                  Forgot password?
                </ForgotLink>
              </OptionsRow>

               <SignInButton type="submit" disabled={isBusy}>
                 {isSubmitting ? "Signing in..." : "Sign in"}
               </SignInButton>
            </LoginForm>

            <OrDivider>
              <span>OR</span>
            </OrDivider>

            <GoogleLoginWrapper
              ref={googleWrapperRef}
              $disabled={isBusy}
              inert={isBusy}
              aria-busy={isGoogleSubmitting}
            >
              <div ref={googleButtonRef} />
            </GoogleLoginWrapper>
            {isGoogleSubmitting && (
              <GoogleLoadingText role="status" aria-live="polite">
                Signing in with Google...
              </GoogleLoadingText>
            )}

            <RegisterLink>
              Don't have an account?{" "}
              <RegisterAnchor to="/register">
                Sign up
              </RegisterAnchor>
            </RegisterLink>

            <CardFooter>
              <span>© {currentYear} Contractor Worker Management</span>
              <span aria-hidden="true">·</span>
              <FooterLegalLink to="/privacy-policy">Privacy Policy</FooterLegalLink>
            </CardFooter>
          </LoginCard>
        </RightSection>
      </LoginWrapper>
    </LoginPage>
  );
};

export default Login;
