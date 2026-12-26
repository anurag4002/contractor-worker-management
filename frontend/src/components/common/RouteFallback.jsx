import styled, { keyframes } from "styled-components";

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`;

const FallbackContainer = styled.div`
  min-height: ${({ $fullHeight }) => ($fullHeight ? "100vh" : "50vh")};
  min-height: ${({ $fullHeight }) => ($fullHeight ? "100dvh" : "50vh")};
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.85rem;
  padding: 2rem 1rem;
  background: ${({ $fullHeight }) => ($fullHeight ? "var(--bg)" : "transparent")};
  color: var(--text-secondary);
`;

const Spinner = styled.span`
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  border: 2.5px solid var(--border);
  border-top-color: var(--primary);
  animation: ${spin} 0.75s linear infinite;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const Label = styled.span`
  font-size: 0.92rem;
  font-weight: 500;
  color: var(--text-secondary);
`;

const RouteFallback = ({ fullHeight = false, label = "Loading..." }) => (
  <FallbackContainer
    $fullHeight={fullHeight}
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <Spinner aria-hidden="true" />
    <Label>{label}</Label>
  </FallbackContainer>
);

export default RouteFallback;
