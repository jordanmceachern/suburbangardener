/* eslint-disable prettier/prettier */
import type { Metadata } from "next";
import IrrigationPlanner from "@/components/irrigation/IrrigationPlanner";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { irrigationPageStyles } from "@/lib/tailwind";

export const metadata: Metadata = {
  title: "Custom Irrigation Builder | Suburban Gardener",
  description:
    "Visually plan irrigation equipment on a calibrated, real-world yard image.",
};

/** Renders the custom irrigation planner tool page. */
export default function IrrigationPlannerPage({
  searchParams,
}: {
  searchParams?: { build?: string | string[] };
}) {
  const buildId =
    typeof searchParams?.build === "string" ? searchParams.build : undefined;

  return (
    <main className={irrigationPageStyles.page}>
      <div className={irrigationPageStyles.shell}>
        <header className={irrigationPageStyles.header}>
          <h1 className={irrigationPageStyles.title}>
            Custom Irrigation Builder
          </h1>
          <p className={irrigationPageStyles.intro}>
            <AlertTriangle
              className={irrigationPageStyles.introIcon}
              aria-hidden="true"
            />
            Note: If you do not need a custom-built irrigation system with a
            specific layout, check out our complete pre-designed irrigation
            packages in the{" "}
            <Link className={irrigationPageStyles.link} href="/store">
              store
            </Link>{" "}
            .
          </p>
          <p className={irrigationPageStyles.intro}>
            Otherwise, please provide the dimensions of your garden below and
            either enter its location or upload an overhead image of it, then
            proceed with one of the following options:
          </p>
          <ul className={irrigationPageStyles.list}>
            <li>
              Jump right in, select the parts you need, and begin assembling
              your irrigation system.
            </li>
            <li>
              Use the <strong>Autosuggest</strong> button to start with a
              suggested basic system. Click it again to see an alternative
              suggestion, then edit it as needed.
            </li>
            <li>
              Click the <strong>Tutorial</strong> button for a walkthrough of
              the tool and guidance for preparing your irrigation system.
            </li>
            <li>
              Be sure to save your progress to be able to return to your build
              later.
            </li>
          </ul>
        </header>
        <IrrigationPlanner buildId={buildId} />
      </div>
    </main>
  );
}
