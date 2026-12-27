export const validateEmail = (email) => {
  if (!email.trim()) {
    return "Email is required.";
  }

  const regex =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!regex.test(email)) {
    return "Please enter a valid email address.";
  }

  return "";
};

export const validatePassword = (
  password
) => {
  if (!password) {
    return "Password is required.";
  }

  if (password.length < 8) {
    return "Password must be at least 8 characters.";
  }

  return "";
};

export const validateConfirmPassword = (
  password,
  confirmPassword
) => {
  if (!confirmPassword) {
    return "Confirm password is required.";
  }

  if (password !== confirmPassword) {
    return "Passwords do not match.";
  }

  return "";
};

export const validateLogin = (
  values
) => {
  return {
    email: validateEmail(values.email),
    password: validatePassword(values.password),
  };
};

export const validateForgotPassword = (
  values
) => {
  return {
    email: validateEmail((values?.email || "").trim()),
  };
};

export const REGISTER_PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/;

export const PASSWORD_POLICY_MESSAGE =
  "Password must contain uppercase, lowercase, number and special character (@$!%*?&).";

export const validatePasswordPolicy = (pwd = "") => {
  const baseError = validatePassword(pwd);
  if (baseError) return baseError;
  if (pwd.length > 20) {
    return "Password cannot exceed 20 characters.";
  }
  if (!REGISTER_PASSWORD_PATTERN.test(pwd)) {
    return PASSWORD_POLICY_MESSAGE;
  }
  return "";
};

export const validateResetPassword = (
  values
) => {
  return {
    password: validatePasswordPolicy(
      values?.password || ""
    ),
    confirmPassword:
      validateConfirmPassword(
        values?.password || "",
        values?.confirmPassword || ""
      ),
  };
};

export const validateRegisterField = (name, values) => {
  switch (name) {
    case "companyName": {
      const trimmed = (values.companyName || "").trim();
      if (trimmed.length < 2) {
        return "Company name must contain at least 2 characters.";
      }
      if (trimmed.length > 150) {
        return "Company name cannot exceed 150 characters.";
      }
      return "";
    }

    case "fullName": {
      const trimmed = (values.fullName || "").trim();
      if (!trimmed || trimmed.length < 2) {
        return "Full name is required (min 2 characters).";
      }
      if (trimmed.length > 100) {
        return "Full name cannot exceed 100 characters.";
      }
      return "";
    }

    case "email":
      return validateEmail((values.email || "").trim());

    case "mobileNumber": {
      const trimmed = (values.mobileNumber || "").trim();
      if (!trimmed) {
        return "Mobile number is required.";
      }
      if (!/^[6-9]\d{9}$/.test(trimmed)) {
        return "Please enter a valid 10-digit Indian mobile number.";
      }
      return "";
    }

    case "username": {
      const raw = values.username || "";
      if (!raw) return "";
      const trimmed = raw.trim();
      if (!trimmed || !/^[a-zA-Z0-9._]{3,30}$/.test(trimmed)) {
        return "Username can only contain letters, numbers, dots and underscores (3-30 characters).";
      }
      return "";
    }

    case "password": {
      return validatePasswordPolicy(values.password || "");
    }

    case "confirmPassword":
      return validateConfirmPassword(
        values.password || "",
        values.confirmPassword || ""
      );

    case "pincode": {
      const raw = values.pincode || "";
      if (!raw) return "";
      if (!/^\d{6}$/.test(raw.trim())) {
        return "Pincode must be a 6-digit number.";
      }
      return "";
    }

    default:
      return "";
  }
};

export const REGISTER_VALIDATED_FIELDS = [
  "companyName",
  "fullName",
  "email",
  "mobileNumber",
  "username",
  "password",
  "confirmPassword",
  "pincode",
];

export const validateRegister = (values) => {
  const errors = {};
  for (const field of REGISTER_VALIDATED_FIELDS) {
    const message = validateRegisterField(field, values);
    if (message) {
      errors[field] = message;
    }
  }
  return errors;
};