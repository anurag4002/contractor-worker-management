import styled from "styled-components";
import { Link } from "react-router-dom";

export const PageWrapper = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  background-color: var(--bg);
  color: var(--text);
  font-family: "Inter", system-ui, -apple-system, sans-serif;
  line-height: 1.65;
  width: 100%;
  max-width: 100%;
  overflow-x: hidden;

  @supports (overflow: clip) {
    overflow-x: clip;
  }
`;

export const Container = styled.div`
  max-width: 1240px;
  width: 100%;
  margin: 0 auto;
  padding: 0 24px;
  box-sizing: border-box;

  @media (max-width: 640px) {
    padding: 0 16px;
  }
`;

export const StickyHeader = styled.header`
  position: sticky;
  top: 0;
  z-index: 100;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
`;

export const NavInner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 68px;
  gap: 0.75rem;
  min-width: 0;

  @media (max-width: 480px) {
    min-height: 60px;
    gap: 0.5rem;
  }
`;

export const BrandLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: 12px;
  text-decoration: none;
  min-width: 0;
  flex-shrink: 1;

  &:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 4px;
    border-radius: 8px;
  }
`;

export const LogoIcon = styled.div`
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: #2563eb;
  color: #ffffff;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 1.15rem;
  flex-shrink: 0;
  box-shadow: 0 2px 4px rgba(37, 99, 235, 0.2);
`;

export const LogoText = styled.div`
  min-width: 0;

  span {
    display: block;
    font-size: 1.05rem;
    font-weight: 800;
    color: var(--text);
    letter-spacing: -0.02em;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  small {
    display: block;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--text);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (max-width: 380px) {
    span {
      font-size: 0.95rem;
    }
    small {
      font-size: 0.65rem;
    }
  }
`;

export const NavActions = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;

  @media (max-width: 480px) {
    gap: 6px;
  }
`;

export const BackHomeLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 16px;
  border-radius: 8px;
  background: var(--surface-secondary);
  border: 1px solid var(--border);
  color: var(--text);
  font-size: 0.88rem;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 150ms ease, border-color 150ms ease;

  &:hover {
    background: var(--surface-hover);
    border-color: var(--text-secondary);
  }

  &:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  @media (max-width: 480px) {
    padding: 8px 12px;
    font-size: 0.82rem;
  }
`;

export const HeroBanner = styled.section`
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  padding: 44px 0 36px;

  @media (max-width: 640px) {
    padding: 32px 0 28px;
  }
`;

export const HeroBadge = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: 9999px;
  background: var(--badge-info-bg);
  color: var(--badge-info-fg);
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  margin-bottom: 14px;
`;

export const PageTitle = styled.h1`
  margin: 0 0 12px;
  font-size: clamp(1.75rem, 4vw, 2.5rem);
  font-weight: 800;
  color: var(--text);
  letter-spacing: -0.025em;
  line-height: 1.2;
`;

export const HeroSubtitle = styled.p`
  margin: 0 0 18px;
  max-width: 720px;
  font-size: 1rem;
  color: var(--text);
  line-height: 1.6;
`;

export const MetaRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 20px;
  font-size: 0.86rem;
  color: var(--text);
`;

export const MetaItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;

  strong {
    color: var(--text);
    font-weight: 600;
  }

  a {
    color: var(--link-color);
    text-decoration: none;
    overflow-wrap: anywhere;

    &:hover {
      text-decoration: underline;
    }
  }
`;

export const MainLayout = styled.main`
  padding: 40px 0 64px;

  @media (max-width: 640px) {
    padding: 24px 0 48px;
  }
`;

export const ContentGrid = styled.div`
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 32px;
  align-items: start;

  @media (max-width: 960px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
`;

export const TocAside = styled.aside`
  position: sticky;
  top: 92px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 20px;

  @media (max-width: 960px) {
    position: static;
  }
`;

export const TocTitle = styled.h2`
  margin: 0 0 12px;
  font-size: 0.82rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text);
`;

export const TocList = styled.ol`
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 4px;

  @media (max-width: 960px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px 14px;
  }

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

export const TocLink = styled.a`
  display: block;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--text);
  text-decoration: none;
  transition: background-color 150ms ease, color 150ms ease;

  &:hover {
    background: var(--surface-secondary);
    color: var(--text);
  }

  &:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
`;

export const PolicyArticle = styled.article`
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 36px;
  min-width: 0;

  @media (max-width: 768px) {
    padding: 24px 20px;
  }

  @media (max-width: 480px) {
    padding: 20px 16px;
  }
`;

export const PolicySection = styled.section`
  scroll-margin-top: 90px;
  padding-bottom: 28px;
  margin-bottom: 28px;
  border-bottom: 1px solid var(--border);

  &:last-child {
    padding-bottom: 0;
    margin-bottom: 0;
    border-bottom: none;
  }

  h2 {
    margin: 0 0 12px;
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--text);
    line-height: 1.35;
  }

  h3 {
    margin: 18px 0 8px;
    font-size: 1rem;
    font-weight: 700;
    color: var(--text);
  }

  p {
    margin: 0 0 12px;
    font-size: 0.95rem;
    color: var(--text);

    &:last-child {
      margin-bottom: 0;
    }
  }

  ul {
    margin: 8px 0 14px;
    padding-left: 20px;
    display: grid;
    gap: 8px;

    &:last-child {
      margin-bottom: 0;
    }
  }

  li {
    font-size: 0.94rem;
    color: var(--text);
    line-height: 1.6;

    strong {
      color: var(--text);
      font-weight: 600;
    }
  }

  a {
    color: var(--link-color);
    text-decoration: underline;
    overflow-wrap: anywhere;

    &:hover {
      color: var(--primary-hover);
    }
  }

  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.85em;
    padding: 2px 6px;
    border-radius: 4px;
    background: var(--surface-secondary);
    color: var(--text);
    overflow-wrap: anywhere;
  }
`;

export const CalloutBox = styled.div`
  margin: 14px 0;
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--surface-secondary);
  border-left: 3px solid var(--primary);
  font-size: 0.92rem;
  color: var(--text);

  strong {
    color: var(--text);
    display: block;
    margin-bottom: 4px;
  }

  a {
    color: var(--text);
    font-weight: 600;
    text-decoration: underline;
  }
`;

export const DataTableWrapper = styled.div`
  margin: 14px 0;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  border: 1px solid var(--border);
  border-radius: 10px;
  max-width: 100%;

  &:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  table {
    width: 100%;
    min-width: 600px;
    border-collapse: collapse;
    font-size: 0.88rem;
    text-align: left;
  }

  th:first-child,
  td:first-child {
    min-width: 165px;
  }

  th {
    background: var(--surface-secondary);
    color: var(--text);
    font-weight: 700;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
  }

  td {
    padding: 10px 14px;
    color: var(--text);
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }

  tr:last-child td {
    border-bottom: none;
  }
`;

export const PolicyFooter = styled.footer`
  background: var(--surface);
  border-top: 1px solid var(--border);
  padding: 24px 0;
`;

export const PolicyFooterInner = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  font-size: 0.85rem;
  color: var(--text);
`;

export const FooterLinks = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;

  a {
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    padding: 0.35rem 0.25rem;
    color: var(--text);
    text-decoration: none;
    font-weight: 500;

    @media (max-width: 768px) {
      min-height: 44px;
    }

    &:hover {
      color: var(--link-color);
      text-decoration: underline;
    }
  }
`;
