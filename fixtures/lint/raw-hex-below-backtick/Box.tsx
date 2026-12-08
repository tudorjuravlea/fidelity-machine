// lint-negative: raw-hex-below-backtick. The planted fault is the colour in the styled template,
// below a regular expression that holds one backtick: a stray quote character hides nothing.
import styled from "styled-components";

export const parts = (text: string) => text.split(/`/);

export const Box = styled.div`
  color: #0e5a36;
`;
