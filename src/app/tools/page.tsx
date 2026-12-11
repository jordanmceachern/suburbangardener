import Link from "next/link";
import { toolsPageStyles } from "@/lib/tailwind";

// Renders the Tools Page page and its page-specific behavior.
export default function ToolsPage() {
  return (
    <main className={toolsPageStyles.page}>
      <div className={toolsPageStyles.shell}>
        <h1 className={toolsPageStyles.title}>Suburban Gardener Tools</h1>

        <div className={toolsPageStyles.grid}>
          <div className={toolsPageStyles.card}>
            <div className={toolsPageStyles.iconWrap}>
              <svg
                className={toolsPageStyles.icon}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                />
              </svg>
            </div>
            <h2 className={toolsPageStyles.cardTitle}>Garden Layout Planner</h2>
            <p className={toolsPageStyles.copy}>
              Design your garden layout with our interactive drag-and-drop
              planner. Optimize space and plan companion planting.
            </p>
            <Link href="/tools/irrigation" className={toolsPageStyles.button}>
              Launch Planner
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
