import { GoogleOAuthProvider } from "@react-oauth/google";

const GoogleOAuthBoundary = ({ children }) => (
  <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || ""}>
    {children}
  </GoogleOAuthProvider>
);

export default GoogleOAuthBoundary;
