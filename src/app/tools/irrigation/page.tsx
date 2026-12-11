/* eslint-disable prettier/prettier */
import type { Metadata } from "next";
import IrrigationPlanner from "@/components/irrigation/IrrigationPlanner";

export const metadata: Metadata = {
  title: "Custom Irrigation Builder | Suburban Gardener",
  description: "Visually plan irrigation equipment on a calibrated, real-world yard image.",
};

export default function IrrigationPlannerPage() {
  return (
    <main className="tools-page min-h-screen">
      <div className="mx-auto max-w-[100rem] px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-6 max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-100 sm:text-4xl">
            Custom Irrigation Builder
          </h1>
          <p className="mt-3 text-lg text-stone-600 dark:text-stone-300">
            Draw a scaled pipe layout over your yard image, then see exact lengths and material totals as you edit.
          </p>
        </header>
        <IrrigationPlanner />
      </div>
    </main>
  );
}
