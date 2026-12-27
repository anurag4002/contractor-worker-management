import styled from "styled-components";
import { FiAlertCircle } from "react-icons/fi";
import { getFriendlyMessage } from "../../utils/errorMapper";

const ErrorText = styled.div`
  color: var(--danger);
  font-size: 0.8rem;
  margin-top: 0.25rem;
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

const FormError = ({ error, id }) => {
  if (!error) return null;

  const message = getFriendlyMessage(error);

  return (
    <ErrorText id={id} role="alert">
      <FiAlertCircle size={14} aria-hidden="true" />
      <span>{message}</span>
    </ErrorText>
  );
};

export default FormError;
