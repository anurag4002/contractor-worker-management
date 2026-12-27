import styled from "styled-components";

export const Page = styled.main`
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 1.5rem;
  background: linear-gradient(135deg, var(--primary), #1e3a8a);

  @media (max-width: 768px) {
    padding: 1rem;
    align-items: flex-start;
  }

  @media (max-width: 480px) {
    padding: 0.75rem;
  }
`;

export const Card = styled.div`
  width: 100%;
  max-width: 28rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 1.25rem;
  padding: 2.5rem;
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.18);
  animation: authCardPopup 0.3s ease;

  @keyframes authCardPopup {
    from {
      opacity: 0;
      transform: translateY(20px);
    }

    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }

  @media (max-width: 560px) {
    padding: 1.75rem;
  }

  @media (max-width: 400px) {
    padding: 1.25rem;
    border-radius: 1rem;
  }
`;

export const Title = styled.h1`
  margin: 0;
  text-align: center;
  color: var(--text);
  font-size: clamp(1.5rem, 4vw, 2rem);
  font-weight: 700;
  line-height: 1.25;
`;

export const Subtitle = styled.p`
  margin: 0.85rem 0 1.75rem;
  text-align: center;
  color: var(--text-secondary);
  line-height: 1.6;
`;

export const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
`;

export const FieldGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
`;

export const FieldLabel = styled.label`
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text);

  ${({ $required }) =>
    $required &&
    `&::after {
      content: " *";
      color: var(--strength-weak);
    }`}
`;

export const InputGroup = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  min-width: 0;
`;

export const Icon = styled.div`
  position: absolute;
  left: 1rem;
  color: var(--text-secondary);
  font-size: 1rem;
  display: flex;
  align-items: center;
  pointer-events: none;
`;

export const Input = styled.input`
  width: 100%;
  min-height: 48px;
  padding: 0.9rem ${({ $hasTrailingButton }) => ($hasTrailingButton ? "3.25rem" : "1rem")} 0.9rem 2.9rem;
  border: 1px solid var(--auth-input-border);
  border-radius: 0.8rem;
  background: var(--input-bg);
  color: var(--input-text);
  font-size: 0.95rem;
  box-sizing: border-box;
  transition: border-color 0.2s, box-shadow 0.2s;

  &::placeholder {
    color: var(--auth-input-placeholder);
    opacity: 1;
  }

  &:focus,
  &:focus-visible {
    outline: 2px solid var(--auth-link);
    outline-offset: 2px;
    border-color: var(--auth-link);
  }

  &:disabled {
    background: var(--surface-secondary);
    color: var(--text-secondary);
    cursor: not-allowed;
    opacity: 0.75;
  }

  &:-webkit-autofill,
  &:-webkit-autofill:hover,
  &:-webkit-autofill:focus {
    -webkit-text-fill-color: var(--input-text);
    -webkit-box-shadow: 0 0 0 1000px var(--input-bg) inset;
    box-shadow: 0 0 0 1000px var(--input-bg) inset;
    caret-color: var(--input-text);
    transition: background-color 5000s ease-in-out 0s;
  }
`;

export const Button = styled.button`
  width: 100%;
  min-height: 48px;
  border: none;
  background: var(--auth-primary-bg);
  color: var(--text-on-primary);
  padding: 0.95rem 1.15rem;
  border-radius: 0.8rem;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  transition: background 0.2s, transform 0.15s, opacity 0.2s;

  &:hover:not(:disabled) {
    background: var(--auth-primary-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.985);
  }

  &:focus-visible {
    outline: 2px solid var(--auth-link);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }
`;

export const SecondaryButton = styled.button`
  width: 100%;
  min-height: 44px;
  border: 1px solid var(--auth-input-border);
  background: var(--surface-secondary);
  color: var(--text);
  padding: 0.85rem 1.1rem;
  border-radius: 0.8rem;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  transition: background 0.2s, border-color 0.2s;

  &:hover:not(:disabled) {
    background: var(--surface-hover);
    border-color: var(--auth-link);
  }

  &:focus-visible {
    outline: 2px solid var(--auth-link);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }
`;

const ALERT_VARIANTS = {
  danger: {
    bg: "var(--alert-danger-bg)",
    fg: "var(--alert-danger-fg)",
    border: "var(--alert-danger-border)",
  },
  success: {
    bg: "var(--alert-success-bg)",
    fg: "var(--alert-success-fg)",
    border: "var(--alert-success-border)",
  },
  warning: {
    bg: "var(--alert-warning-bg)",
    fg: "var(--alert-warning-fg)",
    border: "var(--alert-warning-border)",
  },
};

export const AlertBanner = styled.div`
  padding: 0.9rem 1rem;
  border-radius: 0.75rem;
  border: 1px solid
    ${({ $variant = "danger" }) =>
      (ALERT_VARIANTS[$variant] || ALERT_VARIANTS.danger).border};
  background: ${({ $variant = "danger" }) =>
    (ALERT_VARIANTS[$variant] || ALERT_VARIANTS.danger).bg};
  color: ${({ $variant = "danger" }) =>
    (ALERT_VARIANTS[$variant] || ALERT_VARIANTS.danger).fg};
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
`;

export const StatusBox = styled.div`
  text-align: center;
  color: var(--text-secondary);
  padding: 1rem 0;
  font-size: 0.95rem;
  line-height: 1.5;
`;

export const HelperText = styled.p`
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--text-secondary);
`;

export const FieldErrorText = styled.div`
  color: var(--strength-weak);
  font-size: 0.8rem;
  margin-top: 0.15rem;
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  line-height: 1.4;
  min-width: 0;
  overflow-wrap: anywhere;

  svg {
    flex-shrink: 0;
    margin-top: 0.15rem;
  }
`;

export const Footer = styled.div`
  margin-top: 1.5rem;
  text-align: center;

  a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0.5rem 0.9rem;
    border-radius: 0.6rem;
    color: var(--auth-link);
    text-decoration: none;
    font-weight: 600;
    transition: color 0.2s;
  }

  a:hover {
    color: var(--auth-link-hover);
    text-decoration: underline;
  }

  a:focus-visible {
    outline: 2px solid var(--auth-link);
    outline-offset: 2px;
  }
`;
