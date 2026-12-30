import { useState, useEffect, useRef } from "react";
import {
  FiEdit, FiSave, FiX, FiKey, FiEye, FiEyeOff, FiArrowLeft, FiLoader, FiCheckCircle, FiLink,
} from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";

import { useAuth } from "../../../context/AuthContext.jsx";
import { setStoredUser } from "../../../utils/authStorage";
import { showSuccess, showError } from "../../../components/common/toast";
import LinkGoogleAccountModal from "./LinkGoogleAccountModal.jsx";
import {
  ConnectedAccountCard,
  AccountIdentity,
  ProviderIconBox,
  AccountDetails,
  AccountTitle,
  AccountDescription,
  AccountActions,
  StatusIndicator,
} from "./Profile.style.js";

import {
  FormPage,
  FormContainer,
  FormHeader,
  FormTitle,
  FormSubtitle,
  FormGrid,
  FormField,
  FormLabel,
  FormInput,
  FormError,
  SectionCard,
  SectionTitle,
  ButtonGroup,
  PrimaryButton,
  SecondaryButton,
} from "../../../components/ui/form";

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
`;

const EMPTY = "—";

const getRoleDisplay = (role) => {
  if (!role) return EMPTY;
  if (typeof role === "string") return role || EMPTY;
  if (typeof role === "object") return role.name || role.code || EMPTY;
  return String(role);
};
const getStatus = (u) => {
  if (!u) return EMPTY;
  if (u.status) return u.status;
  if (typeof u.isActive === "boolean") return u.isActive ? "Active" : "Inactive";
  return EMPTY;
};
const val = (v) => (v == null || v === "" ? EMPTY : v);

const GoogleLogo = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.65z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.1A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1z"
    />
    <path
      fill="#EA4335"
      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1C6.23 6.87 8.88 4.76 12 4.76z"
    />
  </svg>
);

const Profile = () => {
  const { user, getProfile, updateProfile, changePassword, linkGoogleAccount } = useAuth();
  const navigate = useNavigate();

  const [profileLoading, setProfileLoading] = useState(true);
  const [profileData, setProfileData] = useState(null);
  const [showLinkGoogleModal, setShowLinkGoogleModal] = useState(false);
  const linkGoogleButtonRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await getProfile();
        setProfileData(res?.data || user);
      } catch {
        setProfileData(user);
      } finally {
        setProfileLoading(false);
      }
    })();
  }, []);

  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({ fullName: "", mobileNumber: "", username: "" });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({ fullName: "", mobileNumber: "", username: "" });

  const p = profileData || user || {};

  const startEdit = () => {
    setForm({
      fullName: p.fullName || "",
      mobileNumber: p.mobileNumber || "",
      username: p.username || "",
    });
    setErrors({ fullName: "", mobileNumber: "", username: "" });
    setIsEditing(true);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const getValidationErrors = () => {
    const nextErrors = { fullName: "", mobileNumber: "", username: "" };
    const fullName = form.fullName.trim();
    const mobileNumber = form.mobileNumber.trim();
    const username = form.username.trim();

    if (!fullName) {
      nextErrors.fullName = "Full name is required.";
    } else if (fullName.length < 2) {
      nextErrors.fullName = "Full name must be at least 2 characters.";
    }

    if (mobileNumber && !/^[6-9]\d{9}$/.test(mobileNumber)) {
      nextErrors.mobileNumber = "Enter a valid 10-digit Indian mobile number.";
    }

    if (username && username.length < 3) {
      nextErrors.username = "Username must be at least 3 characters.";
    }

    return nextErrors;
  };

  const handleSave = async () => {
    const validationErrors = getValidationErrors();
    setErrors(validationErrors);

    if (Object.values(validationErrors).some(Boolean)) {
      return;
    }

    try {
      setSaving(true);

      const payload = {};
      const nextFullName = form.fullName.trim();
      const nextMobileNumber = form.mobileNumber.trim();
      const nextUsername = form.username.trim();

      if (nextFullName && nextFullName !== (p.fullName || "")) payload.fullName = nextFullName;
      if (nextMobileNumber && nextMobileNumber !== (p.mobileNumber || "")) payload.mobileNumber = nextMobileNumber;
      if (nextUsername && nextUsername !== (p.username || "")) payload.username = nextUsername;

      if (Object.keys(payload).length === 0) {
        setIsEditing(false);
        return;
      }

      const response = await updateProfile(payload);
      const responseData = response?.data;
      const updatedUser = responseData?.data || responseData?.user || responseData || { ...p, ...payload };

      const mergedUser = { ...(p || {}), ...updatedUser };
      setProfileData(mergedUser);
      setStoredUser(mergedUser);
      showSuccess("Profile updated successfully. Your profile information has been saved.");
      setErrors({ fullName: "", mobileNumber: "", username: "" });
      setIsEditing(false);
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  };

  const [showPw, setShowPw] = useState(false);
  const [pw, setPw] = useState({ oldPassword: "", newPassword: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showCfm, setShowCfm] = useState(false);

  const handlePwChange = (e) => setPw((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handlePwSubmit = async () => {
    if (!pw.oldPassword) return showError("Current password is required.");
    if (pw.newPassword.length < 8) return showError("New password must be at least 8 characters.");
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/.test(pw.newPassword))
      return showError("Password must contain uppercase, lowercase, number and special char.");
    if (pw.newPassword !== pw.confirm) return showError("Passwords do not match.");

    try {
      setPwSaving(true);
      await changePassword(pw.oldPassword, pw.newPassword);
      showSuccess("Password changed successfully.");
      setPw({ oldPassword: "", newPassword: "", confirm: "" });
      setShowPw(false);
    } catch (err) {
      showError(err);
    } finally {
      setPwSaving(false);
    }
  };

  if (profileLoading) {
    return (
      <FormPage>
        <FormContainer>
          <FormHeader>
            <FormTitle>Loading profile…</FormTitle>
          </FormHeader>
        </FormContainer>
      </FormPage>
    );
  }

  const nameDisplay = val(p.fullName || p.email);
  const roleDisplay = getRoleDisplay(p.role);
  const isGoogleLinked = Boolean(p.googleLinked);

  const handleGoogleLinked = (result) => {
    if (result?.profile && typeof result.profile === "object") {
      setProfileData(result.profile);
    } else {
      setProfileData((prev) => ({ ...(prev || p), googleLinked: true }));
    }
    setShowLinkGoogleModal(false);
    showSuccess("Google account linked successfully.");
  };

  const handleRefreshProfileFromModal = async () => {
    try {
      const res = await getProfile();
      if (res?.data) {
        setProfileData(res.data);
      }
    } catch {
      // Ignore transient refresh failure; user stays on Profile page.
    }
  };

  return (
    <FormPage>
      <FormContainer>
        <FormHeader>
          <div>
            <FormTitle>{nameDisplay}</FormTitle>
            <FormSubtitle>{roleDisplay}</FormSubtitle>
          </div>
        </FormHeader>

        <SectionCard>
          <SectionTitle>Profile Information</SectionTitle>
          <FormGrid>
            <FormField>
              <FormLabel $required>Full Name</FormLabel>
              <FormInput
                name="fullName"
                value={isEditing ? form.fullName : val(p.fullName)}
                readOnly={!isEditing}
                onChange={handleChange}
                disabled={saving}
              />
              {errors.fullName && <FormError error={errors.fullName} />}
            </FormField>

            <FormField>
              <FormLabel>Email</FormLabel>
              <FormInput name="email" value={val(p.email)} readOnly disabled />
            </FormField>

            <FormField>
              <FormLabel $required>Phone Number</FormLabel>
              <FormInput
                name="mobileNumber"
                value={isEditing ? form.mobileNumber : val(p.mobileNumber)}
                readOnly={!isEditing}
                onChange={handleChange}
                disabled={saving}
              />
              {errors.mobileNumber && <FormError error={errors.mobileNumber} />}
            </FormField>

            <FormField>
              <FormLabel $required>Username</FormLabel>
              <FormInput
                name="username"
                value={isEditing ? form.username : val(p.username)}
                readOnly={!isEditing}
                onChange={handleChange}
                disabled={saving}
              />
              {errors.username && <FormError error={errors.username} />}
            </FormField>

            <FormField>
              <FormLabel>Employee ID</FormLabel>
              <FormInput name="employeeId" value={val(p.employeeId || p.employee_code || "—")} readOnly disabled />
            </FormField>

            <FormField>
              <FormLabel>Department</FormLabel>
              <FormInput name="department" value={val(p.department || "—")} readOnly disabled />
            </FormField>

            <FormField>
              <FormLabel>Role</FormLabel>
              <FormInput name="role" value={roleDisplay} readOnly disabled />
            </FormField>

            <FormField>
              <FormLabel>Account Status</FormLabel>
              <FormInput name="status" value={getStatus(p)} readOnly disabled />
            </FormField>

            <FormField>
              <FormLabel>Last Login</FormLabel>
              <FormInput name="lastLogin" value={val(p.lastLogin || p.last_login || "—")} readOnly disabled />
            </FormField>

            <FormField>
              <FormLabel>Join Date</FormLabel>
              <FormInput name="joinDate" value={val(p.joinDate || p.join_date || "—")} readOnly disabled />
            </FormField>
          </FormGrid>
        </SectionCard>

        <ButtonGroup>
          <SecondaryButton type="button" onClick={() => navigate(-1)}>
            <FiArrowLeft /> Back
          </SecondaryButton>
          {!isEditing ? (
            <>
              <SecondaryButton type="button" onClick={() => setShowPw((v) => !v)}>
                <FiKey /> {showPw ? "Hide Password" : "Change Password"}
              </SecondaryButton>
              <PrimaryButton type="button" onClick={startEdit}>
                <FiEdit /> Edit Profile
              </PrimaryButton>
            </>
          ) : (
            <>
              <SecondaryButton type="button" onClick={() => setIsEditing(false)} disabled={saving}>
                <FiX /> Cancel
              </SecondaryButton>
              <PrimaryButton type="button" onClick={handleSave} disabled={saving}>
                {saving ? <><FiLoader size={16} style={{ animation: "spin 1s linear infinite" }} /> Saving...</> : <><FiSave /> Save Changes</>}
              </PrimaryButton>
            </>
          )}
        </ButtonGroup>

        {showPw && (
          <SectionCard>
            <SectionTitle>Change Password</SectionTitle>
            <FormGrid>
              <FormField>
                <FormLabel $required>Current Password</FormLabel>
                <PasswordWrapper>
                  <FormInput
                    type={showOld ? "text" : "password"}
                    name="oldPassword"
                    value={pw.oldPassword}
                    onChange={handlePwChange}
                    placeholder="Enter current password"
                  />
                  <PasswordToggle
                    type="button"
                    onClick={() => setShowOld(!showOld)}
                    aria-label={showOld ? "Hide password" : "Show password"}
                  >
                    {showOld ? <FiEyeOff /> : <FiEye />}
                  </PasswordToggle>
                </PasswordWrapper>
              </FormField>

              <FormField>
                <FormLabel $required>New Password</FormLabel>
                <PasswordWrapper>
                  <FormInput
                    type={showNew ? "text" : "password"}
                    name="newPassword"
                    value={pw.newPassword}
                    onChange={handlePwChange}
                    placeholder="Min 8 chars, upper+lower+number+special"
                  />
                  <PasswordToggle
                    type="button"
                    onClick={() => setShowNew(!showNew)}
                    aria-label={showNew ? "Hide password" : "Show password"}
                  >
                    {showNew ? <FiEyeOff /> : <FiEye />}
                  </PasswordToggle>
                </PasswordWrapper>
              </FormField>

              <FormField>
                <FormLabel $required>Confirm Password</FormLabel>
                <PasswordWrapper>
                  <FormInput
                    type={showCfm ? "text" : "password"}
                    name="confirm"
                    value={pw.confirm}
                    onChange={handlePwChange}
                    placeholder="Re-enter new password"
                  />
                  <PasswordToggle
                    type="button"
                    onClick={() => setShowCfm(!showCfm)}
                    aria-label={showCfm ? "Hide password" : "Show password"}
                  >
                    {showCfm ? <FiEyeOff /> : <FiEye />}
                  </PasswordToggle>
                </PasswordWrapper>
              </FormField>
            </FormGrid>

            <ButtonGroup>
              <SecondaryButton
                type="button"
                onClick={() => { setShowPw(false); setPw({ oldPassword: "", newPassword: "", confirm: "" }); }}
              >
                <FiX /> Cancel
              </SecondaryButton>
              <PrimaryButton type="button" onClick={handlePwSubmit} disabled={pwSaving}>
                <FiSave /> {pwSaving ? "Updating…" : "Update Password"}
              </PrimaryButton>
            </ButtonGroup>
          </SectionCard>
        )}

        <SectionCard aria-labelledby="connected-accounts-title">
          <SectionTitle id="connected-accounts-title">Connected Accounts</SectionTitle>
          <ConnectedAccountCard>
            <AccountIdentity>
              <ProviderIconBox>
                <GoogleLogo />
              </ProviderIconBox>
              <AccountDetails>
                <AccountTitle>
                  {isGoogleLinked ? "Google Connected" : "Google Account"}
                </AccountTitle>
                <AccountDescription>
                  {isGoogleLinked
                    ? "Your Google account is verified and linked for sign-in."
                    : "Link your Google account matching your registered email for quick sign-in."}
                </AccountDescription>
              </AccountDetails>
            </AccountIdentity>

            <AccountActions>
              {isGoogleLinked ? (
                <StatusIndicator $connected data-testid="google-status-indicator">
                  <FiCheckCircle size={15} />
                  Verified
                </StatusIndicator>
              ) : (
                <>
                  <StatusIndicator $connected={false} data-testid="google-status-indicator">
                    Not connected
                  </StatusIndicator>
                  <PrimaryButton
                    ref={linkGoogleButtonRef}
                    type="button"
                    onClick={() => setShowLinkGoogleModal(true)}
                  >
                    <FiLink size={16} />
                    Link Google Account
                  </PrimaryButton>
                </>
              )}
            </AccountActions>
          </ConnectedAccountCard>
        </SectionCard>
      </FormContainer>

      {showLinkGoogleModal && (
        <LinkGoogleAccountModal
          open={showLinkGoogleModal}
          accountEmail={p.email || ""}
          onClose={() => setShowLinkGoogleModal(false)}
          onLinkAccount={linkGoogleAccount}
          onLinked={handleGoogleLinked}
          onRefreshProfile={handleRefreshProfileFromModal}
          returnFocusRef={linkGoogleButtonRef}
        />
      )}
    </FormPage>
  );
};

export default Profile;
