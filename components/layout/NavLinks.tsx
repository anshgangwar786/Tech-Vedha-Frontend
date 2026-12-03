"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useDismiss } from "@/hooks/useDismiss";
import { HEADER as BUNDLED_HEADER, type MenuLink } from "@/lib/site";
import { cx } from "@/lib/cx";
import { externalLinkProps } from "@/lib/utils";

/**
 * Desktop header links. An item with child links opens a drop-down; the others are plain links. The item of the
 * current page gets a small accent dot (Figma "Active dot").
 */
export default function NavLinks({ HEADER_LINKS = BUNDLED_HEADER.links }: { HEADER_LINKS?: MenuLink[] }) {
  return HEADER_LINKS.map((link, index) =>
    link.children.length > 0 ? <NavDropdown key={index} link={link} /> : <NavItem key={index} link={link} />,
  );
}

const itemCls = "relative flex h-10 items-center px-3.5 text-sm font-medium transition-colors hover:text-fg";

function ActiveDot() {
  return <span aria-hidden className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-brand" />;
}

function NavItem({ link }: { link: MenuLink }) {
  const current = link.href === usePathname();
  return (
    <Link
      href={link.href}
      aria-current={current ? "page" : undefined}
      className={cx(itemCls, current ? "text-fg" : "text-fg-muted")}
      {...externalLinkProps(link.href)}
    >
      {link.label}
      {current && <ActiveDot />}
    </Link>
  );
}

function NavDropdown({ link }: { link: MenuLink }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(rootRef, open, close);
  const current = link.children.some((child) => child.href === pathname);

  return (
    // Closes when keyboard focus moves past the last link.
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && close()}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={cx(itemCls, "gap-1.5 aria-expanded:text-fg", current ? "text-fg" : "text-fg-muted")}
      >
        {link.label}
        <ChevronDown aria-hidden className={cx("size-3 transition-transform", open && "rotate-180")} />
        {current && <ActiveDot />}
      </button>
      <ul
        id={panelId}
        hidden={!open}
        className="absolute top-full right-0 mt-2 max-h-[70vh] w-64 overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-[0_40px_80px_-40px_rgb(3_10_24/0.7)]"
      >
        {link.children.map((child, index) => (
          <li key={index}>
            <Link
              href={child.href}
              onClick={close}
              aria-current={child.href === pathname ? "page" : undefined}
              className="block rounded-xl px-3 py-2.5 text-sm font-medium text-fg-muted transition-colors hover:bg-bg hover:text-fg aria-[current]:text-fg"
              {...externalLinkProps(child.href)}
            >
              {child.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
