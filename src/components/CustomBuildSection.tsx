"use client";

import React from "react";
import Link from "next/link";
import { cn, customBuildStyles } from "../lib/tailwind";

interface CustomBuildSectionProps {
  className?: string;
}

// Renders the CustomBuildSection UI block.
export default function CustomBuildSection({
  className = "",
}: CustomBuildSectionProps) {
  return (
    <section className={cn(customBuildStyles.section, className)}>
      <div className={customBuildStyles.inner}>
        <h2 className={customBuildStyles.title}>Custom Build Your Own</h2>
        <ul className={customBuildStyles.list}>
          <li>
            Use our free, easy-to-use tools to build out your own custom
            irrigation system.
          </li>
          <li>
            Select the piping and accessories that fit your needs and meet your
            budget.
          </li>
          <li>
            Provide dimensions, GPS coordinates, or upload an overhead image to
            start sending water where it&apos;s needed!
          </li>
        </ul>
        <div className={customBuildStyles.actions}>
          <Link href="/tools" className={customBuildStyles.tertiaryButton}>
            Explore Tools
          </Link>
          <Link
            href="/tools/irrigation"
            className={customBuildStyles.primaryButton}
          >
            Build Irrigation
          </Link>
        </div>
      </div>
    </section>
  );
}
