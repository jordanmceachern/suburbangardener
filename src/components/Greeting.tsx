"use client";

import React from "react";
import Link from "next/link";
import { useAuth } from "../lib/auth-nextauth";
import { greetingStyles } from "../lib/tailwind";

// Renders the Greeting UI.
export const Greeting = () => {
  const { isAuthenticated } = useAuth();

  return (
    <div className={greetingStyles.wrapper}>
      <h1 className={greetingStyles.heading}>Welcome to Suburban Gardener</h1>
      <p className={greetingStyles.text}>
        Nourish your garden with mother nature&apos;s provided dew and rain
        using our sustainable energy fueled systems.
      </p>
      {!isAuthenticated && (
        <div className={greetingStyles.actions}>
          <Link
            href="/login?mode=signUp"
            className={greetingStyles.primaryButton}
          >
            Create Account
          </Link>
          <Link href="/login" className={greetingStyles.secondaryButton}>
            Sign In
          </Link>
        </div>
      )}
    </div>
  );
};

export default Greeting;
