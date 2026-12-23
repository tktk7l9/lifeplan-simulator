/**
 * Smoke test for Next.js pages / layouts
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

// Mock next/link
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

// next/headers / metadata related
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock("next/font/google", () => ({
  JetBrains_Mono: () => ({ variable: "--font-jetbrains-mono", className: "jbmono" }),
  Inter: () => ({ variable: "--font-inter", className: "inter" }),
  Noto_Sans_JP: () => ({ variable: "--font-noto", className: "noto" }),
}));

// SimulatorApp is heavy, so stub it
vi.mock("@/components/simulator/SimulatorApp", () => ({
  SimulatorApp: () => <div data-testid="sim-app-stub" />,
}));

import HomePage, { metadata as homeMetadata } from "../(home)/page";
import HomeLayout from "../(home)/layout";
import SimulatorPage, { metadata as simulatorMetadata } from "../simulator/page";
import SimulatorLayout from "../simulator/layout";
import RootLayout, { metadata } from "../layout";
import NotFound from "../not-found";
import { Providers } from "@/components/providers";

describe("(home)/page", () => {
  it("renders the landing page", () => {
    const { container } = render(<HomePage />);
    expect(container.querySelector(".lp-root")).toBeTruthy();
  });

  it("puts every section into the served HTML, where links to them and search engines find it", () => {
    const html = document.createElement("div");
    html.innerHTML = renderToStaticMarkup(<HomePage />);
    const targets = [...html.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute("href")!);
    expect(targets).toContain("#lp-faq");
    for (const target of targets) expect(html.querySelector(target), target).toBeTruthy();
    expect(html.querySelector("footer")!.closest("main")).toBeNull();
    // Contact details are real ones, not placeholders
    expect(html.textContent).not.toContain(".example");
  });
});

describe("canonical URLs", () => {
  it("are set per page, so that no page inherits another's", () => {
    expect(homeMetadata.alternates?.canonical).toBe("/");
    expect(simulatorMetadata.alternates?.canonical).toBe("/simulator");
    expect(metadata.alternates).toBeUndefined();
  });
});

describe("(home)/layout", () => {
  it("passes children through", () => {
    const Layout = HomeLayout as React.ComponentType<{ children: React.ReactNode }>;
    render(<Layout><span>子</span></Layout>);
    expect(screen.getByText("子")).toBeTruthy();
  });
});

describe("simulator/page", () => {
  it("renders SimulatorApp", () => {
    render(<SimulatorPage />);
    expect(screen.getByTestId("sim-app-stub")).toBeTruthy();
  });
});

describe("simulator/layout", () => {
  it("passes children through", () => {
    const Layout = SimulatorLayout as React.ComponentType<{ children: React.ReactNode }>;
    render(<Layout><span>子</span></Layout>);
    expect(screen.getByText("子")).toBeTruthy();
  });
});

describe("RootLayout", () => {
  it("renders including metadata (called as a function)", () => {
    const Layout = RootLayout as (props: { children: React.ReactNode }) => React.ReactNode;
    // RootLayout contains <html>, so rendering it nests a duplicate,
    // but jsdom tolerates that
    const el = Layout({ children: <span>子</span> });
    expect(el).toBeTruthy();
  });
});

describe("share data", () => {
  // Whatever the root layout sets is inherited by every page, so /simulator was shared as the home page.
  it("lets each page be shared under its own title and URL", () => {
    expect(metadata.openGraph?.url).toBe("./");
    for (const card of [metadata.openGraph, metadata.twitter]) {
      expect(card).not.toHaveProperty("title");
      expect(card).not.toHaveProperty("description");
    }
    expect(simulatorMetadata.title).toBe("シミュレーター");
    expect(simulatorMetadata.description).not.toBe(metadata.description);
  });
});

describe("Providers", () => {
  it("passes children through", () => {
    render(<Providers><span>子</span></Providers>);
    expect(screen.getByText("子")).toBeTruthy();
  });
});

describe("not-found", () => {
  it("puts the message in a main landmark with a heading and ways back", () => {
    render(<NotFound />);
    const main = screen.getByRole("main");
    expect(main.querySelector("h1")?.textContent).toBe("ページが見つかりません");
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/simulator", "/"]);
  });
});
