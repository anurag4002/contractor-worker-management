import styled from "styled-components";

export const Page = styled.div`
  min-height: 100vh;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 2rem;
  background: var(--bg);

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
  max-width: 58rem;
  background: var(--surface);
  border-radius: 1.5rem;
  padding: 2.5rem;
  box-shadow: 0 28px 60px var(--shadow-lg);
  border: 1px solid var(--border);

  @media (max-width: 768px) {
    padding: 1.5rem;
    border-radius: 1rem;
  }

  @media (max-width: 480px) {
    padding: 1.25rem;
    border-radius: 0.75rem;
  }
`;

export const AvatarCircle = styled.div`
  width: 5rem;
  height: 5rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  margin-bottom: 1.5rem;
  background: linear-gradient(135deg, var(--primary) 0%, var(--primary-hover) 100%);
  color: var(--text-on-primary);
  box-shadow: 0 15px 35px rgba(37, 99, 235, 0.18);
`;

export const HeaderSection = styled.section`
  display: grid;
  gap: 0.5rem;
  max-width: 46rem;
  margin-bottom: 2rem;
`;

export const Name = styled.h1`
  margin: 0;
  font-size: clamp(1.9rem, 3vw, 2.6rem);
  color: var(--text);
  letter-spacing: -0.02em;
`;

export const RoleLabel = styled.p`
  margin: 0;
  color: var(--primary);
  font-weight: 700;
  font-size: 1rem;
`;

export const SummaryText = styled.p`
  margin: 0;
  color: var(--text);
  line-height: 1.8;
  max-width: 52rem;
`;

export const InfoGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem;
  margin-bottom: 2rem;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
`;

export const FieldGroup = styled.div`
  display: grid;
  gap: 0.75rem;
`;

export const FieldLabel = styled.label`
  font-size: 0.92rem;
  color: var(--text-secondary);
  font-weight: 600;
`;

export const FieldBox = styled.div`
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 0.75rem;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 1rem;
  padding: 0.9rem 1rem;

  @media (max-width: 480px) {
    grid-template-columns: 1fr;
    gap: 0.5rem;
  }
`;

export const FieldIcon = styled.div`
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.95rem;
  color: var(--primary);
  background: rgba(37, 99, 235, 0.08);
  flex-shrink: 0;
`;

export const FieldInput = styled.input`
  width: 100%;
  border: none;
  background: transparent;
  color: var(--text);
  font-size: 1rem;
  font-weight: 600;
  min-width: 0;

  &:focus {
    outline: none;
  }

  &:read-only {
    color: var(--text);
    cursor: default;
  }

  &:disabled {
    opacity: 0.7;
    cursor: not-allowed;
  }
`;

export const FieldError = styled.p`
  margin: 0;
  color: var(--danger);
  font-size: 0.82rem;
  font-weight: 600;
  line-height: 1.5;
`;

const Button = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  padding: 0.95rem 1.5rem;
  border: none;
  border-radius: 0.95rem;
  font-size: 0.95rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.22s ease, background-color 0.22s ease, box-shadow 0.22s ease;

  &:hover {
    transform: translateY(-1px);
  }
`;

export const PrimaryButton = styled(Button)`
  background: var(--primary);
  color: var(--surface);
  box-shadow: 0 14px 30px rgba(37, 99, 235, 0.2);

  &:hover {
    background: var(--primary-hover);
  }
`;

export const SecondaryButton = styled(Button)`
  background: var(--border);
  color: var(--text);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08);

  &:hover {
    background: var(--input-border);
  }
`;

export const BackButton = styled(SecondaryButton)`
  margin-right: auto;
`;

export const ButtonRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 1rem;

  @media (max-width: 576px) {
    justify-content: stretch;
  }
`;

export const ConnectedAccountCard = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem 1.15rem;
  border-radius: 0.9rem;
  border: 1px solid var(--border);
  background: var(--bg);

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: flex-start;
  }
`;

export const AccountIdentity = styled.div`
  display: flex;
  align-items: center;
  gap: 0.9rem;
  min-width: 0;
`;

export const ProviderIconBox = styled.div`
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.75rem;
  background: var(--surface);
  border: 1px solid var(--border);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`;

export const AccountDetails = styled.div`
  display: grid;
  gap: 0.2rem;
  min-width: 0;
`;

export const AccountTitle = styled.div`
  font-size: 1rem;
  font-weight: 700;
  color: var(--text);
`;

export const AccountDescription = styled.p`
  margin: 0;
  font-size: 0.85rem;
  color: var(--text-secondary);
  line-height: 1.45;
  overflow-wrap: anywhere;
`;

export const AccountActions = styled.div`
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  flex-shrink: 0;

  @media (max-width: 768px) {
    width: 100%;
    justify-content: space-between;
  }

  @media (max-width: 480px) {
    flex-direction: column;
    align-items: stretch;
  }
`;

export const StatusIndicator = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.38rem 0.75rem;
  border-radius: 9999px;
  font-size: 0.82rem;
  font-weight: 700;
  white-space: nowrap;

  ${({ $connected }) =>
    $connected
      ? `
    background: var(--badge-success-bg);
    color: var(--badge-success-fg);
    border: 1px solid var(--success);
  `
      : `
    background: var(--surface-secondary);
    color: var(--text-secondary);
    border: 1px solid var(--border);
  `}
`;

export const ModalNotice = styled.div`
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--primary-light);
  border: 1px solid var(--border);
  color: var(--text);
  font-size: 0.88rem;
  line-height: 1.5;
  margin-bottom: 1.1rem;
  overflow-wrap: anywhere;
`;

export const ModalAlert = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--badge-danger-bg);
  color: var(--badge-danger-fg);
  border: 1px solid var(--danger);
  font-size: 0.88rem;
  font-weight: 600;
  line-height: 1.45;
  margin-bottom: 1.1rem;
`;

export const ModalStepGroup = styled.div`
  display: grid;
  gap: 0.5rem;
  margin-bottom: 1.15rem;

  &:last-child {
    margin-bottom: 0;
  }
`;

export const GoogleSignInBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0.9rem;
  border-radius: 0.9rem;
  border: 1px dashed var(--border);
  background: var(--bg);
  min-height: 4.25rem;
  opacity: ${({ $disabled }) => ($disabled ? 0.6 : 1)};
  pointer-events: ${({ $disabled }) => ($disabled ? "none" : "auto")};

  > div,
  iframe {
    max-width: 100%;
  }
`;

export const GoogleVerifiedBox = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 0.9rem;
  background: var(--badge-success-bg);
  color: var(--badge-success-fg);
  border: 1px solid var(--success);
  font-size: 0.88rem;
  font-weight: 600;

  @media (max-width: 576px) {
    flex-direction: column;
    align-items: flex-start;
  }
`;

export const GoogleVerifiedText = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
`;

export const TextActionButton = styled.button`
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  text-decoration: underline;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

export const SpinnerIcon = styled.span`
  display: inline-flex;
  align-items: center;
  animation: profileSpin 1s linear infinite;

  @keyframes profileSpin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
`;
