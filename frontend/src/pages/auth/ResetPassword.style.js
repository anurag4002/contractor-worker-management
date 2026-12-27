import styled from "styled-components";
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
  SecondaryButton,
  AlertBanner,
  StatusBox,
  HelperText,
  Footer,
} from "./passwordRecovery.style";

export const ToggleButton = styled.button`
  position: absolute;
  right: 0.25rem;
  top: 50%;
  transform: translateY(-50%);
  min-width: 44px;
  min-height: 44px;
  padding: 0;
  border: none;
  border-radius: 0.55rem;
  background: transparent;
  cursor: pointer;
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  transition: color 0.2s;

  &:hover:not(:disabled) {
    color: var(--auth-link);
  }

  &:focus-visible {
    outline: 2px solid var(--auth-link);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const STRENGTH_COLORS = {
  weak: "var(--strength-weak)",
  medium: "var(--strength-medium)",
  strong: "var(--strength-strong)",
};

export const PasswordStrength = styled.div`
  font-size: 0.875rem;
  font-weight: 600;
  color: ${({ $tone = "weak" }) =>
    STRENGTH_COLORS[$tone] || STRENGTH_COLORS.weak};
`;

export const ErrorMessage = styled(AlertBanner).attrs(({ $variant = "danger" }) => ({
  $variant,
}))``;

export const ActionStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
`;

export {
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
  SecondaryButton,
  AlertBanner,
  StatusBox,
  HelperText,
  Footer,
};
