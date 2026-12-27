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
  AlertBanner,
  Footer,
} from "./passwordRecovery.style";

export const SuccessMessage = styled(AlertBanner).attrs({
  $variant: "success",
})`
  margin-bottom: 1.25rem;
  text-align: center;
`;

export const ErrorMessage = styled(AlertBanner).attrs({
  $variant: "danger",
})`
  margin-bottom: 1rem;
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
  Footer,
};
