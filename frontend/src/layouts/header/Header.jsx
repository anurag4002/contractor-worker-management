import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FiMenu, FiBell, FiSettings, FiChevronDown, FiSun, FiMoon,
} from "react-icons/fi";

import NotificationDropdown from "./NotificationDropdown";
import ProfileDropdown from "./ProfileDropdown";
import GlobalSearch from "../../components/search/GlobalSearch";
import useNotification from "../../hooks/useNotification";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

import {
  HeaderContainer, LeftSection, MenuButton,
  RightSection, IconButton, NotificationBadge, UserProfile,
  Avatar, UserInfo, ThemeToggle,
} from "./Header.style";

const Header = ({ toggleSidebar }) => {
  const navigate = useNavigate();
  const notificationRef = useRef(null);
  const profileRef = useRef(null);

  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const { theme, toggleTheme } = useTheme();

  const { unreadCount, startPolling, stopPolling } = useNotification();
  const { user } = useAuth();

  useEffect(() => {
    startPolling();
    return () => stopPolling();
  }, []);

  const toggleNotification = () => {
    setShowNotifications((prev) => !prev);
    setShowProfile(false);
  };

  const toggleProfile = () => {
    setShowProfile((prev) => !prev);
    setShowNotifications(false);
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target)
      ) {
        setShowNotifications(false);
      }
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target)
      ) {
        setShowProfile(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <HeaderContainer>
      <LeftSection>
        <MenuButton
          type="button"
          onClick={toggleSidebar}
          aria-label="Toggle navigation sidebar"
          title="Toggle navigation sidebar"
        >
          <FiMenu aria-hidden="true" />
        </MenuButton>
        <GlobalSearch />
      </LeftSection>

      <RightSection>
        {/* Theme Toggle */}
        <ThemeToggle onClick={toggleTheme} aria-label="Toggle theme" title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}>
          {theme === "light" ? <FiMoon /> : <FiSun />}
        </ThemeToggle>

        {/* Notification Bell */}
        <div ref={notificationRef} style={{ position: "relative" }}>
          <IconButton onClick={toggleNotification} aria-label="Notifications">
            <FiBell />
            {unreadCount > 0 && (
              <NotificationBadge>
                {unreadCount > 99 ? "99+" : unreadCount}
              </NotificationBadge>
            )}
          </IconButton>
          {showNotifications && (
            <NotificationDropdown onClose={() => setShowNotifications(false)} />
          )}
        </div>

        <IconButton
          type="button"
          onClick={() => navigate("/settings")}
          aria-label="Settings"
          title="Settings"
        >
          <FiSettings aria-hidden="true" />
        </IconButton>

        {/* Profile */}
        <div ref={profileRef} style={{ position: "relative" }}>
          <UserProfile
            type="button"
            onClick={toggleProfile}
            aria-label="User profile menu"
            aria-expanded={showProfile}
          >
            <Avatar>
              {user?.fullName ? user.fullName.charAt(0).toUpperCase() : "U"}
            </Avatar>
            <UserInfo>
              <h4>{user?.fullName || user?.email || "User"}</h4>
              <p>{typeof user?.role === "object" ? user.role.name : (user?.role || "—")}</p>
            </UserInfo>
            <FiChevronDown />
          </UserProfile>
          {showProfile && <ProfileDropdown />}
        </div>
      </RightSection>
    </HeaderContainer>
  );
};

export default Header;