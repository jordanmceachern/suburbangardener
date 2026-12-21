"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth-nextauth";
import { toolsPageStyles } from "@/lib/tailwind";

// Renders the Tools Page page and its page-specific behavior.
export default function ToolsPage() {
  const { isAuthenticated } = useAuth();

  return (
    <main className={toolsPageStyles.page}>
      <div className={toolsPageStyles.shell}>
        <h1 className={toolsPageStyles.title}>Suburban Gardener Tools</h1>

        <div className={toolsPageStyles.grid}>
          <div className={toolsPageStyles.card}>
            <h2 className={toolsPageStyles.cardTitle}>
              Custom Irrigation Builder
            </h2>
            <p className={toolsPageStyles.copy}>
              Begin by entering a location or uploading an aerial photo of your
              garden&apos;s location, then start building your irrigation
              layout.
            </p>
            <Link href="/tools/irrigation" className={toolsPageStyles.button}>
              Launch Builder
            </Link>
          </div>

          <div className={toolsPageStyles.card}>
            <h2 className={toolsPageStyles.cardTitle}>Coming Soon...</h2>
            <p className={toolsPageStyles.copy}>
              More tools to supplement your gardening journey are currently in
              development. If you have any suggestions for what may be of help
              to our shared community, please reach out and send me a message
              through your profile{" "}
              <Link
                href={isAuthenticated ? "/dashboard" : "/login"}
                className={toolsPageStyles.inlineLink}
              >
                dashboard
              </Link>{" "}
              page.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
