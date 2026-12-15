"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Droplets } from "lucide-react";
import { HelpCircle } from "lucide-react";
import { Send } from "lucide-react";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth-nextauth";
import LoadingSpinner from "../../components/LoadingSpinner";
import Link from "next/link";
import { dashboardFeedbackStyles } from "@/lib/tailwind";
import { formatBuildDimensions } from "@/lib/irrigation/builds";

interface DashboardBuild {
  id: string;
  widthFeet: number;
  lengthFeet: number;
  updatedAt: string;
}

interface DashboardPost {
  id: string;
  title: string;
  slug: string;
  publishedDate: string;
  authorId?: string;
  authorEmail?: string;
}

// Renders the Dashboard Page page and its page-specific behavior.
export default function DashboardPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteCooldown, setDeleteCooldown] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [myPosts, setMyPosts] = useState<DashboardPost[]>([]);
  const [myPostsLoading, setMyPostsLoading] = useState(true);
  const [myPostsError, setMyPostsError] = useState("");
  const [myBuilds, setMyBuilds] = useState<DashboardBuild[]>([]);
  const [myBuildsLoading, setMyBuildsLoading] = useState(true);
  const [myBuildsError, setMyBuildsError] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackStatus, setFeedbackStatus] = useState("");
  const [feedbackError, setFeedbackError] = useState("");
  const [isSendingFeedback, setIsSendingFeedback] = useState(false);
  const [feedbackCooldown, setFeedbackCooldown] = useState(false);
  const [feedbackConfirmOpen, setFeedbackConfirmOpen] = useState(false);
  const cooldownTimeoutRef = useRef<number | null>(null);
  const feedbackLockRef = useRef(false);
  const feedbackTimeoutRef = useRef<number | null>(null);
  const isDeleteRedirectingRef = useRef(false);
  const deleteRedirectKey = "suburban-gardener-delete-home-redirect";

  // Synchronizes local component state with browser events and external data changes.
  useEffect(() => {
    if (!deleteConfirmOpen) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setDeleteConfirmOpen(false);
    }, 15000);

    return () => window.clearTimeout(timeoutId);
  }, [deleteConfirmOpen]);

  // Synchronizes local component state with browser events and external data changes.
  useEffect(() => {
    if (!isLoading && !user) {
      const shouldSkipRedirect =
        isDeleting ||
        isDeleteRedirectingRef.current ||
        (typeof window !== "undefined" &&
          window.sessionStorage.getItem(deleteRedirectKey) === "1");

      if (!shouldSkipRedirect) {
        router.push("/login");
      }
    }
  }, [isLoading, user, router, isDeleting]);

  // Synchronizes local component state with browser events and external data changes.
  useEffect(() => {
    return () => {
      if (cooldownTimeoutRef.current) {
        window.clearTimeout(cooldownTimeoutRef.current);
      }
      if (feedbackTimeoutRef.current) {
        window.clearTimeout(feedbackTimeoutRef.current);
      }
    };
  }, []);

  // Runs the start Delete Cooldown logic for this component.
  const startDeleteCooldown = () => {
    if (cooldownTimeoutRef.current) {
      window.clearTimeout(cooldownTimeoutRef.current);
    }

    setDeleteCooldown(true);
    cooldownTimeoutRef.current = window.setTimeout(() => {
      setDeleteCooldown(false);
    }, 5000);
  };

  const startFeedbackCooldown = () => {
    if (feedbackTimeoutRef.current) {
      window.clearTimeout(feedbackTimeoutRef.current);
    }

    feedbackLockRef.current = true;
    setFeedbackCooldown(true);
    feedbackTimeoutRef.current = window.setTimeout(() => {
      setFeedbackCooldown(false);
      feedbackLockRef.current = false;
      feedbackTimeoutRef.current = null;
    }, 1000);
  };

  // Handles Logout for the current user interaction.
  const handleLogout = async () => {
    await signOut({
      redirect: false,
      callbackUrl: "/login?mode=signIn",
    });
    router.push("/login?mode=signIn");
  };

  // Handles Delete Profile for the current user interaction.
  const handleDeleteProfile = async () => {
    if (isDeleting || deleteCooldown) {
      return;
    }

    if (!deleteConfirmOpen) {
      setDeleteConfirmOpen(true);
      setDeleteError("");
      startDeleteCooldown();
      return;
    }

    setIsDeleting(true);
    isDeleteRedirectingRef.current = true;
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(deleteRedirectKey, "1");
    }
    setDeleteError("");
    startDeleteCooldown();

    try {
      const response = await fetch("/api/profile", {
        method: "DELETE",
      });

      if (!response.ok) {
        const data = await response
          .json()
          .catch(() => ({ error: "Unable to delete profile." }));
        throw new Error(data.error || "Unable to delete profile.");
      }

      await signOut({ redirect: false });
      if (process.env.NODE_ENV === "test") {
        router.push("/");
      } else if (typeof window !== "undefined") {
        window.location.assign("/");
      } else {
        router.push("/");
      }
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "Unable to delete profile."
      );
      isDeleteRedirectingRef.current = false;
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(deleteRedirectKey);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Sends feedback once and blocks duplicate submissions for a short cooldown.
  const handleFeedbackSubmit = async () => {
    const message = feedbackMessage.trim();
    if (feedbackLockRef.current || feedbackCooldown || !message) return;

    if (!feedbackConfirmOpen) {
      setFeedbackConfirmOpen(true);
      setFeedbackError("");
      setFeedbackStatus("");
      feedbackLockRef.current = true;
      startFeedbackCooldown();
      return;
    }

    feedbackLockRef.current = true;
    setIsSendingFeedback(true);
    startFeedbackCooldown();
    setFeedbackError("");
    setFeedbackStatus("");

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Unable to send feedback.");
      }
      setFeedbackMessage("");
      setFeedbackStatus("Message sent. Thank you for your feedback.");
      setFeedbackConfirmOpen(false);
    } catch (error) {
      setFeedbackError(
        error instanceof Error ? error.message : "Unable to send feedback."
      );
    } finally {
      setIsSendingFeedback(false);
    }
  };

  // Fetches the current user's irrigation builds for the dashboard.
  useEffect(() => {
    if (!user) {
      return;
    }

    let isActive = true;

    async function loadMyBuilds() {
      try {
        setMyBuildsLoading(true);
        setMyBuildsError("");

        const response = await fetch("/api/irrigation/builds");
        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to load your irrigation builds."
          );
        }

        if (isActive) {
          setMyBuilds(Array.isArray(data.builds) ? data.builds : []);
        }
      } catch (error) {
        if (isActive) {
          setMyBuildsError(
            error instanceof Error
              ? error.message
              : "Unable to load your irrigation builds."
          );
        }
      } finally {
        if (isActive) {
          setMyBuildsLoading(false);
        }
      }
    }

    loadMyBuilds();

    return () => {
      isActive = false;
    };
  }, [user]);

  // Fetches the current user's posts for the dashboard.
  useEffect(() => {
    if (!user) {
      return;
    }

    let isActive = true;

    async function loadMyPosts() {
      try {
        setMyPostsLoading(true);
        setMyPostsError("");

        const response = await fetch("/api/posts?limit=100&offset=0");
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Unable to load your posts.");
        }

        const posts = Array.isArray(data.posts)
          ? (data.posts as DashboardPost[]).filter(
              post =>
                post.authorId === user?.id ||
                (!!post.authorEmail &&
                  post.authorEmail.toLowerCase() === user?.email?.toLowerCase())
            )
          : [];

        posts.sort((a, b) => {
          const aTime = Date.parse(a.publishedDate);
          const bTime = Date.parse(b.publishedDate);
          if (Number.isNaN(aTime) || Number.isNaN(bTime)) {
            return 0;
          }
          return bTime - aTime;
        });

        if (isActive) {
          setMyPosts(posts);
        }
      } catch (error) {
        if (isActive) {
          setMyPostsError(
            error instanceof Error
              ? error.message
              : "Unable to load your posts."
          );
        }
      } finally {
        if (isActive) {
          setMyPostsLoading(false);
        }
      }
    }

    loadMyPosts();

    return () => {
      isActive = false;
    };
  }, [user]);

  useEffect(() => {
    if (!feedbackConfirmOpen) return;

    const timeoutId = window.setTimeout(() => {
      setFeedbackConfirmOpen(false);
      setFeedbackError("");
      setFeedbackStatus("");
    }, 15000);

    return () => window.clearTimeout(timeoutId);
  }, [feedbackConfirmOpen]);

  if (isLoading) {
    return (
      <main className="dashboard-loading">
        <LoadingSpinner />
      </main>
    );
  }

  if (!user) {
    if (
      isDeleting ||
      isDeleteRedirectingRef.current ||
      (typeof window !== "undefined" &&
        window.sessionStorage.getItem(deleteRedirectKey) === "1")
    ) {
      return null;
    }

    return (
      <main className="dashboard-loading">
        <LoadingSpinner />
      </main>
    );
  }

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <div className="dashboard-header-inner">
          <div className="dashboard-header-copy" aria-hidden="true" />

          <div className="dashboard-user-meta">
            <span className="dashboard-email">{user.email}</span>
            <button onClick={handleLogout} className="dashboard-logout-button">
              Logout
            </button>
          </div>
        </div>
      </header>

      <div className="dashboard-content">
        <div className="dashboard-layout">
          <div className="space-y-8">
            <aside className="dashboard-settings-card">
              <div className="dashboard-settings-heading">
                <span className="dashboard-settings-icon" aria-hidden="true">
                  <Droplets className="w-7 h-7" />
                </span>
                <div>
                  <h2 className="dashboard-settings-title">
                    My Irrigation Builds
                  </h2>
                </div>
              </div>

              <div className="dashboard-settings-body">
                <div className="dashboard-posts-list">
                  {myBuildsLoading ? (
                    <div className="dashboard-posts-loading">
                      <LoadingSpinner className="text-neutral-900 dark:text-white" />
                    </div>
                  ) : myBuildsError ? (
                    <p className="dashboard-posts-error">{myBuildsError}</p>
                  ) : myBuilds.length === 0 ? (
                    <p className="dashboard-posts-empty">
                      You do not have any saved builds yet.
                    </p>
                  ) : (
                    <ol className="dashboard-posts">
                      {myBuilds.map(build => (
                        <li key={build.id} className="dashboard-post-item">
                          <Link
                            href={`/tools/irrigation?build=${encodeURIComponent(build.id)}`}
                            className="dashboard-post-link"
                          >
                            <h3 className="dashboard-post-title">
                              {formatBuildDimensions(
                                build.widthFeet,
                                build.lengthFeet
                              )}
                            </h3>
                            <time
                              dateTime={build.updatedAt}
                              className="dashboard-post-date"
                            >
                              {new Date(build.updatedAt).toLocaleDateString()}
                            </time>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            </aside>

            <aside className="dashboard-settings-card">
              <div className="dashboard-settings-heading">
                <span className="dashboard-settings-icon" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-7 h-7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2v6h6" />
                    <path d="M8 13h8M8 17h8M8 9h2" />
                  </svg>
                </span>
                <div>
                  <h2 className="dashboard-settings-title">My Posts</h2>
                </div>
              </div>

              <div className="dashboard-settings-body">
                <div className="dashboard-posts-list">
                  {myPostsLoading ? (
                    <div className="dashboard-posts-loading">
                      <LoadingSpinner className="text-neutral-900 dark:text-white" />
                    </div>
                  ) : myPostsError ? (
                    <p className="dashboard-posts-error">{myPostsError}</p>
                  ) : myPosts.length === 0 ? (
                    <p className="dashboard-posts-empty">
                      You haven&apos;t created any posts yet.
                    </p>
                  ) : (
                    <ol reversed className="dashboard-posts">
                      {myPosts.map(post => (
                        <li key={post.id} className="dashboard-post-item">
                          <Link
                            href={`/posts/${post.slug}`}
                            className="dashboard-post-link"
                          >
                            <h3 className="dashboard-post-title">
                              {post.title}
                            </h3>
                            <time
                              dateTime={post.publishedDate}
                              className="dashboard-post-date"
                            >
                              {new Date(
                                post.publishedDate
                              ).toLocaleDateString()}
                            </time>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            </aside>
          </div>

          <div className="space-y-8">
            <aside className={dashboardFeedbackStyles.card}>
              <div className={dashboardFeedbackStyles.heading}>
                <span
                  className={dashboardFeedbackStyles.icon}
                  aria-hidden="true"
                >
                  <HelpCircle />
                </span>
                <div>
                  <h2 className={dashboardFeedbackStyles.title}>
                    Help &amp; Site Feedback
                  </h2>
                  <p className={dashboardFeedbackStyles.subtitle}>
                    Report an issue or request assistance
                  </p>
                </div>
              </div>
              <div className={dashboardFeedbackStyles.body}>
                <form
                  className={dashboardFeedbackStyles.field}
                  onSubmit={event => {
                    event.preventDefault();
                    void handleFeedbackSubmit();
                  }}
                >
                  <label htmlFor="dashboard-feedback" className="sr-only">
                    Report an issue or request assistance
                  </label>
                  <textarea
                    id="dashboard-feedback"
                    className={dashboardFeedbackStyles.textarea}
                    maxLength={500}
                    value={feedbackMessage}
                    onChange={event => setFeedbackMessage(event.target.value)}
                    placeholder="Tell us how we can help."
                  />
                  <div className={dashboardFeedbackStyles.meta}>
                    <span className={dashboardFeedbackStyles.count}>
                      {feedbackMessage.length}/500
                    </span>
                    <button
                      type="submit"
                      className={dashboardFeedbackStyles.button}
                      disabled={
                        isSendingFeedback ||
                        feedbackCooldown ||
                        !feedbackMessage.trim()
                      }
                    >
                      {isSendingFeedback ? (
                        <span className="dashboard-delete-content">
                          <LoadingSpinner
                            size="sm"
                            className="h-6 leading-none text-white"
                            text=""
                          />
                          <span>Sending...</span>
                        </span>
                      ) : feedbackCooldown ? (
                        <span className="dashboard-delete-content">
                          <LoadingSpinner
                            size="sm"
                            className="h-6 leading-none text-white"
                            text=""
                          />
                          <span>Please wait...</span>
                        </span>
                      ) : (
                        <span className="dashboard-delete-content">
                          <Send
                            className="dashboard-delete-icon"
                            aria-hidden="true"
                          />
                          <span>
                            {feedbackConfirmOpen ? "Are you sure?" : "Send"}
                          </span>
                        </span>
                      )}
                    </button>
                  </div>
                  {feedbackStatus && (
                    <p
                      className={dashboardFeedbackStyles.message}
                      role="status"
                    >
                      {feedbackStatus}
                    </p>
                  )}
                  {feedbackError && (
                    <p className={dashboardFeedbackStyles.error} role="alert">
                      {feedbackError}
                    </p>
                  )}
                </form>
              </div>
            </aside>

            <aside className="dashboard-settings-card">
              <div className="dashboard-settings-heading">
                <span className="dashboard-settings-icon" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-7 h-7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9" />
                    <path d="m18 15 4-4" />
                    <path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5" />
                  </svg>
                </span>
                <div>
                  <h2 className="dashboard-settings-title">Settings</h2>
                  <p className="dashboard-settings-subtitle">
                    Account controls
                  </p>
                </div>
              </div>

              <div className="dashboard-settings-body">
                <div className="dashboard-settings-column dashboard-settings-column--danger">
                  <button
                    type="button"
                    className="dashboard-delete-button"
                    onClick={handleDeleteProfile}
                    disabled={isDeleting || deleteCooldown}
                  >
                    {deleteCooldown ? (
                      <span className="dashboard-delete-content">
                        <LoadingSpinner
                          size="sm"
                          className="h-6 leading-none text-white"
                          text=""
                        />
                        <span>Deleting profile...</span>
                      </span>
                    ) : (
                      <span className="dashboard-delete-content">
                        <AlertTriangle
                          className="dashboard-delete-icon"
                          aria-hidden="true"
                        />
                        <span>
                          {deleteConfirmOpen
                            ? "Are you sure? Delete profile"
                            : "Delete profile"}
                        </span>
                      </span>
                    )}
                  </button>

                  {deleteConfirmOpen && (
                    <p className="dashboard-delete-warning">
                      This will delete any saved progress with tools and reading
                      &amp; shopping history, etc.
                    </p>
                  )}

                  {deleteError && (
                    <p className="dashboard-delete-error">{deleteError}</p>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </main>
  );
}
