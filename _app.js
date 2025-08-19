import "@/styles/globals.css";
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { useRouter } from "next/router";
import { useEffect, useState, useRef } from "react";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { getApiBaseUrl } from "../config";
import { dataAccess } from "../utils/dataAccess";
import { initializeDatabase } from "../utils/offlineDb";

// Preloader Component
function Preloader() {
  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      background: 'linear-gradient(380deg, #1FA8DC 0%, #FEB954 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999
    }}>
      <img 
        src="/logo.png" 
        alt="TopPhysics Logo" 
        style={{
          width: '150px',
          height: '150px',
          objectFit: 'cover',
          background: 'transparent'
        }}
      />
    </div>
  );
}

function isTokenExpired(token) {
  if (!token) return true;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    if (!payload.exp) return true;
    // Check if token expires in the next 5 minutes (grace period)
    const currentTime = Date.now() / 1000;
    const timeUntilExpiry = payload.exp - currentTime;
    return timeUntilExpiry <= 300; // 5 minutes grace period
  } catch {
    return true;
  }
}

// Function to check if a route is valid (not a 404 or invalid page)
function isValidRoute(pathname, asPath) {
  // Check if this is a 404 page
  if (pathname === '/404') return false;
  
  // Check if the path contains 404
  if (asPath && asPath.includes('404')) return false;
  
  // Check if this looks like an invalid route (e.g., random strings)
  // Valid routes typically have specific patterns
  const validRoutePatterns = [
    '/', '/dashboard', '/scan_automatic', '/all_students', '/add_student',
    '/edit_student', '/delete_student', '/student_info', '/session_info',
    '/reset_data', '/history', '/all_assistants', '/add_assistant',
    '/edit_assistant', '/delete_assistant', '/edit_my_profile',
    '/manage_assistants', '/qr_generator', '/contact_developer'
  ];
  
  // If it's a valid route pattern, it's valid
  if (validRoutePatterns.includes(pathname)) return true;
  
  // If it's an API route, it's valid
  if (pathname.startsWith('/api/')) return true;
  
  // If it's a dynamic route (contains [id]), it's valid
  if (pathname.includes('[') && pathname.includes(']')) return true;
  
  // Otherwise, it's likely an invalid route
  return false;
}

function getTokenExpiryTime(token) {
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.exp ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function RedirectToLogin() {
  const router = useRouter();
  useEffect(() => {
    // Check if session expired
            const sessionExpired = sessionStorage.getItem("session_expired");
        if (sessionExpired === "1") {
          // Show alert for expired session - REMOVED
          // alert("Your session has expired. Please log in again to continue.");
          sessionStorage.removeItem("session_expired");
        }
    
    // Always redirect to login page immediately
    console.log("🔒 Redirecting to login page");
    router.replace("/");
  }, [router]);
  
  // Show a brief loading message while redirecting
  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      background: 'linear-gradient(380deg, #1FA8DC 0%, #FEB954 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999
    }}>
      <div style={{ textAlign: 'center', color: 'white' }}>
        <img 
          src="/logo.png" 
          alt="TopPhysics Logo" 
          style={{
            width: '100px',
            height: '100px',
            objectFit: 'cover',
            background: 'transparent',
            marginBottom: '20px'
          }}
        />
        <p style={{ fontSize: '18px', margin: 0 }}>Redirecting to login...</p>
      </div>
    </div>
  );
}

