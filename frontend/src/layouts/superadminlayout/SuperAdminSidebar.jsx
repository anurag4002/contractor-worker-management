import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";

import superadminSidebarData from "./Sidebar.data.json";

import {
  FiHome,
  FiUsers,
  FiCreditCard,
  FiDollarSign,
  FiAlertCircle,
  FiBox,
  FiLogOut,
  FiX,
} from "react-icons/fi";

import {
  SidebarContainer,
  TopSection,
  LogoSection,
  LogoIcon,
  LogoText,
  CloseButton,
  Menu,
  MenuItem,
  MenuButton,
  BottomSection,
  UserCard,
  Avatar,
  UserInfo,
  LogoutButton,
  LogoutConfirm,
  LogoutConfirmOverlay,
  LogoutConfirmCard,
  LogoutConfirmTitle,
  LogoutConfirmText,
  LogoutConfirmActions,
  LogoutConfirmBtn,
  LogoutCancelBtn,
  SidebarBackdrop,
} from "./SuperAdminLayout.style";

import { useAuth } from "../../context/AuthContext";

const iconMap = {
  FiHome,
  FiUsers,
  FiCreditCard,
  FiDollarSign,
  FiAlertCircle,
  FiBox,
  FiLogOut,
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SuperAdminSidebar = ({ sidebarOpen, isMobile, toggleRef, onClose }) => {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const sidebarRef = useRef(null);
  const closeBtnRef = useRef(null);
  const logoutBtnRef = useRef(null);
  const cancelBtnRef = useRef(null);
  const logoutConfirmCardRef = useRef(null);
  const restoreFocusRafRef = useRef(null);

  const handleDrawerClose = useCallback(
    (restoreFocus = true) => {
      if (onClose) onClose();
      if (restoreFocus && isMobile) {
        if (restoreFocusRafRef.current) {
          cancelAnimationFrame(restoreFocusRafRef.current);
        }
        restoreFocusRafRef.current = requestAnimationFrame(() => {
          restoreFocusRafRef.current = null;
          toggleRef?.current?.focus();
        });
      }
    },
    [isMobile, onClose, toggleRef]
  );

  useEffect(
    () => () => {
      if (restoreFocusRafRef.current) {
        cancelAnimationFrame(restoreFocusRafRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!isMobile || !sidebarOpen) return undefined;
    if (restoreFocusRafRef.current) {
      cancelAnimationFrame(restoreFocusRafRef.current);
      restoreFocusRafRef.current = null;
    }
    closeBtnRef.current?.focus();
    return undefined;
  }, [isMobile, sidebarOpen]);

  useEffect(() => {
    if (!isMobile || !sidebarOpen || showLogoutConfirm) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleDrawerClose(true);
        return;
      }
      if (e.key !== "Tab" || !sidebarRef.current) return;
      const focusables = Array.from(
        sidebarRef.current.querySelectorAll(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobile, sidebarOpen, showLogoutConfirm, handleDrawerClose]);

  const handleLogoutClick = () => {
    setShowLogoutConfirm(true);
  };

  const handleLogoutConfirm = async () => {
    setShowLogoutConfirm(false);
    try {
      await logout();
      navigate("/super-admin/login", { replace: true });
    } catch (err) {
      console.error(err);
    }
  };

  const handleLogoutCancel = useCallback(() => {
    setShowLogoutConfirm(false);
    requestAnimationFrame(() => {
      logoutBtnRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!showLogoutConfirm) return undefined;
    const rafId = requestAnimationFrame(() => {
      cancelBtnRef.current?.focus();
    });
    const handleConfirmKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        handleLogoutCancel();
        return;
      }
      if (e.key !== "Tab" || !logoutConfirmCardRef.current) return;
      const focusables = Array.from(
        logoutConfirmCardRef.current.querySelectorAll(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleConfirmKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", handleConfirmKeyDown);
    };
  }, [showLogoutConfirm, handleLogoutCancel]);

  return (
    <>
      <SidebarContainer
        ref={sidebarRef}
        id="super-admin-sidebar"
        $sidebarOpen={sidebarOpen}
        aria-hidden={isMobile && !sidebarOpen ? "true" : undefined}
        inert={isMobile && !sidebarOpen}
        role={isMobile && sidebarOpen ? "dialog" : undefined}
        aria-modal={isMobile && sidebarOpen ? "true" : undefined}
        aria-label={isMobile && sidebarOpen ? "Super Admin navigation" : undefined}
      >
        <TopSection>
          <LogoSection>
            <LogoIcon>S</LogoIcon>
            <LogoText $sidebarOpen={sidebarOpen}>
              <h2>Super Admin</h2>
              <p>Platform Console</p>
            </LogoText>
            <CloseButton
              ref={closeBtnRef}
              type="button"
              aria-label="Close navigation menu"
              onClick={() => handleDrawerClose(true)}
            >
              <FiX />
            </CloseButton>
          </LogoSection>

          <Menu>
            {superadminSidebarData.menu.map((item) => {
              const Icon = iconMap[item.icon];

              return (
                <MenuItem key={item.id}>
                  <NavLink
                    to={item.path}
                    aria-label={item.title}
                    style={{
                      textDecoration: "none",
                      display: "block",
                    }}
                    onClick={() => {
                      if (isMobile) {
                        handleDrawerClose(false);
                      }
                    }}
                  >
                    {({ isActive }) => (
                      <MenuButton
                        as="span"
                        $active={isActive}
                        $sidebarOpen={sidebarOpen}
                      >
                        <Icon />
                        <span>{item.title}</span>
                      </MenuButton>
                    )}
                  </NavLink>
                </MenuItem>
              );
            })}
          </Menu>
        </TopSection>

        <BottomSection>
          <UserCard>
            <Avatar>S</Avatar>
            <UserInfo $sidebarOpen={sidebarOpen}>
              <h4>Super Admin</h4>
              <p>Platform Administrator</p>
            </UserInfo>
          </UserCard>

          {sidebarOpen && (
            <>
              <LogoutButton
                ref={logoutBtnRef}
                type="button"
                onClick={handleLogoutClick}
              >
                <FiLogOut />
                Logout
              </LogoutButton>

              {showLogoutConfirm && (
                <LogoutConfirm>
                  <LogoutConfirmOverlay onClick={handleLogoutCancel} />
                  <LogoutConfirmCard
                    ref={logoutConfirmCardRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="super-admin-logout-confirm-title"
                  >
                    <LogoutConfirmTitle id="super-admin-logout-confirm-title">
                      Confirm Logout
                    </LogoutConfirmTitle>
                    <LogoutConfirmText>
                      Are you sure you want to log out?
                    </LogoutConfirmText>
                    <LogoutConfirmActions>
                      <LogoutCancelBtn
                        ref={cancelBtnRef}
                        type="button"
                        onClick={handleLogoutCancel}
                      >
                        Cancel
                      </LogoutCancelBtn>
                      <LogoutConfirmBtn type="button" onClick={handleLogoutConfirm}>
                        Logout
                      </LogoutConfirmBtn>
                    </LogoutConfirmActions>
                  </LogoutConfirmCard>
                </LogoutConfirm>
              )}
            </>
          )}
        </BottomSection>
      </SidebarContainer>

      {isMobile && sidebarOpen && (
        <SidebarBackdrop onClick={() => handleDrawerClose(true)} />
      )}
    </>
  );
};

export default SuperAdminSidebar;
