import styled from "styled-components";
import { Link } from "react-router-dom";

export const PageWrapper = styled.div`
  max-width: 32rem;
  margin: 0 auto;
  padding: 3rem 1.5rem;

  @media (max-width: 480px) {
    padding: 1.5rem 0.75rem;
  }
`;

export const SuccessCard = styled.div`
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 1.25rem;
  padding: 2.5rem 2rem;
  text-align: center;
  box-shadow: 0 10px 30px var(--shadow);

  @media (max-width: 480px) {
    padding: 1.75rem 1.25rem;
  }
`;

export const SuccessIcon = styled.div`
  width: 4rem;
  height: 4rem;
  border-radius: 50%;
  background: ${({ $tone }) =>
    $tone === "danger"
      ? "rgba(239, 68, 68, 0.15)"
      : $tone === "warning"
        ? "rgba(234, 179, 8, 0.15)"
        : "rgba(22, 163, 74, 0.15)"};
  color: ${({ $tone }) =>
    $tone === "danger"
      ? "var(--danger)"
      : $tone === "warning"
        ? "var(--warning)"
        : "var(--success)"};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2rem;
  margin: 0 auto 1.5rem;
`;

export const SuccessTitle = styled.h1`
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--text);
  margin: 0 0 0.75rem;
`;

export const SuccessMessage = styled.p`
  font-size: 1rem;
  color: var(--text-secondary);
  line-height: 1.6;
  margin: 0 0 2rem;
`;

export const PlanSummary = styled.div`
  background: var(--surface-secondary);
  border-radius: 0.8rem;
  padding: 1.25rem;
  margin-bottom: 1.5rem;
`;

export const PlanRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 0.4rem 0;
`;

export const PlanLabel = styled.span`
  font-size: 0.9rem;
  color: var(--text-secondary);
  text-align: left;
`;

export const PlanValue = styled.span`
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text);
  text-align: right;
`;

export const CTAButton = styled.button`
  width: 100%;
  min-height: 2.75rem;
  border: none;
  border-radius: 0.8rem;
  background: var(--primary);
  color: var(--text-on-primary);
  padding: 0.95rem 1.1rem;
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.2s;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  margin-bottom: 1rem;

  &:hover {
    background: var(--primary-hover);
  }

  &:focus-visible {
    outline: 3px solid rgba(37, 99, 235, 0.35);
    outline-offset: 2px;
  }
`;

export const SecondaryButton = styled.button`
  width: 100%;
  min-height: 2.75rem;
  border: 1px solid var(--border);
  border-radius: 0.8rem;
  background: var(--bg);
  color: var(--text);
  padding: 0.85rem 1.1rem;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  margin-bottom: 1rem;

  &:hover {
    border-color: var(--primary);
    background: var(--surface-hover);
  }

  &:focus-visible {
    outline: 3px solid rgba(37, 99, 235, 0.35);
    outline-offset: 2px;
  }
`;

export const SecondaryLink = styled(Link)`
  display: inline-block;
  font-size: 0.9rem;
  color: var(--primary);
  text-decoration: none;
  font-weight: 600;
  padding: 0.35rem 0.5rem;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    border-radius: 0.25rem;
  }
`;
