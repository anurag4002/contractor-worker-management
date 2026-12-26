import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const SITE_ORIGIN = "https://contractor-worker-management.vercel.app";

const ROUTE_SEO = {
  "/": {
    title: "Contractor Worker Management System",
    description:
      "Manage construction workers, attendance, payroll, salaries and project sites in one contractor management dashboard.",
    robots: "index, follow",
    canonical: `${SITE_ORIGIN}/`,
  },
  "/privacy-policy": {
    title: "Privacy Policy | Contractor Worker Management System",
    description:
      "Privacy Policy for the Contractor Worker Management System explaining how account, Google OAuth, worker, attendance, payroll, and subscription data are handled.",
    robots: "index, follow",
    canonical: `${SITE_ORIGIN}/privacy-policy`,
  },
  "/pricing": {
    title: "Pricing | Contractor Worker Management System",
    description:
      "View monthly and annual subscription plans for the Contractor Worker Management System with a 7-day free trial.",
    robots: "index, follow",
    canonical: `${SITE_ORIGIN}/pricing`,
  },
  "/login": {
    title: "Sign In | Contractor Worker Management System",
    description:
      "Sign in to your Contractor Worker Management System workspace to manage workers, attendance, sites, and payroll.",
    robots: "noindex, follow",
    canonical: `${SITE_ORIGIN}/login`,
  },
  "/register": {
    title: "Create Account | Contractor Worker Management System",
    description:
      "Register your contractor organization and start managing workers, site attendance, and payroll.",
    robots: "noindex, follow",
    canonical: `${SITE_ORIGIN}/register`,
  },
};

const upsertMeta = (name, content, attr = "name") => {
  let tag = document.querySelector(`meta[${attr}="${name}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attr, name);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
};

const RouteSeoManager = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const config = ROUTE_SEO[pathname];
    const title = config?.title || "Contractor Worker Management System";
    const description =
      config?.description ||
      "Contractor Worker Management System workspace for managing workers, attendance, sites, and payroll.";
    const robots = config?.robots || "noindex, nofollow";

    document.title = title;
    upsertMeta("description", description);
    upsertMeta("robots", robots);

    let canonicalTag = document.querySelector('link[rel="canonical"]');
    if (config?.canonical) {
      if (!canonicalTag) {
        canonicalTag = document.createElement("link");
        canonicalTag.setAttribute("rel", "canonical");
        document.head.appendChild(canonicalTag);
      }
      canonicalTag.setAttribute("href", config.canonical);
    } else if (canonicalTag && canonicalTag.parentNode) {
      canonicalTag.parentNode.removeChild(canonicalTag);
    }
  }, [pathname]);

  return null;
};

export default RouteSeoManager;
