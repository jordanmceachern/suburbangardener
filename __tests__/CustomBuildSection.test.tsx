import { render, screen } from "@testing-library/react";
import CustomBuildSection from "@/components/CustomBuildSection";
import { customBuildStyles, homePostStyles } from "@/lib/tailwind";

describe("CustomBuildSection Component", () => {
  it("shows only the tool actions in the section", () => {
    render(<CustomBuildSection />);

    expect(
      screen.getByRole("link", { name: /explore tools/i })
    ).toHaveAttribute("href", "/tools");
    expect(
      screen.getByRole("link", { name: /build irrigation/i })
    ).toHaveAttribute("href", "/tools/irrigation");
    expect(
      screen.queryByRole("link", { name: /create account/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /sign in/i })
    ).not.toBeInTheDocument();
  });

  it("should match DOM snapshot", () => {
    const { container } = render(<CustomBuildSection />);
    expect(container.firstChild).toMatchSnapshot();
  });

  it("should maintain CSS classes for the custom build section layout", () => {
    const { container } = render(<CustomBuildSection />);

    const hasSectionClasses =
      container.innerHTML.includes("section") ||
      container.innerHTML.includes("community") ||
      container.innerHTML.includes("text-center") ||
      container.innerHTML.includes("flex") ||
      container.innerHTML.includes("grid");

    expect(hasSectionClasses).toBe(true);
  });

  it("keeps home section headings no larger than the hero text on mobile", () => {
    expect(customBuildStyles.title.startsWith("text-2xl")).toBe(true);
    expect(homePostStyles.title.startsWith("text-2xl")).toBe(true);
    expect(customBuildStyles.title).toContain("sm:text-3xl");
    expect(homePostStyles.title).toContain("sm:text-3xl");
  });
});
