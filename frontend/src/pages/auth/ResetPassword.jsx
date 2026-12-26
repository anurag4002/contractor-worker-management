import { useCallback, useEffect, useRef, useState } from "react";

import {
  FiArrowLeft,
  FiEye,
  FiEyeOff,
  FiLock,
} from "react-icons/fi";

import { Link, useSearchParams, useNavigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import authService from "../../services/auth.service";
import { showSuccess, showError } from "../../components/common/toast";

import {
  Page,
  Card,
  Title,
  Subtitle,
  Form,
  InputGroup,
  Icon,
  Input,
  ToggleButton,
  PasswordStrength,
  ErrorMessage,
  Button,
  Footer,
} from "./ResetPassword.style";

const ResetPassword = () => {

  const [showPassword, setShowPassword] =
    useState(false);

  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);

  const [password, setPassword] =
    useState("");

  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [loading, setLoading] = useState(false);
  const [tokenStatus, setTokenStatus] = useState("checking");
  const [tokenError, setTokenError] = useState("");
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const navigate = useNavigate();
  const { resetPassword, clearLocalSession } = useAuth();
  const tokenStatusRef = useRef(tokenStatus);

  useEffect(() => {
    tokenStatusRef.current = tokenStatus;
  }, [tokenStatus]);

  const verifyResetToken = useCallback(async () => {
    const normalizedToken = typeof token === "string" ? token.trim() : "";
    if (!normalizedToken) {
      setTokenStatus("invalid");
      setTokenError("This password reset link is invalid or missing.");
      return;
    }

    setTokenStatus("checking");
    setTokenError("");

    try {
      const response = await authService.validateResetToken(normalizedToken);
      if (response?.data?.valid) {
        setTokenStatus("valid");
        setTokenError("");
      } else {
        setTokenStatus("invalid");
        setTokenError("This password reset link is invalid or has expired.");
      }
    } catch (err) {
      const serverMessage =
        typeof err?.response?.data?.message === "string"
          ? err.response.data.message.trim().toLowerCase()
          : "";

      if (serverMessage.includes("expired")) {
        setTokenError(
          "This password reset link has expired. Please request a new one."
        );
      } else {
        setTokenError(
          "This password reset link is invalid or has already been used."
        );
      }
      setTokenStatus("invalid");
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

  const getStrength = () => {

    if (password.length < 6) {

      return {
        text: "Weak",
        color: "#DC2626",
      };

    }

    if (password.length < 10) {

      return {
        text: "Medium",
        color: "#F59E0B",
      };

    }

    return {
      text: "Strong",
      color: "#16A34A",
    };

  };

  const strength =
    getStrength();

  const handleSubmit = async (e) => {

    e.preventDefault();

    if (tokenStatus !== "valid") {
      showError("This password reset link is invalid or has expired.");
      return;
    }

    if (password !== confirmPassword) {
      showError("Passwords do not match.");
      return;
    }

    if (password.length < 6) {
      showError("Password must be at least 6 characters.");
      return;
    }

    if (!token) {
      showError("Reset token is missing from the URL.");
      return;
    }

    try {
      setLoading(true);
      await resetPassword(token, password);
      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setShowConfirmPassword(false);
      setTokenStatus("consumed");
      clearLocalSession();
      showSuccess("Password Reset Successfully");
      navigate("/login", { replace: true });
    } catch (err) {
      const status = err?.response?.status;
      const serverMessage =
        typeof err?.response?.data?.message === "string"
          ? err.response.data.message.trim().toLowerCase()
          : "";

      if (status === 400 && (serverMessage.includes("token") || serverMessage.includes("expired"))) {
        setPassword("");
        setConfirmPassword("");
        setTokenStatus("invalid");
        setTokenError(
          serverMessage.includes("expired")
            ? "This password reset link has expired. Please request a new one."
            : "This password reset link is invalid or has already been used."
        );
      }
      showError(err);
    } finally {
      setLoading(false);
    }
  };

  return (

    <Page>

      <Card>

        <Title>

          Reset Password

        </Title>

        <Subtitle>
          {tokenStatus === "valid"
            ? "Create your new password."
            : tokenStatus === "checking"
              ? "Verifying your password reset link..."
              : "Password reset link unavailable."}
        </Subtitle>

        {tokenStatus === "checking" && (
          <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "1rem 0" }}>
            Verifying reset link...
          </div>
        )}

        {(tokenStatus === "invalid" || tokenStatus === "consumed") && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <ErrorMessage role="alert">
              {tokenError || "This password reset link is invalid or has already been used."}
            </ErrorMessage>
            <Button
              type="button"
              onClick={() => navigate("/forgot-password", { replace: true })}
            >
              Request New Reset Link
            </Button>
          </div>
        )}

        {tokenStatus === "valid" && (
        <Form
          onSubmit={handleSubmit}
        >

          <InputGroup>

            <Icon>

              <FiLock />

            </Icon>

            <Input

              type={
                showPassword
                  ? "text"
                  : "password"
              }

              placeholder="New Password"

              value={password}

              onChange={(e) =>

                setPassword(
                  e.target.value
                )

              }

              required

            />

            <ToggleButton
              type="button"
              onClick={() =>

                setShowPassword(

                  !showPassword

                )

              }
            >

              {

                showPassword

                  ? <FiEyeOff />

                  : <FiEye />

              }

            </ToggleButton>

          </InputGroup>

          <PasswordStrength
            color={strength.color}
          >

            Password Strength :

            {" "}

            {strength.text}

          </PasswordStrength>

          <InputGroup>

            <Icon>

              <FiLock />

            </Icon>

            <Input

              type={
                showConfirmPassword
                  ? "text"
                  : "password"
              }

              placeholder="Confirm Password"

              value={confirmPassword}

              onChange={(e) =>

                setConfirmPassword(

                  e.target.value

                )

              }

              required

            />

            <ToggleButton
              type="button"
              onClick={() =>

                setShowConfirmPassword(

                  !showConfirmPassword

                )

              }
            >

              {

                showConfirmPassword

                  ? <FiEyeOff />

                  : <FiEye />

              }

            </ToggleButton>

          </InputGroup>

          {/* Removed internal error mapping, relying on toast */}

          <Button type="submit" disabled={loading}>

            {loading ? "Resetting..." : "Reset Password"}

          </Button>

        </Form>
        )}

        <Footer>

          <Link
            to="/login"
            replace
          >

            <FiArrowLeft />

            Back to Login

          </Link>

        </Footer>

      </Card>

    </Page>

  );

};

export default ResetPassword;