export default function App({ Component, pageProps }) {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showExpiryWarning, setShowExpiryWarning] = useState(false);
  const [timeUntilExpiry, setTimeUntilExpiry] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [syncInitialized, setSyncInitialized] = useState(false);
  const [isPageVisible, setIsPageVisible] = useState(true);

  useEffect(() => {
  if (typeof window !== "undefined") {
    initializeDatabase()
      .then(() => console.log("✅ Offline DB ready in _app"))
      .catch(err => console.error("❌ Failed to init Offline DB", err));
  }
}, []);

  // Define public pages consistently throughout the component
  const publicPages = ["/", "/404", "/contact_developer"];

  // FIXED: Add Page Visibility API support for mobile devices
  useEffect(() => {
    const handleVisibilityChange = () => {
      const isVisible = !document.hidden;
      setIsPageVisible(isVisible);
      
      if (isVisible) {
        console.log("📱 Page became visible - checking token status");
        // Force token check when page becomes visible
        const token = sessionStorage.getItem("token");
        if (token && isAuthenticated) {
          checkTokenImmediately();
        }
      } else {
        console.log("📱 Page became hidden - pausing timers");
      }
    };

    // Listen for visibility changes
    document.addEventListener("visibilitychange", handleVisibilityChange);
    
    // Also listen for focus/blur events for mobile
    window.addEventListener("focus", () => setIsPageVisible(true));
    window.addEventListener("blur", () => setIsPageVisible(false));

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", () => setIsPageVisible(true));
      window.removeEventListener("blur", () => setIsPageVisible(false));
    };
  }, [isAuthenticated]);

  // FIXED: Auto-logout timer that doesn't get recreated on every token check
  useEffect(() => {
    let autoLogoutTimer;
    let messageDismissTimer;

    if (showExpiryWarning && timeUntilExpiry > 0) {
      // Auto-dismiss warning message after 5 seconds
      messageDismissTimer = setTimeout(() => {
        setShowExpiryWarning(false);
      }, 5000); // 5 seconds

      // Auto-logout when token expires
      autoLogoutTimer = setTimeout(() => {
        // FIXED: Check if page is visible before auto-logout
        if (document.visibilityState === 'visible' && isPageVisible) {
          sessionStorage.removeItem("token");
          sessionStorage.setItem("session_expired", "1");
          
          // Save current page before redirecting
          const currentPath = router.pathname + (router.asPath !== router.pathname ? router.asPath.replace(router.pathname, '') : '');
          if (!publicPages.includes(router.pathname)) {
            sessionStorage.setItem("redirectAfterLogin", currentPath);
            console.log(`🔒 Auto-logout: Token expired, saving redirect URL: ${currentPath}`);
          }
          
          window.location.href = "/";
        }
      }, timeUntilExpiry * 1000); // Logout when countdown reaches 00:00
    }

    return () => {
      if (autoLogoutTimer) {
        clearTimeout(autoLogoutTimer);
      }
      if (messageDismissTimer) {
        clearTimeout(messageDismissTimer);
      }

    };
  }, [showExpiryWarning, timeUntilExpiry, isPageVisible, router.pathname, router.asPath, publicPages]);

  // FIXED: Function to check token immediately (for mobile visibility changes)
  const checkTokenImmediately = () => {
    const token = sessionStorage.getItem("token");
    if (!token) return;
    
    try {
      const payload = JSON.parse(atob(token.split(".")[1]));
      if (!payload.exp) return;
      
      const currentTime = Date.now() / 1000;
      const timeLeft = payload.exp - currentTime;
      
      if (timeLeft <= 0) {
        // Token expired while page was hidden
        console.log("⏰ Token expired while page was hidden - redirecting to login");
        sessionStorage.removeItem("token");
        sessionStorage.setItem("session_expired", "1");
        setIsAuthenticated(false);
        setShowExpiryWarning(false);
        setTimeUntilExpiry(0);
        router.push("/");
      } else {
        // Update expiry warning if needed
        setTimeUntilExpiry(timeLeft);
        if (timeLeft <= 120 && timeLeft > 0) {
          setShowExpiryWarning(true);
        } else {
          setShowExpiryWarning(false);
        }
      }
    } catch (error) {
      console.error("Error checking token immediately:", error);
    }
  };

  useEffect(() => {
    // Handle initial page load - if someone directly accesses a protected URL
    const token = sessionStorage.getItem("token");
    const currentPath = router.pathname + (router.asPath !== router.pathname ? router.asPath.replace(router.pathname, '') : '');
    
    console.log(`🚀 Initial load check: path=${router.pathname}, token=${!!token}, isPublic=${publicPages.includes(router.pathname)}`);
    
    if (!token && !publicPages.includes(router.pathname)) {
      // Check if this is a valid route (not a 404 or invalid page)
      const isRouteValid = isValidRoute(router.pathname, router.asPath);
      
      if (isRouteValid) {
        // For dashboard, show warning but don't save as redirect since it's the default after login
        if (currentPath === '/dashboard') {
          sessionStorage.setItem("dashboardAccessAttempted", "1");
          console.log(`🔒 Initial load - Dashboard requested, saving flag for warning message (not for redirect)`);
        } else {
          sessionStorage.setItem("redirectAfterLogin", currentPath);
          console.log(`🔒 Initial load - No token found, saving redirect URL: ${currentPath}`);
        }
      } else {
        console.log(`🔒 Initial load - Invalid route detected, not saving redirect URL`);
      }
      
      // Immediately set authentication state to trigger redirect
      setIsAuthenticated(false);
      setAuthChecked(true);
      setIsLoading(false);
    }
  }, [router.pathname, router.asPath, publicPages]);

  useEffect(() => {
    const checkToken = () => {
      const token = sessionStorage.getItem("token");
      const currentPath = router.pathname + (router.asPath !== router.pathname ? router.asPath.replace(router.pathname, '') : '');
      
      console.log(`🔍 Checking token: path=${router.pathname}, token=${!!token}, isPublic=${publicPages.includes(router.pathname)}`);
      
      // Add more robust token validation
      if (!token) {
        console.log(`❌ No token found, setting unauthenticated`);
        setIsAuthenticated(false);
        setShowExpiryWarning(false);
        if (!publicPages.includes(router.pathname)) {
          // Check if this is a valid route (not a 404 or invalid page)
          const isRouteValid = isValidRoute(router.pathname, router.asPath);
          
          if (isRouteValid) {
            // For dashboard, show warning but don't save as redirect since it's the default after login
            if (currentPath === '/dashboard') {
              sessionStorage.setItem("dashboardAccessAttempted", "1");
              console.log(`🔒 Dashboard requested, saving flag for warning message (not for redirect)`);
            } else {
              sessionStorage.setItem("redirectAfterLogin", currentPath);
              console.log(`🔒 No token found, saving redirect URL: ${currentPath}`);
            }
          } else {
            console.log(`🔒 Invalid route detected, not saving redirect URL`);
          }
          
          // Force immediate redirect for direct URL access
          if (router.pathname !== "/") {
            console.log(`🔒 Forcing immediate redirect to login page`);
            router.replace("/");
          }
        }
        setAuthChecked(true);
        setIsLoading(false);
        return;
      }

      // More robust token expiry check
      try {
        const payload = JSON.parse(atob(token.split(".")[1]));
        if (!payload.exp) {
          throw new Error("No expiry in token");
        }
        
        const currentTime = Date.now() / 1000;
        const timeUntilExpiry = payload.exp - currentTime;
        
        console.log(`⏰ Token expires in: ${timeUntilExpiry} seconds`);
        
        // Check if token is expired (with 1-minute grace period for 5-minute sessions)
        if (timeUntilExpiry <= 60) {
          console.log(`❌ Token expired, setting unauthenticated`);
          setIsAuthenticated(false);
          setShowExpiryWarning(false);
          sessionStorage.removeItem("token");
          
          // Save the current page URL for redirect after login in sessionStorage
          if (!publicPages.includes(router.pathname)) {
                      // Check if this is a valid route (not a 404 or invalid page)
          const isRouteValid = isValidRoute(router.pathname, router.asPath);
          
          if (isRouteValid) {
            // For dashboard, show warning but don't save as redirect since it's the default after login
            if (currentPath === '/dashboard') {
              sessionStorage.setItem("dashboardAccessAttempted", "1");
              console.log(`🔒 Dashboard requested after token expired, saving flag for warning message (not for redirect)`);
            } else {
              sessionStorage.setItem("redirectAfterLogin", currentPath);
              console.log(`🔒 Token expired, saving redirect URL: ${currentPath}`);
            }
          } else {
            console.log(`🔒 Token expired on invalid route, not saving redirect URL`);
          }
          }
          
          // Only set session_expired for actual expired sessions, not for direct URL access
          if (publicPages.includes(router.pathname)) {
            // User is on login page, this is an actual expired session
            sessionStorage.setItem("session_expired", "1");
          }
          
          setAuthChecked(true);
          setIsLoading(false);
          return;
        }

        // Check if token will expire soon (within 2 minutes for 5-minute sessions)
        const twoMinutes = 2 * 60; // 2 minutes in seconds
        
        if (timeUntilExpiry <= twoMinutes && timeUntilExpiry > 60) {
          setShowExpiryWarning(true);
          setTimeUntilExpiry(timeUntilExpiry);
        } else {
          setShowExpiryWarning(false);
          setTimeUntilExpiry(0);
        }

        // Token is valid
        console.log(`✅ Token is valid, setting authenticated`);
        setIsAuthenticated(true);
        setAuthChecked(true);
        setIsLoading(false);
        
        // Initialize data access ONLY for authenticated users with valid tokens
        if (!syncInitialized && isAuthenticated && !publicPages.includes(router.pathname)) {
          // Small delay to ensure authentication state is stable
          setTimeout(() => {
            if (isAuthenticated && !syncInitialized) {
              // Initialize data access instead of sync manager
              console.log('✅ Data access initialized in _app');
              setSyncInitialized(true);
            }
          }, 100);
        }
      } catch (error) {
        console.error("Token validation error:", error);
        // Don't immediately invalidate token on parse errors
        // Only invalidate if it's clearly a malformed token
        if (error.message.includes("Invalid token") || error.message.includes("Unexpected token")) {
          console.log(`❌ Malformed token, setting unauthenticated`);
          setIsAuthenticated(false);
          setShowExpiryWarning(false);
          sessionStorage.removeItem("token");
          // Only set session_expired for actual expired sessions, not for malformed tokens
          if (publicPages.includes(router.pathname)) {
            // User is on login page, this is an actual expired session
            sessionStorage.setItem("session_expired", "1");
          }
          if (!publicPages.includes(router.pathname)) {
            // Check if this is a valid route (not a 404 or invalid page)
            const isRouteValid = isValidRoute(router.pathname, router.asPath);
            
            if (isRouteValid) {
              // For dashboard, show warning but don't save as redirect since it's the default after login
              if (currentPath === '/dashboard') {
                sessionStorage.setItem("dashboardAccessAttempted", "1");
                console.log(`🔒 Dashboard requested with invalid token, saving flag for warning message (not for redirect)`);
              } else {
                sessionStorage.setItem("redirectAfterLogin", currentPath);
                console.log(`🔒 Invalid token, saving redirect URL: ${currentPath}`);
              }
            } else {
              console.log(`🔒 Invalid token on invalid route, not saving redirect URL`);
            }
          }
        } else {
          // For other errors, assume token might be valid
          console.log(`⚠️ Token parse error, assuming valid: ${error.message}`);
          setIsAuthenticated(true);
          setShowExpiryWarning(false);
        }
        setAuthChecked(true);
        setIsLoading(false);
      }
    };

    // Immediate check for faster authentication
    checkToken();

    // Reduce delay for faster authentication check
    const timer = setTimeout(() => {
      checkToken();
    }, 500); // Reduced from 2000ms to 500ms

          // Add a retry mechanism for race conditions
    const retryTimer = setTimeout(() => {
      if (!authChecked) {
        console.log("Retrying token check...");
        checkToken();
      }
    }, 2000); // Reduced from 4000ms to 2000ms

    router.events.on("routeChangeStart", () => {
      setIsLoading(true);
    });
    
    router.events.on("routeChangeComplete", () => {
      setIsLoading(false);
      
      // Clean up redirectAfterLogin if user successfully reached a protected page
      const token = sessionStorage.getItem("token");
      const redirectPath = sessionStorage.getItem("redirectAfterLogin");
      if (token && redirectPath && router.pathname !== "/") {
        // Check if we're on the intended page or a different protected page
        if (router.asPath === redirectPath || router.pathname !== "/") {
          sessionStorage.removeItem("redirectAfterLogin");
          console.log(`✅ User reached protected page, cleaned up redirect URL`);
        }
      }
      
      // FIXED: Only destroy sync manager when actually navigating to public pages, not on page reload
      const isPublicPage = publicPages.includes(router.pathname);
      const wasPublicPage = publicPages.includes(router.asPath);
      
      // Only destroy if we're going FROM a protected page TO a public page
      if (isPublicPage && !wasPublicPage && syncInitialized) {
        console.log("🔄 Navigating to public page, destroying sync manager");
        dataAccess.destroy();
        setSyncInitialized(false);
      }
    });

    // Add route change listener to catch manual navigation to protected pages
    router.events.on("routeChangeStart", (url) => {
      const token = sessionStorage.getItem("token");
      
      // If user is trying to access a protected page without token, save the URL and redirect
      if (!token && !publicPages.includes(url)) {
        // Check if this is a valid route or an invalid one
        const isRouteValid = isValidRoute(url, url);
        
        if (isRouteValid) {
          // For dashboard, show warning but don't save as redirect since it's the default after login
          if (url === '/dashboard') {
            sessionStorage.setItem("dashboardAccessAttempted", "1");
            console.log(`🔒 Dashboard route change detected, saving flag for warning message (not for redirect)`);
          } else {
            const fullUrl = url + (router.asPath !== url ? router.asPath.replace(url, '') : '');
            sessionStorage.setItem("redirectAfterLogin", fullUrl);
            console.log(`🔒 Route change detected, saving redirect URL: ${fullUrl}`);
          }
          
          // Force immediate redirect to login page
          console.log(`🔒 Unauthorized access detected, redirecting to login`);
          router.replace("/");
        } else {
          // For invalid routes, just redirect to login without saving the invalid URL
          console.log(`🔒 Invalid route detected, redirecting to login`);
          router.replace("/");
        }
      }
    });
    
    // Check token every 30 seconds for better responsiveness with 5-minute sessions
    const interval = setInterval(() => {
      if (!isLoading && authChecked && isAuthenticated) {
        // FIXED: Only recheck if user is actually authenticated to prevent unnecessary state changes
        console.log("🔄 Periodic token check for authenticated user");
        checkToken();
      }
    }, 30000); // Check every 30 seconds

    // FIXED: Add more frequent checks for mobile devices (every 10 seconds)
    const mobileInterval = setInterval(() => {
      if (!isLoading && authChecked && isAuthenticated && isPageVisible) {
        // More frequent checks when page is visible (mobile optimization)
        const token = sessionStorage.getItem("token");
        if (token) {
          try {
            const payload = JSON.parse(atob(token.split(".")[1]));
            if (payload.exp) {
              const currentTime = Date.now() / 1000;
              const timeLeft = payload.exp - currentTime;
              
              // Update expiry warning if needed
              if (timeLeft <= 120 && timeLeft > 0) {
                setShowExpiryWarning(true);
                setTimeUntilExpiry(timeLeft);
              } else if (timeLeft <= 0) {
                // Token expired
                console.log("⏰ Token expired during mobile check - redirecting to login");
                sessionStorage.removeItem("token");
                sessionStorage.setItem("session_expired", "1");
                setIsAuthenticated(false);
                setShowExpiryWarning(false);
                setTimeUntilExpiry(0);
                router.push("/");
              }
            }
          } catch (error) {
            console.error("Error during mobile token check:", error);
          }
        }
      }
    }, 10000); // Check every 10 seconds for mobile
    
    return () => {
      clearTimeout(timer);
      clearTimeout(retryTimer);
      router.events.off("routeChangeStart", checkToken);
      router.events.off("routeChangeComplete", checkToken);
      clearInterval(interval);
      clearInterval(mobileInterval); // Clear the new mobile interval
      
      // Cleanup data access when component unmounts or user goes to public pages
      if (syncInitialized) {
        dataAccess.destroy();
        setSyncInitialized(false);
      }
    };
  }, [router, isLoading, authChecked, syncInitialized, isAuthenticated, isPageVisible]);

  if (!authChecked || isLoading) {
    // FIXED: Don't redirect during loading - just show preloader
    console.log(`⏳ Loading state: authChecked=${authChecked}, isLoading=${isLoading}, isAuthenticated=${isAuthenticated}`);
    return <Preloader />;
  }
  
  // FIXED: More robust authentication check with fallback
  if (!isAuthenticated && !publicPages.includes(router.pathname)) {
    // Double-check: if we have a token, we should be authenticated
    const token = sessionStorage.getItem("token");
    if (token) {
      console.log(`🔄 Token exists but isAuthenticated is false, checking token again...`);
      
      // Force a token check to fix the state
      setTimeout(() => {
        const currentToken = sessionStorage.getItem("token");
        if (currentToken) {
          try {
            const payload = JSON.parse(atob(currentToken.split(".")[1]));
            if (payload.exp && payload.exp > Date.now() / 1000) {
              console.log(`✅ Token is actually valid, fixing authentication state`);
              setIsAuthenticated(true);
              setAuthChecked(true);
              return;
            }
          } catch (e) {
            console.log(`❌ Token validation failed: ${e.message}`);
          }
        }
      }, 100);
      
      // Show preloader while we fix the state
      return <Preloader />;
    }
    
    const redirectPath = sessionStorage.getItem("redirectAfterLogin");
    console.log(`🔒 Authentication required for: ${router.pathname}`);
    console.log(`🔒 Redirect path saved: ${redirectPath}`);
    console.log(`🔒 Current auth state: authChecked=${authChecked}, isAuthenticated=${isAuthenticated}`);
    
    // Force immediate redirect for any unauthorized access
    if (router.pathname !== "/") {
      console.log(`🔒 Forcing immediate redirect to login page`);
      router.replace("/");
    }
    
    return <RedirectToLogin />;
  }

  // Only show Header/Footer if not on login page, 404 page, or contact developer page (when not authenticated)
  if (router.pathname === "/" || router.pathname === "/404" || (router.pathname === "/contact_developer" && !isAuthenticated)) {
    return (
      <MantineProvider>
        <Component {...pageProps} />
      </MantineProvider>
    );
  }

  return (
    <MantineProvider>
      {showExpiryWarning && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          backgroundColor: '#ff6b6b',
          color: 'white',
          padding: '10px',
          textAlign: 'center',
          zIndex: 9999,
          fontWeight: 'bold'
        }}>
          ⚠️ Your session will expire soon. Please save your work and log in again.
        </div>
      )}
      

      <div style={{ position: 'relative', minHeight: '100vh' }}>
      <Header />
      <Component {...pageProps} />
      <Footer />
      </div>
    </MantineProvider>
  );
}